<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\\w-]+/maria\\.sock$~D',$argv[1]??''))exit(2);
$db=$argv[2]??'';if(!in_array($db,['pokelar_cam_fresh','pokelar_r03_restore'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
foreach(['bootstrap','db_ops','schema_migrator','campaign_admin','campaign_inventory','progression','type_effectiveness','battle_routes','admin_routes','com_routes','synergy_routes','campaign_http','entity_operations','locations_engine/Runtime'] as $m)require_once __DIR__.'/../public/api/'.$m.'.php';
function check_terminal(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
pokelar_device_install($pdo,true);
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
    // PORYGON is separate from ACCESS/NERO and only active while hosted in the local squad.
    $pdo->exec("INSERT INTO trainer_pokemon(id,trainer_id,name,species_name,dex_number,campaign_id,is_reserve,slot_number) VALUES
        (99301,99301,'Porygon','Porygon','#137','master',0,1),
        (99302,99301,'Reserve','Porygon2','#233','master',1,2),
        (99303,99301,'Porygon nickname','Pikachu','#025','master',0,3)");
    $pdo->exec("INSERT INTO trainer_pokemon(id,trainer_id,name,species_name,dex_number,campaign_id,is_reserve,slot_number) VALUES(99304,99301,'Porygon-Z','Porygon-Z','#474','master',0,4)");
    $pdo->prepare('UPDATE trainer_pokemon SET stats_json=?,skills_json=?,will_current=2 WHERE id=?')->execute([json_encode(['str'=>2,'dex'=>2,'vit'=>2,'spe'=>3,'ins'=>3]),json_encode(['channel'=>2,'alert'=>1]),99301]);
    $pdo->prepare('UPDATE trainer_pokemon SET stats_json=?,skills_json=?,will_current=2 WHERE id=?')->execute([json_encode(['str'=>2,'dex'=>2,'vit'=>2,'spe'=>2,'ins'=>3]),json_encode(['channel'=>1]),99304]);
    $legacy=pokelar_entity_interaction_config([['type'=>'PORYGON','label'=>'Legacy','mode'=>'test','pool'=>50,'difficulty'=>1]])[0];
    check_terminal($legacy['pool']===null&&$legacy['attribute']==='ins'&&$legacy['skill']==='alert','legacy fixed pool becomes a dynamic test');
    foreach([['skill'=>'science'],['attribute'=>'accuracy']] as $invalid){
        try{pokelar_entity_interaction_config([array_replace($legacy,$invalid)]);throw new RuntimeException('invalid Pokemon test accepted');}catch(DomainException $x){check_terminal($x->getCode()===400,'invalid Pokemon attribute/skill denied');}
    }
    $pdo->exec("INSERT INTO location_pois(id,campaign_id,location_id,name,default_visible) VALUES(99305,'master',99301,'Porygon terminal',1)");
    $digital=pokelar_entity_master($pdo,$master,['action'=>'instance_create','newModel'=>['category'=>'terminal','config'=>['name'=>'Digital','interactions'=>[['type'=>'PORYGON','label'=>'Digital access','mode'=>'test','attribute'=>'spe','skill'=>'channel','difficulty'=>2]]],'initialState'=>['power'=>'on']],'poiId'=>99305],true)['id'];
    pokelar_terminal_master($pdo,$master,$digital,['expectedRevision'=>null,'config'=>['mode'=>'pin','documents'=>[['id'=>99301,'titleVisible'=>true,'readable'=>true],['id'=>99302]]],'answer'=>'5678'],true);
    $digitalBody=['action'=>'start','entityId'=>$digital,'type'=>'PORYGON','terminalPurpose'=>'unlock','requestKey'=>'r04-porygon-terminal-test','roll'=>['mode'=>'physical','dice'=>[4,5,1,1,1],'pokemonId'=>99301]];
    check_terminal(pokelar_terminal_player($pdo,$actor,$digital)['actions']===[],'active Porygon outside device does not allow access');
    try{pokelar_entity_operation($pdo,$actor,$digitalBody,true);throw new RuntimeException('unhosted Porygon accepted');}catch(DomainException $x){check_terminal($x->getCode()===403,'direct Porygon request denied');}
    $pdo->prepare("UPDATE trainers SET porygon_state_json=? WHERE id=?")->execute([json_encode(['db-pkmn-99302','db-pkmn-99303','db-pkmn-999999']),$tid]);
    check_terminal(pokelar_entity_module_level($pdo,$tid,'master','PORYGON')===0,'stale reserve, non-Porygon and invalid hosted IDs denied');
    pokelar_porygon_write($pdo,$tid,['db-pkmn-99301','db-pkmn-99304'],'master');
    check_terminal(pokelar_entity_module_level($pdo,$tid,'master','PORYGON')===1,'hosted Porygon grants capability without installed module');
    $actions=pokelar_terminal_player($pdo,$actor,$digital)['actions'];
    check_terminal(array_column($actions,'type')===['PORYGON']&&$actions[0]['pool']===5&&$actions[0]['formula']==='Speciale 3 + Canalizzazione 2 = 5d6','Porygon uses live Pokemon attributes and skills');
    check_terminal(array_column($actions[0]['pokemonOptions'],'pokemonId')===[99301,99304]&&$actions[0]['pokemonOptions'][1]['pool']===3,'hosted evolutions have individual pools');
    $bad=$digitalBody;$bad['roll']['pokemonId']=99302;
    try{pokelar_entity_operation($pdo,$actor,$bad,true);throw new RuntimeException('reserve Pokemon accepted');}catch(DomainException $x){check_terminal($x->getCode()===403,'cannot select a non-hosted Pokemon');}
    $bad=$digitalBody;$bad['roll']['dice']=[4,5,1];
    try{pokelar_entity_operation($pdo,$actor,$bad,true);throw new RuntimeException('wrong pool accepted');}catch(DomainException $x){check_terminal($x->getCode()===400,'server validates dice against the selected Pokemon pool');}
    $digitalAttempt=pokelar_entity_operation($pdo,$actor,$digitalBody,true)['operation'];
    check_terminal($digitalAttempt['result']['successes']===2&&$digitalAttempt['result']['pokemonId']===99301&&$digitalAttempt['result']['pool']===5&&!pokelar_terminal_player($pdo,$actor,$digital)['granted'],'test records the selected Pokemon and awaits Master without PIN');
    $resolve=['action'=>'resolve','id'=>$digitalAttempt['id'],'decision'=>'approve'];
    pokelar_porygon_write($pdo,$tid,['db-pkmn-99304'],'master');
    try{pokelar_entity_operation($pdo,$master,$resolve,true);throw new RuntimeException('approved after Porygon exit');}catch(DomainException $x){check_terminal($x->getCode()===409,'pending attempt rechecks hosting of the actual rolling Pokemon');}
    pokelar_porygon_write($pdo,$tid,['db-pkmn-99301'],'master');
    pokelar_entity_operation($pdo,$master,$resolve,true);
    check_terminal(array_column(pokelar_terminal_player($pdo,$actor,$digital)['documents'],'id')===[99301],'Porygon grant respects document policy');
    pokelar_porygon_write($pdo,$tid,['db-pkmn-99301','db-pkmn-99304'],'master');
    $trainerWill=(int)$pdo->query("SELECT will_current FROM trainers WHERE id=$tid")->fetchColumn();
    $fate=$digitalBody;$fate['requestKey']='r04-porygon-terminal-fate';$fate['roll']=['mode'=>'successes','successes'=>1,'pokemonId'=>99304,'pushFate'=>true];
    $fateAttempt=pokelar_entity_operation($pdo,$actor,$fate,true)['operation'];
    check_terminal($fateAttempt['result']['pokemonId']===99304&&$fateAttempt['result']['pool']===3&&$fateAttempt['result']['will']['pokemonId']===99304,'Pushing Fate belongs to the selected evolution');
    check_terminal((int)$pdo->query("SELECT will_current FROM trainer_pokemon WHERE id=99304")->fetchColumn()===1&&(int)$pdo->query("SELECT will_current FROM trainers WHERE id=$tid")->fetchColumn()===$trainerWill,'only Pokemon will spent');
    pokelar_entity_operation($pdo,$master,['action'=>'resolve','id'=>$fateAttempt['id'],'decision'=>'cancel'],true);
    $pdo->exec("UPDATE trainers SET battery_percent=0 WHERE id=$tid");
    check_terminal(pokelar_entity_module_level($pdo,$tid,'master','PORYGON')===0,'dead device denies Porygon');
    $pdo->exec("UPDATE trainers SET battery_percent=100 WHERE id=$tid");
    pokelar_porygon_write($pdo,$tid,[],'master');
    $digitalAccess=pokelar_terminal_player($pdo,$actor,$digital);
    check_terminal(!$digitalAccess['granted']&&$digitalAccess['documents']===[]&&$digitalAccess['actions']===[],'Porygon grant revoked after exit');
    echo "PASS PORYGON hosted capability, authoritative denial, test approval and terminal grant revocation\n";
}finally{$pdo->rollBack();}
