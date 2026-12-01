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
        (pokelar_battle_is_support($move) || !pokelar_battle_has_ability($attacker,'mold-breaker','rompiforma'))) {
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
        'ground'=>[['Mangiaterra','earth-eater']],
        'fire'=>[['Bentostato','well-baked-body']],
        'water'=>[['Acquascolo','storm-drain'],['Idrorinforzo','water-compaction'],['Assorbacqua','water-absorb'],['Pellearsa','dry-skin']],
    ][$type] ?? [] as [$label,$slug]) {
        if (pokelar_battle_has_ability($target,$slug,pokelar_slug($label))) {
            $immunity = $label;
            break;
        }
    }
    if ($immunity === null && $modifier !== null && $modifier <= 0 &&
        pokelar_battle_has_ability($target,'wonder-guard','magidifesa')) $immunity = 'Magidifesa';
    if ($immunity === null && ($target['hpCurrent'] ?? -1) === ($target['hpMax'] ?? 0) &&
        pokelar_battle_has_ability($target,'tera-shell','teraguscio') &&
        pokelar_slug((string) ($target['species'] ?? $target['speciesName'] ?? '')) === 'terapagos') return -1;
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
    if (!pokelar_battle_is_support($move)) {
        $allied = $attacker['alliedAbilities'] ?? [];
        $type = pokelar_type_key((string) ($move['type'] ?? ''));
        if (isset($allied['power-spot']) || isset($allied['fonte-energetica'])) $dice['Fonte Energetica'] = 1;
        if ((isset($allied['battery']) || isset($allied['batteria'])) &&
            in_array(pokelar_slug((string) ($move['category'] ?? '')),['special','speciale'],true)) $dice['Batteria'] = 1;
        if ($type && $type !== 'fairy' && $type === pokelar_battle_terrain_type($state) &&
            !pokelar_battle_has_ability($attacker,'levitate','levitazione')) $dice['Terreno'] = 1;
        if ($type === 'electric' && !empty($move['chargedAbility'])) $dice[$move['chargedAbility']] = 2;
        if ($type === 'steel' && (isset($allied['steely-spirit']) || isset($allied['spiritoferreo']) ||
            pokelar_battle_has_ability($attacker,'steely-spirit','spiritoferreo'))) $dice['Spiritoferreo'] = 1;
    }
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
    if ($weather !== null && empty($state['airLock'])) {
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

function pokelar_battle_round_stat_abilities(PDO $pdo, array &$state): array
{
    $results = [];
    foreach ($state['participants'] as $entry) {
        if (empty($entry['active']) || empty($entry['pokemonId'])) continue;
        $pokemon = pokelar_admin_fetch_single_pokemon($pdo,$entry['pokemonId']);
        if (!$pokemon || $pokemon['hpCurrent'] <= 0) continue;
        $key = $entry['key'];
        $amount = $state['combatEffects'][$key]['speedBoost'] ?? 0;
        if (pokelar_battle_has_ability($pokemon,'moody','altalena')) {
            $stats = ['str','dex','vit','spe','ins'];
            [$a,$b] = array_rand($stats,2);
            if (random_int(0,1)) [$a,$b] = [$b,$a];
            $state['combatEffects'][$key]['abilityStats']['moody'] = [$stats[$a]=>1,$stats[$b]=>-1];
            $results[] = $entry['name'] . ' · Altalena';
        }
        if ($amount >= 3 || !pokelar_battle_has_ability($pokemon,'speed-boost','acceleratore')) continue;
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
    if (!empty($state['airLock'])) return;
    foreach ($state['effects'] ?? [] as $key => $effect) {
        if ($effect['kind'] === 'Meteo') unset($state['effects'][$key]);
    }
    $key = 'managed-weather';
    $state['effects'][$key] = ['key'=>$key,'kind'=>'Meteo','name'=>$weather,'rounds'=>$rounds,
        'team'=>'','secret'=>false,'owner'=>$owner];
}

function pokelar_battle_ability_weather(PDO $pdo, array &$state, array $previousParticipants): array
{
    $state['airLock'] = pokelar_battle_field_has_ability($pdo,$state,'air-lock','riparo');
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
    if ($state['airLock'] || (!$entrants && ($owner === null || $ownerActive))) return [];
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
    foreach ($candidates as $key=>$candidate) {
        if ($candidate['pool'] > $candidates[$winner]['pool']) $winner = $key;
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
    if ($weather === 'sole-cocente' && pokelar_battle_has_ability($pokemon,'flower-gift','regalfiore')) {
        foreach (['str','specialDefense'] as $stat) $deltas[$stat] = max(2,$deltas[$stat] ?? 0);
    }
    $terrain = pokelar_battle_terrain_type($state);
    $electric = $terrain === 'electric' && !pokelar_battle_has_ability($pokemon,'levitate','levitazione');
    if ($electric && pokelar_battle_has_ability($pokemon,'hadron-engine','motore-adronico')) $deltas['spe'] = max(2,$deltas['spe'] ?? 0);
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

function pokelar_battle_on_hit_abilities(PDO $pdo, array &$state, array $source, array $victim, array $attacker, array $target,
    array $move, array $applied, int $critical, ?string $immunity, array $rules): array
{
    if (pokelar_battle_is_support($move) || $applied['before'] <= 0) return [];
    $type = pokelar_type_key((string) ($move['type'] ?? ''));
    $physical = in_array(pokelar_slug((string) ($move['category'] ?? '')),['physical','fisico','fisica'],true);
    $lost = $applied['after'] < $applied['before'];
    $enemy = $source['team'] !== $victim['team'];
    $messages = [];
    $contact = $physical && !pokelar_battle_has_move_property($rules,'a-distanza','ranged') &&
        !pokelar_battle_has_ability($attacker,'long-reach','distacco');
    if ($immunity === null) {
        if ($lost && $applied['after'] > 0) {
            if (pokelar_battle_has_ability($target,'electromorphosis','convertivolt')) {
                $state['combatEffects'][$victim['key']]['electricCharge'] = 'Convertivolt';
            }
            if (pokelar_battle_has_move_property($rules,'vento','wind') && pokelar_battle_has_ability($target,'wind-power','energia-eolica')) {
                $state['combatEffects'][$victim['key']]['electricCharge'] = 'Energia Eolica';
            }
        }
        if ($lost && $type && $applied['after'] && pokelar_battle_has_ability($target,'color-change','cambiacolore')) {
            $state['combatEffects'][$victim['key']]['battleType'] = $type;
            $messages[] = 'Cambiacolore';
        }
        if ($contact && pokelar_battle_has_ability($target,'perish-body','ultimotocco')) {
            $state['combatEffects'][$source['key']]['perishBodyRound'] ??= $state['round'] + 2;
            $messages[] = 'Ultimotocco';
        }
        if ($contact && pokelar_battle_has_ability($target,'cotton-down','lanugine')) {
            foreach ($state['participants'] as $member) {
                if (empty($member['active']) || empty($member['pokemonId']) || $member['key'] === $victim['key']) continue;
                $card = pokelar_admin_fetch_single_pokemon($pdo,$member['pokemonId']);
                if (($card['hpCurrent'] ?? 0) > 0) pokelar_battle_apply_trait($state,$member,$card,'dex',-1,'Lanugine',true);
            }
            $messages[] = 'Lanugine';
        }
        if ($contact && $enemy) {
            foreach (['gooey'=>'Viscosità','tangling-hair'=>'Boccolidoro'] as $slug=>$label) {
                if (isset($state['combatEffects'][$victim['key']][$slug]) || !pokelar_battle_has_ability($target,$slug,pokelar_slug($label))) continue;
                $state['combatEffects'][$victim['key']][$slug] = true;
                pokelar_battle_apply_trait($state,$source,$attacker,'dex',-1,$label,true);
                $messages[] = $label;
            }
        }
        if ($contact) {
            foreach ([
                ['static','Statico',3,['paralysis']], ['flame-body','Corpodifuoco',3,['majorBurn']],
                ['poison-point','Velenopunto',3,['poison']], ['effect-spore','Spargispora',3,['poison','paralysis','sleep']],
                ['cute-charm','Incantevole',3,['attraction']], ['stench','Tanfo',1,['flinch']],
            ] as [$slug,$label,$dice,$conditions]) {
                if (pokelar_battle_has_ability($target,$slug,pokelar_slug($label)) &&
                    pokelar_battle_ability_condition($pdo,$state,$victim,$source,$attacker,$dice,$conditions,$label)) $messages[] = $label;
            }
            if ($enemy) {
                foreach ([['poison-touch','Velentocco',2,'poison'],['toxic-chain','Catena Tossica',3,'toxic']] as [$slug,$label,$dice,$condition]) {
                    if (pokelar_battle_has_ability($attacker,$slug,pokelar_slug($label)) &&
                        pokelar_battle_ability_condition($pdo,$state,$source,$victim,$target,$dice,[$condition],$label)) $messages[] = $label;
                }
            }
        }
        if ($contact && empty($state['airLock']) && pokelar_battle_weather($state) !== 'tempesta-di-sabbia' &&
            pokelar_battle_has_ability($target,'sand-spit','sputasabbia')) {
            pokelar_battle_set_weather($state,'Tempesta di Sabbia',4,null);
            $messages[] = 'Sputasabbia';
        }
        if (pokelar_battle_terrain_type($state) !== 'grass' && pokelar_battle_has_ability($target,'seed-sower','spargisemi')) {
            pokelar_battle_set_terrain($state,'Campo Erboso',4,$victim['team']);
            $messages[] = 'Spargisemi';
        }
        if ($lost && $applied['after'] === 0 &&
            !pokelar_battle_has_ability($attacker,'magic-guard','wonder-guard')) {
            $damage = 0;
            if ($contact && pokelar_battle_has_ability($target,'aftermath','scoppio') &&
                !pokelar_battle_field_has_ability($pdo,$state,'damp','umidita')) {
                $damage += 2;
                $messages[] = 'Scoppio';
            }
            if (pokelar_battle_has_ability($target,'innards-out','espellinterno')) {
                $damage += $applied['before'];
                $messages[] = 'Espellinterno';
            }
            if ($damage) pokelar_battle_apply_hp($pdo,$source['pokemonId'],-$damage);
        }
    }
    if ($immunity === 'Fuocardore') $state['combatEffects'][$victim['key']]['flashFire'] = true;
    $triggers = [
        ['Paura',in_array($type,['bug','dark','ghost'],true) && $immunity === null,['dex'=>1],'rattled'],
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
    if ($lost && pokelar_battle_has_ability($target,'cursed-body','corpofunesto') && isset($move['id']) &&
        count($state['combatEffects'][$victim['key']]['cursedMoves'] ?? []) < 3 &&
        !in_array($move['id'],$state['conditions'][$source['key']]['disable']['moveIds'] ?? [],true) &&
        in_array(6,pokelar_battle_opportunity(3,[],$attacker,$enemy,false),true)) {
        $fresh = pokelar_admin_fetch_single_pokemon($pdo,$source['pokemonId']);
        if (($fresh['hpCurrent'] ?? 0) > 0 && !pokelar_battle_new_condition_blocked($state,$fresh,'disable')) {
            $change = pokelar_battle_edit_condition($pdo,$state,$source,
                ['condition'=>'disable','moveId'=>$move['id'],'retainDisabledMoves'=>true],'Corpofunesto',$victim['key']);
            $state['combatEffects'][$victim['key']]['cursedMoves'][] = $move['id'];
            $messages[] = $change['label'];
        }
    }
    if ($enemy && $lost && $applied['after'] === 0) {
        if (pokelar_battle_has_ability($attacker,'beast-boost','ultraboost')) {
            $stats = array_intersect_key($attacker['stats'] ?? [],array_flip(['str','dex','vit','spe','ins']));
            arsort($stats);
            $stat = array_key_first($stats);
            $boost = $state['combatEffects'][$source['key']]['abilityStats']['beast-boost'] ?? [];
            if ($stat !== null && array_sum($boost) < 3) {
                $boost[$stat] = ($boost[$stat] ?? 0)+1;
                $state['combatEffects'][$source['key']]['abilityStats']['beast-boost'] = $boost;
                $messages[] = 'Ultraboost';
            }
        }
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

function pokelar_battle_field_has_ability(PDO $pdo, array $state, string ...$abilities): bool
{
    foreach ($state['participants'] as $entry) {
        if (empty($entry['active']) || empty($entry['pokemonId'])) continue;
        $pokemon = pokelar_admin_fetch_single_pokemon($pdo,$entry['pokemonId']);
        if (($pokemon['hpCurrent'] ?? 0) > 0 && pokelar_battle_has_ability($pokemon,...$abilities)) return true;
    }
    return false;
}

function pokelar_battle_opportunity(int $dice, array $source, array $target, bool $enemy, bool $move): array
{
    if ($dice === 0 || ($enemy && pokelar_battle_has_ability($target,'shield-dust','polvoscudo'))) return [];
    if ($move && pokelar_battle_has_ability($source,'serene-grace','leggiadro')) $dice += 2;
    if (pokelar_battle_has_ability($target,'wonder-skin','splendicute')) $dice -= 2;
    $faces = [];
    for ($i=0; $i<$dice; $i++) $faces[] = random_int(1,6);
    return $faces;
}

function pokelar_battle_ability_condition(PDO $pdo, array &$state, array $origin, array $recipient, array $card,
    int $dice, array $conditions, string $label): bool
{
    if (!in_array(6,pokelar_battle_opportunity($dice,[],$card,$origin['team'] !== $recipient['team'],false),true)) return false;
    $kind = $conditions[array_rand($conditions)];
    $pokemon = pokelar_admin_fetch_single_pokemon($pdo,$recipient['pokemonId']);
    if ($pokemon) $pokemon = pokelar_battle_combat_type($state,$recipient['key'],$pokemon);
    if (($pokemon['hpCurrent'] ?? 0) <= 0 || pokelar_battle_new_condition_blocked($state,$pokemon,$kind) ||
        ($kind === 'flinch' && ($state['flinchRound'][$recipient['key']] ?? null) === $state['round']) ||
        ($kind === 'majorBurn' && pokelar_battle_weather($state) === 'pioggia')) return false;
    pokelar_battle_edit_condition($pdo,$state,$recipient,['condition'=>$kind,'loved'=>$origin['key']],$label,$origin['key']);
    pokelar_battle_synchronize($pdo,$state,$origin,$recipient,['applied'=>true,'condition'=>POKELAR_BATTLE_CONDITIONS[$kind][0]]);
    return true;
}

function pokelar_battle_set_terrain(array &$state, string $name, ?int $rounds, string $team = '', ?string $owner = null): void
{
    foreach ($state['effects'] ?? [] as $key=>$effect) {
        if (($effect['kind'] ?? '') === 'Terreno') unset($state['effects'][$key]);
    }
    $state['effects']['managed-terrain'] = ['key'=>'managed-terrain','kind'=>'Terreno','name'=>$name,
        'rounds'=>$rounds,'team'=>$team,'secret'=>false,'owner'=>$owner];
}

function pokelar_battle_entry_abilities(PDO $pdo, array &$state, array $previousParticipants): array
{
    $results = [];
    $terrainOwner = $state['effects']['managed-terrain']['owner'] ?? null;
    $bestWill = $terrainOwner && isset($state['participants'][$terrainOwner]) ?
        (pokelar_battle_vitals($pdo,$state['participants'][$terrainOwner])['willMax'] ?? -1) : -1;
    foreach ($state['participants'] as $key=>$participant) {
        if (empty($participant['active']) || empty($participant['pokemonId']) || !empty($previousParticipants[$key]['active'])) continue;
        $pokemon = pokelar_admin_fetch_single_pokemon($pdo,$participant['pokemonId']);
        if (($pokemon['hpCurrent'] ?? 0) <= 0) continue;
        $terrain = match (true) {
            pokelar_battle_has_ability($pokemon,'electric-surge','elettrogenesi','hadron-engine','motore-adronico')=>'Campo Elettrico',
            pokelar_battle_has_ability($pokemon,'grassy-surge','erbogenesi')=>'Campo Erboso',
            pokelar_battle_has_ability($pokemon,'misty-surge','nebbiogenesi')=>'Campo Nebbioso',
            pokelar_battle_has_ability($pokemon,'psychic-surge','psicogenesi')=>'Campo Psichico',
            default=>null,
        };
        if ($terrain && $pokemon['willMax'] > $bestWill) {
            $bestWill = $pokemon['willMax'];
            pokelar_battle_set_terrain($state,$terrain,4,$terrain === 'Campo Erboso' ? $participant['team'] : '',$key);
        }
        if (pokelar_battle_has_ability($pokemon,'screen-cleaner','annullabarriere')) {
            foreach (array_keys($state['effects'] ?? []) as $effectKey) {
                if ($state['effects'][$effectKey]['kind'] === 'Barriera') unset($state['effects'][$effectKey]);
            }
            $results[] = $participant['name'] . ' · Annullabarriere';
        }
        if (pokelar_battle_has_ability($pokemon,'supreme-overlord','generale-supremo')) {
            unset($state['combatEffects'][$key]['abilityStats']['supreme-overlord']);
            $ko = 0;
            foreach ($state['participants'] as $ally) {
                if ($ally['key'] === $key || $ally['team'] !== $participant['team'] || empty($ally['pokemonId'])) continue;
                if (empty($ally['active']) && !isset($state['combatEffects'][$ally['key']]['hasEntered'])) continue;
                if ((pokelar_battle_vitals($pdo,$ally)['hpCurrent'] ?? -1) === 0) $ko++;
            }
            if ($ko) {
                $state['combatEffects'][$key]['abilityStats']['supreme-overlord'] = ['str'=>min(3,$ko),'spe'=>min(3,$ko)];
                $results[] = $participant['name'] . ' · Generale Supremo';
            }
        }
        $state['combatEffects'][$key]['hasEntered'] = true;
        if (!pokelar_battle_has_ability($pokemon,'pressure','pressione')) continue;
        foreach ($state['participants'] as $enemyKey=>$enemy) {
            if (empty($enemy['active']) || $enemy['team'] === $participant['team'] ||
                !empty($state['combatEffects'][$enemyKey]['pressure'])) continue;
            $vitals = pokelar_battle_vitals($pdo,$enemy,true);
            if (!$vitals || $vitals['hpCurrent'] <= 0) continue;
            $state['combatEffects'][$enemyKey]['pressure'] = true;
            $before = $vitals['willCurrent'];
            if (!$before) continue;
            $after = intdiv($before,2);
            $table = empty($enemy['pokemonId']) ? 'trainers' : 'trainer_pokemon';
            $pdo->prepare("UPDATE {$table} SET will_current=? WHERE id=?")
                ->execute([$after,$enemy['pokemonId'] ?? $enemy['trainerId']]);
            if ($after === 0) $state['will'][$enemyKey]['spentLast'] = true;
            $results[] = $enemy['name'] . " · Pressione · Volontà $before → $after";
        }
    }
    return $results;
}

function pokelar_battle_ground_immune(array $pokemon): bool
{
    $immunity = null;
    return pokelar_battle_attack_effect(['type'=>'ground','category'=>'physical'],$pokemon,[],$immunity) === null;
}

function pokelar_battle_apply_terrain_conditions(PDO $pdo, array &$state): void
{
    $terrain = pokelar_battle_terrain_type($state);
    if (!in_array($terrain,['electric','fairy'],true)) return;
    foreach ($state['participants'] as $participant) {
        if (empty($participant['active']) || empty($participant['pokemonId'])) continue;
        $pokemon = pokelar_admin_fetch_single_pokemon($pdo,$participant['pokemonId']);
        if (!$pokemon || $pokemon['hpCurrent'] <= 0 ||
            pokelar_battle_has_ability($pokemon,'levitate','levitazione')) continue;
        $pokemon = pokelar_battle_combat_type($state,$participant['key'],$pokemon);
        if ($terrain === 'electric' && pokelar_battle_ground_immune($pokemon)) continue;
        $labels = pokelar_battle_statuses($pokemon['statusCondition']);
        $remaining = array_filter($labels,static function (string $label) use ($terrain): bool {
            $kind = pokelar_battle_status_key($label);
            return $terrain === 'electric' ? $kind !== 'sleep' : !isset(POKELAR_BATTLE_CONDITIONS[$kind]);
        });
        if ($remaining !== $labels) pokelar_battle_apply_status($pdo,$state,$participant['key'],$pokemon,implode(', ',$remaining));
    }
}

function pokelar_battle_reaction_with_ability(array $rules, array $move, array $pokemon): array
{
    $support = pokelar_battle_is_support($move);
    if ($support && pokelar_battle_has_ability($pokemon,'mycelium-might','micoforza')) {
        $rules['reaction'] = 'Reazione tardiva 1';
        return $rules;
    }
    if (($support && pokelar_battle_has_ability($pokemon,'prankster','burla')) ||
        (pokelar_type_key((string) ($move['type'] ?? '')) === 'flying' && pokelar_battle_has_ability($pokemon,'gale-wings','aliraffica')) ||
        ($support && pokelar_battle_has_ability($pokemon,'triage','primacura') &&
            pokelar_battle_has_move_property($rules,'cura-base','guarigione-degli-stati','guarisce-stato','basic-heal','status-heal'))) {
        $rules['reaction'] = 'Reazione 1';
    }
    return $rules;
}

function pokelar_battle_round_ability_order(PDO $pdo, array &$state): void
{
    foreach ($state['participants'] as &$participant) {
        unset($participant['abilityInitiative']);
        if (empty($participant['active']) || empty($participant['pokemonId'])) continue;
        $pokemon = pokelar_admin_fetch_single_pokemon($pdo,$participant['pokemonId']);
        if (($pokemon['hpCurrent'] ?? 0) <= 0) continue;
        if (pokelar_battle_has_ability($pokemon,'quick-draw','colpolesto') &&
            in_array(6,pokelar_battle_opportunity(3,[],[],false,false),true)) $participant['abilityInitiative'] = 1;
    }
    unset($participant);
}

function pokelar_battle_cannot_switch(PDO $pdo, array $state, array $participant): ?string
{
    if (empty($participant['pokemonId'])) return null;
    $pokemon = pokelar_admin_fetch_single_pokemon($pdo,$participant['pokemonId']);
    if (($pokemon['hpCurrent'] ?? 0) <= 0 || pokelar_battle_has_ability($pokemon,'run-away','fugafacile')) return null;
    $pokemon = pokelar_battle_combat_type($state,$participant['key'],$pokemon);
    foreach ($state['participants'] as $member) {
        if (empty($member['active']) || empty($member['pokemonId']) || $member['key'] === $participant['key']) continue;
        $other = pokelar_admin_fetch_single_pokemon($pdo,$member['pokemonId']);
        if (($other['hpCurrent'] ?? 0) <= 0) continue;
        if (pokelar_battle_has_type($pokemon,'steel') && pokelar_battle_has_ability($other,'magnet-pull','magnetismo')) return 'Magnetismo';
        if (!pokelar_battle_has_type($pokemon,'ghost') && !pokelar_battle_has_ability($pokemon,'shadow-tag','pedinombra') &&
            pokelar_battle_has_ability($other,'shadow-tag','pedinombra')) return 'Pedinombra';
        if ($member['team'] !== $participant['team'] && !pokelar_battle_ground_immune($pokemon) &&
            pokelar_battle_has_ability($other,'arena-trap','trappoarena')) return 'Trappoarena';
    }
    return null;
}

function pokelar_battle_damage_base(array $state, array $move, array $rules, array $attacker): ?int
{
    $formula = $move['damageFormula'] ?? null;
    $power = $rules['power'] ?? null;
    if (pokelar_battle_terrain_type($state) === 'fairy' && pokelar_type_key((string) ($move['type'] ?? '')) === 'dragon' &&
        !pokelar_battle_has_ability($attacker,'levitate','levitazione') && is_numeric($power) && $formula) {
        $formula = preg_replace('/(\+\s*)'.preg_quote((string) $power,'/').'(?!\d)/u','${1}0',$formula,1);
        $power = 0;
    }
    return pokelar_battle_formula_pool($formula,$attacker,$power);
}

function pokelar_battle_absorbs_damage(?string $ability): bool
{
    return in_array($ability,['Assorbacqua','Assorbivolt','Pellearsa','Mangiaterra'],true);
}
