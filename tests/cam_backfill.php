<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\w-]+/maria\.sock$~D',$argv[1]??'')||($argv[2]??'')!=='pokelar_cam_fresh')exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_cam_fresh;charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1||$pdo->query('SELECT DATABASE()')->fetchColumn()!=='pokelar_cam_fresh')exit(2);
require __DIR__.'/../public/api/campaign_backfill.php';
function ccheck(bool $v,string $why): void{if(!$v)throw new RuntimeException($why);}
function creject(callable $f): void{try{$f();}catch(RuntimeException $e){return;}throw new RuntimeException('Expected CAM rejection');}
$pdo->exec("INSERT IGNORE INTO campaign_config(id,campaign_name,data_mode) VALUES('master','Synthetic legacy','db_only')");
$pdo->exec("INSERT INTO trainers(id,trnr_code,name,pokedollars) VALUES(92001,'CAM-LEGACY','Fixture trainer',123)");
$pdo->exec("INSERT INTO app_users(id,email,google_sub,role,status,trainer_id) VALUES
(92001,'master@fixture.test','fixture-google-master','master','active',NULL),
(92002,'player1@fixture.test','fixture-google-player1','trainer','active',92001),
(92003,'player2@fixture.test','fixture-google-player2','trainer','active',92001),
(92004,'disabled@fixture.test','fixture-google-disabled','trainer','disabled',92001),
(92005,'unassigned@fixture.test','fixture-google-unassigned','trainer','active',NULL)");
$pdo->exec("INSERT INTO trainer_pokemon(id,trainer_id,name,hp_current,will_current,training_points) VALUES(92001,NULL,'Fixture ownerless',2,1,7)");
$pdo->exec("INSERT INTO items(id,slug,name,is_custom) VALUES(92001,'cam-fixture-official','Fixture official',0),(92002,'cam-fixture-local','Fixture local',0),(92003,'cam-fixture-unknown','Fixture unknown',1)");
$pdo->exec("INSERT INTO media_assets(id,asset_type,original_filename,mime_type,storage_path) VALUES(92001,'location_image','fixture.png','image/png','locations/fixture.png')");
$pdo->exec("INSERT INTO operation_logs(id,action,entity_type) VALUES(92001,'fixture','fixture')");
function fingerprint(PDO $pdo,string $table,int $id):string{
    $q=$pdo->prepare('SELECT * FROM '.pokelar_cam_ident($table).' WHERE id=?');$q->execute([$id]);return pokelar_cam_legacy_fingerprint($q->fetch(PDO::FETCH_ASSOC));
}
$m=['items'=>[92001=>['scope'=>'official','fingerprint'=>fingerprint($pdo,'items',92001)],92002=>['scope'=>'campaign','fingerprint'=>fingerprint($pdo,'items',92002)]]];
$old=$pdo->query('SELECT id,role,status,trainer_id FROM app_users ORDER BY id')->fetchAll();
$fp=fingerprint($pdo,'items',92002);
$bad=$m;$bad['items'][92001]['fingerprint']=str_repeat('0',64);
creject(fn()=>pokelar_cam_backfill_legacy($pdo,$bad,false));
ccheck((int)$pdo->query('SELECT COUNT(*) FROM campaign_memberships')->fetchColumn()===0,'failed backfill persisted');
ccheck($pdo->query('SELECT campaign_id FROM trainers WHERE id=92001')->fetchColumn()===null,'failed backfill scope persisted');
$dry=pokelar_cam_backfill_legacy($pdo,$m,true);
ccheck($dry['cutover_blocked']&&$dry['quarantined']>=3,'quarantine summary');
ccheck((int)$pdo->query('SELECT COUNT(*) FROM campaign_memberships')->fetchColumn()===0,'dry-run persisted');
$r=pokelar_cam_backfill_legacy($pdo,$m,false);
ccheck(!$r['repeat']&&$r['pending_unassigned']===1,'first backfill');
ccheck($pdo->query('SELECT id,role,status,trainer_id FROM app_users ORDER BY id')->fetchAll()===$old,'legacy users changed');
ccheck($pdo->query('SELECT campaign_id FROM trainer_pokemon WHERE id=92001')->fetchColumn()==='master','ownerless specimen');
ccheck((int)$pdo->query("SELECT COUNT(*) FROM campaign_memberships WHERE campaign_id='master' AND trainer_id=92001 AND status='active'")->fetchColumn()===2,'co-control migration');
ccheck($pdo->query("SELECT status FROM campaign_memberships WHERE user_id=92004")->fetchColumn()==='disabled','disabled account promoted');
ccheck($pdo->query("SELECT status FROM campaign_memberships WHERE user_id=92005")->fetchColumn()==='pending','unassigned account granted game access');
ccheck($pdo->query('SELECT scope_namespace FROM items WHERE id=92001')->fetchColumn()==='G','official classification');
ccheck($pdo->query('SELECT scope_namespace FROM items WHERE id=92002')->fetchColumn()==='C:master','local classification');
ccheck($pdo->query('SELECT scope_kind FROM items WHERE id=92003')->fetchColumn()==='quarantine','ambiguous item leaked');
ccheck($pdo->query('SELECT scope_kind FROM media_assets WHERE id=92001')->fetchColumn()==='quarantine','ambiguous media leaked');
ccheck($pdo->query('SELECT scope_kind FROM operation_logs WHERE id=92001')->fetchColumn()==='quarantine','ambiguous log leaked');
ccheck(fingerprint($pdo,'items',92002)===$fp,'classification changed legacy item');
ccheck(pokelar_cam_backfill_legacy($pdo,[],false)['repeat'],'rerun failed');
$review=['items'=>[92003=>['scope'=>'campaign','fingerprint'=>fingerprint($pdo,'items',92003)]]];
pokelar_cam_backfill_legacy($pdo,$review,false);
ccheck($pdo->query('SELECT scope_namespace FROM items WHERE id=92003')->fetchColumn()==='C:master','explicit quarantine review');
creject(fn()=>pokelar_cam_bootstrap_admin($pdo,'disabled@fixture.test','fixture-google-disabled'));
creject(fn()=>pokelar_cam_bootstrap_admin($pdo,'master@fixture.test','wrong-sub'));
ccheck(pokelar_cam_bootstrap_admin($pdo,'master@fixture.test','fixture-google-master'),'bootstrap');
ccheck((int)$pdo->query("SELECT COUNT(*) FROM app_users WHERE platform_role='admin'")->fetchColumn()===1,'admin count');
$pdo->exec("UPDATE app_users SET platform_role='standard',auth_revision=auth_revision+1 WHERE id=92001");
ccheck(!pokelar_cam_bootstrap_admin($pdo,'master@fixture.test','fixture-google-master'),'bootstrap repeated');
ccheck((int)$pdo->query("SELECT COUNT(*) FROM app_users WHERE platform_role='admin'")->fetchColumn()===0,'admin re-promoted');
echo 'CAM-C: synthetic dry-run/rollback, explicit classification/quarantine, legacy IDs/roles, ownerless/co-control, one-time Admin bootstrap PASS'.PHP_EOL;
