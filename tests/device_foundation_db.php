<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\\w-]+/maria\\.sock$~D',$argv[1]??''))exit(2);
$db=$argv[2]??'';if(!in_array($db,['pokelar_cam_fresh','pokelar_r03_restore'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
require_once __DIR__.'/../public/api/bootstrap.php';
require_once __DIR__.'/../public/api/db_ops.php';
require_once __DIR__.'/../public/api/schema_migrator.php';
require_once __DIR__.'/../public/api/campaign_admin.php';
require_once __DIR__.'/../public/api/admin_routes.php';
require_once __DIR__.'/../public/api/campaign_modules.php';
require_once __DIR__.'/../public/api/campaign_time.php';
function check_device(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
pokelar_device_install($pdo,true);
check_device(pokelar_device_install($pdo,true)===[],'R04 schema idempotent');
$pdo->beginTransaction();
try{
    $pdo->exec("INSERT INTO trainers(id,campaign_id,trnr_code,name,trainer_type,is_archived) VALUES (99001,'master','R04-A','A','PG',0),(99002,'master','R04-B','B','PG',0),(99003,'master','R04-N','N','PNG',0),(99004,'master','R04-X','X','PG',1)");
    foreach([99001,99002,99003,99004] as $id)pokelar_device_initialize_trainer($pdo,$id,'master');
    $battery=fn($id)=>$pdo->query("SELECT battery_percent FROM trainers WHERE id=".$id)->fetchColumn();
    check_device((int)$battery(99001)===100&&$battery(99003)===null,'only PG initial battery');
    check_device(pokelar_device_access_level($pdo,99001,'master')===1,'ACCESS initialized');
    $ctx=['role'=>'master','write'=>true,'campaignId'=>'master','userId'=>'1002'];
    pokelar_device_master($pdo,$ctx,['rate'=>11],true);
    // Real scoped clock, not a second scheduler or a direct arithmetic mock.
    // Isolated fixture only: clear the clock for BA01; all changes roll back.
    $pdo->exec("UPDATE battle_encounters SET status='ended' WHERE campaign_id='master' AND status IN ('active','paused')");
    $pdo->exec("UPDATE campaign_config SET campaign_hour=NULL WHERE id='master'");
    $revision=fn()=>(int)$pdo->query("SELECT campaign_time_revision FROM campaign_config WHERE id='master'")->fetchColumn();
    pokelar_campaign_change($pdo,['day'=>10,'phase'=>0,'expectedRevision'=>$revision()],false,'master');
    check_device((int)$battery(99001)===100,'no retroactive drain on initial clock');
    pokelar_campaign_change($pdo,['day'=>11,'phase'=>0,'expectedRevision'=>$revision()],false,'master');
    check_device((int)$battery(99001)===67&&(int)$battery(99002)===67&&(int)$battery(99004)===100,'three phases only active PG');
    pokelar_campaign_change($pdo,['day'=>11,'phase'=>0,'expectedRevision'=>$revision()],false,'master');
    check_device((int)$battery(99001)===67,'same clock no drain');
    $pdo->exec("INSERT INTO synergy_operations(trainer_id,synergy_id,request_key,open_key,status,target,intention) VALUES (99001,'DEX+RADAR','r04-pending','r04-open','pending','Fixture','Fixture'),(99001,'DEX+RADAR','r04-rolled','r04-rolled','rolled','Fixture','Fixture'),(99001,'DEX+RADAR','r04-published',NULL,'published','Fixture','Fixture')");
    $request=['trainerIds'=>[99001],'delta'=>-100,'requestKey'=>'r04-device-fixture-001'];
    $r=pokelar_device_master($pdo,$ctx,$request,false);
    check_device((int)$battery(99001)===0&&!pokelar_device_powered($pdo,99001,'master')&&(int)$battery(99002)===67,'selective zero');
    check_device((int)$pdo->query("SELECT COUNT(*) FROM synergy_operations WHERE trainer_id=99001 AND status='cancelled' AND open_key IS NULL")->fetchColumn()===2,'unfinished attempts cancelled at zero');
    check_device((int)$pdo->query("SELECT COUNT(*) FROM synergy_operations WHERE trainer_id=99001 AND status='published'")->fetchColumn()===1,'confirmed attempt preserved');
    check_device(pokelar_device_master($pdo,$ctx,$request,false)['duplicate']===true,'receipt replay');
    $pg=['role'=>'trainer','write'=>true,'campaignId'=>'master','trainerId'=>'99001','userId'=>'1001'];
    $actor=['role'=>'trainer','trainer_id'=>'99001','email'=>'fixture@example.invalid'];
    $state=pokelar_cam_module_service($pdo,$pg,$actor,'GET','/trainers/me/device',[]);
    check_device($state['batteryPercent']===0&&$state['accessLevel']===1,'device status readable while off');
    try{pokelar_cam_module_service($pdo,$pg,$actor,'GET','/master/bootstrap',[]);throw new RuntimeException('powered off bootstrap accepted');}catch(DomainException $e){check_device($e->getCode()===403,'device power denied');}
    try{pokelar_device_master($pdo,$ctx,array_replace($request,['delta'=>20]),false);throw new RuntimeException('conflicting receipt accepted');}catch(DomainException $e){}
    try{pokelar_device_master($pdo,$ctx,['trainerIds'=>[99001,99003],'delta'=>20,'requestKey'=>'r04-invalid-fixture-01'],false);throw new RuntimeException('PNG accepted');}catch(DomainException $e){}
    check_device((int)$battery(99001)===0,'invalid selection atomic');
    pokelar_device_master($pdo,$ctx,['trainerIds'=>[99001],'delta'=>20,'requestKey'=>'r04-recharge-fixture'],false);
    check_device((int)$battery(99001)===20&&pokelar_device_powered($pdo,99001,'master'),'charge reactivates device');
    pokelar_admin_store_trainer_modules($pdo,99001,['accessLevel'=>3],'master');
    pokelar_admin_store_trainer_modules($pdo,99001,[],'master');
    check_device(pokelar_device_access_level($pdo,99001,'master')===3,'legacy module save preserves ACCESS');
    check_device(!in_array('ACCESS',pokelar_trainer_module_config(pokelar_module_rows($pdo,99001,'master'))['installableModuleIds'],true),'ACCESS outside slots');
    try{pokelar_module_slots($pdo,99001,['ACCESS','',''],'master');throw new RuntimeException('ACCESS slot accepted');}catch(DomainException $e){}
    echo "PASS R04.1 device battery, scoped adjustment, replay, ACCESS preservation and isolation\\n";
}finally{$pdo->rollBack();}
