import {fail,membershipSQL,type Env,type Member} from './auth.ts';

export type Portrait={trainer:number;asset:number|null;object_key:string;mime:string};
const maxFileSize=5*1024*1024;

export async function servePortrait(bucket:R2Bucket,asset:Pick<Portrait,'object_key'|'mime'>|undefined){
  if(!asset)fail(404,'MEDIA_NOT_AVAILABLE');
  const object=await bucket.get(asset.object_key);
  if(!object)fail(404,'MEDIA_NOT_AVAILABLE');
  return new Response(object.body,{headers:{'content-type':asset.mime,'cache-control':'private, no-store',
    'x-content-type-options':'nosniff'}});
}

export const personalPortraitUrl=(asset:number)=>'/api/media/portrait/'+asset;
export const importedSelfPortraitUrl='/api/media/portrait/self';

export async function selfImportedPortrait(env:Env,m:Member){
  if(m.role!=='trainer'||!m.trainerId)return servePortrait(env.MEDIA,undefined);
  const portrait=await env.DB.prepare(`SELECT p.object_key,p.mime FROM scene_portraits p
    JOIN trainers t ON t.campaign=p.campaign AND t.id=p.trainer
    WHERE p.campaign=? AND p.trainer=? AND NOT EXISTS(
      SELECT 1 FROM scene_portrait_overrides o WHERE o.campaign=p.campaign AND o.trainer=p.trainer)`)
    .bind(m.campaignId,Number(m.trainerId)).first<Pick<Portrait,'object_key'|'mime'>>();
  return servePortrait(env.MEDIA,portrait??undefined);
}

export async function personalPortrait(env:Env,m:Member,asset:number){
  const media=await env.DB.prepare(`SELECT object_key,mime FROM scene_portrait_overrides
    WHERE campaign=? AND asset=? AND (?='master' OR trainer=?)`)
    .bind(m.campaignId,asset,m.role,m.trainerId).first<Portrait>();
  return servePortrait(env.MEDIA,media??undefined);
}

async function portraitFile(req:Request){
  const limit=maxFileSize+65536;
  const type=req.headers.get('content-type');
  if(!type?.toLowerCase().startsWith('multipart/form-data;')||!req.body)fail(400,'INVALID_PORTRAIT');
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
  if(form?.get('assetType')!=='trainer_avatar'||!(file instanceof File)||!file.size||file.size>maxFileSize)
    fail(400,'INVALID_PORTRAIT');
  const head=String.fromCharCode(...new Uint8Array(await file.slice(0,16).arrayBuffer()));
  const mime=head.startsWith('\x89PNG\r\n\x1a\n')?'image/png':
    head.startsWith('\xff\xd8\xff')?'image/jpeg':/^GIF8[79]a/.test(head)?'image/gif':
    head.startsWith('RIFF')&&head.slice(8,12)==='WEBP'?'image/webp':null;
  if(!mime)fail(400,'UNSUPPORTED_FORMAT');
  return {file,mime};
}

export async function changePersonalPortrait(env:Env,m:Member,account:string,req:Request,onChange:()=>void,remove:boolean){
  if(m.role!=='trainer'||!m.trainerId||m.status!=='active')fail(403,'TRAINER_REQUIRED');
  if(req.method!==(remove?'DELETE':'POST'))fail(405,'METHOD');
  const uploaded=remove?null:await portraitFile(req);
  const id=uploaded?crypto.getRandomValues(new Uint32Array(1))[0]+4294967296:null;
  const key=uploaded?'pokelar/portrait/'+crypto.randomUUID():null;
  const mime=uploaded?.mime??null;
  const c=m.campaignId,t=m.trainerId;
  if(uploaded&&key&&mime)await env.MEDIA.put(key,uploaded.file.stream(),{httpMetadata:{contentType:mime}});
  try{
    const [saved]=await env.DB.batch([
      env.DB.prepare(`INSERT INTO scene_portrait_overrides SELECT ?,?,?,?,? WHERE EXISTS(
        SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND trainerId=? AND role='trainer'
          AND status='active' AND revision=?)
        ON CONFLICT(campaign,trainer) DO UPDATE SET asset=excluded.asset,object_key=excluded.object_key,mime=excluded.mime`)
        .bind(c,t,id,key,mime,c,account,t,m.revision),
      env.DB.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1')
        .bind(c,account,(remove?'portrait.remove/':'portrait.upload/')+t)
    ]);
    if(!saved.meta.changes)fail(403,'TRAINER_REQUIRED');
  }catch(error){
    if(key){
      const linked=await env.DB.prepare('SELECT 1 FROM scene_portrait_overrides WHERE object_key=?').bind(key).first()
        .catch(()=>true);
      if(!linked)await env.MEDIA.delete(key);
    }
    throw error;
  }
  onChange();
  return uploaded&&id?{asset:{id,assetType:'trainer_avatar',url:personalPortraitUrl(id),
    originalFilename:uploaded.file.name,mimeType:mime,sizeBytes:uploaded.file.size}}:{};
}
