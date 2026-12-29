import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {
  auditAudioStaging,
  detectAudioMime,
  planAudioResume,
  validateAudioPackage,
} from './audio-reconcile.mjs';

const hash=data=>createHash('sha256').update(data).digest('hex');

const wavBytes=Buffer.concat([Buffer.from('RIFF'),Buffer.alloc(4),Buffer.from('WAVEfmt ')]);
const mp3Bytes=Buffer.concat([Buffer.from('ID3'),Buffer.alloc(8)]);
const mp3SyncBytes=Buffer.from([0xff,0xfb,0x90,0x64,0x00,0x00]);
const oggBytes=Buffer.concat([Buffer.from('OggS'),Buffer.alloc(24),Buffer.from('OpusHead')]);
const fakeBytes=Buffer.from('not-an-audio-file-at-all');

// 1. Magic byte detection matches worker/PHP rules.
assert.equal(detectAudioMime(wavBytes),'audio/wav');
assert.equal(detectAudioMime(mp3Bytes),'audio/mpeg');
assert.equal(detectAudioMime(mp3SyncBytes),'audio/mpeg');
assert.equal(detectAudioMime(oggBytes),'audio/ogg');
assert.equal(detectAudioMime(fakeBytes),null);
assert.equal(detectAudioMime(Buffer.from('RIFF')),null);

// 2. Build a valid synthetic package with 2 tracks and manifest.
const t1='a'.repeat(32);
const t2='b'.repeat(32);
const k1='pokelar/v1/'+hash(wavBytes);
const k2='pokelar/v1/'+hash(oggBytes);
const objects=new Map([[k1,wavBytes],[k2,oggBytes]]);
const rows=[
  ['audio_files',['master',t1,k1,'audio/wav']],
  ['audio_files',['master',t2,k2,'audio/ogg']],
];
const configObj={
  mode:'manual',
  tracks:{
    [t1]:{name:'Tema',duration:1000,parts:1},
    [t2]:{name:'Pioggia',duration:2000,parts:2},
  },
  folders:{},
  lists:{},
  pads:{},
  channels:{},
  places:{},
  mix:{master:80},
  levels:{},
  battles:{},
};
const configJson=JSON.stringify(configObj);
const manifest={
  version:1,
  campaigns:[{
    campaign:'master',
    revision:3,
    configSha256:hash(Buffer.from(configJson,'utf8')),
    declaredTracks:2,
    tracks:[
      {id:t1,parts:1,bytes:wavBytes.byteLength,mime:'audio/wav',objectKey:k1,sha256:k1.slice(-64)},
      {id:t2,parts:2,bytes:oggBytes.byteLength,mime:'audio/ogg',objectKey:k2,sha256:k2.slice(-64)},
    ],
    orphanTracks:['c'.repeat(32)],
    contextCounts:{audio_places:1,audio_positions:2,audio_encounters:0,audio_participants:0},
  }],
};

const ok=validateAudioPackage(rows,k=>objects.get(k),hash,manifest);
assert.equal(ok.tracks,2);
assert.equal(ok.campaigns,1);
assert.equal(ok.orphanCount,1);

// 3. Reject MIME mismatch, duplicate track, and wrong manifest digest.
assert.throws(
  ()=>validateAudioPackage([['audio_files',['master',t1,k1,'audio/mpeg']]],k=>objects.get(k),hash,null),
  /Firma file audio incoerente/,
);
assert.throws(
  ()=>validateAudioPackage([...rows,rows[0]],k=>objects.get(k),hash,null),
  /duplicata/,
);
assert.throws(
  ()=>validateAudioPackage(rows,k=>objects.get(k),hash,{...manifest,campaigns:[{...manifest.campaigns[0],tracks:[manifest.campaigns[0].tracks[0]]}]}),
  /Conteggio tracce dichiarate incoerente/,
);
assert.throws(
  ()=>validateAudioPackage(rows,k=>objects.get(k),hash,{...manifest,campaigns:[{...manifest.campaigns[0],declaredTracks:1,tracks:[manifest.campaigns[0].tracks[0]]}]}),
  /diverso dal manifest/,
);

// 4. planAudioResume skips identical existing rows, queues missing, rejects conflicts.
const cmds=rows.map(([,params])=>({sql:'INSERT INTO audio_files VALUES (?,?,?,?)',params}));
const resumed=await planAudioResume(cmds,async (c,t)=>
  c==='master'&&t===t1?{object_key:k1,mime:'audio/wav'}:null,
);
assert.equal(resumed.pendingCommands.length,1);
assert.equal(resumed.pendingCommands[0].params[1],t2);
assert.deepEqual([...resumed.existingObjects],[k1]);
assert.deepEqual([...resumed.newObjects],[k2]);

await assert.rejects(
  ()=>planAudioResume(cmds,async (c,t)=>
    c==='master'&&t===t1?{object_key:k2,mime:'audio/wav'}:null,
  ),
  /contenuto diverso/,
);

// 5. auditAudioStaging succeeds on exact staging match and fails on drift/corruption.
const makeQuery=(overrides={})=>async (sql,params=[])=>{
  if(sql.startsWith('SELECT revision,config FROM soundboards')){
    return overrides.boards??[{revision:3,config:configJson}];
  }
  if(sql.startsWith('SELECT track,object_key,mime FROM audio_files')){
    return overrides.files??[
      {track:t1,object_key:k1,mime:'audio/wav'},
      {track:t2,object_key:k2,mime:'audio/ogg'},
      {track:'d'.repeat(32),object_key:k1,mime:'audio/wav'},
    ];
  }
  for(const [table,count] of Object.entries(manifest.campaigns[0].contextCounts)){
    if(sql.includes('FROM '+table+' '))return [{n:overrides[table]??count}];
  }
  throw Error('Unexpected SQL: '+sql+' '+JSON.stringify(params));
};

const audit=await auditAudioStaging(manifest,rows,makeQuery(),async k=>objects.get(k),hash);
assert.equal(audit.verifiedTracks,2);
assert.equal(audit.extraRemoteTracks,1);
assert.equal(audit.orphanSourceTracks,1);

await assert.rejects(
  ()=>auditAudioStaging(manifest,rows,makeQuery({boards:[{revision:4,config:configJson}]}),async k=>objects.get(k),hash),
  /Revisione regia audio diversa/,
);
await assert.rejects(
  ()=>auditAudioStaging(manifest,rows,makeQuery({boards:[{revision:3,config:JSON.stringify({...configObj,mix:{master:50}})}]}),async k=>objects.get(k),hash),
  /Configurazione mixer/,
);
await assert.rejects(
  ()=>auditAudioStaging(manifest,rows,makeQuery({files:[{track:t1,object_key:k1,mime:'audio/wav'}]}),async k=>objects.get(k),hash),
  /mancante in D1/,
);
await assert.rejects(
  ()=>auditAudioStaging(manifest,rows,makeQuery(),async k=>k===k2?Buffer.from('corrupt'):objects.get(k),hash),
  /Dimensione oggetto R2 diversa|Impronta SHA-256 oggetto R2 diversa/,
);
await assert.rejects(
  ()=>auditAudioStaging(manifest,rows,makeQuery({audio_places:9}),async k=>objects.get(k),hash),
  /Conteggio audio_places diverso/,
);

console.log('audio-reconcile.smoke: OK');
