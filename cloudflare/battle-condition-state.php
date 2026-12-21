<?php
// Persistent condition counters, exported only by the offline read-only adapter.
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!isset($db))exit;
$column=pokelar_col_exists($db,'trainer_pokemon','battle_conditions_json')?'p.battle_conditions_json':'NULL AS battle_conditions_json';
$persistent=array_flip(['burn','majorBurn','severeBurn','freeze','paralysis','poison','toxic','sleep']);
foreach($db->query("SELECT p.campaign_id,p.id,$column FROM trainer_pokemon p JOIN campaign_config c ON c.id=p.campaign_id
    WHERE c.status IN ('active','archived') ORDER BY p.campaign_id,p.id") as $pokemon){
    $raw=$pokemon['battle_conditions_json'];
    $record=$raw===null||$raw===''?[]:json_decode($raw,true,512,JSON_THROW_ON_ERROR);
    if(!is_array($record)||(array_is_list($record)&&$record!==[]))throw new RuntimeException('Contatori condizione non validi: '.$pokemon['id']);
    $record=array_intersect_key($record,$persistent);
    foreach($record as &$condition){
        if(!is_array($condition)||(array_is_list($condition)&&$condition!==[]))throw new RuntimeException('Record condizione non valido: '.$pokemon['id']);
        unset($condition['lastTest'],$condition['lastAttempt']);
        $condition=(object)$condition;
    }
    unset($condition);
    row('battle_condition_state',[$pokemon['campaign_id'],(int)$pokemon['id'],1,json_encode((object)$record,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE)]);
}
touch($dir.'/battle-condition-state');
