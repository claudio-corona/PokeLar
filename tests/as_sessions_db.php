<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\w-]+/maria\.sock$~D',$argv[1]??''))exit(2);
$db=$argv[2]??'';
if(!in_array($db,['pokelar_cam_fresh','pokelar_cam_restore'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
require_once __DIR__.'/../public/api/bootstrap.php';
require_once __DIR__.'/../public/api/db_ops.php';
require_once __DIR__.'/../public/api/campaign_activity_sessions.php';
function ass_check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
function ass_refuse(callable $fn,int $code):void{
    try{$fn();}catch(DomainException $e){ass_check($e->getCode()===$code,'wrong rejection '.$e->getCode());return;}
    throw new RuntimeException('Expected rejection '.$code);
}
try{pokelar_as_sessions_install($pdo);throw new RuntimeException('Unapproved install');}catch(LogicException){}
ass_check(count(pokelar_as_sessions_install($pdo,true))>=1,'session schema installed');
ass_check(pokelar_as_sessions_install($pdo,true)===[],'idempotent session install');
$pdo->beginTransaction();
try{
    $scope=str_repeat('e',32);$other=str_repeat('f',32);
    $pdo->prepare("INSERT INTO campaign_config(id,campaign_name,data_mode,campaign_hour) VALUES (?,'AS sessions A','db_only',0),(?,'AS sessions B','db_only',0)")->execute([$scope,$other]);
    $pdo->prepare("INSERT INTO trainers(id,campaign_id,trnr_code,name,trainer_type,pokedollars) VALUES (98501,?,'AS-SES-A','A','PG',100),(98502,?,'AS-SES-B','B','PG',100),(98503,?,'AS-SES-C','C','PG',100)")->execute([$scope,$scope,$other]);
    $actor=(string)$pdo->query('SELECT id FROM app_users ORDER BY id LIMIT 1')->fetchColumn();
    $m=['role'=>'master','write'=>true,'campaignId'=>$scope,'userId'=>$actor];
    $p=['role'=>'trainer','write'=>true,'campaignId'=>$scope,'trainerId'=>'98501','userId'=>$actor];
    $p2=$p;$p2['trainerId']='98502';$foreign=$p;$foreign['campaignId']=$other;$foreign['trainerId']='98503';
    pokelar_as_set_window($pdo,$m,0,true,'0');
    pokelar_as_set_budget($pdo,$m,98501,0,8,true,'0');
    pokelar_as_set_budget($pdo,$m,98502,0,8,true,'0');
    $spent=fn()=>pokelar_as_budget($pdo,$scope,98501,0)['spentUT'];
    $money=fn()=>(int)$pdo->query('SELECT pokedollars FROM trainers WHERE id=98501')->fetchColumn();
    $prepare=static fn()=>['costUT'=>2];
    $startCalls=0;$stepCalls=0;
    $start=function()use(&$startCalls):array{$startCalls++;return ['fixturePhase'=>'pokemon'];};
    // Synthetic outcome and downstream write. Not a real training or repair.
    $progress=function(PDO $db,array $ctx,array $row,array $cmd)use(&$stepCalls):array{
        $stepCalls++;$db->prepare('UPDATE trainers SET pokedollars=pokedollars+1 WHERE campaign_id=? AND id=?')->execute([$ctx['campaignId'],$ctx['trainerId']]);
        return $cmd['revision']===0?['status'=>'started','result'=>['fixturePhase'=>'trainer']]:['status'=>'succeeded','result'=>['fixturePhase'=>'complete']];
    };
    $cmd=['day'=>0,'windowRevision'=>'1','budgetRevision'=>'1','authorization'=>'fixture'];
    $key='fixture-session-start';
    $a=pokelar_as_session_start($pdo,$p,'pokemon_training',$key,$cmd,$prepare,$start);$id=$a['id'];
    ass_check($a['revision']===0&&$spent()===2&&$startCalls===1,'start one debit');
    ass_check(pokelar_as_session_start($pdo,$p,'pokemon_training',$key,$cmd,$prepare,$start)===$a&&$startCalls===1,'start replay');
    ass_check(pokelar_as_session_read($pdo,$p,$id)['result']['fixturePhase']==='pokemon','read persisted phase');
    $changed=$cmd;$changed['authorization']='different';
    ass_refuse(fn()=>pokelar_as_session_start($pdo,$p,'pokemon_training',$key,$changed,$prepare,$start),409);
    $next=$cmd;$next['budgetRevision']='2';
    ass_refuse(fn()=>pokelar_as_session_start($pdo,$p,'repair','fixture-second-start',$next,$prepare,$start),409);
    ass_refuse(fn()=>pokelar_as_execute_immediate($pdo,$p,'crafting','fixture-busy-immediate',$next,$prepare,static fn()=>['status'=>'succeeded','result'=>[]]),409);
    ass_refuse(fn()=>pokelar_as_session_read($pdo,$p2,$id),404);
    ass_refuse(fn()=>pokelar_as_session_read($pdo,$foreign,$id),404);
    $roll=['revision'=>0,'windowRevision'=>'1','input'=>'fixture'];
    $b=pokelar_as_session_advance($pdo,$p,$id,'fixture-phase-one',$roll,$progress);
    ass_check($b['revision']===1&&$b['status']==='started'&&$spent()===2&&$money()===101,'phase no second debit');
    ass_check(pokelar_as_session_advance($pdo,$p,$id,'fixture-phase-one',$roll,$progress)===$b&&$stepCalls===1,'phase replay');
    ass_refuse(fn()=>pokelar_as_session_advance($pdo,$p,$id,'fixture-stale-phase',$roll,$progress),409);
    $alter=$roll;$alter['input']='altered';
    ass_refuse(fn()=>pokelar_as_session_advance($pdo,$p,$id,'fixture-phase-one',$alter,$progress),409);
    pokelar_as_set_window($pdo,$m,0,false,'1');
    ass_check(pokelar_as_session_read($pdo,$p,$id)['suspended'],'closed window suspends');
    $roll['revision']=1;$roll['windowRevision']='2';
    ass_refuse(fn()=>pokelar_as_session_advance($pdo,$p,$id,'fixture-closed-phase',$roll,$progress),403);
    pokelar_as_set_window($pdo,$m,0,true,'2');$roll['windowRevision']='3';
    $bad=function(PDO $db,array $ctx):array{
        $db->prepare('UPDATE trainers SET pokedollars=999 WHERE campaign_id=? AND id=?')->execute([$ctx['campaignId'],$ctx['trainerId']]);
        throw new DomainException('Synthetic downstream error',422);
    };
    ass_refuse(fn()=>pokelar_as_session_advance($pdo,$p,$id,'fixture-fault-phase',$roll,$bad),422);
    ass_check($money()===101&&$spent()===2&&pokelar_as_session_read($pdo,$p,$id)['revision']===1,'rollback preserves previous step');
    $done=pokelar_as_session_advance($pdo,$p,$id,'fixture-finish-phase',$roll,$progress);
    ass_check($done['status']==='succeeded'&&$done['revision']===2&&$spent()===2&&$money()===102,'finish atomic without another debit');
    ass_check(pokelar_as_session_advance($pdo,$p,$id,'fixture-finish-phase',$roll,$progress)===$done&&$stepCalls===2,'finish replay');
    ass_check(pokelar_as_session_start($pdo,$p,'pokemon_training',$key,$cmd,$prepare,$start)===$a,'immutable start receipt after finish');
    ass_refuse(fn()=>pokelar_as_session_advance($pdo,$p,$id,'fixture-extra-phase',$roll,$progress),409);
    $next['windowRevision']='3';
    $r=pokelar_as_session_start($pdo,$p,'repair','fixture-repair-start',$next,$prepare,$start);
    $failure=pokelar_as_session_advance($pdo,$p,$r['id'],'fixture-repair-fail',['revision'=>0,'windowRevision'=>'3'],static fn()=>['status'=>'failed','result'=>[]]);
    ass_check($failure['status']==='failed'&&$spent()===4,'failure retains debit and frees slot');
    $next['budgetRevision']='3';
    $open=pokelar_as_session_start($pdo,$p,'repair','fixture-repair-open',$next,$prepare,$start);
    $pdo->prepare('UPDATE campaign_config SET campaign_hour=24 WHERE id=?')->execute([$scope]);
    ass_check(pokelar_as_session_read($pdo,$p,$open['id'])['suspended']&&$spent()===6,'day change suspends without refund');
    ass_refuse(fn()=>pokelar_as_session_advance($pdo,$p,$open['id'],'fixture-next-day-step',['revision'=>0,'windowRevision'=>'3'],$progress),409);
    ass_check((int)$pdo->query('SELECT COUNT(*) FROM as_participants WHERE open_trainer_id IS NOT NULL')->fetchColumn()===1,'suspended slot retained');
    ass_check(pokelar_as_session_start($pdo,$p,'pokemon_training',$key,$cmd,$prepare,$start)===$a,'historical start receipt after day change');
    echo "R05.1b persistent sessions start/step/finish replay, suspension and rollback PASS (synthetic adapters)\n";
}finally{$pdo->rollBack();}
