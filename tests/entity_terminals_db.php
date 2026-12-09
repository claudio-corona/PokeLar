<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\\w-]+/maria\\.sock$~D',$argv[1]??''))exit(2);
$db=$argv[2]??'';if(!in_array($db,['pokelar_cam_fresh','pokelar_r03_restore'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
foreach(['bootstrap','db_ops','schema_migrator','campaign_admin','campaign_inventory','entity_operations','locations/Runtime'] as $m)require_once __DIR__.'/../public/api/'.$m.'.php';
function check_terminal(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
pokelar_terminals_install($pdo,true);
check_terminal(pokelar_terminals_install($pdo,true)===[],'terminal migration replay');
$pdo->beginTransaction();
try{
    $pdo->exec("INSERT INTO trainers(id,campaign_id,trnr_code,name,trainer_type) VALUES (99301,'master','R04-TERM-PG','Fixture PG','PG')");
    $pdo->exec("INSERT INTO app_users(id,email,role,status) VALUES (99301,'r04-term-pg@fixture.invalid','trainer','active'),(99302,'r04-term-master@fixture.invalid','master','active')");
    $pdo->exec("INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status,trainer_id) VALUES ('master',99301,'trainer','active',99301),('master',99302,'master','active',NULL)");
    $tid=99301;$actor=pokelar_entity_op_actor($pdo,'master',$tid,'99301');$master=['role'=>'master','write'=>true,'campaignId'=>'master','userId'=>'99302'];
    pokelar_device_initialize_trainer($pdo,$tid,'master');
    $pdo->exec("UPDATE battle_encounters SET status='ended' WHERE campaign_id='master' AND status IN ('active','paused')");
    $pdo->exec("INSERT INTO locations(id,campaign_id,slug,name,is_published,is_secret) VALUES(99301,'master','r04-terminal-room','Room',1,0)");
    $pdo->exec("INSERT INTO location_pois(id,campaign_id,location_id,name,default_visible) VALUES(99301,'master',99301,'Terminal',1)");
    $pdo->exec("INSERT INTO location_positions(campaign_id,public_key,trainer_id,location_id) VALUES('master','00000000-0000-4000-8000-000000099301',99301,99301)");
    $pdo->exec("INSERT INTO archive_documents(id,campaign_id,title,category,visibility,content_text) VALUES (99301,'master','Public title','doc','restricted','Fixture content'),(99302,'master','Hidden title','doc','restricted','Secret')");
    $id=pokelar_entity_master($pdo,$master,['action'=>'instance_create','newModel'=>['category'=>'terminal','config'=>['name'=>'Terminal','interactions'=>[['type'=>'ACCESS','label'=>'Access','mode'=>'simple']]],'initialState'=>['power'=>'on']],'poiId'=>99301],true)['id'];
    $c=['theme'=>'scientific','mode'=>'pin','documents'=>[['id'=>99301,'titleVisible'=>true,'readable'=>true,'acquirable'=>true,'reveal'=>'timed_hide','seconds'=>15],['id'=>99302]]];
    pokelar_terminal_master($pdo,$master,$id,['expectedRevision'=>null,'config'=>$c,'answer'=>'1234'],true);
    $p=pokelar_terminal_player($pdo,$actor,$id);
    check_terminal(!$p['granted']&&$p['documents']===[]&&!str_contains(json_encode($p),'1234'),'no title or secret before authorization');
    $b=['action'=>'start','entityId'=>$id,'type'=>'ACCESS','terminalPurpose'=>'unlock','answer'=>'1234','requestKey'=>'r04-terminal-fixture-01'];
    $attempt=pokelar_entity_operation($pdo,$actor,$b,true)['operation'];
    check_terminal($attempt['result']['credentialAccepted']===true&&!pokelar_terminal_player($pdo,$actor,$id)['granted'],'correct pin still requires Master');
    pokelar_entity_operation($pdo,$master,['action'=>'resolve','id'=>$attempt['id'],'decision'=>'approve'],true);
    $p=pokelar_terminal_player($pdo,$actor,$id);
    check_terminal($p['granted']&&array_column($p['documents'],'id')===[99301],'authorized title only');
    $doc=pokelar_terminal_player($pdo,$actor,$id,['documentId'=>99301],true);
    check_terminal($doc['text']==='Fixture content'&&$doc['expiresAt']>$doc['serverNow'],'contextual reveal');
    check_terminal(!pokelar_accessible_archive_documents($pdo,$tid,99301,'master'),'no automatic archive assignment');
    $copy=pokelar_entity_operation($pdo,$actor,['action'=>'start','entityId'=>$id,'type'=>'ACCESS','terminalPurpose'=>'copy','documentId'=>99301,'requestKey'=>'r04-terminal-copy-01'],true)['operation'];
    pokelar_entity_operation($pdo,$master,['action'=>'resolve','id'=>$copy['id'],'decision'=>'approve'],true);
    check_terminal(count(pokelar_accessible_archive_documents($pdo,$tid,99301,'master'))===1,'copy uses existing archive assignment');
    $pdo->exec("UPDATE entity_terminal_reveals SET expires_at=1 WHERE entity_id=$id");
    try{pokelar_terminal_player($pdo,$actor,$id,['documentId'=>99301],true);throw new RuntimeException('expired reveal accepted');}catch(DomainException $x){check_terminal($x->getCode()===409,'expired reveal');}
    check_terminal(count(pokelar_accessible_archive_documents($pdo,$tid,99301,'master'))===1,'expiry does not delete acquired archive');
    pokelar_terminal_master($pdo,$master,$id,['expectedRevision'=>0,'config'=>$c,'answer'=>'4321'],true);
    check_terminal(!pokelar_terminal_player($pdo,$actor,$id)['granted'],'profile revision revokes grant');
    echo "PASS R04.4 terminal credentials, Master grant, hidden title, contextual reveal, archive copy and expiry\n";
}finally{$pdo->rollBack();}
