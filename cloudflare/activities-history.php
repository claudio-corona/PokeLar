<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!isset($db))exit;
require_once $api.'campaign_activity_operations.php';
require_once $api.'activity_will.php';
if(!pokelar_as_operations_ready($db))return;

$control=pokelar_table_exists($db,'as_session_control')
    ?['LEFT JOIN as_session_control s ON s.campaign_id=o.campaign_id AND s.operation_id=o.id',
        'COALESCE(s.execution_day,o.canonical_day) execution_day,s.interruption']
    :['','o.canonical_day execution_day,NULL interruption'];
$participants=$db->prepare('SELECT p.trainer_id,t.name,p.participation_role,p.debit_ut FROM as_participants p
    JOIN trainers t ON t.campaign_id=p.campaign_id AND t.id=p.trainer_id
    WHERE p.campaign_id=? AND p.operation_id=? ORDER BY p.participation_role,p.trainer_id');
foreach($db->query("SELECT o.*,$control[1] FROM as_operations o JOIN campaign_config c ON c.id=o.campaign_id
    $control[0] WHERE c.status IN ('active','archived') AND o.status IN ('succeeded','failed') ORDER BY o.id") as $entry){
    $scope=$entry['campaign_id'];$id=$entry['id'];
    $participants->execute([$scope,$id]);$people=$participants->fetchAll(PDO::FETCH_ASSOC);
    if(!$people)throw new RuntimeException('Registro delle attività da riconciliare.');
    $result=json_decode($entry['result_json'],true,512,JSON_THROW_ON_ERROR);
    $will=pokelar_activity_will_summary($result);
    row('legacy_activity_history',[$scope,$id,$entry['trainer_id'],$entry['canonical_day'],$entry['kind'],$entry['status'],
        $entry['execution_day'],$entry['interruption'],$will['spent'],$will['recovered'],
        $result['willRecovery']['pokemon']['day']??$result['willRecovery']['trainer']['day']??null]);
    foreach($people as $person)row('legacy_activity_participants',[$scope,$id,$person['trainer_id'],
        $person['name'],$person['participation_role'],$person['debit_ut']]);
}
