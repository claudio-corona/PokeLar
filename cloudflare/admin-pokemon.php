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
