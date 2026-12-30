import {fail,membershipSQL,type Env,type Member} from './auth.ts';
import {servePortrait,type Portrait} from './portrait-media.ts';

const maxFileSize=5*1024*1024;

export const personalScreensaverUrl=(asset:number)=>'/api/media/screensaver/'+asset;

export async function personalScreensaver(env:Env,m:Member,asset:number){
  const media=await env.DB.prepare(`SELECT object_key,mime FROM scene_screensaver_overrides
    WHERE campaign=? AND asset=? AND (?='master' OR trainer=?)`)
    .bind(m.campaignId,asset,m.role,m.trainerId).first<Portrait>();
  return servePortrait(env.MEDIA,media??undefined);
}

async function screensaverFile(req:Request){
  const limit=maxFileSize+65536;
  const type=req.headers.get('content-type');
  if(!type?.toLowerCase().startsWith('multipart/form-data;')||!req.body)fail(400,'INVALID_SCREENSAVER');
  if(Number(req.headers.get('content-length'))>limit)fail(413,'FILE_TOO_LARGE');
  const reader=req.body.getReader(),chunks:Uint8Array<ArrayBuffer>[]=[];
  let length=0;
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      length+=value.byteLength;
      if(length>limit){await reader.cancel();fail(413,'FILE_TOO_LARGE');}
      chunks.push(new Uint8Array(value));
    }
  }finally{reader.releaseLock();}
  const form=await new Response(new Blob(chunks),{headers:{'content-type':type}}).formData().catch(()=>null);
  const file:unknown=form?.get('file');
  if(form?.get('assetType')!=='screensaver'||!(file instanceof File)||!file.size||file.size>maxFileSize)
    fail(400,'INVALID_SCREENSAVER');
  const head=String.fromCharCode(...new Uint8Array(await file.slice(0,16).arrayBuffer()));
  const mime=head.startsWith('\x89PNG\r\n\x1a\n')?'image/png':
    head.startsWith('\xff\xd8\xff')?'image/jpeg':/^GIF8[79]a/.test(head)?'image/gif':
    head.startsWith('RIFF')&&head.slice(8,12)==='WEBP'?'image/webp':null;
  if(!mime)fail(400,'UNSUPPORTED_FORMAT');
  return {file,mime};
}

export async function changePersonalScreensaver(
  env:Env,
  m:Member,
  account:string,
  req:Request,
  onChange:()=>void,
  remove:boolean,
  preset?:unknown,
){
  if(m.role!=='trainer'||!m.trainerId||m.status!=='active')fail(403,'TRAINER_REQUIRED');
  if(preset!==undefined&&(typeof preset!=='string'||!['/screensaver.png','/Silph.PNG','/Silph-Bianco.PNG'].includes(preset)))fail(400,'INVALID_SCREENSAVER');
  if(preset===undefined&&req.method!==(remove?'DELETE':'POST'))fail(405,'METHOD');
  const uploaded=remove?null:await screensaverFile(req);
  const id=uploaded?crypto.getRandomValues(new Uint32Array(1))[0]+4294967296:null;
  const key=uploaded?'pokelar/screensaver/'+crypto.randomUUID():null;
  const mime=uploaded?.mime??null;
  const c=m.campaignId,t=m.trainerId;
  if(uploaded&&key&&mime)await env.MEDIA.put(key,uploaded.file.stream(),{httpMetadata:{contentType:mime}});
  try{
    const [previous,saved]=await env.DB.batch([
      env.DB.prepare('SELECT object_key FROM scene_screensaver_overrides WHERE campaign=? AND trainer=?').bind(c,t),
      env.DB.prepare(`INSERT INTO scene_screensaver_overrides SELECT ?,?,?,?,?,? WHERE EXISTS(
        SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND trainerId=? AND role='trainer'
          AND status='active' AND revision=?)
        ON CONFLICT(campaign,trainer) DO UPDATE SET asset=excluded.asset,object_key=excluded.object_key,mime=excluded.mime,preset=excluded.preset`)
        .bind(c,t,id,key,mime,preset===undefined||preset==='/screensaver.png'?null:String(preset),c,account,t,m.revision),
      env.DB.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1')
        .bind(c,account,(remove?'screensaver.remove/':'screensaver.upload/')+t),
    ]);
    if(!saved.meta.changes)fail(403,'TRAINER_REQUIRED');
    const old=(previous.results[0] as {object_key?:unknown}|undefined)?.object_key;
    if(typeof old==='string'&&old.startsWith('pokelar/screensaver/'))await env.MEDIA.delete(old).catch(()=>{});
  }catch(error){
    if(key){
      const linked=await env.DB.prepare('SELECT 1 FROM scene_screensaver_overrides WHERE object_key=?').bind(key).first()
        .catch(()=>true);
      if(!linked)await env.MEDIA.delete(key);
    }
    throw error;
  }
  onChange();
  const url=id?personalScreensaverUrl(id):null;
  return uploaded&&id&&url?{
    asset:{
      id,
      assetType:'screensaver',
      url,
      originalFilename:uploaded.file.name,
      mimeType:mime,
      sizeBytes:uploaded.file.size,
    },
    screensaverUrl:url,
  }:{};
}
