<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!isset($db,$scope))exit;
if(!pokelar_table_exists($db,'distribution_stations')||!pokelar_table_exists($db,'distribution_stock'))return;

$stations=$db->prepare('SELECT campaign_id,entity_id,legacy_source,revision,operations_json,accept_unlisted
    FROM distribution_stations WHERE campaign_id=? ORDER BY entity_id');
$stations->execute([$scope]);
$legacySources=[];
foreach($stations as $station){
    row('scene_distribution_stations',$station);
    if($station['legacy_source']!==null)$legacySources[$station['legacy_source']]=true;
}
$stock=$db->prepare('SELECT s.id,s.campaign_id,s.entity_id,s.item_id,s.legacy_source,s.stock_qty,
    s.available,s.buy_price,s.sell_price,s.delivery,s.revision,s.legacy_id,s.legacy_snapshot_json,s.legacy_fingerprint
    FROM distribution_stock s JOIN items i ON i.id=s.item_id WHERE s.campaign_id=? ORDER BY s.id');
$stock->execute([$scope]);
foreach($stock as $entry)row('scene_distribution_stock',$entry);
$history=$db->prepare("SELECT campaign_id,id,entity_id,actor_user_id,action,details_json,created_at
    FROM operation_logs WHERE campaign_id=? AND entity_type='entity'
    AND action IN ('distribution.withdraw','distribution.deposit','distribution.purchase','distribution.sell','distribution.restock','distribution.remove_row') ORDER BY id");
$history->execute([$scope]);
foreach($history as $entry){
    $entry['details_json']??='{}';
    row('scene_distribution_history',[...array_values($entry),null,null]);
}
$legacyQueries=[
    'warehouse'=>'SELECT id,warehouse_item_id,item_name,trainer_id,delta_qty,reason,created_at FROM warehouse_movements WHERE campaign_id=?',
    'mensa'=>'SELECT id,mensa_item_id,item_name,trainer_id,quantity,unit_price,total_price,created_at FROM mensa_transactions WHERE campaign_id=?'
];
foreach($legacySources as $source=>$_){
    $query=$db->prepare($legacyQueries[$source]);$query->execute([$scope]);
    foreach($query as $entry)
        row('scene_distribution_legacy_history',[$scope,$source,$entry['id'],json_encode($entry,JSON_THROW_ON_ERROR)]);
}
