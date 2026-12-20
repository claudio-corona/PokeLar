import {fail,hash,membershipSQL,type Env,type Member} from './auth.ts';
import {equippedModuleLevel,type Module} from './devices.ts';
import {trainerInBattle} from './locations.ts';

const MAX_CAMERA_BYTES=5*1024*1024;
const ALLOWED_MIMES=new Set(['image/png','image/jpeg','image/webp','image/gif']);
const REQUEST_KEY_PATTERN=/^[A-Za-z0-9_-]{16,80}$/;

type CameraAssetRow={
  location:number;
  asset:number;
  object_key:string;
  mime:string;
  filename:string;
  size_bytes:number;
  room_name:string;
};

export function detectImageMime(bytes:Uint8Array):string{
  if(bytes.byteLength>=8&&bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47&&
    bytes[4]===0x0d&&bytes[5]===0x0a&&bytes[6]===0x1a&&bytes[7]===0x0a)return 'image/png';
  if(bytes.byteLength>=3&&bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff)return 'image/jpeg';
  if(bytes.byteLength>=6){
    const sig=String.fromCharCode(bytes[0],bytes[1],bytes[2],bytes[3],bytes[4],bytes[5]);
    if(sig==='GIF87a'||sig==='GIF89a')return 'image/gif';
  }
  if(bytes.byteLength>=12){
    const riff=String.fromCharCode(bytes[0],bytes[1],bytes[2],bytes[3]);
    const webp=String.fromCharCode(bytes[8],bytes[9],bytes[10],bytes[11]);
    if(riff==='RIFF'&&webp==='WEBP')return 'image/webp';
  }
  return '';
}

function cameraGuardSql(){
  return `EXISTS(
    SELECT 1
    FROM trainers t
    JOIN roster r ON r.campaign=t.campaign AND r.trainer=t.id
    JOIN scene_positions p ON p.campaign=t.campaign AND p.trainer=t.id
    JOIN location_directory d ON d.campaign=p.campaign AND d.location=p.location
    JOIN camera_location_assets ca ON ca.campaign=d.campaign AND ca.location=d.location
    LEFT JOIN scene_location_acl a ON a.campaign=d.campaign AND a.trainer=t.id AND a.location=d.location
    WHERE t.campaign=? AND t.id=? AND t.trainerType='PG' AND t.powered=1
      AND ca.location=? AND ca.asset=?
      AND EXISTS(SELECT 1 FROM json_each(r.state,'$.modules') m WHERE m.value->>'$.moduleId'='CAMERA'
        AND m.value->>'$.enabled'=1 AND m.value->>'$.equippedSlot' BETWEEN 1 AND 3 AND m.value->>'$.level' BETWEEN 1 AND 3)
      AND NOT ${trainerInBattle}
      AND CAST(json_extract(d.master_view,'$.is_published') AS INTEGER)=1
      AND CAST(json_extract(d.master_view,'$.is_secret') AS INTEGER)=0
      AND coalesce(a.allowed,
        CAST(json_extract(d.master_view,'$.is_secret') AS INTEGER)=0
        AND CAST(json_extract(d.master_view,'$.discovery_blocked') AS INTEGER)=0)=1
      AND NOT EXISTS(SELECT 1 FROM scene_maps sm WHERE sm.asset=ca.asset)
      AND NOT EXISTS(SELECT 1 FROM camera_location_assets other
        JOIN location_directory od ON od.campaign=other.campaign AND od.location=other.location
        WHERE other.object_key=ca.object_key AND (
          other.campaign<>ca.campaign
          OR CAST(json_extract(od.master_view,'$.is_published') AS INTEGER)<>1
          OR CAST(json_extract(od.master_view,'$.is_secret') AS INTEGER)<>0
        ))
      AND NOT EXISTS(SELECT 1 FROM archive_files af WHERE af.object_key=ca.object_key AND af.campaign<>ca.campaign)
  )`;
}

async function resolveCameraSource(db:D1Database,member:Member):Promise<{asset:CameraAssetRow;locationId:number;name:string}|null>{
  if(member.role!=='trainer'||!member.trainerId)return null;
  const device=await db.prepare(`SELECT t.powered,r.state->'modules' modules,${trainerInBattle} suspended
    FROM trainers t
    JOIN roster r ON r.campaign=t.campaign AND r.trainer=t.id
    WHERE t.campaign=? AND t.id=? AND t.trainerType='PG'`)
    .bind(member.campaignId,member.trainerId,member.campaignId,member.trainerId)
    .first<{powered:number;modules:string|null;suspended:number}>();
  if(!device?.powered||device.suspended)return null;
  const modules=JSON.parse(device.modules??'[]') as Module[];
  if(equippedModuleLevel(modules,'CAMERA')<1)return null;

  const row=await db.prepare(`SELECT ca.location,ca.asset,ca.object_key,ca.mime,ca.filename,ca.size_bytes,
      coalesce(nullif(json_extract(d.master_view,'$.public_name'),''),json_extract(d.master_view,'$.name')) room_name
    FROM scene_positions p
    JOIN location_directory d ON d.campaign=p.campaign AND d.location=p.location
    JOIN camera_location_assets ca ON ca.campaign=d.campaign AND ca.location=d.location
    LEFT JOIN scene_location_acl a ON a.campaign=d.campaign AND a.trainer=p.trainer AND a.location=d.location
    WHERE p.campaign=? AND p.trainer=?
      AND CAST(json_extract(d.master_view,'$.is_published') AS INTEGER)=1
      AND CAST(json_extract(d.master_view,'$.is_secret') AS INTEGER)=0
      AND coalesce(a.allowed,
        CAST(json_extract(d.master_view,'$.is_secret') AS INTEGER)=0
        AND CAST(json_extract(d.master_view,'$.discovery_blocked') AS INTEGER)=0)=1
      AND NOT EXISTS(SELECT 1 FROM scene_maps sm WHERE sm.asset=ca.asset)
      AND NOT EXISTS(SELECT 1 FROM camera_location_assets other
        JOIN location_directory od ON od.campaign=other.campaign AND od.location=other.location
        WHERE other.object_key=ca.object_key AND (
          other.campaign<>ca.campaign
          OR CAST(json_extract(od.master_view,'$.is_published') AS INTEGER)<>1
          OR CAST(json_extract(od.master_view,'$.is_secret') AS INTEGER)<>0
        ))
      AND NOT EXISTS(SELECT 1 FROM archive_files af WHERE af.object_key=ca.object_key AND af.campaign<>ca.campaign)`)
    .bind(member.campaignId,member.trainerId)
    .first<CameraAssetRow>();
  if(!row||!ALLOWED_MIMES.has(row.mime)||row.size_bytes<1||row.size_bytes>MAX_CAMERA_BYTES)return null;
  return {asset:row,locationId:row.location,name:row.room_name};
}

async function readVerifiedCameraBytes(env:Env,asset:CameraAssetRow):Promise<Uint8Array>{
  const object=await env.MEDIA.get(asset.object_key);
  if(!object)fail(404,'MEDIA_NOT_AVAILABLE','Immagine non disponibile.');
  const buffer=new Uint8Array(await object.arrayBuffer());
  if(buffer.byteLength<1||buffer.byteLength>MAX_CAMERA_BYTES||buffer.byteLength!==asset.size_bytes){
    fail(404,'MEDIA_NOT_AVAILABLE','Immagine non disponibile.');
  }
  if(detectImageMime(buffer)!==asset.mime){
    fail(404,'MEDIA_NOT_AVAILABLE','Immagine non disponibile.');
  }
  return buffer;
}

async function sha256Hex(bytes:Uint8Array):Promise<string>{
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}

export async function currentCamera(db:D1Database,member:Member){
  if(member.role!=='trainer'||!member.trainerId)fail(403,'CAMERA_FORBIDDEN','CAMERA non disponibile.');
  const source=await resolveCameraSource(db,member);
  return {
    image:source?{
      name:source.name,
      assetId:source.asset.asset,
      locationId:source.locationId,
      path:'/api/media/camera/'+source.asset.asset
    }:null
  };
}

export async function serveCameraMedia(env:Env,member:Member,assetId:number){
  if(member.role!=='trainer'||!member.trainerId)fail(403,'CAMERA_FORBIDDEN','CAMERA non disponibile.');
  if(!Number.isSafeInteger(assetId)||assetId<1)fail(400,'INVALID_ASSET');
  const source=await resolveCameraSource(env.DB,member);
  if(!source||source.asset.asset!==assetId)fail(404,'MEDIA_NOT_AVAILABLE','Immagine non disponibile.');
  const bytes=await readVerifiedCameraBytes(env,source.asset);
  return new Response(bytes,{
    headers:{
      'content-type':source.asset.mime,
      'content-length':String(bytes.byteLength),
      'cache-control':'private, no-store',
      'x-content-type-options':'nosniff',
      'content-security-policy':"default-src 'none'; frame-ancestors 'self'"
    }
  });
}

export async function captureCamera(
  env:Env,
  member:Member,
  accountId:string,
  req:Request,
  notifyArchive:(tags:string[])=>void
){
  if(member.role!=='trainer'||!member.trainerId)fail(403,'CAMERA_FORBIDDEN','CAMERA non disponibile.');
  const raw=await req.json<unknown>();
  if(!raw||typeof raw!=='object'||Array.isArray(raw))fail(400,'INVALID_CAMERA_REQUEST','Richiesta CAMERA non valida.');
  const body=raw as Record<string,unknown>;
  const keys=Object.keys(body);
  if(keys.some(k=>k!=='assetId'&&k!=='locationId'&&k!=='requestKey'))fail(400,'INVALID_CAMERA_REQUEST','Richiesta CAMERA non valida.');
  const assetId=body.assetId,locationId=body.locationId,requestKey=body.requestKey;
  if(typeof assetId!=='number'||!Number.isSafeInteger(assetId)||assetId<1||
    typeof locationId!=='number'||!Number.isSafeInteger(locationId)||locationId<1||
    typeof requestKey!=='string'||!REQUEST_KEY_PATTERN.test(requestKey)){
    fail(400,'INVALID_CAMERA_REQUEST','Richiesta CAMERA non valida.');
  }

  const db=env.DB,campaign=member.campaignId,trainerId=Number(member.trainerId);
  const existing=await db.prepare(`SELECT document_id,asset_id,location_id FROM archive_camera_captures
    WHERE campaign=? AND trainer_id=? AND request_key=?`)
    .bind(campaign,trainerId,requestKey)
    .first<{document_id:number;asset_id:number;location_id:number}>();
  if(existing){
    if(existing.asset_id!==assetId||existing.location_id!==locationId){
      fail(409,'CAMERA_REQUEST_CONFLICT','Ricevuta CAMERA già utilizzata.');
    }
    return {documentId:existing.document_id};
  }

  const source=await resolveCameraSource(db,member);
  if(!source||source.asset.asset!==assetId||source.locationId!==locationId){
    fail(409,'CAMERA_IMAGE_UNAVAILABLE','Immagine non disponibile nel luogo corrente.');
  }
  const bytes=await readVerifiedCameraBytes(env,source.asset);
  const storageHash=await hash(source.asset.object_key);
  const contentHash=await sha256Hex(bytes);
  const title=`Foto · ${source.name}`.slice(0,255);
  const metadata=JSON.stringify({
    title,
    category:'image',
    visibility:'restricted',
    ownerTrainerId:trainerId,
    contentType:source.asset.mime,
    originalFilename:source.asset.filename,
    fileSizeBytes:source.asset.size_bytes,
    createdAt:new Date().toISOString()
  });
  const permissions=JSON.stringify({[member.trainerId]:false});

  try{
    const results=await db.batch<{id:number}>([
      db.prepare('INSERT OR IGNORE INTO archive_files(campaign,ref,object_key,mime) VALUES(?,?,?,?)')
        .bind(campaign,source.asset.object_key,source.asset.object_key,source.asset.mime),
      db.prepare(`INSERT INTO documents(campaign,metadata,permissions,file_ref,rev)
        SELECT ?,?,?,?,0 WHERE ${cameraGuardSql()}
          AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND trainerId=?
            AND role='trainer' AND status='active' AND revision=?) RETURNING id`)
        .bind(campaign,metadata,permissions,source.asset.object_key,
          campaign,trainerId,locationId,assetId,campaign,trainerId,campaign,accountId,member.trainerId,member.revision),
      db.prepare(`INSERT INTO archive_camera_captures(campaign,document_id,trainer_id,asset_id,location_id,request_key,storage_hash,content_hash)
        SELECT ?,last_insert_rowid(),?,?,?,?,?,? WHERE changes()=1`)
        .bind(campaign,trainerId,assetId,locationId,requestKey,storageHash,contentHash),
      db.prepare(`INSERT INTO audit(campaign,account,action)
        SELECT ?,?,'camera.capture' WHERE changes()=1`)
        .bind(campaign,accountId)
    ]);
    const inserted=results[1]?.results[0];
    if(!inserted)fail(409,'CAMERA_IMAGE_UNAVAILABLE','Immagine non disponibile nel luogo corrente.');
    notifyArchive(['master',member.trainerId]);
    return {documentId:inserted.id};
  }catch(error){
    if(error instanceof Response)throw error;
    const race=await db.prepare(`SELECT document_id,asset_id,location_id FROM archive_camera_captures
      WHERE campaign=? AND trainer_id=? AND request_key=?`)
      .bind(campaign,trainerId,requestKey)
      .first<{document_id:number;asset_id:number;location_id:number}>();
    if(race){
      if(race.asset_id!==assetId||race.location_id!==locationId){
        fail(409,'CAMERA_REQUEST_CONFLICT','Ricevuta CAMERA già utilizzata.');
      }
      return {documentId:race.document_id};
    }
    throw error;
  }
}
