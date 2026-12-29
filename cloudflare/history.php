<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!isset($db,$dir))exit;
require_once $api.'campaign_distribution.php';

foreach($db->query("SELECT id,data_mode,updated_at,(SELECT count(*) FROM trainers t WHERE t.campaign_id=campaign_config.id AND t.is_archived=1) archived FROM campaign_config WHERE status IN ('active','archived')") as $campaign){
    $scope=(string)$campaign['id'];
    row('legacy_campaign_summary',[$scope,$campaign['archived'],$campaign['data_mode'],$campaign['updated_at']]);
    $logs=$db->prepare('SELECT campaign_id,id,actor_user_id,actor_email,actor_role,action,entity_type,entity_id,details_json,created_at
        FROM operation_logs WHERE campaign_id=? ORDER BY id');
    $logs->execute([$scope]);
    while($log=$logs->fetch(PDO::FETCH_NUM))row('legacy_operations',$log);

    // Live and pending effects already belong to campaign_clock.
    $closed=$db->prepare("SELECT * FROM campaign_item_effects WHERE campaign_id=? AND state NOT IN ('active','pending') ORDER BY id");
    $closed->execute([$scope]);
    while($effect=$closed->fetch(PDO::FETCH_ASSOC))
        row('legacy_closed_effects',[$scope,$effect['id'],json_encode($effect,JSON_THROW_ON_ERROR)]);

    if(!pokelar_distribution_ready($db))continue;
    $sources=pokelar_distribution_preflight($db,['campaignId'=>$scope,'role'=>'master']);
    foreach($sources as $source=>$result){
        row('legacy_distribution_sources',[$scope,$source,$result['historyCount']]);
        foreach($result['rows'] as $entry)
            row('legacy_distribution_rows',[$scope,$source,$entry['legacy']['id'],json_encode($entry,JSON_THROW_ON_ERROR)]);
    }
}
if(!touch($dir.'/campaign-history'))throw new RuntimeException('Esportazione storico incompleta.');
