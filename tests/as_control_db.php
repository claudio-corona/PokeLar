<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\w-]+/maria\.sock$~D',$argv[1]??''))exit(2);
$db=$argv[2]??'';
if(!in_array($db,['pokelar_cam_fresh','pokelar_cam_restore'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
require_once __DIR__.'/../public/api/bootstrap.php';
require_once __DIR__.'/../public/api/schema_migrator.php';
require_once __DIR__.'/../public/api/db_ops.php';
require_once __DIR__.'/../public/api/campaign_activity_sessions.php';
require_once __DIR__.'/../public/api/campaign_activity_records_api.php';
require_once __DIR__.'/../public/api/campaign_device.php';
function asr_check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
function asr_refuse(callable $fn,int $code):void{
    try{$fn();}catch(DomainException $e){asr_check($e->getCode()===$code,'wrong rejection '.$e->getCode().' '.$e->getMessage());return;}
    throw new RuntimeException('Expected rejection '.$code);
}
// CAM_RESTORE is taken before the R04 device migration. Rehearse the
// prerequisite on this disposable socket-only copy, not production.
if(!pokelar_device_ready($pdo))pokelar_device_install($pdo,true);
try{pokelar_as_control_install($pdo);throw new RuntimeException('Unapproved install');}catch(LogicException){}
asr_check(count(pokelar_as_control_install($pdo,true))>=1,'control schema installed');
asr_check(pokelar_as_control_install($pdo,true)===[],'idempotent install');
$pdo->beginTransaction();
try{
    $scope=str_repeat('e',32);$other=str_repeat('f',32);
    $pdo->prepare("INSERT INTO campaign_config(id,campaign_name,data_mode,campaign_hour) VALUES (?,'AS control A','db_only',0),(?,'AS control B','db_only',0)")->execute([$scope,$other]);
    $pdo->prepare("INSERT INTO trainers(id,campaign_id,trnr_code,name,trainer_type,battery_percent) VALUES (98501,?,'AS-R-A','A','PG',10),(98502,?,'AS-R-B','B','PG',10)")->execute([$scope,$scope]);
    $actor=(string)$pdo->query('SELECT id FROM app_users ORDER BY id LIMIT 1')->fetchColumn();
    $m=['role'=>'master','write'=>true,'campaignId'=>$scope,'userId'=>$actor];
    $foreign=$m;$foreign['campaignId']=$other;
    $p=['role'=>'trainer','write'=>true,'campaignId'=>$scope,'trainerId'=>'98501','userId'=>$actor];
    $p2=$p;$p2['trainerId']='98502';
    pokelar_as_set_window($pdo,$m,0,true,'0');
    foreach([98501,98502] as $tid)pokelar_as_set_budget($pdo,$m,$tid,0,8,true,'0');
    $cmd=['day'=>0,'windowRevision'=>'1','budgetRevision'=>'1'];
    $start=static fn()=>['phase'=>'fixture','confirmed'=>7];
    $advance=static fn()=>['status'=>'succeeded','result'=>['confirmed'=>7]];
    $a=pokelar_as_session_start($pdo,$p,'repair','fixture-control-start',$cmd,static fn()=>['costUT'=>2,'requiresDevice'=>true],$start);
    $b=pokelar_as_session_start($pdo,$p2,'pokemon_training','fixture-control-other',$cmd,static fn()=>['costUT'=>2,'requiresDevice'=>false],$start);
    $id=$a['id'];
    pokelar_as_set_window($pdo,$m,0,false,'1');pokelar_as_set_window($pdo,$m,0,true,'2');
    asr_check(pokelar_as_session_read($pdo,$p,$id)['suspended'],'reopen requires explicit authorization');
    asr_refuse(fn()=>pokelar_as_session_advance($pdo,$p,$id,'fixture-reopen-denied',['revision'=>0,'windowRevision'=>'3'],$advance),409);
    $resume=['action'=>'resume','reason'=>'window_or_day','note'=>'Fixture reauthorization','revision'=>0];
    $allow=static fn()=>true;
    asr_refuse(fn()=>pokelar_as_master_reconcile($pdo,$p,$id,'fixture-player-resume',$resume,$allow),403);
    asr_refuse(fn()=>pokelar_as_master_reconcile($pdo,$foreign,$id,'fixture-foreign-resume',$resume,$allow),404);
    $r=pokelar_as_master_reconcile($pdo,$m,$id,'fixture-master-resume',$resume,$allow);
    asr_check($r['result']===$a['result']&&$r['revision']===1&&!pokelar_as_session_read($pdo,$p,$id)['suspended'],'resume same phase');
    asr_check(pokelar_as_master_reconcile($pdo,$m,$id,'fixture-master-resume',$resume,static fn()=>false)===$r,'resume replay before guard');
    $pdo->prepare('UPDATE campaign_config SET campaign_hour=24 WHERE id=?')->execute([$scope]);
    pokelar_as_set_window($pdo,$m,1,true,'0');pokelar_as_set_budget($pdo,$m,98501,1,8,true,'0');
    $resume['revision']=1;
    $r2=pokelar_as_master_reconcile($pdo,$m,$id,'fixture-day-resume',$resume,$allow);
    $view=pokelar_as_session_read($pdo,$p,$id);
    asr_check($view['day']===0&&$view['executionDay']===1&&!$view['suspended'],'original charged day retained');
    asr_check(pokelar_as_budget($pdo,$scope,98501,0)['spentUT']===2&&pokelar_as_budget($pdo,$scope,98501,1)['spentUT']===0,'no new day debit');
    pokelar_device_apply($pdo,$scope,[98501,98502],-10);
    asr_check(pokelar_as_session_read($pdo,$p,$id)['interruption']==='device_zero','M4 latched');
    asr_check(pokelar_as_session_read($pdo,$p2,$b['id'])['interruption']===null,'independent activity not cancelled');
    pokelar_device_apply($pdo,$scope,[98501],10);
    asr_check(pokelar_as_session_read($pdo,$p,$id)['suspended'],'charge does not resume M4');
    $resume['revision']=2;
    asr_refuse(fn()=>pokelar_as_master_reconcile($pdo,$m,$id,'fixture-m4-resume-denied',$resume,$allow),409);
    asr_refuse(fn()=>pokelar_as_session_advance($pdo,$p,$id,'fixture-m4-step-denied',['revision'=>2,'windowRevision'=>'1'],$advance),409);
    $close=['action'=>'force_close','reason'=>'device_zero','note'=>'Fixture canonical cleanup','revision'=>2];
    asr_refuse(fn()=>pokelar_as_master_reconcile($pdo,$m,$id,'fixture-m4-unverified',$close,static fn()=>false),409);
    $terminal=pokelar_as_master_reconcile($pdo,$m,$id,'fixture-m4-close',$close,$allow);
    asr_check($terminal['status']==='failed'&&$terminal['result']['forcedClosure']==='device_zero'&&$terminal['result']['confirmed']===7,'distinct forced closure and preserved receipt');
    asr_check(pokelar_as_master_reconcile($pdo,$m,$id,'fixture-m4-close',$close,static fn()=>false)===$terminal,'forced close replay');
    pokelar_as_assert_battle_admission($pdo,$scope,[98501]);
    asr_refuse(fn()=>pokelar_as_assert_battle_admission($pdo,$scope,[98502]),409);
    asr_check(pokelar_as_budget($pdo,$scope,98501,0)['spentUT']===2&&pokelar_as_budget($pdo,$scope,98501,1)['spentUT']===0,'no refund or second debit');
<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\w-]+/maria\.sock$~D',$argv[1]??''))exit(2);
$db=$argv[2]??'';
if(!in_array($db,['pokelar_cam_fresh','pokelar_cam_restore'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
require_once __DIR__.'/../public/api/bootstrap.php';
require_once __DIR__.'/../public/api/schema_migrator.php';
require_once __DIR__.'/../public/api/db_ops.php';
require_once __DIR__.'/../public/api/campaign_activity_sessions.php';
require_once __DIR__.'/../public/api/campaign_activity_records_api.php';
require_once __DIR__.'/../public/api/campaign_device.php';
function asr_check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
function asr_refuse(callable $fn,int $code):void{
    try{$fn();}catch(DomainException $e){asr_check($e->getCode()===$code,'wrong rejection '.$e->getCode().' '.$e->getMessage());return;}
    throw new RuntimeException('Expected rejection '.$code);
}
// CAM_RESTORE is taken before the R04 device migration. Rehearse the
// prerequisite on this disposable socket-only copy, not production.
if(!pokelar_device_ready($pdo))pokelar_device_install($pdo,true);
try{pokelar_as_control_install($pdo);throw new RuntimeException('Unapproved install');}catch(LogicException){}
asr_check(count(pokelar_as_control_install($pdo,true))>=1,'control schema installed');
asr_check(pokelar_as_control_install($pdo,true)===[],'idempotent install');
$pdo->beginTransaction();
try{
    $scope=str_repeat('e',32);$other=str_repeat('f',32);
    $pdo->prepare("INSERT INTO campaign_config(id,campaign_name,data_mode,campaign_hour) VALUES (?,'AS control A','db_only',0),(?,'AS control B','db_only',0)")->execute([$scope,$other]);
    $pdo->prepare("INSERT INTO trainers(id,campaign_id,trnr_code,name,trainer_type,battery_percent) VALUES (98501,?,'AS-R-A','A','PG',10),(98502,?,'AS-R-B','B','PG',10)")->execute([$scope,$scope]);
    $actor=(string)$pdo->query('SELECT id FROM app_users ORDER BY id LIMIT 1')->fetchColumn();
    $m=['role'=>'master','write'=>true,'campaignId'=>$scope,'userId'=>$actor];
    $foreign=$m;$foreign['campaignId']=$other;
    $p=['role'=>'trainer','write'=>true,'campaignId'=>$scope,'trainerId'=>'98501','userId'=>$actor];
    $p2=$p;$p2['trainerId']='98502';
    pokelar_as_set_window($pdo,$m,0,true,'0');
    foreach([98501,98502] as $tid)pokelar_as_set_budget($pdo,$m,$tid,0,8,true,'0');
    $cmd=['day'=>0,'windowRevision'=>'1','budgetRevision'=>'1'];
    $start=static fn()=>['phase'=>'fixture','confirmed'=>7];
    $advance=static fn()=>['status'=>'succeeded','result'=>['confirmed'=>7]];
    $a=pokelar_as_session_start($pdo,$p,'repair','fixture-control-start',$cmd,static fn()=>['costUT'=>2,'requiresDevice'=>true],$start);
    $b=pokelar_as_session_start($pdo,$p2,'pokemon_training','fixture-control-other',$cmd,static fn()=>['costUT'=>2,'requiresDevice'=>false],$start);
    $id=$a['id'];
    pokelar_as_set_window($pdo,$m,0,false,'1');pokelar_as_set_window($pdo,$m,0,true,'2');
    asr_check(pokelar_as_session_read($pdo,$p,$id)['suspended'],'reopen requires explicit authorization');
    asr_refuse(fn()=>pokelar_as_session_advance($pdo,$p,$id,'fixture-reopen-denied',['revision'=>0,'windowRevision'=>'3'],$advance),409);
    $resume=['action'=>'resume','reason'=>'window_or_day','note'=>'Fixture reauthorization','revision'=>0];
    $allow=static fn()=>true;
    asr_refuse(fn()=>pokelar_as_master_reconcile($pdo,$p,$id,'fixture-player-resume',$resume,$allow),403);
    asr_refuse(fn()=>pokelar_as_master_reconcile($pdo,$foreign,$id,'fixture-foreign-resume',$resume,$allow),404);
    $r=pokelar_as_master_reconcile($pdo,$m,$id,'fixture-master-resume',$resume,$allow);
    asr_check($r['result']===$a['result']&&$r['revision']===1&&!pokelar_as_session_read($pdo,$p,$id)['suspended'],'resume same phase');
    asr_check(pokelar_as_master_reconcile($pdo,$m,$id,'fixture-master-resume',$resume,static fn()=>false)===$r,'resume replay before guard');
    $pdo->prepare('UPDATE campaign_config SET campaign_hour=24 WHERE id=?')->execute([$scope]);
    pokelar_as_set_window($pdo,$m,1,true,'0');pokelar_as_set_budget($pdo,$m,98501,1,8,true,'0');
    $resume['revision']=1;
    $r2=pokelar_as_master_reconcile($pdo,$m,$id,'fixture-day-resume',$resume,$allow);
    $view=pokelar_as_session_read($pdo,$p,$id);
    asr_check($view['day']===0&&$view['executionDay']===1&&!$view['suspended'],'original charged day retained');
    asr_check(pokelar_as_budget($pdo,$scope,98501,0)['spentUT']===2&&pokelar_as_budget($pdo,$scope,98501,1)['spentUT']===0,'no new day debit');
    pokelar_device_apply($pdo,$scope,[98501,98502],-10);
    asr_check(pokelar_as_session_read($pdo,$p,$id)['interruption']==='device_zero','M4 latched');
    asr_check(pokelar_as_session_read($pdo,$p2,$b['id'])['interruption']===null,'independent activity not cancelled');
    pokelar_device_apply($pdo,$scope,[98501],10);
    asr_check(pokelar_as_session_read($pdo,$p,$id)['suspended'],'charge does not resume M4');
    $resume['revision']=2;
    asr_refuse(fn()=>pokelar_as_master_reconcile($pdo,$m,$id,'fixture-m4-resume-denied',$resume,$allow),409);
    asr_refuse(fn()=>pokelar_as_session_advance($pdo,$p,$id,'fixture-m4-step-denied',['revision'=>2,'windowRevision'=>'1'],$advance),409);
    $close=['action'=>'force_close','reason'=>'device_zero','note'=>'Fixture canonical cleanup','revision'=>2];
    asr_refuse(fn()=>pokelar_as_master_reconcile($pdo,$m,$id,'fixture-m4-unverified',$close,static fn()=>false),409);
    $terminal=pokelar_as_master_reconcile($pdo,$m,$id,'fixture-m4-close',$close,$allow);
    asr_check($terminal['status']==='failed'&&$terminal['result']['forcedClosure']==='device_zero'&&$terminal['result']['confirmed']===7,'distinct forced closure and preserved receipt');
    asr_check(pokelar_as_master_reconcile($pdo,$m,$id,'fixture-m4-close',$close,static fn()=>false)===$terminal,'forced close replay');
    pokelar_as_assert_battle_admission($pdo,$scope,[98501]);
    asr_refuse(fn()=>pokelar_as_assert_battle_admission($pdo,$scope,[98502]),409);
    asr_check(pokelar_as_budget($pdo,$scope,98501,0)['spentUT']===2&&pokelar_as_budget($pdo,$scope,98501,1)['spentUT']===0,'no refund or second debit');
    echo "R05.1c Master reconciliation, cross-day authorization, M4 latch and forced closure PASS (synthetic domain cleanup)\n";
}finally{$pdo->rollBack();}
    echo "R05.1c Master reconciliation, cross-day authorization, M4 latch and forced closure PASS (synthetic domain cleanup)\n";
}finally{$pdo->rollBack();}
