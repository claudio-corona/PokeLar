import {machineryAssetId} from './machinery.ts';
import {fail,membershipSQL,type Env,type Member} from './auth.ts';
import {playerLocation} from './locations.ts';

const maxSize=5*1024*1024;
const prefix='/api/media/asset/';
export async function uploadMachinery(env:Env,m:Member,account:string,file:File){
  if(m.role!=='master')fail(403,'MASTER_REQUIRED');
  if(!file.size||file.size>maxSize)fail(400,'INVALID_MACHINE_IMAGE');
  const head=String.fromCharCode(...new Uint8Array(await file.slice(0,16).arrayBuffer()));
  const mime=head.startsWith('\x89PNG\r\n\x1a\n')?'image/png':
    head.startsWith('\xff\xd8\xff')?'image/jpeg':/^GIF8[79]a/.test(head)?'image/gif':
    head.startsWith('RIFF')&&head.slice(8,12)==='WEBP'?'image/webp':null;
  if(!mime)fail(400,'UNSUPPORTED_MACHINE_IMAGE');
  const id=crypto.getRandomValues(new Uint32Array(1))[0]+4294967296;
  const key='pokelar/machinery/'+crypto.randomUUID();
  await env.MEDIA.put(key,file.stream(),{httpMetadata:{contentType:mime}});
  try{
    const saved=await env.DB.prepare(`INSERT INTO scene_machinery_media SELECT ?,?,?,? WHERE EXISTS(
      SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)`)
      .bind(m.campaignId,id,key,mime,m.campaignId,account,m.revision).run();
    if(!saved.meta.changes)fail(403,'MASTER_REQUIRED');
  }catch(error){
    await env.MEDIA.delete(key);
    throw error;
  }
  return {asset:{id,assetType:'machinery_image',url:prefix+id,originalFilename:file.name,mimeType:mime,sizeBytes:file.size}};
}

export async function machineryMedia(env:Env,m:Member,id:number){
  const media=await env.DB.prepare('SELECT object_key,mime FROM scene_machinery_media WHERE campaign=? AND asset=?')
    .bind(m.campaignId,id).first<{object_key:string;mime:string}>();
  if(!media)return null;
  if(m.role!=='master'){
    const projection=await playerLocation(env.DB,m,new Request('https://worker/locations/me'));
    if(!projection.pois.some(poi=>poi.entity?.category==='machine'&&poi.entity.interactions.some(
      action=>machineryAssetId(action.machinery?.backgroundImageUrl)===id)))fail(404,'MEDIA_NOT_FOUND');
  }
  const object=await env.MEDIA.get(media.object_key);
  if(!object)fail(404,'MEDIA_NOT_FOUND');
  return new Response(object.body,{headers:{'content-type':media.mime,'cache-control':'private, no-store',
    'x-content-type-options':'nosniff'}});
}
