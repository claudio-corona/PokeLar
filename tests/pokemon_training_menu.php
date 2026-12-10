<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1]??''))exit(2);
foreach(['bootstrap','media_routes','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes'] as $module)require_once __DIR__.'/../public/api/'.$module.'.php';
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
function check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
function denied(callable $run):void{try{$run();}catch(DomainException){return;}throw new RuntimeException('Expected rejected training command');}
$pdo->exec("INSERT INTO trainers(id,trnr_code,name,trainer_type,rank_label) VALUES(1,'TRAIN-1','Trainer','PG','Rookie'),(2,'TRAIN-2','Other','PG','Rookie');
INSERT INTO trainer_pokemon(id,trainer_id,name,rank_label,hp_current,hp_base,will_current,stats_json) VALUES(11,1,'Pokemon','Rookie',10,10,1,'{\"str\":2,\"dex\":2,\"vit\":2,\"ins\":2,\"spe\":2}')");
$master=['id'=>1,'email'=>'master@fixture.test','role'=>'master','trainer_id'=>null];
$player=['id'=>2,'email'=>'player@fixture.test','role'=>'trainer','trainer_id'=>1];
$other=['id'=>3,'email'=>'other@fixture.test','role'=>'trainer','trainer_id'=>2];
$route=['','pokemon','11'];
function command(array $actor,array $body):array{global $pdo,$route;return pokelar_progression_service($pdo,$actor,'POST',$route,$body);}
$request=['action'=>'train_request','requestId'=>'training-player-request','activity'=>'Agilità'];
denied(fn()=>command($other,$request));
command($player,$request);
check(!empty(command($player,$request)['alreadySaved']),'Request replay');
check(json_decode($pdo->query('SELECT progression_json FROM trainer_pokemon WHERE id=11')->fetchColumn(),true)['trainingRequest']['activity']==='Agilità','Player request stored');
$start=['action'=>'train_start','requestId'=>'training-menu-start','activity'=>'Allenamento','gameDay'=>1,'difficulty'=>2,'pokemonTest'=>['dex','alert'],'trainerTest'=>['ins','alert']];
denied(fn()=>command($player,$start));
command($master,$start);
$state=json_decode($pdo->query('SELECT progression_json FROM trainer_pokemon WHERE id=11')->fetchColumn(),true);
check($state['training']['pokemonTest']===['dex','alert']&&$state['training']['trainerTest']===['ins','alert'],'Master configures both tests');
$roll=['action'=>'train_roll','requestId'=>'training-menu-roll1','phase'=>'pokemon','attempt'=>0,'attribute'=>'dex','skill'=>'alert'];
denied(fn()=>command($other,$roll));
denied(fn()=>command($player,array_replace($roll,['attribute'=>'str'])));
command($player,$roll);
$after=$pdo->query('SELECT progression_json FROM trainer_pokemon WHERE id=11')->fetchColumn();
check(!empty(command($player,$roll)['alreadySaved']),'Duplicate roll returns receipt');
check($pdo->query('SELECT progression_json FROM trainer_pokemon WHERE id=11')->fetchColumn()===$after,'Duplicate does not reroll');
denied(fn()=>command($player,array_replace($roll,['requestId'=>'training-menu-stale'])));
// Reuse a saved legacy session awaiting the trainer phase.
$state=json_decode($after,true);$state['training']['phase']='trainer';
$pdo->prepare('UPDATE trainer_pokemon SET progression_json=? WHERE id=11')->execute([json_encode($state)]);
$trainerRoll=['action'=>'train_roll','requestId'=>'training-menu-final','phase'=>'trainer','attempt'=>count($state['training']['rolls']),'attribute'=>'ins','skill'=>'alert'];
command($player,$trainerRoll);
$points=$pdo->query('SELECT training_points FROM trainer_pokemon WHERE id=11')->fetchColumn();
check((int)$points>=2,'Existing training reward applied');
command($player,$trainerRoll);
check($pdo->query('SELECT training_points FROM trainer_pokemon WHERE id=11')->fetchColumn()===$points,'Reward only once');
// Existing, unconfigured session is retained and can be authorized by Master.
$state['training']['phase']='pokemon';$state['training']['rolls']=[];unset($state['training']['trainerTest']);
$pdo->prepare('UPDATE trainer_pokemon SET progression_json=? WHERE id=11')->execute([json_encode($state)]);
denied(fn()=>command($player,array_replace($roll,['requestId'=>'training-menu-noauth'])));
command($master,['action'=>'train_configure','requestId'=>'training-menu-config','pokemonTest'=>['dex','alert'],'trainerTest'=>['ins','alert']]);
check(json_decode($pdo->query('SELECT progression_json FROM trainer_pokemon WHERE id=11')->fetchColumn(),true)['training']['activity']==='Allenamento','Existing session preserved');
echo "PASS original training service: Master configuration, owner rolls, fixed tests, replay, stale attempts, TP once and existing sessions\n";
