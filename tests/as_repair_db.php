<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\w-]+/maria\.sock$~D',$argv[1]??''))exit(2);
$db=$argv[2]??'';
if(!in_array($db,['pokelar_cam_fresh','pokelar_cam_restore'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
foreach(['bootstrap','db_ops','schema_migrator','campaign_admin','campaign_inventory','progression','type_effectiveness','battle_routes','admin_routes','com_routes','synergy_routes','campaign_http','campaign_device','entity_operations','locations/Runtime','campaign_activity_repair','campaign_activity_repair_api'] as $m)require_once __DIR__.'/../public/api/'.$m.'.php';
function asrep(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
function asrep_deny(callable $fn,int $code):void{try{$fn();}catch(DomainException $e){asrep($e->getCode()===$code,'wrong error '.$e->getCode().' '.$e->getMessage());return;}throw new RuntimeException('Expected denial '.$code);}
pokelar_as_repair_install($pdo,true);asrep(pokelar_as_repair_install($pdo,true)===[],'repeat migration');
$pdo->beginTransaction();
try{
    $scope=str_repeat('e',32);
    $pdo->prepare("INSERT INTO campaign_config(id,campaign_name,data_mode,campaign_hour) VALUES (?,'Repair fixture','db_only',0)")->execute([$scope]);
    $pdo->prepare('INSERT INTO location_runtime(campaign_id) VALUES (?)')->execute([$scope]);
    $pdo->prepare("INSERT INTO trainers(id,campaign_id,trnr_code,name,trainer_type,battery_percent) VALUES(98501,?,'AS-REPAIR','Fixture','PG',100)")->execute([$scope]);
    $pdo->exec("INSERT INTO app_users(id,email,role,status) VALUES (98501,'as-repair-pg@fixture.invalid','trainer','active'),(98502,'as-repair-master@fixture.invalid','master','active')");
    $pdo->prepare("INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status,trainer_id) VALUES (?,98501,'trainer','active',98501),(?,98502,'master','active',NULL)")->execute([$scope,$scope]);
    pokelar_device_initialize_trainer($pdo,98501,$scope);
    $pdo->exec("INSERT IGNORE INTO module_definitions(module_id,display_name,is_secret) VALUES ('REPAIR','REPAIR',0)");
    $pdo->exec("INSERT INTO trainer_modules(trainer_id,module_id,level,is_unlocked,equipped_slot) VALUES(98501,'REPAIR',1,1,1) ON DUPLICATE KEY UPDATE level=1,is_unlocked=1,equipped_slot=1");
    $pdo->prepare("INSERT INTO locations(id,campaign_id,slug,name,is_published,is_secret) VALUES(98501,?,'repair-room','Room',1,0)")->execute([$scope]);
    $pdo->prepare("INSERT INTO location_pois(id,campaign_id,location_id,name,default_visible) VALUES(98501,?,98501,'Generator',1)")->execute([$scope]);
    $pdo->prepare("INSERT INTO location_positions(campaign_id,public_key,trainer_id,location_id) VALUES (?,'00000000-0000-4000-8000-000000098501',98501,98501)")->execute([$scope]);
    $m=['role'=>'master','write'=>true,'campaignId'=>$scope,'userId'=>'98502'];
    $p=pokelar_entity_op_actor($pdo,$scope,98501,'98501');
    $a=['type'=>'REPAIR','label'=>'Ripara','mode'=>'test','pool'=>3,'difficulty'=>2,'level'=>1,'limit'=>null];
    $e=pokelar_entity_master($pdo,$m,['action'=>'instance_create','newModel'=>['category'=>'machine','config'=>['name'=>'Generator','interactions'=>[$a]],'initialState'=>['power'=>'off','integrity'=>'damaged']],'poiId'=>98501],true)['id'];
    pokelar_as_repair_configure($pdo,$m,$e,2,true,null);
    pokelar_as_set_window($pdo,$m,0,true,'0');pokelar_as_set_budget($pdo,$m,98501,0,8,true,'0');
    $q=$pdo->prepare('SELECT revision FROM location_positions WHERE campaign_id=? AND trainer_id=98501');$q->execute([$scope]);$pos=(int)$q->fetchColumn();
    $cmd=['day'=>0,'windowRevision'=>'1','budgetRevision'=>'1','entityId'=>$e,'entityRevision'=>0,'repairRevision'=>'1','positionRevision'=>$pos,'roll'=>['mode'=>'successes','successes'=>2]];
    $catalog=pokelar_as_repair_api($pdo,$p,'GET','/activities/repair');
    asrep(count($catalog['machines'])===1&&$catalog['machines'][0]['costUT']===2&&$catalog['sessions']===[],'own visible repair');
    asrep_deny(fn()=>pokelar_as_repair_api($pdo,$p,'GET','/admin/activities/repair'),403);
    $preview=pokelar_as_repair_api($pdo,$p,'POST','/activities/repair/preview',['command'=>$cmd]);
    asrep($preview['costUT']===2&&pokelar_as_budget($pdo,$scope,98501,0)['spentUT']===0,'preview free');
    $start=pokelar_as_repair_api($pdo,$p,'POST','/activities/repair/start',['requestKey'=>'as-repair-start-0001','command'=>$cmd]);
    $queue=pokelar_entity_operation($pdo,$m);
    asrep($queue['operations'][0]['asRepair']['id']===$start['id']&&!$queue['operations'][0]['asRepair']['suspended'],'canonical Master queue link');
    asrep($start['status']==='started'&&$start['result']['result']['successes']===2,'canonical test result');
    asrep(pokelar_as_repair_start($pdo,$p,'as-repair-start-0001',$cmd)===$start,'start replay');
    asrep(!pokelar_entity_machine_operational(pokelar_entity_row($pdo,$scope,'entity_instances',$e)),'roll no automatic effect');
    asrep_deny(fn()=>pokelar_entity_operation($pdo,$m,['action'=>'resolve','id'=>$start['result']['entityOperationId'],'decision'=>'approve'],true),409);
    $done=['revision'=>0,'outcome'=>'success','effects'=>[['entityId'=>$e,'expectedRevision'=>0,'state'=>['power'=>'on','integrity'=>'intact']]]];
    $end=pokelar_as_repair_api($pdo,$m,'POST','/admin/activities/repair/finish',['sessionId'=>$start['id'],'requestKey'=>'as-repair-finish-001','command'=>$done]);
    asrep($end['status']==='succeeded'&&pokelar_entity_machine_operational(pokelar_entity_row($pdo,$scope,'entity_instances',$e)),'atomic canonical effect');
    asrep(pokelar_as_repair_finish($pdo,$m,$start['id'],'as-repair-finish-001',$done)===$end,'finish replay');
    asrep(pokelar_as_budget($pdo,$scope,98501,0)['spentUT']===2,'single debit');
    // Ordinary exploration still uses the original writer, without implicit UT.
    pokelar_entity_master($pdo,$m,['action'=>'instance_update','id'=>$e,'expectedRevision'=>1,'state'=>['power'=>'off','integrity'=>'damaged']],true);
    $ordinary=pokelar_entity_operation($pdo,$p,['action'=>'start','entityId'=>$e,'type'=>'REPAIR','requestKey'=>'as-repair-ordinary-01','roll'=>['mode'=>'successes','successes'=>0]],true)['operation'];
    asrep_deny(fn()=>pokelar_as_repair_start($pdo,$p,'as-repair-start-0002',array_replace($cmd,['budgetRevision'=>'2','entityRevision'=>2])),409);
    pokelar_entity_operation($pdo,$m,['action'=>'resolve','id'=>$ordinary['id'],'decision'=>'reject'],true);
    asrep(pokelar_as_budget($pdo,$scope,98501,0)['spentUT']===2,'exploration free');
    $next=pokelar_as_repair_start($pdo,$p,'as-repair-start-0003',array_replace($cmd,['budgetRevision'=>'2','entityRevision'=>2]));
    pokelar_device_apply($pdo,$scope,[98501],-100);
    asrep_deny(fn()=>pokelar_as_repair_finish($pdo,$m,$next['id'],'as-repair-finish-002',['revision'=>0,'outcome'=>'failure']),409);
    $closed=pokelar_as_repair_api($pdo,$m,'POST','/admin/activities/repair/reconcile',['sessionId'=>$next['id'],'requestKey'=>'as-repair-close-0001','command'=>['action'=>'force_close','reason'=>'device_zero','note'=>'Fixture battery depleted','revision'=>0]]);
    asrep($closed['status']==='failed'&&$closed['result']['forcedClosure']==='device_zero'&&pokelar_as_budget($pdo,$scope,98501,0)['spentUT']===4,'forced close retains UT');
    echo "R05 repair canonical Entity attempt, Master atomic resolution, exploration distinction and battery closure PASS\n";
}finally{$pdo->rollBack();}
