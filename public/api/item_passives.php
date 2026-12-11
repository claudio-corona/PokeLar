<?php
declare(strict_types=1);
require_once __DIR__.'/item_held_events.php';
require_once __DIR__.'/item_triggers.php';

function pokelar_item_held_profile(?string $json): ?array
{
    if ($json===null) return null;
    try {
        $profile=json_decode($json,true,512,JSON_THROW_ON_ERROR);
        if (!is_array($profile) || array_diff(array_keys($profile),['version','trigger','effects']) ||
            ($profile['version'] ?? null)!==1 || ($profile['trigger'] ?? null)!=='held' ||
            !is_array($profile['effects'] ?? null) || !array_is_list($profile['effects']) || !$profile['effects']) {
            throw new DomainException('Profilo passivo non supportato.');
        }
        $seen=[];
        foreach ($profile['effects'] as $effect) {
            if (!is_array($effect)) throw new DomainException('Effetto passivo non valido.');
            // Reject repeated effects rather than granting the same rule twice.
            $identity=$effect; ksort($identity);
            foreach ($identity as &$value) if (is_array($value)) sort($value);
            unset($value);
            $key=json_encode($identity,JSON_THROW_ON_ERROR);
            if (isset($seen[$key])) throw new DomainException('Effetto passivo duplicato.');
            $seen[$key]=true;
            $kind=$effect['kind'] ?? '';
            $keys=match ($kind) {
                'damageDice'=>['moveType','requiresMultiAction','moveCategories','amount'],
                'stat'=>['stat','amount'],
                'initiative','incomingLowAccuracy','accuracyDice','lowAccuracyReduction'=>['amount'],
                'highCritical'=>['moveCategories'],
                default=>null,
            };
            if ($keys===null) {
                if (!pokelar_item_extended_held_valid($effect)) throw new DomainException('Effetto passivo non supportato.');
                continue;
            }
            if (!is_array($effect) || array_diff(array_keys($effect),['kind','speciesDex','evolutionStages',...$keys])) throw new DomainException('Campi passivi non supportati.');
            if ($kind!=='highCritical' && (!is_int($effect['amount'] ?? null) || ($kind==='stat' ? $effect['amount']===0 : $effect['amount']<1) || abs($effect['amount'])>100)) throw new DomainException('Bonus passivo non valido.');
            if ($kind==='stat' && !in_array($effect['stat'] ?? '',['str','dex','vit','spe','ins','tough','cool','beauty','cute','clever','defense','specialDefense'],true)) throw new DomainException('Statistica passiva non supportata.');
            if (array_key_exists('moveType',$effect) && (!is_string($effect['moveType']) || !isset(pokelar_type_chart()[$effect['moveType']]))) throw new DomainException('Tipo passivo non valido.');
            if (array_key_exists('requiresMultiAction',$effect) && !is_bool($effect['requiresMultiAction'])) throw new DomainException('Proprietà passiva non valida.');
            foreach (['speciesDex','evolutionStages','moveCategories'] as $key) {
                if (!array_key_exists($key,$effect)) continue;
                $values=$effect[$key];
                if (!is_array($values) || !array_is_list($values) || !$values || count(array_unique($values,SORT_REGULAR))!==count($values)) throw new DomainException('Restrizione passiva non valida.');
                foreach ($values as $value) {
                    $valid=match ($key) {
                        'speciesDex'=>is_int($value) && $value>0,
                        'evolutionStages'=>in_array($value,[1,2,3],true),
                        'moveCategories'=>in_array($value,['physical','special'],true),
                    };
                    if (!$valid) throw new DomainException('Restrizione passiva non supportata.');
                }
            }
        }
        return $profile;
    } catch (Throwable $e) {
        error_log('Pokelar held profile: '.$e->getMessage());
        return null;
    }
}

// Called only with a server-built card after held/ability/form overrides.
function pokelar_item_held_effects(PDO $pdo,array $pokemon,?string $scope=null): array
{
    static $warnedStages=[];
    if (empty($pokemon['heldItemId']) || !pokelar_col_exists($pdo,'items','effect_definitions_json') ||
        !pokelar_battle_held_effects_allowed($pdo,$pokemon,$scope)) return [];
    $q=$pdo->prepare('SELECT effect_definitions_json FROM items i WHERE id=?'.($scope!==null?' AND '.pokelar_item_scope_sql('i','?'):''));
    $q->execute([$pokemon['heldItemId'],...($scope!==null?[$scope]:[])]);
    $json=$q->fetchColumn();
    $profile=pokelar_item_held_profile($json===false ? null : $json);
    if (!$profile) return [];
    $species=null;
    $effects=[];
    foreach ($profile['effects'] as $effect) {
        if (isset($effect['speciesDex']) || isset($effect['evolutionStages'])) {
            $species ??= pokelar_progression_species($pdo,isset($pokemon['speciesId']) ? (int)$pokemon['speciesId'] : null);
            // Never trust the card's editable dex number or infer an unverified form/stage.
            if (!$species || !empty($species['is_custom']) ||
                ($pokemon['species'] ?? '')!==$species['name']) continue;
            if (isset($effect['speciesDex'])) {
                if (!empty($species['catalog_form_key']) || !empty($species['form_name'])) continue;
                if (!preg_match('/^#?(\d+)$/D',(string)$species['dex_number'],$match) || !in_array((int)$match[1],$effect['speciesDex'],true)) continue;
            }
            if (isset($effect['evolutionStages'])) {
                $stage=pokelar_json_decode_array($species['evolution_json'] ?? null)['stage'] ?? null;
                if (!in_array($stage,[1,2,3],true)) {
                    if (!isset($warnedStages[$species['id']])) error_log('Pokelar held: stadio evolutivo esplicito mancante per species_id='.$species['id']);
                    $warnedStages[$species['id']]=true;
                    continue;
                }
                if (!in_array($stage,$effect['evolutionStages'],true)) continue;
            }
        }
        $effects[]=$effect;
    }
    return $effects;
}

function pokelar_item_held_bonus(array $pokemon,string $kind,array $move=[],array $rules=[]): int
{
    $bonus=0;
    foreach ($pokemon['_heldEffects'] ?? [] as $effect) {
        if ($effect['kind']!==$kind) continue;
        if (isset($effect['moveType']) && $effect['moveType']!==pokelar_type_key((string)($move['type'] ?? ''))) continue;
        if (!empty($effect['requiresMultiAction']) && !preg_match('/azione-doppia|azione-tripla|azioni-successive|successive-actions/',pokelar_slug((string)($rules['properties_text'] ?? '')))) continue;
        if (isset($effect['moveCategories'])) {
            $category=match(pokelar_slug((string)($move['category'] ?? ''))) {
                'physical','fisico','fisica'=>'physical', 'special','speciale'=>'special', default=>null,
            };
            if (!in_array($category,$effect['moveCategories'],true)) continue;
        }
        $bonus+=$effect['amount'] ?? 1;
    }
    return $bonus;
}

function pokelar_item_held_card(PDO $pdo,array $pokemon,array $state=[],?string $scope=null): array
{
    $pokemon['_heldEffects']=pokelar_item_held_effects($pdo,$pokemon,$scope);
    $pokemon['_heldChargeMoves']=[];
    if (pokelar_item_held_bonus($pokemon,'skipCharge')) {
        foreach ($pokemon['moves'] ?? [] as $m) {
            if (!empty($m['isLearned']) && pokelar_battle_has_move_property(pokelar_battle_move_rules($pdo,$m),'carica','charge')) $pokemon['_heldChargeMoves'][$m['id']]=$m['name'];
        }
    }
    $pokemon['_heldChoice']=$state['heldChoices'][$pokemon['dbId']][pokelar_item_held_identity($pokemon)] ?? [];
    $pokemon['_heldStatBonuses']=[];
    foreach (pokelar_item_held_traits($pokemon) as $stat=>$directions) {
        $amount=($directions['up']['amount'] ?? 0)+($directions['down']['amount'] ?? 0);
        $field=isset($pokemon['stats'][$stat]) ? 'stats' : (isset($pokemon['socialStats'][$stat]) ? 'socialStats' : 'derived');
        if (!isset($pokemon[$field][$stat])) continue;
        $before=$pokemon[$field][$stat];
        $after=$amount>0 ? (!empty($pokemon['_battleMega']) ? $before+$amount : max($before,min(10,$before+$amount))) : min($before,max(1,$before+$amount));
        $pokemon[$field][$stat]=$after;
        $pokemon['_heldStatBonuses'][$stat]=$after-$before;
        foreach (match($stat) {'str'=>['physicalClash'],'spe'=>['specialClash'],'dex'=>['evasion','initiative'],default=>[]} as $key) {
            if (isset($pokemon['derived'][$key])) $pokemon['derived'][$key]+=$after-$before;
        }
    }
    if (isset($pokemon['derived']['initiative'])) $pokemon['derived']['initiative']+=pokelar_item_held_bonus($pokemon,'initiative');
    return $pokemon;
}

function pokelar_item_held_damage_dice(PDO $pdo,array $pokemon,array $move,array $rules=[],?string $scope=null): int
{
    if (pokelar_battle_is_support($move) || pokelar_battle_fixed_damage($rules)!==null) return 0;
    $pokemon['_heldEffects'] ??= pokelar_item_held_effects($pdo,$pokemon,$scope);
    return pokelar_item_held_bonus($pokemon,'damageDice',$move,$rules);
}

function pokelar_item_held_target_penalties(PDO $pdo,array $state,array $targets,array $attacker,?string $scope=null): array
{
    if (pokelar_battle_has_ability($attacker,'keen-eye','sguardofermo')) return [];
    $penalties=[];
    foreach ($targets as $key) {
        $id=$state['participants'][$key]['pokemonId'] ?? null;
        $card=$id ? pokelar_battle_card($pdo,$state,$id,$scope) : null;
        $bonus=pokelar_item_held_bonus($card ?? [],'incomingLowAccuracy');
        if ($bonus) $penalties[$key]=$bonus;
    }
    return $penalties;
}
