<?php
declare(strict_types=1);

const POKELAR_VITAMIN_TRAITS=['defense','specialDefense','baseHp','willMax'];

function pokelar_vitamin_limit(PDO $pdo,array $row,string $stat): ?int
{
    $species=pokelar_progression_species($pdo,(int)$row['species_id']);
    $traits=pokelar_pokemon_traits($row,$species);
    $limits=pokelar_progression_limits(pokelar_progression_state($row),$traits,$species,$row,pokelar_rank_index($row['rank_label']));
    if (isset($limits[$stat])) return $limits[$stat];
    if (in_array($stat,['defense','specialDefense'],true)) {
        $mode=pokelar_defense_mode($pdo,$row['campaign_id']??null);
        $attribute=$stat==='defense' || $mode==='tabletop' ? 'vit' : 'ins';
        if (!isset($limits[$attribute],$traits['attributes'][$attribute])) return null;
        $derived=pokelar_pokemon_derived($row,$species,$mode);
        return $limits[$attribute]+$derived[$stat]-$traits['attributes'][$attribute];
    }
    return null;
}

function pokelar_vitamin_validate(PDO $pdo,array $row,array $effect): void
{
    $stat=$effect['stat'];
    $species=pokelar_progression_species($pdo,(int)$row['species_id']);
    $traits=pokelar_pokemon_traits($row,$species);
    $derived=pokelar_pokemon_derived($row,$species,pokelar_defense_mode($pdo,$row['campaign_id']??null));
    $value=$traits['attributes'][$stat] ?? $traits['social'][$stat] ?? $derived[$stat] ?? null;
    if ($stat==='willMax') $value=$derived['maxWill'];
    if ($stat==='baseHp') $value=$species['base_hp'] ?? $row['hp_base'];
    if ($value===null) throw new DomainException('Parametro non disponibile per questo Pokémon.');
    if (!empty($effect['respectAttributeLimit'])) {
        $limit=pokelar_vitamin_limit($pdo,$row,$stat);
        if ($limit===null) throw new DomainException('Configura il limite del parametro prima di usare la vitamina.');
        if ($value+$effect['amount']>$limit) throw new DomainException('La vitamina supererebbe il limite del parametro.');
    }
}

function pokelar_vitamin_project(PDO $pdo,array $row,array $effects): array
{
    $bonuses=[];
    $limited=[];
    $species=pokelar_progression_species($pdo,(int)$row['species_id']);
    $derived=pokelar_pokemon_derived($row,$species,pokelar_defense_mode($pdo,$row['campaign_id']??null));
    foreach ($effects as $record) {
        $e=$record['effect'];
        if (!in_array($e['type'],['campaignTrait','rareCandy'],true)) continue;
        $stat=$e['stat'];
        if (!in_array($stat,POKELAR_VITAMIN_TRAITS,true)) continue;
        if (!empty($e['respectAttributeLimit'])) $limited[$stat]=($limited[$stat] ?? 0)+$e['amount'];
        else $bonuses[$stat]=($bonuses[$stat] ?? 0)+$e['amount'];
    }
    foreach ($limited as $stat=>$amount) {
        $limit=pokelar_vitamin_limit($pdo,$row,$stat);
        if (empty($row['_battleMega'])) $amount=$limit===null ? 0 : min($amount,max(0,$limit-($derived[$stat] ?? 0)));
        $bonuses[$stat]=($bonuses[$stat] ?? 0)+$amount;
    }
    $row['_campaignDerived']=$bonuses;
    return $row;
}

function pokelar_vitamin_expire(PDO $pdo,array $record,int $hour,?string $scope=null,bool $cancel=false): void
{
    if($scope!==null&&($record['campaign_id']??null)!==$scope)throw new LogicException('Effect outside locked campaign');
    $where=$scope!==null?' AND campaign_id=?':'';$args=$scope!==null?[$scope]:[];
    $pdo->prepare("UPDATE campaign_item_effects SET state=?,ended_hour=? WHERE id=?".$where)->execute([$cancel?'cancelled':'expired',$hour,$record['id'],...$args]);
    $e=json_decode($record['effect_json'],true,512,JSON_THROW_ON_ERROR);
    if (!in_array($e['stat'] ?? '',['baseHp','willMax'],true) || $record['pokemon_id']===null) return;
    if (!($row=pokelar_campaign_target($pdo,$record,$scope))) return;
    $effective=pokelar_campaign_project($pdo,$row,true);
    $derived=pokelar_pokemon_derived($effective,pokelar_progression_species($pdo,(int)$row['species_id']),pokelar_defense_mode($pdo,$row['campaign_id']??null));
    $field=$e['stat']==='baseHp' ? 'hp_current' : 'will_current';
    $max=$e['stat']==='baseHp' ? $derived['maxHp'] : $derived['maxWill'];
    if ($max!==null) $pdo->prepare("UPDATE trainer_pokemon SET $field=LEAST($field,?) WHERE id=?".$where)->execute([$max,$row['id'],...$args]);
}
