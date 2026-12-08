<?php
declare(strict_types=1);
require_once __DIR__.'/master_private_workspace.php';

// CAM-D7-E3: local Master projections and custom item models. Platform
// operations and legacy distribution writers are deliberately not mounted here.
function pokelar_cam_master_match(string $method,string $route):?string{
    if($cap=pokelar_master_workspace_match($method,$route))return $cap;
    if($method==='GET'&&in_array($route,['/admin/dashboard','/admin/logs'],true))return 'master_read';
    if($method==='POST'&&$route==='/admin/items')return 'master_write';
    if($method==='DELETE'&&preg_match('~^/admin/items/[1-9][0-9]*$~D',$route))return 'master_write';
    return null;
}
function pokelar_cam_master_logs(PDO $pdo,string $scope,int $limit):array{
    if(!in_array($limit,[15,200],true))throw new LogicException('Invalid audit limit');
    $q=$pdo->prepare("SELECT id,actor_user_id,actor_email,actor_role,action,entity_type,entity_id,details_json,created_at
        FROM operation_logs WHERE campaign_id=? AND scope_kind='campaign' ORDER BY id DESC LIMIT $limit");
    $q->execute([$scope]);return $q->fetchAll(PDO::FETCH_ASSOC);
}
function pokelar_cam_master_dashboard(PDO $pdo,string $scope):array{
    $queries=[
        'trainersTotal'=>'SELECT COUNT(*) FROM trainers WHERE campaign_id=?',
        'trainersPg'=>"SELECT COUNT(*) FROM trainers WHERE campaign_id=? AND trainer_type='PG' AND is_archived=0",
        'trainersPng'=>"SELECT COUNT(*) FROM trainers WHERE campaign_id=? AND trainer_type='PNG' AND is_archived=0",
        'trainersArchived'=>'SELECT COUNT(*) FROM trainers WHERE campaign_id=? AND is_archived=1',
        'usersActive'=>"SELECT COUNT(*) FROM campaign_memberships m JOIN app_users u ON u.id=m.user_id WHERE m.campaign_id=? AND m.status='active' AND u.status='active'",
        'usersPending'=>"SELECT COUNT(*) FROM campaign_memberships WHERE campaign_id=? AND campaign_role='trainer' AND status='pending'",
        'pokemonTotal'=>'SELECT COUNT(*) FROM trainer_pokemon p WHERE p.campaign_id=? AND (p.trainer_id IS NULL OR EXISTS(SELECT 1 FROM trainers t WHERE t.id=p.trainer_id AND t.campaign_id=p.campaign_id))',
        'pokemonActive'=>'SELECT COUNT(*) FROM trainer_pokemon p WHERE p.campaign_id=? AND p.is_reserve=0 AND (p.trainer_id IS NULL OR EXISTS(SELECT 1 FROM trainers t WHERE t.id=p.trainer_id AND t.campaign_id=p.campaign_id))',
        'pokemonReserve'=>'SELECT COUNT(*) FROM trainer_pokemon p WHERE p.campaign_id=? AND p.is_reserve=1 AND (p.trainer_id IS NULL OR EXISTS(SELECT 1 FROM trainers t WHERE t.id=p.trainer_id AND t.campaign_id=p.campaign_id))',
        'items'=>'SELECT COUNT(*) FROM items i WHERE '.pokelar_item_scope_sql('i','?'),
        'archiveDocs'=>'SELECT COUNT(*) FROM archive_documents WHERE campaign_id=?',
        'locations'=>'SELECT COUNT(*) FROM locations WHERE campaign_id=?',
    ];
    $counts=[];
    foreach($queries as $key=>$sql){$q=$pdo->prepare($sql);$q->execute([$scope]);$counts[$key]=(int)$q->fetchColumn();}
    foreach(['species'=>'pokemon_species','moves'=>'moves','abilities'=>'abilities'] as $key=>$table)$counts[$key]=(int)$pdo->query("SELECT COUNT(*) FROM $table")->fetchColumn();
    // Legacy counts remain only for the existing dashboard. No remote player
    // stock access or new distribution implementation is implied.
    foreach(['warehouseItems'=>'warehouse_items','mensaItems'=>'mensa_items'] as $key=>$table){
        $q=$pdo->prepare('SELECT COUNT(*) FROM '.$table.' s WHERE s.campaign_id=? AND (s.item_id IS NULL OR EXISTS(
            SELECT 1 FROM items i WHERE i.id=s.item_id AND '.pokelar_item_scope_sql('i','?').'))');
        $q->execute([$scope,$scope]);$counts[$key]=(int)$q->fetchColumn();
    }
    $q=$pdo->prepare("SELECT u.id,u.email,u.display_name,NULL AS avatar_url,m.status,t.id AS trainer_id,NULL AS access_note,
        u.last_login_at,m.created_at FROM campaign_memberships m JOIN app_users u ON u.id=m.user_id
        LEFT JOIN trainers t ON t.id=m.trainer_id AND t.campaign_id=m.campaign_id
        WHERE m.campaign_id=? AND m.campaign_role='trainer' AND m.status='pending' ORDER BY m.created_at DESC,u.id");
    $q->execute([$scope]);$pending=$q->fetchAll(PDO::FETCH_ASSOC);
    $q=$pdo->prepare('SELECT campaign_name,data_mode,updated_at FROM campaign_config WHERE id=?');
    $q->execute([$scope]);$root=$q->fetch(PDO::FETCH_ASSOC);
    if(!$root)pokelar_cam_deny(404,'CAMPAIGN_NOT_AVAILABLE');
    return ['ok'=>true,'counts'=>$counts,'pendingUsers'=>$pending,'recentLogs'=>pokelar_cam_master_logs($pdo,$scope,15),'campaign'=>$root];
}
function pokelar_cam_item_text(mixed $v,int $limit,bool $required=false):?string{
    if($v===null&&!$required)return null;
    if(!is_string($v)||strlen($v)>$limit||($required&&trim($v)===''))throw new DomainException('Testo strumento non valido.',400);
    return trim($v);
}
function pokelar_cam_item_model_revision(array $row):string{
    ksort($row);
    return hash('sha256',json_encode($row,JSON_THROW_ON_ERROR));
}
function pokelar_cam_official_item(array $row):bool{
    return $row['scope_kind']==='official'&&$row['scope_namespace']==='G'&&$row['campaign_id']===null&&(int)$row['is_custom']===0;
}
function pokelar_cam_item_model(PDO $pdo,array $ctx,array $actor,string $method,string $route,array $body,bool $official=false):array{
    // Official mode is selected only by the separately authorized platform
    // service, never from a Master request field.
    if(!$pdo->inTransaction())throw new LogicException('Item writer requires transaction');
    $scope=$official?null:$ctx['campaignId'];$id=null;$old=[];
    if($official&&($ctx['platformRole']??null)!=='admin')pokelar_cam_deny(403,'PLATFORM_ADMIN_REQUIRED');
    if($official&&$method==='DELETE')pokelar_cam_deny(409,'OFFICIAL_DELETE_GATE');
    if($method==='DELETE'){
        $id=pokelar_cam_uint(substr($route,strlen('/admin/items/')));
        if($id===null||$id==='0')throw new DomainException('Identificativo strumento non valido.',400);
    }elseif(array_key_exists('dbId',$body)&&$body['dbId']!==null){
        $id=pokelar_cam_uint($body['dbId']);
        if($id===null||$id==='0')throw new DomainException('Identificativo strumento non valido.',400);
    }
    if($id!==null){
        if(!$official&&!pokelar_cam_item_access($pdo,$ctx,$id,true,true))pokelar_cam_deny(404,'ITEM_NOT_AVAILABLE');
        $q=$pdo->prepare('SELECT * FROM items WHERE id=? FOR UPDATE');$q->execute([$id]);$old=$q->fetch(PDO::FETCH_ASSOC);
        if($official&&(!$old||!pokelar_cam_official_item($old)))pokelar_cam_deny(404,'ITEM_NOT_AVAILABLE');
        if($official&&(!is_string($body['expectedModelRevision']??null)||
            !hash_equals(pokelar_cam_item_model_revision($old),$body['expectedModelRevision'])))pokelar_cam_deny(409,'ITEM_MODEL_STALE');
    }
    if($official)unset($body['expectedModelRevision']);
    $log=static function($action,$key)use($pdo,$actor,$scope,$official){
        if($official)pokelar_cam_admin_audit($pdo,(string)$actor['id'],null,'cam.official.'.$action,'items',(string)$key,[]);
        else pokelar_log_operation($pdo,$actor,$action,'items',(string)$key,[],true,$scope);
    };
    if($method==='DELETE'){
        // Refuse to remove a model still used by inventories, held equipment,
        // legacy stocks, fixed loot or historical effects. Never detach links
        // or cascade through existing game data as a side effect of deletion.
        $links=['trainer_inventory'=>['item_id'],'trainer_pokemon'=>['held_item_id','pokeball_item_id'],
            'warehouse_items'=>['item_id'],'mensa_items'=>['item_id'],'location_loot'=>['item_id'],'campaign_item_effects'=>['item_id']];
        foreach($links as $table=>$columns)foreach($columns as $col){
            if(!pokelar_cam_schema_col($pdo,$table,$col))continue;
            $q=$pdo->prepare("SELECT 1 FROM $table WHERE $col=? LIMIT 1");$q->execute([$id]);
            if($q->fetchColumn()!==false)throw new DomainException('Strumento collegato a dati di gioco: conserva il modello.',409);
        }
        // Unknown future FK consumers must not silently lose their references.
        $q=$pdo->query("SELECT TABLE_NAME,COLUMN_NAME FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
            WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME='items' AND REFERENCED_COLUMN_NAME='id'");
        foreach($q->fetchAll(PDO::FETCH_ASSOC) as $link){
            $t=pokelar_cam_ident($link['TABLE_NAME']);$col=pokelar_cam_ident($link['COLUMN_NAME']);
            $check=$pdo->prepare("SELECT 1 FROM $t WHERE $col=? LIMIT 1");$check->execute([$id]);
            if($check->fetchColumn()!==false)throw new DomainException('Strumento collegato a dati di gioco.',409);
        }
        $pdo->prepare("DELETE FROM items WHERE id=? AND campaign_id=? AND scope_kind='campaign' AND is_custom=1")->execute([$id,$scope]);
        $log('delete_item',$id);return [200,['ok'=>true]];
    }
    $allowed=['dbId','id','name','category','description','effect','cost','imageUrl','isHealingItem','defaultMaxUses','isConsumable','isStackable','healingUnits','specialProperties','isCustom','useProfile','effectDefinitions','isFromCatalog','isPokeball','medicine'];
    if(array_diff(array_keys($body),$allowed))throw new DomainException('Campi strumento non validi.',400);
    if(array_key_exists('isCustom',$body)&&$body['isCustom']!==!$official)throw new DomainException('Tipo di modello non modificabile.',403);
    $name=pokelar_cam_item_text($body['name']??$old['name']??null,150,true);
    $slug=$old['slug']??pokelar_slug(pokelar_cam_item_text($body['id']??$name,150,true),'item',0);
    if(strlen($slug)>128)throw new DomainException('Identificativo strumento troppo lungo.',400);
    // Never upsert by slug: old unique keys might still be global. Reject an
    // official collision, even before scoped unique keys are installed.
    $q=$pdo->prepare("SELECT id FROM items WHERE slug=? AND (scope_namespace='G' OR scope_namespace=?) AND id<>? LIMIT 1 FOR UPDATE");
    $q->execute([$slug,$official?'G':'C:'.$scope,$id??'0']);
    if($q->fetchColumn()!==false)throw new DomainException('Identificativo strumento già utilizzato.',409);
    $data=['name'=>$name];
    foreach(['category'=>['category',64],'description'=>['description',60000],'effect'=>['effect',60000],'cost'=>['cost',64],'specialProperties'=>['special_properties',60000]] as $key=>[$column,$limit]){
        $data[$column]=array_key_exists($key,$body)?pokelar_cam_item_text($body[$key],$limit,$key==='category'):($old[$column]??($key==='category'?'Strumento Base':null));
    }
    foreach(['isHealingItem'=>['is_healing_item',0],'isConsumable'=>['is_consumable',1],'isStackable'=>['is_stackable',1]] as $key=>[$column,$default]){
        if(array_key_exists($key,$body)&&!is_bool($body[$key]))throw new DomainException('Parametro strumento non valido.',400);
        $data[$column]=(int)($body[$key]??$old[$column]??$default);
    }
    foreach(['defaultMaxUses'=>'default_max_uses','healingUnits'=>'healing_units'] as $key=>$column){
        $v=array_key_exists($key,$body)?$body[$key]:($old[$column]??null);
        if($v!==null&&$v!==''&&((!is_int($v)&&!(is_string($v)&&ctype_digit($v)))||(int)$v<1||(int)$v>2147483647))throw new DomainException('Capacità non valida.',400);
        $data[$column]=$v===null||$v===''?null:(int)$v;
    }
    // Only canonical local item icons. An unchanged legacy reference stays
    // preserved in storage but is not projected unless the ACL validates it.
    if(array_key_exists('imageUrl',$body)){
        $url=$body['imageUrl'];
        if($url===null||$url==='')$data['image_url']=null;
        elseif($url!==($old['image_url']??null)){
            $assetId=pokelar_location_reference_id($url);
            if($official||$assetId===null||!pokelar_cam_local_item_media($pdo,$ctx,$assetId))
                throw new DomainException('Icona strumento non disponibile.',422);
            $data['image_url']=$url;
        }
    }
    $savedProfile=isset($old['use_profile_json'])&&$old['use_profile_json']!==''?json_decode($old['use_profile_json'],true,512,JSON_THROW_ON_ERROR):null;
    $profile=pokelar_item_profile(array_key_exists('useProfile',$body)?$body['useProfile']:$savedProfile);
    if($profile&&in_array(pokelar_item_medicine($name)['kind']??'',['potion','full','cure'],true))throw new DomainException('Questo medicinale usa gli effetti ufficiali Pokérole.',422);
    if(array_key_exists('useProfile',$body))$data['use_profile_json']=pokelar_json_encode_nullable($profile);
    if(array_key_exists('effectDefinitions',$body))$data['effect_definitions_json']=pokelar_json_encode_nullable(pokelar_item_validate_definition($body['effectDefinitions']));
    if($id===null){
        $data=['slug'=>$slug,'campaign_id'=>$scope,'scope_kind'=>$official?'official':'campaign','scope_namespace'=>$official?'G':'C:'.$scope,'is_custom'=>$official?0:1]+$data;
        try{$pdo->prepare('INSERT INTO items('.implode(',',array_keys($data)).') VALUES('.implode(',',array_fill(0,count($data),'?')).')')->execute(array_values($data));}
        catch(PDOException $e){if((int)($e->errorInfo[1]??0)===1062)throw new DomainException('Identificativo strumento già utilizzato.',409);throw $e;}
        $id=$pdo->lastInsertId();
    }else{
        $set=implode(',',array_map(static fn($k)=>$k.'=?',array_keys($data)));
        if($official)$pdo->prepare("UPDATE items SET $set WHERE id=? AND campaign_id IS NULL AND scope_kind='official' AND scope_namespace='G' AND is_custom=0")->execute([...array_values($data),$id]);
        else $pdo->prepare("UPDATE items SET $set WHERE id=? AND campaign_id=? AND scope_kind='campaign' AND is_custom=1")->execute([...array_values($data),$id,$scope]);
    }
    $log('save_item',$id);return [200,['ok'=>true,'dbId'=>(int)$id]];
}
function pokelar_cam_master_service(PDO $pdo,array $ctx,array $actor,string $method,string $route,array $body):array{
    if(!$pdo->inTransaction()||$ctx['role']!=='master')throw new LogicException('Master context required');
    if(pokelar_master_workspace_match($method,$route)){
        header('Cache-Control: no-store');
        return pokelar_master_workspace_service($pdo,$actor,$ctx['campaignId'],$method,$route,$body);
    }
    if($route==='/admin/dashboard')return [200,pokelar_cam_master_dashboard($pdo,$ctx['campaignId'])];
    if($route==='/admin/logs')return [200,['ok'=>true,'logs'=>pokelar_cam_master_logs($pdo,$ctx['campaignId'],200)]];
    return pokelar_cam_item_model($pdo,$ctx,$actor,$method,$route,$body);
}
