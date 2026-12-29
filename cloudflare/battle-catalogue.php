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

// Metadata edited by the platform console, outside the battle rules.
foreach([
    'species'=>'SELECT id,name,category_it,pokedex_description_it,pokedex_description_source,notes FROM pokemon_species WHERE is_custom=0',
    'natures'=>'SELECT id,name_it AS name,temperament,description FROM pokemon_natures',
    'move-properties'=>'SELECT id,label AS name,description,notes FROM move_property_notes'
] as $kind=>$query){
    foreach($db->query($query) as $entry){
        $id=(int)$entry['id'];
        unset($entry['id']);
        row('catalog_metadata',[$kind,$id,json_encode($entry,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE)]);
    }
}
foreach($db->query('SELECT * FROM items') as $item){
    $view=pokelar_cam_official_item_projection($item);
    row('catalog_metadata',['items',$view['dbId'],json_encode($view,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE)]);
}
touch($dir.'/catalog-metadata');
