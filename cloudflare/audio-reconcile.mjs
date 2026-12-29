// Shared validation, idempotent resume, and read-only staging audit helpers
// for PokeLar 1.05 audio library recovery. Pure Node, no D1/R2 writes here.

export const ALLOWED_AUDIO_MIMES=new Set(['audio/wav','audio/mpeg','audio/ogg']);
export const AUDIO_TRACK_ID_RE=/^[a-f0-9]{32}$/;
export const AUDIO_OBJECT_KEY_RE=/^pokelar\/v1\/[a-f0-9]{64}$/;
export const AUDIO_SHA256_RE=/^[a-f0-9]{64}$/;
export const AUDIO_CONTEXT_TABLES=['audio_places','audio_positions','audio_encounters','audio_participants'];
const MIXER_SECTION_KEYS=['tracks','folders','lists','pads','channels','places','mix','levels','battles'];

/**
 * Detect audio MIME from leading magic bytes.
 * Matches cloudflare/audio.ts and public/api/campaign_audio.php.
 */
export function detectAudioMime(data){
  const bytes=data instanceof Uint8Array?data:new Uint8Array(data??[]);
  if(bytes.byteLength<4)return null;
  const sample=bytes.subarray(0,128);
  const text=new TextDecoder('latin1').decode(sample);
  if(text.startsWith('RIFF')&&text.slice(8,12)==='WAVE')return 'audio/wav';
  if(text.startsWith('OggS')&&/vorbis|OpusHead/.test(text))return 'audio/ogg';
  if(text.startsWith('ID3')||(sample[0]===255&&sample[1]>=224))return 'audio/mpeg';
  return null;
}

/**
 * Validate an audio-only export package (rows.jsonl + objects/ + optional audio-manifest.json).
 */
export function validateAudioPackage(rows,readBytes,hash,manifest=null){
  const tracksByCampaign=new Map();
  const seenKeys=new Set();
  const allRows=[];

  for(const entry of rows){
    if(!Array.isArray(entry)||entry.length!==2||entry[0]!=='audio_files'||!Array.isArray(entry[1])||entry[1].length!==4){
      throw Error('Pacchetto audio non valido');
    }
    const [campaign,track,objectKey,mime]=entry[1];
    if(typeof campaign!=='string'||!campaign.trim())throw Error('Campagna audio non valida');
    if(typeof track!=='string'||!AUDIO_TRACK_ID_RE.test(track))throw Error('Identificativo traccia audio non valido: '+String(track));
    if(typeof objectKey!=='string'||!AUDIO_OBJECT_KEY_RE.test(objectKey))throw Error('Chiave oggetto audio non valida: '+track);
    if(typeof mime!=='string'||!ALLOWED_AUDIO_MIMES.has(mime))throw Error('Formato MIME audio non ammesso: '+String(mime));
    const pairKey=JSON.stringify([campaign,track]);
    if(seenKeys.has(pairKey))throw Error('Traccia audio duplicata nel pacchetto: '+track);
    seenKeys.add(pairKey);

    const data=readBytes(objectKey);
    if(!data||data.byteLength<=0)throw Error('File audio vuoto o mancante: '+track);
    if(hash(data)!==objectKey.slice(-64))throw Error('Impronta SHA-256 audio non valida: '+track);
    const detected=detectAudioMime(data);
    if(detected!==mime)throw Error('Firma file audio incoerente con MIME per traccia: '+track);

    if(!tracksByCampaign.has(campaign))tracksByCampaign.set(campaign,new Map());
    const record={campaign,track,objectKey,mime,bytes:data.byteLength,sha256:objectKey.slice(-64)};
    tracksByCampaign.get(campaign).set(track,record);
    allRows.push(record);
  }

  let orphanCount=0;
  const manifestCampaigns=new Set();
  if(manifest!==null){
    if(!manifest||typeof manifest!=='object'||manifest.version!==1||!Array.isArray(manifest.campaigns)||!manifest.campaigns.length){
      throw Error('Manifest audio non valido');
    }
    for(const item of manifest.campaigns){
      if(!item||typeof item.campaign!=='string'||!item.campaign.trim())throw Error('Campagna manifest audio non valida');
      if(manifestCampaigns.has(item.campaign))throw Error('Campagna duplicata nel manifest audio: '+item.campaign);
      manifestCampaigns.add(item.campaign);
      if(!Number.isInteger(item.revision)||item.revision<0)throw Error('Revisione regia audio non valida: '+item.campaign);
      if(typeof item.configSha256!=='string'||!AUDIO_SHA256_RE.test(item.configSha256)){
        throw Error('Impronta configurazione regia audio non valida: '+item.campaign);
      }
      if(!Array.isArray(item.tracks))throw Error('Elenco tracce manifest audio non valido: '+item.campaign);
      if(item.orphanTracks!==undefined){
        if(!Array.isArray(item.orphanTracks))throw Error('Elenco parti orfane non valido: '+item.campaign);
        orphanCount+=item.orphanTracks.length;
      }

      const exported=tracksByCampaign.get(item.campaign)??new Map();
      if(item.declaredTracks!==undefined&&item.declaredTracks!==item.tracks.length){
        throw Error('Conteggio tracce dichiarate incoerente nel manifest audio: '+item.campaign);
      }
      if(exported.size!==item.tracks.length){
        throw Error('Conteggio tracce audio esportate diverso dal manifest: '+item.campaign);
      }
      const seenManifestTracks=new Set();
      for(const meta of item.tracks){
        if(!meta||typeof meta.id!=='string'||!AUDIO_TRACK_ID_RE.test(meta.id))throw Error('ID traccia manifest non valido: '+item.campaign);
        if(seenManifestTracks.has(meta.id))throw Error('Traccia duplicata nel manifest audio: '+meta.id);
        seenManifestTracks.add(meta.id);
        if(!Number.isInteger(meta.parts)||meta.parts<1||meta.parts>128)throw Error('Conteggio parti audio non valido: '+meta.id);
        const actual=exported.get(meta.id);
        if(!actual)throw Error('Traccia audio mancante dal pacchetto: '+meta.id);
        if(actual.objectKey!==meta.objectKey||actual.sha256!==meta.sha256||actual.mime!==meta.mime||actual.bytes!==meta.bytes){
          throw Error('Metadati traccia audio discordanti dal manifest: '+meta.id);
        }
      }
    }
    for(const campaign of tracksByCampaign.keys()){
      if(!manifestCampaigns.has(campaign))throw Error('Campagna esportata assente dal manifest audio: '+campaign);
    }
  }

  return {
    tracks:allRows.length,
    campaigns:tracksByCampaign.size,
    orphanCount,
    tracksByCampaign,
  };
}

/**
 * Plan idempotent --audio-only upload/insert without overwriting conflicting D1 rows.
 */
export async function planAudioResume(commands,queryExisting){
  const pendingCommands=[];
  const existingObjects=new Set();
  const newObjects=new Set();
  const seenTracks=new Set();

  for(const cmd of commands){
    const [campaign,track,objectKey,mime]=cmd.params;
    const pairKey=JSON.stringify([campaign,track]);
    if(seenTracks.has(pairKey))throw Error('Traccia audio duplicata: '+track);
    seenTracks.add(pairKey);

    const existing=await queryExisting(campaign,track);
    if(existing){
      if(existing.object_key!==objectKey||existing.mime!==mime){
        throw Error('Traccia audio già presente con contenuto diverso: '+track);
      }
      existingObjects.add(objectKey);
    }else{
      pendingCommands.push(cmd);
      newObjects.add(objectKey);
    }
  }

  return {pendingCommands,existingObjects,newObjects};
}

function validateSoundboardShape(config){
  if(!config||typeof config!=='object'||Array.isArray(config))return false;
  if(config.mode!==undefined&&config.mode!=='manual'&&config.mode!=='place')return false;
  return MIXER_SECTION_KEYS.every((key)=>{
    if(config[key]===undefined)return true;
    return config[key]!==null&&typeof config[key]==='object'&&!Array.isArray(config[key]);
  });
}

/**
 * Read-only reconciliation of D1 soundboards, audio_files, R2 objects,
 * and audio context table counts against an authorized audio-manifest.json.
 */
export async function auditAudioStaging(manifest,rows,query,readObject,hash){
  if(!manifest||manifest.version!==1||!Array.isArray(manifest.campaigns)||!manifest.campaigns.length){
    throw Error('Il confronto audio richiede un audio-manifest.json valido.');
  }
  const byCampaign=new Map();
  for(const [,params] of rows){
    const [campaign,track,objectKey,mime]=params;
    if(!byCampaign.has(campaign))byCampaign.set(campaign,new Map());
    byCampaign.get(campaign).set(track,{objectKey,mime});
  }

  let verifiedTracks=0;
  let extraRemoteTracks=0;
  let orphanSourceTracks=0;
  const campaignsSummary=[];

  for(const item of manifest.campaigns){
    const campaign=item.campaign;
    orphanSourceTracks+=Array.isArray(item.orphanTracks)?item.orphanTracks.length:0;

    const boards=await query('SELECT revision,config FROM soundboards WHERE campaign=?',[campaign]);
    if(boards.length!==1)throw Error('Configurazione regia audio assente in staging: '+campaign);
    const board=boards[0];
    if(Number(board.revision)!==item.revision){
      throw Error('Revisione regia audio diversa in staging per '+campaign+': atteso '+item.revision+', trovato '+board.revision);
    }
    const rawConfig=String(board.config??'');
    if(hash(Buffer.from(rawConfig,'utf8'))!==item.configSha256){
      throw Error('Configurazione mixer/regia audio diversa dalla sorgente: '+campaign);
    }
    let parsedConfig;
    try{parsedConfig=JSON.parse(rawConfig);}catch{throw Error('Configurazione regia audio non leggibile: '+campaign);}
    if(!validateSoundboardShape(parsedConfig)){
      throw Error('Struttura mixer regia audio non valida in staging: '+campaign);
    }

    const declaredIds=Object.keys(parsedConfig.tracks??{});
    const remoteFiles=await query('SELECT track,object_key,mime FROM audio_files WHERE campaign=?',[campaign]);
    const remoteMap=new Map(remoteFiles.map((r)=>[r.track,r]));
    const manifestTrackIds=new Set(item.tracks.map((t)=>t.id));

    if(declaredIds.length!==item.tracks.length||declaredIds.some((id)=>!manifestTrackIds.has(id))){
      throw Error('Elenco tracce nella regia D1 diverso dal manifest: '+campaign);
    }

    for(const meta of item.tracks){
      const row=remoteMap.get(meta.id);
      if(!row)throw Error('Traccia audio mancante in D1: '+campaign+'/'+meta.id);
      if(row.object_key!==meta.objectKey||row.mime!==meta.mime){
        throw Error('Riferimento D1 traccia audio diverso dalla sorgente: '+campaign+'/'+meta.id);
      }
      const data=await readObject(row.object_key);
      if(!data||data.byteLength!==meta.bytes){
        throw Error('Dimensione oggetto R2 diversa dalla sorgente: '+campaign+'/'+meta.id);
      }
      if(hash(data)!==meta.sha256){
        throw Error('Impronta SHA-256 oggetto R2 diversa dalla sorgente: '+campaign+'/'+meta.id);
      }
      if(detectAudioMime(data)!==meta.mime){
        throw Error('Firma audio R2 incoerente con MIME: '+campaign+'/'+meta.id);
      }
      verifiedTracks++;
    }

    for(const trackId of remoteMap.keys()){
      if(!manifestTrackIds.has(trackId))extraRemoteTracks++;
    }

    const contextCounts={};
    for(const table of AUDIO_CONTEXT_TABLES){
      const res=await query('SELECT count(*) n FROM '+table+' WHERE campaign=?',[campaign]);
      const actual=Number(res[0]?.n??0);
      contextCounts[table]=actual;
      const expected=item.contextCounts?.[table];
      if(expected!==undefined&&actual!==Number(expected)){
        throw Error('Conteggio '+table+' diverso dalla sorgente per '+campaign+': atteso '+expected+', trovato '+actual);
      }
    }

    campaignsSummary.push({
      campaign,
      revision:item.revision,
      tracks:item.tracks.length,
      contextCounts,
    });
  }

  return {
    campaigns:campaignsSummary,
    verifiedTracks,
    extraRemoteTracks,
    orphanSourceTracks,
  };
}
