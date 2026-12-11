<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }

require_once __DIR__.'/archive.php';
require_once __DIR__.'/../location_foundation.php';

// A verified private uploaded file only. The client never supplies path,
// dimensions or visibility assertions. No network, no remote URL fetching.
function pokelar_location_archive_inspect(PDO $pdo,array $cfg,array $ctx,int $id,string $scope):array{
    if($scope!==$ctx['campaignId'])throw new LogicException('Scope mismatch');
    $r=pokelar_cam_http_media($pdo,$ctx,$id);
    if(!$r||!in_array($r['mime_type'],['image/png','image/jpeg','image/webp'],true))throw new \Pokelar\Locations\ApiProblem(409,'INVALID_PRIVATE_ASSET');
    $p=pokelar_resolve_safe_upload_path($cfg,$r['storage_path']);$base=realpath($cfg['UPLOADS_DIR']);
    if(!$p||!$base||substr($p,strlen($base)+1)!==$r['storage_path'])throw new \Pokelar\Locations\ApiProblem(409,'INVALID_PRIVATE_ASSET');
    $size=filesize($p);if($size===false||$size<1||$size>5*1024*1024)throw new \Pokelar\Locations\ApiProblem(409,'INVALID_PRIVATE_ASSET');
    $info=@getimagesize($p);
    if(!$info||$info[0]<1||$info[1]<1||$info[0]>8192||$info[1]>8192||$info[0]*$info[1]>12000000||($info['mime']??null)!==$r['mime_type']||!extension_loaded('gd'))throw new \Pokelar\Locations\ApiProblem(409,'INVALID_PRIVATE_ASSET');
    $bytes=file_get_contents($p,false,null,0,5*1024*1024+1);
    if($bytes===false||strlen($bytes)!==$size||!($image=@imagecreatefromstring($bytes)))throw new \Pokelar\Locations\ApiProblem(409,'INVALID_PRIVATE_ASSET');
    unset($image);
    return ['private'=>true,'width'=>$info[0],'height'=>$info[1]];
}
function pokelar_location_archive_http(PDO $pdo,array $cfg,array $ctx,string $method,array $body):array{
    if(!pokelar_table_exists($pdo,'location_runtime'))throw new \Pokelar\Locations\ApiProblem(409,'RUNTIME_NOT_READY');
    $a=\Pokelar\Locations\archiveForContext($pdo,$ctx,fn(int $id,string $scope)=>pokelar_location_archive_inspect($pdo,$cfg,$ctx,$id,$scope));
    $kinds=['location','map','area','poi','link'];
    if($method==='GET'){
        $out=['ok'=>true];foreach($kinds as $kind){$list=$a->list($kind);$out['revision']=$list['revision'];$out[$kind]=$list['items'];}
        $q=$pdo->prepare('SELECT ll.* FROM location_loot ll JOIN locations l ON l.id=ll.location_id WHERE l.campaign_id=? ORDER BY ll.id');$q->execute([$ctx['campaignId']]);$out['loot']=$q->fetchAll(PDO::FETCH_ASSOC);
        $q=$pdo->query('SELECT id,name FROM items ORDER BY name,id');$out['items']=$q->fetchAll(PDO::FETCH_ASSOC);
        return $out;
    }
    if(array_diff(array_keys($body),['kind','id','expectedRevision','operation','fields'])||!in_array($body['kind']??null,[...$kinds,'loot'],true)||!is_int($body['expectedRevision']??null)||$body['expectedRevision']<0)throw new InvalidArgumentException('INVALID_INPUT');
    $kind=$body['kind'];$id=$body['id']??null;$rev=$body['expectedRevision'];$op=$body['operation']??null;
    if($id!==null)\Pokelar\Locations\ArchiveInput::id($id);
    if($kind==='loot')return pokelar_location_archive_loot($pdo,$ctx,$id,$rev,$op,$body['fields']??[]);
    if($op==='delete'){
        if($id===null||!empty($body['fields']))throw new InvalidArgumentException('INVALID_INPUT');
        $out=$a->delete($kind,$id,$rev);
    }else{
        if(!in_array($op,['create','patch'],true)||($op==='create')!==($id===null)||!is_array($body['fields']??null))throw new InvalidArgumentException('INVALID_INPUT');
        $out=$a->save($kind,$id,$body['fields'],$rev,$op==='patch');
    }
    return ['ok'=>true]+$out;
}

function pokelar_location_archive_loot(PDO $pdo,array $ctx,?int $id,int $rev,mixed $op,mixed $fields):array{
    if(!$pdo->inTransaction()||$ctx['role']!=='master'||!$ctx['write'])throw new \Pokelar\Locations\ApiProblem(403,'MASTER_WRITE_REQUIRED');
    $scope=$ctx['campaignId'];
    $q=$pdo->prepare('SELECT revision FROM location_runtime WHERE campaign_id=? FOR UPDATE');$q->execute([$scope]);
    if((int)$q->fetchColumn()!==$rev)throw new \Pokelar\Locations\ApiProblem(409,'STALE_EDITOR');
    $old=null;
    if($id!==null){
        $q=$pdo->prepare('SELECT ll.* FROM location_loot ll JOIN locations l ON l.id=ll.location_id WHERE ll.id=? AND l.campaign_id=? FOR UPDATE');
        $q->execute([$id,$scope]);$old=$q->fetch(PDO::FETCH_ASSOC);
        if(!$old)throw new \Pokelar\Locations\ApiProblem(404,'NOT_FOUND');
        // Attributed loot is an immutable historical grant; never reopen it.
        if($old['collected_by_trainer_id']!==null)throw new \Pokelar\Locations\ApiProblem(409,'COLLECTED_LOOT');
    }
    if(!is_array($fields)||!in_array($op,['create','patch','delete'],true)||($op==='create')!==($id===null))throw new InvalidArgumentException('INVALID_LOOT');
    $containerId=$fields['containerEntityId']??null;
    if(array_key_exists('containerEntityId',$fields)){
        \Pokelar\Locations\ArchiveInput::id($containerId);
        $q=$pdo->prepare("SELECT e.poi_id,p.location_id FROM entity_instances e JOIN location_pois p ON p.id=e.poi_id AND p.campaign_id=e.campaign_id WHERE e.campaign_id=? AND e.id=? AND e.category='container'");
        $q->execute([$scope,$containerId]);$container=$q->fetch(PDO::FETCH_ASSOC);
        if(!$container||($old&&((int)$old['poi_id']!==(int)$container['poi_id']||(int)$old['location_id']!==(int)$container['location_id'])))throw new \Pokelar\Locations\ApiProblem(409,'INVALID_REFERENCE');
        if($op!=='delete'&&(($fields['poiId']??null)!==(int)$container['poi_id']||($fields['locationId']??null)!==(int)$container['location_id']))throw new \Pokelar\Locations\ApiProblem(409,'INVALID_REFERENCE');
        unset($fields['containerEntityId']);
    }
    if($op==='delete'){
        if($fields||!$old)throw new InvalidArgumentException('INVALID_LOOT');
        $q=$pdo->prepare('SELECT 1 FROM location_action_requests WHERE campaign_id=? AND loot_id=? LIMIT 1');$q->execute([$scope,$id]);
        if($q->fetchColumn()!==false)throw new \Pokelar\Locations\ApiProblem(409,'REFERENCED_RESOURCE');
        $pdo->prepare('DELETE FROM location_loot WHERE id=?')->execute([$id]);
    }else{
        if(array_diff(array_keys($fields),['locationId','poiId','itemId','name','quantity','notes','isCollected']))throw new InvalidArgumentException('INVALID_LOOT');
        $get=static fn($k,$col,$default=null)=>array_key_exists($k,$fields)?$fields[$k]:($old[$col]??$default);
        $lid=\Pokelar\Locations\ArchiveInput::id($get('locationId','location_id')===null?null:(array_key_exists('locationId',$fields)?$fields['locationId']:(int)$old['location_id']));
        if(!pokelar_cam_root_exists($pdo,$ctx,'locations',$lid,true))throw new \Pokelar\Locations\ApiProblem(409,'INVALID_REFERENCE');
        $poi=$get('poiId','poi_id');$item=$get('itemId','item_id');
        if(!array_key_exists('poiId',$fields)&&$poi!==null)$poi=(int)$poi;
        if(!array_key_exists('itemId',$fields)&&$item!==null)$item=(int)$item;
        \Pokelar\Locations\ArchiveInput::id($poi,true);\Pokelar\Locations\ArchiveInput::id($item,true);
        if($poi!==null){$q=$pdo->prepare('SELECT 1 FROM location_pois WHERE campaign_id=? AND id=? AND location_id=?');$q->execute([$scope,$poi,$lid]);if($q->fetchColumn()===false)throw new \Pokelar\Locations\ApiProblem(409,'INVALID_REFERENCE');}
        if($item!==null&&!pokelar_cam_item_access($pdo,$ctx,$item,false,true))throw new \Pokelar\Locations\ApiProblem(409,'INVALID_REFERENCE');
        $name=$get('name','item_name');$qty=array_key_exists('quantity',$fields)?$fields['quantity']:(int)($old['quantity']??1);$notes=$get('notes','notes');
        if(!is_string($name)||trim($name)===''||mb_strlen($name)>150||!is_int($qty)||$qty<1||$qty>2147483647||($notes!==null&&(!is_string($notes)||mb_strlen($notes)>60000)))throw new InvalidArgumentException('INVALID_LOOT');
        $collected=array_key_exists('isCollected',$fields)?$fields['isCollected']:(bool)($old['is_collected']??false);
        if(!is_bool($collected)||($op==='create'&&$collected))throw new InvalidArgumentException('INVALID_LOOT');
        if($id===null){
            $pdo->prepare('INSERT INTO location_loot(location_id,poi_id,item_id,item_name,quantity,notes) VALUES(?,?,?,?,?,?)')->execute([$lid,$poi,$item,trim($name),$qty,$notes]);$id=(int)$pdo->lastInsertId();
        }else{
            // Historical target FK protects a request's original room. No
            // relocation of referenced loot; edits cancel pending receipts.
            $q=$pdo->prepare('SELECT 1 FROM location_action_requests WHERE campaign_id=? AND loot_id=? LIMIT 1');$q->execute([$scope,$id]);
            if((int)$old['location_id']!==$lid&&$q->fetchColumn()!==false)throw new \Pokelar\Locations\ApiProblem(409,'REFERENCED_RESOURCE');
            $pdo->prepare('UPDATE location_loot SET location_id=?,poi_id=?,item_id=?,item_name=?,quantity=?,notes=?,is_collected=?,collected_at=CASE WHEN ?=1 THEN COALESCE(collected_at,NOW()) ELSE NULL END WHERE id=?')->execute([$lid,$poi,$item,trim($name),$qty,$notes,(int)$collected,(int)$collected,$id]);
            $pdo->prepare("UPDATE location_action_requests SET status='cancelled',resolved_at=CURRENT_TIMESTAMP(6) WHERE campaign_id=? AND loot_id=? AND status='pending'")->execute([$scope,$id]);
        }
    }
    $pdo->prepare('UPDATE location_runtime SET revision=revision+1 WHERE campaign_id=?')->execute([$scope]);
    pokelar_log_operation($pdo,['id'=>$ctx['userId'],'role'=>'master'],'r03_'.$op.'_loot','location_loot',(string)$id,[],true,$scope);
    return ['ok'=>true,'id'=>$id,'revision'=>$rev+1];
}
