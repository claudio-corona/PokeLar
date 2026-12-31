<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!isset($db))exit;
// learnset/evolution/attrLimits/baseHp/socialBase/abilities/isCustom feed the
// progression and mega parity on the Worker (pokerole_species_payload keys).
$fields=array_flip(['id','dexNumber','name','formName','catalogName','categoryIt','pokedexDescriptionIt',
    'pokedexDescriptionSource','cryAudioUrl','pokeapiPokemonId','heightM','weightKg','gen','types','baseStats','spriteUrl',
    'baseHp','attrLimits','socialBase','abilities','learnset','evolution','isCustom']);
foreach($db->query('SELECT * FROM pokemon_species') as $species){
    row('dex_species',[$species['id'],json_encode(array_intersect_key(pokelar_species_payload($species),$fields),JSON_THROW_ON_ERROR)]);
}
$fields=array_flip(['name','nickname','species','speciesId','formName','dexNumber','types','rank','nature','level',
    'spriteUrl','notes','evolutionLine','learnsetSummary','stats','attrLimits','socialStats','skills','moves','abilities',
    'hpCurrent','hpMax','hpBase','willCurrent','willMax','willBase','statusCondition','size','gender','trainingPoints','derived']);
foreach($db->query("SELECT id FROM campaign_config WHERE status IN ('active','archived')") as $campaign){
    $scope=$campaign['id'];
    $q=$db->prepare('SELECT id FROM trainer_pokemon WHERE campaign_id=?');
    $q->execute([$scope]);
    foreach($q->fetchAll(PDO::FETCH_COLUMN) as $pid){
        $member=pokelar_admin_fetch_single_pokemon($db,(int)$pid,[],$scope);
        if($member)row('dex_members',[$scope,$pid,json_encode(array_intersect_key($member,$fields),JSON_THROW_ON_ERROR)]);
    }
    $target=pokelar_fetch_master_bootstrap($db,true,null,false,$scope)['dexTarget'];
    if($target){
        unset($target['pokemon'],$target['speciesProfile'],$target['authorizedDexLevel']);
        row('dex_targets',[$scope,json_encode($target,JSON_THROW_ON_ERROR)]);
    }
}
