<?php
declare(strict_types=1);

function pokelar_battle_vitals(PDO $pdo, array $participant, bool $lock = false,array $state=[],?string $scope=null): ?array
{
    $pokemonId = $participant['pokemonId'] ?? null;
    $sourceId = $pokemonId ?? $participant['trainerId'] ?? null;
    if (!$sourceId) return null;
    $table = $pokemonId ? 'trainer_pokemon' : 'trainers';
    $select = $pokemonId ? 'will_current, trainer_id' : 'id, hp_current, will_current, vitality, insight, rank_label';
    if($scope!==null)$select.=',campaign_id';
    $query = $pdo->prepare("SELECT {$select} FROM {$table} WHERE id=?".($scope!==null?' AND campaign_id=?':'') . ($lock ? ' FOR UPDATE' : ''));
    $query->execute([$sourceId,...($scope!==null?[$scope]:[])]);
    $row = $query->fetch();
    if (!$row) return null;
    if ($pokemonId) {
        $mega = $state['battleForms'][$pokemonId] ?? [];
        $card = pokelar_admin_fetch_single_pokemon($pdo,$pokemonId,isset($mega['mega']) ? $mega : [],$scope);
        if (isset($mega['mega'])) $row['will_current']=$card['willCurrent'] ?? 0;
        if (!$card) return null;
        return ['hpCurrent'=>$card['hpCurrent'], 'hpMax'=>$card['hpMax'], 'willMax'=>$card['willMax'], 'trainerId'=>(int) $row['trainer_id'],
            'willCurrent'=>min($card['willMax'], max(0, (int) $row['will_current']))];
    }
    $row=pokelar_campaign_project($pdo,$row,false);
    $derived = pokelar_derived(['vit'=>(int) $row['vitality'], 'ins'=>(int) $row['insight']], [], $row['rank_label'], 4, 'tabletop');
    return ['hpCurrent'=>min($derived['maxHp'], (int) $row['hp_current']), 'hpMax'=>$derived['maxHp'],
        'willCurrent'=>max(0,min($derived['maxWill'], (int) $row['will_current'])), 'willMax'=>$derived['maxWill'], 'trainerId'=>$sourceId];
}

function pokelar_battle_write_vitals(PDO $pdo,array &$state,array $member,?int $hp,?int $will,?string $scope=null): void
{
    $id = (int)($member['pokemonId'] ?? 0);
    if ($id && $hp===0 && (!empty($state['closeout'][$id]['furyAttempts']) || !empty($state['closeout'][$id]['fury']))) {
        foreach ($state['participants'] ?? [] as $participant) {
            if (($participant['pokemonId'] ?? null)===$id) {
                pokelar_battle_closeout_end_fury($pdo,$state,$participant,$scope);
                break;
            }
        }
    }
    if ($id && isset($state['battleForms'][$id]['mega'])) {
        $vitals = &$state['battleForms'][$id]['mega']['vitals'];
        if ($hp!==null) $vitals['hp'] = $hp;
        if ($will!==null) $vitals['will'] = $will;
        return;
    }
    $table = $id ? 'trainer_pokemon' : 'trainers';
    $pdo->prepare("UPDATE $table SET hp_current=COALESCE(?,hp_current),will_current=COALESCE(?,will_current) WHERE id=?".($scope!==null?' AND campaign_id=?':''))
        ->execute([$hp,$will,$id ?: $member['trainerId'],...($scope!==null?[$scope]:[])]);
}

function pokelar_battle_pain(array $vitals): int
{
    $hp = $vitals['hpCurrent'];
    return $hp <= 1 ? 3 : (2 * $hp <= $vitals['hpMax'] ? 1 : 0);
}

function pokelar_battle_will_state(array $state, string $key): array
{
    $uses = $state['will'][$key] ?? [];
    return ['painIgnored'=>(int) ($uses['painIgnored'] ?? 0), 'spentLast'=>!empty($uses['spentLast']),
        'roundMode'=>($uses['round'] ?? null) === $state['round'] ? ($uses['roundMode'] ?? null) : null];
}

function pokelar_battle_spend_will(PDO $pdo, array &$state, ?array $participant, array $actor, bool $master, string $purpose,?string $scope=null): array
{
    if (!$participant || empty($participant['active']) || (!$master && $participant['trainerId'] !== (int) $actor['trainer_id'])) {
        throw new DomainException('Puoi usare la Volontà soltanto per un tuo partecipante in campo.');
    }
    $vitals = pokelar_battle_vitals($pdo,$participant,true,$state,$scope);
    if (!$vitals || (!$master && $vitals['trainerId'] !== (int) $actor['trainer_id'])) {
        throw new DomainException('Partecipante non più disponibile.');
    }
    if ($vitals['hpCurrent'] < 1 || $vitals['willCurrent'] < 1) {
        throw new DomainException('Il partecipante non può spendere altri Punti Volontà.');
    }
    $key = $participant['key'];
    $uses = pokelar_battle_will_state($state, $key);
    $mode = $uses['roundMode'];
    if ($purpose === 'pain') {
        if ($uses['painIgnored'] >= pokelar_battle_pain($vitals)) throw new DomainException('Non ci sono altre penalità da dolore da ignorare.');
        $uses['painIgnored']++;
    } elseif ($purpose === 'reroll') {
        if ($mode !== null) throw new DomainException('Hai già usato la Volontà per modificare i tiri di questo round.');
        $uses['roundMode'] = $purpose;
    } elseif ($purpose === 'fate') {
        if ($mode === 'reroll') throw new DomainException('In questo round è già attivo il ritiro dei dadi.');
        $uses['roundMode'] = $purpose;
    } else {
        throw new DomainException('Uso della Volontà non valido.');
    }
    $before = $vitals['willCurrent'];
    $after = $before - 1;
    $uses['spentLast'] = $after === 0;
    $state['will'][$key] = $uses + ['round'=>$state['round']];
    pokelar_battle_write_vitals($pdo,$state,$participant,null,$after,$scope);
    return ['purpose'=>$purpose, 'before'=>$before, 'after'=>$after];
}

function pokelar_battle_will_event(array $participant, array $spend): array
{
    $label = match ($spend['purpose']) {
        'pain' => 'Ignora una penalità da dolore',
        'reroll' => 'Ritira un dado fallito per tiro nel round',
        'fate' => 'Forza il destino · +1 successo',
    };
    return ['kind'=>'will', 'label'=>$participant['name'].' · '.$label, 'trainerId'=>$participant['trainerId'],
        'key'=>$participant['key'], 'public'=>false, 'will'=>$spend];
}

function pokelar_battle_effective_successes(array $roll): int
{
    $protected = (int) !empty($roll['willFate']);
    return max(0, ($roll['rawSuccesses']??$roll['successes']) + $roll['automatic'] + ($roll['accuracyModifier'] ?? 0) - $protected - ($roll['painPenalty'] ?? 0) - ($roll['accuracyPenalty'] ?? 0) - ($roll['conditionPenalty'] ?? 0) - ($roll['visibilityPenalty'] ?? 0)) + $protected;
}

function pokelar_battle_combat_roll(array $input, array $state, ?array $participant, ?array $vitals, bool $damage = false): array
{
    $roll = pokelar_battle_roll($input);
    $lucky=!empty($state['combatEffects'][$participant['key'] ?? '']['v6LuckyChant']);
    if ($lucky && $roll['mode']!=='successes') {
        $failed=array_search(true,array_map(static fn(int $face): bool=>$face<4,$roll['faces']),true);
        if ($failed!==false && ($roll['mode']==='digital' || isset($input['luckyRerollFace']))) {
            $face=$roll['mode']==='digital' ? random_int(1,6) : pokelar_battle_int($input['luckyRerollFace'],1,6);
            $roll['luckyReroll']=['from'=>$roll['faces'][$failed],'to'=>$face];
            $roll['faces'][$failed]=$face;
            $roll['successes']+=(int)($face>=4);
            $roll['passed']=$roll['successes']+$roll['automatic'] >= $roll['difficulty'];
        }
    }
    if ($roll['mode'] === 'successes' && ($input['chanceDie'] ?? false) === true) return $roll + ['chanceDie'=>true];
    if (!$participant || !$vitals) return $roll;
    if (!$damage && empty($state['terrainSuppressed']) && empty($state['illuminatedTeams'][$participant['team']])) {
        foreach ($state['effects'] ?? [] as $effect) {
            if ($effect['kind'] !== 'Visibilità' || ($effect['team'] !== '' && $effect['team'] !== $participant['team'])) continue;
            $roll['visibilityPenalty'] = max($roll['visibilityPenalty'] ?? 0,$effect['penalty']);
        }
    }
    if (!empty($state['closeout'][$participant['pokemonId'] ?? 0]['curse'])) {
        $roll['visibilityPenalty']=($roll['visibilityPenalty'] ?? 0)+1;
    }
    $roll['conditionPenalty'] = pokelar_battle_confusion_penalty($state,$participant['key'],$vitals);
    if ($roll['conditionPenalty'] > 0) $roll['conditionPenaltyLabel'] = 'Confusione';
    if ($roll['mode'] === 'successes' && !($damage && ($state['combatRules']['damageMode']??'standard')!=='standard')) {
        $roll['passed'] = pokelar_battle_effective_successes($roll) >= $roll['difficulty'];
        return $roll;
    }
    $uses = pokelar_battle_will_state($state, $participant['key']);
    $failed = array_search(true, array_map(static fn(int $face): bool => $face < 4, $roll['faces']), true);
    if (!$damage && $uses['roundMode'] === 'reroll' && $failed !== false) {
        if ($roll['mode'] === 'physical' && !isset($input['willRerollFace'])) {
            throw new DomainException('Registra il risultato del dado fallito ritirato con la Volontà.');
        }
        $face = $roll['mode'] === 'digital' ? random_int(1, 6) : pokelar_battle_int($input['willRerollFace'], 1, 6);
        $roll['willReroll'] = ['from'=>$roll['faces'][$failed], 'to'=>$face];
        $roll['faces'][$failed] = $face;
        if ($face >= 4) $roll['successes']++;
    }
    $formula = pokelar_slug($roll['formula']);
    if (empty($input['ignorePain']) && !preg_match('/(?:^|-)(vit|vitalita|vitality|vol|will|willpower|volonta)(?:-|$)/', $formula)) {
        $roll['painPenalty'] = max(0, pokelar_battle_pain($vitals) - $uses['painIgnored']);
    }
    $roll['passed'] = pokelar_battle_effective_successes($roll) >= $roll['difficulty'];
    return $roll;
}

function pokelar_battle_push_fate(PDO $pdo, array &$state, array $body, array $actor, bool $master): array
{
    $id = $body['pendingId'] ?? null;
    $pending = is_string($id) ? ($state['pending'][$id] ?? null) : null;
    $roll = $pending['roll'] ?? null;
    $participant = $state['participants'][$pending['key'] ?? ''] ?? null;
    if (!$roll || !$participant || !empty($roll['willFate']) || !empty($pending['accuracyLocked']) ||
        !empty($pending['damageByTarget']) || !empty($pending['counted']) || !empty($roll['chanceDie'])) {
        throw new DomainException('Questo tiro non può più essere modificato con la Volontà.');
    }
    $spend = pokelar_battle_spend_will($pdo, $state, $participant, $actor, $master, 'fate');
    $roll = pokelar_battle_fate_roll($roll);
    $state['pending'][$id]['roll'] = $roll;
    return pokelar_battle_will_event($participant, $spend) + ['roll'=>$roll, 'details'=>['pendingId'=>$id]];
}

function pokelar_battle_fate_roll(array $roll): array
{
    $roll['automatic']++;
    $roll['willFate'] = true;
    $roll['passed'] = pokelar_battle_effective_successes($roll) >= $roll['difficulty'];
    return $roll;
}
