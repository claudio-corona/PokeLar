<?php
declare(strict_types=1);

function pokelar_battle_effective_move(array $state, array $move, array $rules, array $attacker = []): array
{
    if (($rules['slug'] ?? '') === 'weather-ball') {
        $move['type'] = match (pokelar_battle_weather($state)) {
            'sole-cocente'=>'fire', 'pioggia'=>'water', 'bufera','grandine','neve'=>'ice',
            'tempesta-di-sabbia'=>'rock', 'vento-misterioso'=>'flying', default=>$move['type'] ?? 'normal',
        };
    }
    $original = pokelar_type_key((string) ($move['type'] ?? ''));
    if (pokelar_battle_has_ability($attacker,'normalize','normalita')) {
        $move['type'] = 'normal';
        $move['abilityTypeDice'] = ['Normalità'=>1];
    } elseif (pokelar_battle_has_move_property($rules,'sonora','sound','sound-based') &&
        pokelar_battle_has_ability($attacker,'liquid-voice','idrovoce')) {
        $move['type'] = 'water';
    } else {
        foreach ([
            ['flying','Pellecielo','aerilate'],['fairy','Pellefolletto','pixilate'],
            ['ice','Pellegelo','refrigerate'],['electric','Pellelettro','galvanize'],
        ] as [$type,$label,$slug]) {
            if (!in_array($original,['normal',$type],true) || !pokelar_battle_has_ability($attacker,$slug,pokelar_slug($label))) continue;
            $move['type'] = $type;
            if ($original === $type) $move['abilityTypeDice'] = [$label=>1];
            break;
        }
    }
    return $move;
}

function pokelar_battle_attack_effect(array $move, array $target, array $attacker, ?string &$immunity, array $rules = []): ?int
{
    if (pokelar_battle_has_move_property($rules,'sonora','sound','sound-based') &&
        pokelar_battle_has_ability($target,'soundproof','antisuono') &&
        !pokelar_battle_has_ability($attacker,'mold-breaker','rompiforma')) {
        $immunity = 'Antisuono';
        return null;
    }
    if (pokelar_battle_is_support($move)) return 0;
    $type = pokelar_type_key((string) ($move['type'] ?? ''));
    $modifier = pokelar_type_modifier((string) ($move['type'] ?? ''),(string) ($target['types'] ?? ''),
        $target['battleProfile']['typeOverrides'] ?? []);
    if ($modifier === null && in_array($type,['normal','fighting'],true) &&
        pokelar_battle_has_ability($attacker,'scrappy','nervisaldi') && pokelar_battle_has_type($target,'ghost')) {
        $types = preg_split('/[\s\/,;|]+/u',(string) $target['types'],-1,PREG_SPLIT_NO_EMPTY);
        $other = array_filter($types,static fn(string $name): bool => pokelar_type_key($name) !== 'ghost');
        $modifier = pokelar_type_modifier($type,implode('/',$other),$target['battleProfile']['typeOverrides'] ?? []);
    }
    if ($modifier !== null && $modifier < 0 && pokelar_battle_has_ability($attacker,'tinted-lens','lentifume')) $modifier++;
    if (pokelar_battle_has_ability($attacker,'mold-breaker','rompiforma')) return $modifier ?? 0;
    if ($type === 'ground' && pokelar_battle_has_ability($target,'levitate','levitazione')) $immunity = 'Levitazione';
    if ($type === 'fire' && pokelar_battle_has_ability($target,'flash-fire','fuocardore')) $immunity = 'Fuocardore';
    foreach ([
        'electric'=>[['Parafulmine','lightning-rod'],['Elettrorapid','motor-drive'],['Assorbivolt','volt-absorb']],
        'grass'=>[['Mangiaerba','sap-sipper']],
        'fire'=>[['Bentostato','well-baked-body']],
        'water'=>[['Acquascolo','storm-drain'],['Idrorinforzo','water-compaction'],['Assorbacqua','water-absorb'],['Pellearsa','dry-skin']],
    ][$type] ?? [] as [$label,$slug]) {
        if (pokelar_battle_has_ability($target,$slug,pokelar_slug($label))) {
            $immunity = $label;
            break;
        }
    }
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
    $activeEffects = $state['combatEffects'][$source['key'] ?? ''] ?? [];
    if (($rules['slug'] ?? '') === 'weather-ball' && pokelar_battle_weather($state) !== '') $dice['pallaClima'] = 2;
    if (!empty($activeEffects['flashFire']) && pokelar_battle_has_ability($attacker,'flash-fire','fuocardore') &&
        pokelar_type_key((string) ($move['type'] ?? '')) === 'fire') {
        $dice['fuocardore'] = 1;
    }
    if (!empty($activeEffects['helpDamage'])) $dice['altruismo'] = 2;
    $boost = pokelar_battle_low_hp_ability($attacker,$move);
    if ($boost && $attacker['hpCurrent'] * 2 <= $attacker['hpMax']) $dice[$boost] = 2;
    return $dice + ($move['abilityTypeDice'] ?? []) + pokelar_battle_damage_ability_dice($state,$move,$rules,$attacker);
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
    $eyes = pokelar_battle_printed_accuracy_penalty($state,$rules) > 0 &&
        pokelar_battle_has_ability($pokemon,'compound-eyes','insettocchi');
    $multi = preg_match('/azione-doppia|azione-tripla|azioni-successive|successive-actions/',$properties);
    return 2 * (int) $eyes + 2 * (int) !empty($state['combatEffects'][$key]['helpAccuracy']) +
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
        if (pokelar_battle_has_ability($pokemon,'wonder-guard','magidifesa','magic-guard','magicscudo') ||
            pokelar_battle_attack_effect(['type'=>'ground','category'=>'physical'],$pokemon,[],$immune) === null) continue;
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

function pokelar_battle_has_move_property(array $rules, string ...$properties): bool
{
    $labels = preg_split('/[,;|\n]+/u',(string) ($rules['properties_text'] ?? ''),-1,PREG_SPLIT_NO_EMPTY);
    return (bool) array_intersect($properties,array_map('pokelar_slug',$labels));
}

function pokelar_battle_damage_ability_dice(array $state, array $move, array $rules, array $attacker): array
{
    if (pokelar_battle_is_support($move)) return [];
    $type = pokelar_type_key((string) ($move['type'] ?? ''));
    $physical = in_array(pokelar_slug((string) ($move['category'] ?? '')),['physical','fisico','fisica'],true);
    $active = [
        ['adattabilita',1, $type && pokelar_battle_has_type($attacker,$type), 'adaptability'],
        ['affilama',1,pokelar_battle_has_move_property($rules,'da-taglio','slicing'),'sharpness'],
        ['ferromascella',1,pokelar_battle_has_move_property($rules,'morso','bite','biting'),'strong-jaw'],
        ['ferropugno',1,pokelar_battle_has_move_property($rules,'pugno','punch'),'iron-fist'],
        ['dragomascelle',2,$type === 'dragon','dragon-maw'],
        ['portamassi',1,$type === 'rock','rocky-payload'],
        ['tempracciaio',1,$type === 'steel','steelworker'],
        ['transistor',2,$type === 'electric','transistor'],
        ['ventopropizio',1,pokelar_battle_has_move_property($rules,'vento','wind'),'wind-rider','vento-propizio'],
        ['punkrock',1,pokelar_battle_has_move_property($rules,'sonora','sound','sound-based'),'punk-rock'],
        ['tuttafretta',2,$physical,'hustle'],
        ['unghiedure',1,$physical && !pokelar_battle_has_move_property($rules,'a-distanza','ranged'),'tough-claws'],
        ['temerarieta',2,pokelar_battle_has_move_property($rules,'contraccolpo','recoil'),'reckless'],
        ['bolladacqua',2,$type === 'water','water-bubble'],
        ['silicoforza',1,pokelar_battle_weather($state) === 'tempesta-di-sabbia' && in_array($type,['ground','steel','rock'],true),'sand-force'],
    ];
    $dice = [];
    foreach ($active as $rule) {
        [$label,$amount,$matches] = $rule;
        $names = array_slice($rule,3);
        if ($matches && pokelar_battle_has_ability($attacker,$label,...$names)) $dice[$label] = $amount;
    }
    return $dice;
}

function pokelar_battle_damage_ability_adjustment(array $move, array $rules, array $target, ?int $effect, bool $enemy): array
{
    if (pokelar_battle_is_support($move) || $effect === null) return [];
    $type = pokelar_type_key((string) ($move['type'] ?? ''));
    $physical = in_array(pokelar_slug((string) ($move['category'] ?? '')),['physical','fisico','fisica'],true);
    $special = in_array(pokelar_slug((string) ($move['category'] ?? '')),['special','speciale'],true);
    $sonic = pokelar_battle_has_move_property($rules,'sonora','sound','sound-based');
    $changes = [];
    if ($enemy && $effect > 0 && pokelar_battle_has_ability($target,'filter','filtro')) $changes['Filtro'] = -1;
    if ($effect > 0 && pokelar_battle_has_ability($target,'solid-rock','solidroccia')) $changes['Solidroccia'] = -1;
    if ($effect > 0 && pokelar_battle_has_ability($target,'prism-armor','scudoprisma')) $changes['Scudoprisma'] = -2;
    if ($physical && pokelar_battle_has_ability($target,'fur-coat','foltopelo')) $changes['Foltopelo'] = -2;
    if ($special && pokelar_battle_has_ability($target,'ice-scales','geloscaglie')) $changes['Geloscaglie'] = -2;
    if (in_array($type,['fire','ice'],true) && pokelar_battle_has_ability($target,'thick-fat','grassospesso')) $changes['Grassospesso'] = -1;
    if ($sonic && pokelar_battle_has_ability($target,'punk-rock')) $changes['Punk Rock'] = -2;
    if (pokelar_battle_has_ability($target,'fluffy','morbidone')) $changes['Morbidone'] = ($physical ? -2 : 0) + ($type === 'fire' ? 2 : 0);
    if ($type === 'fire' && pokelar_battle_has_ability($target,'water-bubble','bolladacqua')) $changes['Bolladacqua'] = -1;
    if ($type === 'ghost' && pokelar_battle_has_ability($target,'purifying-salt','sale-purificante')) $changes['Sale Purificante'] = -3;
    if ($type === 'fire' && pokelar_battle_has_ability($target,'heatproof','antifuoco')) $changes['Antifuoco'] = -2;
    if ($type === 'fire' && pokelar_battle_has_ability($target,'dry-skin','pellearsa')) $changes['Pellearsa'] = 1;
    if (($physical || $special) && ($target['hpCurrent'] ?? -1) === ($target['hpMax'] ?? 0)) {
        if (pokelar_battle_has_ability($target,'multiscale','multisquame')) $changes['Multisquame'] = -1;
        if (pokelar_battle_has_ability($target,'shadow-shield','spettroguardia')) $changes['Spettroguardia'] = -2;
    }
    return $changes;
}

function pokelar_battle_passive_ability_stats(array $state, array $pokemon): array
{
    $weather = pokelar_battle_weather($state);
    $statuses = array_map('pokelar_battle_status_key',pokelar_battle_statuses((string) ($pokemon['statusCondition'] ?? '')));
    $ailment = (bool) array_intersect($statuses,['burn','majorBurn','severeBurn','freeze','paralysis','poison','toxic','sleep']);
    $burn = (bool) array_intersect($statuses,['burn','majorBurn','severeBurn']);
    $hurt = $pokemon['hpCurrent'] * 2 <= $pokemon['hpMax'];
    $deltas = [];
    $rules = [
        ['dex',2,$weather === 'sole-cocente','chlorophyll','clorofilla'],
        ['dex',2,$weather === 'pioggia','swift-swim','nuotovelox'],
        ['dex',1,$weather === 'tempesta-di-sabbia','sand-rush','remasabbia'],
        ['dex',1,in_array($weather,['neve','bufera','grandine'],true),'slush-rush','spalaneve'],
        ['str',2,$ailment,'guts','dentistretti'],
        ['spe',2,$burn,'flare-boost','bruciaimpeto'],
        ['str',2,(bool) array_intersect($statuses,['poison','toxic']),'toxic-boost','velenimpeto'],
        ['dex',2,$ailment,'quick-feet','piedisvelti'],
        ['defense',2,$ailment,'marvel-scale','pelledura'],
        ['spe',2,$hurt,'berserk','furore'],
        ['spe',2,$weather === 'sole-cocente','solar-power','solarpotere'],
    ];
    foreach ($rules as $rule) {
        [$stat,$amount,$matches] = $rule;
        $names = array_slice($rule,3);
        if ($matches && pokelar_battle_has_ability($pokemon,...$names)) $deltas[$stat] = max($deltas[$stat] ?? 0,$amount);
    }
    if ($hurt && pokelar_battle_has_ability($pokemon,'anger-shell','iraguscio')) {
        foreach (['str','spe','dex'] as $stat) $deltas[$stat] = max(1,$deltas[$stat] ?? 0);
        foreach (['defense','specialDefense'] as $stat) $deltas[$stat] = ($deltas[$stat] ?? 0) - 1;
    }
    if (pokelar_battle_has_ability($pokemon,'huge-power','macroforza','pure-power','forzapura')) {
        $deltas['str'] = max($deltas['str'] ?? 0,(pokelar_rank_index($pokemon['rank'] ?? null) ?? 0) >= 4 ? 2 : 1);
    }
    $terrain = pokelar_battle_terrain_type($state);
    $electric = $terrain === 'electric';
    if ($terrain === 'grass' && pokelar_battle_has_ability($pokemon,'grass-pelt','peloderba')) $deltas['defense'] = max(2,$deltas['defense'] ?? 0);
    if ($electric && pokelar_battle_has_ability($pokemon,'surge-surfer','codasurf')) $deltas['dex'] = max(2,$deltas['dex'] ?? 0);
    if (($electric && pokelar_battle_has_ability($pokemon,'quark-drive','carica-quark')) ||
        ($weather === 'sole-cocente' && pokelar_battle_has_ability($pokemon,'protosynthesis','paleoattivazione'))) {
        $stats = array_intersect_key($pokemon['stats'] ?? [],array_flip(['str','dex','vit','spe','ins']));
        arsort($stats);
        $stat = array_key_first($stats);
        if ($stat !== null) $deltas[$stat] = max($stat === 'dex' ? 2 : 1,$deltas[$stat] ?? 0);
    }
    return $deltas;
}

function pokelar_battle_weather_damage_blocked(array $pokemon, string $weather): bool
{
    return pokelar_battle_has_ability($pokemon,'overcoat','copricapo','magic-guard','magicscudo','wonder-guard','magidifesa') ||
        ($weather === 'tempesta-di-sabbia' && pokelar_battle_has_ability($pokemon,'sand-rush','remasabbia','sand-force','silicoforza','sand-veil','sabbiavelo')) ||
        ($weather === 'bufera' && pokelar_battle_has_ability($pokemon,'slush-rush','spalaneve','ice-body','corpogelo','snow-cloak','mantelneve'));
}

function pokelar_battle_critical_blocked(array $target): bool
{
    return pokelar_battle_has_ability($target,'battle-armor','lottascudo','shell-armor','guscioscudo');
}

function pokelar_battle_on_hit_abilities(array &$state, array $source, array $victim, array $attacker, array $target,
    array $move, array $applied, int $critical, ?string $immunity): array
{
    if (pokelar_battle_is_support($move) || $applied['before'] <= 0) return [];
    $type = pokelar_type_key((string) ($move['type'] ?? ''));
    $physical = in_array(pokelar_slug((string) ($move['category'] ?? '')),['physical','fisico','fisica'],true);
    $lost = $applied['after'] < $applied['before'];
    $enemy = $source['team'] !== $victim['team'];
    $messages = [];
    $triggers = [
        ['Sopportazione',$lost,['defense'=>1,'specialDefense'=>1],'stamina'],
        ['Sottilguscio',$physical && $immunity === null,['dex'=>1,'defense'=>-1],'weak-armor'],
        ['Vapormacchina',$lost && in_array($type,['fire','water'],true),['dex'=>3],'steam-engine'],
        ['Parafulmine',$immunity === 'Parafulmine',['spe'=>1],'lightning-rod'],
        ['Acquascolo',$immunity === 'Acquascolo',['spe'=>1],'storm-drain'],
        ['Elettrorapid',$immunity === 'Elettrorapid',['dex'=>1],'motor-drive'],
        ['Mangiaerba',$immunity === 'Mangiaerba',['str'=>1],'sap-sipper'],
        ['Bentostato',$immunity === 'Bentostato',['defense'=>2],'well-baked-body'],
        ['Idrorinforzo',$immunity === 'Idrorinforzo',['defense'=>2],'water-compaction'],
        ['Termoscambio',$type === 'fire' && $immunity === null,['str'=>1],'thermal-exchange'],
    ];
    if ($applied['after'] > 0) {
        foreach ($triggers as [$label,$trigger,$stats,$slug]) {
            if (!$trigger || !empty($state['combatEffects'][$victim['key']]['abilityStats'][$slug]) ||
                !pokelar_battle_has_ability($target,$slug,pokelar_slug($label))) continue;
            $state['combatEffects'][$victim['key']]['abilityStats'][$slug] = $stats;
            $messages[] = $label;
        }
        if ($critical && $enemy && $immunity === null && pokelar_battle_has_ability($target,'anger-point','grancollera')) {
            $state['combatEffects'][$victim['key']]['abilityStats']['anger-point'] = ['str'=>3];
            $messages[] = 'Grancollera';
        }
    }
    if ($enemy && $lost && $applied['after'] === 0) {
        foreach ([
            ['Arroganza','moxie','str'], ['Nitrito Bianco','chilling-neigh','str'],
            ['Cuoreanima','soul-heart','spe'], ['Nitrito Nero','grim-neigh','spe'],
        ] as [$label,$slug,$stat]) {
            if (!pokelar_battle_has_ability($attacker,$slug,pokelar_slug($label))) continue;
            $prior = $state['combatEffects'][$source['key']]['abilityStats'][$slug][$stat] ?? 0;
            if ($prior < 3) {
                $state['combatEffects'][$source['key']]['abilityStats'][$slug][$stat] = $prior+1;
                $messages[] = $label;
            }
        }
    }
    return $messages;
}

function pokelar_battle_printed_accuracy_penalty(array $state, array $rules): int
{
    $weather = pokelar_battle_weather($state);
    switch ($rules['slug'] ?? '') {
        case 'thunder':
        case 'hurricane':
            if ($weather === 'pioggia') return 0;
            if ($weather === 'sole-cocente') return 4;
            break;
        case 'blizzard':
            if (in_array($weather,['neve','bufera'],true)) return 0;
            if ($weather === 'sole-cocente') return 4;
            break;
    }
    return preg_match('/^[−-]?(\d+)$/u',trim((string) ($rules['accuracy_penalty'] ?? '')),$match) ? (int) $match[1] : 0;
}

function pokelar_battle_reaction_target(PDO $pdo, array $state, array $source, array $rules, array $move, array $targets): void
{
    if (!pokelar_battle_reaction_rule($rules)) return;
    $offensive = !pokelar_battle_is_support($move);
    foreach ($targets as $key) {
        $target = $state['participants'][$key];
        $card = pokelar_admin_fetch_single_pokemon($pdo,$target['pokemonId']) ?? [];
        if ($source['team'] !== $target['team'] &&
            pokelar_battle_has_ability($card,'dazzling','corposgargiante','queenly-majesty','regalita')) {
            throw new DomainException('Il bersaglio è protetto dalle mosse con Reazione.');
        }
        if (!$offensive) continue;
        foreach ($state['participants'] as $member) {
            if (empty($member['active']) || empty($member['pokemonId']) || $member['team'] !== $target['team']) continue;
            $protector = $member['key'] === $key ? $card : (pokelar_admin_fetch_single_pokemon($pdo,$member['pokemonId']) ?? []);
            if (($protector['hpCurrent'] ?? 0) > 0 && pokelar_battle_has_ability($protector,'armor-tail','codarmatura')) {
                throw new DomainException('Codarmatura protegge il bersaglio dalle mosse offensive con Reazione.');
            }
        }
    }
}

function pokelar_battle_redirect_targets(PDO $pdo, array $state, array $source, array $move, array $rules, array $targets): array
{
    if (count($targets) !== 1 || !in_array(pokelar_slug((string) ($rules['target'] ?? '')),['un-bersaglio','single-target'],true)) return $targets;
    $type = pokelar_type_key((string) ($move['type'] ?? ''));
    $ability = match ($type) {
        'electric'=>['lightning-rod','parafulmine'],
        'water'=>['storm-drain','acquascolo'],
        default=>null,
    };
    if (!$ability) return $targets;
    $redirect = [];
    foreach ($state['participants'] as $key=>$member) {
        if ($key === $source['key'] || empty($member['active']) || empty($member['pokemonId'])) continue;
        $card = pokelar_admin_fetch_single_pokemon($pdo,$member['pokemonId']);
        if ($card && $card['hpCurrent'] > 0 && pokelar_battle_has_ability($card,...$ability)) $redirect[] = $key;
    }
    if (!$redirect || in_array($targets[0],$redirect,true)) return $targets;
    if (count($redirect) !== 1) throw new DomainException('Più Pokémon attirano la mossa. Il Master deve scegliere quale di loro la intercetta.');
    return $redirect;
}

function pokelar_battle_terrain_type(array $state): ?string
{
    foreach (array_reverse($state['effects'] ?? [],true) as $effect) {
        if (($effect['kind'] ?? '') !== 'Terreno') continue;
        return match (pokelar_slug($effect['name'])) {
            'campo-elettrico'=>'electric','campo-erboso'=>'grass',
            'campo-psichico'=>'psychic','campo-nebbioso'=>'fairy',default=>null,
        };
    }
    return null;
}
