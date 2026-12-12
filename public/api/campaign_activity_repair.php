<?php
declare(strict_types=1);
require_once __DIR__.'/campaign_activity_sessions.php';
require_once __DIR__.'/entity_operations.php';
require_once __DIR__.'/campaign_activity_repair_guard.php';
function pokelar_as_repair_ready(PDO $pdo):bool{
    return pokelar_as_control_ready($pdo)&&pokelar_entity_operations_ready($pdo)&&
        strtolower((string)pokelar_cam_schema_table($pdo,'as_repair_config'))==='innodb'&&strtolower((string)pokelar_cam_schema_table($pdo,'as_repair_links'))==='innodb';
}
function pokelar_as_repair_install(PDO $pdo,bool $approved=false):array{
    if(PHP_SAPI!=='cli'||$pdo->inTransaction()||!$approved||!pokelar_as_control_ready($pdo)||!pokelar_entity_operations_ready($pdo))throw new LogicException('R05 explicit offline approval and prerequisites required');
    $sql=file_get_contents(__DIR__.'/../../database/migrations/activities/08_repair.sql');if($sql===false)throw new RuntimeException('Repair schema missing');
    $applied=[];
    foreach(explode(';',$sql) as $stmt){
        $stmt=trim($stmt);if($stmt==='')continue;
        if(!preg_match('/^CREATE TABLE IF NOT EXISTS (as_repair_config|as_repair_links) \(/D',$stmt,$m))throw new LogicException('Unexpected repair DDL');
        if(!pokelar_cam_schema_table($pdo,$m[1])){$pdo->exec($stmt);$applied[]=$m[1];}
    }
    if(!pokelar_as_repair_ready($pdo))throw new RuntimeException('Invalid repair storage');
    foreach(['as_repair_config'=>'entity_id','as_repair_links'=>'operation_id'] as $t=>$k){
        pokelar_cam_assert_col($pdo,$t,'campaign_id','varchar(32)',false,'utf8mb4_unicode_ci');pokelar_cam_assert_col($pdo,$t,$k,'bigint unsigned',false);
        pokelar_cam_schema_index($pdo,$t,'PRIMARY',['campaign_id',$k],true,$applied);
    }
    pokelar_cam_assert_col($pdo,'as_repair_config','cost_ut','int unsigned',false);pokelar_cam_assert_col($pdo,'as_repair_config','revision','bigint unsigned',false);
    pokelar_cam_assert_col($pdo,'as_repair_config','enabled','tinyint unsigned',false);
    pokelar_cam_assert_col($pdo,'as_repair_links','canonical_day','int unsigned',false);pokelar_cam_assert_col($pdo,'as_repair_links','entity_operation_id','bigint unsigned',false);
    pokelar_cam_schema_index($pdo,'as_repair_links','uq_as_repair_attempt',['entity_operation_id'],true,$applied);
    pokelar_cam_schema_fk($pdo,'as_repair_config','fk_as_repair_entity',['campaign_id','entity_id'],'entity_instances',['campaign_id','id'],$applied);
    pokelar_cam_schema_fk($pdo,'as_repair_links','fk_as_repair_ledger',['campaign_id','operation_id','canonical_day'],'as_operations',['campaign_id','id','canonical_day'],$applied);
    pokelar_cam_schema_fk($pdo,'as_repair_links','fk_as_repair_attempt',['entity_operation_id'],'entity_operations',['id'],$applied);
    return $applied;
}
function pokelar_as_repair_configure(PDO $pdo,array $ctx,int $entity,int $cost,bool $enabled,?string $expected):array{
    $scope=pokelar_as_scope($pdo,$ctx,true);$root=pokelar_as_root($pdo,$scope);
    if(!pokelar_as_repair_ready($pdo)||$root['status']!=='active')throw new DomainException('Riparazioni non disponibili.',409);
    if($cost<1||$cost>2147483647)throw new DomainException('Costo non valido.',400);
    $e=pokelar_entity_row($pdo,$scope,'entity_instances',$entity);
    if($e['category']!=='machine'||!isset(array_column(pokelar_entity_interactions($e),null,'type')['REPAIR']))throw new DomainException('Riparazione non configurata nell’Entità.',409);
    $q=$pdo->prepare('SELECT revision FROM as_repair_config WHERE campaign_id=? AND entity_id=? FOR UPDATE');$q->execute([$scope,$entity]);$old=$q->fetchColumn();
    if($old===false?$expected!==null:((string)$old!==$expected))throw new DomainException('Configurazione modificata.',409);
    $pdo->prepare('INSERT INTO as_repair_config(campaign_id,entity_id,cost_ut,enabled) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE cost_ut=VALUES(cost_ut),enabled=VALUES(enabled),revision=revision+1')->execute([$scope,$entity,$cost,(int)$enabled]);
    pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$scope,'as.repair.configure','entity',(string)$entity,['costUT'=>$cost,'enabled'=>$enabled]);
    $q->execute([$scope,$entity]);return ['ok'=>true,'revision'=>(string)$q->fetchColumn()];
}
function pokelar_as_repair_prepare(PDO $pdo,array $ctx,array $cmd):array{
    [$scope,$tid]=pokelar_as_session_actor($pdo,$ctx,true);
    if(!pokelar_as_repair_ready($pdo))throw new DomainException('Riparazioni non inizializzate.',503);
    if(array_diff(array_keys($cmd),['day','windowRevision','budgetRevision','entityId','entityRevision','repairRevision','positionRevision','inventoryId','roll','machineValues','circuitOverrides'])||
        !is_string($cmd['repairRevision']??null)||!is_int($cmd['entityRevision']??null)||!is_int($cmd['positionRevision']??null))
        throw new DomainException('Riparazione non valida.',400);
    $id=pokelar_entity_id($cmd['entityId']??null);
    $q=$pdo->prepare('SELECT * FROM as_repair_config WHERE campaign_id=? AND entity_id=? FOR UPDATE');$q->execute([$scope,$id]);$c=$q->fetch(PDO::FETCH_ASSOC);
    if(!$c||!(bool)$c['enabled']||(string)$c['revision']!==$cmd['repairRevision'])throw new DomainException('Riparazione non disponibile.',409);
    $e=pokelar_entity_row($pdo,$scope,'entity_instances',$id);
    if($e['category']!=='machine'||$e['poi_id']===null||(int)$e['revision']!==$cmd['entityRevision']||pokelar_entity_machine_operational($e))throw new DomainException('Macchinario non riparabile o modificato.',409);
    $a=array_column(pokelar_entity_interactions($e),null,'type')['REPAIR']??null;
    if(!$a||!pokelar_entity_interaction_level($pdo,$ctx,$a))throw new DomainException('Interazione non disponibile.',403);
    $a=pokelar_machine_interaction($pdo,$scope,$e,$a);
    if($a['mode']==='test')$a=array_replace($a,pokelar_entity_test_roll($pdo,$a,(int)$ctx['trainerId'],$scope));
    try{$presence=(new \Pokelar\Locations\Runtime($pdo,$ctx))->interactionPresence((int)$e['poi_id']);}
    catch(\Pokelar\Locations\ApiProblem){throw new DomainException('Postazione non accessibile.',403);}
    if($presence['positionRevision']!==$cmd['positionRevision'])throw new DomainException('Posizione modificata.',409);
    $q=$pdo->prepare("SELECT 1 FROM entity_operations WHERE campaign_id=? AND trainer_id=? AND entity_id=? AND interaction_type='REPAIR' AND status='pending' FOR UPDATE");
    $q->execute([$scope,$tid,$id]);if($q->fetchColumn())throw new DomainException('Tentativo già aperto.',409);
    if($a['itemId']!==null){
        $stock=pokelar_entity_id($cmd['inventoryId']??null);
        $item=pokelar_entity_op_stock($pdo,$scope,$tid,$stock,$a);pokelar_inventory_require_free($pdo,$item,$a['quantity'],$scope);
    }elseif(isset($cmd['inventoryId']))throw new DomainException('Componente non richiesto.',400);
    return ['costUT'=>(int)$c['cost_ut'],'requiresDevice'=>true,'action'=>$a,'entityId'=>$id];
}
function pokelar_as_repair_preview(PDO $pdo,array $ctx,array $cmd):array{
    [$scope,$tid]=pokelar_as_session_actor($pdo,$ctx,true);
    if(!is_int($cmd['day']??null)||$cmd['day']<0)throw new DomainException('Giorno non valido.',400);
    pokelar_as_require_current($pdo,$scope,$cmd['day']);$w=pokelar_as_window($pdo,$scope,$cmd['day']);$b=pokelar_as_budget($pdo,$scope,$tid,$cmd['day']);
    if(!$w['enabled']||!$b['enabled'])throw new DomainException('Attività chiuse.',403);
    if($w['revision']!==($cmd['windowRevision']??null)||$b['revision']!==($cmd['budgetRevision']??null))throw new DomainException('Contesto modificato.',409);
    pokelar_as_assert_idle($pdo,$scope,$tid);$p=pokelar_as_repair_prepare($pdo,$ctx,$cmd);
    if($p['costUT']>$b['remainingUT'])throw new DomainException('UT insufficienti.',409);
    return ['ok'=>true,'costUT'=>$p['costUT'],'entityId'=>$p['entityId'],'action'=>array_intersect_key($p['action'],array_flip(['label','mode','quantity','pool','formula']))];
}
function pokelar_as_repair_start(PDO $pdo,array $ctx,string $key,array $cmd):array{
    return pokelar_as_session_start($pdo,$ctx,'repair',$key,$cmd,
        static fn($db,$context,$command)=>pokelar_as_repair_prepare($db,$context,$command),
        function(PDO $db,array $context,array $plan,string $op)use($cmd):array{
            // A new canonical Entity attempt only; never adopt an old
            // exploration receipt or repeat its RNG. Key derived from AS id.
            $request=['action'=>'start','entityId'=>$plan['entityId'],'type'=>'REPAIR','requestKey'=>hash('sha256','as-repair:'.$context['campaignId'].':'.$op)];
            foreach(['inventoryId','roll','machineValues','circuitOverrides'] as $k)if(array_key_exists($k,$cmd))$request[$k]=$cmd[$k];
            $r=pokelar_entity_operation($db,$context,$request,true,$op)['operation'];
            if($r['status']!=='pending'||$r['type']!=='REPAIR')throw new LogicException('Invalid Entity repair attempt');
            $db->prepare('INSERT INTO as_repair_links(campaign_id,operation_id,canonical_day,entity_operation_id) VALUES(?,?,?,?)')->execute([$context['campaignId'],$op,$cmd['day'],$r['id']]);
            return ['entityOperationId'=>$r['id'],'entityId'=>$plan['entityId'],'mode'=>$plan['action']['mode'],'phase'=>'awaiting_master','result'=>$r['result']];
        });
}
function pokelar_as_repair_attempt(PDO $pdo,array $op):array{
    $q=$pdo->prepare("SELECT e.* FROM as_repair_links l JOIN entity_operations e ON e.id=l.entity_operation_id AND e.campaign_id=l.campaign_id WHERE l.campaign_id=? AND l.operation_id=? AND e.trainer_id=? AND e.interaction_type='REPAIR' FOR UPDATE");
    $q->execute([$op['campaign_id'],$op['id'],$op['trainer_id']]);$r=$q->fetch(PDO::FETCH_ASSOC);if(!$r)throw new DomainException('Tentativo da riconciliare.',409);return $r;
}
/** Master resolves the one canonical Entity attempt and the AS receipt
 * atomically. No second roll, inventory writer or client effect authority. */
function pokelar_as_repair_finish(PDO $pdo,array $ctx,string $id,string $key,array $cmd):array{
    $scope=pokelar_as_scope($pdo,$ctx,true);$root=pokelar_as_root($pdo,$scope);pokelar_as_request_key($key);
    if(!pokelar_as_repair_ready($pdo)||$root['status']!=='active')throw new DomainException('Riparazioni non disponibili.',409);
    if(array_diff(array_keys($cmd),['revision','effects','consume','install','outcome'])||!is_int($cmd['revision']??null)||$cmd['revision']<0||$cmd['revision']>=2147483647||!in_array($cmd['outcome']??null,['success','failure'],true))
        throw new DomainException('Decisione non valida.',400);
    $actor=(string)$ctx['userId'];$hash=pokelar_as_command_hash('repair-finish:'.$id,$cmd);
    $q=$pdo->prepare("SELECT * FROM as_operations WHERE campaign_id=? AND id=? AND kind='repair' FOR UPDATE");$q->execute([$scope,$id]);$op=$q->fetch(PDO::FETCH_ASSOC);
    if(!$op)throw new DomainException('Riparazione non disponibile.',404);
    $old=pokelar_as_session_step_row($pdo,$scope,$id,$actor,$key);
    if($old){if(!hash_equals($old['payload_hash'],$hash))throw new DomainException('Richiesta già utilizzata.',409);return pokelar_as_session_projection($op,$old);}
    $last=pokelar_as_session_step_row($pdo,$scope,$id);$control=pokelar_as_control_row($pdo,$scope,$id);
    if(!$last||!$control||$op['status']!=='started'||$last['status']!=='started'||(int)$last['step_no']!==$cmd['revision']||pokelar_as_control_blocked($pdo,$scope,(int)$op['trainer_id'],$control))
        throw new DomainException('Riparazione sospesa o modificata.',409);
    pokelar_as_assert_no_battle($pdo,$scope,(int)$op['trainer_id']);$attempt=pokelar_as_repair_attempt($pdo,$op);
    if($attempt['status']!=='pending')throw new DomainException('Tentativo da riconciliare.',409);
    $q=$pdo->prepare('SELECT debit_ut FROM as_participants WHERE campaign_id=? AND operation_id=? AND open_trainer_id=? FOR UPDATE');$q->execute([$scope,$id,$op['trainer_id']]);
    if((int)$q->fetchColumn()!==(int)$op['cost_ut'])throw new DomainException('Partecipazione da riconciliare.',409);
    $pdo->exec('SAVEPOINT as_repair_finish');
    try{
        $b=['action'=>'resolve','id'=>(int)$attempt['id'],'decision'=>'approve']+array_intersect_key($cmd,array_flip(['effects','consume','install','outcome']));
        $r=pokelar_entity_operation($pdo,$ctx,$b,true,$id)['operation'];
        if($r['status']!=='applied')throw new LogicException('Invalid canonical repair resolution');
        $status=$cmd['outcome']==='success'?'succeeded':'failed';
        $result=['entityOperationId'=>$r['id'],'entityId'=>$r['entityId'],'phase'=>'complete','result'=>$r['result'],'outcome'=>$cmd['outcome']];
        $pdo->prepare('UPDATE as_operations SET status=?,result_json=? WHERE campaign_id=? AND id=?')->execute([$status,json_encode($result,JSON_THROW_ON_ERROR),$scope,$id]);
        $pdo->prepare('UPDATE as_participants SET open_trainer_id=NULL WHERE campaign_id=? AND operation_id=?')->execute([$scope,$id]);
        $receipt=pokelar_as_session_append($pdo,$op,$actor,$key,$hash,$cmd['revision']+1,$status,$result);
        $pdo->exec('RELEASE SAVEPOINT as_repair_finish');return $receipt;
    }catch(Throwable $e){$pdo->exec('ROLLBACK TO SAVEPOINT as_repair_finish');$pdo->exec('RELEASE SAVEPOINT as_repair_finish');throw $e;}
}
function pokelar_as_repair_reconcile(PDO $pdo,array $ctx,string $id,string $key,array $cmd):array{
    return pokelar_as_master_reconcile($pdo,$ctx,$id,$key,$cmd,function(PDO $db,array $context,array $op,array $decision):bool{
        if($op['kind']!=='repair')return false;
        $r=pokelar_as_repair_attempt($db,$op);
        if($decision['action']==='resume'){
            // No silent regeneration of a puzzle or reservation.
            if($r['status']!=='pending')return false;
            $actor=pokelar_entity_op_actor($db,$op['campaign_id'],(int)$op['trainer_id'],(string)$r['requester_user_id']);
            if($actor['revision']!==$r['context_revision'])return false;
            $a=json_decode($r['config_json'],true,512,JSON_THROW_ON_ERROR);
            pokelar_puzzle_access($db,$actor,$r,$a);
            return true;
        }
        if($decision['reason']==='access_revoked'){
            try{$actor=pokelar_entity_op_actor($db,$op['campaign_id'],(int)$op['trainer_id'],(string)$r['requester_user_id']);if($actor['revision']===$r['context_revision'])return false;}catch(DomainException $ex){if($ex->getCode()!==403)throw $ex;}
        }elseif($decision['reason']==='domain_impossible'){
            $e=pokelar_entity_row($db,$op['campaign_id'],'entity_instances',(int)$r['entity_id']);
            if($e['poi_id']!==null&&(int)$e['revision']===(int)$r['entity_revision'])return false;
        }elseif($decision['reason']!=='device_zero')return false;
        if($r['status']==='cancelled')return true; // canonical battery cancellation
        if($r['status']!=='pending')return false;
        pokelar_entity_operation($db,$context,['action'=>'resolve','id'=>(int)$r['id'],'decision'=>'cancel'],true,(string)$op['id']);
        return true;
    });
}
