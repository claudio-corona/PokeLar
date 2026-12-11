<?php
declare(strict_types=1);
// R05 scoped budget API only. No generic debit, activity execution, or
// reconciliation endpoint. Safe even before the optional R05 migration.
require_once __DIR__.'/campaign_activities.php';
function pokelar_as_budget_route(string $method,string $route):?string{
    if($method==='GET'&&$route==='/activities/day')return 'read';
    if($method==='GET'&&$route==='/admin/activities/day')return 'master_read';
    if($method==='PUT'&&in_array($route,['/admin/activities/window','/admin/activities/budgets'],true))return 'master_write';
    return null;
}
function pokelar_as_budget_api(PDO $pdo,array $ctx,string $method,string $route,array $body=[]):array{
    $cap=pokelar_as_budget_route($method,$route);
    if($cap===null)throw new DomainException('Operazione non disponibile.',404);
    $master=$route!=='/activities/day';
    if(($ctx['role']??null)!==($master?'master':'trainer')||($cap==='master_write'&&empty($ctx['write'])))
        throw new DomainException('Operazione non disponibile.',403);
    if(!$pdo->inTransaction())throw new LogicException('AS API requires CAM transaction');
    if(!pokelar_as_ready($pdo)){
        if($method!=='GET')throw new DomainException('Attività Secondarie non inizializzate.',503);
        return ['ok'=>true,'ready'=>false,'day'=>null,'available'=>false];
    }
    $scope=pokelar_as_scope($pdo,$ctx,$cap==='master_write');
    if($method==='GET'){
        if(!$master){
            // Exact authenticated actor, never a requested trainer ID.
            return ['ready'=>true]+pokelar_as_read_day($pdo,$ctx);
        }
        $root=pokelar_as_root($pdo,$scope);
        $day=pokelar_as_day_from_hour($root['campaign_hour']);
        $q=$pdo->prepare("SELECT id,name FROM trainers WHERE campaign_id=? AND trainer_type='PG' AND is_archived=0 ORDER BY id FOR UPDATE");
        $q->execute([$scope]);$trainers=[];
        foreach($q->fetchAll(PDO::FETCH_ASSOC) as $t){
            $id=(int)$t['id'];
            $trainers[]=['trainerId'=>$id,'name'=>$t['name'],'budget'=>$day===null?null:pokelar_as_budget($pdo,$scope,$id,$day)];
        }
        return ['ok'=>true,'ready'=>true,'day'=>$day,'writable'=>$root['status']==='active','window'=>$day===null?null:pokelar_as_window($pdo,$scope,$day),'trainers'=>$trainers];
    }
    $day=$body['day']??null;$revision=$body['expectedRevision']??null;$enabled=$body['enabled']??null;
    if(!is_int($day)||$day<0||$day>2147483647||!is_string($revision)||pokelar_cam_uint($revision)===null||!is_bool($enabled))
        throw new DomainException('Configurazione attività non valida.',400);
    if($route==='/admin/activities/window'){
        if(array_diff(array_keys($body),['day','expectedRevision','enabled']))throw new DomainException('Configurazione attività non valida.',400);
        return pokelar_as_set_window($pdo,$ctx,$day,$enabled,$revision);
    }
    $id=$body['trainerId']??null;$total=$body['totalBudgetUT']??null;
    if(array_diff(array_keys($body),['day','expectedRevision','enabled','trainerId','totalBudgetUT'])||
        !is_int($id)||$id<1||!is_int($total)||$total<0||$total>2147483647)
        throw new DomainException('Budget attività non valido.',400);
    return pokelar_as_set_budget($pdo,$ctx,$id,$day,$total,$enabled,$revision);
}
