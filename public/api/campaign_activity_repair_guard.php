<?php
declare(strict_types=1);
// Optional guard shared by ordinary Entity routes and AS adapter. No client
// parameter may authorize a linked finalization.
function pokelar_as_repair_link(PDO $pdo,string $scope,int $attempt):?array{
    if(!pokelar_table_exists($pdo,'as_repair_links'))return null;
    $q=$pdo->prepare('SELECT l.operation_id,o.trainer_id,o.status FROM as_repair_links l JOIN as_operations o ON o.campaign_id=l.campaign_id AND o.id=l.operation_id WHERE l.campaign_id=? AND l.entity_operation_id=? FOR UPDATE');
    $q->execute([$scope,$attempt]);return $q->fetch(PDO::FETCH_ASSOC)?:null;
}
function pokelar_as_repair_puzzle_guard(PDO $pdo,string $scope,int $attempt):void{
    $link=pokelar_as_repair_link($pdo,$scope,$attempt);if(!$link)return;
    require_once __DIR__.'/campaign_activity_sessions.php';
    $control=pokelar_as_control_row($pdo,$scope,(string)$link['operation_id']);
    if($link['status']!=='started'||!$control||pokelar_as_control_blocked($pdo,$scope,(int)$link['trainer_id'],$control))
        throw new DomainException('Riparazione sospesa o conclusa.',409);
    pokelar_as_assert_no_battle($pdo,$scope,(int)$link['trainer_id']);
}
function pokelar_as_repair_start_guard(PDO $pdo,string $scope,int $tid,?string $authorized):void{
    if(!pokelar_table_exists($pdo,'as_repair_links'))return;
    $q=$pdo->prepare("SELECT o.id,o.kind FROM as_participants p JOIN as_operations o ON o.campaign_id=p.campaign_id AND o.id=p.operation_id WHERE p.campaign_id=? AND p.trainer_id=? AND o.status='started' FOR UPDATE");
    $q->execute([$scope,$tid]);$r=$q->fetch(PDO::FETCH_ASSOC);
    if($r&&($authorized!==(string)$r['id']||$r['kind']!=='repair'))throw new DomainException('Allenatore impegnato nelle Attività Secondarie.',409);
    if(!$r&&$authorized!==null)throw new LogicException('Missing authorized repair session');
}
