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

foreach($db->query('SELECT id,is_custom,evolution_json FROM pokemon_species ORDER BY id') as $species){
    $stage=pokelar_json_decode_array($species['evolution_json']??null)['stage']??null;
    row('battle_species',[(int)$species['id'],(int)$species['is_custom'],in_array($stage,[1,2,3],true)?$stage:null]);
}
if(!touch($dir.'/battle-species'))throw new RuntimeException('Esportazione stadi evolutivi incompleta.');
