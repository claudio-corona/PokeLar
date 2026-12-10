<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli' || !preg_match('~^/tmp/pokelar-r00-backup-[\w-]+/maria\.sock$~D',$argv[1]??'')) exit(2);
$db=$argv[2]??'pokelar_r00_upgrade';
if(!in_array($db,['pokelar_r00_upgrade','pokelar_cam_fresh'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',
    [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if ((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1 || $pdo->query('SELECT DATABASE()')->fetchColumn()!==$db) exit(2);
require __DIR__.'/../public/api/campaign_schema.php';
function cam_check(bool $v,string $why): void { if(!$v)throw new RuntimeException($why); }
function cam_reject(PDO $pdo,string $sql): void {
    try{$pdo->exec($sql);}catch(PDOException $e){if($e->getCode()==='23000')return;throw $e;}
    throw new RuntimeException('Expected constraint rejection');
}
$before=$pdo->query('SELECT id,role,status,trainer_id FROM app_users ORDER BY id')->fetchAll();
$clock=$pdo->query('SELECT id,campaign_hour,campaign_time_revision FROM campaign_config ORDER BY id')->fetchAll();
$first=pokelar_cam_schema_install($pdo);
foreach(['campaign_id','scope_kind','scope_namespace'] as $column)cam_check(!pokelar_cam_schema_col($pdo,'items',$column),'universal catalog must not have scope columns');
cam_check(count($first)>0,'first migration');
cam_check(pokelar_cam_schema_install($pdo)===[],'repeat migration not empty');
cam_check($pdo->query('SELECT id,role,status,trainer_id FROM app_users ORDER BY id')->fetchAll()===$before,'legacy identities changed');
cam_check($pdo->query('SELECT id,campaign_hour,campaign_time_revision FROM campaign_config ORDER BY id')->fetchAll()===$clock,'clock changed');
cam_check((int)$pdo->query("SELECT COUNT(*) FROM app_users WHERE platform_role<>'standard' OR auth_revision<>0")->fetchColumn()===0,'implicit promotion');
cam_check((int)$pdo->query('SELECT COUNT(*) FROM campaign_memberships')->fetchColumn()===0,'implicit membership');
foreach(array_merge(pokelar_cam_direct_tables(),pokelar_cam_mixed_tables()) as $t){
    if(!pokelar_cam_schema_table($pdo,$t))continue;
    cam_check((int)$pdo->query('SELECT COUNT(*) FROM '.pokelar_cam_ident($t).' WHERE campaign_id IS NOT NULL')->fetchColumn()===0,'implicit backfill');
}
foreach(pokelar_cam_mixed_tables() as $t)cam_check((int)$pdo->query('SELECT COUNT(*) FROM '.pokelar_cam_ident($t).' WHERE scope_kind IS NOT NULL')->fetchColumn()===0,'implicit classification');
$pdo->beginTransaction();
try {
    $pdo->exec("INSERT INTO campaign_config(id,campaign_name,data_mode) VALUES ('cam-fixture-a','Fixture A','db_only'),('cam-fixture-b','Fixture B','db_only')");
    $pdo->exec("INSERT INTO trainers(id,trnr_code,name,campaign_id) VALUES(91001,'CAM-A','Fixture A','cam-fixture-a'),(91002,'CAM-B','Fixture B','cam-fixture-b')");
    $pdo->exec("INSERT INTO app_users(id,email,role,status) VALUES(91001,'cam-a@fixture.test','trainer','active'),(91002,'cam-b@fixture.test','trainer','active')");
    $pdo->exec("INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status,trainer_id) VALUES ('cam-fixture-a',91001,'trainer','active',91001),('cam-fixture-a',91002,'trainer','active',91001)");
    cam_check((int)$pdo->query("SELECT COUNT(*) FROM campaign_memberships WHERE trainer_id=91001")->fetchColumn()===2,'co-control rejected');
    cam_reject($pdo,"INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,trainer_id) VALUES('cam-fixture-b',91001,'trainer',91001)");
    cam_reject($pdo,"INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role) VALUES('cam-fixture-a',91001,'master')");
    cam_reject($pdo,"INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role) VALUES('cam-fixture-a',99999,'master')");
    cam_reject($pdo,"UPDATE trainers SET campaign_id='missing-campaign' WHERE id=91002");
    cam_reject($pdo,"DELETE FROM campaign_config WHERE id='cam-fixture-a'");
    cam_reject($pdo,"INSERT INTO campaign_platform_state(id) VALUES(2)");
} finally { $pdo->rollBack(); }
echo 'CAM-B '.$db.': additive schema, rerun, legacy invariants, no implicit promotion/backfill, co-control and FK rejection PASS'.PHP_EOL;
