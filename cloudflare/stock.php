<?php
// Offline source adapter, loaded by export.php inside its read-only transaction.
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!isset($db))exit;
require_once $api.'item_triggers.php';
foreach($db->query('SELECT id FROM items') as $item){
    $profile=pokelar_item_trigger_profile($db,(int)$item['id'],'teach');
    row('teaching_items',[$item['id'],$profile?json_encode($profile,JSON_THROW_ON_ERROR):null]);
}
foreach($db->query('SELECT id,category,power FROM moves') as $move)
    row('teaching_moves',[$move['id'],pokelar_item_move_category($move),$move['power']]);
$invalid=$db->prepare('SELECT 1 FROM trainer_inventory i JOIN trainer_pokemon p ON p.held_inventory_id=i.id
    WHERE i.trainer_id=? AND (NOT(p.trainer_id <=> i.trainer_id) OR NOT(p.campaign_id <=> ?)) LIMIT 1');
foreach($db->query("SELECT id FROM campaign_config WHERE status IN ('active','archived')") as $campaign){
    $scope=$campaign['id'];
    $settings=pokelar_combat_settings($db,$scope);
    row('rules',[$scope,json_encode([
        'defenseMode'=>pokelar_defense_mode($db,$scope),
        'combatRules'=>($settings['combatRules']??[])+POKELAR_COMBAT_DEFAULTS,
        'technicalMoves'=>$settings['technicalMoves']??[],
        'ranks'=>POKELAR_RANKS,'trainerAgeBonuses'=>POKELAR_TRAINER_AGE_BONUSES,
        'trainerAttributeLimits'=>pokelar_trainer_editor_limits()],JSON_THROW_ON_ERROR)]);
    foreach(pokelar_cam_http_peers($db,['campaignId'=>$scope]) as $t){
        $id=(int)$t['id'];
        $invalid->execute([$id,$scope]);
        if($invalid->fetchColumn())throw new RuntimeException('Assegnazione inventario da verificare');
        $inventory=pokelar_fetch_trainer_inventory($db,$id,$scope);
        row('bags',[$scope,$id,pokelar_inventory_snapshot_token($id,$inventory),json_encode($inventory,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE)]);
    }
}
