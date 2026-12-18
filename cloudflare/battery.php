<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!isset($db))exit;
foreach($db->query("SELECT id FROM campaign_config WHERE status IN ('active','archived')") as $campaign){
    $scope=$campaign['id'];
    $snapshot=pokelar_cam_clock_read($db,['campaignId'=>$scope]);
    $root=$snapshot['campaign'];
    row('campaign_clock',[$scope,$root['campaign_hour'],(int)$root['campaign_time_revision'],$root['battery_drain_rate'],
        json_encode($snapshot['effects'],JSON_THROW_ON_ERROR)]);
    foreach($snapshot['devices']??[] as $device)row('batteries',[$scope,$device['id'],$device['battery_percent']]);
}
foreach($db->query("SELECT t.campaign_id,t.id,t.hunger_percent FROM trainers t JOIN campaign_config c ON c.id=t.campaign_id
    WHERE c.status IN ('active','archived') AND t.is_archived=0") as $trainer){
    row('trainer_hunger_baseline',$trainer);
}
if(pokelar_table_exists($db,'battle_shadow_wounds')){
    $index=0;
    foreach($db->query("SELECT w.campaign_id,w.pokemon_id,w.amount,w.expires_at_hour
        FROM battle_shadow_wounds w JOIN campaign_config c ON c.id=w.campaign_id
        JOIN trainer_pokemon p ON p.campaign_id=c.id AND p.id=w.pokemon_id
        WHERE c.status IN ('active','archived')") as $wound){
        row('locked_wounds',[$wound['campaign_id'],++$index,$wound['pokemon_id'],$wound['amount'],$wound['expires_at_hour']]);
    }
}
foreach($db->query("SELECT p.* FROM trainer_pokemon p JOIN campaign_config c ON c.id=p.campaign_id
    JOIN trainers t ON t.id=p.trainer_id AND t.campaign_id=c.id AND t.is_archived=0
    WHERE c.status IN ('active','archived')") as $pokemon){
    $scope=$pokemon['campaign_id'];
    $species=pokelar_progression_species($db,(int)$pokemon['species_id']);
    $projected=pokelar_campaign_project($db,$pokemon,true);
    $projected['_campaignDerived']=[];
    if(is_numeric($pokemon['happiness'])){
        $score=max(0,min(5,(int)$pokemon['happiness']));
        row('pokemon_happiness_baseline',[$scope,$pokemon['id'],$score]);
    }
    foreach(['tabletop','separate','separate_hp_limit'] as $mode){
        $derived=pokelar_pokemon_derived($projected,$species,$mode);
        if($derived['maxHp']>0&&$derived['maxWill']!==null)
            row('vital_traits',[$scope,$pokemon['id'],$mode,$derived['maxHp'],$derived['maxWill'],
                $species['base_hp']??$pokemon['hp_base'],pokelar_vitamin_limit($db,$pokemon,'baseHp'),
                pokelar_vitamin_limit($db,$pokemon,'willMax')]);
    }
    foreach(['tabletop','separate'] as $mode){
        $base=pokelar_pokemon_derived($projected,$species,$mode);
        $limits=pokelar_progression_limits(pokelar_progression_state($pokemon),
            pokelar_pokemon_traits($pokemon,$species),$species,$pokemon,pokelar_rank_index($pokemon['rank_label']));
        $traits=pokelar_pokemon_traits($pokemon,$species)['attributes'];
        $raw=pokelar_pokemon_derived($pokemon,$species,$mode);
        $limit=static function(string $key,string $attr)use($limits,$traits,$raw):?int{
            if(isset($limits[$key]))return (int)$limits[$key];
            return isset($limits[$attr],$traits[$attr],$raw[$key])?(int)($limits[$attr]+$raw[$key]-$traits[$attr]):null;
        };
        row('defensive_traits',[$scope,$pokemon['id'],$mode,$base['defense'],$base['specialDefense'],
            $limit('defense','vit'),$limit('specialDefense',$mode==='tabletop'?'vit':'ins')]);
    }
}
