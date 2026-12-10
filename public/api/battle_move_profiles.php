<?php
declare(strict_types=1);

// NULL selects the legacy rules for the entire added-effect profile.
function pokelar_battle_move_profile(?string $json): ?array
{
    if ($json === null) return null;
    try {
        $profile = json_decode($json,true,512,JSON_THROW_ON_ERROR);
        if (!is_array($profile) || array_diff(array_keys($profile),['version','groups']) ||
            ($profile['version'] ?? null) !== 1 || !is_array($profile['groups'] ?? null) ||
            !array_is_list($profile['groups']) || count($profile['groups']) < 1 || count($profile['groups']) > 16) {
            throw new DomainException('Profilo v1 non valido.');
        }
        $ids = [];
        foreach ($profile['groups'] as $group) {
            if (!is_array($group) || array_diff(array_keys($group),['id','recipient','chanceDice','rollScope','effects']) ||
                !is_string($group['id'] ?? null) || !preg_match('/^g[1-9][0-9]*$/D',$group['id']) ||
                isset($ids[$group['id']]) || !in_array($group['recipient'] ?? null,['user','resolved_target'],true) ||
                ($group['rollScope'] ?? null) !== ($group['recipient'] === 'user' ? 'per_action' : 'per_recipient') ||
                !is_int($group['chanceDice'] ?? null) || $group['chanceDice'] < 0 || $group['chanceDice'] > 5 ||
                !is_array($group['effects'] ?? null) || !array_is_list($group['effects']) ||
                count($group['effects']) < 1 || count($group['effects']) > 16) {
                throw new DomainException('Gruppo v1 non valido.');
            }
            $ids[$group['id']] = true;
            $parameters = [];
            foreach ($group['effects'] as $effect) {
                if (!is_array($effect)) throw new DomainException('Effetto non valido.');
                $kind = $effect['kind'] ?? '';
                if ($kind === 'condition') {
                    $valid = !array_diff(array_keys($effect),['kind','condition']) &&
                        in_array($effect['condition'] ?? null,['burn','majorBurn','severeBurn','paralysis','poison','toxic','freeze','confusion','flinch','sleep'],true);
                } else {
                    $valid = is_int($effect['amount'] ?? null) && $effect['amount'] !== 0 && abs($effect['amount']) <= 3 &&
                        (($kind === 'stat' && !array_diff(array_keys($effect),['kind','stat','amount']) &&
                            in_array($effect['stat'] ?? null,['str','dex','vit','spe','ins','defense','specialDefense'],true)) ||
                        (in_array($kind,['accuracy_dice','accuracy_successes'],true) && !array_diff(array_keys($effect),['kind','amount'])));
                }
                $parameter = $kind.':'.($effect['stat'] ?? $effect['condition'] ?? '');
                if (!$valid || isset($parameters[$parameter])) throw new DomainException('Parametro v1 non valido o duplicato.');
                $parameters[$parameter] = true;
            }
        }
        return $profile;
    } catch (Throwable $e) {
        error_log('Pokelar effects_json: '.$e->getMessage().' Fallback legacy.');
        return null;
    }
}

/*
 * mechanics_json is deliberately independent from effects_json.  A malformed
 * mechanics profile is ignored, so the pre-existing move path remains the
 * exclusive fallback instead of partially applying an untrusted profile.
 */
function pokelar_battle_move_mechanics(?string $json): ?array
{
    if ($json === null || $json === '') return null;
    try {
        $profile = json_decode($json, true, 64, JSON_THROW_ON_ERROR);
        if (!is_array($profile) || array_diff(array_keys($profile), ['version','mechanics']) ||
            ($profile['version'] ?? null) !== 1 || !is_array($profile['mechanics'] ?? null) ||
            !array_is_list($profile['mechanics']) || !$profile['mechanics'] || count($profile['mechanics']) > 12) {
            throw new DomainException('Profilo meccaniche non valido.');
        }
        $kinds = ['heal','drain','groundVulnerability','damageDice','damageDiceScaled','forcedCritical',
            'requiresCondition','cureCondition','charge','recharge','ongoingDamage','repeatModifiers',
            'powerOverride','repeatHitEffect','actionWillCost','repeatConditionLimit','chainReward','recordMoveSuccess',
            'fieldEffect','fieldRemove','fieldSwap','resetBattleModifiers','shieldProfile','substituteDecoy',
            'weatherAccuracy','terrainMoveType','terrainReaction','damageReceivedThisTurn','initiativePlacement','leechSeed','redirectToAlly','phaseSix'];
        static $v5;
        $v5 ??= json_decode(file_get_contents(__DIR__.'/battle-v5-contracts.json'),true,flags:JSON_THROW_ON_ERROR);
        $kinds = [...$kinds,...array_keys($v5),...POKELAR_MOVE_EXTENSION_KINDS,...POKELAR_CATALOG_MOVE_KINDS,...POKELAR_CLOSEOUT_MOVE_KINDS];
        $extensionKinds=[];
        static $v6;
        $v6 ??= json_decode(file_get_contents(__DIR__.'/battle-v6-contracts.json'),true,flags:JSON_THROW_ON_ERROR);
        $seenV5 = [];
        foreach ($profile['mechanics'] as $rule) {
            if (!is_array($rule) || !in_array($rule['kind'] ?? null, $kinds, true)) throw new DomainException('Meccanica sconosciuta.');
            if ($rule['kind']==='phaseSix' && (array_diff(array_keys($rule),['kind','move']) || !in_array($rule['move'] ?? null,$v6,true))) {
                throw new DomainException('Profilo V6 non valido.');
            }
            if (in_array($rule['kind'],POKELAR_MOVE_EXTENSION_KINDS,true)) {
                if (isset($extensionKinds[$rule['kind']])) throw new DomainException('Meccanica aggiuntiva duplicata.');
                pokelar_battle_validate_move_extension($rule);
                $extensionKinds[$rule['kind']]=true;
            }
            if (in_array($rule['kind'],POKELAR_CATALOG_MOVE_KINDS,true)) {
                if (isset($extensionKinds[$rule['kind']])) throw new DomainException('Meccanica del catalogo duplicata.');
                pokelar_battle_validate_catalog_move($rule);
                $extensionKinds[$rule['kind']]=true;
            }
            if (in_array($rule['kind'],POKELAR_CLOSEOUT_MOVE_KINDS,true)) {
                if (isset($extensionKinds[$rule['kind']])) throw new DomainException('Meccanica del completamento duplicata.');
                pokelar_battle_validate_closeout($rule);
                $extensionKinds[$rule['kind']]=true;
            }
            if (isset($v5[$rule['kind']])) {
                $kind = $rule['kind'];
                if (isset($seenV5[$kind]) || !array_filter($v5[$kind],static fn(array $expected): bool => pokelar_battle_contract_equals($expected,$rule))) {
                    throw new DomainException('Contratto della fase 5 non valido o duplicato.');
                }
                $seenV5[$kind] = true;
            }
            if (in_array($rule['kind'],['repeatModifiers','powerOverride','repeatHitEffect','repeatConditionLimit','chainReward','charge','recharge','actionWillCost','ongoingDamage','recordMoveSuccess'],true)) {
                pokelar_battle_validate_timing_rule($rule);
            }
            if (in_array($rule['kind'],['fieldEffect','fieldRemove','fieldSwap','resetBattleModifiers','shieldProfile','substituteDecoy','weatherAccuracy','terrainMoveType','terrainReaction','damageReceivedThisTurn','initiativePlacement','leechSeed','redirectToAlly'],true)) pokelar_battle_validate_field_rule($rule);
            if ($rule['kind'] === 'heal') pokelar_battle_validate_heal_mechanic($rule);
            if ($rule['kind'] === 'forcedCritical' && array_diff(array_keys($rule),['kind'])) {
                throw new DomainException('Profilo critico automatico non valido.');
            }
            if ($rule['kind'] === 'damageDice') {
                if (array_diff(array_keys($rule),['kind','amount','when','overrides']) || !is_int($rule['amount'] ?? null) ||
                    !$rule['amount'] || abs($rule['amount']) > 100) throw new DomainException('Modificatore danno non valido.');
                pokelar_battle_validate_damage_when($rule['when'] ?? null);
                if (array_key_exists('overrides',$rule)) {
                    if (!is_array($rule['overrides']) || !array_is_list($rule['overrides']) || count($rule['overrides']) > 4) throw new DomainException('Varianti danno non valide.');
                    foreach ($rule['overrides'] as $override) {
                        if (!is_array($override) || array_diff(array_keys($override),['when','amount']) ||
                            !is_int($override['amount'] ?? null) || abs($override['amount']) > 100) throw new DomainException('Variante danno non valida.');
                        pokelar_battle_validate_damage_when($override['when'] ?? null);
                    }
                }
            }
            if ($rule['kind'] === 'damageDiceScaled' &&
                (array_diff(array_keys($rule),['kind','source','amountPerUnit','maxMagnitude']) ||
                !in_array($rule['source'] ?? null,['userMissingHp','targetMissingHp','userDexAboveTarget','targetDexAboveUser',
                    'userMissingHappiness','userHappiness','userRaisedAttributes','targetRaisedAttributes','targetHpAboveFour','targetWeight50kg','userWeightAboveTarget50kg'],true) ||
                !is_int($rule['amountPerUnit'] ?? null) || !$rule['amountPerUnit'] || abs($rule['amountPerUnit']) > 100 ||
                !is_int($rule['maxMagnitude'] ?? null) || $rule['maxMagnitude'] < 1 || $rule['maxMagnitude'] > 100)) {
                throw new DomainException('Modificatore scalabile non valido.');
            }
            if ($rule['kind'] === 'drain' &&
                (array_diff(array_keys($rule),['kind','recipient','numerator','denominator','rounding','source','willCost','targetSelection']) ||
                ($rule['recipient'] ?? null) !== 'user' || ($rule['numerator'] ?? null) !== 1 ||
                ($rule['denominator'] ?? null) !== 2 || ($rule['rounding'] ?? null) !== 'floor' ||
                ($rule['source'] ?? null) !== 'directDamageApplied' || ($rule['willCost'] ?? null) !== 0 ||
                (array_key_exists('targetSelection',$rule) && $rule['targetSelection'] !== 'one_resolved_target'))) {
                throw new DomainException('Profilo assorbimento non valido.');
            }
            if (in_array($rule['kind'],['requiresCondition','cureCondition'],true) &&
                (array_diff(array_keys($rule),$rule['kind'] === 'requiresCondition' ? ['kind','recipient','condition'] : ['kind','recipient','condition','timing']) ||
                ($rule['condition'] ?? null) !== ($rule['kind'] === 'requiresCondition' ? 'sleep' : 'freeze') ||
                ($rule['recipient'] ?? null) !== ($rule['kind'] === 'requiresCondition' ? 'resolved_target' : 'user') ||
                ($rule['kind'] === 'cureCondition' && ($rule['timing'] ?? null) !== 'afterSuccessfulMove'))) {
                throw new DomainException('Condizione assorbimento non valida.');
            }
            if ($rule['kind'] === 'groundVulnerability' &&
                (array_diff(array_keys($rule),['kind','recipient','rounds','requiresHealingActivation']) ||
                ($rule['recipient'] ?? null) !== 'user' || ($rule['rounds'] ?? null) !== 1 ||
                ($rule['requiresHealingActivation'] ?? null) !== true)) {
                throw new DomainException('Vulnerabilità Terra non valida.');
            }
            foreach (['amount','numerator','denominator','willCost','rounds','chargeActions','releaseActions','durationRounds','dice','maxMagnitude','amountPerUnit','actions'] as $key) {
                if (isset($rule[$key]) && (!is_int($rule[$key]) || abs($rule[$key]) > 100)) throw new DomainException('Valore meccanica non valido.');
            }
        }
        $heals = array_filter($profile['mechanics'],static fn(array $rule): bool => $rule['kind'] === 'heal');
        foreach (['drain','requiresCondition','cureCondition','charge','recharge','ongoingDamage','repeatModifiers','powerOverride',
            'repeatHitEffect','actionWillCost','repeatConditionLimit','chainReward','recordMoveSuccess','forcedCritical','fieldEffect','fieldRemove','fieldSwap','resetBattleModifiers','shieldProfile','substituteDecoy','weatherAccuracy','terrainMoveType','terrainReaction','damageReceivedThisTurn','initiativePlacement','leechSeed','redirectToAlly','phaseSix'] as $unique) {
            if (count(array_filter($profile['mechanics'],static fn(array $rule): bool => $rule['kind'] === $unique)) > 1) {
                throw new DomainException('Meccanica duplicata.');
            }
        }
        if (count($heals) > 1 || (!$heals && array_filter($profile['mechanics'],static fn(array $rule): bool => $rule['kind'] === 'groundVulnerability'))) {
            throw new DomainException('Attivazione curativa non valida.');
        }
        return $profile;
    } catch (Throwable $e) {
        error_log('Pokelar mechanics_json: '.$e->getMessage().' Fallback legacy.');
        return null;
    }
}

function pokelar_battle_validate_timing_rule(array $rule): void
{
    static $contracts;
    // Closed, typed contracts from the approved package. Object key order is immaterial.
    $normalize = static function(mixed $value) use (&$normalize): mixed {
        if (!is_array($value)) return $value;
        if (!array_is_list($value)) ksort($value);
        return array_map($normalize,$value);
    };
    $contracts ??= array_map($normalize,json_decode(file_get_contents(__DIR__.'/battle-timing-contracts.json'),true,flags:JSON_THROW_ON_ERROR)['rules']);
    if (!in_array($normalize($rule),$contracts,true)) throw new DomainException('Contratto temporale non supportato o incompleto.');
}

function pokelar_battle_validate_field_rule(array $rule): void
{
    static $contracts;
    $normalize = static function(mixed $value) use (&$normalize): mixed {
        if (!is_array($value)) return $value;
        if (!array_is_list($value)) ksort($value);
        return array_map($normalize,$value);
    };
    $contracts ??= array_map($normalize,json_decode(file_get_contents(__DIR__.'/battle-field-contracts.json'),true,flags:JSON_THROW_ON_ERROR)['rules']);
    if (!in_array($normalize($rule),$contracts,true)) throw new DomainException('Contratto di campo non supportato.');
}

function pokelar_battle_validate_heal_mechanic(array $rule): void
{
    $validAmount = static fn(array $value): bool => is_int($value['amount'] ?? null) && match ($value['healClass'] ?? '') {
        'basic' => $value['amount'] === 3,
        'complete' => $value['amount'] === 5,
        'minor' => $value['amount'] === 1,
        default => false,
    };
    if (array_diff(array_keys($rule),['kind','recipient','amount','willCost','healClass','overrides','onActivationCondition']) ||
        ($rule['recipient'] ?? null) !== 'resolved_target' || ($rule['willCost'] ?? null) !== 1 || !$validAmount($rule) ||
        (array_key_exists('onActivationCondition',$rule) && $rule['onActivationCondition'] !== 'sleep')) {
        throw new DomainException('Profilo cura non valido.');
    }
    if (!array_key_exists('overrides',$rule)) return;
    if (!is_array($rule['overrides']) || !array_is_list($rule['overrides']) || count($rule['overrides']) > 4) {
        throw new DomainException('Varianti cura non valide.');
    }
    foreach ($rule['overrides'] as $override) {
        if (!is_array($override) || array_diff(array_keys($override),['when','amount','healClass']) || !$validAmount($override) ||
            !is_array($override['when'] ?? null) || count($override['when']) !== 1) {
            throw new DomainException('Variante cura incompleta.');
        }
        $when = $override['when'];
        $key = array_key_first($when);
        $value = $when[$key];
        $valid = match ($key) {
            'weather' => in_array($value,['sun','rain','sandstorm','hail','snow'],true),
            'weatherIn' => is_array($value) && array_is_list($value) && count($value) > 0 && count($value) <= 5 &&
                count(array_filter($value,'is_string')) === count($value) &&
                !array_diff($value,['sun','rain','sandstorm','hail','snow']),
            'terrain' => $value === 'grass',
            'userAbility' => $value === 'mega-launcher',
            default => false,
        };
        if (!$valid) throw new DomainException('Condizione cura non valida.');
    }
}

function pokelar_battle_mechanics(array $rules, string $kind = ''): array
{
    $all = $rules['mechanicsProfile']['mechanics'] ?? [];
    return $kind === '' ? $all : array_values(array_filter($all, static fn(array $rule): bool => ($rule['kind'] ?? '') === $kind));
}

function pokelar_battle_validate_damage_when(mixed $when): void
{
    if (!is_array($when) || !$when || count($when) > 4) throw new DomainException('Condizione danno mancante.');
    foreach ($when as $key=>$value) {
        $valid = match ($key) {
            'weather'=>in_array($value,['snow'],true),
            'terrain'=>in_array($value,['electric','grass','fairy','psychic'],true),
            'userHasHeldItem','targetHasStatusCondition','userHasStatusAilment'=>is_bool($value),
            'userWillEquals'=>is_int($value) && $value >= 0 && $value <= 100,
            'userWillAtMostFraction','targetHpAtMostFraction'=>is_array($value) && array_is_list($value) && count($value)===2 &&
                is_int($value[0]) && is_int($value[1]) && $value[0]>=0 && $value[1]>0 && $value[0]<=$value[1] && $value[1]<=100,
            'targetConditionIn'=>is_array($value) && array_is_list($value) && count($value)>0 && count($value)<=12 &&
                count(array_filter($value,'is_string'))===count($value) &&
                !array_diff($value,['burn','majorBurn','severeBurn','paralysis','poison','toxic','freeze','sleep','confusion','flinch','attraction','disable']),
            'targetWeakToType'=>in_array($value,['electric','fighting'],true),
            default=>false,
        };
        if (!$valid) throw new DomainException('Condizione danno non valida.');
    }
}

function pokelar_battle_mechanic_weight(array $pokemon): float
{
    $weight = pokelar_battle_has_ability($pokemon,'heavy-metal','metalpesante','light-metal','metalleggero') ?
        ($pokemon['abilityWeight'] ?? null) : ($pokemon['weightKg'] ?? null);
    if (!is_numeric($weight) || (float)$weight < 0) throw new DomainException('Manca il peso effettivo richiesto dalla mossa; il Master deve indicarlo.');
    return (float)$weight;
}

function pokelar_battle_mechanic_condition(array $when, array $state, array $user, array $target): bool
{
    $weather = pokelar_battle_weather($state);
    $terrain = pokelar_battle_terrain_type($state);
    foreach ($when as $key=>$value) {
        $ok = match ($key) {
            'weather' => $weather === match ($value) {'sun'=>'sole-cocente','rain'=>'pioggia','sandstorm'=>'tempesta-di-sabbia','hail'=>'grandine','snow'=>'neve',default=>$value},
            'weatherIn' => in_array($weather, array_map(static fn($v) => match ($v) {'rain'=>'pioggia','sandstorm'=>'tempesta-di-sabbia','hail'=>'grandine','snow'=>'neve','sun'=>'sole-cocente',default=>$v}, $value), true),
            'terrain' => $terrain === $value,
            'userAbility' => pokelar_battle_has_ability($user, (string)$value),
            'userHasHeldItem' => !empty($user['heldItemName']) === (bool)$value,
            'userWillEquals' => (int)($user['willCurrent'] ?? -1) === $value,
            'userWillAtMostFraction' => (int)($user['willCurrent'] ?? PHP_INT_MAX) * (int)$value[1] <= (int)($user['willMax'] ?? 0) * (int)$value[0],
            'targetHpAtMostFraction' => (int)($target['hpCurrent'] ?? PHP_INT_MAX) * (int)$value[1] <= (int)($target['hpMax'] ?? 0) * (int)$value[0],
            'targetConditionIn' => (bool)array_intersect($value, array_map('pokelar_battle_status_key', pokelar_battle_statuses((string)($target['statusCondition'] ?? '')))),
            'targetHasStatusCondition' => ((bool)array_filter(array_map('pokelar_battle_status_key', pokelar_battle_statuses((string)($target['statusCondition'] ?? ''))), static fn($s) => isset(POKELAR_BATTLE_CONDITIONS[$s]))) === $value,
            'userHasStatusAilment' => ((bool)array_intersect(['burn','majorBurn','severeBurn','paralysis','poison','toxic','freeze','sleep'], array_map('pokelar_battle_status_key', pokelar_battle_statuses((string)($user['statusCondition'] ?? ''))))) === $value,
            'targetWeakToType' => pokelar_type_modifier((string)$value, (string)($target['types'] ?? ''), $target['battleProfile']['typeOverrides'] ?? []) > 0,
            default => false,
        };
        if (!$ok) return false;
    }
    return true;
}

function pokelar_battle_mechanic_damage_dice(array $rules, array $state, array $user, array $target, ?array &$mechanicTrace = null): array
{
    $dice = [];
    foreach (pokelar_battle_mechanics($rules) as $rule) {
        if (($rule['kind'] ?? '') === 'damageDice') {
            if (!pokelar_battle_mechanic_condition($rule['when'] ?? [], $state, $user, $target)) continue;
            $amount = $rule['amount'] ?? 0;
            foreach ($rule['overrides'] ?? [] as $override) if (pokelar_battle_mechanic_condition($override['when'] ?? [], $state, $user, $target)) $amount = $override['amount'] ?? $amount;
            $dice['Meccanica mossa'] = ($dice['Meccanica mossa'] ?? 0) + $amount;
        }
        if (($rule['kind'] ?? '')==='damageReceivedThisTurn') foreach ($state['participants'] as $member) {
            if (($member['pokemonId'] ?? null)!==($user['dbId'] ?? null)) continue;
            $received=$state['combatEffects'][$member['key']]['damageThisTurn'][$target['dbId'] ?? 0] ?? [];
            if (($received['round'] ?? null)===$state['round'] && ($received['turn'] ?? null)===($state['turnSequence'] ?? 0)) $dice['Meccanica mossa']=($dice['Meccanica mossa'] ?? 0)+$rule['amount'];
        }
        if (($rule['kind'] ?? '')==='battleDamageDice') {
            $amount=pokelar_battle_catalog_hit_dice($state,$rule,$user,$target);
            $dice['Meccanica mossa']=($dice['Meccanica mossa'] ?? 0)+$amount;
        }
        if (($rule['kind'] ?? '') === 'damageDiceScaled') {
            $source = $rule['source'] ?? '';
            if (in_array($source,['userMissingHappiness','userHappiness'],true) && (!is_numeric($user['happiness'] ?? null) || $user['happiness'] < 0 || $user['happiness'] > 5)) {
                throw new DomainException('Manca il valore Felicità richiesto dalla mossa; il Master deve indicarlo.');
            }
            $value = match ($source) {
                'userMissingHp' => max(0,($user['hpMax'] ?? 0)-($user['hpCurrent'] ?? 0)),
                'targetMissingHp' => max(0,($target['hpMax'] ?? 0)-($target['hpCurrent'] ?? 0)),
                'userDexAboveTarget' => max(0,($user['stats']['dex'] ?? 0)-($target['stats']['dex'] ?? 0)),
                'targetDexAboveUser' => max(0,($target['stats']['dex'] ?? 0)-($user['stats']['dex'] ?? 0)),
                'userHappiness' => (int)$user['happiness'],
                'userRaisedAttributes' => $user['_battleRaisedAttributes'] ?? 0,
                'targetRaisedAttributes' => $target['_battleRaisedAttributes'] ?? 0,
                'userMissingHappiness' => max(0,5-(int)$user['happiness']),
                'targetHpAboveFour' => max(0,($target['hpCurrent'] ?? 0)-4),
                'targetWeight50kg' => (int)floor(pokelar_battle_mechanic_weight($target)/50),
                'userWeightAboveTarget50kg' => (int)floor(max(0,pokelar_battle_mechanic_weight($user)-pokelar_battle_mechanic_weight($target))/50),
                default => 0,
            };
            $amount = min((int)($rule['maxMagnitude'] ?? 0), $value * abs((int)($rule['amountPerUnit'] ?? 0))) * ((int)($rule['amountPerUnit'] ?? 0) < 0 ? -1 : 1);
            $dice['Meccanica mossa'] = ($dice['Meccanica mossa'] ?? 0) + $amount;
            if ($mechanicTrace !== null && ($line=pokelar_battle_log_scaled_detail($source,$amount))!==null) $mechanicTrace[]=$line;
        }
    }
    return $dice;
}

function pokelar_battle_mechanic_heal(array $rules, array $state, array $user): ?array
{
    $heal = pokelar_battle_mechanics($rules, 'heal')[0] ?? null;
    if (!$heal) return null;
    foreach ($heal['overrides'] ?? [] as $override) {
        if (pokelar_battle_mechanic_condition($override['when'] ?? [], $state, $user, $user)) {
            $heal = array_replace($heal, array_intersect_key($override, ['amount'=>true,'healClass'=>true]));
        }
    }
    return $heal;
}

function pokelar_battle_mechanic_requires_condition(array $rules, array $target): bool
{
    foreach (pokelar_battle_mechanics($rules, 'requiresCondition') as $rule) {
        $condition = $rule['condition'] ?? '';
        $known = array_map('pokelar_battle_status_key', pokelar_battle_statuses((string)($target['statusCondition'] ?? '')));
        if ($condition === 'sleep' && pokelar_battle_has_ability($target,'comatose','sonno-assoluto')) continue;
        if (!in_array($condition,$known,true)) return false;
    }
    return true;
}

function pokelar_battle_accuracy_trait(array $state, string $key, string $stat): int
{
    $directions = $state['statEffects'][$key][$stat] ?? [];
    return ($directions['up']['amount'] ?? 0) + ($directions['down']['amount'] ?? 0);
}

// A roller is injectable only at this internal seam so tests use deterministic faces.
function pokelar_battle_resolve_profile(PDO $pdo, array &$state, array &$pending, array $rules,
    array $source, array $target, ?callable $roller = null,?string $scope=null): array
{
    if($scope!==null){
        pokelar_battle_assert_scoped_ability_roster($pdo,$state,$scope);
        if(($state['participants'][$source['key']??'']??null)!==$source||($state['participants'][$target['key']??'']??null)!==$target)
            pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
        $canonical=pokelar_battle_move_rules($pdo,$pending['move']);
        pokelar_battle_scoped_plain_move_guard($canonical,$pending['move']);
        if($rules!==$canonical||empty($canonical['addedProfile']))pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    }
    $journal = [];
    if (pokelar_battle_mechanics($rules,'recipientTypes')) {
        $card=pokelar_battle_extension_card($pdo,$state,$target,$scope) ?? [];
        if (!pokelar_battle_extension_profile_target($rules,$card)) return [];
    }
    $stackLimit=pokelar_battle_mechanics($rules,'stackStat')[0]['limit'] ?? null;
    $holder=!empty($source['pokemonId']) ? (pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) ?? []) : [];
    $groups=pokelar_item_added_groups($rules['addedProfile']['groups'],$holder,$pending['move']);
    foreach ($groups as $group) {
        $self = $group['recipient'] === 'user';
        $recipient = $self ? $source : $target;
        $token = $group['id'].':'.($self ? 'user' : $recipient['key']);
        if (isset($pending['profileResolved'][$token])) continue;
        $pending['profileResolved'][$token] = true;
        $faces = null;
        $roll = static function (int $dice, array $attacker, array $defender, bool $enemy) use (&$faces,$roller): array {
            if ($dice === 0) return [];
            return $faces ??= ($roller ? $roller(pokelar_item_chance_dice($dice,$attacker),$attacker,$defender,$enemy) :
                pokelar_battle_opportunity($dice,$attacker,$defender,$enemy,true));
        };
        $results = [];
        foreach ($group['effects'] as $effect) {
            if ($effect['kind'] === 'condition') {
                $label = POKELAR_BATTLE_CONDITIONS[$effect['condition']][0];
                $result = pokelar_battle_extra_status($pdo,$state,$pending['move'],$recipient,$source,
                    [$label,$group['chanceDice']],$roll,$rules,$scope);
                if ($result) {
                    $results[] = $result;
                    pokelar_battle_status_followup($pdo,$state,$source,$recipient,$result,$results,$scope);
                }
            } else {
                $stat = match ($effect['kind']) {
                    'accuracy_dice'=>'accuracyDice', 'accuracy_successes'=>'accuracySuccesses',
                    default=>$effect['stat'],
                };
                $result = pokelar_battle_stat_move($pdo,$state,$rules,$source,$target,
                    [$stat,$effect['amount'],$self,[
                        'str'=>'Forza','dex'=>'Destrezza','vit'=>'Vitalità','spe'=>'Speciale','ins'=>'Intuito',
                        'defense'=>'Difesa','specialDefense'=>'Difesa speciale',
                        'accuracyDice'=>'Dadi precisione','accuracySuccesses'=>'Successi precisione',
                    ][$stat],$group['chanceDice']],$roll,$stackLimit,$scope);
                if ($result) $results[] = $result;
            }
        }
        $journal[] = ['group'=>$group['id'],'recipient'=>$recipient['key'],'opportunity'=>$faces ?? [],'effects'=>$results];
    }
    return $journal;
}

function pokelar_battle_status_followup(PDO $pdo, array &$state, array $source, array $victim, array $effect, array &$messages,?string $scope=null): void
{
    $kind = pokelar_battle_status_key($effect['condition']);
    if (!empty($effect['applied']) && in_array($kind,['poison','toxic'],true)) {
        $inflicter = empty($source['pokemonId']) ? [] : (pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) ?? []);
        $recipient = pokelar_battle_card($pdo,$state,$victim['pokemonId'],$scope) ?? [];
        if (pokelar_battle_has_ability($inflicter,'poison-puppeteer','malia-tossica') &&
            pokelar_battle_ability_condition($pdo,$state,$source,$victim,$recipient,0,['confusion'],'Malia Tossica',$scope)) {
            $messages[] = 'Malia Tossica';
        }
    }
    if (pokelar_battle_synchronize($pdo,$state,$source,$victim,$effect,$scope)) {
        $messages[] = 'Sincronismo · stato propagato all’attaccante';
    }
}

function pokelar_battle_contract_equals(array $expected,array $value): bool
{
    if (count($expected)!==count($value) || array_is_list($expected)!==array_is_list($value)) return false;
    foreach ($expected as $key=>$part) {
        if (!array_key_exists($key,$value)) return false;
        if (is_array($part) && is_array($value[$key])) {
            if (!pokelar_battle_contract_equals($part,$value[$key])) return false;
        } elseif ($value[$key]!==$part) return false;
    }
    return true;
}
