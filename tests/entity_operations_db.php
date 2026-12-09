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
    // Real scoped fixture membership, inside rollback transaction.
    $pdo->exec("INSERT INTO trainers(id,campaign_id,trnr_code,name,trainer_type) VALUES (99201,'master','R04-OP-PG','Fixture PG','PG')");
    $pdo->exec("INSERT INTO app_users(id,email,role,status) VALUES (99201,'r04-op-pg@fixture.invalid','trainer','active'),(99202,'r04-op-master@fixture.invalid','master','active')");
    $pdo->exec("INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status,trainer_id) VALUES ('master',99201,'trainer','active',99201),('master',99202,'master','active',NULL)");
    $tid=99201;$actor=pokelar_entity_op_actor($pdo,'master',$tid,'99201');
    $master=['role'=>'master','write'=>true,'campaignId'=>'master','userId'=>'99202'];
    $pdo->prepare("UPDATE trainers SET battery_percent=100 WHERE id=?")->execute([$tid]);
    pokelar_device_initialize_trainer($pdo,$tid,'master');
    $pdo->exec("UPDATE battle_encounters SET status='ended' WHERE campaign_id='master' AND status IN ('active','paused')");
    $pdo->exec("INSERT INTO locations(id,campaign_id,slug,name,is_published,is_secret) VALUES(99201,'master','r04-operation-room','Room',1,0)");
    $pdo->exec("INSERT INTO location_pois(id,campaign_id,location_id,name,default_visible) VALUES(99201,'master',99201,'Generator',1)");
    $pdo->prepare("INSERT INTO location_positions(campaign_id,public_key,trainer_id,location_id) VALUES('master','00000000-0000-4000-8000-000000099201',?,99201) ON DUPLICATE KEY UPDATE location_id=99201,map_id=NULL,x=NULL,y=NULL,revision=revision+1")->execute([$tid]);
    $write=fn($b)=>pokelar_entity_master($pdo,$master,$b,true);
    $pdo->exec("INSERT INTO items(id,slug,name,category,is_custom,is_consumable,campaign_id,scope_kind,scope_namespace) VALUES (99201,'r04-component','Fixture component','Materiale',1,1,'master','campaign','C:master')");
    pokelar_append_inventory($pdo,$tid,['item_id'=>99201,'item_name'=>'Fixture component'],3,'BORSA',null,'master');
    $stock=(int)$pdo->lastInsertId();
    $action=['type'=>'ACCESS','label'=>'Avvia','mode'=>'test','pool'=>3,'difficulty'=>1,'level'=>1,'limit'=>1,'itemId'=>99201,'quantity'=>2];
    $e=$write(['action'=>'instance_create','newModel'=>['category'=>'machine','config'=>['name'=>'Generator','interactions'=>[$action]]],'poiId'=>99201])['id'];
    $other=$write(['action'=>'instance_create','newModel'=>['category'=>'machine','config'=>['name'=>'Other']]])['id'];
    $request=['action'=>'start','entityId'=>$e,'type'=>'ACCESS','requestKey'=>'r04-operation-fixture-01','inventoryId'=>$stock];
    $r=pokelar_entity_operation($pdo,$actor,$request,true)['operation'];
    $again=pokelar_entity_operation($pdo,$actor,$request,true)['operation'];
    check_op($r===$again&&count($r['result']['dice'])===3,'same request and same server roll');
    check_op(!pokelar_entity_machine_operational(pokelar_entity_row($pdo,'master','entity_instances',$e)),'roll alone no effects');
    $decision=['action'=>'resolve','id'=>$r['id'],'decision'=>'approve','effects'=>[['entityId'=>$e,'expectedRevision'=>0,'state'=>['power'=>'on']],['entityId'=>$other,'expectedRevision'=>1,'state'=>['power'=>'on']]]];
    try{pokelar_entity_operation($pdo,$master,$decision,true);throw new RuntimeException('stale batch accepted');}catch(DomainException $x){check_op($x->getCode()===409,'stale target');}
    check_op(!pokelar_entity_machine_operational(pokelar_entity_row($pdo,'master','entity_instances',$e)),'stale batch no partial effect');
    check_op(pokelar_inventory_reserved($pdo,$stock,0,'master')===2,'component reservation active');
    $decision['effects'][1]['expectedRevision']=0;
    $done=pokelar_entity_operation($pdo,$master,$decision,true)['operation'];
    check_op($done['status']==='applied'&&pokelar_entity_machine_operational(pokelar_entity_row($pdo,'master','entity_instances',$e)),'Master applies batch');
    check_op(pokelar_entity_operation($pdo,$master,$decision,true)['operation']===$done,'decision replay');
    check_op(pokelar_inventory_reserved($pdo,$stock,0,'master')===0&&(int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$stock")->fetchColumn()===3,'unconsumed component returned');
    $request['requestKey']='r04-operation-fixture-02';
    try{pokelar_entity_operation($pdo,$actor,$request,true);throw new RuntimeException('Attempt limit ignored');}catch(DomainException $x){check_op($x->getCode()===409,'attempt limit');}
    $grant=['action'=>'extra_attempt','id'=>$r['id'],'requestKey'=>'r04-extra-attempt-fixture'];
    pokelar_entity_operation($pdo,$master,$grant,true);
    check_op(pokelar_entity_operation($pdo,$master,$grant,true)['duplicate']===true,'extra attempt receipt');
    $next=pokelar_entity_operation($pdo,$actor,$request,true)['operation'];
    pokelar_device_apply($pdo,'master',[$tid],-100);
    $status=pokelar_entity_operation($pdo,$actor)['operations'];
    check_op($status[0]['id']===$next['id']&&$status[0]['status']==='cancelled','battery zero cancels pending entity operation');
    check_op($status[1]['status']==='applied','battery preserves completed history');
    check_op(pokelar_inventory_reserved($pdo,$stock,0,'master')===0,'battery releases component');
    // A canceled attempt cannot be applied even after recharge.
    pokelar_device_apply($pdo,'master',[$tid],100);
    try{pokelar_entity_operation($pdo,$master,['action'=>'resolve','id'=>$next['id'],'decision'=>'approve'],true);throw new RuntimeException('canceled attempt applied');}catch(DomainException $x){check_op($x->getCode()===409,'battery cancellation is terminal');}
    check_op(pokelar_inventory_reserved($pdo,$stock,0,'master')===0,'recharge does not restart reservation');
    $grant['requestKey']='r04-extra-attempt-002';pokelar_entity_operation($pdo,$master,$grant,true);
    $request['requestKey']='r04-operation-fixture-03';
    $third=pokelar_entity_operation($pdo,$actor,$request,true)['operation'];
    $pdo->exec("UPDATE location_positions SET location_id=NULL,revision=revision+1 WHERE campaign_id='master' AND trainer_id=$tid");
    try{pokelar_entity_operation($pdo,$master,['action'=>'resolve','id'=>$third['id'],'decision'=>'approve'],true);throw new RuntimeException('absent actor applied');}catch(\Pokelar\Locations\ApiProblem|DomainException){}
    check_op(pokelar_inventory_reserved($pdo,$stock,0,'master')===2,'stale presence retains pending reservation until adjudicated');
    pokelar_entity_operation($pdo,$master,['action'=>'resolve','id'=>$third['id'],'decision'=>'cancel'],true);
    check_op(pokelar_inventory_reserved($pdo,$stock,0,'master')===0,'cancel stale attempt releases reservation');
    echo "PASS R04.7 cancellation terminal after recharge, stale presence and explicit release\n";
    echo "PASS R04.3 canonical attempt, server roll, atomic consequences, replay and battery cancellation\n";
}finally{$pdo->rollBack();}
