<?php
// Resolve source names under the original MariaDB collation only during export.
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!isset($db))exit;
$moveIds=[];
foreach($db->query('SELECT id,learnset_json FROM pokemon_species ORDER BY id') as $species){
    $entries=[];
    foreach(pokelar_learnset($species,true) as $entry){
        $name=$entry['name'];
        $id=$moveIds[$name]??=(int)(pokelar_catalog_move($db,$name)['id']??0);
        if($id)$entries[]=[$id,$entry['rank']];
    }
    row('species_moves',[(int)$species['id'],json_encode($entries,JSON_THROW_ON_ERROR)]);
}
if(!touch($dir.'/species-moves'))throw new RuntimeException('Esportazione mosse per specie incompleta.');

foreach($db->query('SELECT id,is_custom,name,form_name,evolution_json,catalog_form_key FROM pokemon_species ORDER BY id') as $species){
    // Same stage derivation the PHP runtime applies at request time: the raw
    // evolution_json stage, else 1–3 derived from the From/To links.
    $stage=pokelar_species_evolution($species)['stage'];
    row('battle_form_keys',[(int)$species['id'],$species['catalog_form_key']]);
    row('battle_species',[(int)$species['id'],(int)$species['is_custom'],$stage]);
}
if(!touch($dir.'/battle-forms'))throw new RuntimeException('Esportazione forme incompleta.');
if(!touch($dir.'/battle-species'))throw new RuntimeException('Esportazione stadi evolutivi incompleta.');

foreach($db->query('SELECT id,weight_kg FROM pokemon_species ORDER BY id') as $species){
    $id=(int)$species['id'];
    $template=pokelar_admin_inherit_species($db,[],$id);
    $template['weightKg']=$species['weight_kg']===null?null:(float)$species['weight_kg'];
    row('pokemon_templates',[$id,json_encode($template,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE)]);
}
foreach($db->query("SELECT DISTINCT TRIM(name_en) name FROM pokemon_natures WHERE TRIM(name_en)<>'' ORDER BY name") as $nature)
    row('pokemon_natures',[$nature['name']]);
foreach($db->query('SELECT id,name,slug,category,image_url FROM items ORDER BY id') as $item)
    if(pokelar_is_pokeball($item))row('pokeball_catalog',[(int)$item['id'],$item['name'],$item['image_url']]);
if(!touch($dir.'/pokemon-creation'))throw new RuntimeException('Esportazione modelli Pokémon incompleta.');
