import {fail,membershipSQL,type Env,type Member} from './auth.ts';
import {redactMapPng} from './map-mask.ts';

export async function uploadLocationMap(env:Env,m:Member,account:string,file:File){
  if(m.role!=='master')fail(403,'MASTER_ONLY');
  if(file.size<33||file.size>5242880)fail(400,'INVALID_MAP_FILE');
  const bytes=await file.arrayBuffer(),header=new DataView(bytes);
  const width=header.getUint32(16),height=header.getUint32(20);
  let normalized:Uint8Array;
  try{normalized=await redactMapPng(bytes,width,height,true,[]);}
  catch{fail(400,'INVALID_MAP_PNG','Carica una planimetria PNG RGB o RGBA a 8 bit, senza interlacciamento.');}
  const id=crypto.getRandomValues(new Uint32Array(1))[0]+4294967296;
  const key='pokelar/location/'+crypto.randomUUID();
  await env.MEDIA.put(key,normalized,{httpMetadata:{contentType:'image/png'}});
  try{
    const [saved]=await env.DB.batch([
      env.DB.prepare(`INSERT INTO scene_map_assets SELECT ?,?,?,'image/png' WHERE EXISTS(
        SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND revision=? AND status='active')`)
        .bind(m.campaignId,id,key,m.campaignId,account,m.revision),
      env.DB.prepare('INSERT INTO scene_map_uploads SELECT ?,?,?,? WHERE changes()=1').bind(m.campaignId,id,width,height)
    ]);
    if(!saved.meta.changes)fail(403,'MASTER_ONLY');
  }catch(error){
    const linked=await env.DB.prepare('SELECT 1 FROM scene_map_assets WHERE campaign=? AND asset=? AND object_key=?')
      .bind(m.campaignId,id,key).first().catch(()=>true);
    if(!linked)await env.MEDIA.delete(key);
    throw error;
  }
  return {asset:{id,assetType:'location_image',url:'/api/media/asset/'+id,originalFilename:file.name,mimeType:'image/png',sizeBytes:file.size}};
}
