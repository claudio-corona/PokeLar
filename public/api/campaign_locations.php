<?php
declare(strict_types=1);

// CAM-D7-E2: legacy location metadata and fixed loot, with explicit Master
// authorization. The future POI/presence/distribution workflow remains closed.
function pokelar_cam_location_match(string $method,string $route):?string{
    if($route==='/admin/locations'&&in_array($method,['GET','POST'],true))return $method==='GET'?'master_read':'master_write';
    if(preg_match('~^/admin/locations/[1-9][0-9]*$~D',$route)&&in_array($method,['PUT','DELETE'],true))return 'master_write';
    if($method==='POST'&&preg_match('~^/(?:admin/locations/[1-9][0-9]*/loot|locations/loot/[1-9][0-9]*/collect)$~D',$route))return 'master_write';
    if(in_array($method,['PATCH','DELETE'],true)&&preg_match('~^/admin/location-loot/[1-9][0-9]*$~D',$route))return 'master_write';
    return null;
}
function pokelar_cam_location_text(mixed $v,int $limit,bool $required=false):?string{
    if($v===null&&!$required)return null;
    if(!is_string($v)||strlen($v)>$limit||($required&&trim($v)===''))throw new DomainException('Testo non valido.',400);
    return trim($v);
}
function pokelar_cam_location_id(mixed $v):int{
    $id=filter_var($v,FILTER_VALIDATE_INT,['options'=>['min_range'=>1]]);
    if($id===false||is_bool($v))throw new DomainException('Identificativo non valido.',400);
    return $id;
}
function pokelar_cam_location_row(PDO $pdo,string $scope,int $id):array{
    $q=$pdo->prepare('SELECT * FROM locations WHERE id=? AND campaign_id=? FOR UPDATE');
    $q->execute([$id,$scope]);$row=$q->fetch(PDO::FETCH_ASSOC);
    if(!$row)pokelar_cam_deny(404,'LOCATION_NOT_AVAILABLE');
    return $row;
}
function pokelar_cam_loot_row(PDO $pdo,string $scope,int $id):array{
    $q=$pdo->prepare('SELECT ll.* FROM location_loot ll JOIN locations l ON l.id=ll.location_id WHERE ll.id=? AND l.campaign_id=? FOR UPDATE');
    $q->execute([$id,$scope]);$row=$q->fetch(PDO::FETCH_ASSOC);
    if(!$row)pokelar_cam_deny(404,'LOOT_NOT_AVAILABLE');
    return $row;
}
function pokelar_cam_location_service(PDO $pdo,array $ctx,array $actor,string $method,string $route,array $body):array{
    if(!$pdo->inTransaction()||$ctx['role']!=='master')throw new LogicException('Master location context required');
    $scope=$ctx['campaignId'];
    if($method==='GET')return [200,['ok'=>true,'locations'=>pokelar_cam_http_locations($pdo,$ctx,true)]];
    if(pokelar_table_exists($pdo,'location_runtime')){
        $q=$pdo->prepare('SELECT 1 FROM location_runtime WHERE campaign_id=?');$q->execute([$scope]);
        if($q->fetchColumn()!==false)throw new DomainException('Archivio Luoghi R03 attivo: operazioni legacy sospese fino al raccordo L6.',409);
    }
    $log=static fn($action,$table,$id,$details=[])=>pokelar_log_operation($pdo,$actor,$action,$table,(string)$id,$details,true,$scope);
    if($route==='/admin/locations'||preg_match('~^/admin/locations/([1-9][0-9]*)$~D',$route,$m)){
        $id=isset($m[1])?pokelar_cam_location_id($m[1]):null;
        $old=$id===null?null:pokelar_cam_location_row($pdo,$scope,$id);
        if($method==='DELETE'){
            $q=$pdo->prepare('SELECT 1 FROM location_loot WHERE location_id=? LIMIT 1');$q->execute([$id]);
            if($q->fetchColumn())throw new DomainException('Luogo con raccolte registrate: conserva lo storico.',409);
            $pdo->prepare('DELETE FROM locations WHERE id=? AND campaign_id=?')->execute([$id,$scope]);
            $log('delete_location','locations',$id);return [200,['ok'=>true]];
        }
        if(array_diff(array_keys($body),['name','slug','regionLabel','description','mapImageUrl','cameraImageUrl','radarNotes','isPublished','isSecret','sortOrder']))throw new DomainException('Campi luogo non validi.',400);
        $name=pokelar_cam_location_text($body['name']??$old['name']??null,160,true);
        $slug=pokelar_slug(pokelar_cam_location_text($body['slug']??$name,160,true),'loc',0);
        if($id===null){
            $q=$pdo->prepare('SELECT id FROM locations WHERE slug=? AND campaign_id=? FOR UPDATE');$q->execute([$slug,$scope]);
            if(($existing=$q->fetchColumn())!==false){$id=(int)$existing;$old=pokelar_cam_location_row($pdo,$scope,$id);}
        }
        $map=['regionLabel'=>['region_label',120],'description'=>['description',60000],'radarNotes'=>['radar_notes',60000]];
        $data=['name'=>$name];
        foreach($map as $key=>[$column,$limit])$data[$column]=array_key_exists($key,$body)?pokelar_cam_location_text($body[$key],$limit):($old[$column]??null);
        foreach(['mapImageUrl'=>'map_image_url','cameraImageUrl'=>'camera_image_url'] as $key=>$column){
            $v=array_key_exists($key,$body)?$body[$key]:($old[$column]??null);
            if($v===null||$v===''){$data[$column]=null;continue;}
            $assetId=pokelar_location_reference_id($v);
            if($assetId===null||!pokelar_cam_http_media($pdo,$ctx,$assetId))throw new DomainException('Immagine del luogo non disponibile nella campagna.',422);
            $data[$column]=$v;
        }
        foreach(['isPublished'=>['is_published',1],'isSecret'=>['is_secret',0]] as $key=>[$column,$default]){
            if(array_key_exists($key,$body)&&!is_bool($body[$key])&&!in_array($body[$key],[0,1],true))throw new DomainException('Visibilità non valida.',400);
            $data[$column]=(int)($body[$key]??$old[$column]??$default);
        }
        $sort=$body['sortOrder']??(int)($old['sort_order']??0);
        if(!is_int($sort)||$sort<-2147483648||$sort>2147483647)throw new DomainException('Ordine luogo non valido.',400);
        $data['sort_order']=$sort;
        if($id===null){
            $data=['campaign_id'=>$scope,'slug'=>$slug]+$data;
            try{$pdo->prepare('INSERT INTO locations('.implode(',',array_keys($data)).') VALUES('.implode(',',array_fill(0,count($data),'?')).')')->execute(array_values($data));}
            catch(PDOException $e){if((int)($e->errorInfo[1]??0)===1062)throw new DomainException('Slug non disponibile prima del cutover.',409);throw $e;}
            $id=(int)$pdo->lastInsertId();
        }else{
            $set=implode(',',array_map(static fn($k)=>$k.'=?',array_keys($data)));
            $pdo->prepare('UPDATE locations SET '.$set.' WHERE id=? AND campaign_id=?')->execute([...array_values($data),$id,$scope]);
        }
        $log('save_location','locations',$id);return [200,['ok'=>true,'id'=>$id]];
    }
    if(preg_match('~^/admin/locations/([1-9][0-9]*)/loot$~D',$route,$m)){
        $loc=pokelar_cam_location_id($m[1]);pokelar_cam_location_row($pdo,$scope,$loc);
        if(array_diff(array_keys($body),['itemId','itemName','quantity','rarity','notes']))throw new DomainException('Campi loot non validi.',400);
        $item=isset($body['itemId'])?pokelar_cam_location_id($body['itemId']):null;
        if($item!==null&&!pokelar_cam_item_access($pdo,$ctx,$item,false,true))pokelar_cam_deny(404,'ITEM_NOT_AVAILABLE');
        $name=pokelar_cam_location_text($body['itemName']??null,150,true);
        $qty=$body['quantity']??1;if(!is_int($qty)||$qty<1||$qty>2147483647)throw new DomainException('Quantità non valida.',400);
        $pdo->prepare('INSERT INTO location_loot(location_id,item_id,item_name,quantity,rarity,notes) VALUES(?,?,?,?,?,?)')->execute([$loc,$item,$name,$qty,pokelar_cam_location_text($body['rarity']??null,64),pokelar_cam_location_text($body['notes']??null,60000)]);
        $id=(int)$pdo->lastInsertId();$log('create_loot','location_loot',$id);return [201,['ok'=>true,'id'=>$id]];
    }
    if(preg_match('~^/locations/loot/([1-9][0-9]*)/collect$~D',$route,$m)){
        // E18: the Master chooses the recipient explicitly. No grant based on
        // a legacy master.trainer_id; no player can call this writer.
        if(array_diff(array_keys($body),['targetTrainerId'])||!is_int($body['targetTrainerId']??null))throw new DomainException('Indica il destinatario della raccolta.',400);
        $tid=pokelar_cam_location_id($body['targetTrainerId']);
        return [200,pokelar_cam_location_grant($pdo,$ctx,$actor,$tid,pokelar_cam_location_id($m[1]))];
    }
    if(preg_match('~^/admin/location-loot/([1-9][0-9]*)$~D',$route,$m)){
        $id=pokelar_cam_location_id($m[1]);$loot=pokelar_cam_loot_row($pdo,$scope,$id);
        // Keep collected inventory grants auditable; no reopen/regrant or
        // deletion of a record that is already attributed to a recipient.
        if($loot['collected_by_trainer_id']!==null)throw new DomainException('Raccolta attribuita: conserva lo storico.',409);
        if($method==='DELETE'){$pdo->prepare('DELETE FROM location_loot WHERE id=?')->execute([$id]);$log('delete_loot','location_loot',$id);return [200,['ok'=>true]];}
        if(array_diff(array_keys($body),['isCollected','collectedByTrainerId'])||!is_bool($body['isCollected']??null)||isset($body['collectedByTrainerId']))throw new DomainException('Per consegnare il loot usa la raccolta esplicita.',400);
        $flag=(int)$body['isCollected'];
        $pdo->prepare('UPDATE location_loot SET is_collected=?,collected_at=CASE WHEN ?=1 THEN NOW() ELSE NULL END WHERE id=?')->execute([$flag,$flag,$id]);
        $log('mark_loot','location_loot',$id);return [200,['ok'=>true]];
    }
    throw new LogicException('Unknown location route');
}

// Shared E18 inventory grant: legacy explicit Master grant or approved R03 receipt.
function pokelar_cam_location_grant(PDO $pdo,array $ctx,array $actor,int $tid,int $id):array{
    if(!$pdo->inTransaction()||$ctx['role']!=='master')throw new LogicException('Master location grant required');
    $scope=$ctx['campaignId'];
        $q=$pdo->prepare('SELECT id FROM trainers WHERE id=? AND campaign_id=? AND is_archived=0 FOR UPDATE');$q->execute([$tid,$scope]);
        if(!$q->fetchColumn())pokelar_cam_deny(404,'TRAINER_NOT_AVAILABLE');
        pokelar_lock_trainer_inventory($pdo,$tid,$scope);
        $loot=pokelar_cam_loot_row($pdo,$scope,$id);
        if(!empty($loot['is_collected']))throw new DomainException('Oggetto già raccolto.',409);
        if($loot['item_id']!==null&&!pokelar_cam_item_access($pdo,$ctx,$loot['item_id'],false,true))pokelar_cam_deny(409,'ITEM_SCOPE_INVALID');
        $qty=(int)$loot['quantity'];if($qty<1)throw new DomainException('Quantità loot non valida.',409);
        $item=['item_id'=>$loot['item_id'],'item_name'=>$loot['item_name'],'category'=>'Oggetto Raccolto','description'=>'Raccolto sul campo'];
        if($loot['item_id']!==null){
            $q=$pdo->prepare('SELECT name,category,default_max_uses,healing_units FROM items WHERE id=?');$q->execute([$loot['item_id']]);$model=$q->fetch();
            if(!$model)pokelar_cam_deny(409,'ITEM_SCOPE_INVALID');
            $item['item_name']=$model['name'];$item['category']=$model['category'];
            $item['max_uses']=$model['default_max_uses']??$model['healing_units']??null;
        }
        pokelar_append_inventory($pdo,$tid,$item,$qty,'BORSA');
        $pdo->prepare('UPDATE location_loot SET is_collected=1,collected_by_trainer_id=?,collected_at=NOW() WHERE id=?')->execute([$tid,$id]);
        pokelar_log_operation($pdo,$actor,'collect_loot','location_loot',(string)$id,['trainerId'=>$tid,'quantity'=>$qty],true,$scope);
        return ['ok'=>true,'itemName'=>$item['item_name']];
}
