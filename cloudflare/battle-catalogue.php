<?php
// Offline adapter, called inside export.php's read-only source transaction.
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!isset($db))exit;
$moveFields=array_flip(['id','slug','name_it','name_en','move_type','category','power','accuracy','accuracy_stat',
    'accuracy_skill','accuracy_formula','accuracy_penalty','damage_stat','damage_formula','reaction','target',
    'move_group','priority','properties_text','effect_description','effects_json','mechanics_json','short_description',
    'source_page','comments','is_custom','updated_at']);
foreach($db->query('SELECT * FROM moves ORDER BY id') as $record){
    $record=array_intersect_key($record,$moveFields);
    $record['id']=(int)$record['id'];
    row('battle_move_catalog',[$record['id'],json_encode($record,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE)]);
}
$abilityFields=array_flip(['id','slug','name_it','name_en','ability_type','trigger_text','description',
    'mechanical_effects','source_page','is_custom','updated_at']);
foreach($db->query('SELECT * FROM abilities ORDER BY id') as $record){
    $record=array_intersect_key($record,$abilityFields);
    $record['id']=(int)$record['id'];
    row('battle_ability_catalog',[$record['id'],json_encode($record,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE)]);
}
touch($dir.'/battle-catalogue');
