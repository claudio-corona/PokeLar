<?php
declare(strict_types=1);
require_once __DIR__.'/activity_will.php';
// R05.1c: read-only ledger projections. Never expose raw adapter JSON,
// request keys, account identifiers, secret policy, or Master audit notes.
require_once __DIR__.'/campaign_activity_collaboration.php';
function pokelar_as_records_match(string $method,string $route):?array{
    if($method!=='GET'||!preg_match('~^/(admin/)?activities/(history|sessions|invites)(?:/([1-9][0-9]{0,19}))?$~D',$route,$m))return null;
    return ['master'=>$m[1]!=='','type'=>$m[2],'before'=>$m[3]??null];
}
function pokelar_as_records_api(PDO $pdo,array $ctx,string $method,string $route):array{
    $match=pokelar_as_records_match($method,$route);
    if(!$match)throw new DomainException('Registro non disponibile.',404);
    $master=$match['master'];$type=$match['type'];$before=$match['before'];
    if(($ctx['role']??null)!==($master?'master':'trainer'))throw new DomainException('Registro non disponibile.',403);
    if(!$pdo->inTransaction())throw new LogicException('AS read requires CAM transaction');
    if($before!==null&&pokelar_cam_uint($before)===null)throw new DomainException('Pagina non valida.',400);
    $ready=pokelar_as_operations_ready($pdo)&&($type!=='sessions'||pokelar_as_sessions_ready($pdo))&&($type!=='invites'||pokelar_as_collaboration_ready($pdo));
    if(!$ready)return ['ok'=>true,'ready'=>false,'rows'=>[],'nextBefore'=>null];
    $scope=pokelar_as_scope($pdo,$ctx);$root=pokelar_as_root($pdo,$scope);
    $tid=null;
    if(!$master){
        if($root['status']!=='active')throw new DomainException('Campagna non disponibile.',403);
        $tid=pokelar_as_trainer($pdo,$ctx,$scope);
    }
    $params=[$scope];
    if($type==='invites'){
        $sql="SELECT i.id,i.kind,i.canonical_day,i.principal_id,i.helper_id,i.cost_ut,i.status,i.operation_id,p.name AS principal_name,h.name AS helper_name
            FROM as_collaboration_invites i JOIN trainers p ON p.campaign_id=i.campaign_id AND p.id=i.principal_id
            JOIN trainers h ON h.campaign_id=i.campaign_id AND h.id=i.helper_id WHERE i.campaign_id=?";
        if(!$master){$sql.=' AND (i.principal_id=? OR i.helper_id=?)';array_push($params,$tid,$tid);}
        if($before!==null){$sql.=' AND i.id<?';$params[]=$before;}
        $sql.=' ORDER BY i.id DESC LIMIT 21';
    }else{
        $sql="SELECT o.id,o.kind,o.canonical_day,o.trainer_id,o.status,o.cost_ut,o.result_json FROM as_operations o WHERE o.campaign_id=? AND o.status".($type==='sessions'?"='started'":" IN ('succeeded','failed')");
        if(!$master){$sql.=' AND EXISTS (SELECT 1 FROM as_participants p WHERE p.campaign_id=o.campaign_id AND p.operation_id=o.id AND p.trainer_id=?)';$params[]=$tid;}
        if($before!==null){$sql.=' AND o.id<?';$params[]=$before;}
        $sql.=' ORDER BY o.id DESC LIMIT 21';
    }
    $q=$pdo->prepare($sql);$q->execute($params);$raw=$q->fetchAll(PDO::FETCH_ASSOC);
    $more=count($raw)>20;if($more)array_pop($raw);
    $next=$more?(string)$raw[count($raw)-1]['id']:null;
    $rows=[];
    foreach($raw as $r){
        $id=(string)$r['id'];$day=(int)$r['canonical_day'];
        $recordResult=$type==='invites'?[]:pokelar_json_decode_array($r['result_json']);
        if(!$recordResult&&$type!=='invites'&&in_array($r['kind'],['repair','pokemon_training'],true)&&pokelar_as_sessions_ready($pdo)){
            $latest=pokelar_as_session_step_row($pdo,$scope,$id);
            if($latest)$recordResult=pokelar_json_decode_array($latest['result_json']);
        }
        $view=['id'=>$id,'kind'=>$r['kind'],'day'=>$day,'status'=>$r['status']];
        if($type==='invites'){
            $view+=['principalName'=>$r['principal_name'],'helperName'=>$r['helper_name'],'costUT'=>(int)$r['cost_ut'],
                'direction'=>$master?'master':((int)$r['principal_id']===$tid?'outgoing':'incoming'),
                'operationId'=>$r['operation_id']===null?null:(string)$r['operation_id']];
        }else{
            // A helper only sees their own debit; the Master sees each
            // participant in the campaign. Do not copy the principal receipt.
            $sql="SELECT p.trainer_id,p.participation_role,p.debit_ut,t.name FROM as_participants p JOIN trainers t ON t.campaign_id=p.campaign_id AND t.id=p.trainer_id WHERE p.campaign_id=? AND p.operation_id=?";
            $args=[$scope,$id];
            if(!$master){$sql.=' AND p.trainer_id=?';$args[]=$tid;}
            $q=$pdo->prepare($sql.' ORDER BY p.participation_role,p.trainer_id');$q->execute($args);
            $participants=[];
            foreach($q->fetchAll(PDO::FETCH_ASSOC) as $p)$participants[]=['trainerId'=>(int)$p['trainer_id'],'name'=>$p['name'],'role'=>$p['participation_role'],'debitUT'=>(int)$p['debit_ut']];
            if(!$participants)throw new DomainException('Registro da riconciliare.',409);
            $view+=['participants'=>$participants,'costUT'=>array_sum(array_column($participants,'debitUT')),'executionDay'=>$day,'interruption'=>null];
            $legacy=$recordResult['_progressionTraining']??false;
            if($legacy&&$type==='sessions'){$view+=['revision'=>null,'suspended'=>false,'needsReconciliation'=>false];}
            elseif(in_array($r['kind'],['repair','pokemon_training'],true)){
                $control=null;
                if(pokelar_as_control_ready($pdo)){
                    $q=$pdo->prepare('SELECT * FROM as_session_control WHERE campaign_id=? AND operation_id=?');
                    $q->execute([$scope,$id]);$control=$q->fetch(PDO::FETCH_ASSOC)?:null;
                }
                if($control){$view['executionDay']=(int)$control['execution_day'];$view['interruption']=$control['interruption'];}
                if($type==='sessions'){
                    $step=pokelar_as_session_step_row($pdo,$scope,$id);
                    $view['revision']=$step?(int)$step['step_no']:null;
                    $view['suspended']=!$control||!$step||$step['status']!=='started'||pokelar_as_control_blocked($pdo,$scope,(int)$r['trainer_id'],$control);
                    $view['needsReconciliation']=!$control||!$step||$step['status']!=='started';
                }
            }elseif($type==='sessions'){
                // An immediate operation must not remain open after commit.
                $view+=['revision'=>null,'suspended'=>true,'needsReconciliation'=>true];
            }
        }
        if($type!=='invites'&&($master||(int)$r['trainer_id']===$tid)){
            $view['wp']=pokelar_activity_will_summary($recordResult);
            $view['recoveryDay']=$recordResult['willRecovery']['pokemon']['day']??$recordResult['willRecovery']['trainer']['day']??null;
        }
        $rows[]=$view;
    }
    return ['ok'=>true,'ready'=>true,'rows'=>$rows,'nextBefore'=>$next];
}
