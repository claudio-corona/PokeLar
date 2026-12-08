<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\w-]+/maria\.sock$~D',$argv[1]??'')||($argv[2]??'')!=='pokelar_cam_fresh')exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_cam_fresh;charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1||$pdo->query('SELECT DATABASE()')->fetchColumn()!=='pokelar_cam_fresh')exit(2);
require __DIR__.'/../public/api/campaign_context.php';
function dcheck(bool $v,string $why):void{if(!$v)throw new RuntimeException($why);}
function ddeny(callable $f,int $status):void{try{$f();}catch(PokelarCamDenied $e){dcheck($e->httpStatus===$status,'Unexpected denial');return;}throw new RuntimeException('Expected CAM denial');}
function claims(int $id,string $name,int $revision=0):array{return ['uid'=>$id,'email'=>$name.'@fixture.test','googleSub'=>'fixture-google-'.$name,'authRevision'=>(string)$revision,'role'=>'master'];}
$pdo->beginTransaction();
try{
    $b=str_repeat('b',32);
    $pdo->prepare("INSERT INTO campaign_config(id,campaign_name,data_mode) VALUES(?,'Fixture B','db_only')")->execute([$b]);
    $pdo->prepare("INSERT INTO trainers(id,trnr_code,name,campaign_id) VALUES(93001,'CAM-OTHER','Fixture B',?)")->execute([$b]);
    $pdo->exec("INSERT INTO app_users(id,email,google_sub,role,status,platform_role) VALUES
        (93001,'platform@fixture.test','fixture-google-platform','trainer','active','admin'),
        (93002,'other@fixture.test','fixture-google-other','trainer','active','standard')");
    $pdo->prepare("INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status,trainer_id) VALUES(?,93002,'trainer','active',93001)")->execute([$b]);
    $pdo->prepare("INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status) VALUES(?,92001,'master','active')")->execute([$b]);
    $pdo->prepare("INSERT INTO items(id,slug,name,is_custom,campaign_id,scope_kind,scope_namespace) VALUES(93001,'cam-other','Fixture other',1,?,'campaign',?)")->execute([$b,'C:'.$b]);
    $pdo->exec("INSERT INTO items(id,slug,name,is_custom,scope_kind,scope_namespace) VALUES(93002,'cam-quarantined','Fixture quarantined',0,'quarantine','Q:93002')");
    $admin=claims(93001,'platform');$player=claims(92002,'player1');$co=claims(92003,'player2');$other=claims(93002,'other');$master=claims(92001,'master',2);
    dcheck(pokelar_cam_platform($pdo,$admin)['platformRole']==='admin','Admin platform');
    ddeny(fn()=>pokelar_cam_platform($pdo,$player),403);
    $as=pokelar_cam_session($pdo,$admin);dcheck($as['campaigns']===[]&&$as['selectedCampaignId']===null,'Admin inherited campaign');
    ddeny(fn()=>pokelar_cam_context($pdo,$admin,'master','0:0:0','master_read'),404);
    $ps=pokelar_cam_session($pdo,$player);dcheck($ps['selectedCampaignId']==='master'&&count($ps['campaigns'])===1,'direct entrance');
    dcheck(pokelar_cam_session($pdo,$master)['selectedCampaignId']===null&&count(pokelar_cam_session($pdo,$master)['campaigns'])===2,'multi selector');
    $ctx=pokelar_cam_context($pdo,$player,'master','0:0:0','read');
    dcheck($ctx['trainerId']==='92001'&&$ctx['role']==='trainer','role from membership, not claims');
    dcheck(pokelar_cam_context($pdo,$co,'master','0:0:0','read')['trainerId']===$ctx['trainerId'],'co-control');
    ddeny(fn()=>pokelar_cam_context($pdo,$player,$b,'0:0:0','read'),404);
    ddeny(fn()=>pokelar_cam_context($pdo,$player,'master','0:0:0','master_read'),403);
    ddeny(fn()=>pokelar_cam_context($pdo,$player,null,'0:0:0','read'),409);
    ddeny(fn()=>pokelar_cam_context($pdo,$player,'master','0:1:0','read'),409);
    dcheck(pokelar_cam_root_exists($pdo,$ctx,'trainers',92001)&&!pokelar_cam_root_exists($pdo,$ctx,'trainers',93001),'root isolation');
    // CAM-C deliberately preserves the legacy flag; this test runs before CAM-D2
    // normalizes it. Runtime must deny the staged inconsistent record.
    dcheck((int)$pdo->query('SELECT is_custom FROM items WHERE id=92002')->fetchColumn()===0,'CAM-C preserved legacy flag');
    dcheck(!pokelar_cam_item_access($pdo,$ctx,92002),'staged inconsistent custom marker denied');
    // Simulate the normalized flag inside this rolled-back transaction. The
    // subsequent cam_scope_schema.php test exercises actual CAM-D2 normalization.
    $pdo->exec('UPDATE items SET is_custom=1 WHERE id=92002');
    dcheck(pokelar_cam_item_access($pdo,$ctx,92001)&&pokelar_cam_item_access($pdo,$ctx,92002)&&!pokelar_cam_item_access($pdo,$ctx,93001)&&!pokelar_cam_item_access($pdo,$ctx,93002),'item namespace isolation');
    $pdo->exec('UPDATE items SET is_custom=0 WHERE id=92002');
    dcheck(!pokelar_cam_item_access($pdo,$ctx,92002),'inconsistent custom marker denied');
    $pdo->exec('UPDATE items SET is_custom=1 WHERE id=92002');
    $pdo->exec('UPDATE items SET is_custom=1 WHERE id=92001');
    dcheck(!pokelar_cam_item_access($pdo,$ctx,92001),'inconsistent official marker denied');
    $pdo->exec('UPDATE items SET is_custom=0 WHERE id=92001');
    $mc=pokelar_cam_context($pdo,$master,'master','2:0:0','master_write',true);
    dcheck(pokelar_cam_item_access($pdo,$mc,92002,true,true)&&!pokelar_cam_item_access($pdo,$mc,92001,true,true),'Master local edits only');
    ddeny(fn()=>pokelar_cam_identity($pdo,['uid'=>92002,'email'=>'player1@fixture.test']),401);
    ddeny(fn()=>pokelar_cam_identity($pdo,claims(92004,'disabled')),403);
    $pdo->exec("UPDATE campaign_memberships SET status='revoked',revision=revision+1 WHERE campaign_id='master' AND user_id=92002");
    ddeny(fn()=>pokelar_cam_context($pdo,$player,'master','0:0:0','read'),404);
    dcheck(pokelar_cam_context($pdo,$co,'master','0:0:0','read')['trainerId']==='92001','revocation affected co-controller');
    $pdo->exec("UPDATE campaign_config SET status='archived',lifecycle_revision=lifecycle_revision+1 WHERE id='master'");
    ddeny(fn()=>pokelar_cam_context($pdo,$co,'master','0:0:0','read'),404);
    dcheck(pokelar_cam_context($pdo,$master,'master','2:0:1','master_read')['campaignStatus']==='archived','archived Master read-only');
    ddeny(fn()=>pokelar_cam_context($pdo,$master,'master','2:0:1','master_write',true),403);
    $pdo->exec("UPDATE app_users SET auth_revision=auth_revision+1 WHERE id=93002");
    ddeny(fn()=>pokelar_cam_identity($pdo,$other),409);
    dcheck(pokelar_cam_context($pdo,claims(93002,'other',1),$b,'1:0:0','read')['trainerId']==='93001','new account revision');
}finally{$pdo->rollBack();}
echo 'CAM-D context: isolated A/B membership, platform separation, co-control/revocation, stale session, archived read-only and catalog scope PASS'.PHP_EOL;
