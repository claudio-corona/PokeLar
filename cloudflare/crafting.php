<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!isset($db))exit;

foreach($db->query("SELECT id,slug,description,image_url FROM items WHERE slug IS NOT NULL AND slug<>'' ORDER BY id") as $item){
    $image=$item['image_url'];
    // Worker cannot serve legacy upload paths. Keep URLs already hosted externally.
    if(!is_string($image)||!str_starts_with($image,'https://'))$image=null;
    row('crafting_item_refs',[$item['id'],$item['slug'],$item['description']??'',$image]);
}
if(pokelar_table_exists($db,'cf_recipe_edits')){
    foreach($db->query("SELECT e.* FROM cf_recipe_edits e JOIN campaign_config c ON c.id=e.campaign_id
        WHERE c.status IN ('active','archived')") as $entry){
        row('crafting_recipe_edits',[$entry['campaign_id'],$entry['recipe_id'],$entry['revision'],$entry['recipe_json']]);
    }
}
if(pokelar_table_exists($db,'cf_stations')){
    foreach($db->query("SELECT s.* FROM cf_stations s JOIN campaign_config c ON c.id=s.campaign_id
        JOIN location_runtime r ON r.campaign_id=c.id WHERE c.status IN ('active','archived')") as $entry){
        row('crafting_stations',[$entry['campaign_id'],$entry['entity_id'],$entry['specialization'],$entry['station_level'],
            $entry['capabilities_json'],$entry['enabled'],$entry['revision']]);
    }
}
