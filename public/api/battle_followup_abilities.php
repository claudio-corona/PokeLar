<?php
declare(strict_types=1);

function pokelar_battle_offer_dance(PDO $pdo, array &$state, array $pending,?string $scope=null): void
{
    $move = $pending['move'];
    $rules = pokelar_battle_move_rules($pdo,$move);
    if (!preg_match('/(?:^|-)dance(?:-|$)/',pokelar_slug((string) ($rules['name_en'] ?? '')))) return;
    foreach (pokelar_battle_roster_abilities($pdo,$state,$state['participants'],$scope) as $key=>$abilities) {
        if ($key === $pending['key'] || !array_intersect(['dancer','sincrodanza'],$abilities) ||
            ($state['combatEffects'][$key]['danceRound'] ?? null) === $state['round']) continue;
        $participant = $state['participants'][$key];
        $options = ['skip'=>'Rinuncia'];
        $mode = pokelar_battle_target_mode((string)($rules['target'] ?? ''),(string)($rules['slug'] ?? ''));
        $targets = pokelar_battle_target_candidates($pdo,$state,$participant,$rules,$mode,false,false,$scope);
        $targets = array_values(array_filter($targets,static fn(string $target): bool =>
            (pokelar_battle_vitals($pdo,$state['participants'][$target],false,$state,$scope)['hpCurrent'] ?? 0) > 0));
        if (!$targets) continue;
        if ($mode === 'area') {
            $card = pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope);
            $targets = pokelar_battle_area_targets($state,$participant,$targets,(int)($card['derived']['targetLimit'] ?? 1));
        }
        if ($mode === 'randomEnemy') $options['random'] = 'Sorteggia un nemico';
        elseif (in_array($mode,['area','enemies','allies','selfAndAllies'],true)) $options['all'] = 'Bersagli a portata';
        else foreach ($targets as $target) $options[$target] = $state['participants'][$target]['name'];
        $state['combatEffects'][$key]['danceRound'] = $state['round'];
        $state['combatEffects'][$key]['dance'] = [
            'options'=>$options,'targets'=>$targets,'move'=>$move,'roll'=>$pending['roll'],'name'=>$rules['name_it'],
        ];
    }
}

function pokelar_battle_apply_dance(PDO $pdo, array &$state, array $participant, array $pokemon, string $choice): void
{
    $record = &$state['combatEffects'][$participant['key']];
    $dance = $record['dance'];
    if ($choice === 'skip') {
        unset($record['dance']);
        return;
    }
    if ($choice === 'random') $choice = $dance['targets'][array_rand($dance['targets'])];
    $targets = $choice === 'all' ? $dance['targets'] : [$choice];
    $rules = pokelar_battle_move_rules($pdo,$dance['move']);
    if (pokelar_battle_target_mode((string)($rules['target'] ?? ''),(string)($rules['slug'] ?? '')) === 'enemies') {
        $targets = array_slice($targets,0,(int)($pokemon['derived']['targetLimit'] ?? 1));
    }
    foreach ($targets as $target) {
        $member = $state['participants'][$target];
        $card = pokelar_battle_card($pdo,$state,$member['pokemonId']);
        if (empty($member['active']) || ($card['hpCurrent'] ?? 0) <= 0) throw new DomainException('Il bersaglio non è più in campo.');
    }
    $move = $dance['move'];
    foreach (['sheerForce','defeatist','abilityCannotEvade','abilityCannotEvadeTargets','targetAccuracyPenalties','chargedAbility'] as $effect) {
        unset($move[$effect]);
    }
    $effective = pokelar_battle_effective_move($state,$move,$rules,$pokemon);
    $targets = pokelar_battle_redirect_targets($pdo,$state,$participant,$effective,$rules,$targets,$pokemon);
    $roll = pokelar_battle_roll(['mode'=>'successes','successes'=>pokelar_battle_effective_successes($dance['roll']),
        'difficulty'=>1,'formula'=>'Sincrodanza · precisione copiata']);
    $id = bin2hex(random_bytes(12));
    $state['pending'][$id] = ['id'=>$id,'key'=>$participant['key'],'trainerId'=>$participant['trainerId'],
        'kind'=>'move','label'=>'Sincrodanza · ' . $dance['name'],'targets'=>$targets,'originalTargets'=>$targets,
        'roll'=>$roll,'move'=>$move,'freeDance'=>true];
    unset($record['dance']);
}

function pokelar_battle_liquid_ooze(PDO $pdo, array &$state, array $source, array $target, array $rules, int $lost,?string $scope=null): ?array
{
    $seed=(bool)pokelar_battle_mechanics($rules,'leechSeed');
    if (!pokelar_battle_has_ability($target,'liquid-ooze','melma') || $lost < ($seed ? 1 : 2) || empty($source['pokemonId'])) return null;
    if (!$seed && !pokelar_battle_mechanics($rules,'drain') && !preg_match('/recupera.*metà del danno inflitto/u',(string) ($rules['effect_description'] ?? ''))) return null;
    $attacker = pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) ?? [];
    if (pokelar_battle_breaks_effects($attacker)) return null;
    if (pokelar_battle_has_ability($attacker,'magic-guard','magicscudo','wonder-guard','magidifesa')) {
        return ['before'=>$attacker['hpCurrent'],'after'=>$attacker['hpCurrent'],'delta'=>0];
    }
    return pokelar_battle_apply_hp($pdo,$source['pokemonId'],-($seed ? $lost : intdiv($lost,2)),$state,true,false,false,0,null,$scope);
}

function pokelar_battle_liquid_ooze_strength_sap(PDO $pdo, array &$state, array $source, array $victim): ?array
{
    $target = pokelar_battle_card($pdo,$state,$victim['pokemonId']);
    $attacker = pokelar_battle_card($pdo,$state,$source['pokemonId']);
    if (($target['hpCurrent'] ?? 0) <= 0 || !$attacker || !pokelar_battle_has_ability($target,'liquid-ooze','melma') ||
        pokelar_battle_breaks_effects($attacker)) return null;
    $vitals = pokelar_battle_vitals($pdo,$source,true,$state);
    if (($vitals['willCurrent'] ?? 0) < 1) throw new DomainException('Assorbiforza richiede un punto Volontà.');
    $will = $vitals['willCurrent']-1;
    pokelar_battle_write_vitals($pdo,$state,$source,null,$will);
    $state['will'][$source['key']]['spentLast'] = $will === 0;
    $damage = pokelar_battle_has_ability($attacker,'magic-guard','magicscudo','wonder-guard','magidifesa') ? 0 : 1;
    return ['amount'=>$damage,'applied'=>$damage ? pokelar_battle_apply_hp($pdo,$source['pokemonId'],-1,$state) : []];
}

function pokelar_battle_liquid_ooze_seed(PDO $pdo, array &$state, array $source, array $victim): void
{
    $card = pokelar_battle_card($pdo,$state,$victim['pokemonId']);
    if (($card['hpCurrent'] ?? 0) <= 0 || !pokelar_battle_has_ability($card,'liquid-ooze','melma') ||
        pokelar_battle_has_type($card,'grass')) return;
    if (isset($state['combatEffects'][$victim['key']]['oozeSeed'][$source['key']])) return;
    $vitals = pokelar_battle_vitals($pdo,$source,true,$state);
    if (($vitals['willCurrent'] ?? 0) < 1) throw new DomainException('Parassiseme richiede un punto Volontà.');
    $will = $vitals['willCurrent']-1;
    pokelar_battle_write_vitals($pdo,$state,$source,null,$will);
    $state['will'][$source['key']]['spentLast'] = $will === 0;
    $state['combatEffects'][$victim['key']]['oozeSeed'][$source['key']] = true;
}

function pokelar_battle_liquid_ooze_round(PDO $pdo, array &$state,?string $scope=null): array
{
    $events = [];
    foreach ($state['participants'] as $key=>$victim) {
        if (empty($victim['active']) || empty($victim['pokemonId'])) continue;
        foreach (array_keys($state['combatEffects'][$key]['oozeSeed'] ?? []) as $sourceKey) {
            $source = $state['participants'][$sourceKey];
            if (empty($source['active']) || empty($source['pokemonId'])) continue;
            $target = pokelar_battle_card($pdo,$state,$victim['pokemonId'],$scope);
            $attacker = pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope);
            if (($target['hpCurrent'] ?? 0) <= 0 || ($attacker['hpCurrent'] ?? 0) <= 0) continue;
            $roll = pokelar_battle_roll(['mode'=>'digital','pool'=>2,'formula'=>'Parassiseme']);
            if (!$roll['successes']) continue;
            $applied = pokelar_battle_apply_hp($pdo,$victim['pokemonId'],-$roll['successes'],$state,true,false,false,0,null,$scope);
            $loss = max(0,-$applied['delta']);
            if (!$loss) continue;
            $inverse = pokelar_battle_has_ability($target,'liquid-ooze','melma') && !pokelar_battle_breaks_effects($attacker);
            if ($inverse && pokelar_battle_has_ability($attacker,'magic-guard','magicscudo','wonder-guard','magidifesa')) continue;
            $applied = pokelar_battle_apply_hp($pdo,$source['pokemonId'],$inverse ? -$loss : $loss,$state,true,false,false,0,null,$scope);
            $events[] = $source['name'] . ' · ' . ($inverse ? 'Melma' : 'Parassiseme') . ' · ' . sprintf('%+d PS',$applied['delta']);
        }
    }
    return $events;
}
