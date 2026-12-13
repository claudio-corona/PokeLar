<?php
declare(strict_types=1);

function pokelar_module_rows(PDO $pdo,int $tid,?string $scope=null):array{
    $q=$pdo->prepare('SELECT tm.*,COALESCE(ms.display_name,md.display_name) AS display_name,COALESCE(ms.is_enabled,md.is_enabled) AS enabled
        FROM trainer_modules tm JOIN trainers t ON t.id=tm.trainer_id AND t.is_archived=0
        JOIN module_definitions md ON md.module_id=tm.module_id LEFT JOIN campaign_module_settings ms ON ms.module_id=md.module_id AND ms.campaign_id=t.campaign_id
        WHERE tm.trainer_id=? AND t.campaign_id=? AND tm.is_unlocked=1 ORDER BY md.sort_order,tm.module_id');
    $q->execute([$tid,$scope]);return $q->fetchAll();
}
function pokelar_module_slots(PDO $pdo,int $tid,array $slots,?string $scope=null):void{
    if($scope!==null){
        if(!array_is_list($slots)||count($slots)!==3)throw new DomainException('Seleziona tre slot.',400);
        $available=[];foreach(pokelar_module_rows($pdo,$tid,$scope) as $r)if($r['enabled']&&$r['module_id']!=='ACCESS')$available[$r['module_id']]=$r['id'];
        $chosen=[];foreach($slots as $i=>$v){
            if($v===null||$v==='')continue;
            if(!is_string($v))throw new DomainException('Modulo non valido.',400);
            $m=strtoupper(trim($v));if($m==='NERO')$m=isset($available['ROCKET'])?'ROCKET':'NERO';
            if(!isset($available[$m])||isset($chosen[$m]))throw new DomainException('Modulo non posseduto, disabilitato o duplicato.',409);
            $chosen[$m]=$i+1;
        }
        $pdo->prepare('UPDATE trainer_modules SET equipped_slot=NULL WHERE trainer_id=?')->execute([$tid]);
        $q=$pdo->prepare('UPDATE trainer_modules SET equipped_slot=? WHERE trainer_id=? AND id=?');
        foreach($chosen as $m=>$slot)$q->execute([$slot,$tid,$available[$m]]);
        return;
    }
    $pdo->prepare('UPDATE trainer_modules SET equipped_slot=NULL WHERE trainer_id=?')->execute([$tid]);
    $q=$pdo->prepare('UPDATE trainer_modules tm JOIN module_definitions md ON md.module_id=tm.module_id
        SET tm.equipped_slot=? WHERE tm.trainer_id=? AND tm.module_id=? AND tm.is_unlocked=1 AND md.is_enabled=1');
    foreach($slots as $i=>$raw)if($i>=0&&$i<3&&is_string($raw)&&trim($raw)!==''){
        $m=strtoupper(trim($raw));if($m==='ACCESS')continue;$q->execute([$i+1,$tid,$m==='NERO'?'ROCKET':$m]);
    }
}
function pokelar_module_transfer(PDO $pdo,array $actor,int $module,array $body,?string $scope=null):array{
    $source=(int)($actor['trainer_id']??0);$target=$body['targetTrainerId']??0;
    if(!$source||!is_int($target)||$target<1||$source===$target)throw new DomainException('Seleziona un altro allenatore.',400);
    $args=$scope!==null?[$scope]:[];$where=$scope!==null?' AND campaign_id=?':'';
    $q=$pdo->prepare('SELECT id FROM trainers WHERE id=? AND is_archived=0'.$where.' FOR UPDATE');
    foreach([min($source,$target),max($source,$target)] as $id){$q->execute([$id,...$args]);if(!$q->fetchColumn())throw new DomainException('Allenatore non disponibile.',$scope!==null?404:409);}
    $q=$pdo->prepare('SELECT module_id FROM trainer_modules WHERE id=? AND trainer_id=? AND is_unlocked=1 FOR UPDATE');$q->execute([$module,$source]);$m=$q->fetchColumn();
    if($m===false||$m==='ACCESS')throw new DomainException('Modulo non disponibile.',$scope!==null?404:409);
    $alt=match($m){'ROCKET'=>'NERO','NERO'=>'ROCKET',default=>$m};
    $q=$pdo->prepare('SELECT is_unlocked FROM trainer_modules WHERE trainer_id=? AND module_id IN (?,?) FOR UPDATE');$q->execute([$target,$m,$alt]);
    if(array_filter($q->fetchAll(PDO::FETCH_COLUMN)))throw new DomainException('Il destinatario possiede già questo modulo.',409);
    $pdo->prepare('DELETE FROM trainer_modules WHERE trainer_id=? AND module_id IN (?,?) AND is_unlocked=0')->execute([$target,$m,$alt]);
    $canonical=$m==='NERO'&&$pdo->query("SELECT 1 FROM module_definitions WHERE module_id='ROCKET'")->fetchColumn()?'ROCKET':$m;
    $pdo->prepare('UPDATE trainer_modules SET trainer_id=?,module_id=?,equipped_slot=NULL WHERE id=? AND trainer_id=?')->execute([$target,$canonical,$module,$source]);
    pokelar_log_operation($pdo,$actor,'transfer_module','trainer_modules',(string)$module,['targetTrainerId'=>$target,'moduleId'=>$m],$scope!==null,$scope);
    return ['ok'=>true];
}
function pokelar_pokedex_save(PDO $pdo,int $tid,array $b):array{
    if($tid<=0)throw new DomainException('Collega un allenatore per salvare il Pokédex.',409);
    $species=pokelar_requested_dex_species($pdo,$b,$b['name']??null);
    if($species===null)throw new DomainException('Specie Pokédex non trovata.',404);
    $field=$b['field']??null;
    if(($field!==null&&(!in_array($field,['seen','caught'],true)||!is_bool($b['value']??null)))||
        ($field===null&&(!is_bool($b['seen']??null)||!is_bool($b['caught']??null))))throw new DomainException('Stato Pokédex non valido.',400);
    $seen=$field!==null?(int)$b['value']:(int)($b['seen']||$b['caught']);
    $caught=$field==='seen'?0:($field==='caught'?(int)$b['value']:(int)$b['caught']);
    $update=match($field){'seen'=>'seen=GREATEST(VALUES(seen),caught)','caught'=>'seen=GREATEST(VALUES(caught),seen),caught=VALUES(caught)',default=>'seen=VALUES(seen),caught=VALUES(caught),notes=COALESCE(VALUES(notes),notes)'};
    $pdo->prepare("INSERT INTO trainer_pokedex(trainer_id,species_id,seen,caught,notes) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE $update")
        ->execute([$tid,$species,$seen,$caught,$b['notes']??null]);
    return ['ok'=>true,'trainerId'=>$tid,'entry'=>pokelar_pokedex_entry($pdo,$tid,$species)];
}
function pokelar_dex_location_target(PDO $pdo,array $ctx,string $key,int $level):array{
    if(($ctx['role']??null)!=='trainer'||!$pdo->inTransaction())throw new DomainException('Allenatore richiesto.',403);
    if(!preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/Di',$key))throw new DomainException('Bersaglio non valido.',400);
    require_once __DIR__.'/locations_engine/Runtime.php';
    try{$id=(new \Pokelar\Locations\Runtime($pdo,$ctx))->dexSubject($key);}
    catch(\Pokelar\Locations\ApiProblem $e){throw new DomainException('Pokémon non disponibile nella tua scena fisica.',in_array($e->http,[403,404,409],true)?$e->http:409);}
    $scope=$ctx['campaignId'];$tid=(int)$ctx['trainerId'];
    $member=pokelar_admin_fetch_single_pokemon($pdo,$id,[],$scope);
    if(!$member)throw new DomainException('Pokémon non disponibile.',404);
    // Same disclosure tiers as the existing manual DEX, no private notes or ownership data.
    $visible=['name','nickname','species','speciesId','formName','dexNumber','types','nature','spriteUrl'];
    if($level>=2)$visible=[...$visible,'rank','stats','socialStats','hpMax','abilities','derived'];
    if($level>=3){
        $visible=[...$visible,'skills','moves'];
        $member['moves']=array_values(array_filter($member['moves']??[],static fn(array $move):bool=>!empty($move['isLearned'])));
    }
    $pokemon=array_intersect_key($member,array_flip($visible));
    if(isset($pokemon['derived']))$pokemon['derived']=array_intersect_key($pokemon['derived'],['defense'=>true,'specialDefense'=>true]);
    $target=['authorizedDexLevel'=>$level,'dexLevel'=>$level,'pokemonName'=>$member['name'],'dexNumber'=>$member['dexNumber']??'',
        'speciesId'=>$member['speciesId']??null,'variant'=>$member['formName']??null,'pokemon'=>$pokemon,'lastUpdated'=>''];
    if(pokelar_equipped_module_level($pdo,$tid,'MED',$scope)>0&&is_numeric($member['hpCurrent']??null))$target['currentHp']=max(0,(int)$member['hpCurrent']);
    if($target['speciesId']){
        $q=$pdo->prepare('SELECT * FROM pokemon_species WHERE id=?');$q->execute([$target['speciesId']]);
        if($r=$q->fetch())$target['speciesProfile']=array_intersect_key(pokelar_species_payload($r),array_flip([
            'id','dexNumber','name','formName','catalogName','categoryIt','pokedexDescriptionIt','pokedexDescriptionSource','cryAudioUrl',
            'pokeapiPokemonId','heightM','weightKg','gen','types','baseStats','spriteUrl',
        ]));
    }
    return $target;
}
function pokelar_dex_scan_service(PDO $pdo,array $actor,array $b,?string $scope=null,?array $ctx=null):array{
    $tid=isset($actor['trainer_id'])?(int)$actor['trainer_id']:null;
    $equipped=pokelar_equipped_module_level($pdo,$tid,'DEX',$scope);
    if(!$equipped)throw new DomainException('Equipaggia il modulo DEX per scansionare.',403);
    if(array_key_exists('presenceKey',$b)){
        if($ctx===null||$scope===null||!is_string($b['presenceKey']))throw new DomainException('Scansione contestuale non disponibile.',403);
        $target=pokelar_dex_location_target($pdo,$ctx,$b['presenceKey'],min(3,$equipped));
    }else{
        $target=pokelar_fetch_master_bootstrap($pdo,false,$tid,false,$scope)['dexTarget'];
        if(!$target)throw new DomainException('Nessun bersaglio impostato dal Master.',409);
    }
    $species=$target['speciesId'];$name=$target['pokemonName'];$dex=$target['dexNumber'];$level=$target['authorizedDexLevel'];
    if(($b['pokemonName']??$name)!==$name||($b['speciesId']??$species)!==$species||
        ($scope!==null&&isset($b['lastUpdated'])&&$b['lastUpdated']!==$target['lastUpdated']))throw new DomainException('Il bersaglio è cambiato. Avvia una nuova scansione.',409);
    $pdo->prepare('INSERT INTO dex_scan_logs(trainer_id,species_id,pokemon_name,dex_number,dex_level_used,scanned_by_email'.($scope!==null?',campaign_id':'').')
        VALUES(?,?,?,?,?,?'.($scope!==null?',?':'').')')->execute([$tid,$species,$name,$dex,$level,$actor['email'],...($scope!==null?[$scope]:[])]);
    $entry=null;if($tid!==null&&$species!==null){
        $pdo->prepare('INSERT INTO trainer_pokedex(trainer_id,species_id,seen,caught) VALUES(?,?,1,0) ON DUPLICATE KEY UPDATE seen=1')->execute([$tid,$species]);
        $entry=pokelar_pokedex_entry($pdo,$tid,$species);
    }
    return ['ok'=>true,'speciesId'=>$species,'trainerId'=>$tid,'entry'=>$entry,'dexTarget'=>$target];
}
function pokelar_rocket_service(PDO $pdo,array $actor,string $method,array $body,?string $scope=null):array{
    $tid=(int)($actor['trainer_id']??0);
    if(!$tid)throw new DomainException('Il Modulo Nero non è disponibile.',403);
    pokelar_lock_trainer_inventory($pdo,$tid,$scope);
    if(!pokelar_can_use_rocket($pdo,$tid,true,$scope))throw new DomainException('Il Modulo Nero non è disponibile per questo allenatore.',403);
    $folder=pokelar_rocket_folder($pdo,true,$scope);$args=$scope!==null?[$scope]:[];
    if($scope!==null&&$folder!==null){
        $q=$pdo->prepare('SELECT 1 FROM archive_folders WHERE label=? AND campaign_id=?');$q->execute([$folder,$scope]);if(!$q->fetchColumn())$folder=null;
    }
    $valid=$scope!==null?' AND ad.campaign_id=? AND (ad.owner_trainer_id IS NULL OR EXISTS(SELECT 1 FROM trainers t WHERE t.id=ad.owner_trainer_id AND t.campaign_id=ad.campaign_id)) AND (ad.copied_from_doc_id IS NULL OR EXISTS(SELECT 1 FROM archive_documents s WHERE s.id=ad.copied_from_doc_id AND s.campaign_id=ad.campaign_id))':'';
    if($method==='GET'){
        $q=$pdo->prepare('SELECT ad.id,ad.title,ad.category,ada.trainer_id IS NOT NULL AS available FROM archive_documents ad
            LEFT JOIN archive_document_assignments ada ON ada.document_id=ad.id AND ada.trainer_id=? WHERE ad.folder_label=?'.$valid.' ORDER BY ad.title,ad.id');
        $q->execute([$tid,$folder,...$args]);
        return ['ok'=>true,'folder'=>$folder,'documents'=>array_map(fn($r)=>['id'=>(int)$r['id'],'title'=>$r['title'],'category'=>$r['category'],'available'=>(bool)$r['available']],$q->fetchAll())];
    }
    $ids=$body['documentIds']??[];
    if(!is_array($ids)||!$ids||count($ids)>1000||array_filter($ids,fn($id)=>!is_int($id)||$id<1))throw new DomainException('Seleziona documenti validi.',400);
    if($folder===null||$folder!==($body['folder']??null))throw new DomainException('Il terminale è cambiato. Scansiona il PC di nuovo.',409);
    $ids=array_values(array_unique($ids));$ph=implode(',',array_fill(0,count($ids),'?'));
    $q=$pdo->prepare("SELECT ad.id FROM archive_documents ad WHERE ad.folder_label=? AND ad.id IN ($ph)".$valid.' ORDER BY ad.id FOR UPDATE');
    $q->execute([$folder,...$ids,...$args]);if(count($q->fetchAll(PDO::FETCH_COLUMN))!==count($ids))throw new DomainException('Documenti non disponibili nel terminale.',404);
    $q=$pdo->prepare('INSERT INTO archive_document_assignments(document_id,trainer_id,can_copy) VALUES(?,?,0) ON DUPLICATE KEY UPDATE document_id=VALUES(document_id)');
    foreach($ids as $id)$q->execute([$id,$tid]);
    pokelar_log_operation($pdo,$actor,'rocket_archive_access','archive_folders',$folder,['documentIds'=>$ids],$scope!==null,$scope);
    return ['ok'=>true,'documentIds'=>$ids];
}
function pokelar_module_overlay(PDO $pdo,string $scope,string $module,array $fields):void{
    $q=$pdo->prepare('SELECT module_id FROM module_definitions WHERE module_id=?');$q->execute([$module]);
    if(!$q->fetchColumn())throw new DomainException('Tipo di modulo non disponibile.',404);
    if(!$fields)return;
    if(array_diff(array_keys($fields),['config_json','display_name','description','is_enabled']))throw new LogicException('Invalid module overlay');
    $cols=array_keys($fields);$set=implode(',',array_map(fn($c)=>"$c=VALUES($c)",$cols));
    $pdo->prepare('INSERT INTO campaign_module_settings(campaign_id,module_id,'.implode(',',$cols).') VALUES('.implode(',',array_fill(0,count($cols)+2,'?')).') ON DUPLICATE KEY UPDATE '.$set)
        ->execute([$scope,$module,...array_values($fields)]);
}
function pokelar_module_response_service(PDO $pdo,array $ctx,array $body,?int $delete=null):array{
    $scope=$ctx['campaignId'];
    if($delete!==null){
        $q=$pdo->prepare('DELETE FROM master_module_responses WHERE id=? AND campaign_id=?');$q->execute([$delete,$scope]);if(!$q->rowCount())throw new DomainException('Risposta non disponibile.',404);
        return ['ok'=>true];
    }
    $mod=strtoupper(trim((string)($body['moduleId']??'')));$q=$pdo->prepare('SELECT 1 FROM module_definitions WHERE module_id=?');$q->execute([$mod]);if(!$q->fetchColumn())throw new DomainException('Modulo non disponibile.',404);
    $tid=$body['trainerId']??null;if($tid!==null&&(!is_int($tid)||$tid<1||!pokelar_cam_root_exists($pdo,$ctx,'trainers',$tid,true)))throw new DomainException('Allenatore non disponibile.',404);
    $tier=$body['successes']??null;if(!is_int($tier)||$tier<0||$tier>10)throw new DomainException('Soglia non valida.',400);
    $args=[$scope,$mod,$tid??0,$tier];$q=$pdo->prepare('SELECT id FROM master_module_responses WHERE campaign_id=? AND module_id=? AND trainer_scope_id=? AND successes=? FOR UPDATE');$q->execute($args);$id=$q->fetchColumn();
    if(isset($body['id'])&&($id===false||(int)$body['id']!==(int)$id))throw new DomainException('Risposta cambiata.',409);
    if($id!==false&&!empty($body['createOnly']))throw new DomainException('Risposta già presente.',409);
    $fields=['success_label'=>(string)($body['successLabel']??($tier.' Successi')),'title'=>(string)($body['title']??''),'description'=>$body['description']??null,'telemetry'=>$body['telemetry']??null,'notes'=>$body['notes']??null,'is_secret'=>!empty($body['isSecret'])?1:0,'is_active'=>!isset($body['isActive'])||$body['isActive']?1:0,'updated_by_email'=>$ctx['email']];
    if($id!==false){
        $set=implode(',',array_map(fn($f)=>"$f=?",array_keys($fields)));$pdo->prepare("UPDATE master_module_responses SET $set WHERE id=? AND campaign_id=?")->execute([...array_values($fields),$id,$scope]);
    }else{
        $fields=['campaign_id'=>$scope,'module_id'=>$mod,'trainer_id'=>$tid,'trainer_scope_id'=>$tid??0,'successes'=>$tier]+$fields;
        try{$pdo->prepare('INSERT INTO master_module_responses('.implode(',',array_keys($fields)).') VALUES('.implode(',',array_fill(0,count($fields),'?')).')')->execute(array_values($fields));}
        catch(PDOException $e){if((int)($e->errorInfo[1]??0)===1062)throw new DomainException('Chiave risposta non disponibile prima del cutover.',409);throw $e;}
    }
    return ['ok'=>true];
}
function pokelar_cam_module_match(string $method,string $route):?string{
    if($method==='GET'&&($route==='/master/bootstrap'||preg_match('~^/master/modules/[A-Za-z0-9_-]+$~D',$route)))return 'read';
    if($method==='GET'&&in_array($route,['/trainers/me/device','/trainers/me/modules','/trainers/me/pokedex','/rocket/terminal','/dice/logs'],true))return 'read';
    if($method==='POST'&&$route==='/dice/logs')return 'write';
    if($method==='POST'&&(in_array($route,['/trainers/me/pokedex','/dex/scan','/rocket/terminal'],true)||preg_match('~^/trainers/me/modules/[1-9][0-9]*/transfer$~D',$route)))return 'trainer_write';
    if($method==='GET'&&in_array($route,['/admin/modules','/admin/modules/operations','/admin/responses','/admin/dex-logs','/admin/dex-target'],true))return 'master_read';
    if(($method==='PUT'&&(in_array($route,['/admin/archive/rocket-folder','/admin/dex-target'],true)||preg_match('~^/admin/trainers/[1-9][0-9]*/modules$~D',$route)))||
        ($method==='POST'&&in_array($route,['/admin/modules','/admin/responses'],true))||($method==='DELETE'&&preg_match('~^/admin/responses/[1-9][0-9]*$~D',$route)))return 'master_write';
    return null;
}
function pokelar_cam_module_service(PDO $pdo,array $ctx,array $actor,string $method,string $route,array $body):array{
    $scope=$ctx['campaignId'];$tid=(int)$ctx['trainerId'];$master=$ctx['role']==='master';$r=null;
    if(!$master&&($route==='/master/bootstrap'||str_starts_with($route,'/master/modules/')||$route==='/rocket/terminal'||$route==='/dex/scan'||str_contains($route,'/modules/')||($route==='/dice/logs'&&$method==='POST'&&!empty($body['moduleId']))))pokelar_device_require_power($pdo,$tid,$scope);
    if($route==='/trainers/me/device'){
        if($master||!$tid)throw new DomainException('PG richiesto.',403);
        if(!pokelar_device_ready($pdo))return ['ok'=>true,'ready'=>false,'batteryPercent'=>null,'accessLevel'=>null];
        $q=$pdo->prepare("SELECT battery_percent FROM trainers WHERE id=? AND campaign_id=? AND trainer_type='PG' AND is_archived=0");
        $q->execute([$tid,$scope]);$battery=$q->fetchColumn();
        return ['ok'=>true,'ready'=>true,'batteryPercent'=>$battery===false||$battery===null?null:(int)$battery,'accessLevel'=>pokelar_device_access_level($pdo,$tid,$scope)];
    }
    if($route==='/dice/logs')return pokelar_dice_log_service($pdo,$actor,$method,$body,$scope);
    if($route==='/master/bootstrap'||str_starts_with($route,'/master/modules/')){
        if($route==='/master/bootstrap')return ['ok'=>true]+pokelar_fetch_master_bootstrap($pdo,$master,$tid,true,$scope)+
            ['unavailableDomains'=>['catalogMedia','distribution']];
        $boot=pokelar_fetch_master_bootstrap($pdo,$master,$tid,false,$scope);
        $mod=strtoupper(substr($route,strlen('/master/modules/')));
        if($mod==='DEX')return ['ok'=>true,'moduleId'=>$mod,'dexTarget'=>$boot['dexTarget'],'lastUpdated'=>$boot['dexTarget']['lastUpdated']??''];
        return ['ok'=>true,'moduleId'=>$mod]+($boot['moduleResponses'][$mod]??['tiers'=>[],'lastUpdated'=>'']);
    }
    if($route==='/trainers/me/modules')return ['ok'=>true,'modules'=>array_map(fn($r)=>['id'=>(int)$r['id'],'moduleId'=>$r['module_id'],'name'=>$r['display_name'],'level'=>(int)$r['level'],'equippedSlot'=>isset($r['equipped_slot'])?(int)$r['equipped_slot']:null,'enabled'=>(bool)$r['enabled']],pokelar_module_rows($pdo,$tid,$scope))];
    if($route==='/trainers/me/pokedex'&&$method==='GET'){
        $q=$pdo->prepare('SELECT species_id FROM trainer_pokedex WHERE trainer_id=? ORDER BY species_id');$q->execute([$tid]);return ['ok'=>true,'entries'=>array_map(fn($id)=>pokelar_pokedex_entry($pdo,$tid,(int)$id),$q->fetchAll(PDO::FETCH_COLUMN))];
    }
    if(preg_match('~^/trainers/me/modules/([1-9][0-9]*)/transfer$~D',$route,$m))return pokelar_module_transfer($pdo,$actor,(int)$m[1],$body,$scope);
    if($route==='/trainers/me/pokedex'){$r=pokelar_pokedex_save($pdo,$tid,$body);}
    elseif($route==='/dex/scan'){$r=pokelar_dex_scan_service($pdo,$actor,$body,$scope,$ctx);}
    elseif($route==='/rocket/terminal'){
        if(pokelar_entity_operations_ready($pdo))throw new DomainException('Seleziona un terminale presente tramite NERO.',409);
        return pokelar_rocket_service($pdo,$actor,$method,$body,$scope);
    }
    elseif($route==='/admin/modules'&&$method==='GET'){
        $q=$pdo->prepare("SELECT id,name,trnr_code FROM trainers WHERE campaign_id=? AND is_archived=0 AND trainer_type='PG' ORDER BY name,id");$q->execute([$scope]);$devices=$q->fetchAll();$owners=[];
        foreach($devices as &$d){$d['id']=(int)$d['id'];$rows=pokelar_module_rows($pdo,$d['id'],$scope);$d['config']=pokelar_trainer_module_config($rows);foreach($rows as $row)$owners[$row['module_id']==='NERO'?'ROCKET':$row['module_id']][$d['id']]=true;}unset($d);
        return ['ok'=>true,'definitions'=>pokelar_fetch_module_definitions($pdo,true,$scope),'devices'=>$devices,'owners'=>(object)array_map('count',$owners)];
    }elseif($route==='/admin/modules/operations'||$route==='/admin/dex-logs'){
        if($route==='/admin/dex-logs'){
            $q=$pdo->prepare('SELECT l.*,t.name AS trainer_name,t.trnr_code FROM dex_scan_logs l LEFT JOIN trainers t ON t.id=l.trainer_id AND t.campaign_id=l.campaign_id WHERE l.campaign_id=? AND (l.trainer_id IS NULL OR t.id IS NOT NULL) ORDER BY l.id DESC LIMIT 100');$q->execute([$scope]);return ['ok'=>true,'logs'=>$q->fetchAll()];
        }
        $before=filter_var($_GET['before']??PHP_INT_MAX,FILTER_VALIDATE_INT,['options'=>['min_range'=>1]]);if($before===false)throw new DomainException('Cursore non valido.',400);
        $q=$pdo->prepare("SELECT l.id,l.trainer_id,t.name AS trainer_name,t.trnr_code,l.module_id,l.action_name,l.dice_count,l.successes,l.outcome,l.created_at
            FROM dice_roll_logs l LEFT JOIN trainers t ON t.id=l.trainer_id AND t.campaign_id=l.campaign_id WHERE l.campaign_id=? AND (l.trainer_id IS NULL OR t.id IS NOT NULL) AND l.id<?
            AND (UPPER(l.module_id) IN ('ACCESS','STATUS','COM','ARCHIVE','INTERFACE','SCAN','MAP','RADAR','SONAR','TRACE','DEX','CAMERA','MED','REPAIR','SPETTROSONDA','ROCKET','NERO') OR EXISTS(SELECT 1 FROM module_definitions m WHERE m.module_id=l.module_id)) ORDER BY l.id DESC LIMIT 51");
        $q->execute([$scope,$before]);$rows=$q->fetchAll();$more=count($rows)>50;if($more)array_pop($rows);
        return ['ok'=>true,'operations'=>$rows,'nextBefore'=>$more?(int)end($rows)['id']:null];
    }elseif($route==='/admin/responses'&&$method==='GET'){
        $q=$pdo->prepare('SELECT r.*,t.name AS trainer_name,t.trnr_code FROM master_module_responses r LEFT JOIN trainers t ON t.id=r.trainer_id AND t.campaign_id=r.campaign_id WHERE r.campaign_id=? AND ((r.trainer_id IS NULL AND r.trainer_scope_id=0) OR (t.id IS NOT NULL AND t.id=r.trainer_scope_id)) ORDER BY r.module_id,r.trainer_scope_id,r.successes');$q->execute([$scope]);return ['ok'=>true,'responses'=>$q->fetchAll()];
    }elseif($route==='/admin/responses'||preg_match('~^/admin/responses/([1-9][0-9]*)$~D',$route,$m)){
        $r=pokelar_module_response_service($pdo,$ctx+['email'=>$actor['email']],$body,$method==='DELETE'?(int)$m[1]:null);
    }elseif($route==='/admin/modules'){
        $mod=strtoupper(trim((string)($body['moduleId']??'')));$fields=[];
        $q=$pdo->prepare('SELECT * FROM module_definitions WHERE module_id=?');$q->execute([$mod]);$base=$q->fetch();
        if(!$base)throw new DomainException('Tipo di modulo non disponibile.',404);
        // Software metadata is global and immutable from a campaign Master.
        foreach(['iconName'=>'icon_name','category'=>'category','behaviorType'=>'behavior_type','isSecret'=>'is_secret','sortOrder'=>'sort_order'] as $k=>$col){
            if(!array_key_exists($k,$body))continue;
            $expected=match($k){'isSecret'=>(bool)$base[$col],'sortOrder'=>(int)$base[$col],default=>$base[$col]};
            if($body[$k]!==$expected)throw new DomainException('Metadato software riservato alla piattaforma.',403);
        }
        foreach(['displayName'=>'display_name','description'=>'description','isEnabled'=>'is_enabled','config'=>'config_json'] as $k=>$col)if(array_key_exists($k,$body)){
            $v=$body[$k];if($k==='config'){if(!is_array($v)||array_key_exists('scanFolder',$v))throw new DomainException('Usa il selettore del terminale Nero.',400);$old=$pdo->prepare('SELECT config_json FROM campaign_module_settings WHERE campaign_id=? AND module_id=?');$old->execute([$scope,$mod]);$saved=pokelar_json_decode_array($old->fetchColumn()?:null);if(isset($saved['scanFolder']))$v['scanFolder']=$saved['scanFolder'];$v=pokelar_json_encode_nullable($v);}
            elseif($k==='isEnabled'){if(!is_bool($v))throw new DomainException('Abilitazione non valida.',400);$v=(int)$v;}
            elseif(!is_string($v))throw new DomainException('Testo non valido.',400);
            $fields[$col]=$v;
        }
        pokelar_module_overlay($pdo,$scope,$mod,$fields);$r=['ok'=>true];
    }elseif($route==='/admin/archive/rocket-folder'){
        $folder=$body['folder']??null;if($folder!==null){if(!is_string($folder)||!preg_match('/^PC-\S/iu',$folder))throw new DomainException('Cartella non valida.',400);
            $q=$pdo->prepare('SELECT label FROM archive_folders WHERE label=? AND campaign_id=?');$q->execute([$folder,$scope]);if(!($folder=$q->fetchColumn()))throw new DomainException('Cartella non disponibile.',404);}
        $q=$pdo->prepare("SELECT config_json FROM campaign_module_settings WHERE campaign_id=? AND module_id='ROCKET' FOR UPDATE");$q->execute([$scope]);$c=pokelar_json_decode_array($q->fetchColumn()?:null);
        if($folder===null)unset($c['scanFolder']);else $c['scanFolder']=$folder;
        pokelar_module_overlay($pdo,$scope,'ROCKET',['config_json'=>pokelar_json_encode_nullable($c)]);$r=['ok'=>true,'folder'=>$folder];
    }elseif($route==='/admin/dex-target'){
        if($method==='GET')return ['ok'=>true,'dexTarget'=>pokelar_fetch_master_bootstrap($pdo,true,null,false,$scope)['dexTarget']];
        pokelar_upsert_dex_target($pdo,$body,$actor['email'],$scope);$r=['ok'=>true];
    }elseif(preg_match('~^/admin/trainers/([1-9][0-9]*)/modules$~D',$route,$m)){
        $id=(int)$m[1];pokelar_admin_store_trainer_modules($pdo,$id,is_array($body['pokelarConfig']??null)?$body['pokelarConfig']:$body,$scope);$r=['ok'=>true];
    }
    if($r===null)throw new LogicException('Unknown module route');
    pokelar_log_operation($pdo,$actor,'module_'.strtolower($method),'module_route',$route,[],true,$scope);return $r;
}

function pokelar_dice_log_service(PDO $pdo,array $actor,string $method,array $body,?string $scope=null):array{
    $tid=isset($actor['trainer_id'])?(int)$actor['trainer_id']:null;
    $email=$actor['email'];$master=$actor['role']==='master';
    if($method==='GET'){
        if($scope===null){
            $q=$pdo->prepare("SELECT * FROM dice_roll_logs WHERE (?='master' OR trainer_id=? OR user_email=?) ORDER BY id DESC LIMIT 50");
            $q->execute([$actor['role'],$tid??0,$email]);
        }else{
            $q=$pdo->prepare('SELECT l.* FROM dice_roll_logs l LEFT JOIN trainers t ON t.id=l.trainer_id AND t.campaign_id=l.campaign_id
                WHERE l.campaign_id=? AND (l.trainer_id IS NULL OR t.id IS NOT NULL)'.
                ($master?'':' AND l.trainer_id=?').' ORDER BY l.id DESC LIMIT 50');
            $q->execute([$scope,...($master?[]:[$tid??0])]);
        }
        return ['ok'=>true,'logs'=>$q->fetchAll()];
    }
    $module=isset($body['moduleId'])?strtoupper((string)$body['moduleId']):null;
    if($scope!==null){
        $faces=$body['results']??[];
        if(!is_array($faces)||!array_is_list($faces)||count($faces)>100||array_filter($faces,fn($v)=>!is_int($v)||$v<1||$v>6)||
            !is_int($body['diceCount']??null)||$body['diceCount']<1||$body['diceCount']>100||
            !is_int($body['successes']??null)||$body['successes']<0||$body['successes']>100||
            ($module!==null&&!preg_match('/^[A-Z0-9_+-]{1,32}$/D',$module)))
            throw new DomainException('Registro del tiro non valido.',400);
    }
    $pdo->prepare('INSERT INTO dice_roll_logs(trainer_id,user_email,module_id,action_name,dice_count,results_json,successes,outcome'.($scope!==null?',campaign_id':'').')
        VALUES(?,?,?,?,?,?,?,?'.($scope!==null?',?':'').')')->execute([$tid,$email,$module,substr((string)($body['actionName']??'Tiro D6'),0,190),
        max(1,(int)($body['diceCount']??1)),json_encode($body['results']??[],JSON_THROW_ON_ERROR),max(0,(int)($body['successes']??0)),
        isset($body['outcome'])?(string)$body['outcome']:null,...($scope!==null?[$scope]:[])]);
    $id=(int)$pdo->lastInsertId();
    if(pokelar_table_exists($pdo,'battle_encounters'))pokelar_battle_log_module_roll($pdo,$actor,$body,$id,$scope);
    return ['ok'=>true,'id'=>$id];
}
