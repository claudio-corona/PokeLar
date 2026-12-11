<?php
declare(strict_types=1);
// R04.2: model/instance archive only. No player effects or generic scripting.
function pokelar_entities_ready(PDO $pdo):bool{
    return pokelar_table_exists($pdo,'entity_models')&&pokelar_table_exists($pdo,'entity_instances');
}
function pokelar_entities_install(PDO $pdo,bool $approved=false):array{
    if(PHP_SAPI!=='cli'||$pdo->inTransaction()||!$approved)throw new LogicException('R04 explicit offline approval required');
    require_once __DIR__.'/location_foundation.php';
    pokelar_locations_assert_cam($pdo);pokelar_locations_assert_foundation($pdo);
    if(!pokelar_device_ready($pdo))throw new RuntimeException('R04.1 required');
    $sql=file_get_contents(__DIR__.'/../../database/migrations/entities/01_foundation.sql');
    $applied=[];
    foreach(explode(';',preg_replace('/^--[^\n]*\n/m','',$sql)) as $stmt){
        $stmt=trim($stmt);if($stmt==='')continue;
        if(!preg_match('/^CREATE TABLE IF NOT EXISTS (entity_models|entity_instances) \(/D',$stmt,$m))throw new LogicException('Unexpected entity DDL');
        if(!pokelar_cam_schema_table($pdo,$m[1])){$pdo->exec($stmt);$applied[]=$m[1];}
    }
    foreach(['entity_models','entity_instances'] as $table){
        if(strtolower((string)pokelar_cam_schema_table($pdo,$table))!=='innodb')throw new RuntimeException('Invalid entity schema');
        pokelar_cam_assert_col($pdo,$table,'id','bigint unsigned',false);
        pokelar_cam_assert_col($pdo,$table,'campaign_id','varchar(32)',false,'utf8mb4_unicode_ci');
        pokelar_cam_assert_col($pdo,$table,'revision','bigint unsigned',false);
        pokelar_cam_assert_col($pdo,$table,'config_json','longtext',false,'utf8mb4_unicode_ci');
        pokelar_cam_assert_col($pdo,$table,'initial_state_json','longtext',false,'utf8mb4_unicode_ci');
    }
    pokelar_cam_assert_col($pdo,'entity_instances','poi_id','bigint unsigned',true);
    pokelar_cam_assert_col($pdo,'entity_instances','model_id','bigint unsigned',false);
    pokelar_cam_assert_col($pdo,'entity_instances','state_json','longtext',false,'utf8mb4_unicode_ci');
    pokelar_cam_schema_index($pdo,'entity_instances','uq_entity_primary_poi',['campaign_id','poi_id'],true,$applied);
    pokelar_cam_schema_index($pdo,'entity_models','uq_entity_model_scope',['campaign_id','id'],true,$applied);
    pokelar_cam_schema_index($pdo,'entity_instances','uq_entity_instance_scope',['campaign_id','id'],true,$applied);
    pokelar_cam_schema_fk($pdo,'entity_instances','fk_entity_instance_model',['campaign_id','model_id'],'entity_models',['campaign_id','id'],$applied);
    pokelar_cam_schema_fk($pdo,'entity_instances','fk_entity_instance_poi',['campaign_id','poi_id'],'location_pois',['campaign_id','id'],$applied);
    return $applied;
}
function pokelar_entity_categories():array{
    return ['terminal'=>'Terminale','machine'=>'Macchinario','door'=>'Porta','container'=>'Contenitore','other'=>'Altro','distribution'=>'Distribuzione'];
}
function pokelar_entity_dimensions(string $category):array{
    $integrity=['integrity'=>['intact','damaged','destroyed']];
    $power=['power'=>['off','on']];$access=['access'=>['locked','free']];$alarm=['alarm'=>['off','on']];
    return match($category){
        'terminal'=>$integrity+$power+$access+$alarm,
        'machine'=>$integrity+$power+$alarm,
        'door'=>$integrity+$access+['opening'=>['closed','open']]+$alarm,
        'container'=>$integrity+$access,
        'other'=>$integrity,
        'distribution'=>$integrity+$power+$access,
        default=>throw new DomainException('Categoria non valida.',400)
    };
}
function pokelar_entity_state(string $category,mixed $input):array{
    $dims=pokelar_entity_dimensions($category);
    if(!is_array($input)||array_diff(array_keys($input),array_keys($dims)))throw new DomainException('Stato non valido per la categoria.',400);
    $out=[];foreach($dims as $k=>$values){$v=$input[$k]??$values[0];if(!in_array($v,$values,true))throw new DomainException('Stato non valido.',400);$out[$k]=$v;}
    return $out;
}
function pokelar_entity_config(mixed $input,?PDO $pdo=null,?string $scope=null):array{
    if(!is_array($input)||array_diff(array_keys($input),['name','description','masterNotes','interactions','machinery']))throw new DomainException('Configurazione non valida.',400);
    $out=[];foreach(['name'=>160,'description'=>12000,'masterNotes'=>12000] as $k=>$limit){
        $v=$input[$k]??'';if(!is_string($v)||mb_strlen($v)>$limit||($k==='name'&&trim($v)===''))throw new DomainException('Testo entità non valido.',400);
        $out[$k]=trim($v);
    }
    if(array_key_exists('machinery',$input)){require_once __DIR__.'/entity_machinery.php';$out['machinery']=pokelar_machine_config($input['machinery']);if($pdo!==null&&$scope!==null)pokelar_machine_background_guard($pdo,$scope,$out);}
    if(array_key_exists('interactions',$input)){require_once __DIR__.'/entity_operations.php';$out['interactions']=pokelar_entity_interaction_config($input['interactions']);}
    return $out;
}
function pokelar_entity_id(mixed $v):int{
    if(!is_int($v)||$v<1||$v>9007199254740991)throw new DomainException('Identificativo non valido.',400);
    return $v;
}
function pokelar_entity_json(array $v):string{return json_encode($v,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);}
function pokelar_entity_row(PDO $pdo,string $scope,string $table,int $id):array{
    if(!in_array($table,['entity_models','entity_instances','location_pois','location_links'],true))throw new LogicException('Invalid entity root');
    $q=$pdo->prepare("SELECT * FROM $table WHERE campaign_id=? AND id=? FOR UPDATE");$q->execute([$scope,$id]);$r=$q->fetch(PDO::FETCH_ASSOC);
    if(!$r)throw new DomainException('Risorsa non disponibile.',404);return $r;
}
function pokelar_entity_revision(array $r,array $b):void{
    if(!is_int($b['expectedRevision']??null)||(int)$r['revision']!==$b['expectedRevision'])throw new DomainException('Entità modificata. Aggiorna i dati.',409);
}
function pokelar_entity_public_state(array $row):array{
    $state=pokelar_entity_state($row['category'],json_decode($row['state_json'],true,512,JSON_THROW_ON_ERROR));
    $labels=['intact'=>'Integra','damaged'=>'Danneggiata','destroyed'=>'Distrutta','off'=>'Spenta','on'=>'Accesa','locked'=>'Bloccata','free'=>'Libera','closed'=>'Chiusa','open'=>'Aperta'];
    $label=[];foreach($state as $key=>$v)$label[]=$key==='alarm'?($v==='on'?'Allarme attivo':'Allarme disattivato'):$labels[$v];
    return ['id'=>(int)$row['id'],'category'=>$row['category'],'stateLabel'=>implode(' · ',$label)];
}
function pokelar_entity_for_poi(PDO $pdo,string $scope,int $poi):?array{
    if(!pokelar_entities_ready($pdo))return null;
    $q=$pdo->prepare('SELECT * FROM entity_instances WHERE campaign_id=? AND poi_id=?');$q->execute([$scope,$poi]);return $q->fetch(PDO::FETCH_ASSOC)?:null;
}
function pokelar_entity_link_access(PDO $pdo,string $scope,array $link):string{
    if($link['controller_poi_id']===null)return $link['access_state'];
    $entity=pokelar_entity_for_poi($pdo,$scope,(int)$link['controller_poi_id']);
    if(!$entity||$entity['category']!=='door')return 'blocked';
    $q=$pdo->prepare('SELECT location_id FROM location_pois WHERE campaign_id=? AND id=?');$q->execute([$scope,$link['controller_poi_id']]);$room=(int)$q->fetchColumn();
    if(!in_array($room,[(int)$link['from_location_id'],(int)$link['to_location_id']],true))return 'blocked';
    $s=pokelar_entity_state('door',json_decode($entity['state_json'],true,512,JSON_THROW_ON_ERROR));
    return $s['integrity']!=='destroyed'&&$s['opening']==='open'&&$s['access']==='free'?'available':'blocked';
}
function pokelar_entity_machine_operational(array $entity):bool{
    if($entity['category']!=='machine'||$entity['poi_id']===null)return false;
    $s=pokelar_entity_state('machine',json_decode($entity['state_json'],true,512,JSON_THROW_ON_ERROR));
    return $s['power']==='on'&&$s['integrity']==='intact';
}
function pokelar_entity_master(PDO $pdo,array $ctx,array $b=[],bool $write=false):array{
    if(($ctx['role']??null)!=='master'||!$pdo->inTransaction()||($write&&empty($ctx['write'])))throw new DomainException('Master richiesto.',403);
    if(!pokelar_entities_ready($pdo)){
        if($write)throw new DomainException('Archivio Entità non inizializzato.',409);
        return ['ok'=>true,'ready'=>false,'models'=>[],'instances'=>[],'pois'=>[],'links'=>[],'categories'=>pokelar_entity_categories(),'dimensions'=>[]];
    }
    $scope=$ctx['campaignId'];
    $read=function(string $sql)use($pdo,$scope){$q=$pdo->prepare($sql);$q->execute([$scope]);return $q->fetchAll(PDO::FETCH_ASSOC);};
    if(!$write){
        $models=$read('SELECT * FROM entity_models WHERE campaign_id=? ORDER BY id');
        $instances=$read('SELECT e.*,p.location_id FROM entity_instances e LEFT JOIN location_pois p ON p.campaign_id=e.campaign_id AND p.id=e.poi_id WHERE e.campaign_id=? ORDER BY e.id');
        foreach($models as &$m){$m['config']=json_decode($m['config_json'],true,512,JSON_THROW_ON_ERROR);$m['initialState']=json_decode($m['initial_state_json'],true,512,JSON_THROW_ON_ERROR);unset($m['config_json'],$m['initial_state_json']);}unset($m);
        foreach($instances as &$i){$i['config']=json_decode($i['config_json'],true,512,JSON_THROW_ON_ERROR);$i['initialState']=json_decode($i['initial_state_json'],true,512,JSON_THROW_ON_ERROR);$i['state']=json_decode($i['state_json'],true,512,JSON_THROW_ON_ERROR);unset($i['config_json'],$i['initial_state_json'],$i['state_json']);require_once __DIR__.'/entity_machinery.php';$i['installed']=pokelar_machine_installed($pdo,$scope,(int)$i['id']);}unset($i);
        $dims=[];foreach(array_keys(pokelar_entity_categories()) as $cat)$dims[$cat]=pokelar_entity_dimensions($cat);
        return ['ok'=>true,'ready'=>true,'models'=>$models,'instances'=>$instances,'categories'=>pokelar_entity_categories(),'dimensions'=>$dims,
            'pois'=>$read('SELECT p.id,p.name,p.location_id,l.name AS location_name FROM location_pois p JOIN locations l ON l.campaign_id=p.campaign_id AND l.id=p.location_id WHERE p.campaign_id=? ORDER BY l.name,p.name'),
            'links'=>$read('SELECT id,name,from_location_id,to_location_id,controller_poi_id FROM location_links WHERE campaign_id=? ORDER BY name,id'),
            'componentRecipients'=>$read("SELECT t.id,t.name,p.location_id AS locationId FROM trainers t JOIN location_positions p ON p.trainer_id=t.id AND p.campaign_id=t.campaign_id WHERE t.campaign_id=? AND t.trainer_type='PG' AND t.is_archived=0 AND p.location_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM battle_encounters b JOIN battle_memberships m ON m.battle_id=b.id WHERE b.campaign_id=t.campaign_id AND m.trainer_id=t.id AND b.status IN ('active','paused')) ORDER BY t.name,t.id")];
    }
    $op=$b['action']??null;
    if($op==='remove_component'){require_once __DIR__.'/entity_machinery.php';return pokelar_machine_remove($pdo,$ctx,$b);}
    $fields=match($op){
        'model_create'=>['action','category','config','initialState'],
        'model_update'=>['action','id','expectedRevision','config','initialState'],
        'model_delete'=>['action','id','expectedRevision','replacementModelId'],
        'instance_create'=>['action','modelId','newModel','poiId','config','initialState'],
        'instance_duplicate'=>['action','id','expectedRevision','poiId','name'],
        'instance_update'=>['action','id','expectedRevision','modelId','poiId','config','initialState','state'],
        'instance_delete'=>['action','id','expectedRevision','recipientTrainerId'],
        'door_link'=>['action','id','expectedRevision','linkId','attach'],
        default=>throw new DomainException('Azione non valida.',400)};
    if(array_diff(array_keys($b),$fields))throw new DomainException('Campi non validi.',400);
    // Shared scene revision invalidates stale projections; CAM root serializes writers.
    $q=$pdo->prepare('SELECT revision FROM location_runtime WHERE campaign_id=? FOR UPDATE');$q->execute([$scope]);if($q->fetchColumn()===false)throw new DomainException('Luoghi non inizializzati.',409);
    $newModel=function(array $d)use($pdo,$scope):int{
        if(array_diff(array_keys($d),['category','config','initialState']))throw new DomainException('Modello non valido.',400);
        $cat=$d['category']??null;if(!is_string($cat))throw new DomainException('Categoria non valida.',400);
        $conf=pokelar_entity_config($d['config']??null,$pdo,$scope);$initial=pokelar_entity_state($cat,$d['initialState']??[]);
        $pdo->prepare('INSERT INTO entity_models(campaign_id,category,config_json,initial_state_json) VALUES(?,?,?,?)')->execute([$scope,$cat,pokelar_entity_json($conf),pokelar_entity_json($initial)]);return (int)$pdo->lastInsertId();
    };
    $poi=function(mixed $v,?int $self=null)use($pdo,$scope):?int{
        if($v===null)return null;$id=pokelar_entity_id($v);pokelar_entity_row($pdo,$scope,'location_pois',$id);
        $occupied=pokelar_entity_for_poi($pdo,$scope,$id);if($occupied&&(int)$occupied['id']!==$self)throw new DomainException('POI già associato.',409);return $id;
    };
    $linked=function(array $row)use($pdo,$scope):bool{
        if($row['poi_id']===null)return false;$q=$pdo->prepare('SELECT 1 FROM location_links WHERE campaign_id=? AND controller_poi_id=? LIMIT 1');$q->execute([$scope,$row['poi_id']]);return (bool)$q->fetchColumn();
    };
    $hasContents=function(array $row)use($pdo,$scope):bool{
        if($row['category']!=='container'||$row['poi_id']===null)return false;
        $q=$pdo->prepare('SELECT 1 FROM location_loot ll JOIN locations l ON l.id=ll.location_id WHERE l.campaign_id=? AND ll.poi_id=? AND ll.is_collected=0 AND ll.quantity>0 LIMIT 1');
        $q->execute([$scope,$row['poi_id']]);return (bool)$q->fetchColumn();
    };
    $insert=function(int $model,string $cat,?int $p,array $conf,array $initial)use($pdo,$scope):int{
        $pdo->prepare('INSERT INTO entity_instances(campaign_id,model_id,category,poi_id,config_json,initial_state_json,state_json) VALUES(?,?,?,?,?,?,?)')->execute([$scope,$model,$cat,$p,pokelar_entity_json($conf),pokelar_entity_json($initial),pokelar_entity_json($initial)]);return (int)$pdo->lastInsertId();
    };
    if($op==='model_create'){$id=$newModel(array_diff_key($b,['action'=>true]));}
    elseif($op==='instance_create'){
        $p=$poi($b['poiId']??null);
        if(isset($b['modelId'])===isset($b['newModel']))throw new DomainException('Scegli o crea un modello.',400);
        if(isset($b['newModel'])){
            if(!is_array($b['newModel']))throw new DomainException('Modello non valido.',400);
            // Validate overrides before creation, so a failed request never leaves an orphan model.
            $cat=$b['newModel']['category']??null;if(!is_string($cat))throw new DomainException('Categoria non valida.',400);
            $conf=pokelar_entity_config($b['config']??$b['newModel']['config']??null,$pdo,$scope);$initial=pokelar_entity_state($cat,$b['initialState']??$b['newModel']['initialState']??[]);
            $mid=$newModel($b['newModel']);
        }else{
            $mid=pokelar_entity_id($b['modelId']);$m=pokelar_entity_row($pdo,$scope,'entity_models',$mid);$cat=$m['category'];
            $conf=pokelar_entity_config($b['config']??json_decode($m['config_json'],true,512,JSON_THROW_ON_ERROR),$pdo,$scope);
            $initial=pokelar_entity_state($cat,$b['initialState']??json_decode($m['initial_state_json'],true,512,JSON_THROW_ON_ERROR));
        }$id=$insert($mid,$cat,$p,$conf,$initial);
    }else{
        $id=pokelar_entity_id($b['id']??null);$table=str_starts_with($op,'model_')?'entity_models':'entity_instances';
        $r=pokelar_entity_row($pdo,$scope,$table,$id);pokelar_entity_revision($r,$b);
        if($op==='model_delete'||$op==='instance_delete'){
            if($op==='model_delete'){
                $q=$pdo->prepare('SELECT 1 FROM entity_instances WHERE campaign_id=? AND model_id=? LIMIT 1');$q->execute([$scope,$id]);if($q->fetchColumn()){
                    $replacement=pokelar_entity_id($b['replacementModelId']??null);
                    $replacementRow=pokelar_entity_row($pdo,$scope,'entity_models',$replacement);
                    if($replacement===$id||$replacementRow['category']!==$r['category'])throw new DomainException('Scegli un altro modello della stessa categoria.',400);
                    $pdo->prepare('UPDATE entity_instances SET model_id=?,revision=revision+1 WHERE campaign_id=? AND model_id=?')->execute([$replacement,$scope,$id]);
                }
            }else{
                $pdo->prepare("UPDATE location_links SET controller_poi_id=NULL,access_state='blocked' WHERE campaign_id=? AND controller_poi_id=?")->execute([$scope,$r['poi_id']]);
            }

            if($op==='instance_delete'){
                // Return installed material before removing its attachment, in this transaction.
                if(pokelar_table_exists($pdo,'entity_machine_installed')){
                    $q=$pdo->prepare('SELECT * FROM entity_machine_installed WHERE campaign_id=? AND entity_id=? FOR UPDATE');$q->execute([$scope,$id]);$installedRows=$q->fetchAll(PDO::FETCH_ASSOC);
                    if($installedRows){
                        $recipient=pokelar_entity_id($b['recipientTrainerId']??null);
                        $owner=pokelar_cam_admin_trainer_guard($pdo,$scope,$recipient,true);
                        if($owner['trainer_type']!=='PG'||$owner['is_archived'])throw new DomainException('Scegli un PG attivo per restituire i componenti.',400);
                        foreach($installedRows as $installedRow){$item=json_decode($installedRow['item_json'],true,512,JSON_THROW_ON_ERROR);pokelar_append_inventory($pdo,$recipient,$item,1,$item['section'],null,$scope);}
                        $pdo->prepare('DELETE FROM entity_machine_installed WHERE campaign_id=? AND entity_id=?')->execute([$scope,$id]);
                    }
                }
                // Keep UT/TP/WP history; close linked active repair sessions and release their locks.
                if(pokelar_table_exists($pdo,'as_repair_links')){
                    $q=$pdo->prepare('SELECT l.operation_id FROM as_repair_links l JOIN entity_operations e ON e.id=l.entity_operation_id AND e.campaign_id=l.campaign_id WHERE l.campaign_id=? AND e.entity_id=?');$q->execute([$scope,$id]);
                    foreach($q->fetchAll(PDO::FETCH_COLUMN) as $operation){
                        $pdo->prepare("UPDATE as_operations SET status='failed',result_json=JSON_OBJECT('entityDeleted',true) WHERE campaign_id=? AND id=? AND status='started'")->execute([$scope,$operation]);
                        $pdo->prepare('UPDATE as_participants SET open_trainer_id=NULL WHERE campaign_id=? AND operation_id=?')->execute([$scope,$operation]);
                        $pdo->prepare('DELETE FROM as_repair_links WHERE campaign_id=? AND operation_id=?')->execute([$scope,$operation]);
                    }
                }
                foreach(['as_repair_config','cf_stations'] as $dependent)if(pokelar_table_exists($pdo,$dependent))$pdo->prepare("DELETE FROM $dependent WHERE campaign_id=? AND entity_id=?")->execute([$scope,$id]);
                // Container objects remain at the same POI, now as recoverable loot.

                foreach(['entity_terminal_reveals','entity_terminal_profiles'] as $owned)if(pokelar_table_exists($pdo,$owned))$pdo->prepare("DELETE FROM $owned WHERE campaign_id=? AND entity_id=?")->execute([$scope,$id]);
                if(pokelar_table_exists($pdo,'entity_operations')){
                    $pdo->prepare("UPDATE entity_operations SET status='cancelled',open_key=NULL WHERE campaign_id=? AND entity_id=? AND status='pending'")->execute([$scope,$id]);
                    $linkedRepair=pokelar_table_exists($pdo,'as_repair_links')?' AND NOT EXISTS(SELECT 1 FROM as_repair_links l WHERE l.entity_operation_id=entity_operations.id)':'';
                    $installed=pokelar_table_exists($pdo,'entity_machine_installed')?' AND NOT EXISTS(SELECT 1 FROM entity_machine_installed i WHERE i.operation_id=entity_operations.id)':'';
                    $pdo->prepare('DELETE FROM entity_operations WHERE campaign_id=? AND entity_id=?'.$linkedRepair.$installed)->execute([$scope,$id]);
                }
            }
            $pdo->prepare("DELETE FROM $table WHERE campaign_id=? AND id=?")->execute([$scope,$id]);
        }elseif($op==='instance_duplicate'){
            $p=$poi($b['poiId']??null);$conf=json_decode($r['config_json'],true,512,JSON_THROW_ON_ERROR);
            $conf['name']=$b['name']??$conf['name'];$conf['masterNotes']='';$conf=pokelar_entity_config($conf,$pdo,$scope);
            $sourceId=(int)$r['id'];
            $pdo->exec('SAVEPOINT entity_duplicate');
            try{
                $id=$insert((int)$r['model_id'],$r['category'],$p,$conf,pokelar_entity_state($r['category'],json_decode($r['initial_state_json'],true,512,JSON_THROW_ON_ERROR)));
                if($r['category']==='distribution'){require_once __DIR__.'/distribution_admin.php';pokelar_distribution_copy($pdo,$ctx,$sourceId,$id);}
                $pdo->exec('RELEASE SAVEPOINT entity_duplicate');
            }catch(Throwable $x){$pdo->exec('ROLLBACK TO SAVEPOINT entity_duplicate');$pdo->exec('RELEASE SAVEPOINT entity_duplicate');throw $x;}
        }elseif($op==='door_link'){
            if($r['category']!=='door'||$r['poi_id']===null||!is_bool($b['attach']??null))throw new DomainException('Porta non collocata.',409);
            $link=pokelar_entity_row($pdo,$scope,'location_links',pokelar_entity_id($b['linkId']??null));$p=pokelar_entity_row($pdo,$scope,'location_pois',(int)$r['poi_id']);
            if($b['attach']){
                if($link['controller_poi_id']!==null&&(int)$link['controller_poi_id']!==(int)$r['poi_id'])throw new DomainException('Varco già controllato.',409);
                if(!in_array((int)$p['location_id'],[(int)$link['from_location_id'],(int)$link['to_location_id']],true))throw new DomainException('Porta fuori dal varco.',409);
            }elseif((int)$link['controller_poi_id']!==(int)$r['poi_id'])throw new DomainException('Varco non associato.',409);
            $pdo->prepare("UPDATE location_links SET controller_poi_id=?,access_state='blocked' WHERE campaign_id=? AND id=?")->execute([$b['attach']?$r['poi_id']:null,$scope,$link['id']]);
            $pdo->prepare("UPDATE location_action_requests SET status='cancelled',resolved_at=CURRENT_TIMESTAMP(6) WHERE campaign_id=? AND link_id=? AND status='pending'")->execute([$scope,$link['id']]);
            $pdo->prepare('UPDATE entity_instances SET revision=revision+1 WHERE campaign_id=? AND id=?')->execute([$scope,$id]);
        }else{
            $conf=pokelar_entity_config($b['config']??json_decode($r['config_json'],true,512,JSON_THROW_ON_ERROR),$pdo,$scope);
            $initial=pokelar_entity_state($r['category'],$b['initialState']??json_decode($r['initial_state_json'],true,512,JSON_THROW_ON_ERROR));
            if($op==='model_update')$pdo->prepare('UPDATE entity_models SET config_json=?,initial_state_json=?,revision=revision+1 WHERE campaign_id=? AND id=?')->execute([pokelar_entity_json($conf),pokelar_entity_json($initial),$scope,$id]);
            else{
                require_once __DIR__.'/entity_machinery.php';pokelar_machine_preserve_slots($pdo,$scope,$id,$conf);
                $p=array_key_exists('poiId',$b)?$poi($b['poiId'],$id):($r['poi_id']===null?null:(int)$r['poi_id']);
                if($p!==($r['poi_id']===null?null:(int)$r['poi_id'])&&$linked($r))throw new DomainException('Scollega prima il varco.',409);
                if($p!==($r['poi_id']===null?null:(int)$r['poi_id'])&&$hasContents($r))throw new DomainException('Sposta prima gli oggetti del contenitore: non devono diventare bottino a terra.',409);
                $current=json_decode($r['state_json'],true,512,JSON_THROW_ON_ERROR);
                if(array_key_exists('state',$b)&&!is_array($b['state']))throw new DomainException('Stato non valido.',400);
                $state=pokelar_entity_state($r['category'],array_replace($current,$b['state']??[]));
                $nextModel=array_key_exists('modelId',$b)?pokelar_entity_id($b['modelId']):(int)$r['model_id'];
                $model=pokelar_entity_row($pdo,$scope,'entity_models',$nextModel);
                if($model['category']!==$r['category'])throw new DomainException('Scegli un modello della stessa categoria.',400);
                $pdo->prepare('UPDATE entity_instances SET model_id=? WHERE campaign_id=? AND id=?')->execute([$nextModel,$scope,$id]);
                $pdo->prepare('UPDATE entity_instances SET poi_id=?,config_json=?,initial_state_json=?,state_json=?,revision=revision+1 WHERE campaign_id=? AND id=?')->execute([$p,pokelar_entity_json($conf),pokelar_entity_json($initial),pokelar_entity_json($state),$scope,$id]);
            }
        }
    }
    $pdo->prepare('UPDATE location_runtime SET revision=revision+1 WHERE campaign_id=?')->execute([$scope]);
    pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$scope,'entity.'.$op,'entity',(string)$id,[]);
    return ['ok'=>true,'id'=>$id];
}
