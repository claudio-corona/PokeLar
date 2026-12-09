<?php
declare(strict_types=1);
// Only explicit current-room camera images. Original maps and reused
// hidden assets are never acquired, even through the ARCHIVE reader.
function pokelar_camera_asset(PDO $pdo,string $scope,int $assetId):?array{
    $q=$pdo->prepare("SELECT * FROM media_assets WHERE id=? AND campaign_id=? AND scope_kind='campaign' AND asset_type='location_image' FOR UPDATE");
    $q->execute([$assetId,$scope]);$a=$q->fetch(PDO::FETCH_ASSOC);
    if(!$a||!preg_match('~^locations/[^/]+$~D',$a['storage_path'])||!in_array($a['mime_type'],['image/png','image/jpeg','image/webp','image/gif'],true))return null;
    $q=$pdo->prepare('SELECT id,campaign_id,scope_kind,asset_type FROM media_assets WHERE BINARY storage_path=?');$q->execute([$a['storage_path']]);$aliases=$q->fetchAll(PDO::FETCH_ASSOC);
    foreach($aliases as $r)if($r['campaign_id']!==$scope||$r['scope_kind']!=='campaign'||$r['asset_type']!=='location_image')return null;
    $ids=array_map('intval',array_column($aliases,'id'));
    if(pokelar_r03_reserved_location_asset($pdo,$ids,$a['storage_path']))return null;
    $q=$pdo->prepare('SELECT 1 FROM archive_documents WHERE BINARY storage_path=? AND NOT(campaign_id <=> ?) LIMIT 1');$q->execute([$a['storage_path'],$scope]);if($q->fetchColumn())return null;
    foreach($pdo->query('SELECT campaign_id,is_published,is_secret,map_image_url,camera_image_url FROM locations WHERE map_image_url IS NOT NULL OR camera_image_url IS NOT NULL') as $l){
        if(pokelar_location_reference_matches_asset($l['map_image_url'],$ids,$a['storage_path']))return null;
        if(pokelar_location_reference_matches_asset($l['camera_image_url'],$ids,$a['storage_path'])&&($l['campaign_id']!==$scope||!$l['is_published']||$l['is_secret']))return null;
    }
    return $a;
}
function pokelar_camera_source(PDO $pdo,array $ctx):?array{
    if(($ctx['role']??null)!=='trainer'||!pokelar_table_exists($pdo,'archive_camera_captures')||pokelar_equipped_module_level($pdo,(int)$ctx['trainerId'],'CAMERA',$ctx['campaignId'])<1)return null;
    $runtime=new \Pokelar\Locations\Runtime($pdo,$ctx);$scene=$runtime->projection((int)$ctx['trainerId'])['dto'];
    if(empty($scene['current'])||!empty($scene['suspended'])||empty($scene['location']['id']))return null;
    $q=$pdo->prepare('SELECT id,camera_image_url FROM locations WHERE campaign_id=? AND id=? AND is_published=1 AND is_secret=0');
    $q->execute([$ctx['campaignId'],$scene['location']['id']]);$l=$q->fetch(PDO::FETCH_ASSOC);
    if(!$l||($id=pokelar_location_reference_id($l['camera_image_url']))===null)return null;
    $a=pokelar_camera_asset($pdo,$ctx['campaignId'],$id);
    return $a?['asset'=>$a,'locationId'=>(int)$l['id'],'name'=>$scene['location']['name']]:null;
}
function pokelar_camera_bytes(array $cfg,array $asset):array{
    $path=pokelar_resolve_safe_upload_path($cfg,$asset['storage_path']);$base=realpath($cfg['UPLOADS_DIR']);
    if(!$path||!$base||substr($path,strlen($base)+1)!==$asset['storage_path'])throw new DomainException('Immagine non disponibile.',404);
    $size=filesize($path);if($size===false||$size<1||$size>5*1024*1024||$size!==(int)$asset['size_bytes'])throw new DomainException('Immagine non disponibile.',404);
    $bytes=file_get_contents($path,false,null,0,5*1024*1024+1);
    if($bytes===false||strlen($bytes)!==$size||(new finfo(FILEINFO_MIME_TYPE))->buffer($bytes)!==$asset['mime_type'])throw new DomainException('Immagine non disponibile.',404);
    return ['bytes'=>$bytes,'mime'=>$asset['mime_type'],'filename'=>$asset['original_filename']];
}
function pokelar_camera_archive_reference(PDO $pdo,array $doc,string $scope):?array{
    if(!pokelar_table_exists($pdo,'archive_camera_captures')||empty($doc['storage_path'])||empty($doc['owner_trainer_id']))return null;
    $q=$pdo->prepare('SELECT * FROM archive_camera_captures WHERE campaign_id=? AND document_id=? AND trainer_id=?');$q->execute([$scope,$doc['id'],$doc['owner_trainer_id']]);$r=$q->fetch(PDO::FETCH_ASSOC);
    if(!$r||$doc['category']!=='image'||$doc['campaign_id']!==$scope||$doc['storage_path']===''||hash('sha256',$doc['storage_path'])!==$r['storage_hash'])return null;
    $a=pokelar_camera_asset($pdo,$scope,(int)$r['asset_id']);
    if(!$a||$a['storage_path']!==$doc['storage_path']||$a['mime_type']!==$doc['content_type']||(int)$a['size_bytes']!==(int)$doc['file_size_bytes'])return null;
    return ['asset'=>$a,'contentHash'=>$r['content_hash']];
}
function pokelar_camera_service(PDO $pdo,array $cfg,array $ctx,array $b=[],bool $write=false):array{
    if(!$pdo->inTransaction()||($ctx['role']??null)!=='trainer'||($write&&empty($ctx['write'])))throw new DomainException('CAMERA non disponibile.',403);
    $source=pokelar_camera_source($pdo,$ctx);
    if(!$write)return ['ok'=>true,'image'=>$source?['name'=>$source['name'],'assetId'=>(int)$source['asset']['id'],'locationId'=>$source['locationId'],'path'=>'/api/media/camera/'.$source['asset']['id']]:null];
    if(array_diff(array_keys($b),['assetId','locationId','requestKey'])||!is_int($b['assetId']??null)||!is_int($b['locationId']??null)||!is_string($b['requestKey']??null)||!preg_match('/^[A-Za-z0-9_-]{16,80}$/D',$b['requestKey']))throw new DomainException('Richiesta CAMERA non valida.',400);
    if(!$source||(int)$source['asset']['id']!==$b['assetId']||$source['locationId']!==$b['locationId'])throw new DomainException('Immagine non disponibile nel luogo corrente.',409);
    $a=$source['asset'];$scope=$ctx['campaignId'];$tid=(int)$ctx['trainerId'];
    $q=$pdo->prepare('SELECT * FROM archive_camera_captures WHERE campaign_id=? AND trainer_id=? AND request_key=? FOR UPDATE');
    $q->execute([$scope,$tid,$b['requestKey']]);$old=$q->fetch(PDO::FETCH_ASSOC);
    if($old){if((int)$old['asset_id']!==$b['assetId']||(int)$old['location_id']!==$b['locationId'])throw new DomainException('Ricevuta CAMERA già utilizzata.',409);return ['ok'=>true,'documentId'=>(int)$old['document_id']];}
    $file=pokelar_camera_bytes($cfg,$a);
    $title=mb_substr('Foto · '.$source['name'],0,255);
    $pdo->prepare("INSERT INTO archive_documents(campaign_id,owner_trainer_id,title,category,visibility,content_type,storage_path,original_filename,file_size_bytes) VALUES(?,?,?,'image','restricted',?,?,?,?)")->execute([$scope,$tid,$title,$a['mime_type'],$a['storage_path'],$a['original_filename'],$a['size_bytes']]);
    $id=(int)$pdo->lastInsertId();
    $pdo->prepare('INSERT INTO archive_document_assignments(document_id,trainer_id,can_copy) VALUES(?,?,0)')->execute([$id,$tid]);
    $pdo->prepare('INSERT INTO archive_camera_captures(document_id,campaign_id,trainer_id,asset_id,location_id,request_key,storage_hash,content_hash) VALUES(?,?,?,?,?,?,?,?)')->execute([$id,$scope,$tid,$a['id'],$source['locationId'],$b['requestKey'],hash('sha256',$a['storage_path']),hash('sha256',$file['bytes'])]);
    // No new file or second inventory. Document owner ACL is persistent.
    pokelar_log_operation($pdo,['id'=>$ctx['userId'],'role'=>'trainer','trainer_id'=>$tid,'email'=>''],'camera.capture','archive_documents',(string)$id,['locationId'=>$source['locationId'],'assetId'=>(int)$a['id']],true,$scope);
    return ['ok'=>true,'documentId'=>$id];
}
