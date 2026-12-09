<?php
declare(strict_types=1);
require_once __DIR__.'/campaign_activity_sessions.php';
require_once __DIR__.'/campaign_activity_training_guard.php';
require_once __DIR__.'/campaign_cf_rules.php';
require_once __DIR__.'/progression.php';
// Only trusted CAM contexts. No HTTP mount until the domain and migration
// tests pass. Requests are free; each Pokémon start is a separate AS debit.
function pokelar_as_training_install(PDO $pdo,bool $approved=false):array{
    if(PHP_SAPI!=='cli'||$pdo->inTransaction()||!$approved||!pokelar_as_control_ready($pdo))throw new LogicException('R05 explicit offline approval and AS control required');
    $sql=file_get_contents(__DIR__.'/../../database/migrations/activities/07_training.sql');
    if($sql===false)throw new RuntimeException('Training schema missing');
    $applied=[];
    foreach(explode(';',$sql) as $stmt){
        $stmt=trim($stmt);if($stmt==='')continue;
        if(!preg_match('/^CREATE TABLE IF NOT EXISTS (as_training_cutover|as_training_batches|as_training_entries) \(/D',$stmt,$m))throw new LogicException('Unexpected training DDL');
        if(!pokelar_cam_schema_table($pdo,$m[1])){$pdo->exec($stmt);$applied[]=$m[1];}
    }
    foreach(['as_training_cutover','as_training_batches','as_training_entries'] as $t){
        if(strtolower((string)pokelar_cam_schema_table($pdo,$t))!=='innodb')throw new RuntimeException('Invalid training storage');
        pokelar_cam_assert_col($pdo,$t,'campaign_id','varchar(32)',false,'utf8mb4_unicode_ci');
    }
    foreach([
        ['as_training_cutover','PRIMARY',['campaign_id']],
        ['as_training_batches','PRIMARY',['id']],['as_training_batches','uq_as_train_batch_request',['campaign_id','actor_user_id','request_key']],
        ['as_training_batches','uq_as_train_batch_scope',['campaign_id','id','canonical_day']],
        ['as_training_entries','PRIMARY',['id']],['as_training_entries','uq_as_train_batch_pokemon',['campaign_id','batch_id','pokemon_id']],
        ['as_training_entries','uq_as_train_pokemon_day',['campaign_id','pokemon_id','charged_day']],['as_training_entries','uq_as_train_operation',['campaign_id','operation_id']]
    ] as [$t,$key,$columns])pokelar_cam_schema_index($pdo,$t,$key,$columns,true,$applied);
    pokelar_cam_schema_fk($pdo,'as_training_cutover','fk_as_train_cutover_campaign',['campaign_id'],'campaign_config',['id'],$applied);
    pokelar_cam_schema_fk($pdo,'as_training_batches','fk_as_train_batch_trainer',['campaign_id','trainer_id'],'trainers',['campaign_id','id'],$applied);
    pokelar_cam_schema_fk($pdo,'as_training_entries','fk_as_train_entry_batch',['campaign_id','batch_id','canonical_day'],'as_training_batches',['campaign_id','id','canonical_day'],$applied);
    pokelar_cam_schema_fk($pdo,'as_training_entries','fk_as_train_entry_pokemon',['campaign_id','pokemon_id'],'trainer_pokemon',['campaign_id','id'],$applied);
    pokelar_cam_schema_fk($pdo,'as_training_entries','fk_as_train_entry_operation',['campaign_id','operation_id','canonical_day'],'as_operations',['campaign_id','id','canonical_day'],$applied);
    return $applied;
}
/** Explicit offline per-campaign AS15 cutover, under maintenance lock
 * and caller's transaction. No implicit activation or historical TP reset. */
function pokelar_as_training_cutover(PDO $pdo,string $scope,bool $approved=false):array{
    if(PHP_SAPI!=='cli'||!$approved||!$pdo->inTransaction()||!pokelar_cam_valid_id($scope))throw new LogicException('Explicit AS15 offline transaction required');
    pokelar_as_root($pdo,$scope);
    if(pokelar_as_training_cutover_done($pdo,$scope))return ['alreadyApplied'=>true,'pokemon'=>0,'trainers'=>0];
    $changes=[];
    foreach(['trainers'=>'lastTrainingRecoveryDay','trainer_pokemon'=>'training'] as $table=>$field){
        $q=$pdo->prepare("SELECT id,progression_json FROM $table WHERE campaign_id=? ORDER BY id FOR UPDATE");$q->execute([$scope]);
        foreach($q->fetchAll(PDO::FETCH_ASSOC) as $r){
            if($r['progression_json']===null)continue;
            $state=json_decode($r['progression_json'],false,512,JSON_THROW_ON_ERROR);
            if(!is_object($state)&&$state!==[])throw new RuntimeException('Invalid legacy progression JSON');
            if(is_object($state)&&property_exists($state,$field)){unset($state->$field);$changes[]=[$table,$r['id'],json_encode($state,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE)];}
        }
    }
    $pdo->exec('SAVEPOINT as15_cutover');
    try{
        $counts=['alreadyApplied'=>false,'pokemon'=>0,'trainers'=>0];
        foreach($changes as [$table,$id,$json]){
            $pdo->prepare("UPDATE $table SET progression_json=? WHERE campaign_id=? AND id=?")->execute([$json,$scope,$id]);
            $counts[$table==='trainers'?'trainers':'pokemon']++;
        }
        $pdo->prepare('INSERT INTO as_training_cutover(campaign_id) VALUES(?)')->execute([$scope]);
        $pdo->exec('RELEASE SAVEPOINT as15_cutover');return $counts;
    }catch(Throwable $e){$pdo->exec('ROLLBACK TO SAVEPOINT as15_cutover');$pdo->exec('RELEASE SAVEPOINT as15_cutover');throw $e;}
}
function pokelar_as_training_ready(PDO $pdo,string $scope):void{
    if(!pokelar_as_control_ready($pdo)||!pokelar_as_training_cutover_done($pdo,$scope)||
        strtolower((string)pokelar_cam_schema_table($pdo,'as_training_batches'))!=='innodb'||strtolower((string)pokelar_cam_schema_table($pdo,'as_training_entries'))!=='innodb')
        throw new DomainException('Allenamento non ancora inizializzato.',503);
}
function pokelar_as_training_subject(PDO $pdo,string $scope,int $tid,int $pid):array{
    $q=$pdo->prepare("SELECT * FROM trainers WHERE campaign_id=? AND id=? AND trainer_type='PG' AND is_archived=0 FOR UPDATE");
    $q->execute([$scope,$tid]);$t=$q->fetch(PDO::FETCH_ASSOC);
    $q=$pdo->prepare('SELECT * FROM trainer_pokemon WHERE campaign_id=? AND trainer_id=? AND id=? AND is_reserve=0 AND hp_current>0 FOR UPDATE');
    $q->execute([$scope,$tid,$pid]);$p=$q->fetch(PDO::FETCH_ASSOC);
    if(!$t||!$p)throw new DomainException('Pokémon non disponibile.',404);
    $q=$pdo->prepare('SELECT location_id FROM location_positions WHERE campaign_id=? AND trainer_id=? FOR UPDATE');$q->execute([$scope,$tid]);$loc=$q->fetchColumn();
    $q=$pdo->prepare('SELECT location_id,pokemon_mode FROM location_positions WHERE campaign_id=? AND pokemon_id=? FOR UPDATE');$q->execute([$scope,$pid]);$pos=$q->fetch(PDO::FETCH_ASSOC);
    if(!$loc||!$pos||(string)$loc!==(string)$pos['location_id']||!in_array($pos['pokemon_mode'],['follow','stay'],true))throw new DomainException('Pokémon non presente.',409);
    pokelar_as_assert_no_battle($pdo,$scope,$tid,$pid);
    $obedience=pokelar_disobedience($p['rank_label'],$t['rank_label']);
    if($obedience===null||$obedience==='high')throw new DomainException('Rango non definito o disobbedienza estrema.',409);
    return ['trainer'=>$t,'pokemon'=>$p,'species'=>pokelar_progression_species($pdo,isset($p['species_id'])?(int)$p['species_id']:null),'obedience'=>$obedience];
}
function pokelar_as_training_unused(PDO $pdo,string $scope,int $pid,int $day):void{
    $q=$pdo->prepare("SELECT e.id FROM as_training_entries e LEFT JOIN as_operations o ON o.campaign_id=e.campaign_id AND o.id=e.operation_id LEFT JOIN as_session_control c ON c.campaign_id=o.campaign_id AND c.operation_id=o.id WHERE e.campaign_id=? AND e.pokemon_id=? AND (e.charged_day=? OR c.execution_day=? OR o.status='started') FOR UPDATE");
    $q->execute([$scope,$pid,$day,$day]);if($q->fetchColumn()!==false)throw new DomainException('Pokémon già allenato o impegnato.',409);
}
function pokelar_as_training_entry(PDO $pdo,string $scope,string $id):array{
    if(pokelar_cam_uint($id)===null||$id==='0')throw new DomainException('Richiesta non valida.',400);
    $q=$pdo->prepare('SELECT e.*,b.trainer_id,b.actor_user_id,b.context_revision,b.description FROM as_training_entries e JOIN as_training_batches b ON b.campaign_id=e.campaign_id AND b.id=e.batch_id WHERE e.campaign_id=? AND e.id=? FOR UPDATE');
    $q->execute([$scope,$id]);$e=$q->fetch(PDO::FETCH_ASSOC);if(!$e)throw new DomainException('Richiesta non disponibile.',404);return $e;
}
function pokelar_as_training_batch_view(PDO $pdo,string $scope,string $id):array{
    $q=$pdo->prepare('SELECT id,pokemon_id,status,revision,operation_id FROM as_training_entries WHERE campaign_id=? AND batch_id=? ORDER BY id');
    $q->execute([$scope,$id]);return ['ok'=>true,'id'=>$id,'entries'=>array_map(static fn($r)=>['id'=>(string)$r['id'],'pokemonId'=>(int)$r['pokemon_id'],'status'=>$r['status'],'revision'=>(string)$r['revision'],'operationId'=>$r['operation_id']===null?null:(string)$r['operation_id']],$q->fetchAll(PDO::FETCH_ASSOC))];
}
function pokelar_as_training_request(PDO $pdo,array $ctx,string $key,array $cmd):array{
    [$scope,$tid,$actor]=pokelar_as_session_actor($pdo,$ctx,true);pokelar_as_training_ready($pdo,$scope);pokelar_as_request_key($key);
    $ids=$cmd['pokemonIds']??null;$desc=$cmd['description']??null;$day=$cmd['day']??null;
    if(array_diff(array_keys($cmd),['pokemonIds','description','day','windowRevision','budgetRevision'])||
        !is_array($ids)||!array_is_list($ids)||!$ids||count($ids)>50||!is_string($desc)||trim($desc)===''||mb_strlen($desc)>1000||!is_int($day)||$day<0)
        throw new DomainException('Richiesta allenamento non valida.',400);
    foreach($ids as $pid)if(!is_int($pid)||$pid<1)throw new DomainException('Pokémon non valido.',400);
    if(count(array_unique($ids))!==count($ids))throw new DomainException('Pokémon duplicato.',400);
    $hash=pokelar_as_command_hash('training-batch',$cmd);
    $q=$pdo->prepare('SELECT * FROM as_training_batches WHERE campaign_id=? AND actor_user_id=? AND request_key=? FOR UPDATE');$q->execute([$scope,$actor,$key]);$old=$q->fetch(PDO::FETCH_ASSOC);
    if($old){if((int)$old['trainer_id']!==$tid||!hash_equals($old['payload_hash'],$hash))throw new DomainException('Richiesta già utilizzata.',409);return pokelar_as_training_batch_view($pdo,$scope,(string)$old['id']);}
    pokelar_as_require_current($pdo,$scope,$day);$w=pokelar_as_window($pdo,$scope,$day);$b=pokelar_as_budget($pdo,$scope,$tid,$day);
    if(!$w['enabled']||!$b['enabled'])throw new DomainException('Attività chiuse.',403);
    if($w['revision']!==($cmd['windowRevision']??null)||$b['revision']!==($cmd['budgetRevision']??null)||2*count($ids)>$b['remainingUT'])
        throw new DomainException('Budget o contesto modificato.',409);
    pokelar_as_assert_idle($pdo,$scope,$tid);
    foreach($ids as $pid){pokelar_as_training_subject($pdo,$scope,$tid,$pid);pokelar_as_training_unused($pdo,$scope,$pid,$day);}
    $pdo->exec('SAVEPOINT as_training_batch');
    try{
        $pdo->prepare('INSERT INTO as_training_batches(campaign_id,trainer_id,actor_user_id,context_revision,canonical_day,request_key,payload_hash,description) VALUES(?,?,?,?,?,?,?,?)')->execute([$scope,$tid,$actor,$ctx['revision']??'',$day,$key,$hash,trim($desc)]);
        $id=$pdo->lastInsertId();$q=$pdo->prepare('INSERT INTO as_training_entries(campaign_id,batch_id,pokemon_id,canonical_day) VALUES(?,?,?,?)');
        foreach($ids as $pid)$q->execute([$scope,$id,$pid,$day]);
        $out=pokelar_as_training_batch_view($pdo,$scope,$id);$pdo->exec('RELEASE SAVEPOINT as_training_batch');return $out;
    }catch(Throwable $e){$pdo->exec('ROLLBACK TO SAVEPOINT as_training_batch');$pdo->exec('RELEASE SAVEPOINT as_training_batch');throw $e;}
}
function pokelar_as_training_test(PDO $pdo,array $subject,array $test,bool $pokemon):int{
    if(array_diff(array_keys($test),['attribute','skill','modifier'])||!is_int($test['modifier']??null)||abs($test['modifier'])>50)throw new DomainException('Prova non valida.',400);
    $row=pokelar_campaign_project($pdo,$subject[$pokemon?'pokemon':'trainer'],$pokemon);
    $traits=$pokemon?pokelar_pokemon_traits($row,$subject['species']):pokelar_trainer_traits($row,pokelar_own_skills($pdo,(int)$row['id']));
    $pool=pokelar_training_pool($traits,pokelar_rank_index($row['rank_label']),$test['attribute']??null,$test['skill']??null,$pokemon)+$test['modifier'];
    if($pool<0||$pool>50)throw new DomainException('Riserva non valida.',409);
    return $pool;
}
function pokelar_as_training_decide(PDO $pdo,array $ctx,string $id,string $revision,?array $approval):array{
    $scope=pokelar_as_scope($pdo,$ctx,true);$root=pokelar_as_root($pdo,$scope);pokelar_as_training_ready($pdo,$scope);
    if($root['status']!=='active')throw new DomainException('Campagna non disponibile.',403);
    $e=pokelar_as_training_entry($pdo,$scope,$id);
    if($e['status']!=='requested'||(string)$e['revision']!==$revision)throw new DomainException('Richiesta modificata.',409);
    if($approval!==null){
        pokelar_as_require_current($pdo,$scope,(int)$e['canonical_day']);
        if(array_diff(array_keys($approval),['activity','difficulty','pokemonTest','trainerTest'])||!is_string($approval['activity']??null)||trim($approval['activity'])===''||mb_strlen($approval['activity'])>1000||
            !is_int($approval['difficulty']??null)||$approval['difficulty']<1||$approval['difficulty']>50||!is_array($approval['pokemonTest']??null)||!is_array($approval['trainerTest']??null))
            throw new DomainException('Sfida non valida.',400);
        $subject=pokelar_as_training_subject($pdo,$scope,(int)$e['trainer_id'],(int)$e['pokemon_id']);
        pokelar_as_training_unused($pdo,$scope,(int)$e['pokemon_id'],(int)$e['canonical_day']);
        pokelar_as_training_test($pdo,$subject,$approval['pokemonTest'],true);pokelar_as_training_test($pdo,$subject,$approval['trainerTest'],false);
    }
    $status=$approval===null?'declined':'approved';
    $pdo->prepare('UPDATE as_training_entries SET status=?,approval_json=?,revision=revision+1 WHERE campaign_id=? AND id=?')->execute([$status,$approval===null?null:json_encode($approval,JSON_THROW_ON_ERROR),$scope,$id]);
    pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$scope,'as.training.decide','as_training_entry',$id,['status'=>$status]);
    return ['ok'=>true,'id'=>$id,'status'=>$status,'revision'=>(string)((int)$revision+1)];
}
function pokelar_as_training_start(PDO $pdo,array $ctx,string $key,array $cmd):array{
    if(array_diff(array_keys($cmd),['day','windowRevision','budgetRevision','entryId','entryRevision'])||!is_string($cmd['entryId']??null)||!is_string($cmd['entryRevision']??null))
        throw new DomainException('Allenamento non valido.',400);
    return pokelar_as_session_start($pdo,$ctx,'pokemon_training',$key,$cmd,
        function(PDO $db,array $context,array $command):array{
            $scope=$context['campaignId'];pokelar_as_training_ready($db,$scope);
            $e=pokelar_as_training_entry($db,$scope,$command['entryId']);
            if((string)$e['trainer_id']!==$context['trainerId']||(string)$e['actor_user_id']!==$context['userId'])throw new DomainException('Richiesta non disponibile.',404);
            if($e['status']!=='approved'||(string)$e['revision']!==$command['entryRevision']||(int)$e['canonical_day']!==$command['day']||$e['context_revision']!==($context['revision']??''))
                throw new DomainException('Autorizzazione non più valida.',409);
            $s=pokelar_as_training_subject($db,$scope,(int)$e['trainer_id'],(int)$e['pokemon_id']);pokelar_as_training_unused($db,$scope,(int)$e['pokemon_id'],$command['day']);
            $a=json_decode($e['approval_json'],true,512,JSON_THROW_ON_ERROR);
            $pool=pokelar_as_training_test($db,$s,$a['pokemonTest'],true);pokelar_as_training_test($db,$s,$a['trainerTest'],false);
            return ['costUT'=>2,'requiresDevice'=>false,'entry'=>$e,'approval'=>$a,'pool'=>$pool,'obedience'=>$s['obedience']];
        },
        function(PDO $db,array $context,array $p,string $op):array{
            $e=$p['entry'];$q=$db->prepare("UPDATE as_training_entries SET status='started',operation_id=?,charged_day=canonical_day,revision=revision+1 WHERE campaign_id=? AND id=? AND status='approved'");
            $q->execute([$op,$context['campaignId'],$e['id']]);if($q->rowCount()!==1)throw new LogicException('Missing training link');
            return ['pokemonId'=>(int)$e['pokemon_id'],'activity'=>$p['approval']['activity'],'difficulty'=>$p['approval']['difficulty'],
                'phase'=>'pokemon','attempt'=>1,'test'=>$p['approval']['pokemonTest'],'pool'=>$p['pool'],'rolls'=>[],'reducedAward'=>$p['obedience']==='low','earned'=>0];
        });
}
function pokelar_as_training_roll(PDO $pdo,array $ctx,string $id,string $key,array $cmd,?callable $random=null):array{
    if(array_diff(array_keys($cmd),['revision','windowRevision','phase','attempt','mode','evidence'])||!in_array($cmd['mode']??null,['digital','manual','successes'],true)||!is_int($cmd['attempt']??null))
        throw new DomainException('Prova non valida.',400);
    return pokelar_as_session_advance($pdo,$ctx,$id,$key,$cmd,function(PDO $db,array $context,array $op,array $command)use($random):array{
        $scope=$context['campaignId'];pokelar_as_training_ready($db,$scope);
        if($op['kind']!=='pokemon_training')throw new DomainException('Sessione non disponibile.',404);
        $q=$db->prepare("SELECT * FROM as_training_entries WHERE campaign_id=? AND operation_id=? AND status='started' FOR UPDATE");
        $q->execute([$scope,$op['id']]);$e=$q->fetch(PDO::FETCH_ASSOC);if(!$e)throw new DomainException('Sessione da riconciliare.',409);
        $batch=pokelar_as_training_entry($db,$scope,(string)$e['id']);
        if((string)$batch['actor_user_id']!==$context['userId']||$batch['context_revision']!==($context['revision']??''))throw new DomainException('Autorizzazione cambiata.',409);
        $control=pokelar_as_control_row($db,$scope,(string)$op['id']);
        if(!$control)throw new DomainException('Allenamento da riconciliare.',409);
        $last=pokelar_as_session_step_row($db,$scope,(string)$op['id']);$state=json_decode($last['result_json'],true,512,JSON_THROW_ON_ERROR);
        if($state['phase']!==($command['phase']??null)||$state['attempt']!==$command['attempt'])throw new DomainException('Fase modificata.',409);
        $s=pokelar_as_training_subject($db,$scope,(int)$op['trainer_id'],(int)$e['pokemon_id']);
        $a=json_decode($e['approval_json'],true,512,JSON_THROW_ON_ERROR);$pokemon=$state['phase']==='pokemon';
        $test=$a[$pokemon?'pokemonTest':'trainerTest'];$pool=pokelar_as_training_test($db,$s,$test,$pokemon);
        if($pool!==$state['pool'])throw new DomainException('Riserva modificata: riconciliazione Master necessaria.',409);
        $roll=pokelar_cf_roll($pool,$command['mode'],$command['evidence']??null,$random);$state['rolls'][]=$roll+['phase'=>$state['phase'],'attempt'=>$state['attempt'],'pool'=>$pool];
        $status='started';
        if($pokemon){
            if($roll['successes']>=$a['difficulty']){
                $state['phase']='trainer';$state['attempt']=1;$state['test']=$a['trainerTest'];$state['pool']=pokelar_as_training_test($db,$s,$a['trainerTest'],false);
            }elseif($state['attempt']===1)$state['attempt']=2;
            else{$state['phase']='failed';$status='failed';}
        }else{
            $delta=$roll['successes']+$a['difficulty'];
            if($state['reducedAward']||$s['obedience']==='low')$delta=intdiv($delta,2);
            $points=(int)$s['pokemon']['training_points']+$delta;if($points>4294967295)throw new DomainException('Saldo TP fuori intervallo.',409);
            $p=$s['pokemon'];$t=$s['trainer'];$day=(int)$control['execution_day'];
            $max=pokelar_pokemon_derived($p,$s['species'],pokelar_defense_mode($db,$scope))['maxWill']??(int)$p['will_max'];
            $db->prepare('UPDATE trainer_pokemon SET training_points=?,will_current=LEAST(COALESCE(will_current,0)+2,?) WHERE campaign_id=? AND id=?')->execute([$points,$max,$scope,$p['id']]);
            $ts=pokelar_progression_state($t);
            if(!isset($ts['lastTrainingRecoveryDay'])||$day>(int)$ts['lastTrainingRecoveryDay']){
                $traits=pokelar_trainer_traits($t,pokelar_own_skills($db,(int)$t['id']));
                $max=pokelar_derived($traits['attributes'],$traits['skills'],$t['rank_label'],null,pokelar_defense_mode($db,$scope))['maxWill']??(int)$t['will_max'];
                $ts['lastTrainingRecoveryDay']=$day;
                $db->prepare('UPDATE trainers SET will_current=LEAST(COALESCE(will_current,0)+2,?),progression_json=? WHERE campaign_id=? AND id=?')->execute([$max,pokelar_json_encode_nullable($ts),$scope,$t['id']]);
            }
            $state['phase']='complete';$state['earned']=$delta;$status='succeeded';
            $historyKey=hash('sha256','as-training:'.$scope.':'.$op['id']);
            $db->prepare('INSERT INTO pokemon_training_history(pokemon_id,request_id,actor_email,action,points_delta,points_after,details_json) VALUES(?,?,?,?,?,?,?)')
                ->execute([$p['id'],$historyKey,'','train_roll',$delta,$points,json_encode(['asOperationId'=>(string)$op['id'],'gameDay'=>$day,'earned'=>$delta],JSON_THROW_ON_ERROR)]);
        }
        return ['status'=>$status,'result'=>$state];
    });
}

/** Verify real loss of access, not an arbitrary Master cancellation. */
function pokelar_as_training_actor_current(PDO $pdo,string $scope,array $entry):bool{
    $q=$pdo->prepare("SELECT u.auth_revision,m.revision,c.lifecycle_revision FROM app_users u JOIN campaign_memberships m ON m.user_id=u.id JOIN campaign_config c ON c.id=m.campaign_id WHERE c.id=? AND m.trainer_id=? AND u.id=? AND u.status='active' AND m.status='active' AND m.campaign_role='trainer' FOR UPDATE");
    $q->execute([$scope,$entry['trainer_id'],$entry['actor_user_id']]);$r=$q->fetch(PDO::FETCH_ASSOC);
    return $r&&($r['auth_revision'].':'.$r['revision'].':'.$r['lifecycle_revision'])===$entry['context_revision'];
}
function pokelar_as_training_reconcile(PDO $pdo,array $ctx,string $id,string $key,array $cmd):array{
    return pokelar_as_master_reconcile($pdo,$ctx,$id,$key,$cmd,function(PDO $db,array $context,array $op,array $decision):bool{
        if($op['kind']!=='pokemon_training')return false;
        $scope=$op['campaign_id'];pokelar_as_training_ready($db,$scope);
        $q=$db->prepare('SELECT e.id FROM as_training_entries e WHERE e.campaign_id=? AND e.operation_id=? AND e.status=\'started\' FOR UPDATE');
        $q->execute([$scope,$op['id']]);$id=$q->fetchColumn();if($id===false)return false;
        $e=pokelar_as_training_entry($db,$scope,(string)$id);
        $access=pokelar_as_training_actor_current($db,$scope,$e);
        if($decision['action']==='force_close'){
            if($decision['reason']==='access_revoked')return !$access;
            if($decision['reason']!=='domain_impossible')return false;
            $q=$db->prepare("SELECT 1 FROM trainer_pokemon p JOIN trainers t ON t.campaign_id=p.campaign_id AND t.id=p.trainer_id WHERE p.campaign_id=? AND p.id=? AND p.trainer_id=? AND t.trainer_type='PG' AND t.is_archived=0 FOR UPDATE");
            $q->execute([$scope,$e['pokemon_id'],$e['trainer_id']]);
            return $q->fetchColumn()===false; // transferred or owner archived, not simply absent
        }
        if(!$access)return false;
        $day=pokelar_as_day_from_hour(pokelar_as_root($db,$scope)['campaign_hour']);
        if($day===null||$day<(int)$op['canonical_day'])return false;
        $q=$db->prepare("SELECT e.id FROM as_training_entries e LEFT JOIN as_session_control c ON c.campaign_id=e.campaign_id AND c.operation_id=e.operation_id WHERE e.campaign_id=? AND e.pokemon_id=? AND e.id<>? AND (e.charged_day=? OR c.execution_day=?) FOR UPDATE");
        $q->execute([$scope,$e['pokemon_id'],$e['id'],$day,$day]);if($q->fetchColumn()!==false)return false;
        $s=pokelar_as_training_subject($db,$scope,(int)$e['trainer_id'],(int)$e['pokemon_id']);
        $last=pokelar_as_session_step_row($db,$scope,(string)$op['id']);$state=json_decode($last['result_json'],true,512,JSON_THROW_ON_ERROR);
        $a=json_decode($e['approval_json'],true,512,JSON_THROW_ON_ERROR);$pokemon=$state['phase']==='pokemon';
        if(!$pokemon&&$state['phase']!=='trainer')return false;
        return pokelar_as_training_test($db,$s,$a[$pokemon?'pokemonTest':'trainerTest'],$pokemon)===$state['pool'];
    });
}
