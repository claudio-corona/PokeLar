<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\w-]+/maria\.sock$~D',$argv[1]??''))exit(2);
$db=$argv[2]??'';
if(!in_array($db,['pokelar_cam_fresh','pokelar_cam_restore'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
foreach(['bootstrap','db_ops','schema_migrator','campaign_admin','campaign_inventory','progression','type_effectiveness','battle_routes','admin_routes','com_routes','synergy_routes','campaign_http','campaign_device','entity_operations','locations/Runtime','campaign_activity_training','campaign_activity_training_api'] as $m)require_once __DIR__.'/../public/api/'.$m.'.php';
function ast_check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
function ast_deny(callable $fn,int $code):void{try{$fn();}catch(DomainException $e){ast_check($e->getCode()===$code,'wrong error '.$e->getCode().' '.$e->getMessage());return;}throw new RuntimeException('Expected denial '.$code);}
pokelar_as_training_install($pdo,true);
ast_check(pokelar_as_training_install($pdo,true)===[],'repeat schema install');
$pdo->beginTransaction();
try{
    $scope=str_repeat('e',32);$other=str_repeat('f',32);
    $pdo->prepare("INSERT INTO campaign_config(id,campaign_name,data_mode,campaign_hour) VALUES (?,'Training fixture','db_only',0),(?,'Foreign','db_only',0)")->execute([$scope,$other]);
    $pdo->prepare("INSERT INTO trainers(id,campaign_id,trnr_code,name,trainer_type,rank_label,insight,will_current,progression_json) VALUES(98501,?,'AS-T-A','A','PG','Rookie',3,0,?),(98502,?,'AS-T-B','B','PG','Rookie',3,0,NULL)")->execute([$scope,'{"lastTrainingRecoveryDay":9,"keep":7}',$scope]);
    $q=$pdo->prepare("INSERT INTO trainer_pokemon(id,campaign_id,trainer_id,name,rank_label,stats_json,skills_json,training_points,will_current,progression_json) VALUES(?,?,?,?,?,?,?,?,?,?)");
    foreach([[98501,'A','Rookie'],[98502,'B','Standard'],[98503,'C','Rookie']] as [$id,$name,$rank])$q->execute([$id,$scope,98501,$name,$rank,'{"dex":3,"ins":2,"vit":2,"str":2,"spe":2}','{"athletic":1}',10,0,'{"training":{"phase":"pokemon"},"keep":9}']);
    $pdo->prepare("INSERT INTO locations(id,campaign_id,slug,name,is_published,is_secret) VALUES(98501,?,'training-room','Room',1,0)")->execute([$scope]);
    $pdo->prepare("INSERT INTO location_positions(campaign_id,public_key,trainer_id,location_id) VALUES (?,'00000000-0000-4000-8000-000000098501',98501,98501),(?,'00000000-0000-4000-8000-000000098502',98502,98501)")->execute([$scope,$scope]);
    $q=$pdo->prepare("INSERT INTO location_positions(campaign_id,public_key,pokemon_id,location_id,pokemon_mode) VALUES (?,?,?,98501,'follow')");
    foreach([98501,98502,98503] as $i=>$pid)$q->execute([$scope,'00000000-0000-4000-8000-00000009850'.($i+3),$pid]);
    $actor=(string)$pdo->query('SELECT id FROM app_users ORDER BY id LIMIT 1')->fetchColumn();
    $m=['role'=>'master','write'=>true,'campaignId'=>$scope,'userId'=>$actor];
    $p=['role'=>'trainer','write'=>true,'campaignId'=>$scope,'trainerId'=>'98501','userId'=>$actor,'revision'=>'0:0:0'];
    $cut=pokelar_as_training_cutover($pdo,$scope,true);
    ast_check($cut['pokemon']===3&&$cut['trainers']===1,'selective cutover');
    ast_check(json_decode($pdo->query('SELECT progression_json FROM trainer_pokemon WHERE id=98501')->fetchColumn(),true)===['keep'=>9],'other fields retained');
    ast_check((int)$pdo->query('SELECT training_points FROM trainer_pokemon WHERE id=98501')->fetchColumn()===10,'TP retained');
    pokelar_as_set_window($pdo,$m,0,true,'0');pokelar_as_set_budget($pdo,$m,98501,0,8,true,'0');
    $request=['pokemonIds'=>[98501,98502,98503],'description'=>'Exercise','day'=>0,'windowRevision'=>'1','budgetRevision'=>'1'];
    $batch=pokelar_as_training_request($pdo,$p,'training-batch-0001',$request);
    ast_check(count($batch['entries'])===3&&pokelar_as_budget($pdo,$scope,98501,0)['spentUT']===0,'batch free');
    ast_check(pokelar_as_training_request($pdo,$p,'training-batch-0001',$request)===$batch,'request replay');
    $approval=['activity'=>'Obstacle course','difficulty'=>2,'pokemonTest'=>['attribute'=>'dex','skill'=>'athletic','modifier'=>0],'trainerTest'=>['attribute'=>'ins','skill'=>'nature','modifier'=>0]];
    ast_deny(fn()=>pokelar_as_training_decide($pdo,$p,$batch['entries'][0]['id'],'0',$approval),403);
    foreach($batch['entries'] as $e)pokelar_as_training_decide($pdo,$m,$e['id'],'0',$approval);
    $start=function(int $i)use($pdo,$p,$scope,$batch):array{
        $b=pokelar_as_budget($pdo,$scope,98501,0);
        return pokelar_as_training_start($pdo,$p,'training-start-000'.$i,['day'=>0,'windowRevision'=>'1','budgetRevision'=>$b['revision'],'entryId'=>$batch['entries'][$i]['id'],'entryRevision'=>'1']);
    };
    $roll=function(array $r,int $n,string $key)use($pdo,$p):array{
        return pokelar_as_training_roll($pdo,$p,$r['id'],$key,['revision'=>$r['revision'],'windowRevision'=>'1','phase'=>$r['result']['phase'],'attempt'=>$r['result']['attempt'],'mode'=>'successes','evidence'=>$n]);
    };
    $a=$start(0);ast_check($a['result']['pool']===4&&$a['day']===0,'canonical sheet pool day zero');
    $retry=$roll($a,0,'training-roll-0001');ast_check($retry['result']['attempt']===2&&$retry['status']==='started','second attempt');
    $trainer=$roll($retry,2,'training-roll-0002');ast_check($trainer['result']['phase']==='trainer','trainer phase');
    $end=$roll($trainer,0,'training-roll-0003');ast_check($end['status']==='succeeded'&&$end['result']['earned']===2,'zero trainer successes still awards difficulty');
    ast_check($roll($trainer,0,'training-roll-0003')===$end,'exact terminal replay');
    ast_check((int)$pdo->query('SELECT training_points FROM trainer_pokemon WHERE id=98501')->fetchColumn()===12,'TP once');
    ast_check((int)$pdo->query('SELECT will_current FROM trainers WHERE id=98501')->fetchColumn()===2,'trainer will once day zero');
    $b=$start(1);$b=$roll($b,2,'training-roll-0004');$b=$roll($b,1,'training-roll-0005');
    ast_check($b['result']['earned']===1&&(int)$pdo->query('SELECT will_current FROM trainers WHERE id=98501')->fetchColumn()===2,'half TP and no second trainer recovery');
    ast_check((int)$pdo->query('SELECT will_current FROM trainer_pokemon WHERE id=98502')->fetchColumn()===2,'pokemon recovery');
    $c=$start(2);$c=$roll($c,0,'training-roll-0006');$c=$roll($c,0,'training-roll-0007');
    ast_check($c['status']==='failed'&&(int)$pdo->query('SELECT training_points FROM trainer_pokemon WHERE id=98503')->fetchColumn()===10,'two failures no award');
    ast_check(pokelar_as_budget($pdo,$scope,98501,0)['spentUT']===6,'one debit per pokemon');
    ast_deny(fn()=>pokelar_as_training_unused($pdo,$scope,98501,0),409);
    ast_check(pokelar_as_training_cutover($pdo,$scope,true)['alreadyApplied']&&json_decode($pdo->query('SELECT progression_json FROM trainers WHERE id=98501')->fetchColumn(),true)['lastTrainingRecoveryDay']===0,'cutover never clears new marker');
    $catalog=pokelar_as_training_api($pdo,$p,'GET','/activities/training');
    ast_check(count($catalog['entries'])===3&&$catalog['pokemon']===[]&&$catalog['entries'][0]['session']['status']==='failed','own training catalogue');
    $other=$p;$other['trainerId']='98502';
    ast_check(pokelar_as_training_api($pdo,$other,'GET','/activities/training')['entries']===[],'other PG not visible');
    ast_check(count(pokelar_as_training_api($pdo,$m,'GET','/admin/activities/training')['entries'])===3,'master catalogue');
    ast_deny(fn()=>pokelar_as_training_api($pdo,$p,'GET','/admin/activities/training'),403);
    ast_deny(fn()=>pokelar_as_training_api($pdo,$p,'POST','/activities/training/roll',['requestKey'=>'training-forged-001','sessionId'=>$a['id'],'command'=>[],'pool'=>99]),400);
    // Real CAM membership needed for Master resume; same actor/revision
    // remains bound across the narrative day change.
    $pdo->exec("INSERT INTO app_users(id,email,google_sub,role,status,platform_role) VALUES (98501,'as-training-pg@fixture.invalid','as-training-pg','trainer','active','standard')");
    $pdo->prepare("INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status,trainer_id) VALUES (?,98501,'trainer','active',98501)")->execute([$scope]);
    $p=pokelar_entity_op_actor($pdo,$scope,98501,'98501');
    $roll=function(array $r,int $n,string $key)use($pdo,$p):array{return pokelar_as_training_roll($pdo,$p,$r['id'],$key,['revision'=>$r['revision'],'windowRevision'=>'1','phase'=>$r['result']['phase'],'attempt'=>$r['result']['attempt'],'mode'=>'successes','evidence'=>$n]);};
    $pdo->prepare('UPDATE campaign_config SET campaign_hour=24 WHERE id=?')->execute([$scope]);
    pokelar_as_set_window($pdo,$m,1,true,'0');pokelar_as_set_budget($pdo,$m,98501,1,8,true,'0');
    $r=pokelar_as_training_request($pdo,$p,'training-batch-0002',array_replace($request,['pokemonIds'=>[98501],'day'=>1]));
    $entry=$r['entries'][0]['id'];pokelar_as_training_decide($pdo,$m,$entry,'0',$approval);
    $s=pokelar_as_training_start($pdo,$p,'training-start-day1',['day'=>1,'windowRevision'=>'1','budgetRevision'=>'1','entryId'=>$entry,'entryRevision'=>'1']);
    $s=$roll($s,2,'training-day1-roll1');
    $pdo->prepare('UPDATE campaign_config SET campaign_hour=48 WHERE id=?')->execute([$scope]);
    pokelar_as_set_window($pdo,$m,2,true,'0');pokelar_as_set_budget($pdo,$m,98501,2,8,true,'0');
    $reconcile=['revision'=>$s['revision'],'action'=>'resume','reason'=>'window_or_day','note'=>'Fixture cross-day resume'];
    $res=pokelar_as_training_api($pdo,$m,'POST','/admin/activities/training/reconcile',['sessionId'=>$s['id'],'requestKey'=>'training-resume-01','command'=>$reconcile]);
    ast_check($res['result']===$s['result']&&$res['revision']===$s['revision']+1,'resume same phase and roll history');
    $res=$roll($res,0,'training-day2-roll1');
    ast_check($res['status']==='succeeded'&&pokelar_as_budget($pdo,$scope,98501,1)['spentUT']===2&&pokelar_as_budget($pdo,$scope,98501,2)['spentUT']===0,'resume no second debit');
    ast_deny(fn()=>pokelar_as_training_unused($pdo,$scope,98501,2),409);
    ast_check(json_decode($pdo->query('SELECT progression_json FROM trainers WHERE id=98501')->fetchColumn(),true)['lastTrainingRecoveryDay']===2,'recovery on completion day');
    echo "R05 training API role, catalogue, isolation and cross-day reconciliation PASS\n";
    echo "R05 training batch, Master approval, real progression TP/Will, two attempts, day zero, replay and selective cutover PASS\n";
}finally{$pdo->rollBack();}
