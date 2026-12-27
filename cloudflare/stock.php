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
$balance=$db->prepare('SELECT pokedollars FROM trainers WHERE campaign_id=? AND id=? AND is_archived=0');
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
        $balance->execute([$scope,$id]);
        row('trainer_balances',[$scope,$id,$balance->fetchColumn()]);
        row('bags',[$scope,$id,pokelar_inventory_snapshot_token($id,$inventory),json_encode($inventory,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE)]);
    }
}
foreach($db->query("SELECT id FROM campaign_config WHERE status IN ('active','archived')") as $campaign){
    $scope=$campaign['id'];
    foreach($db->query("SELECT id FROM items") as $item){
        $seal=pokelar_item_trigger_profile($db,(int)$item['id'],'capture',$scope);
        if($seal)row('battle_capture_catalog',[$scope,(int)$item['id'],json_encode($seal,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE)]);
        $equipment=pokelar_held_equipment($db,['heldItemId'=>(int)$item['id']],$scope);
        if(!in_array($equipment['kind']??null,['held','megaStone'],true))continue;
        row('held_catalog',[$scope,$item['id'],json_encode($equipment,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE)]);
    }
    $owned=$db->prepare('SELECT * FROM trainer_pokemon WHERE campaign_id=? AND trainer_id=?');
    foreach(pokelar_cam_http_peers($db,['campaignId'=>$scope]) as $t){
        $owned->execute([$scope,$t['id']]);
        foreach($owned as $pokemon)
            row('holders',[$scope,$t['id'],$pokemon['id'],$pokemon['name'],pokelar_held_change_block($db,$pokemon)]);
    }
    if(pokelar_table_exists($db,'entity_operations')){
        $reserved=$db->prepare("SELECT i.trainer_id,i.id,SUM(o.reserved_quantity) amount FROM entity_operations o
          JOIN trainer_inventory i ON i.id=o.inventory_id AND i.trainer_id=o.trainer_id
          JOIN trainers t ON t.id=i.trainer_id AND t.is_archived=0 AND t.campaign_id=o.campaign_id
          WHERE o.campaign_id=? AND o.status='pending' GROUP BY i.trainer_id,i.id HAVING amount>0");
        $reserved->execute([$scope]);
        foreach($reserved as $r)row('reservations',[$scope,$r['trainer_id'],$r['id'],$r['amount']]);
    }
}
touch("$dir/battle-capture");
