<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\w-]+/maria\.sock$~D',$argv[1]??'')||($argv[2]??'')!=='pokelar_cam_fresh')exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_cam_fresh;charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1||$pdo->query('SELECT DATABASE()')->fetchColumn()!=='pokelar_cam_fresh')exit(2);
require __DIR__.'/../public/api/campaign_scope_schema.php';
function scheck(bool $v,string $why):void{if(!$v)throw new RuntimeException($why);}
function sreject(PDO $pdo,string $sql,array $args=[]):void{
    try{$pdo->prepare($sql)->execute($args);}catch(PDOException $e){if(in_array((int)($e->errorInfo[1]??0),[1062,1452,4025,3819],true))return;throw $e;}
    throw new RuntimeException('Expected scoped schema rejection');
}
$pdo->exec("INSERT INTO archive_folders(label,visibility,campaign_id) VALUES('CAM shared folder','restricted','master')");
$pdo->exec("INSERT INTO archive_folder_assignments(folder_label,trainer_id) VALUES('CAM shared folder',92001)");
$before=pokelar_cam_scope_review($pdo);
scheck(!array_filter($before), 'pre-cutover scope review: '.implode(',',array_keys(array_filter($before))));
$first=pokelar_cam_finalize_schema($pdo,true);
scheck(count($first)>0,'expected scoped schema delta');
scheck(pokelar_cam_finalize_schema($pdo,true)===[],'cutover rerun changed DDL');
scheck($pdo->query("SELECT campaign_id FROM archive_folder_assignments WHERE trainer_id=92001 AND folder_label='CAM shared folder'")->fetchColumn()==='master','archive grant lost');
scheck((int)$pdo->query("SELECT is_custom FROM items WHERE id=92002")->fetchColumn()===0,'original custom flag preserved');
$pdo->beginTransaction();
try{
    $b=str_repeat('c',32);
    $pdo->prepare("INSERT INTO campaign_config(id,campaign_name,data_mode) VALUES(?,'Fixture C','db_only')")->execute([$b]);
    $pdo->prepare("INSERT INTO trainers(id,trnr_code,name,campaign_id) VALUES(94001,'CAM-LEGACY','Fixture B',?)")->execute([$b]);
    $pdo->exec("INSERT INTO items(id,slug,name,is_custom) VALUES(94001,'cam-fixture-shared-b','Shared fixture',1)");
    $pdo->prepare("INSERT INTO archive_folders(label,visibility,campaign_id) VALUES('CAM shared folder','restricted',?)")->execute([$b]);
    $pdo->prepare("INSERT INTO archive_folder_assignments(campaign_id,folder_label,trainer_id) VALUES(?,'CAM shared folder',94001)")->execute([$b]);
    sreject($pdo,"INSERT INTO trainers(trnr_code,name,campaign_id) VALUES('CAM-LEGACY','Duplicate',?)",[$b]);
    sreject($pdo,"INSERT INTO trainer_pokemon(trainer_id,name,campaign_id) VALUES(92001,'Cross-scope',?)",[$b]);
    sreject($pdo,"INSERT INTO archive_folder_assignments(campaign_id,folder_label,trainer_id) VALUES(?,'CAM shared folder',92001)",[$b]);
    sreject($pdo,"INSERT INTO items(slug,name,is_custom) VALUES('cam-fixture-local','Duplicate global slug',1)");
    $pdo->exec("INSERT INTO trainer_inventory(trainer_id,item_id,section,slot_index,item_name,quantity) VALUES(92001,94001,'BORSA',1,'Shared fixture',1),(94001,94001,'BORSA',1,'Shared fixture',1)");
    $pdo->prepare("INSERT INTO trainer_pokemon(trainer_id,name,campaign_id) VALUES(NULL,'Ownerless B',?)")->execute([$b]);
    scheck(!array_filter(pokelar_cam_scope_review($pdo)),'unexpected cross-link after valid fixture inserts');
    // A derived table without denormalized scope needs the server guard:
    // inject one deliberate mismatch and ensure the review detects it.
    $pdo->exec("INSERT INTO battle_encounters(id,name,status,state_json,campaign_id) VALUES(94001,'Fixture battle','draft','{}','master')");
    $pdo->exec("INSERT INTO battle_memberships(battle_id,trainer_id) VALUES(94001,94001)");
    scheck(pokelar_cam_scope_review($pdo)['battle_membership']===1,'derived cross-link missed');
}finally{$pdo->rollBack();}
echo 'CAM-D2: scope review, scoped unique keys, composite folder/owner FK, local/global checks, rerun PASS'.PHP_EOL;
