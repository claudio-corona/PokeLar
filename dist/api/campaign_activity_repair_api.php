<?php
declare(strict_types=1);
require_once __DIR__.'/campaign_activity_repair.php';
function pokelar_as_repair_route(string $method,string $route):?string{
    if($method==='GET'&&$route==='/activities/repair')return 'read';
    if($method==='GET'&&$route==='/admin/activities/repair')return 'master_read';
    if($method==='POST'&&in_array($route,['/activities/repair/preview','/activities/repair/start'],true))return 'trainer_write';
    if($method==='PUT'&&$route==='/admin/activities/repair/config')return 'master_write';
    if($method==='POST'&&in_array($route,['/admin/activities/repair/finish','/admin/activities/repair/reconcile'],true))return 'master_write';
    return null;
}
function pokelar_as_repair_catalog(PDO $pdo,array $ctx,bool $summaryOnly=false):array{
    $master=$ctx['role']==='master';
    if(!pokelar_as_repair_ready($pdo))return ['ok'=>true,'ready'=>false];
    $scope=pokelar_as_scope($pdo,$ctx);$root=pokelar_as_root($pdo,$scope);
    $tid=$master?null:pokelar_as_trainer($pdo,$ctx,$scope);
    $out=['ok'=>true,'ready'=>true,'writable'=>$root['status']==='active','machines'=>[],'sessions'=>[],
        'budget'=>$master?null:pokelar_as_read_day($pdo,$ctx)];
    if($master&&!$summaryOnly){
        $q=$pdo->prepare("SELECT e.id,p.name,c.cost_ut,c.enabled,c.revision FROM entity_instances e JOIN location_pois p ON p.campaign_id=e.campaign_id AND p.id=e.poi_id LEFT JOIN as_repair_config c ON c.campaign_id=e.campaign_id AND c.entity_id=e.id WHERE e.campaign_id=? AND e.category='machine' ORDER BY p.name,e.id");$q->execute([$scope]);
        foreach($q->fetchAll(PDO::FETCH_ASSOC) as $r){
            $e=pokelar_entity_row($pdo,$scope,'entity_instances',(int)$r['id']);
            if(!isset(array_column(pokelar_entity_interactions($e),null,'type')['REPAIR']))continue;
            $out['machines'][]=['id'=>(int)$r['id'],'name'=>$r['name'],'costUT'=>$r['cost_ut']===null?null:(int)$r['cost_ut'],'enabled'=>(bool)$r['enabled'],'revision'=>$r['revision']===null?null:(string)$r['revision']];
        }
    }elseif(!$master){
        $scene=(new \Pokelar\Locations\Runtime($pdo,$ctx))->projection($tid)['dto'];
        if($scene['current']&&empty($scene['suspended']))foreach($scene['pois'] as $poi){
            if(empty($poi['entity']['id']))continue;
            $id=(int)$poi['entity']['id'];
            $q=$pdo->prepare('SELECT cost_ut,revision FROM as_repair_config WHERE campaign_id=? AND entity_id=? AND enabled=1');$q->execute([$scope,$id]);$c=$q->fetch(PDO::FETCH_ASSOC);
            if(!$c)continue;
            $e=pokelar_entity_row($pdo,$scope,'entity_instances',$id);
            if($e['category']!=='machine'||pokelar_entity_machine_operational($e))continue;
            $action=array_column(pokelar_entity_visible_actions($pdo,$ctx,$e),null,'type')['REPAIR']??null;
            if(!$action)continue;
            try{$presence=(new \Pokelar\Locations\Runtime($pdo,$ctx))->interactionPresence((int)$e['poi_id']);}
            catch(\Pokelar\Locations\ApiProblem){continue;}
            $out['machines'][]=['id'=>$id,'name'=>$poi['name'],'costUT'=>(int)$c['cost_ut'],'revision'=>(string)$c['revision'],'entityRevision'=>(int)$e['revision'],'positionRevision'=>$presence['positionRevision'],'action'=>$action];
        }
    }
    $sql="SELECT o.*,e.id AS attempt_id,e.status AS attempt_status,e.result_json AS attempt_result,e.entity_id,e.requester_user_id,t.name AS trainer_name,p.name AS entity_name
        FROM as_operations o JOIN as_repair_links l ON l.campaign_id=o.campaign_id AND l.operation_id=o.id
        JOIN entity_operations e ON e.campaign_id=l.campaign_id AND e.id=l.entity_operation_id
        JOIN trainers t ON t.campaign_id=o.campaign_id AND t.id=o.trainer_id
        JOIN entity_instances i ON i.campaign_id=e.campaign_id AND i.id=e.entity_id
        LEFT JOIN location_pois p ON p.campaign_id=i.campaign_id AND p.id=i.poi_id
        WHERE o.campaign_id=? AND (o.status='started' OR o.canonical_day=?)";
    $args=[$scope,pokelar_as_day_from_hour($root['campaign_hour'])];
    if(!$master){$sql.=' AND o.trainer_id=? AND e.requester_user_id=?';array_push($args,$tid,$ctx['userId']);}
    $fetch=static function(string $suffix)use($pdo,$sql,$args):array{$q=$pdo->prepare($sql.$suffix);$q->execute($args);return $q->fetchAll(PDO::FETCH_ASSOC);};
    $records=$master?array_merge($fetch(" AND o.status='started' ORDER BY o.id DESC"),$fetch(" AND o.status<>'started' ORDER BY o.id DESC LIMIT 100")):$fetch(' ORDER BY o.id DESC LIMIT 100');
    foreach($records as $r){
        $step=pokelar_as_session_step_row($pdo,$scope,(string)$r['id']);$control=pokelar_as_control_row($pdo,$scope,(string)$r['id']);
        if(!$step||!$control||$step['status']!==$r['status'])throw new DomainException('Riparazione da riconciliare.',409);
        $v=pokelar_as_session_projection($r,$step);
        $v['suspended']=$r['status']==='started'&&pokelar_as_control_blocked($pdo,$scope,(int)$r['trainer_id'],$control);
        $v['interruption']=$control['interruption'];$v['name']=$r['entity_name']??'Macchinario';$v['trainerName']=$r['trainer_name'];
        $v['attemptId']=(int)$r['attempt_id'];$v['attemptStatus']=$r['attempt_status'];
        $v['evaluated']=$r['attempt_result']!==null;
        $out['sessions'][]=$v;
    }
    return $out;
}
function pokelar_as_repair_api(PDO $pdo,array $ctx,string $method,string $route,array $body=[]):array{
    $cap=pokelar_as_repair_route($method,$route);if($cap===null)throw new DomainException('Operazione non disponibile.',404);
    $master=str_starts_with($route,'/admin/');
    if(($ctx['role']??null)!==($master?'master':'trainer')||($method!=='GET'&&empty($ctx['write'])))throw new DomainException('Accesso non disponibile.',403);
    if($method==='GET')return pokelar_as_repair_catalog($pdo,$ctx);
    if($method==='PUT'){
        if(array_diff(array_keys($body),['entityId','costUT','enabled','expectedRevision'])||!is_int($body['costUT']??null)||!is_bool($body['enabled']??null)||!array_key_exists('expectedRevision',$body)||($body['expectedRevision']!==null&&!is_string($body['expectedRevision'])))throw new DomainException('Configurazione non valida.',400);
        return pokelar_as_repair_configure($pdo,$ctx,pokelar_entity_id($body['entityId']??null),$body['costUT'],$body['enabled'],$body['expectedRevision']);
    }
    $preview=$route==='/activities/repair/preview';
    if(array_diff(array_keys($body),$preview?['command']:($master?['requestKey','sessionId','command']:['requestKey','command']))||!is_array($body['command']??null)||(!$preview&&!is_string($body['requestKey']??null)))throw new DomainException('Richiesta non valida.',400);
    $cmd=$body['command'];
    if($preview)return pokelar_as_repair_preview($pdo,$ctx,$cmd);
    if(!$master)return pokelar_as_repair_start($pdo,$ctx,$body['requestKey'],$cmd);
    $id=$body['sessionId']??null;if(!is_string($id)||pokelar_cam_uint($id)===null||$id==='0')throw new DomainException('Sessione non valida.',400);
    if($route==='/admin/activities/repair/finish')return pokelar_as_repair_finish($pdo,$ctx,$id,$body['requestKey'],$cmd);
    // Domain callback verifies actual interruption or changed canonical context.
    return pokelar_as_repair_reconcile($pdo,$ctx,$id,$body['requestKey'],$cmd);
}
