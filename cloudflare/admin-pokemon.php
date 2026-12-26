<?php
// The full administrative card contains private fields. Never include it in player profiles.
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!isset($db))exit;
foreach($db->query("SELECT p.campaign_id,p.id FROM trainer_pokemon p JOIN campaign_config c ON c.id=p.campaign_id
    LEFT JOIN trainers t ON t.id=p.trainer_id AND t.campaign_id=p.campaign_id
    WHERE c.status IN ('active','archived') AND (p.trainer_id IS NULL OR t.id IS NOT NULL)
    ORDER BY p.campaign_id,p.id") as $source){
    $card=pokelar_admin_fetch_single_pokemon($db,(int)$source['id'],[],(string)$source['campaign_id']);
    if(!$card)throw new RuntimeException('Scheda Pokémon non disponibile per l’esportazione.');
    row('admin_pokemon',[$source['campaign_id'],(int)$source['id'],json_encode($card,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE)]);
}
if(!touch($dir.'/admin-pokemon'))throw new RuntimeException('Esportazione schede Pokémon incompleta.');

// No trainer bundle exists yet for a wild Pokémon. Select only the fields of a player member.
$playerFields=array_flip(['id','dbId','speciesId','name','nickname','species','formName','dexNumber','gender','rank',
    'level','nature','types','size','hpCurrent','hpMax','derived','campaignEffects','baseStats','baseSocialStats',
    'pendingProgression','hpBase','hpPercent','willCurrent','willMax','willBase','statusCondition','happiness','loyalty',
    'hungerPercent','pokeballItemId','pokeballName','stats','attrLimits','socialStats','skills','trainingPoints',
    'progressionVersion','modifiers','typeMatchups','moves','abilities','evolutionLine','learnsetSummary','notes']);
foreach($db->query("SELECT p.* FROM trainer_pokemon p JOIN campaign_config c ON c.id=p.campaign_id
    WHERE c.status IN ('active','archived') AND p.trainer_id IS NULL ORDER BY p.campaign_id,p.id") as $wild){
    $scope=(string)$wild['campaign_id'];
    $id=(int)$wild['id'];
    $card=pokelar_admin_fetch_single_pokemon($db,$id,[],$scope);
    $member=array_intersect_key($card,$playerFields);
    $member['potionStabilized']=$card['hpCurrent']===0&&isset($card['battleProfile']['potionStabilization']);
    $species=pokelar_progression_species($db,(int)$wild['species_id']);
    $member['megaSummary']=pokelar_mega_sheet_summary($db,$wild,$species,['id'=>0],$scope);
    unset($member['megaSummary']['deviceName'],$member['megaSummary']['invalidDevice']);
    row('wild_profiles',[$scope,$id,pokelar_rank_index($member['rank']),exportPorygon($member),
        json_encode($member,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE),pokelar_evolution_battle_block($db,$wild)]);
}
if(!touch($dir.'/wild-profiles'))throw new RuntimeException('Esportazione selvatici incompleta.');

if(pokelar_table_exists($db,'as_training_entries')&&pokelar_table_exists($db,'as_operations')){
    foreach($db->query("SELECT DISTINCT e.campaign_id,e.pokemon_id FROM as_training_entries e
        JOIN as_operations o ON o.campaign_id=e.campaign_id AND o.id=e.operation_id
        JOIN campaign_config c ON c.id=o.campaign_id
        WHERE c.status IN ('active','archived') AND o.status='started'") as $entry)
        row('pokemon_training_locks',[$entry['campaign_id'],(int)$entry['pokemon_id']]);
}
if(!touch($dir.'/training-locks'))throw new RuntimeException('Controllo allenamenti incompleto.');
