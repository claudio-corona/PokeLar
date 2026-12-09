<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\\w-]+/maria\\.sock$~D',$argv[1]??''))exit(2);
$db=$argv[2]??'';if(!in_array($db,['pokelar_cam_fresh','pokelar_r03_restore'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
foreach(['bootstrap','db_ops','schema_migrator','campaign_admin','campaign_inventory','entity_operations','locations/Runtime'] as $m)require_once __DIR__.'/../public/api/'.$m.'.php';
function check_op(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
pokelar_entity_operations_install($pdo,true);
check_op(pokelar_entity_operations_install($pdo,true)===[],'operation DDL replay');
$pdo->beginTransaction();
try{
    // Use existing private fixture actor/membership, never invent a bypass.
    $row=$pdo->query("SELECT m.trainer_id,m.user_id FROM campaign_memberships m JOIN app_users u ON u.id=m.user_id JOIN trainers t ON t.id=m.trainer_id AND t.campaign_id=m.campaign_id WHERE m.campaign_id='master' AND m.campaign_role='trainer' AND m.status='active' AND u.status='active' AND t.trainer_type='PG' AND t.is_archived=0 LIMIT 1")->fetch();
    if(!$row)throw new RuntimeException('Missing authorized fixture PG');
    $tid=(int)$row['trainer_id'];$actor=pokelar_entity_op_actor($pdo,'master',$tid,(string)$row['user_id']);
    $master=['role'=>'master','write'=>true,'campaignId'=>'master','userId'=>'1002'];
    $pdo->prepare("UPDATE trainers SET battery_percent=100 WHERE id=?")->execute([$tid]);
    pokelar_device_initialize_trainer($pdo,$tid,'master');
    $pdo->exec("UPDATE battle_encounters SET status='ended' WHERE campaign_id='master' AND status IN ('active','paused')");
    $pdo->exec("INSERT INTO locations(id,campaign_id,slug,name,is_published,is_secret) VALUES(99201,'master','r04-operation-room','Room',1,0)");
    $pdo->exec("INSERT INTO location_pois(id,campaign_id,location_id,name,default_visible) VALUES(99201,'master',99201,'Generator',1)");
    $pdo->prepare("INSERT INTO location_positions(campaign_id,public_key,trainer_id,location_id) VALUES('master','00000000-0000-4000-8000-000000099201',?,99201) ON DUPLICATE KEY UPDATE location_id=99201,map_id=NULL,x=NULL,y=NULL,revision=revision+1")->execute([$tid]);
    $write=fn($b)=>pokelar_entity_master($pdo,$master,$b,true);
    $action=['type'=>'ACCESS','label'=>'Avvia','mode'=>'test','pool'=>3,'difficulty'=>1,'level'=>1,'limit'=>3];
    $e=$write(['action'=>'instance_create','newModel'=>['category'=>'machine','config'=>['name'=>'Generator','interactions'=>[$action]]],'poiId'=>99201])['id'];
    $other=$write(['action'=>'instance_create','newModel'=>['category'=>'machine','config'=>['name'=>'Other']]])['id'];
    $request=['action'=>'start','entityId'=>$e,'type'=>'ACCESS','requestKey'=>'r04-operation-fixture-01'];
    $r=pokelar_entity_operation($pdo,$actor,$request,true)['operation'];
    $again=pokelar_entity_operation($pdo,$actor,$request,true)['operation'];
    check_op($r===$again&&count($r['result']['dice'])===3,'same request and same server roll');
    check_op(!pokelar_entity_machine_operational(pokelar_entity_row($pdo,'master','entity_instances',$e)),'roll alone no effects');
    $decision=['action'=>'resolve','id'=>$r['id'],'decision'=>'approve','effects'=>[['entityId'=>$e,'expectedRevision'=>0,'state'=>['power'=>'on']],['entityId'=>$other,'expectedRevision'=>1,'state'=>['power'=>'on']]]];
    try{pokelar_entity_operation($pdo,$master,$decision,true);throw new RuntimeException('stale batch accepted');}catch(DomainException $x){check_op($x->getCode()===409,'stale target');}
    check_op(!pokelar_entity_machine_operational(pokelar_entity_row($pdo,'master','entity_instances',$e)),'stale batch no partial effect');
    $decision['effects'][1]['expectedRevision']=0;
    $done=pokelar_entity_operation($pdo,$master,$decision,true)['operation'];
    check_op($done['status']==='applied'&&pokelar_entity_machine_operational(pokelar_entity_row($pdo,'master','entity_instances',$e)),'Master applies batch');
    check_op(pokelar_entity_operation($pdo,$master,$decision,true)['operation']===$done,'decision replay');
    $request['requestKey']='r04-operation-fixture-02';
    $next=pokelar_entity_operation($pdo,$actor,$request,true)['operation'];
    pokelar_device_apply($pdo,'master',[$tid],-100);
    $status=pokelar_entity_operation($pdo,$actor)['operations'];
    check_op($status[0]['id']===$next['id']&&$status[0]['status']==='cancelled','battery zero cancels pending entity operation');
    check_op($status[1]['status']==='applied','battery preserves completed history');
    echo "PASS R04.3 canonical attempt, server roll, atomic consequences, replay and battery cancellation\n";
}finally{$pdo->rollBack();}
