<?php
declare(strict_types=1);

function pokelar_battle_effective_move(array $state, array $move, array $rules, array $attacker = []): array
{
    if (($rules['slug'] ?? '') === 'weather-ball') {
        $move['type'] = match (pokelar_battle_weather($state,$attacker)) {
            'sole-cocente','desertico'=>'fire', 'pioggia','temporale'=>'water', 'bufera','grandine','neve'=>'ice',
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
        pokelar_battle_has_ability($attacker,'scrappy','nervisaldi','mind-s-eye','occhio-interiore') && pokelar_battle_has_type($target,'ghost')) {
        if (pokelar_battle_has_ability($attacker,'mind-s-eye','occhio-interiore')) {
            $modifier = 0;
        } else {
            $types = preg_split('/[\s\/,;|]+/u',(string) $target['types'],-1,PREG_SPLIT_NO_EMPTY);
            $other = array_filter($types,static fn(string $name): bool => pokelar_type_key($name) !== 'ghost');
            $modifier = pokelar_type_modifier($type,implode('/',$other),$target['battleProfile']['typeOverrides'] ?? []);
        }
    }
    if ($modifier === null && $type === 'poison' && pokelar_battle_has_ability($attacker,'corrosion','corrosione')) $modifier = 0;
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
        ((int) ltrim((string) ($target['dexNumber'] ?? ''),'#') === 1024 ||
            str_starts_with(pokelar_slug((string) ($target['species'] ?? '')),'terapagos'))) return -1;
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
    if (($rules['slug'] ?? '') === 'weather-ball' && pokelar_battle_weather($state,$attacker) !== '') $dice['pallaClima'] = 2;
    if (!empty($activeEffects['flashFire']) && pokelar_battle_has_ability($attacker,'flash-fire','fuocardore') &&
        pokelar_type_key((string) ($move['type'] ?? '')) === 'fire') {
        $dice['fuocardore'] = 1;
    }
    if (!empty($activeEffects['helpDamage'])) $dice['altruismo'] = 2;
    $boost = pokelar_battle_low_hp_ability($attacker,$move);
    if ($boost && $attacker['hpCurrent'] * 2 <= $attacker['hpMax']) $dice[$boost] = 2;
    if (!pokelar_battle_is_support($move)) {
        $allied = $attacker['alliedAbilities'] ?? [];
        $present = $attacker['fieldAbilities'] ?? [];
        $type = pokelar_type_key((string) ($move['type'] ?? ''));
        $aura = match ($type) {
            'fairy'=>['fairy-aura','aurafolletto','Aurafolletto'],
            'dark'=>['dark-aura','auratetra','Auratetra'],
            default=>null,
        };
        if ($aura) {
            [$slug,$italian,$label] = $aura;
            $hasAura = pokelar_battle_has_ability($attacker,$slug,$italian);
            if ($hasAura || isset($present[$slug]) || isset($present[$italian])) {
                $reverse = $hasAura && (isset($present['aura-break']) || isset($present['frangiaura']) ||
                    pokelar_battle_has_ability($attacker,'aura-break','frangiaura'));
                $dice[$label] = $reverse ? -2 : 2;
            }
        }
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
    if (in_array($slug,['follow-me','rage-powder'],true)) {
        $state['combatEffects'][$source['key']]['redirect'] = ['round'=>$state['round'],'slug'=>$slug];
        return $rules['name_it'] . ' · deviazione attiva per il round';
    }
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
    if (!empty($state['terrainSuppressed']) && in_array($slug,['reflect','light-screen','spikes','toxic-spikes','trick-room'],true)) {
        return 'Zeroformazione · effetto sul campo annullato';
    }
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
    if ($weather !== null && pokelar_battle_set_weather($state,$weather,4,null)) {
        return $weather . ' · 4 round';
    }
    if (in_array($slug,['spikes','toxic-spikes'],true)) {
        $key = $slug . ':' . $target['team'];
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
        $pokemon = pokelar_battle_card($pdo,$state,$entry['pokemonId']);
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
    $eyes = pokelar_battle_printed_accuracy_penalty($state,$rules,$pokemon) > 0 &&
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
    $defender = pokelar_battle_card($pdo,$state,$target['pokemonId']);
    if (!$defender || !pokelar_battle_has_ability($defender,'synchronize','sincronismo')) return false;
    $attacker = pokelar_battle_card($pdo,$state,$source['pokemonId']);
    $kind = pokelar_battle_status_key($effect['condition']);
    if (($attacker['hpCurrent'] ?? 0) <= 0 || !isset(POKELAR_BATTLE_CONDITIONS[$kind])) return false;
    $attacker = pokelar_battle_combat_type($state,$source['key'],$attacker);
    if (pokelar_battle_new_condition_blocked($state,$attacker,$kind)) return false;
    $labels = pokelar_battle_statuses($attacker['statusCondition']);
    if (in_array($kind,array_map('pokelar_battle_status_key',$labels),true) ||
        ($kind === 'flinch' && ($state['flinchRound'][$source['key']] ?? null) === $state['round'])) return false;
    $move = $state['lastMove'][$source['key']] ?? null;
    if ($kind === 'disable' && (!$move || !array_filter($attacker['moves'] ?? [],static fn(array $candidate): bool =>
        $candidate['id'] === $move && $candidate['isLearned']))) return false;
    pokelar_battle_edit_condition($pdo,$state,$source,['condition'=>$kind,'loved'=>$target['key'],'moveId'=>$move],'Sincronismo');
    return true;
}

function pokelar_battle_entry_hazards(PDO $pdo, array &$state, array $previousParticipants): array
{
    $messages = [];
    foreach ($state['participants'] as $key => $entry) {
        if (empty($entry['active']) || empty($entry['pokemonId']) || !empty($previousParticipants[$key]['active']) ||
            (!isset($state['effects']['spikes:' . $entry['team']]) && !isset($state['effects']['toxic-spikes:' . $entry['team']]))) continue;
        $pokemon = pokelar_battle_card($pdo,$state,$entry['pokemonId']);
        if (!$pokemon || $pokemon['hpCurrent'] <= 0) continue;
        if (pokelar_battle_ground_immune($pokemon)) continue;
        if (isset($state['effects']['spikes:' . $entry['team']]) &&
            !pokelar_battle_has_ability($pokemon,'wonder-guard','magidifesa','magic-guard','magicscudo')) {
            $applied = pokelar_battle_apply_hp($pdo,$entry['pokemonId'],-1);
            $messages[] = $entry['name'] . ' · Punte · PS ' . $applied['before'] . ' → ' . $applied['after'];
            if ($applied['after'] === 0) continue;
        }
        if (isset($state['effects']['toxic-spikes:' . $entry['team']])) {
            $kind = in_array(6,pokelar_battle_opportunity(1,[],$pokemon,true,true),true) ? 'toxic' : 'poison';
            if (!pokelar_battle_new_condition_blocked($state,$pokemon,$kind) &&
                !pokelar_battle_team_protected($pdo,$state,$entry,'pastel-veil','pastelvelo','flower-veil','fiorvelo')) {
                $change = pokelar_battle_edit_condition($pdo,$state,$entry,['condition'=>$kind],'Fielepunte');
                $messages[] = $entry['name'] . ' · ' . $change['label'];
            }
        }
    }
    return $messages;
}

function pokelar_battle_set_weather(array &$state, string $weather, ?int $rounds, ?string $owner): bool
{
    if (!empty($state['airLock']) || !empty($state['terrainSuppressed'])) return false;
    $current = pokelar_battle_weather($state);
    $next = pokelar_slug($weather);
    $extreme = ['temporale','desertico','vento-misterioso'];
    if ($current !== $next && ($current === 'vento-misterioso' ||
        (in_array($current,$extreme,true) && !in_array($next,$extreme,true)))) return false;
    foreach ($state['effects'] ?? [] as $key => $effect) {
        if ($effect['kind'] === 'Meteo') unset($state['effects'][$key]);
    }
    $key = 'managed-weather';
    $state['effects'][$key] = ['key'=>$key,'kind'=>'Meteo','name'=>$weather,'rounds'=>$rounds,
        'team'=>'','secret'=>false,'owner'=>$owner];
    return true;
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
    if ($state['airLock'] || !empty($state['terrainSuppressed']) || (!$entrants && ($owner === null || $ownerActive))) return [];
    $candidates = [];
    foreach ($state['participants'] as $key => $entry) {
        if (empty($entry['active']) || empty($entry['pokemonId'])) continue;
        $pokemon = pokelar_battle_card($pdo,$state,$entry['pokemonId']);
        if (!$pokemon || $pokemon['hpCurrent'] <= 0) continue;
        $weather = match (true) {
            pokelar_battle_has_ability($pokemon,'delta-stream','flusso-delta')=>'Vento Misterioso',
            pokelar_battle_has_ability($pokemon,'primordial-sea','mare-primordiale')=>'Temporale',
            pokelar_battle_has_ability($pokemon,'desolate-land','terra-estrema')=>'Desertico',
            pokelar_battle_has_ability($pokemon,'drizzle','piovischio')=>'Pioggia',
            pokelar_battle_has_ability($pokemon,'drought','siccita')=>'Sole Cocente',
            pokelar_battle_has_ability($pokemon,'sand-stream','sabbiafiume')=>'Tempesta di Sabbia',
            pokelar_battle_has_ability($pokemon,'snow-warning','scendineve')=>($state['combatEffects'][$key]['snowChoice'] ?? 'Neve'),
            default=>null,
        };
        if ($weather !== null) $candidates[$key] = ['weather'=>$weather,'pool'=>$pokemon['willMax'],'name'=>$entry['name']];
    }
    if (!$candidates || (!$owner && !array_intersect($entrants,array_keys($candidates))) ||
        ($ownerActive && !array_intersect($entrants,array_keys($candidates)))) return [];
    $mysterious = array_filter($candidates,static fn(array $candidate): bool => $candidate['weather'] === 'Vento Misterioso');
    $extreme = array_filter($candidates,static fn(array $candidate): bool => in_array($candidate['weather'],['Temporale','Desertico'],true));
    $candidates = $mysterious ?: ($extreme ?: $candidates);
    $results = [];
    $winner = $ownerActive && isset($candidates[$owner]) ? $owner : array_key_first($candidates);
    foreach ($candidates as $key=>$candidate) {
        if ($candidate['pool'] > $candidates[$winner]['pool']) $winner = $key;
    }
    $selected = $candidates[$winner];
    if (!pokelar_battle_set_weather($state,$selected['weather'],null,$winner)) return [];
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
        ['silicoforza',1,pokelar_battle_weather($state,$attacker) === 'tempesta-di-sabbia' && in_array($type,['ground','steel','rock'],true),'sand-force'],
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
    $weather = pokelar_battle_weather($state,$pokemon);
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
    if (pokelar_battle_has_ability($pokemon,'embody-aspect','albergamemorie')) {
        $mask = pokelar_slug((string) ($pokemon['heldItemName'] ?? ''));
        $stat = match ($mask) {
            'maschera-turchese','maschera-del-pozzo','maschera-pozzo','teal-mask','wellspring-mask'=>'dex',
            'maschera-del-focolare','maschera-focolare','maschera-delle-fondamenta','maschera-fondamenta',
            'hearthflame-mask','cornerstone-mask'=>'str',
            default=>null,
        };
        if ($stat) $deltas[$stat] = max(2,$deltas[$stat] ?? 0);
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
    array $move, array $applied, int $critical, ?string $immunity, array $rules, bool $rollContact = false): array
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
        if ($contact && !pokelar_battle_has_ability($attacker,'magic-guard','magicscudo','wonder-guard','magidifesa')) {
            $contactAbility = pokelar_battle_contact_damage_ability($move,$rules,$attacker,$target);
            if ($contactAbility) {
                $damage = $rollContact ? pokelar_battle_roll(['mode'=>'digital','pool'=>2,'formula'=>$contactAbility])['successes'] : 1;
                if ($damage) pokelar_battle_apply_hp($pdo,$source['pokemonId'],-$damage);
                $messages[] = $contactAbility . ' · ' . $damage . ' danni';
            }
        }
        if ($contact && $enemy) {
            $abilityChanged = pokelar_battle_contact_ability($state,$source,$victim,$attacker,$target);
            if ($abilityChanged) $messages[] = $abilityChanged;
        }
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
        if ($contact && empty($state['terrainSuppressed']) && pokelar_battle_has_ability($target,'toxic-debris','mantossina')) {
            $key = 'toxic-spikes:' . $source['team'];
            $state['effects'][$key] = ['key'=>$key,'kind'=>'Pericolo','name'=>'Fielepunte','rounds'=>null,
                'team'=>$source['team'],'secret'=>false];
            $messages[] = 'Mantossina';
        }
        if ($contact && pokelar_battle_has_ability($target,'perish-body','ultimotocco')) {
            $state['combatEffects'][$source['key']]['perishBodyRound'] ??= $state['round'] + 2;
            $messages[] = 'Ultimotocco';
        }
        if ($contact && pokelar_battle_has_ability($target,'cotton-down','lanugine')) {
            foreach ($state['participants'] as $member) {
                if (empty($member['active']) || empty($member['pokemonId']) || $member['key'] === $victim['key']) continue;
                $card = pokelar_battle_card($pdo,$state,$member['pokemonId']);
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
        if ($contact && pokelar_battle_weather($state) !== 'tempesta-di-sabbia' &&
            pokelar_battle_has_ability($target,'sand-spit','sputasabbia') && pokelar_battle_set_weather($state,'Tempesta di Sabbia',4,null)) {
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
        $fresh = pokelar_battle_card($pdo,$state,$source['pokemonId']);
        if (($fresh['hpCurrent'] ?? 0) > 0 && !pokelar_battle_new_condition_blocked($state,$fresh,'disable')) {
            $change = pokelar_battle_edit_condition($pdo,$state,$source,
                ['condition'=>'disable','moveId'=>$move['id'],'retainDisabledMoves'=>true],'Corpofunesto',$victim['key']);
            $state['combatEffects'][$victim['key']]['cursedMoves'][] = $move['id'];
            $messages[] = $change['label'];
        }
    }
    if ($enemy && $lost && $applied['after'] === 0) {
        if (pokelar_battle_has_ability($attacker,'beast-boost','ultraboost')) {
            $live = pokelar_battle_live_pokemon($pdo,$state,$source,$attacker);
            $stats = array_intersect_key($live['stats'] ?? [],array_flip(['str','dex','vit','spe','ins']));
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

function pokelar_battle_printed_accuracy_penalty(array $state, array $rules, array $pokemon = []): int
{
    $weather = pokelar_battle_weather($state,$pokemon);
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
        $card = pokelar_battle_card($pdo,$state,$target['pokemonId']) ?? [];
        if ($source['team'] !== $target['team'] &&
            pokelar_battle_has_ability($card,'dazzling','corposgargiante','queenly-majesty','regalita')) {
            throw new DomainException('Il bersaglio è protetto dalle mosse con Reazione.');
        }
        if (!$offensive) continue;
        foreach ($state['participants'] as $member) {
            if (empty($member['active']) || empty($member['pokemonId']) || $member['team'] !== $target['team']) continue;
            $protector = $member['key'] === $key ? $card : (pokelar_battle_card($pdo,$state,$member['pokemonId']) ?? []);
            if (($protector['hpCurrent'] ?? 0) > 0 && pokelar_battle_has_ability($protector,'armor-tail','codarmatura')) {
                throw new DomainException('Codarmatura protegge il bersaglio dalle mosse offensive con Reazione.');
            }
        }
    }
}

function pokelar_battle_redirect_targets(PDO $pdo, array $state, array $source, array $move, array $rules, array $targets, array $attacker = []): array
{
    if (pokelar_battle_has_ability($attacker,'propeller-tail','elicopinna','stalwart','volonta-di-ferro')) return $targets;
    if (count($targets) !== 1 || !in_array(pokelar_slug((string) ($rules['target'] ?? '')),['un-bersaglio','single-target'],true)) return $targets;
    $type = pokelar_type_key((string) ($move['type'] ?? ''));
    $ability = match ($type) {
        'electric'=>['lightning-rod','parafulmine'],
        'water'=>['storm-drain','acquascolo'],
        default=>null,
    };
    $redirect = [];
    foreach ($state['participants'] as $key=>$member) {
        if ($key === $source['key'] || empty($member['active']) || empty($member['pokemonId'])) continue;
        $card = pokelar_battle_card($pdo,$state,$member['pokemonId']);
        if (!$card || $card['hpCurrent'] <= 0) continue;
        $redirectEffect = $state['combatEffects'][$key]['redirect'] ?? [];
        $attracts = $member['team'] !== $source['team'] && ($redirectEffect['round'] ?? null) === $state['round'] &&
            (($redirectEffect['slug'] ?? '') === 'follow-me' || (!pokelar_battle_is_support($move) && !pokelar_battle_has_type($attacker,'grass')));
        if ($attracts || ($ability && pokelar_battle_has_ability($card,...$ability))) $redirect[] = $key;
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
    foreach (pokelar_battle_roster_abilities($pdo,$state,$state['participants']) as $slugs) {
        if (array_intersect($abilities,$slugs)) return true;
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
    if ($dice > 0 && !in_array(6,pokelar_battle_opportunity($dice,[],$card,$origin['team'] !== $recipient['team'],false),true)) return false;
    $kind = $conditions[array_rand($conditions)];
    $pokemon = pokelar_battle_card($pdo,$state,$recipient['pokemonId']);
    if ($pokemon) $pokemon = pokelar_battle_combat_type($state,$recipient['key'],$pokemon);
    if (($pokemon['hpCurrent'] ?? 0) <= 0 || pokelar_battle_new_condition_blocked($state,$pokemon,$kind) ||
        pokelar_battle_ally_status_blocked($pdo,$state,$recipient,$origin,$kind) ||
        ($kind === 'flinch' && ($state['flinchRound'][$recipient['key']] ?? null) === $state['round']) ||
        ($kind === 'majorBurn' && pokelar_battle_weather($state) === 'pioggia')) return false;
    pokelar_battle_edit_condition($pdo,$state,$recipient,['condition'=>$kind,'loved'=>$origin['key']],$label,$origin['key']);
    return true;
}

function pokelar_battle_set_terrain(array &$state, string $name, ?int $rounds, string $team = '', ?string $owner = null): void
{
    if (!empty($state['terrainSuppressed'])) return;
    foreach ($state['effects'] ?? [] as $key=>$effect) {
        if (($effect['kind'] ?? '') === 'Terreno') unset($state['effects'][$key]);
    }
    $state['effects']['managed-terrain'] = ['key'=>'managed-terrain','kind'=>'Terreno','name'=>$name,
        'rounds'=>$rounds,'team'=>$team,'secret'=>false,'owner'=>$owner];
}

function pokelar_battle_entry_abilities(PDO $pdo, array &$state, array $previousParticipants): array
{
    $results = [];
    $roster = pokelar_battle_roster_abilities($pdo,$state,$state['participants']);
    $intimidators = [];
    foreach ($roster as $key=>$slugs) {
        if (array_intersect(['intimidate','prepotenza'],$slugs)) $intimidators[$state['participants'][$key]['team']] = true;
    }
    $terrainOwner = $state['effects']['managed-terrain']['owner'] ?? null;
    $bestWill = $terrainOwner && isset($state['participants'][$terrainOwner]) ?
        (pokelar_battle_vitals($pdo,$state['participants'][$terrainOwner])['willMax'] ?? -1) : -1;
    foreach ($state['participants'] as $key=>$participant) {
        if (empty($participant['active']) || empty($participant['pokemonId'])) continue;
        $pokemon = pokelar_battle_card($pdo,$state,$participant['pokemonId']);
        if (($pokemon['hpCurrent'] ?? 0) <= 0) continue;
        $record = &$state['combatEffects'][$key];
        $holding = !empty($pokemon['heldItemName']) || !empty($pokemon['heldItemId']);
        if (!$holding && !empty($record['heldItemObserved']) && pokelar_battle_has_ability($pokemon,'unburden','agiltecnica')) {
            $record['abilityStats']['unburden'] = ['dex'=>2];
        }
        $record['heldItemObserved'] = $holding;
        if (array_diff(array_keys($intimidators),[$participant['team']])) {
            if (pokelar_battle_has_ability($pokemon,'rattled','paura')) $record['abilityStats']['rattled'] = ['dex'=>1];
            if (!pokelar_battle_has_ability($pokemon,'inner-focus','forza-interiore','guard-dog','cane-da-guardia') &&
                !pokelar_battle_team_protected($pdo,$state,$participant,'flower-veil','fiorvelo') &&
                pokelar_battle_stat_change($pokemon,'str',-1,true) < 0) {
                if (pokelar_battle_has_ability($pokemon,'defiant','agonismo')) $record['defiant'] = true;
                if (pokelar_battle_has_ability($pokemon,'competitive','tenacia')) $record['competitive'] = true;
            }
        }
        unset($record);
        if (!empty($previousParticipants[$key]['active'])) continue;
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
        if (pokelar_battle_has_ability($pokemon,'trace','traccia')) {
            $candidates = [];
            foreach ($state['participants'] as $enemy) {
                if (empty($enemy['active']) || empty($enemy['pokemonId']) || $enemy['team'] === $participant['team']) continue;
                $card = pokelar_battle_card($pdo,$state,$enemy['pokemonId']);
                if (($card['hpCurrent'] ?? 0) <= 0) continue;
                $ability = pokelar_battle_copyable_ability($card);
                if ($ability) $candidates[] = $ability;
            }
            if ($candidates) {
                $state['abilityOverrides'][$participant['pokemonId']] = [$candidates[array_rand($candidates)]];
                $results[] = $participant['name'] . ' · Traccia';
            }
        }
        if (pokelar_battle_has_ability($pokemon,'anticipation','presagio')) {
            $danger = false;
            foreach ($state['participants'] as $enemy) {
                if (empty($enemy['active']) || empty($enemy['pokemonId']) || $enemy['team'] === $participant['team']) continue;
                $card = pokelar_battle_card($pdo,$state,$enemy['pokemonId']);
                if (($card['hpCurrent'] ?? 0) <= 0) continue;
                foreach ($card['moves'] ?? [] as $move) {
                    if (empty($move['isLearned']) || pokelar_battle_is_support($move)) continue;
                    $rules = pokelar_battle_move_rules($pdo,$move);
                    $immunity = null;
                    $move = pokelar_battle_effective_move($state,$move,$rules,$card);
                    $modifier = pokelar_battle_attack_effect($move,$pokemon,$card,$immunity,$rules);
                    if ($modifier !== null && ($modifier > 0 || pokelar_battle_has_move_property($rules,'letale','lethal'))) {
                        $danger = true;
                        break 2;
                    }
                }
            }
            if ($danger) $state['combatEffects'][$key]['anticipation'] = true;
        }
        $state['combatEffects'][$key]['hasEntered'] = true;
        $state['combatEffects'][$key]['enteredRound'] = $state['round'];
        if (pokelar_battle_has_ability($pokemon,'slow-start','lentoinizio','stall','rallentatore')) $state['participants'][$key]['abilityInitiative'] = -1;
        if (pokelar_battle_has_ability($pokemon,'dauntless-shield','scudo-saldo')) {
            $state['combatEffects'][$key]['abilityStats']['dauntless-shield'] = ['defense'=>2];
        }
        if (pokelar_battle_has_ability($pokemon,'intrepid-sword','spada-indomita')) {
            $state['combatEffects'][$key]['abilityStats']['intrepid-sword'] = ['str'=>2];
        }
        if (pokelar_battle_has_ability($pokemon,'curious-medicine','stranofarmaco')) {
            foreach ($state['participants'] as $ally) {
                if (empty($ally['active']) || empty($ally['pokemonId']) || $ally['team'] !== $participant['team']) continue;
                foreach (['str','dex','vit','ins','spe'] as $stat) {
                    unset($state['statEffects'][$ally['key']][$stat]);
                    foreach ($state['combatEffects'][$ally['key']]['abilityStats'] ?? [] as $slug=>$_) {
                        unset($state['combatEffects'][$ally['key']]['abilityStats'][$slug][$stat]);
                    }
                }
                unset($state['combatEffects'][$ally['key']]['defiant'],$state['combatEffects'][$ally['key']]['competitive'],
                    $state['combatEffects'][$ally['key']]['speedBoost']);
            }
        }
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
    if (pokelar_battle_has_ability($pokemon,'levitate','levitazione','earth-eater','mangiaterra')) return true;
    return pokelar_type_modifier('ground',(string) ($pokemon['types'] ?? ''),$pokemon['battleProfile']['typeOverrides'] ?? []) === null;
}

function pokelar_battle_apply_terrain_conditions(PDO $pdo, array &$state): void
{
    $terrain = pokelar_battle_terrain_type($state);
    if (!in_array($terrain,['electric','fairy'],true)) return;
    foreach ($state['participants'] as $participant) {
        if (empty($participant['active']) || empty($participant['pokemonId'])) continue;
        $pokemon = pokelar_battle_card($pdo,$state,$participant['pokemonId']);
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
            (pokelar_battle_has_move_property($rules,'cura-base','guarigione-degli-stati','guarisce-stato','basic-heal','status-heal') ||
                in_array($rules['slug'] ?? '',['aromatherapy','heal-bell','refresh','purify','jungle-healing','lunar-blessing'],true)))) {
        $rules['reaction'] = 'Reazione 1';
    }
    return $rules;
}

function pokelar_battle_round_ability_order(PDO $pdo, array &$state): void
{
    foreach ($state['participants'] as &$participant) {
        unset($participant['abilityInitiative']);
        if (empty($participant['active']) || empty($participant['pokemonId'])) continue;
        $pokemon = pokelar_battle_card($pdo,$state,$participant['pokemonId']);
        if (($pokemon['hpCurrent'] ?? 0) <= 0) continue;
        if (pokelar_battle_has_ability($pokemon,'stall','rallentatore')) {
            $participant['abilityInitiative'] = -1;
        } elseif (pokelar_battle_has_ability($pokemon,'slow-start','lentoinizio')) {
            $entered = $state['combatEffects'][$participant['key']]['enteredRound'] ?? 1;
            $participant['abilityInitiative'] = $state['round'] - $entered < 3 ? -1 : 1;
        } elseif (pokelar_battle_has_ability($pokemon,'quick-draw','colpolesto') &&
            in_array(6,pokelar_battle_opportunity(3,[],[],false,false),true)) {
            $participant['abilityInitiative'] = 1;
        }
    }
    unset($participant);
}

function pokelar_battle_cannot_switch(PDO $pdo, array $state, array $participant): ?string
{
    if (empty($participant['pokemonId'])) return null;
    $pokemon = pokelar_battle_card($pdo,$state,$participant['pokemonId']);
    if (($pokemon['hpCurrent'] ?? 0) <= 0 || pokelar_battle_has_ability($pokemon,'run-away','fugafacile')) return null;
    $pokemon = pokelar_battle_combat_type($state,$participant['key'],$pokemon);
    foreach ($state['participants'] as $member) {
        if (empty($member['active']) || empty($member['pokemonId']) || $member['key'] === $participant['key']) continue;
        $other = pokelar_battle_card($pdo,$state,$member['pokemonId']);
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

function pokelar_battle_team_protected(PDO $pdo, array $state, array $recipient, string ...$abilities): bool
{
    $allies = array_filter($state['participants'],static fn(array $member): bool => $member['team'] === $recipient['team']);
    foreach (pokelar_battle_roster_abilities($pdo,$state,$allies) as $slugs) {
        if (array_intersect($abilities,$slugs)) return true;
    }
    return false;
}

function pokelar_battle_extreme_weather_damage(PDO $pdo, array $state): array
{
    $weather = pokelar_battle_weather($state);
    [$stat,$safeType,$formula] = match ($weather) {
        'temporale'=>['vit','water','Vitalità'],
        'desertico'=>['vit','fire','Vitalità'],
        'vento-misterioso'=>['dex','flying','Destrezza'],
        default=>[null,null,null],
    };
    if (!$stat) return [];
    $events = [];
    foreach ($state['participants'] as $participant) {
        if (empty($participant['active'])) continue;
        if (empty($participant['pokemonId'])) {
            if (empty($participant['inArena']) || empty($participant['trainerId'])) continue;
            $trainer = pokelar_battle_vitals($pdo,$participant,true);
            if (($trainer['hpCurrent'] ?? 0) <= 0) continue;
            $traits = pokelar_battle_trainer_traits($pdo,(int) $participant['trainerId']);
            $pool = $traits['attributes'][$stat] ?? 0;
            if ($pool > 4 || pokelar_battle_roll(['mode'=>'digital','pool'=>max(0,$pool),'difficulty'=>2,'formula'=>$formula])['passed']) continue;
            $hp = max(0,$trainer['hpCurrent']-2);
            $pdo->prepare('UPDATE trainers SET hp_current=? WHERE id=?')->execute([$hp,$participant['trainerId']]);
            $events[] = $participant['name'] . ' · ' . $weather . ' · PS ' . $trainer['hpCurrent'] . ' → ' . $hp;
            continue;
        }
        $pokemon = pokelar_battle_card($pdo,$state,$participant['pokemonId']);
        if (($pokemon['hpCurrent'] ?? 0) <= 0 || pokelar_battle_weather_damage_blocked($pokemon,$weather) ||
            pokelar_battle_has_ability($pokemon,'cloud-nine','antimeteo')) continue;
        $pokemon = pokelar_battle_live_pokemon($pdo,$state,$participant,$pokemon);
        if (pokelar_battle_has_type($pokemon,$safeType) || ($stat === 'dex' && pokelar_battle_has_ability($pokemon,'levitate','levitazione'))) continue;
        $pool = $pokemon['stats'][$stat] ?? 0;
        if ($pool > 4) continue;
        $roll = pokelar_battle_roll(['mode'=>'digital','pool'=>max(0,$pool),'difficulty'=>2,'formula'=>$formula]);
        if ($roll['passed']) continue;
        $damage = 2;
        if ($stat === 'vit') {
            $modifier = pokelar_type_modifier($safeType,$pokemon['types'],$pokemon['battleProfile']['typeOverrides'] ?? []);
            $damage = pokelar_damage_after_type(2,$modifier);
        }
        $impact = pokelar_battle_apply_hp($pdo,$participant['pokemonId'],-$damage);
        $events[] = $participant['name'] . ' · ' . $weather . ' · PS ' . $impact['before'] . ' → ' . $impact['after'];
    }
    return $events;
}

function pokelar_battle_ability_choices(array $state, array $participant, array $pokemon): array
{
    if (empty($participant['active']) || ($pokemon['hpCurrent'] ?? 0) <= 0) return [];
    $record = $state['combatEffects'][$participant['key']] ?? [];
    $entryRound = ($record['enteredRound'] ?? null) === $state['round'];
    $options = [];
    if (pokelar_battle_has_ability($pokemon,'no-guard','nullodifesa') && ($state['turnSequence'] ?? 0) === 0 &&
        ($record['actedRound'] ?? null) !== $state['round'] && ($record['noGuardRound'] ?? null) !== $state['round']) {
        $options['no-guard'] = ['label'=>'Nullodifesa · rinuncia alle difese del round','options'=>[]];
    }
    if ($entryRound && empty($record['abilityStats']['download']) && pokelar_battle_has_ability($pokemon,'download')) {
        $options['download'] = ['label'=>'Download','options'=>['str'=>'Forza +1','spe'=>'Speciale +1']];
    }
    if ($entryRound && empty($record['copiedAlly']) && pokelar_battle_has_ability($pokemon,'costar','coprotagonismo')) {
        $allies = [];
        foreach ($state['participants'] as $member) {
            if (empty($member['active']) || empty($member['pokemonId']) || $member['key'] === $participant['key'] ||
                $participant['team'] !== $member['team']) continue;
            $allies[$member['key']] = $member['name'];
        }
        if ($allies) $options['costar'] = ['label'=>'Coprotagonismo · copia gli aumenti','options'=>$allies];
    }
    if (empty($record['gorillaMove']) && pokelar_battle_has_ability($pokemon,'gorilla-tactics','vigorilla')) {
        $moves = array_filter($pokemon['moves'] ?? [],static fn(array $move): bool => !empty($move['isLearned']));
        if ($moves) $options['gorilla-tactics'] = ['label'=>'Vigorilla · scegli la mossa della lotta','options'=>array_column($moves,'name','id')];
    }
    if ($entryRound && !empty($participant['trainerId'])) {
        $enemies = [];
        foreach ($state['participants'] as $member) {
            if (empty($member['active']) || empty($member['pokemonId']) || $member['team'] === $participant['team']) continue;
            $enemies[$member['key']] = $member['name'];
        }
        if ($enemies && empty($record['frisk']) && pokelar_battle_has_ability($pokemon,'frisk','indagine')) {
            $options['frisk'] = ['label'=>'Indagine · rivela lo strumento all’Allenatore','options'=>$enemies];
        }
        if ($enemies && empty($record['forewarn']) && pokelar_battle_has_ability($pokemon,'forewarn','premonizione')) {
            $options['forewarn'] = ['label'=>'Premonizione · rivela la mossa più forte all’Allenatore','options'=>$enemies];
        }
    }
    if ($entryRound && empty($record['snowChoice']) && pokelar_battle_has_ability($pokemon,'snow-warning','scendineve')) {
        $options['snow-warning'] = ['label'=>'Scendineve','options'=>['snow'=>'Neve','hail'=>'Grandine']];
    }
    if (pokelar_battle_has_ability($pokemon,'multitype','multitipo') && (int) ltrim((string) ($pokemon['dexNumber'] ?? ''),'#') === 493) {
        $options['multitype'] = ['label'=>'Multitipo','options'=>array_map(static fn(array $type): string => $type['name'],pokelar_type_chart())];
    }
    return $options;
}

function pokelar_battle_choose_ability(PDO $pdo, array &$state, array $participant, array $body): array
{
    $key = $participant['key'];
    $pokemon = !empty($participant['pokemonId']) ? pokelar_battle_card($pdo,$state,$participant['pokemonId']) : null;
    $ability = is_string($body['ability'] ?? null) ? $body['ability'] : '';
    $value = is_scalar($body['choice'] ?? null) ? (string) $body['choice'] : '';
    $choice = $pokemon ? (pokelar_battle_ability_choices($state,$participant,$pokemon)[$ability] ?? null) : null;
    if (!$choice || ($choice['options'] && !isset($choice['options'][$value]))) throw new DomainException('Scelta abilità non disponibile.');
    $record = &$state['combatEffects'][$key];
    switch ($ability) {
        case 'no-guard':
            $record['noGuardRound'] = $state['round'];
            break;
        case 'download':
            $record['abilityStats']['download'] = [$value=>1];
            break;
        case 'costar':
            $ally = $state['participants'][$value];
            $card = pokelar_battle_card($pdo,$state,$ally['pokemonId']);
            if (($card['hpCurrent'] ?? 0) <= 0) throw new DomainException('L’alleato non è disponibile.');
            $positive = pokelar_battle_passive_ability_stats($state,$card);
            foreach ($state['combatEffects'][$value]['abilityStats'] ?? [] as $boost) {
                foreach ($boost as $stat=>$amount) if ($amount > 0) $positive[$stat] = max($positive[$stat] ?? 0,$amount);
            }
            foreach ($state['statEffects'][$value] ?? [] as $stat=>$directions) {
                $positive[$stat] = ($positive[$stat] ?? 0) + ($directions['up']['amount'] ?? 0);
            }
            if (!array_filter($positive,static fn(int $amount): bool => $amount > 0)) throw new DomainException('L’alleato non ha aumenti da copiare.');
            $record['abilityStats']['costar'] = array_filter($positive,static fn(int $amount): bool => $amount > 0);
            $record['copiedAlly'] = true;
            break;
        case 'gorilla-tactics':
            $record['gorillaMove'] = (int) $value;
            $record['abilityStats']['gorilla-tactics'] = ['str'=>1];
            break;
        case 'frisk':
        case 'forewarn':
            $opponent = pokelar_battle_card($pdo,$state,$state['participants'][$value]['pokemonId']);
            if (($opponent['hpCurrent'] ?? 0) <= 0) throw new DomainException('L’avversario non è disponibile.');
            $record[$ability] = true;
            if ($ability === 'frisk') {
                $label = 'Indagine · ' . ($opponent['heldItemName'] ?: 'nessuno strumento tenuto');
            } else {
                $power = -1;
                $strongest = [];
                foreach ($opponent['moves'] ?? [] as $move) {
                    if (empty($move['isLearned']) || pokelar_battle_is_support($move)) continue;
                    $rules = pokelar_battle_move_rules($pdo,$move);
                    if (!is_numeric($rules['power'] ?? null)) continue;
                    $valuePower = (int) $rules['power'];
                    if ($valuePower > $power) $strongest = [];
                    if ($valuePower >= $power) $strongest[] = $move['name'];
                    $power = max($power,$valuePower);
                }
                $label = 'Premonizione · ' . ($strongest ? implode(' / ',$strongest) : 'nessuna mossa con potenza definita');
            }
            return ['kind'=>'ability_choice','key'=>$key,'public'=>false,'trainerId'=>$participant['trainerId'],'label'=>$label];
        case 'snow-warning':
            $record['snowChoice'] = $value === 'hail' ? 'Bufera' : 'Neve';
            if (($state['effects']['managed-weather']['owner'] ?? null) === $key) {
                pokelar_battle_set_weather($state,$record['snowChoice'],null,$key);
            }
            break;
        case 'multitype':
            $record['battleType'] = $value;
            break;
    }
    return ['kind'=>'ability_choice','key'=>$key,'public'=>false,
        'label'=>$participant['name'] . ' · ' . $choice['label'] . ($value === '' ? '' : ' · ' . $choice['options'][$value])];
}

function pokelar_battle_is_close_physical(array $move, array $rules, array $attacker): bool
{
    return in_array(pokelar_slug((string) ($move['category'] ?? '')),['physical','fisico','fisica'],true) &&
        !pokelar_battle_has_move_property($rules,'a-distanza','ranged') &&
        !pokelar_battle_has_ability($attacker,'long-reach','distacco');
}

function pokelar_battle_analytic(array $attacker, array $source, array $victim, array $move): int
{
    return (int) (!pokelar_battle_is_support($move) && isset($source['initiative'],$victim['initiative']) &&
        $source['initiative'] < $victim['initiative'] && pokelar_battle_has_ability($attacker,'analytic','ponderazione'));
}

function pokelar_battle_forced_critical(array $attacker, array $target, array $source, array $victim, array $move): int
{
    if (pokelar_battle_is_support($move) || ($source['team'] ?? null) === ($victim['team'] ?? null) ||
        !pokelar_battle_has_ability($attacker,'merciless','spietatezza') || pokelar_battle_critical_blocked($target) ||
        !array_intersect(['poison','toxic'],array_map('pokelar_battle_status_key',pokelar_battle_statuses($target['statusCondition'] ?? '')))) return 0;
    return pokelar_battle_has_ability($attacker,'sniper','cecchino') ? 3 : 2;
}

function pokelar_battle_damage_order_defense(PDO $pdo, array $state, array $source, array $victim, array $move, array $rules,
    array $attacker, array $target, int $critical): int
{
    $live = pokelar_battle_live_pokemon($pdo,$state,$victim,$target);
    $defense = pokelar_battle_damage_defense($state,$move,$rules,$live,$attacker)['defense'];
    $defense -= pokelar_battle_analytic($attacker,$source,$victim,$move);
    if (pokelar_battle_critical_blocked($target) || pokelar_battle_infatuated($state,$source['key'] ?? '',$victim['key'])) {
        return $defense + $critical;
    }
    return $defense - max(0,pokelar_battle_forced_critical($attacker,$target,$source,$victim,$move)-$critical);
}

function pokelar_battle_card(PDO $pdo, array $state, int $id): ?array
{
    $pokemon = pokelar_admin_fetch_single_pokemon($pdo,$id);
    if (!$pokemon) return null;
    if (isset($state['abilityOverrides'][$id])) $pokemon['abilities'] = $state['abilityOverrides'][$id];
    if (!empty($state['gasTeams'])) {
        foreach ($state['participants'] as $member) {
            if (($member['pokemonId'] ?? null) !== $id || empty($member['active'])) continue;
            $otherTeams = array_diff($state['gasTeams'],[$member['team']]);
            if ($otherTeams && !pokelar_battle_has_ability($pokemon,'multitype','multitipo')) {
                $pokemon['abilitiesSuppressed'] = true;
                $pokemon['abilities'] = array_map(static fn(array $ability): array =>
                    array_replace($ability,['isActive'=>false]),$pokemon['abilities'] ?? []);
            }
            break;
        }
    }
    return $pokemon;
}

function pokelar_battle_sync_gas(PDO $pdo, array &$state): void
{
    $state['gasTeams'] = [];
    $teams = [];
    foreach (pokelar_battle_roster_abilities($pdo,$state,$state['participants'] ?? []) as $key=>$slugs) {
        if (array_intersect(['neutralizing-gas','gas-reagente'],$slugs)) $teams[] = $state['participants'][$key]['team'];
    }
    $state['gasTeams'] = array_values(array_unique($teams));
}

function pokelar_battle_copyable_ability(array $pokemon): ?array
{
    foreach ($pokemon['abilities'] ?? [] as $ability) {
        if (empty($ability['isActive']) || in_array(pokelar_slug((string) ($ability['type'] ?? '')),['unica','unique'],true)) continue;
        if (pokelar_battle_has_ability(['abilities'=>[$ability]],'multitype','multitipo')) continue;
        return $ability;
    }
    return null;
}

function pokelar_battle_contact_ability(array &$state, array $source, array $victim, array $attacker, array $target): ?string
{
    $used = pokelar_battle_copyable_ability($attacker);
    $received = pokelar_battle_copyable_ability($target);
    if (!$used || !$received) return null;
    if (pokelar_battle_has_ability($attacker,'wandering-spirit','anima-errante')) {
        $state['abilityOverrides'][$source['pokemonId']] = [$received];
        $state['abilityOverrides'][$victim['pokemonId']] = [$used];
        return 'Anima Errante';
    }
    foreach (['mummy'=>'Mummia','lingering-aroma'=>'Odore Tenace'] as $slug=>$label) {
        if (pokelar_battle_has_ability($attacker,$slug,pokelar_slug($label))) {
            $state['abilityOverrides'][$victim['pokemonId']] = [$used];
            return $label;
        }
        if (pokelar_battle_has_ability($target,$slug,pokelar_slug($label))) {
            $state['abilityOverrides'][$source['pokemonId']] = [$received];
            return $label;
        }
    }
    return null;
}

function pokelar_battle_ally_status_blocked(PDO $pdo, array $state, array $recipient, array $source, string $kind): bool
{
    if ($kind === 'sleep' && pokelar_battle_team_protected($pdo,$state,$recipient,'sweet-veil','dolcevelo')) return true;
    if (in_array($kind,['poison','toxic'],true) && pokelar_battle_team_protected($pdo,$state,$recipient,'pastel-veil','pastelvelo')) return true;
    if ($kind === 'attraction' && pokelar_battle_team_protected($pdo,$state,$recipient,'aroma-veil','aromavelo')) return true;
    return $source['team'] !== $recipient['team'] && (POKELAR_BATTLE_CONDITIONS[$kind][1] ?? 'volatile') !== 'volatile' &&
        pokelar_battle_team_protected($pdo,$state,$recipient,'flower-veil','fiorvelo');
}

function pokelar_battle_roster_abilities(PDO $pdo, array $state, array $members): array
{
    $active = [];
    foreach ($members as $member) {
        if (!empty($member['pokemonId']) && !empty($member['active'])) $active[$member['pokemonId']] = $member;
    }
    if (!$active) return [];
    $params = implode(',',array_fill(0,count($active),'?'));
    $query = $pdo->prepare("SELECT tp.id,a.slug,a.name_en,a.name_it,pa.ability_name
        FROM trainer_pokemon tp LEFT JOIN trainer_pokemon_abilities pa ON pa.trainer_pokemon_id=tp.id AND pa.is_active=1
        LEFT JOIN abilities a ON a.id=pa.ability_id WHERE tp.hp_current>0 AND tp.id IN ($params)");
    $query->execute(array_keys($active));
    $result = [];
    foreach ($query as $row) {
        $id = (int) $row['id'];
        $member = $active[$id];
        $custom = $state['abilityOverrides'][$id] ?? null;
        $names = [$row['slug'],$row['name_en'],$row['name_it'],$row['ability_name']];
        if ($custom !== null) {
            $names = [];
            foreach ($custom as $ability) {
                if (!empty($ability['isActive'])) $names = [...$names,$ability['nameEn'] ?? null,$ability['name'] ?? null,$ability['catalogName'] ?? null];
            }
        }
        $key = $member['key'];
        $result[$key] = array_values(array_unique([...($result[$key] ?? []),...array_filter(array_map('pokelar_slug',array_filter($names)))]));
    }
    foreach ($result as $key=>$slugs) {
        $member = $state['participants'][$key];
        if (array_diff($state['gasTeams'] ?? [],[$member['team']]) && !array_intersect(['multitype','multitipo'],$slugs)) unset($result[$key]);
    }
    return $result;
}

function pokelar_battle_contact_damage_ability(array $move, array $rules, array $attacker, array $target): ?string
{
    if (!pokelar_battle_is_close_physical($move,$rules,$attacker)) return null;
    if (pokelar_battle_has_ability($target,'rough-skin','cartavetro')) return 'Cartavetro';
    if (pokelar_battle_has_ability($target,'iron-barbs','spineferrate')) return 'Spineferrate';
    return null;
}

function pokelar_battle_target_accuracy(array $action, string $target): int
{
    $successes = pokelar_battle_effective_successes($action['roll']);
    if (count($action['originalTargets'] ?? $action['targets']) <= 1) return $successes;
    return max(0,$successes-($action['move']['targetAccuracyPenalties'][$target] ?? 0));
}

function pokelar_battle_is_night(array $state): bool
{
    foreach ($state['effects'] ?? [] as $effect) {
        if (in_array(pokelar_slug((string) ($effect['name'] ?? '')),['notte','night'],true)) return true;
    }
    return false;
}

function pokelar_battle_stakeout(array $state, array $source, array $victim, array $attacker): bool
{
    if ($source['team'] === $victim['team'] || !pokelar_battle_has_ability($attacker,'stakeout','sorveglianza')) return false;
    $version = $state['combatEffects'][$victim['key']]['switchGeneration'] ?? 0;
    $used = $state['combatEffects'][$source['key']]['stakeoutUsed'][$victim['key']] ?? 0;
    return $version > $used;
}

function pokelar_battle_target_defense_options(array $move, string $target, array $options): array
{
    return in_array($target,$move['abilityCannotEvadeTargets'] ?? [],true) ?
        array_values(array_diff($options,['evade'])) : $options;
}

function pokelar_battle_sync_teraform_zero(PDO $pdo, array &$state): bool
{
    $state['terrainSuppressed'] = false;
    foreach (pokelar_battle_roster_abilities($pdo,$state,$state['participants']) as $key=>$abilities) {
        if (!array_intersect(['teraform-zero','zeroformazione'],$abilities)) continue;
        $pokemon = pokelar_battle_card($pdo,$state,$state['participants'][$key]['pokemonId']);
        if ((int) ltrim((string) ($pokemon['dexNumber'] ?? ''),'#') !== 1024) continue;
        $state['terrainSuppressed'] = true;
        break;
    }
    if (!$state['terrainSuppressed'] || empty($state['effects'])) return false;
    $state['effects'] = [];
    return true;
}

function pokelar_battle_defeatist_stats(array $pokemon): array
{
    foreach (['str','spe'] as $stat) {
        if (!isset($pokemon['stats'][$stat])) continue;
        $before = $pokemon['stats'][$stat];
        $pokemon['stats'][$stat] = max(1,$before-2);
        $clash = $stat === 'str' ? 'physicalClash' : 'specialClash';
        if (isset($pokemon['derived'][$clash])) $pokemon['derived'][$clash] = max(0,$pokemon['derived'][$clash]+$pokemon['stats'][$stat]-$before);
    }
    return $pokemon;
}

function pokelar_battle_draw_in_boost(array &$state, array $victim, array $pokemon, array $move): ?string
{
    if (($pokemon['hpCurrent'] ?? 0) <= 0) return null;
    [$ability,$alias,$label] = match (pokelar_type_key((string) ($move['type'] ?? ''))) {
        'electric'=>['lightning-rod','parafulmine','Parafulmine'],
        'water'=>['storm-drain','acquascolo','Acquascolo'],
        default=>[null,null,null],
    };
    if (!$ability || !pokelar_battle_has_ability($pokemon,$ability,$alias) ||
        isset($state['combatEffects'][$victim['key']]['abilityStats'][$ability])) return null;
    $state['combatEffects'][$victim['key']]['abilityStats'][$ability] = ['spe'=>1];
    return $label;
}
