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
    LEFT JOIN trainers t ON t.id=p.trainer_id AND t.campaign_id=c.id AND t.is_archived=0
    WHERE (p.trainer_id IS NULL OR t.id IS NOT NULL) AND c.status IN ('active','archived')") as $pokemon){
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
foreach(['trainer'=>'trainers','pokemon'=>'trainer_pokemon'] as $kind=>$table){
    $owner=$kind==='pokemon'?'p.trainer_id':'p.id';
    foreach($db->query("SELECT p.* FROM $table p JOIN campaign_config c ON c.id=p.campaign_id
        LEFT JOIN trainers t ON t.id=$owner AND t.campaign_id=c.id AND t.is_archived=0
        WHERE ($owner IS NULL OR t.id IS NOT NULL) AND c.status IN ('active','archived')") as $subject){
        $isPokemon=$kind==='pokemon';
        $species=$isPokemon?pokelar_progression_species($db,(int)$subject['species_id']):[];
        $traits=$isPokemon?pokelar_pokemon_traits($subject,$species):pokelar_trainer_traits($subject,[]);
        $progress=pokelar_progression_state($subject);
        $rank=pokelar_rank_index($subject['rank_label']);
        $modeVitals=[];
        foreach(['tabletop','separate','separate_hp_limit'] as $mode){
            $raw=$isPokemon?pokelar_pokemon_derived($subject,$species,$mode):
                pokelar_derived($traits['attributes'],[],$subject['rank_label'],4,$mode);
            $limits=$isPokemon?pokelar_json_decode_array($subject['attr_limits_json']??null)+
                pokelar_json_decode_array($species['attr_limits_json']??null):[];
            $hpAttribute=$isPokemon&&$mode==='separate_hp_limit'&&($limits['ins']??0)>($limits['vit']??0)?'ins':'vit';
            $modeVitals[$mode]=['hp'=>$raw['maxHp'],'will'=>$raw['maxWill'],'hpAttribute'=>$hpAttribute];
        }
        row('item_progression',[$subject['campaign_id'],$kind,$subject['id'],json_encode([
            'rank'=>$rank,'attributes'=>$traits['attributes'],'social'=>$traits['social'],'vitals'=>$modeVitals,
            'pending'=>$progress['pending'],'allocated'=>$progress['allocated'],
            'limits'=>pokelar_progression_limits($progress,$traits,$species,$isPokemon?$subject:null,$rank)
        ],JSON_THROW_ON_ERROR)]);
    }
}
