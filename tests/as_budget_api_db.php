<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\w-]+/maria\.sock$~D',$argv[1]??''))exit(2);
$db=$argv[2]??'';
if(!in_array($db,['pokelar_cam_fresh','pokelar_cam_restore'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
require_once __DIR__.'/../public/api/bootstrap.php';
require_once __DIR__.'/../public/api/db_ops.php';
require_once __DIR__.'/../public/api/campaign_activity_budget_api.php';
function asapi_check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
function asapi_refuse(callable $fn,int $code):void{
    try{$fn();}catch(DomainException $e){asapi_check($e->getCode()===$code,'wrong rejection '.$e->getCode().' '.$e->getMessage());return;}
    throw new RuntimeException('Expected rejection '.$code);
}
$pdo->beginTransaction();
try{
    $scope=str_repeat('e',32);$other=str_repeat('f',32);
    $pdo->prepare("INSERT INTO campaign_config(id,campaign_name,data_mode,campaign_hour) VALUES (?,'AS API A','db_only',NULL),(?,'AS API B','db_only',0)")->execute([$scope,$other]);
    $pdo->prepare("INSERT INTO trainers(id,campaign_id,trnr_code,name,trainer_type) VALUES (98501,?,'AS-API-A','A','PG'),(98502,?,'AS-API-B','B','PG'),(98503,?,'AS-API-C','C','PG'),(98504,?,'AS-API-N','NPC','PNG')")->execute([$scope,$scope,$other,$scope]);
    $actor=(string)$pdo->query('SELECT id FROM app_users ORDER BY id LIMIT 1')->fetchColumn();
    $m=['role'=>'master','write'=>true,'campaignId'=>$scope,'userId'=>$actor];
    $p=['role'=>'trainer','write'=>true,'campaignId'=>$scope,'trainerId'=>'98501','userId'=>$actor];
    $get=fn($ctx,$route)=>pokelar_as_budget_api($pdo,$ctx,'GET',$route);
    $put=fn($ctx,$route,$body)=>pokelar_as_budget_api($pdo,$ctx,'PUT',$route,$body);
    $player='/activities/day';$master='/admin/activities/day';$window='/admin/activities/window';$budgets='/admin/activities/budgets';
    asapi_check(pokelar_as_budget_route('POST','/activities/resolve')===null&&pokelar_as_budget_route('POST','/admin/activities/1/reconcile')===null,'no unfinished writer');
    asapi_check($get($p,$player)['day']===null,'null clock remains null');
    asapi_check($get($m,$master)['day']===null,'Master null clock');
    asapi_refuse(fn()=>$get($p,$master),403);
    asapi_refuse(fn()=>$get($m,$player),403);
    $pdo->prepare('UPDATE campaign_config SET campaign_hour=0 WHERE id=?')->execute([$scope]);
    $d=$get($m,$master);
    asapi_check($d['ready']&&$d['day']===0&&array_column($d['trainers'],'trainerId')===[98501,98502]&&!$d['window']['enabled'],'scope and PG roster');
    asapi_check($get($p,$player)['budget']['remainingUT']===8&&!$get($p,$player)['available'],'default budget');
    $w=['day'=>0,'expectedRevision'=>'0','enabled'=>true];
    $b=$w+['trainerId'=>98501,'totalBudgetUT'=>6];
    asapi_refuse(fn()=>$put($p,$window,$w),403);
    asapi_refuse(fn()=>$put($m,$window,array_replace($w,['enabled'=>1])),400);
    asapi_refuse(fn()=>$put($m,$window,$w+['spentUT'=>0]),400);
    $put($m,$window,$w);
    asapi_refuse(fn()=>$put($m,$window,$w),409);
    asapi_refuse(fn()=>$put($m,$budgets,array_replace($b,['trainerId'=>98503])),404);
    asapi_refuse(fn()=>$put($m,$budgets,array_replace($b,['trainerId'=>98504])),404);
    $put($m,$budgets,$b);
    $d=$get($p,$player);
    asapi_check($d['available']&&$d['budget']['remainingUT']===6&&$d['budget']['spentUT']===0,'configured budget visible');
    asapi_check($get($m,$master)['trainers'][1]['budget']['remainingUT']===8,'other budget intact');
    asapi_refuse(fn()=>$put($m,$budgets,$b),409);
    $pdo->prepare('UPDATE campaign_config SET campaign_hour=24 WHERE id=?')->execute([$scope]);
    asapi_check($get($p,$player)['day']===1&&!$get($p,$player)['available'],'new day stays closed');
    asapi_refuse(fn()=>$put($m,$budgets,array_replace($b,['expectedRevision'=>'1'])),409);
    echo "R05.1c budget API contract, roles, roster, revision and canonical day PASS (service fixture)\n";
}finally{$pdo->rollBack();}
