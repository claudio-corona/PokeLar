<?php
declare(strict_types=1);
require_once __DIR__.'/campaign_camera.php';

function pokelar_archive_validate_trainers(PDO $pdo,array $ids,string $scope):void{
    $q=$pdo->prepare('SELECT id FROM trainers WHERE id=? AND campaign_id=? AND is_archived=0');
    foreach(array_unique($ids) as $id){$q->execute([$id,$scope]);if(!$q->fetchColumn())throw new DomainException('Allenatore non disponibile.',404);}
}
function pokelar_archive_guard_document(PDO $pdo,int $id,string $scope):array{
    $q=$pdo->prepare('SELECT * FROM archive_documents WHERE id=? AND campaign_id=? FOR UPDATE');
    $q->execute([$id,$scope]);$r=$q->fetch();if(!$r)throw new DomainException('Documento non disponibile.',404);
    $q=$pdo->prepare('SELECT 1 FROM archive_document_assignments a LEFT JOIN trainers t ON t.id=a.trainer_id
        WHERE a.document_id=? AND (t.id IS NULL OR NOT(t.campaign_id <=> ?)) LIMIT 1');
    $q->execute([$id,$scope]);if($q->fetchColumn())throw new DomainException('Assegnazioni da verificare.',409);
    $q=$pdo->prepare('SELECT 1 FROM archive_documents WHERE copied_from_doc_id=? AND NOT(campaign_id <=> ?) LIMIT 1');
    $q->execute([$id,$scope]);if($q->fetchColumn())throw new DomainException('Collegamenti da verificare.',409);
    return $r;
}
// A document is the ACL root, not an uploaded asset. An alias in a
// different campaign or a weaker asset class must not authorize bytes.
function pokelar_archive_storage_allowed(PDO $pdo,string $path,string $scope):bool{
    if(!preg_match('~^archive/[^/]+$~D',$path))return false;
    $q=$pdo->prepare('SELECT campaign_id,asset_type FROM media_assets WHERE BINARY storage_path=?');
    $q->execute([$path]);$assets=$q->fetchAll();
    if(!$assets)return false;
    foreach($assets as $a)if($a['campaign_id']!==$scope||$a['asset_type']!=='archive_doc')return false;
    $q=$pdo->prepare('SELECT 1 FROM archive_documents WHERE BINARY storage_path=? AND NOT(campaign_id <=> ?) LIMIT 1');
    $q->execute([$path,$scope]);if($q->fetchColumn())return false;
    $q=$pdo->prepare('SELECT id FROM media_assets WHERE BINARY storage_path=?');$q->execute([$path]);$ids=array_map('intval',$q->fetchAll(PDO::FETCH_COLUMN));
    foreach($pdo->query('SELECT map_image_url,camera_image_url FROM locations WHERE map_image_url IS NOT NULL OR camera_image_url IS NOT NULL') as $l)
        if(pokelar_location_reference_matches_asset($l['map_image_url'],$ids,$path)||pokelar_location_reference_matches_asset($l['camera_image_url'],$ids,$path))return false;
    return true;
}
function pokelar_archive_safe_payload(PDO $pdo,array $r,bool $master,?string $scope):array{
    if($scope!==null&&!empty($r['storage_path'])&&!pokelar_archive_storage_allowed($pdo,$r['storage_path'],$scope)&&!pokelar_camera_archive_reference($pdo,$r,$scope)){
        foreach(['storage_path','original_filename','file_size_bytes','content_type'] as $f)$r[$f]=null;
    }
    return pokelar_archive_document_payload($r,$master);
}
function pokelar_archive_list(PDO $pdo,int $tid,bool $master,?string $scope=null):array{
    if(!$master){
        $rows=pokelar_accessible_archive_documents($pdo,$tid,null,$scope);
        return ['ok'=>true,'documents'=>array_map(fn($r)=>pokelar_archive_safe_payload($pdo,$r,false,$scope),$rows),
            'folders'=>pokelar_accessible_archive_folders($pdo,$tid,$scope)];
    }
    $local=$scope!==null;$args=$local?[$scope]:[];
    $q=$pdo->prepare("SELECT ad.*,t.name AS owner_name,af.label AS resolved_folder_label,
        (SELECT GROUP_CONCAT(a.trainer_id) FROM archive_document_assignments a".
        ($local?' JOIN trainers own ON own.id=a.trainer_id AND own.campaign_id=ad.campaign_id':'')." WHERE a.document_id=ad.id) AS assigned_trainer_ids
        FROM archive_documents ad LEFT JOIN trainers t ON t.id=ad.owner_trainer_id".($local?' AND t.campaign_id=ad.campaign_id':'').
        " LEFT JOIN archive_folders af ON af.label=ad.folder_label".($local?' AND af.campaign_id=ad.campaign_id':'').
        ($local?" WHERE ad.campaign_id=? AND (ad.owner_trainer_id IS NULL OR t.id IS NOT NULL)
        AND (ad.copied_from_doc_id IS NULL OR EXISTS(SELECT 1 FROM archive_documents s WHERE s.id=ad.copied_from_doc_id AND s.campaign_id=ad.campaign_id))
        AND (ad.folder_label IS NULL OR ad.folder_label='' OR af.label IS NOT NULL)":"")." ORDER BY ad.id DESC");
    $q->execute($args);$docs=array_map(fn($r)=>pokelar_archive_safe_payload($pdo,$r,true,$scope),$q->fetchAll());
    $q=$pdo->prepare('SELECT label FROM archive_folders'.($local?' WHERE campaign_id=?':'').' ORDER BY label');$q->execute($args);$folders=$q->fetchAll(PDO::FETCH_COLUMN);
    $q=$pdo->prepare('SELECT a.folder_label,a.trainer_id FROM archive_folder_assignments a'.
        ($local?' JOIN trainers t ON t.id=a.trainer_id AND t.campaign_id=? JOIN archive_folders f ON f.label=a.folder_label AND f.campaign_id=t.campaign_id':'').
        ($local&&pokelar_cam_schema_col($pdo,'archive_folder_assignments','campaign_id')?' WHERE a.campaign_id=t.campaign_id':''));
    $q->execute($args);$assign=[];foreach($q->fetchAll() as $a)$assign[$a['folder_label']][]=(int)$a['trainer_id'];
    return ['ok'=>true,'documents'=>$docs,'folders'=>$folders,'folderSettings'=>array_map(fn($f)=>['label'=>$f,'visibility'=>'restricted','assignedTrainerIds'=>$assign[$f]??[]],$folders),
        'rocketFolder'=>pokelar_rocket_folder($pdo,false,$scope)];
}
function pokelar_archive_copy(PDO $pdo,array $actor,int $id,array $body,?string $scope=null):array{
    $tid=(int)($actor['trainer_id']??0);$target=(int)($body['recipientTrainerId']??0);
    if($target<=0||$tid===$target||($scope!==null&&!is_int($body['recipientTrainerId']??null)))throw new DomainException('Seleziona un altro allenatore.',400);
    $q=$pdo->prepare('SELECT id FROM archive_documents WHERE id=?'.($scope!==null?' AND campaign_id=?':'').' FOR UPDATE');
    $q->execute([$id,...($scope!==null?[$scope]:[])]);if(!$q->fetchColumn())throw new DomainException('Documento sorgente non trovato.',404);
    if(empty(pokelar_accessible_archive_documents($pdo,$tid,$id,$scope)[0]['can_share']))throw new DomainException('Condivisione non autorizzata.',403);
    $q=$pdo->prepare('SELECT id FROM trainers WHERE id=? AND is_archived=0'.($scope!==null?' AND campaign_id=?':''));
    $q->execute([$target,...($scope!==null?[$scope]:[])]);if(!$q->fetchColumn())throw new DomainException('Allenatore destinatario non trovato.',404);
    $pdo->prepare('INSERT INTO archive_document_assignments(document_id,trainer_id,can_copy) VALUES(?,?,0) ON DUPLICATE KEY UPDATE document_id=VALUES(document_id)')->execute([$id,$target]);
    if($scope!==null)pokelar_log_operation($pdo,$actor,'copy_archive_doc','archive_documents',(string)$id,['recipientTrainerId'=>$target],true,$scope);
    return ['ok'=>true,'id'=>$id];
}
function pokelar_archive_folder_ensure(PDO $pdo,string $label,?string $scope):void{
    if($scope===null){
        $pdo->prepare("INSERT INTO archive_folders(label,visibility) VALUES(?,'restricted') ON DUPLICATE KEY UPDATE label=label")->execute([$label]);return;
    }
    $q=$pdo->prepare('SELECT label FROM archive_folders WHERE label=? AND campaign_id=? FOR UPDATE');$q->execute([$label,$scope]);if($q->fetchColumn()!==false)return;
    try{$pdo->prepare("INSERT INTO archive_folders(label,visibility,campaign_id) VALUES(?,'restricted',?)")->execute([$label,$scope]);}
    catch(PDOException $e){if((int)($e->errorInfo[1]??0)===1062)throw new DomainException('Chiave cartella non disponibile prima del cutover.',409);throw $e;}
}
function pokelar_archive_save_folder(PDO $pdo,array $actor,string $method,array $body,?string $scope=null):array{
    $label=is_string($body['label']??null)?trim($body['label']):'';$ids=$body['assignedTrainerIds']??[];
    if($label===''||mb_strlen($label)>120||($body['visibility']??'restricted')!=='restricted'||!is_array($ids)||!array_is_list($ids)||array_filter($ids,static fn($id)=>!is_int($id)||$id<1))
        throw new DomainException('Nome, visibilità o allenatori non validi.',400);
    $ids=array_values(array_unique($ids));$local=$scope!==null;$args=$local?[$scope]:[];
    if($local)pokelar_archive_validate_trainers($pdo,$ids,$scope);
    $q=$pdo->prepare('SELECT label FROM archive_folders WHERE label=?'.($local?' AND campaign_id=?':'').' FOR UPDATE');$q->execute([$label,...$args]);$old=$q->fetchColumn();
    if($method==='POST'){
        if($old!==false){
            if(!array_key_exists('visibility',$body)&&!array_key_exists('assignedTrainerIds',$body))return ['ok'=>true];
            throw new DomainException('Esiste già una cartella con questo nome.',409);
        }
        pokelar_archive_folder_ensure($pdo,$label,$scope);
    }else{
        if($old===false)throw new DomainException('Cartella non disponibile.',404);
        $pdo->prepare("UPDATE archive_folders SET visibility='restricted' WHERE label=?".($local?' AND campaign_id=?':''))->execute([$label,...$args]);
    }
    $child=$local&&pokelar_cam_schema_col($pdo,'archive_folder_assignments','campaign_id')!==null;
    $delete='DELETE a FROM archive_folder_assignments a'.($local?' JOIN trainers t ON t.id=a.trainer_id AND t.campaign_id=?':'').' WHERE a.folder_label=?'.($child?' AND a.campaign_id=t.campaign_id':'');
    $pdo->prepare($delete)->execute([...$args,$label]);
    $insert=$pdo->prepare('INSERT INTO archive_folder_assignments(folder_label,trainer_id'.($child?',campaign_id':'').') SELECT ?,id'.($child?',campaign_id':'').' FROM trainers WHERE id=?'.($local?' AND campaign_id=?':''));
    foreach($ids as $id){$insert->execute([$label,$id,...$args]);if(!$insert->rowCount())throw new DomainException('Allenatore non disponibile.',400);}
    pokelar_log_operation($pdo,$actor,'save_archive_folder','archive_folders',$label,[], $local,$scope);
    return ['ok'=>true];
}
function pokelar_archive_save_document(PDO $pdo,array $cfg,array $actor,?int $id,array $body,?string $scope=null):array{
    $local=$scope!==null;$args=$local?[$scope]:[];
    $title=trim((string)($body['title']??''));$folder=trim((string)($body['folderLabel']??''));$cat=$body['category']??'doc';
    if($title===''||mb_strlen($title)>255||mb_strlen($folder)>120||($body['visibility']??'restricted')!=='restricted'||!in_array($cat,['pdf','image','doc','other'],true))
        throw new DomainException('Metadati del documento non validi.',400);
    $prev=[];if($id!==null){
        if($local)$prev=pokelar_archive_guard_document($pdo,$id,$scope);
        else{$q=$pdo->prepare('SELECT * FROM archive_documents WHERE id=? FOR UPDATE');$q->execute([$id]);$prev=$q->fetch();if(!$prev)throw new DomainException('Documento non trovato.',404);}
    }
    $asset=[];
    if(isset($body['assetId'])){
        $q=$pdo->prepare("SELECT * FROM media_assets WHERE id=? AND asset_type='archive_doc'".($local?" AND campaign_id=?":''));
        $q->execute([(int)$body['assetId'],...$args]);$asset=$q->fetch();
        if(!$asset||pokelar_resolve_safe_upload_path($cfg,$asset['storage_path'])===null||
            ($local&&!pokelar_archive_storage_allowed($pdo,$asset['storage_path'],$scope)))throw new DomainException('File ARCHIVE non disponibile.',400);
    }
    if($folder!=='')pokelar_archive_folder_ensure($pdo,$folder,$scope);
    $fields=['title'=>$title,'category'=>$cat,'folder_label'=>$folder?:null,'visibility'=>'restricted','description'=>$body['description']??null,
        'content_text'=>$body['contentText']??($prev['content_text']??null),'content_type'=>$asset['mime_type']??($prev['content_type']??null),
        'storage_path'=>$asset['storage_path']??($prev['storage_path']??null),'original_filename'=>$asset['original_filename']??($prev['original_filename']??null),
        'file_size_bytes'=>$asset['size_bytes']??($prev['file_size_bytes']??null)];
    if($local&&$fields['storage_path']!==null&&!pokelar_archive_storage_allowed($pdo,$fields['storage_path'],$scope))
        throw new DomainException('Collegamento file da verificare.',409);
    if($id===null){
        $fields['created_by_email']=$actor['email']??null;if($local)$fields['campaign_id']=$scope;
        $pdo->prepare('INSERT INTO archive_documents('.implode(',',array_keys($fields)).') VALUES('.implode(',',array_fill(0,count($fields),'?')).')')->execute(array_values($fields));$id=(int)$pdo->lastInsertId();
    }else{
        $set=implode(',',array_map(fn($f)=>$f.'=?',array_keys($fields)));
        $pdo->prepare("UPDATE archive_documents SET $set WHERE id=?".($local?' AND campaign_id=?':''))->execute([...array_values($fields),$id,...$args]);
    }
    if(is_array($body['assignedTrainerIds']??null))pokelar_replace_archive_assignments($pdo,$id,$body['assignedTrainerIds'],$scope);
    pokelar_log_operation($pdo,$actor,'save_archive_doc','archive_documents',(string)$id,[],$local,$scope);
    return ['ok'=>true,'id'=>$id];
}
function pokelar_archive_assign_or_delete(PDO $pdo,array $actor,int $id,?array $ids,?string $scope=null):array{
    $local=$scope!==null;$args=$local?[$scope]:[];
    if($local)pokelar_archive_guard_document($pdo,$id,$scope);
    if($ids===null){
        $pdo->prepare('DELETE FROM archive_documents WHERE id=?'.($local?' AND campaign_id=?':''))->execute([$id,...$args]);
        $action='delete_archive_doc';$detail=[];
    }else{
        if(!$local){$q=$pdo->prepare('SELECT id FROM archive_documents WHERE id=? FOR UPDATE');$q->execute([$id]);if(!$q->fetchColumn())throw new DomainException('Documento non trovato.',404);}
        pokelar_replace_archive_assignments($pdo,$id,$ids,$scope);
        $pdo->prepare("UPDATE archive_documents SET visibility='restricted' WHERE id=?".($local?' AND campaign_id=?':''))->execute([$id,...$args]);
        $action='assign_archive_doc';$detail=['trainerIds'=>$ids];
    }
    pokelar_log_operation($pdo,$actor,$action,'archive_documents',(string)$id,$detail,$local,$scope);return ['ok'=>true];
}
function pokelar_archive_match(string $method,string $route):?array{
    if($method==='GET'&&in_array($route,['/archive/my','/admin/archive'],true))return ['op'=>'list','master'=>$route==='/admin/archive'];
    if($method==='POST'&&preg_match('~^/archive/([1-9][0-9]*)/copy$~D',$route,$m))return ['op'=>'copy','master'=>false,'id'=>(int)$m[1]];
    if(in_array($method,['POST','PUT'],true)&&$route==='/admin/archive/folders')return ['op'=>'folder','master'=>true];
    if($method==='POST'&&$route==='/admin/archive')return ['op'=>'save','master'=>true,'id'=>null];
    if($method==='POST'&&preg_match('~^/admin/archive/([1-9][0-9]*)/assign$~D',$route,$m))return ['op'=>'assign','master'=>true,'id'=>(int)$m[1]];
    if(in_array($method,['PUT','DELETE'],true)&&preg_match('~^/admin/archive/([1-9][0-9]*)$~D',$route,$m))return ['op'=>$method==='PUT'?'save':'delete','master'=>true,'id'=>(int)$m[1]];
    return null;
}
function pokelar_archive_service(PDO $pdo,array $cfg,array $actor,string $method,array $m,array $body,?string $scope=null):array{
    $id=$m['id']??null;$tid=(int)($actor['trainer_id']??0);
    return match($m['op']){
        'list'=>[200,pokelar_archive_list($pdo,$tid,$m['master'],$scope)],
        'copy'=>[200,pokelar_archive_copy($pdo,$actor,$id,$body,$scope)],
        'folder'=>[200,pokelar_archive_save_folder($pdo,$actor,$method,$body,$scope)],
        'save'=>[$id===null?201:200,pokelar_archive_save_document($pdo,$cfg,$actor,$id,$body,$scope)],
        'assign'=>[200,pokelar_archive_assign_or_delete($pdo,$actor,$id,is_array($body['trainerIds']??null)?$body['trainerIds']:[], $scope)],
        'delete'=>[200,pokelar_archive_assign_or_delete($pdo,$actor,$id,null,$scope)],
    };
}
function pokelar_archive_legacy_dispatch(PDO $pdo,array $cfg,array $actor,string $method,array $m):never{
    $body=in_array($method,['POST','PUT'],true)?pokelar_read_json_body():[];
    $pdo->beginTransaction();
    try{[$status,$r]=pokelar_archive_service($pdo,$cfg,$actor,$method,$m,$body);$pdo->commit();}
    catch(DomainException $e){if($pdo->inTransaction())$pdo->rollBack();pokelar_json(in_array($e->getCode(),[400,403,404,409],true)?$e->getCode():400,['ok'=>false,'error'=>$e->getMessage()]);}
    catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();throw $e;}
    pokelar_json($status,$r);
}
function pokelar_archive_file(PDO $pdo,array $cfg,array $ctx,int $id,bool $master):array{
    $scope=$ctx['campaignId'];
    if($master){
        $q=$pdo->prepare('SELECT * FROM archive_documents WHERE id=? AND campaign_id=?');$q->execute([$id,$scope]);$doc=$q->fetch();
    }else $doc=pokelar_accessible_archive_documents($pdo,(int)$ctx['trainerId'],$id,$scope)[0]??null;
    if(!$doc)pokelar_cam_deny(404,'MEDIA_NOT_AVAILABLE');
    return pokelar_archive_authorized_file($pdo,$cfg,$doc,$scope);
}
// Caller must already enforce document ACL or the contextual terminal grant.
function pokelar_archive_authorized_file(PDO $pdo,array $cfg,array $doc,string $scope):array{
    $capture=pokelar_camera_archive_reference($pdo,$doc,$scope);
    if($capture){$file=pokelar_camera_bytes($cfg,$capture['asset']);if(hash('sha256',$file['bytes'])!==$capture['contentHash'])pokelar_cam_deny(404,'MEDIA_NOT_AVAILABLE');return $file;}
    if(empty($doc['storage_path'])||!pokelar_archive_storage_allowed($pdo,$doc['storage_path'],$scope))pokelar_cam_deny(404,'MEDIA_NOT_AVAILABLE');
    $mime=$doc['content_type'];
    if(!in_array($mime,['image/png','image/jpeg','image/webp','image/gif','application/pdf','text/plain'],true))pokelar_cam_deny(404,'MEDIA_NOT_AVAILABLE');
    $p=pokelar_resolve_safe_upload_path($cfg,$doc['storage_path']);$base=realpath($cfg['UPLOADS_DIR']);
    if(!$p||!$base||substr($p,strlen($base)+1)!==$doc['storage_path'])pokelar_cam_deny(404,'MEDIA_NOT_AVAILABLE');
    $size=filesize($p);if($size===false||$size>12*1024*1024) pokelar_cam_deny(404,'MEDIA_NOT_AVAILABLE');
    $bytes=file_get_contents($p,false,null,0,12*1024*1024+1);
    if($bytes===false||strlen($bytes)!==$size) pokelar_cam_deny(404,'MEDIA_NOT_AVAILABLE');
    return ['mime'=>$mime,'filename'=>$doc['original_filename']?:$doc['title'],'bytes'=>$bytes];
}

function pokelar_archive_notes(PDO $pdo,array $ctx,array $body,bool $write):array{
    $trainer=(int)($ctx['trainerId']??0);
    if(($ctx['role']??null)!=='trainer'||$trainer<1)throw new DomainException('Personaggio non disponibile.',403);
    $scope=$ctx['campaignId'];
    $q=$pdo->prepare('SELECT id FROM trainers WHERE campaign_id=? AND id=? FOR UPDATE');
    $q->execute([$scope,$trainer]);
    if(!$q->fetchColumn())throw new DomainException('Personaggio non disponibile.',403);
    $q=$pdo->prepare("SELECT id,content_text FROM archive_documents WHERE campaign_id=? AND owner_trainer_id=? AND title='NOTE' AND storage_path IS NULL ORDER BY id LIMIT 1 FOR UPDATE");
    $q->execute([$scope,$trainer]);$row=$q->fetch(PDO::FETCH_ASSOC);
    $text=(string)($row['content_text']??'');
    $version=hash('sha256',$text);
    if($write){
        if(array_diff(array_keys($body),['text','version'])||!is_string($body['text']??null)||mb_strlen($body['text'])>100000||!is_string($body['version']??null))
            throw new DomainException('Note non valide. Massimo 100.000 caratteri.',400);
        if(!hash_equals($version,$body['version']))throw new DomainException('NOTE aggiornate in un’altra finestra. La bozza è conservata. Riapri il documento prima di salvare.',409);
        $text=$body['text'];
        if($row){
            $pdo->prepare('UPDATE archive_documents SET content_text=? WHERE campaign_id=? AND id=? AND owner_trainer_id=?')->execute([$text,$scope,$row['id'],$trainer]);
        }else{
            $pdo->prepare("INSERT INTO archive_documents(campaign_id,owner_trainer_id,title,category,visibility,content_type,content_text) VALUES(?,?,'NOTE','doc','restricted','text/plain',?)")->execute([$scope,$trainer,$text]);
            $row=['id'=>(int)$pdo->lastInsertId()];
        }
        $version=hash('sha256',$text);
    }
    return ['ok'=>true,'id'=>$row?(int)$row['id']:null,'text'=>$text,'version'=>$version];
}
