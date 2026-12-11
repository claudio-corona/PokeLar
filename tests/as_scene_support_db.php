<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\w-]+/maria\.sock$~D',$argv[1]??''))exit(2);
$db=$argv[2]??'';
if(!in_array($db,['pokelar_cam_fresh','pokelar_cam_restore'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
require_once __DIR__.'/../public/api/bootstrap.php';
require_once __DIR__.'/../public/api/db_ops.php';
require_once __DIR__.'/../public/api/campaign_activity_support.php';
require_once __DIR__.'/../public/api/campaign_activity_sessions.php';
require_once __DIR__.'/../public/api/campaign_battle.php';
function asg_check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
function asg_refuse(callable $fn,int $code):void{
    try{$fn();}catch(DomainException $e){asg_check($e->getCode()===$code,'wrong rejection '.$e->getCode().' '.$e->getMessage());return;}
    throw new RuntimeException('Expected rejection '.$code);
}
$pdo->beginTransaction();
try{
    $scope=str_repeat('e',32);$other=str_repeat('f',32);
    $pdo->prepare("INSERT INTO campaign_config(id,campaign_name,data_mode,campaign_hour) VALUES (?,'AS scene A','db_only',0),(?,'AS scene B','db_only',0)")->execute([$scope,$other]);
    $pdo->prepare("INSERT INTO trainers(id,campaign_id,trnr_code,name,trainer_type) VALUES (98501,?,'AS-G-A','A','PG'),(98502,?,'AS-G-B','B','PG'),(98503,?,'AS-G-C','C','PG')")->execute([$scope,$scope,$other]);
    $pdo->prepare("INSERT INTO locations(id,campaign_id,slug,name,is_published,is_secret) VALUES(98501,?,'as-g-room','Room',1,0),(98502,?,'as-g-away','Away',1,0)")->execute([$scope,$scope]);
    $pdo->prepare("INSERT INTO trainer_pokemon(id,campaign_id,trainer_id,name,hp_current,is_reserve) VALUES (98501,?,98501,'Own fixture',4,0),(98502,?,98502,'Other fixture',4,0),(98503,?,98503,'Foreign fixture',4,0)")->execute([$scope,$scope,$other]);
    $pdo->prepare("INSERT INTO location_positions(campaign_id,public_key,trainer_id,location_id) VALUES (?,'00000000-0000-4000-8000-000000098501',98501,98501),(?,'00000000-0000-4000-8000-000000098502',98502,98501)")->execute([$scope,$scope]);
    $pdo->prepare("INSERT INTO location_positions(campaign_id,public_key,pokemon_id,location_id,pokemon_mode) VALUES (?,'00000000-0000-4000-8000-000000098503',98501,98501,'follow'),(?,'00000000-0000-4000-8000-000000098504',98502,98501,'stay')")->execute([$scope,$scope]);
    $actor=(string)$pdo->query('SELECT id FROM app_users ORDER BY id LIMIT 1')->fetchColumn();
    $m=['role'=>'master','write'=>true,'campaignId'=>$scope,'userId'=>$actor];
    $p=['role'=>'trainer','write'=>true,'campaignId'=>$scope,'trainerId'=>'98501','userId'=>$actor];
    pokelar_as_set_window($pdo,$m,0,true,'0');pokelar_as_set_budget($pdo,$m,98501,0,8,true,'0');
    $approved=static fn()=>['approved'=>true,'requirementClass'=>'noncritical_capability'];
    $die=['pokemonId'=>98501,'mode'=>'die'];$req=['pokemonId'=>98501,'mode'=>'requirement','requirementKey'=>'reach'];
    asg_check(pokelar_as_pokemon_support($pdo,$p,[],null,$approved)===['pokemonId'=>null,'bonusDice'=>0,'substitution'=>null],'no support');
    asg_check(pokelar_as_pokemon_support($pdo,$p,$die,null,$approved)===['pokemonId'=>98501,'bonusDice'=>1,'substitution'=>null],'one die');
    asg_check(pokelar_as_pokemon_support($pdo,$p,$req,null,$approved)===['pokemonId'=>98501,'bonusDice'=>0,'substitution'=>'reach'],'one capability instead of die');
    asg_refuse(fn()=>pokelar_as_pokemon_support($pdo,$p,$die+['requirementKey'=>'reach'],null,$approved),400);
    asg_refuse(fn()=>pokelar_as_pokemon_support($pdo,$p,$req,null,static fn()=>['approved'=>true,'requirementClass'=>'ingredient']),403);
    asg_refuse(fn()=>pokelar_as_pokemon_support($pdo,$p,$die,null,static fn()=>['approved'=>false]),403);
    asg_refuse(fn()=>pokelar_as_pokemon_support($pdo,$p,['pokemonId'=>98502,'mode'=>'die'],null,$approved),404);
    asg_refuse(fn()=>pokelar_as_pokemon_support($pdo,$p,['pokemonId'=>98503,'mode'=>'die'],98503,$approved),404);
    asg_check(pokelar_as_pokemon_support($pdo,$p,['pokemonId'=>98502,'mode'=>'die'],98502,$approved)['bonusDice']===1,'trusted consenting helper owner');
    $pdo->exec('UPDATE trainer_pokemon SET hp_current=0 WHERE id=98501');
    asg_refuse(fn()=>pokelar_as_pokemon_support($pdo,$p,$die,null,$approved),404);
    $pdo->exec('UPDATE trainer_pokemon SET hp_current=4,is_reserve=1 WHERE id=98501');
    asg_refuse(fn()=>pokelar_as_pokemon_support($pdo,$p,$die,null,$approved),404);
    $pdo->exec('UPDATE trainer_pokemon SET is_reserve=0 WHERE id=98501');
    $pdo->exec('UPDATE location_positions SET location_id=98502 WHERE pokemon_id=98501');
    asg_refuse(fn()=>pokelar_as_pokemon_support($pdo,$p,$die,null,$approved),409);
    $pdo->exec('UPDATE location_positions SET location_id=98501 WHERE pokemon_id=98501');
    // Canonical battle state fixture, not a full combat lifecycle.
    $state=['participants'=>['p:98501'=>['kind'=>'pokemon','sourceId'=>98501,'trainerId'=>98501]],'sceneEnded'=>false];
    $q=$pdo->prepare("INSERT INTO battle_encounters(campaign_id,name,status,state_json) VALUES(?,'AS scene','ended',?)");
    $q->execute([$scope,json_encode($state,JSON_THROW_ON_ERROR)]);$bid=(int)$pdo->lastInsertId();
    asg_refuse(fn()=>pokelar_as_assert_idle($pdo,$scope,98501),409);
    asg_refuse(fn()=>pokelar_as_pokemon_support($pdo,$p,$die,null,$approved),409);
    pokelar_as_assert_idle($pdo,$scope,98502);
    $state['sceneEnded']=true;$pdo->prepare('UPDATE battle_encounters SET state_json=? WHERE id=?')->execute([json_encode($state,JSON_THROW_ON_ERROR),$bid]);
    pokelar_as_assert_idle($pdo,$scope,98501);
    $cmd=['day'=>0,'windowRevision'=>'1','budgetRevision'=>'1','authorization'=>'fixture'];
    $open=pokelar_as_session_start($pdo,$p,'repair','fixture-guard-start',$cmd,static fn()=>['costUT'=>2],static fn()=>['phase'=>'fixture']);
    $candidate=['participants'=>['p:98501'=>['kind'=>'pokemon','sourceId'=>98501,'trainerId'=>98501]]];
    asg_refuse(fn()=>pokelar_cam_battle_assert_exclusive_scene($pdo,$scope,$bid,$candidate),409);
    pokelar_as_assert_battle_admission($pdo,$scope,[98502]);
    pokelar_as_assert_battle_admission($pdo,$other,[98503]);
    pokelar_as_session_advance($pdo,$p,$open['id'],'fixture-guard-finish',['revision'=>0,'windowRevision'=>'1'],static fn()=>['status'=>'failed','result'=>[]]);
    pokelar_cam_battle_assert_exclusive_scene($pdo,$scope,$bid,$candidate);
    asg_check(pokelar_as_budget($pdo,$scope,98501,0)['spentUT']===2,'no separate Pokemon debit');
    echo "R05.1c reciprocal scoped scene guards and AS10 support policy PASS (synthetic domain authorization)\n";
}finally{$pdo->rollBack();}
