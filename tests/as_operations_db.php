<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\w-]+/maria\.sock$~D',$argv[1]??''))exit(2);
$db=$argv[2]??'';
if(!in_array($db,['pokelar_cam_fresh','pokelar_cam_restore'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
require_once __DIR__.'/../public/api/bootstrap.php';
require_once __DIR__.'/../public/api/db_ops.php';
require_once __DIR__.'/../public/api/campaign_activity_operations.php';
function aso_check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
function aso_refuse(callable $fn,int $code):void{
    try{$fn();}catch(DomainException $e){aso_check($e->getCode()===$code,'wrong rejection '.$e->getCode());return;}
    throw new RuntimeException('Expected rejection '.$code);
}
try{pokelar_as_operations_install($pdo);throw new RuntimeException('Unapproved install');}catch(LogicException){}
aso_check(count(pokelar_as_operations_install($pdo,true))>=2,'two operation tables installed');
aso_check(pokelar_as_operations_install($pdo,true)===[],'idempotent install');
$pdo->beginTransaction();
try{
    $scope=str_repeat('e',32);$other=str_repeat('f',32);
    $pdo->prepare("INSERT INTO campaign_config(id,campaign_name,data_mode,campaign_hour) VALUES (?,'AS ops A','db_only',0),(?,'AS ops B','db_only',0)")->execute([$scope,$other]);
    $pdo->prepare("INSERT INTO trainers(id,campaign_id,trnr_code,name,trainer_type,pokedollars) VALUES (98501,?,'AS-OP-A','A','PG',100),(98502,?,'AS-OP-B','B','PG',100),(98503,?,'AS-OP-C','C','PG',100)")->execute([$scope,$scope,$other]);
    $actor=(string)$pdo->query('SELECT id FROM app_users ORDER BY id LIMIT 1')->fetchColumn();
    $m=['role'=>'master','write'=>true,'campaignId'=>$scope,'userId'=>$actor];
    $p=['role'=>'trainer','write'=>true,'campaignId'=>$scope,'trainerId'=>'98501','userId'=>$actor];
    $p2=$p;$p2['trainerId']='98502';
    $foreign=$p;$foreign['campaignId']=$other;$foreign['trainerId']='98503';
    pokelar_as_set_window($pdo,$m,0,true,'0');
    pokelar_as_set_budget($pdo,$m,98501,0,8,true,'0');
    pokelar_as_set_budget($pdo,$m,98502,0,8,true,'0');
    $calls=0;
    $prepare=static fn(PDO $db,array $ctx,array $cmd)=>['costUT'=>2];
    // Synthetic stand-in for an atomic canonical domain write, NOT crafting.
    $apply=function(PDO $db,array $ctx,array $plan)use(&$calls):array{
        $calls++;$db->prepare('UPDATE trainers SET pokedollars=pokedollars+1 WHERE campaign_id=? AND id=?')->execute([$ctx['campaignId'],$ctx['trainerId']]);
        return ['status'=>'succeeded','result'=>['fixture'=>1]];
    };
    $spent=fn()=>pokelar_as_budget($pdo,$scope,98501,0)['spentUT'];
    $money=fn()=>(int)$pdo->query('SELECT pokedollars FROM trainers WHERE id=98501')->fetchColumn();
    $cmd=['day'=>0,'windowRevision'=>'1','budgetRevision'=>'1','selection'=>['recipe'=>'fixture','quantity'=>1]];
    $key='fixture-as-success-01';
    $first=pokelar_as_execute_immediate($pdo,$p,'crafting',$key,$cmd,$prepare,$apply);
    aso_check($first['status']==='succeeded'&&$first['costUT']===2&&$spent()===2&&$money()===101&&$calls===1,'one debit + domain write');
    aso_check(pokelar_as_receipt($pdo,$p,$key)===$first,'persistent receipt');
    $reordered=$cmd;$reordered['selection']=['quantity'=>1,'recipe'=>'fixture'];
    aso_check(pokelar_as_execute_immediate($pdo,$p,'crafting',$key,$reordered,$prepare,$apply)===$first&&$calls===1&&$spent()===2,'semantic replay before stale revision');
    $changed=$cmd;$changed['selection']['quantity']=2;
    aso_refuse(fn()=>pokelar_as_execute_immediate($pdo,$p,'crafting',$key,$changed,$prepare,$apply),409);
    aso_check(pokelar_as_receipt($pdo,$p2,$key)===null&&pokelar_as_receipt($pdo,$foreign,$key)===null,'no receipt across trainer or campaign');
    aso_refuse(fn()=>pokelar_as_execute_immediate($pdo,$p2,'crafting',$key,$cmd,$prepare,$apply),409);
    aso_refuse(fn()=>pokelar_as_execute_immediate($pdo,$m,'crafting','fixture-as-master-01',$cmd,$prepare,$apply),403);
    aso_refuse(fn()=>pokelar_as_execute_immediate($pdo,$p,'pokemon_training','fixture-as-train-001',$cmd,$prepare,$apply),403);
    aso_refuse(fn()=>pokelar_as_execute_immediate($pdo,$p,'crafting','fixture-as-stale-001',$cmd,$prepare,$apply),409);
    $cmd['budgetRevision']='2';
    $failed=pokelar_as_execute_immediate($pdo,$p,'foraging','fixture-as-failed-01',$cmd,$prepare,
        static fn()=>['status'=>'failed','result'=>['resources'=>[]]]);
    aso_check($failed['status']==='failed'&&$spent()===4&&$money()===101,'failure pays UT');
    $cmd['budgetRevision']='3';
    $throw=function(PDO $db,array $ctx,array $plan):array{
        $db->prepare('UPDATE trainers SET pokedollars=999 WHERE campaign_id=? AND id=?')->execute([$ctx['campaignId'],$ctx['trainerId']]);
        throw new DomainException('Synthetic downstream failure',422);
    };
    aso_refuse(fn()=>pokelar_as_execute_immediate($pdo,$p,'crafting','fixture-as-rollback1',$cmd,$prepare,$throw),422);
    aso_check($spent()===4&&$money()===101&&pokelar_as_receipt($pdo,$p,'fixture-as-rollback1')===null,'savepoint rollback even if outer caller catches');
    aso_check((int)$pdo->query('SELECT COUNT(*) FROM as_participants WHERE open_trainer_id IS NOT NULL')->fetchColumn()===0,'no stuck participants');
    aso_refuse(fn()=>pokelar_as_execute_immediate($pdo,$p,'crafting','fixture-as-too-costly',$cmd,static fn()=>['costUT'=>5],$apply),409);
    aso_check($calls===1&&$spent()===4,'no RNG or writer on insufficient budget');
    aso_check(pokelar_as_budget($pdo,$scope,98502,0)['remainingUT']===8,'other budget intact');
    pokelar_as_set_window($pdo,$m,0,false,'1');
    $cmd['windowRevision']='2';
    aso_refuse(fn()=>pokelar_as_execute_immediate($pdo,$p,'crafting','fixture-as-closed-01',$cmd,$prepare,$apply),403);
    $pdo->prepare('UPDATE campaign_config SET campaign_hour=24 WHERE id=?')->execute([$scope]);
    aso_check(pokelar_as_receipt($pdo,$p,$key)===$first&&$spent()===4,'receipt after day change');
    aso_check(pokelar_as_read_day($pdo,$p)['budget']['remainingUT']===8,'fresh next day');
    aso_check((int)$pdo->query('SELECT COUNT(*) FROM as_operations')->fetchColumn()===2,'exactly two committed-in-fixture receipts');
    aso_check((int)$pdo->query('SELECT SUM(debit_ut) FROM as_participants')->fetchColumn()===4,'participant debit matches ledger');
    echo "R05.1b immediate ledger, replay, failure debit and savepoint rollback PASS (synthetic domain callback)\n";
}finally{$pdo->rollBack();}
