import {channels,type State,type Channel,type Cue,type Playing} from '../src/services/audioTypes.ts';
import {fail,hash,type Member,type Env} from './auth.ts';
import {room} from './sync.ts';

type Source=Partial<Cue>&{event?:boolean;fadeIn?:number;fadeOut?:number};
type Battle={id:number;name:string;status:string;ending:'victory'|'defeat';started:number;ended:number};
type Place={id:number;parent:number|null;name:string};
type Clock=Record<string,{source:string;start:number}>;
const validId=/^[a-f0-9]{32}$/;
const privateHeaders={'cache-control':'private, no-store','x-content-type-options':'nosniff'};
const response=(data:object)=>Response.json({ok:true,...data},{headers:privateHeaders});

const SHORT_WINDOW=5000;
const DOWNLOAD_GRACE=10000;
export async function playCue(s:State,cue:Source,now:number,graceMs=0):Promise<Playing|undefined>{
  const source=cue.source||'';
  if(!source)return;
  const list=s.lists?.[source];
  const ids=(list?.items??[source]).filter(id=>validId.test(id)&&s.tracks?.[id]);
  if(!ids.length)return;
  const start=cue.start??s.epoch??now;
  if(list?.shuffle){
    const sequence=await Promise.all(ids.map(async id=>[id,await hash(source+(cue.seed??start)+id)] as const));
    const order=new Map(sequence);
    ids.sort((a,b)=>order.get(a)!.localeCompare(order.get(b)!));
  }
  const durations=ids.map(id=>s.tracks[id].duration);
  const total=durations.reduce((n,d)=>n+d,0);
  const elapsed=Math.max(0,cue.paused??(now-start));
  const loop=cue.loop??list?.loop??s.tracks[source]?.loop??false;
  const short=!loop&&total<SHORT_WINDOW&&(!!cue.event||total<1000);
  const windowEnd=short?SHORT_WINDOW:total;
  if(!loop&&elapsed>=windowEnd+graceMs)return;
  let offset=short?0:Math.min(elapsed,Math.max(0,total-1))%total,i=0;
  while(i<ids.length-1 && offset>=durations[i])offset-=durations[i++];
  const id=ids[i],track=s.tracks[id];
  return {id,event:!!short,start,offset,duration:track.duration,elapsed,paused:cue.paused!=null,
    volume:(cue.volume??100)*track.volume/10000,loop:loop&&ids.length===1,
    fadeIn:cue.fadeIn??list?.fadeIn??track.fadeIn,fadeOut:cue.fadeOut??list?.fadeOut??track.fadeOut,
    total,next:elapsed-offset+track.duration,previous:(elapsed-offset+total-durations[(i+ids.length-1)%ids.length])%total};
}

function validateFolders(state:State){
  const folders=state.folders===undefined||
    (Array.isArray(state.folders)&&state.folders.length===0)?{}:state.folders;
  if(!folders||typeof folders!=='object'||Array.isArray(folders)||Object.keys(folders).length>1000)
    fail(400,'INVALID_AUDIO_FOLDERS');
  const contains=(id:string)=>validId.test(id)&&Object.hasOwn(folders,id);
  const bytes=new TextEncoder();
  for(const [id,folder] of Object.entries(folders)){
    if(!validId.test(id)||!folder||typeof folder.name!=='string'||!folder.name.trim()||
      bytes.encode(folder.name).length>400||typeof folder.parent!=='string'||
      (folder.parent!==''&&!contains(folder.parent)))fail(400,'INVALID_AUDIO_FOLDER');
  }
  const validated=new Set<string>();
  for(const id of Object.keys(folders)){
    const path=new Set<string>();
    for(let current=id;current&&!validated.has(current);current=folders[current].parent){
      if(path.has(current))fail(400,'AUDIO_FOLDER_CYCLE');
      path.add(current);
    }
    for(const entry of path)validated.add(entry);
  }
  for(const track of Object.values(state.tracks)){
    const id=track.folderId===undefined?'':track.folderId;
    if(typeof id!=='string'||id!==''&&!contains(id))fail(400,'INVALID_AUDIO_TRACK_FOLDER');
  }
}

function validate(state:State,old:State){
  if(!state||!['manual','place'].includes(state.mode)||JSON.stringify(state).length>1500000)fail(400,'INVALID_AUDIO');
  for(const name of ['tracks','lists','pads','channels','places','mix','levels','battles'] as const){
    const values=state[name];
    if(!values||typeof values!=='object'||Object.keys(values).some(id=>['__proto__','constructor','prototype'].includes(id)))fail(400,'INVALID_AUDIO');
  }
  for(const value of [...Object.values(state.mix),...Object.values(state.levels)])
    if(!Number.isInteger(value)||value<0||value>100)fail(400,'INVALID_VOLUME');
  for(const entry of [...Object.values(state.tracks),...Object.values(state.lists),...Object.values(state.pads)])
    if(typeof entry?.name!=='string'||!entry.name.trim())fail(400,'INVALID_AUDIO_NAME');
  for(const entry of [...Object.values(state.tracks),...Object.values(state.lists),...Object.values(state.pads),
    ...Object.values(state.channels),...Object.values(state.places)]){
    for(const [field,limit] of [['volume',100],['fadeIn',60],['fadeOut',60]] as const){
      const n=(entry as Source)?.[field]??0;
      if(!Number.isFinite(n)||n<0||n>limit)fail(400,'INVALID_AUDIO_LEVEL');
    }
  }
  for(const [id,t] of Object.entries(state.tracks)){
    const prior=old.tracks?.[id];
    if(!validId.test(id)||!Number.isInteger(t.duration)||t.duration<1||t.duration>86400000||
      !Number.isInteger(t.parts)||t.parts<1||t.parts>128||
      (prior&&(prior.duration!==t.duration||prior.parts!==t.parts)))fail(400,'INVALID_TRACK');
  }
  validateFolders(state);
  for(const list of Object.values(state.lists))
    if(!Array.isArray(list.items)||list.items.length>500||list.items.some(id=>!validId.test(id)||!state.tracks[id]))fail(400,'INVALID_PLAYLIST');
  for(const [channel,cue] of Object.entries(state.channels)){
    if(!channels.includes(channel as Channel)||!['all','master','pg','place','battle'].includes(cue?.target)||
      !Number.isSafeInteger(cue.start)||!Array.isArray(cue.ids)||typeof cue.source!=='string')fail(400,'INVALID_CUE');
  }
}

async function upload(env:Env,req:Request,campaign:string){
  const size=Number(req.headers.get('content-length')??req.headers.get('x-pokelar-length'));
  if(!req.body||!Number.isSafeInteger(size)||!(size>0&&size<=64*1024**2))fail(413,'INVALID_SIZE');
  const reader=req.body.getReader();
  const prefix:Uint8Array[]=[];
  let length=0;
  while(length<Math.min(size,128)){
    const part=await reader.read();
    if(part.done)fail(400,'INVALID_AUDIO');
    prefix.push(part.value);length+=part.value.byteLength;
  }
  const sample=new Uint8Array(length);
  let p=0;
  for(const bytes of prefix){sample.set(bytes,p);p+=bytes.length;}
  const text=new TextDecoder().decode(sample.subarray(0,128));
  const mime=text.startsWith('RIFF')&&text.slice(8,12)==='WAVE'?'audio/wav':
    text.startsWith('OggS')&&/vorbis|OpusHead/.test(text)?'audio/ogg':
    text.startsWith('ID3')||sample[0]===255&&sample[1]>=224?'audio/mpeg':null;
  if(!mime)fail(400,'INVALID_AUDIO','Usa MP3, WAV o OGG.');
  const id=crypto.randomUUID().replaceAll('-','');
  const key='pokelar/v1/audio/'+campaign+'/'+id;
  const stream=new FixedLengthStream(size);
  const pump=async()=>{
    const writer=stream.writable.getWriter();
    try{
      await writer.write(sample);
      for(;;){
        const part=await reader.read();
        if(part.done)break;
        await writer.write(part.value);
      }
      await writer.close();
    }catch(error){await writer.abort(error);throw error;}
  };
  await Promise.all([env.MEDIA.put(key,stream.readable),pump()]);
  try{await env.DB.prepare('INSERT INTO audio_files VALUES(?,?,?,?)').bind(campaign,id,key,mime).run();}
  catch(error){await env.MEDIA.delete(key);throw error;}
  return response({id});
}

export async function audio(env:Env,req:Request,m:Member,path:string,ctx:ExecutionContext){
  const campaign=m.campaignId,master=m.role==='master',tid=Number(m.trainerId);
  const read=req.method==='GET';
  if(!read&&(!master||req.method!=='POST'))fail(403,'MASTER_REQUIRED');
  if(!read&&path==='/audio/upload')return upload(env,req,campaign);
  const file=path.match(/^\/audio\/file\/([a-f0-9]{32})$/)?.[1];
  if(read?(!file&&path!=='/audio/state'):path!=='/audio/save')fail(404,'AUDIO_ROUTE');
  const query=(sql:string,...args:unknown[])=>env.DB.prepare(sql).bind(campaign,...args);
  // A legacy board can contain track metadata without the corresponding file export.
  const row=await query(`SELECT revision,config,
    (SELECT json_group_array(t.key) FROM json_each(s.config,'$.tracks') t
      WHERE NOT EXISTS (SELECT 1 FROM audio_files a WHERE a.campaign=s.campaign AND a.track=t.key)) missing
    FROM soundboards s WHERE campaign=?`).first<{config:string;revision:number;missing:string}>();
  const missing:string[]=JSON.parse(row?.missing??'[]');
  let revision=row?.revision??0;
  let state:State=JSON.parse(row?.config??'{}');
  const now=Date.now();
  if(!read){
    const body=await req.json<{revision:number;state:State}>();
    if(body.revision!==revision)fail(409,'AUDIO_STALE','Audio modificato da un altro Master.');
    const next=body.state;
    validate(next,state);
    next.epoch=next.mode===(state.mode??'manual')?(state.epoch??now):now;
    // Keep imported references, but require every new ID to belong to this campaign.
    const added=Object.keys(next.tracks).filter(id=>!Object.hasOwn(state.tracks??{},id));
    const saved=await query(`INSERT INTO soundboards(campaign,revision,config)
      SELECT ?,1,? WHERE NOT EXISTS (SELECT 1 FROM json_each(?) j WHERE NOT EXISTS
      (SELECT 1 FROM audio_files a WHERE a.campaign=? AND a.track=j.value))
      ON CONFLICT(campaign) DO UPDATE SET config=excluded.config,revision=soundboards.revision+1
      WHERE soundboards.revision=? RETURNING revision`,JSON.stringify(next),JSON.stringify(added),campaign,revision).first();
    if(!saved)fail(409,'AUDIO_STALE','Traccia non disponibile o regia modificata. Aggiorna la libreria e riprova.');
    state=next;
    revision++;
    ctx.waitUntil(room(env,campaign).fetch('https://room/audio',{method:'POST',body:'[]'}).then(()=>{}));
  }
  const missingTracks=missing.filter(id=>Object.hasOwn(state.tracks??{},id));
  const playable=missingTracks.length?{...state,tracks:{...state.tracks}}:state;
  for(const id of missingTracks)delete playable.tracks[id];
  const base:Partial<Record<Channel,Source>>={};
  let location=0;
  const places=master||state.mode==='place'?(await query('SELECT * FROM audio_places WHERE campaign=? ORDER BY name').all<Place>()).results:[];
  let encounters:Battle[]=[];
  if(master)encounters=(await query('SELECT id,name,status FROM audio_encounters WHERE campaign=? ORDER BY id DESC').all<Battle>()).results;
  else{
    const pos=await query('SELECT location,clocks FROM audio_positions WHERE campaign=? AND trainer=?',tid).first<{location:number;clocks:string}>();
    location=pos?.location??0;
    if(state.mode==='place'&&pos){
      let current=location;
      const seen=new Set<number>();
      while(current&&!seen.has(current)){
        seen.add(current);
        const scene=state.places?.[current];
        if(scene&&scene.mode!=='inherit'){
          if(scene.mode==='custom'){
            const prior:Clock=JSON.parse(pos.clocks);
            const clocks:Clock={};
            for(const ch of ['music','ambient'] as const){
              const source=scene[ch];
              if(!source)continue;
              const start=prior[ch]?.source===source?Math.max(state.epoch,prior[ch].start):now;
              clocks[ch]={source,start};
              base[ch]={...scene,source,start:scene.loop?state.epoch:start};
            }
            const value=JSON.stringify(clocks);
            if(value!==pos.clocks)await env.DB.prepare('UPDATE audio_positions SET clocks=? WHERE campaign=? AND trainer=? AND clocks=?').bind(value,campaign,tid,pos.clocks).run();
          }
          break;
        }
        current=places.find(p=>p.id===current)?.parent??0;
      }
    }
    encounters=(await query(`SELECT e.* FROM audio_encounters e JOIN audio_participants p ON p.battle=e.id AND p.campaign=e.campaign
      WHERE e.campaign=? AND p.trainer=? ORDER BY e.id DESC`,tid).all<Battle>()).results;
    for(const battle of encounters){
      const rule=state.battles?.[battle.id];
      if(!rule?.enabled||battle.status==='draft')continue;
      const cue=battle.status==='ended'?{source:rule[battle.ending],start:battle.ended,event:true,loop:false}:{source:rule.music,start:battle.started};
      if(!cue.source||battle.status==='ended'&&!await playCue(playable,cue,now))continue;
      base.music=cue;break;
    }
  }
  const play:Partial<Record<Channel,Partial<Playing>>>={};
  for(const ch of channels){
    const cue=state.channels?.[ch];
    const applies=cue&&(master||cue.target==='all'||cue.target==='pg'&&cue.ids.includes(tid)||
      cue.target==='place'&&cue.place===location||cue.target==='battle'&&encounters.some(e=>e.id===cue.battle));
    const playing:Partial<Playing>|undefined=(applies?await playCue(playable,{...cue,event:ch==='fx'},now):undefined)??
      (base[ch]?await playCue(playable,base[ch]!,now):undefined);
    if(!playing)continue;
    playing.volume=playing.volume!*(state.mix?.master??80)*(state.mix?.[ch]??100)*(state.levels?.[tid]??100)/1000000;
    if(!master){delete playing.previous;delete playing.next;delete playing.total;delete playing.elapsed;}
    play[ch]=playing;
  }
  if(file){
    let authorized=!!master||Object.values(play).some(p=>p.id===file);
    if(!authorized&&playable.tracks?.[file]){
      // Keep strict per-recipient authorization while allowing a short download grace window
      // after a sound effect or short clip finishes so /api/audio/file does not race /api/audio/state.
      const candidates:Source[]=[];
      for(const ch of channels){
        const cue=state.channels?.[ch];
        const applies=cue&&(cue.target==='all'||cue.target==='pg'&&cue.ids.includes(tid)||
          cue.target==='place'&&cue.place===location||cue.target==='battle'&&encounters.some(e=>e.id===cue.battle));
        if(applies)candidates.push({...cue,event:ch==='fx'});
        if(base[ch])candidates.push(base[ch]!);
      }
      for(const c of candidates){
        const recent=await playCue(playable,c,now,DOWNLOAD_GRACE);
        if(recent?.id===file){authorized=true;break;}
      }
    }
    if(!playable.tracks?.[file]||!authorized)fail(404,'MEDIA_NOT_AVAILABLE');
    const r=await query('SELECT object_key,mime FROM audio_files WHERE campaign=? AND track=?',file).first<{object_key:string;mime:string}>();
    if(!r)fail(404,'MEDIA_NOT_AVAILABLE');
    const track=await env.MEDIA.get(r.object_key);
    if(!track)fail(503,'RESOURCE_MISSING');
    return new Response(track.body,{headers:{...privateHeaders,'content-type':r.mime,'content-length':String(track.size)}});
  }
  if(!master)return response({ready:true,now,play});
  const people=await query("SELECT id,name FROM trainers WHERE campaign=? AND trainerType='PG' ORDER BY name").all();
  const same=read&&new URL(req.url).searchParams.get('knownRevision')===String(revision);
  return response({ready:true,now,play,revision,missingTracks,people:people.results,locations:places,encounters,...(same?{sameConfig:true}:{state})});
}
