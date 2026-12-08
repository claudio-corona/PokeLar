<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\w-]+/maria\.sock$~D',$argv[1]??'')||($argv[2]??'')!=='pokelar_cam_fresh')exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_cam_fresh;charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1||$pdo->query('SELECT DATABASE()')->fetchColumn()!=='pokelar_cam_fresh')exit(2);
require __DIR__.'/../public/api/campaign_admin.php';
function echeck(bool $v,string $why):void{if(!$v)throw new RuntimeException($why);}
function edeny(callable $f,string $reason):void{try{$f();}catch(PokelarCamDenied $e){echeck($e->reason===$reason,'Unexpected denial '.$e->reason.' expected '.$reason);return;}throw new RuntimeException('Expected denial '.$reason);}
function eclaims(int $id,string $name,int $rev=0):array{return ['uid'=>$id,'email'=>$name.'@fixture.test','googleSub'=>'fixture-google-'.$name,'authRevision'=>(string)$rev];}
$pdo->exec("INSERT INTO app_users(id,email,google_sub,role,status,platform_role) VALUES
(95001,'admin@fixture.test','fixture-google-admin','trainer','active','admin'),
(95002,'new-master@fixture.test','fixture-google-new-master','trainer','active','standard'),
(95003,'new-player@fixture.test','fixture-google-new-player','trainer','active','standard')");
$admin=eclaims(95001,'admin');$master=eclaims(92001,'master',2);$player=eclaims(92002,'player1');$co=eclaims(92003,'player2');$new=eclaims(95003,'new-player');
$meta=pokelar_cam_platform_campaigns($pdo,$admin);
echeck(count($meta)===1&&array_keys($meta[0])===['id','campaign_name','status','lifecycle_revision','active_memberships','active_masters'],'platform metadata only');
echeck((int)$meta[0]['active_memberships']===3&&(int)$meta[0]['active_masters']===1,'initial active membership and operational Master counts');
edeny(fn()=>pokelar_cam_platform_campaigns($pdo,$master),'PLATFORM_ADMIN_REQUIRED');
edeny(fn()=>pokelar_cam_set_master($pdo,$admin,'master','92001','0',false),'LAST_MASTER');
edeny(fn()=>pokelar_cam_set_master($pdo,$admin,'master','92002','0',true),'ROLE_REPLACEMENT_REQUIRED');
pokelar_cam_set_master($pdo,$admin,'master','95002',null,true);
$meta=pokelar_cam_platform_campaigns($pdo,$admin);
echeck((int)$meta[0]['active_memberships']===4&&(int)$meta[0]['active_masters']===2,'new Master reflected in metadata');
echeck(pokelar_cam_session($pdo,eclaims(95002,'new-master'))['campaigns'][0]['role']==='master','new master access');
edeny(fn()=>pokelar_cam_set_master($pdo,$admin,'master','95002',null,true),'MEMBERSHIP_STALE');
edeny(fn()=>pokelar_cam_set_player($pdo,$master,'master','2:0:0','95002','0',null,'revoked'),'MASTER_MANAGED_BY_PLATFORM');
edeny(fn()=>pokelar_cam_set_player($pdo,$master,'master','2:0:0','95003',null,'123456','active'),'PG_NOT_AVAILABLE');
pokelar_cam_set_player($pdo,$master,'master','2:0:0','95003',null,'92001','pending');
echeck(pokelar_cam_session($pdo,$new)['campaigns']===[],'pending access');
pokelar_cam_set_player($pdo,$master,'master','2:0:0','95003','0','92001','active');
echeck(pokelar_cam_context($pdo,$new,'master','0:1:0','read')['trainerId']==='92001','co-control assignment');
pokelar_cam_set_player($pdo,$master,'master','2:0:0','92002','0',null,'revoked');
edeny(fn()=>pokelar_cam_context($pdo,$player,'master','0:0:0','read'),'CAMPAIGN_NOT_AVAILABLE');
echeck(pokelar_cam_context($pdo,$co,'master','0:0:0','read')['trainerId']==='92001','co-control unaffected');
edeny(fn()=>pokelar_cam_set_account($pdo,$admin,'95001','0','disabled','admin'),'LAST_ADMIN');
pokelar_cam_set_master($pdo,$admin,'master','95002','0',false);
pokelar_cam_set_account($pdo,$admin,'92001','2','disabled','standard');
echeck((int)pokelar_cam_platform_campaigns($pdo,$admin)[0]['active_masters']===0,'disabled Master excluded from operational count');
edeny(fn()=>pokelar_cam_context($pdo,$co,'master','0:0:0','read'),'CAMPAIGN_NO_MASTER');
pokelar_cam_set_master($pdo,$admin,'master','95002','1',true);
echeck(pokelar_cam_context($pdo,$co,'master','0:0:0','read')['role']==='trainer','master replacement restores access');
$pdo->exec("INSERT INTO battle_encounters(id,name,status,state_json,campaign_id) VALUES(95001,'Fixture running','active','{}','master')");
edeny(fn()=>pokelar_cam_campaign_lifecycle($pdo,$admin,'master','0','archived'),'BATTLE_IN_PROGRESS');
$pdo->exec("DELETE FROM battle_encounters WHERE id=95001");
pokelar_cam_campaign_lifecycle($pdo,$admin,'master','0','archived');
edeny(fn()=>pokelar_cam_context($pdo,$co,'master','0:0:0','read'),'CAMPAIGN_NOT_AVAILABLE');
echeck(pokelar_cam_context($pdo,eclaims(95002,'new-master'),'master','0:2:1','master_read')['campaignStatus']==='archived','archived master');
edeny(fn()=>pokelar_cam_campaign_lifecycle($pdo,$admin,'master','0','active'),'LIFECYCLE_STALE');
pokelar_cam_campaign_lifecycle($pdo,$admin,'master','1','active');
echeck(pokelar_cam_context($pdo,$co,'master','0:0:2','read')['role']==='trainer','reopened');
foreach(['create','purge','copy_model'] as $op)edeny(fn()=>pokelar_cam_platform_mutation_gate($pdo,$admin,$op),'CAMPAIGN_ACTIVATION_GATE');
echeck((int)$pdo->query("SELECT COUNT(*) FROM operation_logs WHERE action LIKE 'cam.%' AND scope_kind IN ('global','campaign')")->fetchColumn()>=8,'audit missing');
echo 'CAM-E services: platform metadata, master appointment, last master/admin guard, pending/co-control, revocation, lifecycle and closed creation/purge/copy gates PASS'.PHP_EOL;
