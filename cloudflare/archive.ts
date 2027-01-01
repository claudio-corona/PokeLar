import {uploadLocationMap} from './location-map-upload.ts';
import {uploadMachinery} from './machinery-media.ts';
import {fail,membershipSQL,type Member,type Env} from './auth.ts';

type Doc={id:number;metadata:string;permissions:string;file_ref:string|null;rev:number};
type Data=Record<string,unknown>;
function label(value:unknown,limit=120){
  if(typeof value!=='string'||!value.trim()||[...value.trim()].length>limit)fail(400,'INVALID_LABEL');
  return value.trim();
}
async function recipients(db:D1Database,c:string,value:unknown){
  if(!Array.isArray(value)||value.some(id=>!Number.isSafeInteger(id)||id<=0))fail(400,'INVALID_RECIPIENTS');
  const ids=[...new Set<number>(value)];
  const count=await db.prepare('SELECT count(*) n FROM trainers WHERE campaign=? AND id IN (SELECT value FROM json_each(?))')
    .bind(c,JSON.stringify(ids)).first<number>('n');
  if(ids.length!==count)fail(404,'UNKNOWN_TRAINER');
  return ids;
}
async function list(db:D1Database,c:string,t:string|null){
  const access=t?'$."'+t+'"':'$';
  const [folders,docs]=await db.batch<Data>([
    db.prepare(`SELECT label,recipients FROM folders WHERE campaign=? AND
      (? IS NULL OR EXISTS(SELECT 1 FROM json_each(recipients) WHERE value=CAST(? AS INTEGER))) ORDER BY label`).bind(c,t,t),
    db.prepare(`SELECT d.id,d.metadata,d.permissions,f.ref file_ref FROM documents d LEFT JOIN archive_files f
      ON f.campaign=d.campaign AND f.ref=d.file_ref WHERE d.campaign=? AND json_type(d.permissions,?) IS NOT NULL ORDER BY d.id DESC`).bind(c,access)
  ]);
  const labels=folders.results.map(r=>r.label);
  const documents=docs.results.map(row=>{
    const d=JSON.parse(String(row.metadata)),p=JSON.parse(String(row.permissions));
    if(t){delete d.masterNotes;if(!labels.includes(d.folderLabel))d.folderLabel=null;}
    return {...d,id:row.id,assignedTrainerIds:t?[]:Object.keys(p).map(Number),canShare:!t||p[t]===true,
      fileUrl:row.file_ref?'/api/media/'+(t?'':'admin/')+'archive/'+row.id:null};
  });
  if(t)return {documents,folders:labels};
  const rocketFolder=await db.prepare('SELECT folder FROM nero WHERE campaign=?').bind(c).first<string>('folder');
  return {documents,folders:labels,rocketFolder,folderSettings:folders.results.map(r=>({
    label:r.label,visibility:'restricted',assignedTrainerIds:JSON.parse(String(r.recipients))
  }))};
}
export async function archive(env:Env,m:Member,account:string,req:Request,path:string,notify:(tags:string[])=>void){
  const db=env.DB,c=m.campaignId,t=m.trainerId,method=req.method;
  const admin=path.startsWith('/admin/')||path.startsWith('/media/admin/');
  if(admin?m.role!=='master':!t)fail(403,'ACCESS_DENIED');
  if(method==="GET"&&/^\/media\/admin\/attachment\/\d+$/.test(path)){
    const file=await db.prepare("SELECT object_key,mime FROM uploads WHERE campaign=? AND id=? AND kind='archive_doc'")
      .bind(c,path.split("/").pop()).first<{object_key:string;mime:string}>();
    if(!file)fail(404,"NOT_FOUND");
    return stream(env,file);
  }
  const media=/^\/media\/(?:admin\/)?archive\/(\d+)$/.exec(path);
  if(media&&method==='GET'){
    const file=await db.prepare(`SELECT object_key,mime FROM documents d JOIN archive_files f ON f.campaign=d.campaign
      AND f.ref=d.file_ref WHERE d.campaign=? AND d.id=? AND json_type(permissions,?) IS NOT NULL`)
      .bind(c,media[1],t?'$."'+t+'"':'$').first<{object_key:string;mime:string}>();
    if(!file)fail(404,'NOT_FOUND');
    return stream(env,file);
  }
  if(method==='GET'&&(path==='/archive/my'||path==='/admin/archive'))return list(db,c,t);
  const b=method==='DELETE'?{}:await req.json<Data>();
  if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'INVALID_BODY');
  const copy=/^\/archive\/(\d+)\/copy$/.exec(path);
  if(copy&&method==='POST'){
    const [target]=await recipients(db,c,[b.recipientTrainerId]);
    if(target===Number(t))fail(400,'SAME_TRAINER');
    const recipient='$."'+target+'"';
    const [saved]=await db.batch<{id:number}>([
      db.prepare(`UPDATE documents SET permissions=json_insert(permissions,?,json('false')),
        rev=rev+(json_type(permissions,?) IS NULL)
        WHERE campaign=? AND id=? AND json_type(permissions,?)='true'
          AND EXISTS(SELECT 1 FROM trainers WHERE campaign=? AND id=?)
          AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='trainer'
            AND trainerId=? AND revision=?) RETURNING id`)
        .bind(recipient,recipient,c,copy[1],'$."'+t+'"',c,target,c,account,t,m.revision),
      db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1')
        .bind(c,account,'copy_archive_doc/'+copy[1]+'/'+target)
    ]);
    const changed=saved.results[0];
    if(!changed)fail(403,'CANNOT_SHARE');
    notify(['master',String(target)]);
    return changed;
  }
  if(!admin)fail(405,'METHOD');
  if(b.visibility!=null&&b.visibility!=='restricted')fail(400,'INVALID_VISIBILITY');
  if(path==='/admin/archive/rocket-folder'&&method==='PUT'){
    const folder=b.folder??null;
    if(folder!==null&&(typeof folder!=='string'||!/^PC-\S/i.test(folder)||
      !await db.prepare('SELECT 1 FROM folders WHERE campaign=? AND label=?').bind(c,folder).first()))fail(400,'INVALID_FOLDER');
    await db.prepare('INSERT INTO nero VALUES(?,?) ON CONFLICT(campaign) DO UPDATE SET folder=excluded.folder').bind(c,folder).run();
    return {folder};
  }
  if(path==='/admin/archive/folders'&&['POST','PUT'].includes(method)){
    const ids=await recipients(db,c,b.assignedTrainerIds??[]);
    const previous=await db.prepare('SELECT recipients FROM folders WHERE campaign=? AND label=?')
      .bind(c,label(b.label)).first<string>('recipients');
    await db.prepare(`INSERT INTO folders VALUES(?,?,?) ON CONFLICT(campaign,label) DO UPDATE SET recipients=excluded.recipients WHERE ?=1`)
      .bind(c,label(b.label),JSON.stringify(ids),Number('assignedTrainerIds' in b)).run();
    notify(['master',...ids.map(String),...JSON.parse(previous??'[]').map(String)]);
    return {};
  }
  const action=/^\/admin\/archive\/(\d+)(\/assign)?$/.exec(path);
  const assign=!!action?.[2];
  if(action?assign?method!=='POST':!['PUT','DELETE'].includes(method):path!=='/admin/archive'||method!=='POST')fail(405,'METHOD');
  const old=action?await db.prepare('SELECT * FROM documents WHERE campaign=? AND id=?').bind(c,action[1]).first<Doc>():null;
  if(action&&!old)fail(404,'NOT_FOUND');
  const previous:Record<string,boolean>=JSON.parse(old?.permissions??'{}');
  const targets=['master',...Object.keys(previous)];
  const ops:D1PreparedStatement[]=[];
  if(method==='DELETE'&&old){
    ops.push(db.prepare('DELETE FROM documents WHERE campaign=? AND id=? AND rev=? RETURNING id').bind(c,old.id,old.rev));
  }else{
    const d=old?JSON.parse(old.metadata):{createdAt:new Date().toISOString(),visibility:'restricted',category:'doc',ownerTrainerId:null};
    const ids=assign?b.trainerIds:b.assignedTrainerIds;
    // Existing recipients keep their copy rights, including read-only copies.
    const permissions=!assign&&ids===undefined?old?.permissions??'{}':
      JSON.stringify(Object.fromEntries((await recipients(db,c,ids)).map(id=>[id,previous[id]??true])));
    targets.push(...Object.keys(JSON.parse(permissions)));
    let ref=old?.file_ref??null;
    if(!assign){
      d.title=label(b.title??d.title,255);
      d.category=b.category??d.category;
      if(!['pdf','image','doc','other'].includes(d.category))fail(400,'INVALID_CATEGORY');
      for(const field of ['contentText','description']){
        if(!(field in b))continue;
        const value=b[field];
        if(value!=null&&(typeof value!=='string'||value.length>300000))fail(400,'INVALID_TEXT');
        d[field]=value;
      }
      if('folderLabel' in b)d.folderLabel=b.folderLabel?label(b.folderLabel):null;
      if(d.folderLabel)ops.push(db.prepare("INSERT OR IGNORE INTO folders VALUES(?,?,'[]')").bind(c,d.folderLabel));
      if(b.assetId!=null){
        if(!Number.isSafeInteger(b.assetId))fail(400,'INVALID_FILE');
        const asset=await db.prepare("SELECT * FROM uploads WHERE campaign=? AND kind='archive_doc' AND id=?")
          .bind(c,b.assetId).first();
        if(!asset)fail(404,'UNKNOWN_FILE');
        ref=String(asset.object_key);
        Object.assign(d,{contentType:asset.mime,originalFilename:asset.filename,fileSizeBytes:asset.size});
      }
    }
    const fields=[JSON.stringify(d),permissions,ref,c];
    ops.push(old?db.prepare('UPDATE documents SET metadata=?,permissions=?,file_ref=?,rev=rev+1 WHERE campaign=? AND id=? AND rev=? RETURNING id')
      .bind(...fields,old.id,old.rev):db.prepare('INSERT INTO documents(metadata,permissions,file_ref,campaign) VALUES(?,?,?,?) RETURNING id').bind(...fields));
  }
  ops.push(db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()>0').bind(c,account,method+' '+path));
  const result=(await db.batch(ops)).at(-2)?.results[0];
  if(!result)fail(409,'DOCUMENT_CHANGED');
  notify(targets);
  return result;
}
export async function stream(env:Env,file:{object_key:string;mime:string}){
  const data=await env.MEDIA.get(file.object_key);
  if(!data)fail(404,'NOT_FOUND');
  return new Response(data.body,{headers:{'content-type':file.mime,'cache-control':'private, no-store',
    'x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; frame-ancestors 'self'"}});
}

export async function upload(env:Env,m:Member,account:string,req:Request){
  if(m.role!=='master')fail(403,'MASTER_REQUIRED');
  if(req.method!=='POST')fail(405,'METHOD');
  const max=12*1024*1024;
  if(Number(req.headers.get('content-length')??Infinity)>max+65536)fail(413,'FILE_TOO_LARGE');
  const form=await req.formData(),file=form.get('file') as unknown;
  if(file instanceof File&&form.get('assetType')==='machinery_image')return uploadMachinery(env,m,account,file);
  if(file instanceof File&&form.get('assetType')==='location_image')return uploadLocationMap(env,m,account,file);
  const kind=form.get('assetType');
  const portrait=kind==='trainer_avatar';
  const icon=kind==='item_icon'||portrait;
  if(!icon&&kind!=='archive_doc')fail(501,'NOT_MIGRATED');
  if(!(file instanceof File)||!file.size||file.size>(portrait?5*1024*1024:max))fail(400,'INVALID_FILE');
  const h=new Uint8Array(await file.slice(0,16).arrayBuffer());
  const head=String.fromCharCode(...h);
  let mime=head.startsWith('%PDF-')?'application/pdf':head.startsWith('\x89PNG\r\n\x1a\n')?'image/png':
    head.startsWith('\xff\xd8\xff')?'image/jpeg':/^GIF8[79]a/.test(head)?'image/gif':
    head.startsWith('RIFF')&&head.slice(8,12)==='WEBP'?'image/webp':'';
  if(!icon&&!mime&&/\.txt$/i.test(file.name)){
    try{new TextDecoder('utf-8',{fatal:true,ignoreBOM:false}).decode(await file.arrayBuffer());mime='text/plain';}
    catch{fail(400,'INVALID_TEXT');}
  }
  if(!mime||(icon&&!mime.startsWith('image/')))fail(400,'UNSUPPORTED_FORMAT');
  const key=(portrait?'pokelar/portrait/':icon?'pokelar/item-icons/':'pokelar/archive/')+crypto.randomUUID();
  const filename=file.name.replace(/[\x00-\x1f/\\]/g,'_').slice(0,255);
  await env.MEDIA.put(key,file.stream(),{httpMetadata:{contentType:mime}});
  if(icon){
    try{
      const id=await env.DB.prepare(`INSERT INTO uploads(id,campaign,owner,kind,filename,size,object_key,mime)
        SELECT (SELECT max(coalesce(max(id),0),1000000000)+1 FROM uploads),?,?,?,?,?,?,?
        WHERE EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)
        RETURNING id`).bind(portrait?m.campaignId:null,account,kind,filename,file.size,key,mime,m.campaignId,account,m.revision).first<number>('id');
      if(!id)fail(403,'MASTER_REQUIRED');
      return {asset:{id,assetType:kind,url:(portrait?'/api/media/portrait/':'/api/media/item/')+id,originalFilename:filename,mimeType:mime,sizeBytes:file.size}};
    }catch(error){
      const linked=await env.DB.prepare('SELECT 1 FROM uploads WHERE object_key=?').bind(key).first().catch(()=>true);
      if(!linked)await env.MEDIA.delete(key);
      throw error;
    }
  }
  let saved:{results:{id:number}[]};
  try{
    [saved]=await env.DB.batch<{id:number}>([
      env.DB.prepare("INSERT INTO uploads(id,campaign,owner,kind,filename,size,object_key,mime) SELECT coalesce(max(id),1000000000)+1,?,?,'archive_doc',?,?,?,? FROM uploads RETURNING id")
        .bind(m.campaignId,account,filename,file.size,key,mime),
      env.DB.prepare('INSERT INTO archive_files VALUES(?,?,?,?)').bind(m.campaignId,key,key,mime)
    ]);
  }catch(error){
    let linked=true;
    try{linked=Boolean(await env.DB.prepare('SELECT 1 FROM uploads WHERE object_key=?').bind(key).first());}catch{}
    if(!linked)await env.MEDIA.delete(key);
    throw error;
  }
  const id=saved.results[0].id;
  return {asset:{id,assetType:'archive_doc',url:'/api/media/admin/attachment/'+id,storagePath:key,originalFilename:filename,mimeType:mime,sizeBytes:file.size}};
}

// Icons belong to the shared item catalogue. Only the uploader may preview an unpublished icon.
export async function itemIcon(db:D1Database,m:Member,account:string,url:string){
  const id=/^\/api\/media\/item\/([1-9]\d{0,14})$/.exec(url)?.[1];
  if(!id)fail(404,'NOT_FOUND');
  const file=await db.prepare(`SELECT object_key,mime FROM uploads WHERE id=? AND campaign IS NULL AND kind='item_icon'
    AND object_key GLOB 'pokelar/item-icons/*' AND ((?='master' AND owner=?) OR EXISTS(
      SELECT 1 FROM catalog_metadata WHERE kind='items' AND record->>'$.imageUrl'=?))`)
    .bind(Number(id),m.role,account,url).first<{object_key:string;mime:string}>();
  if(!file)fail(404,'NOT_FOUND');
  return file;
}
