<?php
declare(strict_types=1);
// R05.1a: campaign-scoped budget/window foundation, not a public activity writer.
require_once __DIR__.'/location_foundation.php';
require_once __DIR__.'/campaign_context.php';
require_once __DIR__.'/campaign_admin.php';

function pokelar_as_ready(PDO $pdo):bool{
    return strtolower((string)pokelar_cam_schema_table($pdo,'as_windows'))==='innodb'
        &&strtolower((string)pokelar_cam_schema_table($pdo,'as_trainer_days'))==='innodb';
}
function pokelar_as_install(PDO $pdo,bool $offlineApproved=false):array{
    if(PHP_SAPI!=='cli'||$pdo->inTransaction()||!$offlineApproved)
        throw new LogicException('R05 explicit offline approval required');
    pokelar_locations_assert_cam($pdo);
    $sql=file_get_contents(__DIR__.'/../../database/migrations/activities/01_foundation.sql');
    if($sql===false)throw new RuntimeException('Missing R05 schema');
    $applied=[];
    foreach(explode(';',$sql) as $stmt){
        $stmt=trim($stmt);
        if($stmt==='')continue;
        if(!preg_match('/^CREATE TABLE IF NOT EXISTS (as_windows|as_trainer_days) \(/D',$stmt,$m))
            throw new LogicException('Unexpected R05 DDL');
        if(!pokelar_cam_schema_table($pdo,$m[1])){$pdo->exec($stmt);$applied[]=$m[1];}
    }
    foreach(['as_windows','as_trainer_days'] as $table){
        if(strtolower((string)pokelar_cam_schema_table($pdo,$table))!=='innodb')throw new RuntimeException('Invalid R05 storage');
        pokelar_cam_assert_col($pdo,$table,'campaign_id','varchar(32)',false,'utf8mb4_unicode_ci');
        pokelar_cam_assert_col($pdo,$table,'canonical_day','int unsigned',false);
        pokelar_cam_assert_col($pdo,$table,'revision','bigint unsigned',false);
    }
    pokelar_cam_assert_col($pdo,'as_windows','enabled_global','tinyint',false);
    foreach(['budget_ut','spent_ut'] as $col)pokelar_cam_assert_col($pdo,'as_trainer_days',$col,'int unsigned',false);
    pokelar_cam_assert_col($pdo,'as_trainer_days','enabled_individual','tinyint',false);
    pokelar_cam_assert_col($pdo,'as_trainer_days','trainer_id','bigint unsigned',false);
    pokelar_cam_schema_index($pdo,'as_windows','PRIMARY',['campaign_id','canonical_day'],true,$applied);
    pokelar_cam_schema_index($pdo,'as_trainer_days','PRIMARY',['campaign_id','trainer_id','canonical_day'],true,$applied);
    pokelar_cam_schema_fk($pdo,'as_windows','fk_as_window_campaign',['campaign_id'],'campaign_config',['id'],$applied);
    pokelar_cam_schema_fk($pdo,'as_trainer_days','fk_as_day_trainer',['campaign_id','trainer_id'],'trainers',['campaign_id','id'],$applied);
    return $applied;
}
function pokelar_as_day_from_hour(mixed $hour):?int{
    if($hour===null)return null;
    $value=filter_var($hour,FILTER_VALIDATE_INT,['options'=>['min_range'=>0]]);
    if($value===false||intdiv($value,24)>2147483647)throw new DomainException('Clock non valido.',409);
    return intdiv($value,24);
}
function pokelar_as_scope(PDO $pdo,array $ctx,bool $masterWrite=false):string{
    if(!$pdo->inTransaction())throw new LogicException('R05 requires CAM transaction');
    if(!pokelar_as_ready($pdo))throw new DomainException('Attività Secondarie non inizializzate.',503);
    if(!in_array($ctx['role']??null,['master','trainer'],true)
        ||!pokelar_cam_valid_id($ctx['campaignId']??null)
        ||($masterWrite&&(($ctx['role']??null)!=='master'||empty($ctx['write']))))
        throw new DomainException('Accesso non disponibile.',403);
    return $ctx['campaignId'];
}
function pokelar_as_root(PDO $pdo,string $scope):array{
    $q=$pdo->prepare('SELECT campaign_hour,status FROM campaign_config WHERE id=? FOR UPDATE');
    $q->execute([$scope]);$row=$q->fetch(PDO::FETCH_ASSOC);
    if(!$row)throw new DomainException('Campagna non disponibile.',404);
    return $row;
}
function pokelar_as_trainer(PDO $pdo,array $ctx,string $scope,?int $target=null):int{
    if(($ctx['role']??null)==='trainer'){
        $own=pokelar_cam_uint($ctx['trainerId']??null);
        if($own===null||$own==='0'||(string)(int)$own!==$own||($target!==null&&(string)$target!==$own))
            throw new DomainException('Allenatore non disponibile.',404);
        $target=(int)$own;
    }
    if($target===null||$target<1)throw new DomainException('Allenatore non disponibile.',404);
    $q=$pdo->prepare("SELECT id FROM trainers WHERE campaign_id=? AND id=? AND trainer_type='PG' AND is_archived=0 FOR UPDATE");
    $q->execute([$scope,$target]);
    if($q->fetchColumn()===false)throw new DomainException('Allenatore non disponibile.',404);
    return $target;
}
function pokelar_as_window(PDO $pdo,string $scope,int $day):array{
    $q=$pdo->prepare('SELECT enabled_global,revision FROM as_windows WHERE campaign_id=? AND canonical_day=? FOR UPDATE');
    $q->execute([$scope,$day]);$r=$q->fetch(PDO::FETCH_ASSOC);
    return $r?['enabled'=>(bool)$r['enabled_global'],'revision'=>(string)$r['revision']]:['enabled'=>false,'revision'=>'0'];
}
function pokelar_as_budget(PDO $pdo,string $scope,int $id,int $day):array{
    $q=$pdo->prepare('SELECT enabled_individual,budget_ut,spent_ut,revision FROM as_trainer_days WHERE campaign_id=? AND trainer_id=? AND canonical_day=? FOR UPDATE');
    $q->execute([$scope,$id,$day]);$r=$q->fetch(PDO::FETCH_ASSOC);
    if(!$r)return ['enabled'=>false,'budgetUT'=>8,'spentUT'=>0,'remainingUT'=>8,'revision'=>'0'];
    $budget=(int)$r['budget_ut'];$spent=(int)$r['spent_ut'];
    if($budget<0||$spent<0||$spent>$budget||$budget>2147483647)throw new DomainException('Registro UT da riconciliare.',409);
    return ['enabled'=>(bool)$r['enabled_individual'],'budgetUT'=>$budget,'spentUT'=>$spent,'remainingUT'=>$budget-$spent,'revision'=>(string)$r['revision']];
}
// Read projections never create daily rows or mutate the clock.
function pokelar_as_read_day(PDO $pdo,array $ctx,?int $target=null):array{
    $scope=pokelar_as_scope($pdo,$ctx);$root=pokelar_as_root($pdo,$scope);
    $id=pokelar_as_trainer($pdo,$ctx,$scope,$target);$day=pokelar_as_day_from_hour($root['campaign_hour']);
    if($day===null)return ['ok'=>true,'trainerId'=>$id,'day'=>null,'available'=>false,'window'=>null,'budget'=>null];
    $window=pokelar_as_window($pdo,$scope,$day);$budget=pokelar_as_budget($pdo,$scope,$id,$day);
    return ['ok'=>true,'trainerId'=>$id,'day'=>$day,'available'=>$root['status']==='active'&&$window['enabled']&&$budget['enabled'],
        'window'=>$window,'budget'=>$budget];
}
function pokelar_as_require_current(PDO $pdo,string $scope,int $day):void{
    $root=pokelar_as_root($pdo,$scope);
    if($root['status']!=='active')throw new DomainException('Campagna in sola lettura.',403);
    if(pokelar_as_day_from_hour($root['campaign_hour'])!==$day)throw new DomainException('Giorno cambiato o non impostato.',409);
}
function pokelar_as_set_window(PDO $pdo,array $ctx,int $day,bool $enabled,string $expectedRevision):array{
    $scope=pokelar_as_scope($pdo,$ctx,true);pokelar_as_require_current($pdo,$scope,$day);
    $before=pokelar_as_window($pdo,$scope,$day);
    if($before['revision']!==$expectedRevision)throw new DomainException('Finestra modificata.',409);
    // Root lock serializes even the first insert. Reopening never touches budgets.
    $pdo->prepare('INSERT INTO as_windows(campaign_id,canonical_day,enabled_global,revision) VALUES(?,?,?,1)
        ON DUPLICATE KEY UPDATE enabled_global=VALUES(enabled_global),revision=revision+1')->execute([$scope,$day,(int)$enabled]);
    $after=pokelar_as_window($pdo,$scope,$day);
    pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$scope,'as.window','campaign',$scope,['day'=>$day,'before'=>$before,'after'=>$after]);
    return ['ok'=>true,'day'=>$day,'window'=>$after];
}
function pokelar_as_set_budget(PDO $pdo,array $ctx,int $target,int $day,int $total,bool $enabled,string $expectedRevision):array{
    $scope=pokelar_as_scope($pdo,$ctx,true);pokelar_as_require_current($pdo,$scope,$day);
    $id=pokelar_as_trainer($pdo,$ctx,$scope,$target);
    if($total<0||$total>2147483647)throw new DomainException('Budget UT non valido.',400);
    $before=pokelar_as_budget($pdo,$scope,$id,$day);
    if($before['revision']!==$expectedRevision||$total<$before['spentUT'])
        throw new DomainException('Budget modificato o inferiore alle UT spese.',409);
    $pdo->prepare('INSERT INTO as_trainer_days(campaign_id,trainer_id,canonical_day,enabled_individual,budget_ut,spent_ut,revision)
        VALUES(?,?,?,?,?,0,1) ON DUPLICATE KEY UPDATE enabled_individual=VALUES(enabled_individual),budget_ut=VALUES(budget_ut),revision=revision+1')
        ->execute([$scope,$id,$day,(int)$enabled,$total]);
    $after=pokelar_as_budget($pdo,$scope,$id,$day);
    pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$scope,'as.budget','trainer',(string)$id,['day'=>$day,'before'=>$before,'after'=>$after]);
    return ['ok'=>true,'day'=>$day,'trainerId'=>$id,'budget'=>$after];
}
// No generic debit endpoint. The next slice adds operation receipts, participant
// locks and atomic domain adapters before any UT can be charged.
