<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\\w-]+/maria\\.sock$~D',$argv[1]??''))exit(2);
$db=$argv[2]??'';
if(!in_array($db,['pokelar_cam_fresh','pokelar_cam_restore'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
require_once __DIR__.'/../public/api/bootstrap.php';
require_once __DIR__.'/../public/api/db_ops.php';
require_once __DIR__.'/../public/api/campaign_activities.php';
function as_check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
function as_refuse(callable $fn,int $code):void{
    try{$fn();}catch(DomainException $e){as_check($e->getCode()===$code,'wrong rejection '.$e->getCode());return;}
    throw new RuntimeException('Expected rejection '.$code);
}
try{pokelar_as_install($pdo);throw new RuntimeException('Unapproved install');}catch(LogicException){}
as_check(count(pokelar_as_install($pdo,true))>=2,'two tables installed');
as_check(pokelar_as_install($pdo,true)===[],'idempotent install');
as_check(pokelar_as_day_from_hour(null)===null&&pokelar_as_day_from_hour(0)===0&&pokelar_as_day_from_hour('23')===0&&pokelar_as_day_from_hour(24)===1,'day boundaries');
as_refuse(fn()=>pokelar_as_day_from_hour(-1),409);
$pdo->beginTransaction();
try{
    $scope=str_repeat('e',32);$other=str_repeat('f',32);
    $pdo->prepare("INSERT INTO campaign_config(id,campaign_name,data_mode,campaign_hour) VALUES (?,'AS A','db_only',NULL),(?,'AS B','db_only',0)")->execute([$scope,$other]);
    $pdo->prepare("INSERT INTO trainers(id,campaign_id,trnr_code,name,trainer_type) VALUES (98501,?,'AS-A','A','PG'),(98502,?,'AS-B','B','PG'),(98503,?,'AS-C','C','PG')")->execute([$scope,$scope,$other]);
    $actor=(string)$pdo->query('SELECT id FROM app_users ORDER BY id LIMIT 1')->fetchColumn();
    as_check($actor!=='','synthetic actor exists');
    $m=['role'=>'master','write'=>true,'campaignId'=>$scope,'userId'=>$actor];
    $p=['role'=>'trainer','write'=>true,'campaignId'=>$scope,'trainerId'=>'98501','userId'=>$actor];
    as_check(pokelar_as_read_day($pdo,$p)['day']===null,'null clock not day zero');
    as_refuse(fn()=>pokelar_as_set_window($pdo,$m,0,true,'0'),409);
    $pdo->prepare('UPDATE campaign_config SET campaign_hour=0 WHERE id=?')->execute([$scope]);
    $initial=pokelar_as_read_day($pdo,$p);
    as_check($initial['day']===0&&!$initial['available']&&$initial['budget']['remainingUT']===8,'day zero default closed');
    as_check((int)$pdo->query('SELECT COUNT(*) FROM as_trainer_days')->fetchColumn()===0,'read creates no budget');
    as_refuse(fn()=>pokelar_as_read_day($pdo,$p,98502),404);
    as_refuse(fn()=>pokelar_as_set_budget($pdo,$p,98501,0,8,true,'0'),403);
    as_refuse(fn()=>pokelar_as_set_budget($pdo,$m,98503,0,8,true,'0'),404);
    pokelar_as_set_window($pdo,$m,0,true,'0');
    pokelar_as_set_budget($pdo,$m,98501,0,8,true,'0');
    as_check(pokelar_as_read_day($pdo,$p)['available'],'both enable flags');
    as_check(!pokelar_as_read_day($pdo,$m,98502)['available'],'individual independence');
    as_refuse(fn()=>pokelar_as_set_window($pdo,$m,0,false,'0'),409);
    // Simulated pre-existing spend only. Real atomic debits belong to the next slice.
    $pdo->prepare('UPDATE as_trainer_days SET spent_ut=3,revision=revision+1 WHERE campaign_id=? AND trainer_id=98501 AND canonical_day=0')->execute([$scope]);
    as_refuse(fn()=>pokelar_as_set_budget($pdo,$m,98501,0,2,true,'2'),409);
    pokelar_as_set_window($pdo,$m,0,false,'1');
    as_check(!pokelar_as_read_day($pdo,$p)['available'],'closed');
    pokelar_as_set_window($pdo,$m,0,true,'2');
    $day=pokelar_as_read_day($pdo,$p);
    as_check($day['budget']['spentUT']===3&&$day['budget']['remainingUT']===5,'reopen preserves spent');
    pokelar_as_set_budget($pdo,$m,98501,0,10,true,'2');
    as_check(pokelar_as_read_day($pdo,$p)['budget']['remainingUT']===7,'budget not refill');
    as_check(pokelar_as_read_day($pdo,$m,98502)['budget']['remainingUT']===8,'other budget intact');
    as_check((int)pokelar_as_root($pdo,$scope)['campaign_hour']===0,'no clock mutation');
    $pdo->prepare('UPDATE campaign_config SET campaign_hour=24 WHERE id=?')->execute([$scope]);
    $next=pokelar_as_read_day($pdo,$p);
    as_check($next['day']===1&&!$next['available']&&$next['budget']['remainingUT']===8,'new day closed and fresh');
    as_refuse(fn()=>pokelar_as_set_budget($pdo,$m,98501,0,8,true,'3'),409);
    as_check(pokelar_as_budget($pdo,$scope,98501,0)['spentUT']===3,'historical ledger preserved');
    echo "R05.1a window/budget foundation PASS (synthetic spend; no debit or HTTP)\n";
}finally{$pdo->rollBack();}
