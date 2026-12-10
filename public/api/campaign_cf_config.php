<?php
declare(strict_types=1);
// R05 consolidated CF policy. Optional offline migration; no public mutation
// routes until real domain authority, HTTP and UI gates are satisfied.
require_once __DIR__.'/campaign_cf_runtime.php';
require_once __DIR__.'/campaign_master.php';
require_once __DIR__.'/locations/Runtime.php';
function pokelar_cf_config_ready(PDO $pdo):bool{
    foreach(['cf_material_bindings','cf_stations','cf_location_resources'] as $t)if(strtolower((string)pokelar_cam_schema_table($pdo,$t))!=='innodb')return false;
    return pokelar_as_control_ready($pdo)&&pokelar_entity_operations_ready($pdo);
}
function pokelar_cf_config_install(PDO $pdo,bool $approved=false):array{
    if(PHP_SAPI!=='cli'||$pdo->inTransaction()||!$approved)throw new LogicException('R05 explicit offline approval required');
    if(!pokelar_as_control_ready($pdo)||!pokelar_entity_operations_ready($pdo))throw new RuntimeException('CF requires AS control and R04 entities');
    $sql=file_get_contents(__DIR__.'/../../database/migrations/activities/06_cf_config.sql');
    if($sql===false)throw new RuntimeException('CF schema missing');
    $applied=[];
    foreach(explode(';',$sql) as $stmt){
        $stmt=trim($stmt);if($stmt==='')continue;
        if(!preg_match('/^CREATE TABLE IF NOT EXISTS (cf_material_bindings|cf_stations|cf_location_resources|cf_invite_proposals|cf_reviews) \(/D',$stmt,$m))throw new LogicException('Unexpected CF DDL');
        if(!pokelar_cam_schema_table($pdo,$m[1])){$pdo->exec($stmt);$applied[]=$m[1];}
    }
    if(!pokelar_cf_config_ready($pdo))throw new RuntimeException('Invalid CF schema');
    foreach(['cf_material_bindings'=>'slug','cf_stations'=>'entity_id','cf_location_resources'=>'location_id'] as $t=>$key){
        pokelar_cam_assert_col($pdo,$t,'campaign_id','varchar(32)',false,'utf8mb4_unicode_ci');
        pokelar_cam_assert_col($pdo,$t,$key,$key==='slug'?'varchar(128)':'bigint unsigned',false,$key==='slug'?'utf8mb4_unicode_ci':null);
        pokelar_cam_schema_index($pdo,$t,'PRIMARY',['campaign_id',$key],true,$applied);
    }
    pokelar_cam_assert_col($pdo,'cf_material_bindings','item_id','bigint unsigned',false);
    pokelar_cam_schema_index($pdo,'cf_material_bindings','uq_cf_binding_item',['campaign_id','item_id'],true,$applied);
    pokelar_cam_schema_fk($pdo,'cf_material_bindings','fk_cf_binding_campaign',['campaign_id'],'campaign_config',['id'],$applied);
    pokelar_cam_schema_fk($pdo,'cf_material_bindings','fk_cf_binding_item',['item_id'],'items',['id'],$applied);
    pokelar_cam_schema_fk($pdo,'cf_stations','fk_cf_station_entity',['campaign_id','entity_id'],'entity_instances',['campaign_id','id'],$applied);
    pokelar_cam_schema_fk($pdo,'cf_location_resources','fk_cf_resource_location',['campaign_id','location_id'],'locations',['campaign_id','id'],$applied);
    foreach(['cf_stations'=>['specialization'=>['varchar(32)',false,'utf8mb4_unicode_ci'],'station_level'=>['tinyint unsigned',false,null],'capabilities_json'=>['longtext',false,'utf8mb4_unicode_ci']],
        'cf_location_resources'=>['biome'=>['varchar(32)',false,'utf8mb4_unicode_ci'],'capacity_ut'=>['int unsigned',true,null],'remaining_ut'=>['int unsigned',true,null],'activities_json'=>['longtext',false,'utf8mb4_unicode_ci']]] as $t=>$cols){
        foreach($cols+['enabled'=>['tinyint unsigned',false,null],'revision'=>['bigint unsigned',false,null]] as $c=>$v)pokelar_cam_assert_col($pdo,$t,$c,...$v);
    }
    foreach(['cf_stations'=>['ck_cf_station_level','ck_cf_station_capabilities'],'cf_location_resources'=>['ck_cf_resource_capacity','ck_cf_resource_config']] as $t=>$checks){
        $q=$pdo->prepare("SELECT CONSTRAINT_NAME FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_TYPE='CHECK'");
        $q->execute([$t]);if(array_diff($checks,$q->fetchAll(PDO::FETCH_COLUMN)))throw new RuntimeException('Missing CF checks');
    }
    $t='cf_invite_proposals';
    if(strtolower((string)pokelar_cam_schema_table($pdo,$t))!=='innodb')throw new RuntimeException('Invalid CF proposals storage');
    pokelar_cam_assert_col($pdo,$t,'campaign_id','varchar(32)',false,'utf8mb4_unicode_ci');
    pokelar_cam_assert_col($pdo,$t,'invite_id','bigint unsigned',false);
    foreach(['command_json','summary_json'] as $c)pokelar_cam_assert_col($pdo,$t,$c,'longtext',false,'utf8mb4_unicode_ci');
    pokelar_cam_schema_index($pdo,$t,'PRIMARY',['campaign_id','invite_id'],true,$applied);
    pokelar_cam_schema_index($pdo,$t,'uq_cf_proposal_invite',['invite_id'],true,$applied);
    pokelar_cam_schema_fk($pdo,$t,'fk_cf_proposal_invite',['invite_id'],'as_collaboration_invites',['id'],$applied);
    pokelar_cam_schema_fk($pdo,$t,'fk_cf_proposal_campaign',['campaign_id'],'campaign_config',['id'],$applied);
    $t='cf_reviews';
    if(strtolower((string)pokelar_cam_schema_table($pdo,$t))!=='innodb')throw new RuntimeException('Invalid CF review storage');
    pokelar_cam_assert_col($pdo,$t,'campaign_id','varchar(32)',false,'utf8mb4_unicode_ci');
    foreach(['id','trainer_id','actor_user_id','revision'] as $c)pokelar_cam_assert_col($pdo,$t,$c,'bigint unsigned',false);
    pokelar_cam_schema_index($pdo,$t,'PRIMARY',['id'],true,$applied);
    pokelar_cam_schema_index($pdo,$t,'uq_cf_review_request',['campaign_id','actor_user_id','request_key'],true,$applied);
    pokelar_cam_schema_fk($pdo,$t,'fk_cf_review_trainer',['campaign_id','trainer_id'],'trainers',['campaign_id','id'],$applied);
    return $applied;
}
function pokelar_cf_master_scope(PDO $pdo,array $ctx):string{
    $scope=pokelar_as_scope($pdo,$ctx,true);$root=pokelar_as_root($pdo,$scope);
    if($root['status']!=='active'||!pokelar_cf_config_ready($pdo))throw new DomainException('Configurazione CF non disponibile.',409);
    return $scope;
}
function pokelar_cf_bindings(PDO $pdo,string $scope):array{
    $q=$pdo->prepare('SELECT slug,item_id FROM cf_material_bindings WHERE campaign_id=? ORDER BY slug FOR UPDATE');$q->execute([$scope]);
    return $q->fetchAll(PDO::FETCH_KEY_PAIR);
}
/** Explicit Master request for selected proposed campaign material models.
 * Existing exact definitions may be bound only after non-effect/profile
 * validation. No updates, no global official insertion, no auto inventory. */
function pokelar_cf_prepare_materials(PDO $pdo,array $ctx,array $slugs,bool $createMissing):array{
    $scope=pokelar_cf_master_scope($pdo,$ctx);
    $refs=array_column(pokelar_cf_seed_catalog()['CATALOGO_RIFERIMENTI.json']['items'],null,'slug');
    if(!$slugs||!array_is_list($slugs)||count($slugs)>15)throw new DomainException('Materiali non validi.',400);
    foreach($slugs as $slug)if(!is_string($slug)||!isset($refs[$slug])||$refs[$slug]['item_id']!==null)throw new DomainException('Materiale non previsto.',400);
    if(count(array_unique($slugs))!==count($slugs))throw new DomainException('Materiale duplicato.',400);
    $bindings=pokelar_cf_bindings($pdo,$scope);$out=[];sort($slugs,SORT_STRING);
    $pdo->exec('SAVEPOINT cf_materials');
    try{
        foreach($slugs as $slug){
            $ref=$refs[$slug];$status=pokelar_cf_catalog_ref($pdo,$scope,$ref)['status'];
            if($status==='proposed_missing'&&$createMissing){
                if(isset($bindings[$slug]))throw new DomainException('Associazione da riconciliare.',409);
                $actor=['role'=>'master','id'=>$ctx['userId'],'email'=>''];
                [$code,$result]=pokelar_cam_item_model($pdo,$ctx,$actor,'POST','/admin/items',[
                    'id'=>$slug,'name'=>$ref['name'],'category'=>$ref['category'],'effect'=>'Materiale da crafting. Nessun effetto diretto.',
                    'isCustom'=>true,'isConsumable'=>false,'isStackable'=>true,'isHealingItem'=>false,'cost'=>''
                ]);
                if($code>=400||empty($result['dbId']))throw new DomainException('Creazione materiale non completata.',409);
                $id=(string)$result['dbId'];
            }elseif($status==='proposed_match_review'){
                $q=$pdo->prepare("SELECT id FROM items WHERE slug=? AND is_custom=1 FOR UPDATE");
                $q->execute([$slug]);$found=$q->fetchColumn();
                if($found===false)throw new DomainException('Materiale personalizzato non disponibile.',409);
                $id=(string)$found;
            }else throw new DomainException('Materiale da riconciliare: '.$slug,409);
            if(isset($bindings[$slug])&&(string)$bindings[$slug]!==$id)throw new DomainException('Associazione modificata.',409);
            pokelar_cf_model($pdo,$scope,$slug,$refs,[$slug=>$id]);
            if(!isset($bindings[$slug])){
                $pdo->prepare('INSERT INTO cf_material_bindings(campaign_id,slug,item_id) VALUES(?,?,?)')->execute([$scope,$slug,$id]);
                pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$scope,'cf.material.bind','items',$id,['slug'=>$slug]);
            }
            $out[$slug]=$id;
        }
        $pdo->exec('RELEASE SAVEPOINT cf_materials');return $out;
    }catch(Throwable $e){$pdo->exec('ROLLBACK TO SAVEPOINT cf_materials');$pdo->exec('RELEASE SAVEPOINT cf_materials');throw $e;}
}
function pokelar_cf_config_revision(?array $row,?string $expected):void{
    if($row===null?$expected!==null:($expected===null||pokelar_cam_uint($expected)===null||(string)$row['revision']!==$expected))
        throw new DomainException('Configurazione modificata.',409);
}
function pokelar_cf_station_configure(PDO $pdo,array $ctx,int $entity,string $specialization,int $level,array $capabilities,bool $enabled,?string $expected):array{
    $scope=pokelar_cf_master_scope($pdo,$ctx);
    $data=pokelar_cf_seed_catalog();
    if(!in_array($specialization,array_column($data['POSTAZIONI.json']['specializations'],'key'),true)||$level<1||$level>3||
        !array_is_list($capabilities)||array_diff($capabilities,['cooling'])||count(array_unique($capabilities))!==count($capabilities))
        throw new DomainException('Postazione non valida.',400);
    $e=pokelar_entity_row($pdo,$scope,'entity_instances',$entity);
    if($e['poi_id']===null||!in_array($e['category'],['machine','other'],true))throw new DomainException('Entità non compatibile.',409);
    $q=$pdo->prepare('SELECT * FROM cf_stations WHERE campaign_id=? AND entity_id=? FOR UPDATE');$q->execute([$scope,$entity]);$old=$q->fetch(PDO::FETCH_ASSOC)?:null;
    pokelar_cf_config_revision($old,$expected);
    $pdo->prepare('INSERT INTO cf_stations(campaign_id,entity_id,specialization,station_level,capabilities_json,enabled) VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE specialization=VALUES(specialization),station_level=VALUES(station_level),capabilities_json=VALUES(capabilities_json),enabled=VALUES(enabled),revision=revision+1')
        ->execute([$scope,$entity,$specialization,$level,pokelar_entity_json($capabilities),(int)$enabled]);
    pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$scope,'cf.station.configure','entity',(string)$entity,['specialization'=>$specialization,'level'=>$level,'enabled'=>$enabled]);
    $q->execute([$scope,$entity]);$r=$q->fetch(PDO::FETCH_ASSOC);return ['revision'=>(string)$r['revision']];
}
function pokelar_cf_station_context(PDO $pdo,array $ctx,int $entity,string $expected,string $entityRevision,int $positionRevision):array{
    [$scope,$tid]=pokelar_as_operation_actor($pdo,$ctx,true);
    if(!pokelar_cf_config_ready($pdo))throw new DomainException('CF non disponibile.',503);
    $q=$pdo->prepare('SELECT * FROM cf_stations WHERE campaign_id=? AND entity_id=? FOR UPDATE');$q->execute([$scope,$entity]);$r=$q->fetch(PDO::FETCH_ASSOC);
    if(!$r||!(bool)$r['enabled']||(string)$r['revision']!==$expected)throw new DomainException('Postazione non disponibile.',409);
    $e=pokelar_entity_row($pdo,$scope,'entity_instances',$entity);
    if($e['poi_id']===null||(string)$e['revision']!==$entityRevision)throw new DomainException('Entità modificata.',409);
    try{$presence=(new \Pokelar\Locations\Runtime($pdo,$ctx))->interactionPresence((int)$e['poi_id']);}
    catch(\Pokelar\Locations\ApiProblem){throw new DomainException('Postazione non accessibile.',403);}
    if($presence['positionRevision']!==$positionRevision)throw new DomainException('Posizione modificata.',409);
    $state=pokelar_entity_state($e['category'],json_decode($e['state_json'],true,512,JSON_THROW_ON_ERROR));
    $available=$e['category']==='machine'?pokelar_entity_machine_operational($e):($e['category']==='other'&&$state['integrity']==='intact');
    return ['available'=>$available,'specialization'=>$r['specialization'],'level'=>(int)$r['station_level'],'capabilities'=>json_decode($r['capabilities_json'],true,512,JSON_THROW_ON_ERROR)];
}
function pokelar_cf_resource_configure(PDO $pdo,array $ctx,int $location,string $biome,?int $capacity,array $activities,bool $enabled,bool $restock,?string $expected,bool $prepareMaterials=false):array{
    $scope=pokelar_cf_master_scope($pdo,$ctx);$data=pokelar_cf_seed_catalog();$f=$data['FORAGING_TABLES.json'];
    if(!array_key_exists($biome,$f['biome_defaults'])||!in_array($capacity,[null,4,8,16,32],true))throw new DomainException('Risorse non valide.',400);
    $refs=array_column($data['CATALOGO_RIFERIMENTI.json']['items'],null,'slug');$clean=[];
    foreach($activities as $activity=>$policy){
        if(!isset($f['activity_rules'][$activity])||!is_array($policy)||array_diff(array_keys($policy),['profile','enabledRare','excluded'])||
            !is_string($policy['profile']??null)||($f['profiles'][$policy['profile']]['activity']??null)!==$activity)
            throw new DomainException('Profilo non compatibile.',400);
        // Existing profile override is explicit Master policy. No additions
        // or auto inheritance; rare families default off.
        foreach(['enabledRare'=>array_keys($f['rare_families']),'excluded'=>array_keys($refs)] as $key=>$allowed){
            $v=$policy[$key]??[];if(!is_array($v)||!array_is_list($v)||array_diff($v,$allowed)||count(array_unique($v))!==count($v))throw new DomainException('Filtro non valido.',400);
            $policy[$key]=$v;
        }
        $clean[$activity]=$policy;
    }
    $q=$pdo->prepare('SELECT id FROM locations WHERE campaign_id=? AND id=? FOR UPDATE');$q->execute([$scope,$location]);if(!$q->fetchColumn())throw new DomainException('Luogo non disponibile.',404);
    $q=$pdo->prepare('SELECT * FROM cf_location_resources WHERE campaign_id=? AND location_id=? FOR UPDATE');$q->execute([$scope,$location]);$old=$q->fetch(PDO::FETCH_ASSOC)?:null;
    pokelar_cf_config_revision($old,$expected);
    $oldCapacity=$old===null||$old['capacity_ut']===null?null:(int)$old['capacity_ut'];
    if($old&&$oldCapacity!==$capacity&&!$restock)throw new DomainException('Conferma esplicitamente il ripristino della capacità.',409);
    if($enabled&&$prepareMaterials){
        if(!$clean)throw new DomainException('Abilita almeno un tipo di ricerca.',400);
        pokelar_cf_prepare_forage_materials($pdo,$ctx,$clean,$data);
    }
    $remaining=(!$old||$restock)?$capacity:($old['remaining_ut']===null?null:(int)$old['remaining_ut']);
    $pdo->prepare('INSERT INTO cf_location_resources(campaign_id,location_id,biome,capacity_ut,remaining_ut,activities_json,enabled) VALUES(?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE biome=VALUES(biome),capacity_ut=VALUES(capacity_ut),remaining_ut=VALUES(remaining_ut),activities_json=VALUES(activities_json),enabled=VALUES(enabled),revision=revision+1')
        ->execute([$scope,$location,$biome,$capacity,$remaining,pokelar_entity_json($clean),(int)$enabled]);
    pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$scope,'cf.resources.configure','location',(string)$location,['biome'=>$biome,'capacity'=>$capacity,'remaining'=>$remaining,'restock'=>$restock,'enabled'=>$enabled]);
    $q->execute([$scope,$location]);$r=$q->fetch(PDO::FETCH_ASSOC);return ['revision'=>(string)$r['revision'],'remaining'=>$remaining];
}
function pokelar_cf_resource_context(PDO $pdo,array $ctx,int $location,string $activity,string $expected,int $positionRevision):array{
    [$scope,$tid]=pokelar_as_operation_actor($pdo,$ctx,true);
    if(!pokelar_cf_config_ready($pdo))throw new DomainException('CF non disponibile.',503);
    try{$scene=(new \Pokelar\Locations\Runtime($pdo,$ctx))->projection($tid)['dto'];}
    catch(\Pokelar\Locations\ApiProblem){throw new DomainException('Luogo non accessibile.',403);}
    // Secondary activity: the Master-enabled destination is an excursion,
    // not the live token's position. Never move or reveal the live scene.
    // Keep battle suspension and all window/budget/stock checks.
    if(!empty($scene['suspended']))throw new DomainException('Attività sospesa durante il combattimento.',403);
    $q=$pdo->prepare('SELECT * FROM cf_location_resources WHERE campaign_id=? AND location_id=? FOR UPDATE');$q->execute([$scope,$location]);$r=$q->fetch(PDO::FETCH_ASSOC);
    if(!$r||!(bool)$r['enabled'])throw new DomainException('Luogo non abilitato al Foraging.',403);
    if((string)$r['revision']!==$expected)throw new DomainException('Risorse aggiornate. Ricarica il catalogo.',409);
    $policy=json_decode($r['activities_json'],true,512,JSON_THROW_ON_ERROR)[$activity]??null;
    if(!$policy)throw new DomainException('Ricerca non abilitata nel luogo.',403);
    return $policy+['locationId'=>$location,'activity'=>$activity,'resourceRevision'=>$expected,'remaining'=>$r['remaining_ut']===null?null:(int)$r['remaining_ut'],'bindings'=>pokelar_cf_bindings($pdo,$scope)];
}
function pokelar_cf_resource_spend(PDO $pdo,array $ctx,array $auth,?int $remaining):bool{
    $scope=$ctx['campaignId'];
    if(!$pdo->inTransaction()||($auth['remaining']===null)!==($remaining===null)||($remaining!==null&&($remaining<0||$remaining>=$auth['remaining'])))throw new LogicException('Invalid capacity debit');
    $q=$pdo->prepare('UPDATE cf_location_resources SET remaining_ut=?,revision=revision+1 WHERE campaign_id=? AND location_id=? AND enabled=1 AND revision=? AND remaining_ut <=> ?');
    $q->execute([$remaining,$scope,$auth['locationId'],$auth['resourceRevision'],$auth['remaining']]);
    return $q->rowCount()===1;
}

/** Master preview of the same loot tables used at resolution. No invented items. */
function pokelar_cf_profile_materials(array $data,string $profile,string $activity,array $enabledRare,array $excluded=[]):array{
    $plan=pokelar_cf_forage_plan($data,$profile,$activity,1,null,$enabledRare,$excluded,null);
    $materials=[];
    foreach($plan['tiers'] as $tier=>$slots)foreach($slots as $slot)foreach($slot['members'] as $slug){
        if(!isset($materials[$slug]))$materials[$slug]=['slug'=>$slug,'minSuccess'=>(int)$tier,'maxQuantity'=>(int)$slot['quantity']];
        else $materials[$slug]['maxQuantity']=max($materials[$slug]['maxQuantity'],(int)$slot['quantity']);
    }
    ksort($materials);return array_values($materials);
}
/** Explicit Master preparation, before enabling an excursion. Reuse shared
 * catalog writer and campaign binding validation; never silently drop loot. */
function pokelar_cf_prepare_forage_materials(PDO $pdo,array $ctx,array $policies,array $data):void{
    $scope=pokelar_cf_master_scope($pdo,$ctx);
    $refs=array_column($data['CATALOGO_RIFERIMENTI.json']['items'],null,'slug');
    $bindings=pokelar_cf_bindings($pdo,$scope);
    $needed=[];
    foreach($policies as $activity=>$policy)foreach(pokelar_cf_profile_materials($data,$policy['profile'],$activity,$policy['enabledRare'],$policy['excluded']) as $row)$needed[$row['slug']]=true;
    $pending=[];$issues=[];
    foreach(array_keys($needed) as $slug){
        $ref=$refs[$slug];
        try{pokelar_cf_model($pdo,$scope,$slug,$refs,$bindings);}
        catch(DomainException $e){
            $status=pokelar_cf_catalog_ref($pdo,$scope,$ref)['status'];
            if($ref['item_id']===null&&!isset($bindings[$slug])&&in_array($status,['proposed_missing','proposed_match_review'],true))$pending[]=$slug;
            else $issues[]=$ref['name'].' ('.$e->getMessage().')';
        }
    }
    if($issues)throw new DomainException('Catalogo da verificare: '.implode('; ',$issues),409);
    foreach(array_chunk($pending,15) as $chunk)$bindings=array_replace($bindings,pokelar_cf_prepare_materials($pdo,$ctx,$chunk,true));
    foreach(array_keys($needed) as $slug)pokelar_cf_model($pdo,$scope,$slug,$refs,$bindings);
}
