<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!isset($db))exit;
foreach($db->query("SELECT id FROM campaign_config WHERE status IN ('active','archived')") as $campaign){
    $scope=$campaign['id'];
    $snapshot=pokelar_cam_clock_read($db,['campaignId'=>$scope]);
    $root=$snapshot['campaign'];
    row('campaign_clock',[$scope,$root['campaign_hour'],(int)$root['campaign_time_revision'],$root['battery_drain_rate'],
        json_encode($snapshot['effects'],JSON_THROW_ON_ERROR)]);
    foreach($snapshot['devices']??[] as $device)row('batteries',[$scope,$device['id'],$device['battery_percent']]);
}
foreach($db->query("SELECT t.campaign_id,t.id,t.hunger_percent FROM trainers t JOIN campaign_config c ON c.id=t.campaign_id
    WHERE c.status IN ('active','archived') AND t.is_archived=0") as $trainer){
    row('trainer_hunger_baseline',$trainer);
}
if(pokelar_table_exists($db,'battle_shadow_wounds')){
    $index=0;
    foreach($db->query("SELECT w.campaign_id,w.pokemon_id,w.amount,w.expires_at_hour
        FROM battle_shadow_wounds w JOIN campaign_config c ON c.id=w.campaign_id
        JOIN trainer_pokemon p ON p.campaign_id=c.id AND p.id=w.pokemon_id
        WHERE c.status IN ('active','archived')") as $wound){
        row('locked_wounds',[$wound['campaign_id'],++$index,$wound['pokemon_id'],$wound['amount'],$wound['expires_at_hour']]);
    }
}
