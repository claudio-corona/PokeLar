<?php
declare(strict_types=1);
// R05.1b first slice. Internal immediate-operation boundary only.
// Domain adapters must derive cost/authority and apply canonical writes.
// No generic public debit, cancellation, or client-supplied outcome.
require_once __DIR__.'/campaign_activities.php';
require_once __DIR__.'/campaign_activity_scene_guard.php';

function pokelar_as_operations_ready(PDO $pdo):bool{
    return pokelar_as_ready($pdo)
        &&strtolower((string)pokelar_cam_schema_table($pdo,'as_operations'))==='innodb'
        &&strtolower((string)pokelar_cam_schema_table($pdo,'as_participants'))==='innodb';
}
function pokelar_as_operations_install(PDO $pdo,bool $offlineApproved=false):array{
    if(PHP_SAPI!=='cli'||$pdo->inTransaction()||!$offlineApproved)throw new LogicException('R05 explicit offline approval required');
    $applied=pokelar_as_install($pdo,true);
    $sql=file_get_contents(__DIR__.'/../../database/migrations/activities/02_operations.sql');
    if($sql===false)throw new RuntimeException('Missing R05 operations schema');
    foreach(explode(';',$sql) as $stmt){
        $stmt=trim($stmt);if($stmt==='')continue;
        if(!preg_match('/^CREATE TABLE IF NOT EXISTS (as_operations|as_participants) \(/D',$stmt,$m))throw new LogicException('Unexpected R05 DDL');
        if(!pokelar_cam_schema_table($pdo,$m[1])){$pdo->exec($stmt);$applied[]=$m[1];}
    }
    foreach(['as_operations','as_participants'] as $t){
        if(strtolower((string)pokelar_cam_schema_table($pdo,$t))!=='innodb')throw new RuntimeException('Invalid R05 storage');
        pokelar_cam_assert_col($pdo,$t,'campaign_id','varchar(32)',false,'utf8mb4_unicode_ci');
        pokelar_cam_assert_col($pdo,$t,'canonical_day','int unsigned',false);
        pokelar_cam_assert_col($pdo,$t,'trainer_id','bigint unsigned',false);
    }
    foreach(['id','actor_user_id'] as $col)pokelar_cam_assert_col($pdo,'as_operations',$col,'bigint unsigned',false);
    pokelar_cam_assert_col($pdo,'as_operations','cost_ut','int unsigned',false);
    pokelar_cam_assert_col($pdo,'as_operations','request_key','varchar(80)',false,'ascii_bin');
    pokelar_cam_assert_col($pdo,'as_operations','payload_hash','char(64)',false,'ascii_bin');
    pokelar_cam_assert_col($pdo,'as_participants','operation_id','bigint unsigned',false);
    pokelar_cam_assert_col($pdo,'as_participants','debit_ut','int unsigned',false);
    pokelar_cam_assert_col($pdo,'as_participants','open_trainer_id','bigint unsigned',true);
    foreach([
        ['as_operations','PRIMARY',['id']],
        ['as_operations','uq_as_op_request',['campaign_id','actor_user_id','request_key']],
        ['as_operations','uq_as_op_day',['campaign_id','id','canonical_day']],
        ['as_participants','PRIMARY',['campaign_id','operation_id','trainer_id']],
        ['as_participants','uq_as_participant_role',['campaign_id','operation_id','participation_role']],
        ['as_participants','uq_as_participant_open',['campaign_id','open_trainer_id']],
    ] as [$table,$name,$cols])pokelar_cam_schema_index($pdo,$table,$name,$cols,true,$applied);
    pokelar_cam_schema_fk($pdo,'as_operations','fk_as_op_budget',['campaign_id','trainer_id','canonical_day'],'as_trainer_days',['campaign_id','trainer_id','canonical_day'],$applied);
    pokelar_cam_schema_fk($pdo,'as_participants','fk_as_participant_op',['campaign_id','operation_id','canonical_day'],'as_operations',['campaign_id','id','canonical_day'],$applied);
    pokelar_cam_schema_fk($pdo,'as_participants','fk_as_participant_budget',['campaign_id','trainer_id','canonical_day'],'as_trainer_days',['campaign_id','trainer_id','canonical_day'],$applied);
    foreach(['as_operations'=>['ck_as_op_cost','ck_as_op_result'],'as_participants'=>['ck_as_participant_cost','ck_as_participant_open']] as $table=>$checks){
        $q=$pdo->prepare("SELECT CONSTRAINT_NAME FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_TYPE='CHECK'");
        $q->execute([$table]);if(array_diff($checks,$q->fetchAll(PDO::FETCH_COLUMN)))throw new RuntimeException('R05 missing checks');
    }
    return $applied;
}
function pokelar_as_normalize_command(mixed $v):mixed{
    if(is_array($v)){
        if(!array_is_list($v))ksort($v,SORT_STRING);
        foreach($v as $k=>$x)$v[$k]=pokelar_as_normalize_command($x);
    }elseif(!is_null($v)&&!is_bool($v)&&!is_int($v)&&!is_string($v)){
        throw new DomainException('Comando attività non normalizzato.',400);
    }
    return $v;
}
function pokelar_as_command_hash(string $kind,array $command):string{
    return hash('sha256',json_encode([$kind,pokelar_as_normalize_command($command)],JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE));
}
function pokelar_as_operation_actor(PDO $pdo,array $ctx,bool $write):array{
    $scope=pokelar_as_scope($pdo,$ctx);
    if(!pokelar_as_operations_ready($pdo))throw new DomainException('Registro attività non inizializzato.',503);
    $actor=pokelar_cam_uint($ctx['userId']??null);
    if(($ctx['role']??null)!=='trainer'||($write&&empty($ctx['write']))||$actor===null||$actor==='0')
        throw new DomainException('Accesso non disponibile.',403);
    $root=pokelar_as_root($pdo,$scope);
    if($root['status']!=='active')throw new DomainException('Campagna non disponibile.',403);
    return [$scope,pokelar_as_trainer($pdo,$ctx,$scope),$actor];
}
function pokelar_as_request_key(string $key):void{
    if(!preg_match('/^[A-Za-z0-9_-]{16,80}$/D',$key))throw new DomainException('Identificativo attività non valido.',400);
}
function pokelar_as_find_operation(PDO $pdo,string $scope,string $actor,string $key):?array{
    $q=$pdo->prepare('SELECT * FROM as_operations WHERE campaign_id=? AND actor_user_id=? AND request_key=? FOR UPDATE');
    $q->execute([$scope,$actor,$key]);return $q->fetch(PDO::FETCH_ASSOC)?:null;
}
function pokelar_as_public_receipt(array $row):array{
    if(!in_array($row['status'],['succeeded','failed'],true)||$row['result_json']===null)
        throw new DomainException('Attività non conclusa.',409);
    // Only adapter-defined, player-safe outcome goes into this JSON.
    return ['ok'=>true,'id'=>(string)$row['id'],'requestKey'=>$row['request_key'],'kind'=>$row['kind'],
        'day'=>(int)$row['canonical_day'],'status'=>$row['status'],'costUT'=>(int)$row['cost_ut'],
        'result'=>json_decode($row['result_json'],true,512,JSON_THROW_ON_ERROR)];
}
function pokelar_as_receipt(PDO $pdo,array $ctx,string $key):?array{
    pokelar_as_request_key($key);
    [$scope,$tid,$actor]=pokelar_as_operation_actor($pdo,$ctx,false);
    $row=pokelar_as_find_operation($pdo,$scope,$actor,$key);
    if(!$row||(string)$row['trainer_id']!==(string)$tid)return null;
    return pokelar_as_public_receipt($row);
}
function pokelar_as_assert_idle(PDO $pdo,string $scope,int $tid,bool $allowTraining=false):void{
    // Same campaign root is held by the CAM writer. No waiting for a player
    // or Master while the transaction is open.
    $q=$pdo->prepare("SELECT p.operation_id FROM as_participants p JOIN as_operations o ON o.campaign_id=p.campaign_id AND o.id=p.operation_id WHERE p.campaign_id=? AND p.trainer_id=? AND o.status='started'".($allowTraining?" AND o.kind<>'pokemon_training'":'').' FOR UPDATE');
    $q->execute([$scope,$tid]);if($q->fetchColumn()!==false)throw new DomainException('Allenatore già impegnato.',409);
    pokelar_as_assert_no_battle($pdo,$scope,$tid);
}
function pokelar_as_debit_locked(PDO $pdo,string $scope,int $tid,int $day,array $budget,int $cost):void{
    if(!$pdo->inTransaction()||$cost<1||$cost>$budget['remainingUT'])throw new LogicException('Invalid locked AS debit');
    $q=$pdo->prepare('UPDATE as_trainer_days SET spent_ut=spent_ut+?,revision=revision+1 WHERE campaign_id=? AND trainer_id=? AND canonical_day=? AND revision=? AND enabled_individual=1 AND budget_ut-spent_ut>=?');
    $q->execute([$cost,$scope,$tid,$day,$budget['revision'],$cost]);
    if($q->rowCount()!==1)throw new DomainException('Budget modificato.',409);
}
/** Shared internal debit; caller holds CAM root, validated budget and savepoint. */
function pokelar_as_begin_locked(PDO $pdo,string $scope,int $tid,string $actor,int $day,string $key,string $hash,string $kind,array $budget,int $cost,bool $parallelTraining=false):string{
    if(!$pdo->inTransaction()||$cost<1||$cost>$budget['remainingUT'])throw new LogicException('Invalid locked AS debit');
    pokelar_as_debit_locked($pdo,$scope,$tid,$day,$budget,$cost);
    if($parallelTraining&&pokelar_table_exists($pdo,'as_session_control')){
        // Sibling training debits are expected. Preserve invalidation caused by
        // earlier Master/window changes and never clear an interruption.
        $current=pokelar_as_budget($pdo,$scope,$tid,$day);$window=pokelar_as_window($pdo,$scope,$day);
        $pdo->prepare("UPDATE as_session_control c JOIN as_operations o ON o.campaign_id=c.campaign_id AND o.id=c.operation_id SET c.budget_revision=? WHERE c.campaign_id=? AND o.trainer_id=? AND o.kind='pokemon_training' AND o.status='started' AND c.execution_day=? AND c.budget_revision=? AND c.window_revision=? AND c.interruption IS NULL")
            ->execute([$current['revision'],$scope,$tid,$day,$budget['revision'],$window['revision']]);
    }

    $pdo->prepare("INSERT INTO as_operations(campaign_id,trainer_id,canonical_day,actor_user_id,request_key,payload_hash,kind,status,cost_ut) VALUES(?,?,?,?,?,?,?,'started',?)")
        ->execute([$scope,$tid,$day,$actor,$key,$hash,$kind,$cost]);
    $op=$pdo->lastInsertId();
    $pdo->prepare("INSERT INTO as_participants(campaign_id,operation_id,canonical_day,trainer_id,participation_role,debit_ut,open_trainer_id) VALUES(?,?,?,?,'principal',?,?)")
        ->execute([$scope,$op,$day,$tid,$cost,$parallelTraining?null:$tid]);
    return $op;
}
/**
 * Immediate Crafting/Foraging only, internal to trusted server code.
 * $command is the already normalized semantic command, including day and
 * window/budget revisions, never a caller-provided identity or hash.
 * $prepare revalidates the domain and returns ['costUT'=>int,...] without
 * mutation or RNG; $apply receives that plan and must return an explicit
 * succeeded/failed status + safe result, using this SAME PDO transaction.
 * Adapters must not commit, use DDL, perform external I/O or swallow failures.
 * No adapter is registered in the public router in this slice.
 */
function pokelar_as_execute_immediate(PDO $pdo,array $ctx,string $kind,string $key,array $command,callable $prepare,callable $apply):array{
    if(!in_array($kind,['crafting','foraging'],true))throw new DomainException('Attività non disponibile.',403);
    pokelar_as_request_key($key);
    if(!is_int($command['day']??null)||$command['day']<0||
        !is_string($command['windowRevision']??null)||pokelar_cam_uint($command['windowRevision'])===null||
        !is_string($command['budgetRevision']??null)||pokelar_cam_uint($command['budgetRevision'])===null)
        throw new DomainException('Contesto attività non valido.',400);
    $hash=pokelar_as_command_hash($kind,$command);
    [$scope,$tid,$actor]=pokelar_as_operation_actor($pdo,$ctx,true);
    $old=pokelar_as_find_operation($pdo,$scope,$actor,$key);
    if($old){
        if((string)$old['trainer_id']!==(string)$tid||!hash_equals($old['payload_hash'],$hash))
            throw new DomainException('Richiesta già utilizzata.',409);
        return pokelar_as_public_receipt($old);
    }
    $day=$command['day'];
    pokelar_as_require_current($pdo,$scope,$day);
    $window=pokelar_as_window($pdo,$scope,$day);$budget=pokelar_as_budget($pdo,$scope,$tid,$day);
    if(!$window['enabled']||!$budget['enabled'])throw new DomainException('Attività Secondarie chiuse.',403);
    if($window['revision']!==$command['windowRevision']||$budget['revision']!==$command['budgetRevision'])
        throw new DomainException('Contesto attività modificato.',409);
    pokelar_as_assert_idle($pdo,$scope,$tid);
    $pdo->exec('SAVEPOINT as_immediate');
    try{
        $plan=$prepare($pdo,$ctx,$command);
        $cost=$plan['costUT']??null;
        if(!is_int($cost)||$cost<1||$cost>2147483647)throw new LogicException('Invalid server activity cost');
        if($cost>$budget['remainingUT'])throw new DomainException('UT insufficienti.',409);
        $op=pokelar_as_begin_locked($pdo,$scope,$tid,$actor,$day,$key,$hash,$kind,$budget,$cost);
        $out=$apply($pdo,$ctx,$plan);
        if(!is_array($out)||!in_array($out['status']??null,['succeeded','failed'],true)||!is_array($out['result']??null))
            throw new LogicException('Invalid server activity result');
        $encoded=json_encode($out['result'],JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);
        $q=$pdo->prepare("UPDATE as_operations SET status=?,result_json=? WHERE campaign_id=? AND id=? AND status='started'");
        $q->execute([$out['status'],$encoded,$scope,$op]);if($q->rowCount()!==1)throw new LogicException('Missing AS operation');
        $q=$pdo->prepare('UPDATE as_participants SET open_trainer_id=NULL WHERE campaign_id=? AND operation_id=? AND open_trainer_id=?');
        $q->execute([$scope,$op,$tid]);if($q->rowCount()!==1)throw new LogicException('Missing AS participant');
        $row=pokelar_as_find_operation($pdo,$scope,$actor,$key);
        if(!$row)throw new LogicException('Missing AS receipt');
        $receipt=pokelar_as_public_receipt($row);
        $pdo->exec('RELEASE SAVEPOINT as_immediate');return $receipt;
    }catch(Throwable $e){
        if($pdo->inTransaction()){$pdo->exec('ROLLBACK TO SAVEPOINT as_immediate');$pdo->exec('RELEASE SAVEPOINT as_immediate');}
        throw $e;
    }
}
