<?php
declare(strict_types=1);
// R05.1b persistent-session boundary. Not mounted in HTTP.
// Progression and Entity adapters own authorization, canonical phase and rolls.
require_once __DIR__.'/campaign_activity_operations.php';
require_once __DIR__.'/campaign_activity_control.php';

function pokelar_as_sessions_ready(PDO $pdo):bool{
    return pokelar_as_operations_ready($pdo)&&strtolower((string)pokelar_cam_schema_table($pdo,'as_session_steps'))==='innodb';
}
function pokelar_as_sessions_install(PDO $pdo,bool $offlineApproved=false):array{
    if(PHP_SAPI!=='cli'||$pdo->inTransaction()||!$offlineApproved)throw new LogicException('R05 explicit offline approval required');
    $applied=pokelar_as_operations_install($pdo,true);
    $sql=file_get_contents(__DIR__.'/../../database/migrations/activities/03_sessions.sql');
    if($sql===false||!preg_match('/^CREATE TABLE IF NOT EXISTS as_session_steps \(/D',$sql))throw new RuntimeException('Invalid AS session schema');
    if(!pokelar_cam_schema_table($pdo,'as_session_steps')){$pdo->exec($sql);$applied[]='as_session_steps';}
    if(!pokelar_as_sessions_ready($pdo))throw new RuntimeException('Invalid AS session storage');
    foreach(['operation_id','actor_user_id'] as $col)pokelar_cam_assert_col($pdo,'as_session_steps',$col,'bigint unsigned',false);
    foreach(['canonical_day','step_no'] as $col)pokelar_cam_assert_col($pdo,'as_session_steps',$col,'int unsigned',false);
    pokelar_cam_assert_col($pdo,'as_session_steps','campaign_id','varchar(32)',false,'utf8mb4_unicode_ci');
    pokelar_cam_assert_col($pdo,'as_session_steps','request_key','varchar(80)',false,'ascii_bin');
    pokelar_cam_assert_col($pdo,'as_session_steps','payload_hash','char(64)',false,'ascii_bin');
    pokelar_cam_schema_index($pdo,'as_session_steps','PRIMARY',['campaign_id','operation_id','step_no'],true,$applied);
    pokelar_cam_schema_index($pdo,'as_session_steps','uq_as_step_request',['campaign_id','operation_id','actor_user_id','request_key'],true,$applied);
    pokelar_cam_schema_fk($pdo,'as_session_steps','fk_as_step_operation',['campaign_id','operation_id','canonical_day'],'as_operations',['campaign_id','id','canonical_day'],$applied);
    $q=$pdo->prepare("SELECT 1 FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='as_session_steps' AND CONSTRAINT_NAME='ck_as_step_result' AND CONSTRAINT_TYPE='CHECK'");
    $q->execute();if(!$q->fetchColumn())throw new RuntimeException('Missing AS session check');
    return $applied;
}
function pokelar_as_session_actor(PDO $pdo,array $ctx,bool $write):array{
    if(!pokelar_as_sessions_ready($pdo))throw new DomainException('Sessioni non inizializzate.',503);
    return pokelar_as_operation_actor($pdo,$ctx,$write);
}
function pokelar_as_session_row(PDO $pdo,string $scope,int $tid,string $id):array{
    $q=$pdo->prepare("SELECT * FROM as_operations WHERE campaign_id=? AND trainer_id=? AND id=? AND kind IN ('repair','pokemon_training') FOR UPDATE");
    $q->execute([$scope,$tid,$id]);$row=$q->fetch(PDO::FETCH_ASSOC);
    if(!$row)throw new DomainException('Sessione non disponibile.',404);
    return $row;
}
function pokelar_as_session_step_row(PDO $pdo,string $scope,string $id,?string $actor=null,?string $key=null):?array{
    if($actor!==null&&$key!==null){
        $q=$pdo->prepare('SELECT * FROM as_session_steps WHERE campaign_id=? AND operation_id=? AND actor_user_id=? AND request_key=? FOR UPDATE');
        $q->execute([$scope,$id,$actor,$key]);
    }else{
        $q=$pdo->prepare('SELECT * FROM as_session_steps WHERE campaign_id=? AND operation_id=? ORDER BY step_no DESC LIMIT 1 FOR UPDATE');
        $q->execute([$scope,$id]);
    }
    return $q->fetch(PDO::FETCH_ASSOC)?:null;
}
function pokelar_as_session_projection(array $row,array $step):array{
    return ['ok'=>true,'id'=>(string)$row['id'],'kind'=>$row['kind'],'day'=>(int)$row['canonical_day'],
        'costUT'=>(int)$row['cost_ut'],'revision'=>(int)$step['step_no'],'status'=>$step['status'],
        'result'=>json_decode($step['result_json'],true,512,JSON_THROW_ON_ERROR)];
}
function pokelar_as_session_read(PDO $pdo,array $ctx,string $id):array{
    if(pokelar_cam_uint($id)===null||$id==='0')throw new DomainException('Sessione non valida.',400);
    [$scope,$tid]=pokelar_as_session_actor($pdo,$ctx,false);
    $row=pokelar_as_session_row($pdo,$scope,$tid,$id);
    $step=pokelar_as_session_step_row($pdo,$scope,$id);
    if(!$step||$step['status']!==$row['status'])throw new DomainException('Sessione da riconciliare.',409);
    $view=pokelar_as_session_projection($row,$step);
    $root=pokelar_as_root($pdo,$scope);
    $control=pokelar_as_control_row($pdo,$scope,$id);
    $view['suspended']=$row['status']==='started'&&($control!==null
        ?pokelar_as_control_blocked($pdo,$scope,$tid,$control)
        :(pokelar_as_day_from_hour($root['campaign_hour'])!==(int)$row['canonical_day']||
            !pokelar_as_window($pdo,$scope,(int)$row['canonical_day'])['enabled']||
            !pokelar_as_budget($pdo,$scope,$tid,(int)$row['canonical_day'])['enabled']));
    if($control!==null){
        $view['executionDay']=(int)$control['execution_day'];
        $view['interruption']=$control['interruption'];
    }
    return $view;
}
function pokelar_as_session_append(PDO $pdo,array $row,string $actor,string $key,string $hash,int $step,string $status,array $result):array{
    $json=json_encode($result,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);
    $pdo->prepare('INSERT INTO as_session_steps(campaign_id,operation_id,canonical_day,step_no,actor_user_id,request_key,payload_hash,status,result_json) VALUES(?,?,?,?,?,?,?,?,?)')
        ->execute([$row['campaign_id'],$row['id'],$row['canonical_day'],$step,$actor,$key,$hash,$status,$json]);
    return pokelar_as_session_projection($row,['step_no'=>$step,'status'=>$status,'result_json'=>$json]);
}
/** Start after domain authorization. prepare must revalidate approval, presence,
 * ownership, canonical revision and exact server cost without RNG or writes.
 * start applies canonical attempt/link in this same transaction, returning only
 * a player-safe projection. No client phase/state/authority is trusted. */
function pokelar_as_session_start(PDO $pdo,array $ctx,string $kind,string $key,array $command,callable $prepare,callable $start):array{
    if(!in_array($kind,['repair','pokemon_training'],true))throw new DomainException('Sessione non disponibile.',403);
    pokelar_as_request_key($key);
    if(!is_int($command['day']??null)||$command['day']<0||
        !is_string($command['windowRevision']??null)||pokelar_cam_uint($command['windowRevision'])===null||
        !is_string($command['budgetRevision']??null)||pokelar_cam_uint($command['budgetRevision'])===null)
        throw new DomainException('Contesto non valido.',400);
    $hash=pokelar_as_command_hash($kind,$command);
    [$scope,$tid,$actor]=pokelar_as_session_actor($pdo,$ctx,true);
    $old=pokelar_as_find_operation($pdo,$scope,$actor,$key);
    if($old){
        if((string)$old['trainer_id']!==(string)$tid||$old['kind']!==$kind||!hash_equals($old['payload_hash'],$hash))
            throw new DomainException('Richiesta già utilizzata.',409);
        $step=pokelar_as_session_step_row($pdo,$scope,(string)$old['id'],$actor,$key);
        if(!$step||(int)$step['step_no']!==0||!hash_equals($step['payload_hash'],$hash))throw new DomainException('Sessione da riconciliare.',409);
        return pokelar_as_session_projection($old,$step);
    }
    $day=$command['day'];pokelar_as_require_current($pdo,$scope,$day);
    $window=pokelar_as_window($pdo,$scope,$day);$budget=pokelar_as_budget($pdo,$scope,$tid,$day);
    if(!$window['enabled']||!$budget['enabled'])throw new DomainException('Attività Secondarie chiuse.',403);
    if($window['revision']!==$command['windowRevision']||$budget['revision']!==$command['budgetRevision'])throw new DomainException('Contesto modificato.',409);
    pokelar_as_assert_idle($pdo,$scope,$tid,$kind==='pokemon_training');
    $pdo->exec('SAVEPOINT as_session_start');
    try{
        $plan=$prepare($pdo,$ctx,$command);$cost=$plan['costUT']??null;
        if(!is_int($cost)||$cost<1||$cost>2147483647||($kind==='pokemon_training'&&$cost!==2))throw new LogicException('Invalid session cost');
        if($cost>$budget['remainingUT'])throw new DomainException('UT insufficienti.',409);
        $id=pokelar_as_begin_locked($pdo,$scope,$tid,$actor,$day,$key,$hash,$kind,$budget,$cost,$kind==='pokemon_training');
        $row=pokelar_as_session_row($pdo,$scope,$tid,$id);
        pokelar_as_control_start($pdo,$scope,$tid,$id,$day,$window,$plan);
        $result=$start($pdo,$ctx,$plan,$id);
        if(!is_array($result))throw new LogicException('Invalid session start projection');
        $out=pokelar_as_session_append($pdo,$row,$actor,$key,$hash,0,'started',$result);
        $pdo->exec('RELEASE SAVEPOINT as_session_start');return $out;
    }catch(Throwable $e){
        if($pdo->inTransaction()){$pdo->exec('ROLLBACK TO SAVEPOINT as_session_start');$pdo->exec('RELEASE SAVEPOINT as_session_start');}
        throw $e;
    }
}
/** Advance via a trusted, domain-specific callback. No voluntary cancellation
 * action. The adapter must independently validate the allowed canonical
 * phase/attempt, Master approval, and any resumed window authorization.
 * Cross-day resumption and forced closure need a separate Master adapter;
 * this first slice deliberately suspends them, retaining the occupied slot.
 */
function pokelar_as_session_advance(PDO $pdo,array $ctx,string $id,string $key,array $command,callable $apply):array{
    pokelar_as_request_key($key);
    if(pokelar_cam_uint($id)===null||$id==='0'||!is_int($command['revision']??null)||$command['revision']<0||
        !is_string($command['windowRevision']??null)||pokelar_cam_uint($command['windowRevision'])===null)
        throw new DomainException('Contesto sessione non valido.',400);
    [$scope,$tid,$actor]=pokelar_as_session_actor($pdo,$ctx,true);
    $row=pokelar_as_session_row($pdo,$scope,$tid,$id);
    $hash=pokelar_as_command_hash('session-step:'.$id,$command);
    $old=pokelar_as_session_step_row($pdo,$scope,$id,$actor,$key);
    if($old){
        if(!hash_equals($old['payload_hash'],$hash))throw new DomainException('Richiesta già utilizzata.',409);
        return pokelar_as_session_projection($row,$old);
    }
    $latest=pokelar_as_session_step_row($pdo,$scope,$id);
    if(!$latest||$latest['status']!==$row['status']||$row['status']!=='started'||(int)$latest['step_no']!==$command['revision']||
        $command['revision']>=2147483647)throw new DomainException('Sessione terminata o modificata.',409);
    $control=pokelar_as_control_row($pdo,$scope,$id);
    if($control!==null&&pokelar_as_control_blocked($pdo,$scope,$tid,$control))
        throw new DomainException('Sessione sospesa: riconciliazione Master necessaria.',409);
    $day=$control===null?(int)$row['canonical_day']:(int)$control['execution_day'];
    pokelar_as_require_current($pdo,$scope,$day);
    $window=pokelar_as_window($pdo,$scope,$day);$budget=pokelar_as_budget($pdo,$scope,$tid,$day);
    if(!$window['enabled']||!$budget['enabled'])throw new DomainException('Sessione sospesa.',403);
    if($window['revision']!==$command['windowRevision'])throw new DomainException('Finestra modificata.',409);
    $q=$pdo->prepare("SELECT operation_id,debit_ut FROM as_participants WHERE campaign_id=? AND trainer_id=? AND operation_id=? AND participation_role='principal' FOR UPDATE");
    $q->execute([$scope,$tid,$id]);$part=$q->fetch(PDO::FETCH_ASSOC);
    if(!$part||(string)$part['operation_id']!==$id||(int)$part['debit_ut']!==(int)$row['cost_ut'])throw new DomainException('Partecipazione da riconciliare.',409);
    pokelar_as_assert_no_battle($pdo,$scope,$tid);
    $pdo->exec('SAVEPOINT as_session_step');
    try{
        $out=$apply($pdo,$ctx,$row,$command);
        if(!is_array($out)||!in_array($out['status']??null,['started','succeeded','failed'],true)||!is_array($out['result']??null))
            throw new LogicException('Invalid canonical session outcome');
        $status=$out['status'];$result=$out['result'];
        if($status!=='started'){
            $q=$pdo->prepare("UPDATE as_operations SET status=?,result_json=? WHERE campaign_id=? AND id=? AND status='started'");
            $q->execute([$status,json_encode($result,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE),$scope,$id]);
            if($q->rowCount()!==1)throw new LogicException('Missing session operation');
            $q=$pdo->prepare('UPDATE as_participants SET open_trainer_id=NULL WHERE campaign_id=? AND operation_id=? AND trainer_id=?');
            $q->execute([$scope,$id,$tid]);if($q->rowCount()!==1&&$row['kind']!=='pokemon_training')throw new LogicException('Missing session participant');
        }
        $receipt=pokelar_as_session_append($pdo,$row,$actor,$key,$hash,$command['revision']+1,$status,$result);
        $pdo->exec('RELEASE SAVEPOINT as_session_step');return $receipt;
    }catch(Throwable $e){
        if($pdo->inTransaction()){$pdo->exec('ROLLBACK TO SAVEPOINT as_session_step');$pdo->exec('RELEASE SAVEPOINT as_session_step');}
        throw $e;
    }
}
