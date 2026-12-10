<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\w-]+/maria\.sock$~D',$argv[1]??''))exit(2);
$db=$argv[2]??'';
if(!in_array($db,['pokelar_cam_fresh','pokelar_cam_restore'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
require_once __DIR__.'/../public/api/bootstrap.php';
require_once __DIR__.'/../public/api/db_ops.php';
require_once __DIR__.'/../public/api/campaign_activity_collaboration.php';
require_once __DIR__.'/../public/api/campaign_activity_records_api.php';
function asc_check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
function asc_refuse(callable $fn,int $code):void{
    try{$fn();}catch(DomainException $e){asc_check($e->getCode()===$code,'wrong rejection '.$e->getCode().' '.$e->getMessage());return;}
    throw new RuntimeException('Expected rejection '.$code);
}
try{pokelar_as_collaboration_install($pdo);throw new RuntimeException('Unapproved install');}catch(LogicException){}
asc_check(count(pokelar_as_collaboration_install($pdo,true))>=1,'collaboration schema installed');
asc_check(pokelar_as_collaboration_install($pdo,true)===[],'idempotent install');
$pdo->beginTransaction();
try{
    $scope=str_repeat('e',32);
    $pdo->prepare("INSERT INTO campaign_config(id,campaign_name,data_mode,campaign_hour) VALUES (?,'AS collaboration','db_only',0)")->execute([$scope]);
    $pdo->prepare("INSERT INTO trainers(id,campaign_id,trnr_code,name,trainer_type,pokedollars) VALUES (98501,?,'AS-COL-A','A','PG',100),(98502,?,'AS-COL-B','B','PG',100),(98503,?,'AS-COL-C','C','PG',100)")->execute([$scope,$scope,$scope]);
    $pdo->exec("INSERT INTO app_users(id,email,google_sub,role,status,platform_role) VALUES
        (98501,'as-col-a@fixture.invalid','as-col-a','trainer','active','standard'),
        (98502,'as-col-b@fixture.invalid','as-col-b','trainer','active','standard'),
        (98503,'as-col-c@fixture.invalid','as-col-c','trainer','active','standard'),
        (98504,'as-col-m@fixture.invalid','as-col-m','master','active','standard')");
    $pdo->prepare("INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status,trainer_id) VALUES (? ,98501,'trainer','active',98501),(?,98502,'trainer','active',98502),(?,98503,'trainer','active',98503),(?,98504,'master','active',NULL)")->execute([$scope,$scope,$scope,$scope]);
    $pdo->prepare("INSERT INTO locations(id,campaign_id,slug,name,is_published,is_secret) VALUES(98501,?,'as-col-room','Room',1,0),(98502,?,'as-col-other','Other',1,0)")->execute([$scope,$scope]);
    $pdo->prepare("INSERT INTO location_positions(campaign_id,public_key,trainer_id,location_id) VALUES (?,'00000000-0000-4000-8000-000000098501',98501,98501),(?,'00000000-0000-4000-8000-000000098502',98502,98501),(?,'00000000-0000-4000-8000-000000098503',98503,98502)")->execute([$scope,$scope,$scope]);
    $ctx=function(int $id,string $name,string $cap)use($pdo,$scope):array{
        return pokelar_cam_context($pdo,['uid'=>$id,'email'=>'as-col-'.$name.'@fixture.invalid','googleSub'=>'as-col-'.$name,'authRevision'=>'0'],$scope,'0:0:0',$cap,true);
    };
    $p=$ctx(98501,'a','trainer_write');$helper=$ctx(98502,'b','trainer_write');$third=$ctx(98503,'c','trainer_write');$m=$ctx(98504,'m','master_write');
    pokelar_as_set_window($pdo,$m,0,true,'0');
    foreach([98501,98502,98503] as $id)pokelar_as_set_budget($pdo,$m,$id,0,8,true,'0');
    $spent=fn($id)=>pokelar_as_budget($pdo,$scope,$id,0)['spentUT'];
    $money=fn($id)=>(int)$pdo->query('SELECT pokedollars FROM trainers WHERE id='.(int)$id)->fetchColumn();
    $cmd=['day'=>0,'windowRevision'=>'1','budgetRevision'=>'1','selection'=>'fixture'];
    $inv=pokelar_as_collab_invite($pdo,$p,'crafting','fixture-invite-0001',98502,2,$cmd);$id=$inv['id'];
    asc_check($inv['status']==='pending'&&$spent(98501)===0&&$spent(98502)===0,'invitation free');
    asc_check(pokelar_as_collab_invite($pdo,$p,'crafting','fixture-invite-0001',98502,2,$cmd)===$inv,'invite replay');
    asc_refuse(fn()=>pokelar_as_collab_invite($pdo,$p,'crafting','fixture-invite-self',98501,2,$cmd),400);
    asc_refuse(fn()=>pokelar_as_collab_invite($pdo,$p,'crafting','fixture-invite-away',98503,2,$cmd),409);
    asc_refuse(fn()=>pokelar_as_collab_decide($pdo,$third,$id,true),404);
    $calls=0;
    $prepare=function(PDO $db,array $context,array $input,int $bonus,int $helperId):array{
        asc_check($bonus===1&&$helperId===98502,'one authorized helper die');
        return ['costUT'=>2];
    };
    $apply=function(PDO $db,array $context,array $plan,int $bonus,int $helperId)use(&$calls):array{
        $calls++;asc_check($bonus===1&&$helperId===98502,'helper bonus at resolve');
        $db->prepare('UPDATE trainers SET pokedollars=pokedollars+1 WHERE campaign_id=? AND id=?')->execute([$context['campaignId'],$context['trainerId']]);
        return ['status'=>'succeeded','result'=>['fixture'=>1]];
    };
    asc_refuse(fn()=>pokelar_as_execute_cooperative($pdo,$p,'crafting','fixture-col-pending',$id,$cmd,$prepare,$apply),409);
    $accepted=pokelar_as_collab_decide($pdo,$helper,$id,true);
    asc_check($accepted['status']==='accepted'&&$spent(98501)===0&&$spent(98502)===0,'consent free');
    asc_check(pokelar_as_collab_decide($pdo,$helper,$id,true)===$accepted,'consent replay');
    $pdo->prepare('UPDATE location_positions SET location_id=98502 WHERE campaign_id=? AND trainer_id=98502')->execute([$scope]);
    asc_refuse(fn()=>pokelar_as_execute_cooperative($pdo,$p,'crafting','fixture-col-moved',$id,$cmd,$prepare,$apply),409);
    $pdo->prepare('UPDATE location_positions SET location_id=98501 WHERE campaign_id=? AND trainer_id=98502')->execute([$scope]);
    $pdo->prepare("UPDATE campaign_memberships SET revision=1 WHERE campaign_id=? AND user_id=98502")->execute([$scope]);
    asc_refuse(fn()=>pokelar_as_execute_cooperative($pdo,$p,'crafting','fixture-col-revoked',$id,$cmd,$prepare,$apply),409);
    $pdo->prepare("UPDATE campaign_memberships SET revision=0 WHERE campaign_id=? AND user_id=98502")->execute([$scope]);
    $fault=function(PDO $db,array $context):array{
        $db->prepare('UPDATE trainers SET pokedollars=999 WHERE campaign_id=? AND id=?')->execute([$context['campaignId'],$context['trainerId']]);
        throw new DomainException('Synthetic downstream failure',422);
    };
    asc_refuse(fn()=>pokelar_as_execute_cooperative($pdo,$p,'crafting','fixture-col-fault',$id,$cmd,$prepare,$fault),422);
    asc_check($spent(98501)===0&&$spent(98502)===0&&$money(98501)===100&&pokelar_as_collab_row($pdo,$scope,$id)['status']==='accepted','rollback both budgets and consent');
    $receipt=pokelar_as_execute_cooperative($pdo,$p,'crafting','fixture-col-success',$id,$cmd,$prepare,$apply);
    asc_check($receipt['status']==='succeeded'&&$calls===1&&$spent(98501)===2&&$spent(98502)===2&&$money(98501)===101&&$money(98502)===100,'one result, both full costs');
    asc_check(pokelar_as_execute_cooperative($pdo,$p,'crafting','fixture-col-success',$id,$cmd,$prepare,$apply)===$receipt&&$calls===1,'same receipt no duplicate cost');
    asc_refuse(fn()=>pokelar_as_collab_cancel($pdo,$p,$id),409);
    asc_refuse(fn()=>pokelar_as_collab_decide($pdo,$helper,$id,false),409);
    $cmd['budgetRevision']='2';
    $declined=pokelar_as_collab_invite($pdo,$p,'foraging','fixture-invite-0002',98502,2,$cmd);
    pokelar_as_collab_decide($pdo,$helper,$declined['id'],false);
    asc_refuse(fn()=>pokelar_as_execute_cooperative($pdo,$p,'foraging','fixture-col-declined',$declined['id'],$cmd,$prepare,$apply),409);
    $inv2=pokelar_as_collab_invite($pdo,$p,'foraging','fixture-invite-0003',98502,2,$cmd);
    pokelar_as_collab_decide($pdo,$helper,$inv2['id'],true);
    $failed=pokelar_as_execute_cooperative($pdo,$p,'foraging','fixture-col-failed',$inv2['id'],$cmd,$prepare,static fn()=>['status'=>'failed','result'=>['resources'=>[]]]);
    asc_check($failed['status']==='failed'&&$spent(98501)===4&&$spent(98502)===4,'failure costs both');
    asc_check((int)$pdo->query('SELECT COUNT(*) FROM as_participants WHERE open_trainer_id IS NOT NULL')->fetchColumn()===0,'slots released');
    asc_check((int)$pdo->query("SELECT COUNT(*) FROM as_participants WHERE participation_role='helper'")->fetchColumn()===2,'one helper per operation');
    asc_check((int)$pdo->query('SELECT SUM(debit_ut) FROM as_participants')->fetchColumn()===8,'ledger matches participant costs');
    $history=fn($ctx)=>pokelar_as_records_api($pdo,$ctx,'GET',($ctx['role']==='master'?'/admin':'').'/activities/history');
    $invites=fn($ctx)=>pokelar_as_records_api($pdo,$ctx,'GET',($ctx['role']==='master'?'/admin':'').'/activities/invites');
    $helperHistory=$history($helper);
    asc_check(count($helperHistory['rows'])===2&&$helperHistory['rows'][0]['costUT']===2&&$helperHistory['rows'][0]['participants'][0]['role']==='helper','helper own debit');
    asc_check(count($history($m)['rows'][0]['participants'])===2&&$history($m)['rows'][0]['costUT']===4,'Master dual debit');
    asc_check($history($third)['rows']===[]&&$invites($third)['rows']===[],'unrelated PG denied history and inbox');
    asc_check(count($invites($helper)['rows'])===3&&$invites($helper)['rows'][0]['direction']==='incoming'&&$invites($p)['rows'][0]['direction']==='outgoing','participant inboxes');
    asc_check(!str_contains(json_encode($invites($helper),JSON_THROW_ON_ERROR),'payload_hash')&&!str_contains(json_encode($invites($helper),JSON_THROW_ON_ERROR),'fixture-invite'),'no request credentials');
    echo "R05.1c collaboration history and inbox scope PASS\n";
    echo "R05.1c collaboration consent, single output, full dual debit, replay and rollback PASS (synthetic CF adapters)\n";
}finally{$pdo->rollBack();}
