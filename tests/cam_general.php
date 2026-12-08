<?php
declare(strict_types=1);
// CAM-G populated upgrade rehearsal, no HTTP configuration or production data.
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\w-]+/maria\.sock$~D',$argv[1]??''))exit(2);
$db=$argv[2]??'';
if(!in_array($db,['pokelar_cam_general','pokelar_cam_restore'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1||$pdo->query('SELECT DATABASE()')->fetchColumn()!==$db)exit(2);
require __DIR__.'/../public/api/campaign_backfill.php';
require __DIR__.'/../public/api/campaign_scope_schema.php';
require __DIR__.'/../public/api/campaign_context.php';
function gcheck(bool $v,string $why):void{if(!$v)throw new RuntimeException($why);}
function gclaims(int $id,string $name,int $rev=0):array{return ['uid'=>$id,'email'=>$name.'@fixture.test','googleSub'=>'fixture-google-'.$name,'authRevision'=>(string)$rev];}
// Snapshot every legacy table and every original field, not just row counts.
// New CAM-only fields/tables excluded; compatibility flags and old timestamps
// retained in comparison. Order rows by canonical serialized content.
function gsnapshot(PDO $pdo):array{
    $tables=$pdo->query("SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME")->fetchAll(PDO::FETCH_COLUMN);
    $out=[];
    foreach($tables as $t){
        if(in_array($t,['campaign_memberships','campaign_platform_state','campaign_module_settings'],true))continue;
        $rows=$pdo->query('SELECT * FROM '.pokelar_cam_ident($t))->fetchAll(PDO::FETCH_ASSOC);
        $serialized=[];
        foreach($rows as $row){
            unset($row['campaign_id'],$row['scope_kind'],$row['scope_namespace']);
            if($t==='app_users')unset($row['platform_role'],$row['auth_revision']);
            if($t==='campaign_config')unset($row['status'],$row['lifecycle_revision']);
            ksort($row,SORT_STRING);
            $serialized[]=json_encode($row,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_PRESERVE_ZERO_FRACTION);
        }
        sort($serialized,SORT_STRING);$out[$t]=[count($rows),hash('sha256',json_encode($serialized,JSON_THROW_ON_ERROR))];
    }
    return $out;
}
function grestored(PDO $pdo):void{
    gcheck(!array_filter(pokelar_cam_scope_review($pdo)),'restored scoped integrity');
    $session=pokelar_cam_session($pdo,gclaims(1002,'cam-g-master',1));
    gcheck($session['platformRole']==='admin'&&$session['selectedCampaignId']==='master','restored verified Admin');
    $a=pokelar_cam_context($pdo,gclaims(1003,'cam-g-player'),'master','0:0:0','read');
    $b=pokelar_cam_context($pdo,gclaims(1004,'cam-g-co'),'master','0:0:0','read');
    gcheck($a['trainerId']==='1001'&&$b['trainerId']==='1001','restored shared PG');
    gcheck($pdo->query("SELECT campaign_hour FROM campaign_config WHERE id='master'")->fetchColumn()==72,'restored clock');
    gcheck($pdo->query("SELECT campaign_time_revision FROM campaign_config WHERE id='master'")->fetchColumn()==4,'restored clock revision');
    gcheck($pdo->query('SELECT held_inventory_id FROM trainer_pokemon WHERE id=1001')->fetchColumn()==1001,'restored held link');
    gcheck($pdo->query('SELECT quantity FROM trainer_inventory WHERE id=1001')->fetchColumn()==2,'restored quantity');
    gcheck($pdo->query('SELECT used_count FROM trainer_inventory WHERE id=1001')->fetchColumn()==1,'restored doses');
    gcheck((int)$pdo->query('SELECT COUNT(*) FROM item_use_receipts WHERE trainer_id=1001')->fetchColumn()===1,'restored receipt');
    gcheck((int)$pdo->query("SELECT COUNT(*) FROM campaign_item_effects WHERE campaign_id='master' AND state='resolved'")->fetchColumn()===1,'restored historical effect');
}
if($db==='pokelar_cam_restore'){grestored($pdo);echo 'CAM-G_RESTORE: migrated authorization, clock, doses, held, receipt and historical effects PASS'.PHP_EOL;exit(0);}
$pdo->exec("UPDATE campaign_config SET campaign_hour=72,campaign_time_revision=4 WHERE id='master'");
$pdo->exec("INSERT INTO app_users(id,email,google_sub,role,status,trainer_id) VALUES
(1002,'cam-g-master@fixture.test','fixture-google-cam-g-master','master','active',NULL),
(1003,'cam-g-player@fixture.test','fixture-google-cam-g-player','trainer','active',1001),
(1004,'cam-g-co@fixture.test','fixture-google-cam-g-co','trainer','active',1001)");
$pdo->exec("INSERT INTO archive_folder_assignments(folder_label,trainer_id) VALUES('Fixture',1001)");
$pdo->exec("INSERT INTO com_messages(channel,sender_name,message,recipient_trainer_id) VALUES('Fixture channel','Fixture base','Synthetic message',1001)");
$pdo->exec("INSERT INTO operation_logs(id,action,entity_type,details_json) VALUES(1001,'fixture','fixture','{}')");
$pdo->exec("INSERT INTO item_use_receipts(trainer_id,request_id,inventory_id,pokemon_id,result_json) VALUES(1001,'00000000-0000-4000-8000-000000000001',1001,1001,'{}')");
$pdo->exec("INSERT INTO campaign_item_effects(trainer_id,request_id,effect_index,pokemon_id,item_id,item_name,effect_json,used_hour,activate_hour,state,processed_hour,result_json) VALUES(1001,'00000000-0000-4000-8000-000000000001',0,1001,999999,'Synthetic removed item','{\"type\":\"manual\"}',64,64,'resolved',64,'{}')");
$manifest=[];
foreach(['items','media_assets','operation_logs'] as $t){
    $row=$pdo->query('SELECT * FROM '.pokelar_cam_ident($t).' WHERE id=1001')->fetch(PDO::FETCH_ASSOC);
    gcheck(is_array($row),'missing synthetic manifest record');
    $manifest[$t][1001]=['scope'=>'campaign','fingerprint'=>pokelar_cam_legacy_fingerprint($row)];
}
$before=gsnapshot($pdo);
$dry=pokelar_cam_backfill_legacy($pdo,$manifest,true);
gcheck($dry['cutover_blocked']&&gsnapshot($pdo)===$before,'dry run mutated legacy fields');
gcheck((int)$pdo->query('SELECT COUNT(*) FROM campaign_memberships')->fetchColumn()===0,'dry run wrote memberships');
pokelar_cam_backfill_legacy($pdo,$manifest,false);
gcheck(gsnapshot($pdo)===$before,'backfill legacy field changed');
gcheck(pokelar_cam_backfill_legacy($pdo,[],false)['repeat'],'backfill repeat');
gcheck(!array_filter(pokelar_cam_scope_review($pdo)),'pre-finalize scope review');
pokelar_cam_finalize_schema($pdo,true);
gcheck(gsnapshot($pdo)===$before,'finalize legacy field changed');
gcheck(pokelar_cam_finalize_schema($pdo,true)===[],'finalize repeat');
gcheck($pdo->query("SELECT status FROM campaign_memberships WHERE user_id=1001")->fetchColumn()==='disabled','disabled account reactivated');
gcheck(pokelar_cam_bootstrap_admin($pdo,'cam-g-master@fixture.test','fixture-google-cam-g-master'),'explicit Admin bootstrap');
grestored($pdo);
echo 'CAM-G_UPGRADE: full legacy projections of '.count($before).' tables unchanged through backfill/finalize; populated clock, receipts, doses, held, archive grants and shared PG PASS'.PHP_EOL;
