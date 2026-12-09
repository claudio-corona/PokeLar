<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\\w-]+/maria\\.sock$~D',$argv[1]??''))exit(2);
$db=$argv[2]??'';if(!in_array($db,['pokelar_cam_fresh','pokelar_r03_restore'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
foreach(['bootstrap','db_ops','schema_migrator','campaign_admin','campaign_entities','locations/Runtime'] as $m)require_once __DIR__.'/../public/api/'.$m.'.php';
function check_entity(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
function denied_entity(callable $fn,int $code):void{try{$fn();}catch(DomainException $e){check_entity($e->getCode()===$code,'expected denial '.$code);return;}throw new RuntimeException('Accepted invalid entity operation');}
pokelar_entities_install($pdo,true);
check_entity(pokelar_entities_install($pdo,true)===[],'entity DDL replay');
$pdo->beginTransaction();
try{
    $pdo->exec("INSERT INTO campaign_config(id,campaign_name,data_mode) VALUES ('r04-foreign','Foreign','db_only')");
    $pdo->exec("INSERT INTO locations(id,campaign_id,slug,name,is_published,is_secret) VALUES (99101,'master','r04-room','Room',1,0),(99102,'master','r04-other','Other',1,0),(99103,'r04-foreign','r04-foreign','Foreign',1,0)");
    $pdo->exec("INSERT INTO location_pois(id,campaign_id,location_id,name,default_visible,state_label) VALUES (99101,'master',99101,'Machine',1,'obsolete'),(99102,'master',99101,'Door',1,NULL),(99103,'r04-foreign',99103,'Foreign',1,NULL)");
    $pdo->exec("INSERT INTO location_links(id,campaign_id,name,from_location_id,to_location_id) VALUES (99101,'master','Passage',99101,99102)");
    $ctx=['role'=>'master','write'=>true,'campaignId'=>'master','userId'=>'1002'];
    $write=fn($b)=>pokelar_entity_master($pdo,$ctx,$b,true);
    $list=fn()=>pokelar_entity_master($pdo,$ctx);
    $m=$write(['action'=>'model_create','category'=>'machine','config'=>['name'=>'Generator','masterNotes'=>'private'],'initialState'=>['power'=>'off']])['id'];
    $i=$write(['action'=>'instance_create','modelId'=>$m,'poiId'=>99101])['id'];
    denied_entity(fn()=>$write(['action'=>'instance_create','modelId'=>$m,'poiId'=>99101]),409);
    denied_entity(fn()=>$write(['action'=>'instance_create','modelId'=>$m,'poiId'=>99103]),404);
    denied_entity(fn()=>$write(['action'=>'model_delete','id'=>$m,'expectedRevision'=>0]),409);
    $write(['action'=>'model_update','id'=>$m,'expectedRevision'=>0,'config'=>['name'=>'New generator'],'initialState'=>['power'=>'on']]);
    $e=pokelar_entity_row($pdo,'master','entity_instances',$i);
    check_entity(json_decode($e['config_json'],true)['name']==='Generator'&&!pokelar_entity_machine_operational($e),'model edits do not propagate');
    $write(['action'=>'instance_update','id'=>$i,'expectedRevision'=>0,'state'=>['power'=>'on']]);
    check_entity(pokelar_entity_machine_operational(pokelar_entity_row($pdo,'master','entity_instances',$i)),'machine operational derived');
    denied_entity(fn()=>$write(['action'=>'instance_update','id'=>$i,'expectedRevision'=>0,'state'=>['power'=>'off']]),409);
    $copy=$write(['action'=>'instance_duplicate','id'=>$i,'expectedRevision'=>1])['id'];
    $c=pokelar_entity_row($pdo,'master','entity_instances',$copy);
    check_entity($c['poi_id']===null&&json_decode($c['state_json'],true)['power']==='off'&&json_decode($c['config_json'],true)['masterNotes']==='','copy initial state, no position or secret notes');
    $pdo->exec("UPDATE location_pois SET location_id=99102 WHERE id=99101");
    $rows=array_column($list()['instances'],null,'id');
    check_entity((int)$rows[$i]['location_id']===99102,'position derived from moved POI');
    $door=$write(['action'=>'instance_create','newModel'=>['category'=>'door','config'=>['name'=>'Door'],'initialState'=>['access'=>'locked','opening'=>'closed']],'poiId'=>99102])['id'];
    $write(['action'=>'door_link','id'=>$door,'expectedRevision'=>0,'linkId'=>99101,'attach'=>true]);
    $link=pokelar_entity_row($pdo,'master','location_links',99101);
    check_entity(pokelar_entity_link_access($pdo,'master',$link)==='blocked','locked door blocks');
    $write(['action'=>'instance_update','id'=>$door,'expectedRevision'=>1,'state'=>['access'=>'free','opening'=>'closed']]);
    check_entity(pokelar_entity_link_access($pdo,'master',$link)==='blocked','unlock does not open');
    $write(['action'=>'instance_update','id'=>$door,'expectedRevision'=>2,'state'=>['access'=>'free','opening'=>'open']]);
    check_entity(pokelar_entity_link_access($pdo,'master',$link)==='available','open unlocked door permits access check');
    denied_entity(fn()=>$write(['action'=>'instance_delete','id'=>$door,'expectedRevision'=>3]),409);
    denied_entity(fn()=>pokelar_entity_master($pdo,['role'=>'trainer','campaignId'=>'master']),403);
    $dto=pokelar_entity_public_state(pokelar_entity_row($pdo,'master','entity_instances',$door));
    check_entity(array_keys($dto)===['id','category','stateLabel'],'public state excludes config, notes, model and history');
    check_entity(count($list()['categories'])===6,'six approved categories');
    // Real player projection, not the private master archive: state is derived
    // from the canonical POI association; no teleport after opening the door.
    $pdo->exec("INSERT INTO trainers(id,campaign_id,trnr_code,name,trainer_type) VALUES (99101,'master','R04-ENT-PG','Fixture PG','PG')");
    $pdo->exec("INSERT INTO location_positions(campaign_id,public_key,trainer_id,location_id,movement_mode_override) VALUES ('master','00000000-0000-4000-8000-000000099101',99101,99101,'locked')");
    $pdo->exec("UPDATE location_links SET default_visible=1 WHERE id=99101");
    $runtime=new \Pokelar\Locations\Runtime($pdo,['role'=>'trainer','campaignId'=>'master','trainerId'=>'99101','write'=>true]);
    $scene=$runtime->projection(99101)['dto'];
    $pois=array_column($scene['pois'],null,'id');
    check_entity(isset($pois[99102]['entity'])&&!isset($pois[99101])&&$pois[99102]['entity']['id']===$door&&
        $pois[99102]['stateLabel']===$dto['stateLabel'],'player sees local door derived state but not relocated machine');
    check_entity($scene['movementMode']==='locked'&&$scene['current']['locationId']===99101&&
        array_column($scene['links'],'accessState','id')[99101]==='available','open door does not unlock movement or teleport');
    $pdo->exec("UPDATE location_pois SET default_visible=0 WHERE id=99102");
    check_entity(!in_array(99102,array_column($runtime->projection(99101)['dto']['pois'],'id'),true),'hidden POI hides entity');
    $write(['action'=>'instance_update','id'=>$door,'expectedRevision'=>3,'state'=>['alarm'=>'on']]);
    check_entity(pokelar_entity_link_access($pdo,'master',$link)==='available','partial state update preserves open and unlocked');
    echo "PASS R04.2 independent entities, POI, scope, revision, door state and machine operation\n";
}finally{$pdo->rollBack();}
