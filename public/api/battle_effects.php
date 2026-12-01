<?php
declare(strict_types=1);

function pokelar_battle_effective_move(array $state, array $move, array $rules): array
{
    if (($rules['slug'] ?? '') !== 'weather-ball') return $move;
    $move['type'] = match (pokelar_battle_weather($state)) {
        'sole-cocente'=>'fire', 'pioggia'=>'water', 'bufera','grandine','neve'=>'ice',
        'tempesta-di-sabbia'=>'rock', 'vento-misterioso'=>'flying', default=>$move['type'] ?? 'normal',
    };
    return $move;
}

function pokelar_battle_attack_effect(array $move, array $target, array $attacker, ?string &$immunity): ?int
{
    if (pokelar_battle_is_support($move)) return 0;
    $type = pokelar_type_key((string) ($move['type'] ?? ''));
    $modifier = pokelar_type_modifier((string) ($move['type'] ?? ''),(string) ($target['types'] ?? ''),
        $target['battleProfile']['typeOverrides'] ?? []);
    if (pokelar_battle_has_ability($attacker,'mold-breaker','rompiforma')) return $modifier ?? 0;
    if ($type === 'ground' && pokelar_battle_has_ability($target,'levitate','levitazione')) $immunity = 'Levitazione';
    if ($type === 'fire' && pokelar_battle_has_ability($target,'flash-fire','fuocardore')) $immunity = 'Fuocardore';
    return $immunity !== null ? null : $modifier;
}

function pokelar_battle_screen_reduction(array $state, array $move, array $victim): int
{
    $special = in_array(pokelar_slug((string) ($move['category'] ?? '')),['special','speciale'],true);
    $screen = $special ? 'light-screen' : 'reflect';
    return (int) isset($state['effects'][$screen . ':' . $victim['team']]);
}

function pokelar_battle_damage_effect_dice(array $state, array $source, array $move, array $rules, array $attacker): array
{
    $dice = [];
    if (($rules['slug'] ?? '') === 'weather-ball' && pokelar_battle_weather($state) !== '') $dice['pallaClima'] = 2;
    if (!empty($state['combatEffects'][$source['key']]['flashFire']) && pokelar_battle_has_ability($attacker,'flash-fire','fuocardore') &&
        pokelar_type_key((string) ($move['type'] ?? '')) === 'fire') {
        $dice['fuocardore'] = 1;
    }
    if (!empty($state['combatEffects'][$source['key']]['helpDamage'])) $dice['altruismo'] = 2;
    $boost = pokelar_battle_low_hp_ability($attacker,$move);
    if ($boost && $attacker['hpCurrent'] * 2 <= $attacker['hpMax']) $dice[$boost] = 2;
    return $dice;
}

function pokelar_battle_apply_move_effect(array &$state, array $pending, array $rules, array $source, array $target): ?string
{
    $slug = $rules['slug'] ?? '';
    if (in_array($slug,['protect','detect'],true)) {
        $parent = $pending['reactionTo'] ?? '';
        if (($state['pending'][$parent]['kind'] ?? '') === 'move' && in_array($source['key'],$state['pending'][$parent]['targets'],true)) {
            $state['pending'][$parent]['shields'][$source['key']] = $rules['name_it'];
            return $rules['name_it'] . ' · scudo contro la mossa in arrivo';
        }
        if ($parent === '') {
            $state['combatEffects'][$source['key']]['shield'] = ['round'=>$state['round'],'name'=>$rules['name_it']];
            return $rules['name_it'] . ' · scudo attivo per il round';
        }
    }
    if ($slug === 'feint') unset($state['combatEffects'][$target['key']]['shield']);
    if (in_array($slug,['reflect','light-screen'],true)) {
        $key = $slug . ':' . $source['team'];
        $state['effects'][$key] = ['key'=>$key,'kind'=>'Barriera','name'=>$rules['name_it'],'rounds'=>4,
            'team'=>$source['team'],'secret'=>false];
        return $rules['name_it'] . ' · 4 round';
    }
    $weather = match ($slug) {
        'rain-dance'=>'Pioggia', 'sandstorm'=>'Tempesta di Sabbia', 'snowscape'=>'Neve',
        default=>null,
    };
    if ($weather !== null) {
        pokelar_battle_set_weather($state,$weather,4,null);
        return $weather . ' · 4 round';
    }
    if ($slug === 'spikes') {
        $key = 'spikes:' . $target['team'];
        $state['effects'][$key] = ['key'=>$key,'kind'=>'Pericolo','name'=>$rules['name_it'],'rounds'=>null,
            'team'=>$target['team'],'secret'=>false];
        return $rules['name_it'] . ' · trappola sul lato avversario';
    }
    if ($slug === 'trick-room') {
        $state['effects']['trick-room'] = ['key'=>'trick-room','kind'=>'Altro','name'=>$rules['name_it'],'rounds'=>4,
            'team'=>'','secret'=>false];
        return $rules['name_it'] . ' · iniziativa invertita per 4 round';
    }
    if ($slug === 'helping-hand') {
        $state['combatEffects'][$target['key']]['helpAccuracy'] = true;
        $state['combatEffects'][$target['key']]['helpDamage'] = true;
        return 'Altruismo · +2 dadi alla prossima precisione o prova di abilità e al prossimo danno';
    }
    return null;
}

function pokelar_battle_speed_boost(PDO $pdo, array &$state): array
{
    $results = [];
    foreach ($state['participants'] as $entry) {
        if (empty($entry['active']) || empty($entry['pokemonId'])) continue;
        $pokemon = pokelar_admin_fetch_single_pokemon($pdo,$entry['pokemonId']);
        if (!$pokemon || $pokemon['hpCurrent'] <= 0 || !pokelar_battle_has_ability($pokemon,'speed-boost','acceleratore')) continue;
        $key = $entry['key'];
        $amount = $state['combatEffects'][$key]['speedBoost'] ?? 0;
        if ($amount >= 3) continue;
        $state['combatEffects'][$key]['speedBoost'] = $amount + 1;
        $results[] = $entry['name'] . ' · Acceleratore +' . ($amount + 1);
    }
    return $results;
}

function pokelar_battle_accuracy_effect_dice(array $state, string $key, array $rules, array $pokemon): int
{
    $properties = pokelar_slug((string) ($rules['properties_text'] ?? ''));
    $multi = preg_match('/azione-doppia|azione-tripla|azioni-successive|successive-actions/',$properties);
    return 2 * (int) !empty($state['combatEffects'][$key]['helpAccuracy']) +
        2 * (int) ($multi && pokelar_battle_has_ability($pokemon,'skill-link','abillegame'));
}

function pokelar_battle_active_shield(array $state, array $pending, string $target, array $rules): ?string
{
    if (in_array($rules['slug'] ?? '',['feint','sonic-boom'],true)) return null;
    $shield = $state['combatEffects'][$target]['shield'] ?? [];
    return $pending['shields'][$target] ?? (($shield['round'] ?? null) === $state['round'] ? $shield['name'] : null);
}

function pokelar_battle_shield_attempt(array &$state, string $key, array $rules): int
{
    if (!in_array($rules['slug'] ?? '',['protect','detect'],true)) return 0;
    $prior = $state['combatEffects'][$key]['shieldAttempt'] ?? [];
    if (($prior['round'] ?? null) === $state['round']) throw new DomainException('È già stata usata una mossa Scudo in questo round.');
    $streak = ($prior['round'] ?? null) === $state['round'] - 1 ? ($prior['streak'] ?? 0) + 1 : 0;
    $state['combatEffects'][$key]['shieldAttempt'] = ['round'=>$state['round'],'streak'=>$streak];
    return 2 * $streak;
}

function pokelar_battle_synchronize(PDO $pdo, array &$state, array $source, array $target, array $effect): bool
{
    if (empty($effect['applied']) || empty($source['pokemonId']) || $source['team'] === $target['team']) return false;
    $defender = pokelar_admin_fetch_single_pokemon($pdo,$target['pokemonId']);
    if (!$defender || !pokelar_battle_has_ability($defender,'synchronize','sincronismo')) return false;
    $attacker = pokelar_admin_fetch_single_pokemon($pdo,$source['pokemonId']);
    $status = $effect['condition'];
    $kind = pokelar_battle_status_key($status);
    if (!$attacker || $attacker['hpCurrent'] <= 0 || !$kind || pokelar_battle_status_immune($attacker,$kind)) return false;
    $labels = pokelar_battle_statuses((string) $attacker['statusCondition']);
    if (in_array($kind,array_map('pokelar_battle_status_key',$labels),true)) return false;
    $labels = array_filter($labels,static fn(string $label): bool => pokelar_slug($label) !== 'sano');
    $labels[] = $status;
    $combined = implode(', ',$labels);
    if (mb_strlen($combined) > 255) return false;
    pokelar_battle_apply_status($pdo,$state,$source['key'],$attacker,$combined);
    return true;
}

function pokelar_battle_entry_hazards(PDO $pdo, array $state, array $previousParticipants): array
{
    $messages = [];
    foreach ($state['participants'] as $key => $entry) {
        if (empty($entry['active']) || empty($entry['pokemonId']) || !empty($previousParticipants[$key]['active']) ||
            !isset($state['effects']['spikes:' . $entry['team']])) continue;
        $pokemon = pokelar_admin_fetch_single_pokemon($pdo,$entry['pokemonId']);
        if (!$pokemon || $pokemon['hpCurrent'] <= 0) continue;
        $immune = null;
        if (pokelar_battle_attack_effect(['type'=>'ground','category'=>'physical'],$pokemon,[],$immune) === null) continue;
        $applied = pokelar_battle_apply_hp($pdo,$entry['pokemonId'],-1);
        $messages[] = $entry['name'] . ' · Punte · PS ' . $applied['before'] . ' → ' . $applied['after'];
    }
    return $messages;
}

function pokelar_battle_set_weather(array &$state, string $weather, ?int $rounds, ?string $owner): void
{
    foreach ($state['effects'] ?? [] as $key => $effect) {
        if ($effect['kind'] === 'Meteo') unset($state['effects'][$key]);
    }
    $key = 'managed-weather';
    $state['effects'][$key] = ['key'=>$key,'kind'=>'Meteo','name'=>$weather,'rounds'=>$rounds,
        'team'=>'','secret'=>false,'owner'=>$owner];
}

function pokelar_battle_ability_weather(PDO $pdo, array &$state, array $previousParticipants): array
{
    $current = $state['effects']['managed-weather'] ?? [];
    $owner = $current['owner'] ?? null;
    $entrants = [];
    foreach ($state['participants'] as $key => $entry) {
        if (!empty($entry['active']) && !empty($entry['pokemonId']) && empty($previousParticipants[$key]['active'])) $entrants[] = $key;
    }
    $ownerActive = false;
    if ($owner !== null && !empty($state['participants'][$owner]['active'])) {
        $vitals = pokelar_battle_vitals($pdo,$state['participants'][$owner]);
        $ownerActive = $vitals && $vitals['hpCurrent'] > 0;
    }
    if ($owner !== null && !$ownerActive) unset($state['effects']['managed-weather']);
    if (!$entrants && ($owner === null || $ownerActive)) return [];
    $candidates = [];
    foreach ($state['participants'] as $key => $entry) {
        if (empty($entry['active']) || empty($entry['pokemonId'])) continue;
        $pokemon = pokelar_admin_fetch_single_pokemon($pdo,$entry['pokemonId']);
        if (!$pokemon || $pokemon['hpCurrent'] <= 0) continue;
        $weather = match (true) {
            pokelar_battle_has_ability($pokemon,'drizzle','piovischio')=>'Pioggia',
            pokelar_battle_has_ability($pokemon,'drought','siccita')=>'Sole Cocente',
            pokelar_battle_has_ability($pokemon,'sand-stream','sabbiafiume')=>'Tempesta di Sabbia',
            pokelar_battle_has_ability($pokemon,'snow-warning','scendineve')=>'Neve',
            default=>null,
        };
        if ($weather !== null) $candidates[$key] = ['weather'=>$weather,'pool'=>$pokemon['willMax'],'name'=>$entry['name']];
    }
    if (!$candidates || (!$owner && !array_intersect($entrants,array_keys($candidates))) ||
        ($ownerActive && !array_intersect($entrants,array_keys($candidates)))) return [];
    $results = [];
    $winner = $ownerActive && isset($candidates[$owner]) ? $owner : array_key_first($candidates);
    if (count(array_unique(array_column($candidates,'weather'))) > 1) {
        $best = -1;
        foreach ($candidates as $key => $candidate) {
            $roll = pokelar_battle_roll(['mode'=>'digital','pool'=>min(100,max(0,$candidate['pool'])),'formula'=>'Volontà']);
            $results[] = $candidate['name'] . ' · Volontà ' . $roll['successes'] . ' successi';
            if ($roll['successes'] > $best || ($roll['successes'] === $best && $key === $owner)) {
                $winner = $key;
                $best = $roll['successes'];
            }
        }
    }
    $selected = $candidates[$winner];
    pokelar_battle_set_weather($state,$selected['weather'],null,$winner);
    $results[] = $selected['name'] . ' · ' . $selected['weather'] . ' finché resta in campo';
    return $results;
}

function pokelar_battle_low_hp_ability(array $pokemon, array $move): ?string
{
    $ability = match (pokelar_type_key((string) ($move['type'] ?? ''))) {
        'bug'=>['swarm','aiutinsetto','Aiutinsetto'], 'fire'=>['blaze','aiutofuoco','Aiutofuoco'],
        'water'=>['torrent','acquaiuto','Acquaiuto'], 'grass'=>['overgrow','erbaiuto','Erbaiuto'],
        default=>null,
    };
    return $ability && pokelar_battle_has_ability($pokemon,$ability[0],$ability[1]) ? $ability[2] : null;
}
