<?php
declare(strict_types=1);

function pokelar_battle_switcher_rule(array $rules): ?array
{
    return pokelar_battle_mechanics($rules,'switcher')[0] ??
        (pokelar_battle_has_move_property($rules,'cambio-del-nemico','cambio-forzato','forced-switch')
            ? ['recipient'=>'resolved_target','wildEndAllowed'=>false] : null);
}

function pokelar_battle_switcher_options(PDO $pdo,array $state,array $member,bool $forced,bool $breaker): array
{
    $key = $member['key'];
    $trainer = $member['trainerId'] ?? null;
    $owner = $trainer ? 'trainer:'.$trainer : 'pokemon:'.$member['pokemonId'];
    if (empty($member['active']) || ($state['switcherRound'][$owner] ?? null)===$state['round']) return [];
    $card = pokelar_battle_card($pdo,$state,$member['pokemonId']) ?? [];
    if (($card['hpCurrent'] ?? 0)<=0 || pokelar_battle_cannot_switch($pdo,$state,$member)) return [];
    if ($forced && !$breaker && pokelar_battle_has_ability($card,'suction-cups','ventose','guard-dog','cane-da-guardia')) return [];
    foreach ($state['pending'] ?? [] as $action) if ($action['key']===$key) return [];
    return pokelar_item_replacements($pdo,$state,$member);
}

function pokelar_battle_switcher_wild_end(PDO $pdo,array $state,array $member,array $rule): bool
{
    if (empty($rule['wildEndAllowed']) || !empty($member['trainerId']) || empty($member['active']) ||
        !empty($state['official']) || pokelar_battle_cannot_switch($pdo,$state,$member)) return false;
    return (pokelar_battle_card($pdo,$state,$member['pokemonId'])['hpCurrent'] ?? 0)>0;
}

function pokelar_battle_pursuit_event(PDO $pdo,array &$state,array $member,string $event,?string $scope=null): ?array
{
    $pokemonId = $member['pokemonId'] ?? null;
    if (!$pokemonId || empty($state['pursuitMarks'][$pokemonId]) || isset($state['pursuitEvents'][$event][$pokemonId])) return null;
    $card = $scope!==null?pokelar_battle_scoped_condition_card($pdo,$state,$member['key'],$scope):(pokelar_battle_card($pdo,$state,$pokemonId) ?? []);
    if (($card['hpCurrent'] ?? 0)<=0) return null;
    $result=pokelar_battle_apply_hp($pdo,$pokemonId,-2,$state,true,false,false,0,null,$scope);
    $state['pursuitEvents'][$event][$pokemonId] = true;
    return $result;
}

function pokelar_battle_switcher_hit(PDO $pdo,array &$state,array $pending,array $rules,array $source,array $victim,array $body,array &$entry,bool $breaker): void
{
    $id = $pending['id'];
    if (pokelar_battle_mechanics($rules,'pursuitMark') && ($victim['pokemonId'] ?? null)) {
        $state['pursuitMarks'][$victim['pokemonId']] = true;
    }
    $rule = pokelar_battle_switcher_rule($rules);
    if (!$rule) return;

    $forced = $rule['recipient']==='resolved_target';
    $member = $forced ? $victim : $source;
    $key = $member['key'];
    if (isset($state['switcherActions'][$id][$key])) return;
    if (pokelar_battle_mechanics($rules,'switcherWeather')) pokelar_battle_set_weather($state,'Neve',4,null);
    foreach (pokelar_battle_mechanics($rules,'switcherIndependentStat') as $independent) {
        $card = pokelar_battle_card($pdo,$state,$victim['pokemonId']) ?? [];
        foreach ($independent['stats'] as $stat) {
            pokelar_battle_apply_trait($state,$victim,$card,$stat['stat'],$stat['amount'],$rules['name_it'],true,$source);
        }
    }

    if (!$forced && isset($state['pending'][$id])) return;
    if ($forced && $source['pokemonId']!==$member['pokemonId']) {
        $pursuit = pokelar_battle_pursuit_event($pdo,$state,$source,$id);
        if ($pursuit !== null) $entry['details']['pursuitUser'] = $pursuit;
    }
    $state['switcherActions'][$id][$key] = true;
    $pursuit = pokelar_battle_pursuit_event($pdo,$state,$member,$id);
    if ($pursuit !== null) {
        $entry['details']['pursuit'] = $pursuit;
        if ($pursuit['after']<=0) return;
    }
    $choice = $body['switcherChoice'] ?? '';
    $options = pokelar_battle_switcher_options($pdo,$state,$member,$forced,$breaker);
    if ($choice==='end-wild' && !$options && pokelar_battle_switcher_wild_end($pdo,$state,$member,$rule) && !$state['pending']) {
        $entry['details']['switcherEnd'] = true;
        $entry['details']['locationExits'][]=['key'=>$key,'outcome'=>'fled'];
        return;
    }
    if (!is_string($choice) || $choice==='' || !array_key_exists($choice,$options)) {
        $entry['details']['effectMessages'][] = 'Nessuna sostituzione applicata.';
        return;
    }
    if (!empty($member['trainerId'])) {
        $candidate = $pdo->prepare('SELECT p.id FROM trainer_pokemon p JOIN trainers t ON t.id=p.trainer_id
            WHERE p.id=? AND p.trainer_id=? AND p.hp_current>0 AND p.is_reserve=0 AND t.is_archived=0 FOR UPDATE');
        $candidate->execute([(int)$choice,$member['trainerId']]);
        if (!$candidate->fetchColumn()) return;
    }
    $pokemonId = $member['pokemonId'];
    $card = pokelar_battle_card($pdo,$state,$pokemonId) ?? [];
    $cost = $rule['selfDamage'] ?? 0;
    $exception = ($body['switcherDecoyException'] ?? false)===true;
    if ($cost && ($card['hpCurrent'] ?? 0)<=$cost && !$exception) {
        $entry['details']['effectMessages'][] = 'Tagliacoda richiede la conferma del Master per il costo che causa KO.';
        return;
    }

    $entering = pokelar_battle_escape_replacement($pdo,$state,$member,$choice);
    pokelar_battle_switcher_inherit($state,$member,$entering);

    $parentId = $pending['reactionTo'] ?? null;
    if (!empty($rule['allowEntryReaction']) && $parentId && isset($state['pending'][$parentId])) {
        $parent = &$state['pending'][$parentId];
        if (in_array($key,$parent['targets'],true) && !isset($parent['damageByTarget'][$key])) {
            foreach (['targets','originalTargets'] as $list) {
                if (isset($parent[$list])) $parent[$list] = array_values(array_unique(array_map(
                    static fn(string $target): string=>$target===$key ? $entering : $target,$parent[$list])));
            }
            unset($parent['responsesByTarget'][$key],$parent['shields'][$key],$parent['move']['targetAccuracyPenalties'][$key]);
        }
        unset($parent);
    }

    $owner = empty($member['trainerId']) ? 'pokemon:'.$pokemonId : 'trainer:'.$member['trainerId'];
    $state['switcherRound'][$owner] = $state['round'];

    if (!empty($rule['refundAction'])) {
        if (!empty($entry['countsAction'])) $entry['countsAction'] = false;
        elseif (!empty($pending['counted'])) {
            $entry['countsAction'] = true;
            $entry['actionCost'] = -1;
        }
    }
    if (!empty($rule['transferAttributeIncreases'])) {
        foreach (array_keys(POKELAR_ATTRIBUTES) as $stat) {
            $increase = $state['statEffects'][$key][$stat]['up'] ?? null;
            if (($increase['amount'] ?? 0)<=0) continue;
            $prior = $state['statEffects'][$entering][$stat]['up']['amount'] ?? 0;
            if ($increase['amount']>$prior) $state['statEffects'][$entering][$stat]['up'] = $increase;
            unset($state['statEffects'][$key][$stat]['up']);
        }
        $state['batonLocks'][$pokemonId] = $state['participants'][$entering]['pokemonId'];
    }
    if ($cost) pokelar_battle_create_substitute($pdo,$state,$member,$state['participants'][$entering],$cost,$rule['decoyHp'],$exception);
    $entry['details']['switcher'] = ['out'=>$key,'in'=>$entering];
    // An owned Pokemon has been explicitly withdrawn. Do not infer the
    // physical exit of a wild replacement from its inactive flag.
    if(!empty($member['trainerId'])){
        $entry['details']['locationExits'][]=['key'=>$key,'outcome'=>'recalled'];
        $entry['details']['locationEntries'][]=['key'=>$entering];
    }
}

function pokelar_battle_switcher_inherit(array &$state,array $member,string $entering): void
{
    $key=$member['key'];
    foreach (['initiative','initiativeBase','turnOrder','abilityInitiative'] as $field) {
        if (array_key_exists($field,$member)) $state['participants'][$entering][$field] = $member[$field];
        else unset($state['participants'][$entering][$field]);
    }
    $state['participants'][$entering]['readyRound'] = $state['round'];
    if (($state['activeKey'] ?? null)===$key) $state['activeKey'] = $entering;

    $round = $state['round'];
    $budgets = ($state['switcherBudgets']['round'] ?? null)===$round ? $state['switcherBudgets']['groups'] : [];
    $group = $budgets[$key] ?? $key;
    $previous = $budgets[$entering] ?? $entering;
    foreach ($budgets as $slot=>$current) if ($current===$previous) $budgets[$slot] = $group;
    $budgets[$key] = $budgets[$entering] = $group;
    $state['switcherBudgets'] = ['round'=>$round,'groups'=>$budgets];
}
