<?php
declare(strict_types=1);

function pokelar_battle_effective_move(array $state, array $move, array $rules, array $attacker = []): array
{
    if (!empty($move['typelessManeuver'])) return $move;
    $typeRule = pokelar_battle_mechanics($rules,'damageMoveType')[0]['source'] ?? null;
    if ($typeRule==='typeless') {
        $move['type']='';
        return $move;
    }
    if ($typeRule!==null) {
        $ids=array_column($state['participants'] ?? [],'key','pokemonId');
        $live=pokelar_battle_combat_type($state,$ids[$attacker['dbId'] ?? 0] ?? '',$attacker);
        $types=pokelar_battle_type_list((string)($live['types'] ?? ''));
        $move['type']=($typeRule==='secondary' ? ($types[1] ?? null) : null) ?? $types[0] ?? '';
    }
    if (pokelar_battle_v6_move($rules)==='nature-s-power') $move['type']=POKELAR_V6_ENVIRONMENTS[$move['v6Environment'] ?? ''][0] ?? $move['type'];
    foreach (pokelar_battle_mechanics($rules,'weatherAccuracy') as $weatherRule) if (in_array(pokelar_battle_weather($state,$attacker),array_map('pokelar_battle_field_weather',$weatherRule['neverMissWeather'] ?? []),true)) $move['weatherNeverMiss']=true;
    if (pokelar_battle_mechanics($rules,'terrainMoveType') && ($terrain=pokelar_battle_terrain_type($state))) $move['type']=$terrain;
    if (isset($move['naturalGiftType'])) $move['type']=$move['naturalGiftType'];
    if (($rules['slug'] ?? '')==='aura-wheel' &&
        preg_match('/panciavuota|hangry/',pokelar_slug(($attacker['formName'] ?? '').' '.($attacker['species'] ?? '')))) $move['type']='dark';
    if (($rules['slug'] ?? '') === 'weather-ball') {
        $move['type'] = match (pokelar_battle_weather($state,$attacker)) {
            'sole-cocente','desertico'=>'fire', 'pioggia','temporale'=>'water', 'bufera','grandine','neve'=>'ice',
            'tempesta-di-sabbia'=>'rock', 'vento-misterioso'=>'flying', default=>$move['type'] ?? 'normal',
        };
    }
    foreach ($attacker['_heldEffects'] ?? [] as $held) {
        if ($held['kind']==='changeMoveType' && ($rules['slug'] ?? '')===$held['moveSlug']) $move['type']=$held['moveType'];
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
    if (pokelar_battle_v6_move($rules)==='secret-power') $move['type']='normal';
    if (pokelar_battle_field_has($state,'damageTypeConversion') && !pokelar_battle_is_support($move) &&
        pokelar_type_key((string)($move['type'] ?? ''))==='normal' && pokelar_battle_v6_move($rules)!=='secret-power') $move['type']='electric';
    if (!pokelar_battle_is_support($move) && !empty($state['closeout'][$attacker['dbId'] ?? 0]['normalElectric']) &&
        pokelar_type_key((string)($move['type'] ?? ''))==='normal') $move['type']='electric';
    if (!empty($move['closeoutElectrified'])) $move['type']='electric';
    if (pokelar_battle_has_ability($attacker,'long-reach','distacco')) $move['abilityRanged'] = true;
    return $move;
}

function pokelar_battle_breaks_effects(array $pokemon): bool
{
    return pokelar_battle_has_ability($pokemon,'teravolt','turboblaze','piroturbina');
}

function pokelar_battle_attack_effect(array $move, array $target, array $attacker, ?string &$immunity, array $rules = [], bool $hostile = true, ?array &$typeTrace = null): ?int
{
    $breaker = $hostile && pokelar_battle_breaks_effects($attacker);
    if (pokelar_battle_closeout_mode($rules,'immunityBypass')==='all') return 0;
    if (!$breaker && pokelar_battle_has_move_property($rules,'sonora','sound','sound-based') &&
        pokelar_battle_has_ability($target,'soundproof','antisuono') &&
        (pokelar_battle_is_support($move) || !$hostile || !pokelar_battle_has_ability($attacker,'mold-breaker','rompiforma'))) {
        $immunity = 'Antisuono';
        return null;
    }
    if (pokelar_battle_is_support($move) || !empty($move['typelessManeuver'])) return 0;
    $type = pokelar_type_key((string) ($move['type'] ?? ''));
    $bypass = pokelar_battle_closeout_mode($rules,'immunityBypass');
    $roostGround = $type === 'ground' && (!empty($target['_battleGroundVulnerable']) || $bypass==='type');
    if ($type==='ground' && !$roostGround && !empty($target['_battleAirborne'])) {
        $immunity='Sospensione';
        return null;
    }
    if (!$roostGround && pokelar_item_held_bonus($target,'typeImmunity',$move,$rules)) { $immunity='Strumento tenuto'; return null; }
    $types=(string)($target['types'] ?? '');
    if ($type==='ground' && (!empty($target['_battleGravity']) || !empty($target['_battleGrounded']) || $bypass==='type')) {
        $types=implode('/',array_filter(preg_split('/[\s\/,;|]+/u',$types),static fn(string $name): bool=>pokelar_type_key($name)!=='flying'));
    }
    $ignoreChartImmunities = pokelar_item_held_bonus($target,'removeTypeImmunities',$move,$rules)>0;
    $modifier = pokelar_type_modifier((string) ($move['type'] ?? ''),$types,
        $target['battleProfile']['typeOverrides'] ?? [],true,$ignoreChartImmunities);
    if ($typeTrace !== null) $typeTrace = pokelar_battle_log_type_trace((string)($move['type'] ?? ''),$types,$target['battleProfile']['typeOverrides'] ?? [],$ignoreChartImmunities,$modifier);
    foreach(pokelar_battle_mechanics($rules,'ongoingDamage') as $timed) if($modifier!==null && !empty($timed['directTypeRule'])) {
        foreach($timed['directTypeRule']['types'] as $targetType) if(pokelar_battle_has_type($target,$targetType)) {$modifier=1;break;}
    }
    if (($rules['slug'] ?? '')==='flying-press') {
        $second=pokelar_type_modifier('flying',$types,$target['battleProfile']['typeOverrides'] ?? [],true,$ignoreChartImmunities);
        $modifier=$modifier===null || $second===null ? null : max(-2,min(2,$modifier+$second));
    }
    if ($modifier===null && !empty($move['closeoutIdentified']) &&
        (($type==='ghost' && array_intersect(['normal','fighting'],pokelar_battle_type_list($types))) ||
         (in_array($type,['normal','fighting'],true) && pokelar_battle_has_type($target,'ghost')))) {
        $modifier=pokelar_type_modifier($type,implode('/',array_diff(pokelar_battle_type_list($types),
            $type==='ghost' ? ['normal','fighting'] : ['ghost'])));
    }
    if ($modifier===null && $type==='psychic' && !empty($move['closeoutMiracleEye'])) {
        $modifier=pokelar_type_modifier('psychic',implode('/',array_diff(pokelar_battle_type_list($types),['dark'])));
    }
    if ($modifier === null && in_array($type,['normal','fighting'],true) &&
        pokelar_battle_has_ability($attacker,'scrappy','nervisaldi','mind-s-eye','occhio-interiore') && pokelar_battle_has_type($target,'ghost')) {
        if (pokelar_battle_has_ability($attacker,'mind-s-eye','occhio-interiore')) {
            $modifier = 0;
        } else {
            $types = preg_split('/[\s\/,;|]+/u',(string) $target['types'],-1,PREG_SPLIT_NO_EMPTY);
            $other = array_filter($types,static fn(string $name): bool => pokelar_type_key($name) !== 'ghost');
            $modifier = pokelar_type_modifier($type,implode('/',$other),$target['battleProfile']['typeOverrides'] ?? [],true,$ignoreChartImmunities);
        }
    }
    if ($modifier===null && $bypass==='type') $modifier=0;
    if ($modifier!==null && $type==='fire' && !empty($target['_battleFireWeakness'])) $modifier=max(1,$modifier);
    if ($modifier!==null && pokelar_battle_closeout_mode($rules,'closeoutHit')==='freezeDry' && pokelar_battle_has_type($target,'water')) {
        $other=array_diff(pokelar_battle_type_list($types),['water']);
        $modifier=min(2,1+(pokelar_type_modifier('ice',implode('/',$other),[],true,$ignoreChartImmunities) ?? 0));
    }
    if ($modifier!==null && pokelar_battle_closeout_mode($rules,'closeoutPool')==='superEffective') $modifier=max(1,$modifier);
    $remove=$roostGround || pokelar_item_held_bonus($target,'removeTypeImmunity',$move,$rules)>0;
    if ($remove && $modifier===null) $modifier=0;
    if ($modifier === null && $type === 'poison' && pokelar_battle_has_ability($attacker,'corrosion','corrosione')) $modifier = 0;
    if ($modifier !== null && $modifier < 0 && pokelar_battle_has_ability($attacker,'tinted-lens','lentifume')) $modifier++;
    if (pokelar_battle_has_ability($attacker,'corrosion','corrosione') && $type === 'poison') return $modifier;
    if ($breaker || ($hostile && pokelar_battle_has_ability($attacker,'mold-breaker','rompiforma'))) return $modifier ?? 0;
    if (!$remove && $type === 'ground' && pokelar_battle_has_ability($target,'levitate','levitazione')) $immunity = 'Levitazione';
    if ($type === 'fire' && pokelar_battle_has_ability($target,'flash-fire','fuocardore')) $immunity = 'Fuocardore';
    foreach ([
        'electric'=>[['Parafulmine','lightning-rod'],['Elettrorapid','motor-drive'],['Assorbivolt','volt-absorb']],
        'grass'=>[['Mangiaerba','sap-sipper']],
        'ground'=>[['Mangiaterra','earth-eater']],
        'fire'=>[['Bentostato','well-baked-body']],
        'water'=>[['Acquascolo','storm-drain'],['Idrorinforzo','water-compaction'],['Assorbacqua','water-absorb'],['Pellearsa','dry-skin']],
    ][$type] ?? [] as [$label,$slug]) {
        if ($bypass!=='type' && (!$remove || $slug==='earth-eater' && !empty($target['_battleGravity'])) && pokelar_battle_has_ability($target,$slug,pokelar_slug($label))) {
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
    if (!empty($state['terrainSuppressed'])) return 0;
    $reduction=(int)isset($state['effects'][$screen . ':' . $victim['team']]);
    foreach (pokelar_battle_field_records($state,'forceField',$victim) as $record) if (in_array($special ? 'special' : 'physical',$record['fieldRule']['categories'] ?? [],true)) $reduction=max($reduction,$record['fieldRule']['reduction']);
    return $reduction;
}

function pokelar_battle_damage_effect_dice(array $state, array $source, array $move, array $rules, array $attacker): array
{
    $dice = [];
    if (!empty($move['fieldBreakDice'])) $dice['Breccia']=$move['fieldBreakDice'];
    $activeEffects = $state['combatEffects'][$source['key'] ?? ''] ?? [];
    if (($rules['slug'] ?? '') === 'weather-ball' && pokelar_battle_weather($state,$attacker) !== '') $dice['pallaClima'] = 2;
    if (!empty($activeEffects['flashFire']) && pokelar_battle_has_ability($attacker,'flash-fire','fuocardore') &&
        pokelar_type_key((string) ($move['type'] ?? '')) === 'fire') {
        $dice['fuocardore'] = 1;
    }
    if (!empty($activeEffects['helpDamage'])) $dice['altruismo'] = 2;
    if (!empty($activeEffects['closePhysicalDice']) && pokelar_battle_is_close_physical($move,$rules,$attacker)) {
        $dice['Danzavittoria']=1;
    }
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
        if ($aura && empty($state['terrainSuppressed'])) {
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
        if ($type && $type !== 'fairy' && $type === pokelar_battle_terrain_type($state)) $dice['Terreno'] = 1;
        if (pokelar_battle_mechanics($rules,'terrainMoveType') && pokelar_battle_terrain_type($state)) $dice['Ondacampo']=2;
        if ($type === 'electric' && !empty($move['chargedAbility'])) $dice[$move['chargedAbility']] = 2;
        if ($type === 'steel' && (isset($allied['steely-spirit']) || isset($allied['spiritoferreo']) ||
            pokelar_battle_has_ability($attacker,'steely-spirit','spiritoferreo'))) $dice['Spiritoferreo'] = 1;
    }
    return $dice + ($move['abilityTypeDice'] ?? []) + pokelar_battle_damage_ability_dice($state,$move,$rules,$attacker);
}

function pokelar_battle_apply_move_effect(array &$state, array $pending, array $rules, array $source, array $target): ?string
{
    $slug = $rules['slug'] ?? '';
    if (array_filter(pokelar_battle_mechanics($rules),static fn(array $r): bool=>in_array($r['kind'],['fieldEffect','fieldRemove','fieldSwap','resetBattleModifiers','shieldProfile','substituteDecoy','leechSeed','redirectToAlly','initiativePlacement'],true))) return null;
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

function pokelar_battle_round_stat_abilities(PDO $pdo, array &$state,?string $scope=null): array
{
    $results = [];
    foreach ($state['participants'] as $entry) {
        if (empty($entry['active']) || empty($entry['pokemonId'])) continue;
        $pokemon = pokelar_battle_card($pdo,$state,$entry['pokemonId'],$scope);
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
    $eyes = pokelar_battle_printed_accuracy_penalty($state,$rules,$pokemon,false) > 0 &&
        pokelar_battle_has_ability($pokemon,'compound-eyes','insettocchi');
    $multi = preg_match('/azione-doppia|azione-tripla|azioni-successive|successive-actions/',$properties);
    return pokelar_item_held_bonus($pokemon,'accuracyDice') + pokelar_battle_accuracy_trait($state,$key,'accuracyDice') + 2 * (int) $eyes + 2 * (int) !empty($state['combatEffects'][$key]['helpAccuracy']) +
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
    if (!in_array($rules['slug'] ?? '',['protect','detect'],true) && !pokelar_battle_mechanics($rules,'shieldProfile')) return 0;
    $prior = $state['combatEffects'][$key]['shieldAttempt'] ?? [];
    if (($prior['round'] ?? null) === $state['round']) throw new DomainException('È già stata usata una mossa Scudo in questo round.');
    $streak = ($prior['round'] ?? null) === $state['round'] - 1 ? ($prior['streak'] ?? 0) + 1 : 0;
    $state['combatEffects'][$key]['shieldAttempt'] = ['round'=>$state['round'],'streak'=>$streak];
    return 2 * $streak;
}

function pokelar_battle_synchronize(PDO $pdo, array &$state, array $source, array $target, array $effect,?string $scope=null): bool
{
    if (empty($effect['applied']) || empty($source['pokemonId']) || $source['team'] === $target['team']) return false;
    if($scope!==null&&(($state['participants'][$source['key']]??null)!==$source||
        ($state['participants'][$target['key']]??null)!==$target||empty($source['active'])||empty($target['active'])))
        pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    $defender = pokelar_battle_card($pdo,$state,$target['pokemonId'],$scope);
    if($scope!==null&&!$defender)throw new DomainException('Pokémon non disponibile.',404);
    if (!$defender || !pokelar_battle_has_ability($defender,'synchronize','sincronismo')) return false;
    $attacker = $scope!==null?pokelar_battle_scoped_condition_card($pdo,$state,$source['key'],$scope):pokelar_battle_card($pdo,$state,$source['pokemonId']);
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
    pokelar_battle_edit_condition($pdo,$state,$source,['condition'=>$kind,'loved'=>$target['key'],'moveId'=>$move],'Sincronismo',null,false,$scope);
    return true;
}

function pokelar_battle_entry_hazards(PDO $pdo, array &$state, array $previousParticipants, ?callable $roller=null,?string $scope=null): array
{
    if (!empty($state['terrainSuppressed'])) return [];
    $messages=[];
    foreach ($state['participants'] as $key=>$entry) {
        $previous=$previousParticipants[$key] ?? [];
        if (empty($entry['active']) || empty($entry['pokemonId']) || !empty($previous['active']) && ($previous['pokemonId'] ?? null)===$entry['pokemonId']) continue;
        $state['combatEffects'][$key]['ingressGeneration']=($state['combatEffects'][$key]['ingressGeneration'] ?? 0)+1;
        foreach ($state['effects'] ?? [] as $id=>$record) {
            $hazard=$record['fieldRule']['hazard'] ?? (str_starts_with($id,'toxic-spikes:') ? 'toxic-spikes' : (str_starts_with($id,'spikes:') ? 'spikes' : null));
            if (!$hazard || !in_array($record['team'] ?? '',['',$entry['team']],true)) continue;
            $pokemon=pokelar_battle_card($pdo,$state,$entry['pokemonId'],$scope);
            if (($pokemon['hpCurrent'] ?? 0)<=0) break;
            if (pokelar_item_held_bonus($pokemon,'entryHazardImmunity') || $hazard!=='stealth-rock' && pokelar_battle_ground_immune($pokemon)) continue;
            if ($hazard==='toxic-spikes') {
                $faces=$roller ? $roller(1) : pokelar_battle_opportunity(1,[],$pokemon,true,true);
                $kind=in_array(6,$faces,true) ? 'toxic' : 'poison';
                if (!pokelar_battle_new_condition_blocked($state,$pokemon,$kind) && !pokelar_battle_team_protected_in_scope($pdo,$state,$entry,$scope,'pastel-veil','pastelvelo','flower-veil','fiorvelo')) {
                    $messages[]=pokelar_battle_edit_condition($pdo,$state,$entry,['condition'=>$kind],'Fielepunte',null,false,$scope)['label'];
                }
            } elseif (in_array($hazard,['sticky-web','grass-pledge'],true)) {
                pokelar_battle_apply_trait($state,$entry,$pokemon,'dex',-1,$record['name'],true);
            } elseif (!pokelar_battle_has_ability($pokemon,'magic-guard','magicscudo') && ($hazard==='stealth-rock' || !pokelar_battle_has_ability($pokemon,'wonder-guard','magidifesa'))) {
                $immunity=null;
                $effect=$hazard==='stealth-rock' ? pokelar_battle_attack_effect(['type'=>'rock','category'=>'physical'],$pokemon,[],$immunity) : 0;
                $damage=$effect===null ? 0 : max(0,1+$effect);
                $impact=pokelar_battle_apply_hp($pdo,$entry['pokemonId'],-$damage,$state,true,false,false,0,null,$scope);
                $messages[]=$entry['name'].' · '.$record['name'].' · PS '.$impact['before'].' → '.$impact['after'];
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
    if ($current===$next) return true;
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

function pokelar_battle_ability_weather(PDO $pdo, array &$state, array $previousParticipants,?string $scope=null): array
{
    $state['airLock'] = pokelar_battle_field_has_ability_in_scope($pdo,$state,$scope,'air-lock','riparo');
    $current = $state['effects']['managed-weather'] ?? [];
    $owner = $current['owner'] ?? null;
    $entrants = [];
    foreach ($state['participants'] as $key => $entry) {
        if (!empty($entry['active']) && !empty($entry['pokemonId']) && empty($previousParticipants[$key]['active'])) $entrants[] = $key;
    }
    $ownerActive = false;
    if ($owner !== null && !empty($state['participants'][$owner]['active'])) {
        $vitals = pokelar_battle_vitals($pdo,$state['participants'][$owner],false,$state,$scope);
        $ownerActive = $vitals && $vitals['hpCurrent'] > 0;
    }
    if ($owner !== null && !$ownerActive) unset($state['effects']['managed-weather']);
    if ($state['airLock'] || !empty($state['terrainSuppressed']) || (!$entrants && ($owner === null || $ownerActive))) return [];
    $candidates = [];
    foreach ($state['participants'] as $key => $entry) {
        if (empty($entry['active']) || empty($entry['pokemonId'])) continue;
        $pokemon = pokelar_battle_card($pdo,$state,$entry['pokemonId'],$scope);
        if (!$pokemon || $pokemon['hpCurrent'] <= 0) continue;
        $weather = match (true) {
            pokelar_battle_has_ability($pokemon,'delta-stream','flusso-delta')=>'Vento Misterioso',
            pokelar_battle_has_ability($pokemon,'primordial-sea','mare-primordiale')=>'Temporale',
            pokelar_battle_has_ability($pokemon,'desolate-land','terra-estrema')=>'Desertico',
            pokelar_battle_has_ability($pokemon,'drizzle','piovischio')=>'Pioggia',
            pokelar_battle_has_ability($pokemon,'drought','siccita','orichalcum-pulse','ritmo-d-oricalco')=>'Sole Cocente',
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

function pokelar_battle_sheer_force_available(array $move, array $rules, array $pokemon, bool $itemEffect = false): bool
{
    if (pokelar_battle_is_support($move) || !pokelar_battle_has_ability($pokemon,'sheer-force','forzabruta') ||
        pokelar_battle_fixed_damage($rules) !== null) return false;
    static $effects;
    $effects ??= array_fill_keys(json_decode(file_get_contents(__DIR__ . '/battle-sheer-force-catalog.json'),true,flags:JSON_THROW_ON_ERROR),true);
    if (isset($effects[$rules['slug'] ?? ''])) return true;
    return $itemEffect && pokelar_battle_held_item($pokemon) !== null &&
        !pokelar_battle_has_ability($pokemon,'klutz','impaccio');
}

function pokelar_battle_ripen_dice(array $rules, array $attacker, array $target): int
{
    if (!pokelar_battle_has_ability($attacker,'ripen','maturazione')) return 0;
    $holder = match ($rules['slug'] ?? '') {
        'natural-gift','fling'=>$attacker,
        'bug-bite','pluck'=>$target,
        default=>[],
    };
    return $holder && pokelar_battle_berry_rule($holder['heldItemName'] ?? null) ? 2 : 0;
}

function pokelar_battle_rivalry(array $attacker, array $target): array
{
    if (!pokelar_battle_has_ability($attacker,'rivalry','antagonismo') || !isset($attacker['stats']['str'])) return $attacker;
    $genders = [];
    foreach ([$attacker,$target] as $pokemon) {
        $genders[] = match (pokelar_slug((string) ($pokemon['gender'] ?? ''))) {
            'm','maschio','male','m-male'=>'male',
            'f','femmina','female','f-female'=>'female',
            default=>null,
        };
    }
    if ($genders[0] !== null && $genders[1] !== null) {
        $str = $attacker['stats']['str'];
        $attacker['stats']['str'] = max(1,min(10,$str + ($genders[0] === $genders[1] ? 1 : -1)));
    }
    return $attacker;
}

function pokelar_battle_rivalry_dice(array $state, array $move, array $rules, array $attacker, array $target): int
{
    $modified = pokelar_battle_rivalry($attacker,$target);
    if ($modified === $attacker) return 0;
    $base = pokelar_battle_damage_base($state,$move,$rules,$attacker);
    $adjusted = pokelar_battle_damage_base($state,$move,$rules,$modified);
    return $base !== null && $adjusted !== null ? $adjusted-$base : 0;
}

function pokelar_battle_damage_ability_dice(array $state, array $move, array $rules, array $attacker): array
{
    if (pokelar_battle_is_support($move)) return [];
    $type = pokelar_type_key((string) ($move['type'] ?? ''));
    $physical = in_array(pokelar_slug((string) ($move['category'] ?? '')),['physical','fisico','fisica'],true);
    $active = [
        ['adattabilita',1, $type && pokelar_battle_has_type($attacker,$type), 'adaptability'],
        ['megalancio',2,preg_match('/(?:^|-)(pulse|aura)(?:-|$)/',pokelar_slug((string) ($rules['name_en'] ?? ''))) === 1,'mega-launcher'],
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
        ['unghiedure',1,pokelar_battle_is_close_physical($move,$rules,$attacker),'tough-claws'],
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
    if (!empty($move['sheerForce'])) $dice['Forzabruta'] = 2;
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
    if (pokelar_battle_has_ability($target,'bulletproof','antiproiettile') &&
        (($physical && (!empty($move['abilityRanged']) || pokelar_battle_has_move_property($rules,'a-distanza','ranged'))) ||
        ($special && preg_match('/(?:^|-)(ball|blast|bomb|cannon|octazooka|puff|shot|sphere|wrecker)(?:-|$)/',
            pokelar_slug((string) ($rules['name_en'] ?? '')))))) $changes['Antiproiettile'] = -1;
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
        ['str',2,in_array($weather,['sole-cocente','desertico'],true),'orichalcum-pulse','ritmo-d-oricalco'],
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
        (in_array($weather,['bufera','grandine'],true) && pokelar_battle_has_ability($pokemon,'slush-rush','spalaneve','ice-body','corpogelo','snow-cloak','mantelneve'));
}

function pokelar_battle_critical_blocked(array $target): bool
{
    return pokelar_battle_has_ability($target,'battle-armor','lottascudo','shell-armor','guscioscudo');
}

function pokelar_battle_on_hit_abilities(PDO $pdo, array &$state, array $source, array $victim, array $attacker, array $target,
    array $move, array $applied, int $critical, ?string $immunity, array $rules, bool $rollContact = false,?string $scope=null): array
{
    if (pokelar_battle_is_support($move) || $applied['before'] <= 0) return [];
    $type = pokelar_type_key((string) ($move['type'] ?? ''));
    $lost = $applied['after'] < $applied['before'];
    $enemy = $source['team'] !== $victim['team'];
    $messages = [];
    $physical = in_array(pokelar_slug((string) ($move['category'] ?? '')),['physical','fisico','fisica'],true);
    $contact = pokelar_battle_is_close_physical($move,$rules,$attacker) && !pokelar_item_held_bonus($attacker,'suppressContactTriggers',$move,$rules);
    if ($immunity === null) {
        if ($contact && !pokelar_battle_has_ability($attacker,'magic-guard','magicscudo','wonder-guard','magidifesa')) {
            $contactAbility = pokelar_battle_contact_damage_ability($move,$rules,$attacker,$target);
            if ($contactAbility) {
                $damage = $rollContact ? pokelar_battle_roll(['mode'=>'digital','pool'=>2,'formula'=>$contactAbility])['successes'] : 1;
                if ($damage) pokelar_battle_apply_hp($pdo,$source['pokemonId'],-$damage,$state,true,false,false,0,null,$scope);
                $messages[] = $contactAbility . ' · ' . $damage . ' danni';
            }
        }
        if ($enemy) {
            $heldAbility = pokelar_battle_held_hit($pdo,$state,$source,$victim,$attacker,$target,$move,$rules,$scope);
            if ($heldAbility !== null) $messages[] = $heldAbility;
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
                $card = pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope);
                if (($card['hpCurrent'] ?? 0) > 0) pokelar_battle_apply_ability_trait($pdo,$state,$member,$card,'dex',-1,'Lanugine',$victim,$scope);
            }
            $messages[] = 'Lanugine';
        }
        if ($contact && $enemy) {
            foreach (['gooey'=>'Viscosità','tangling-hair'=>'Boccolidoro'] as $slug=>$label) {
                if (isset($state['combatEffects'][$victim['key']][$slug]) || !pokelar_battle_has_ability($target,$slug,pokelar_slug($label))) continue;
                $state['combatEffects'][$victim['key']][$slug] = true;
                pokelar_battle_apply_ability_trait($pdo,$state,$source,$attacker,'dex',-1,$label,$victim,$scope);
                $messages[] = $label;
            }
        }
        if ($contact) {
            foreach ([
                ['static','Statico',3,['paralysis']], ['flame-body','Corpodifuoco',3,['majorBurn']],
                ['poison-point','Velenopunto',3,['poison']], ['effect-spore','Spargispora',3,['poison','paralysis','sleep']],
                ['cute-charm','Incantevole',3,['attraction']], ['stench','Tanfo',1,['flinch']],
            ] as [$slug,$label,$dice,$conditions]) {
                if (($slug !== 'stench' || $enemy) && pokelar_battle_has_ability($target,$slug,pokelar_slug($label)) &&
                    pokelar_battle_ability_condition($pdo,$state,$victim,$source,$attacker,$dice,$conditions,$label,$scope)) $messages[] = $label;
            }
            if ($enemy) {
                foreach ([['poison-touch','Velentocco',2,'poison'],['toxic-chain','Catena Tossica',3,'toxic']] as [$slug,$label,$dice,$condition]) {
                    if (pokelar_battle_has_ability($attacker,$slug,pokelar_slug($label)) &&
                        pokelar_battle_ability_condition($pdo,$state,$source,$victim,$target,$dice,[$condition],$label,$scope)) $messages[] = $label;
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
                !pokelar_battle_field_has_ability_in_scope($pdo,$state,$scope,'damp','umidita')) {
                $damage += 2;
                $messages[] = 'Scoppio';
            }
            if (pokelar_battle_has_ability($target,'innards-out','espellinterno')) {
                $damage += $applied['before'];
                $messages[] = 'Espellinterno';
            }
            if ($damage) pokelar_battle_apply_hp($pdo,$source['pokemonId'],-$damage,$state,true,false,false,0,null,$scope);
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
        if ($type === 'dark' && $immunity === null && pokelar_battle_has_ability($target,'justified','giustizia')) {
            $boost = &$state['combatEffects'][$victim['key']]['abilityStats']['justified']['str'];
            if (($boost ?? 0) < 3) {
                $boost = ($boost ?? 0) + max(0,pokelar_battle_stat_change($target,'str',1,false));
                $boost = min(3,$boost);
                pokelar_battle_copy_opportunist($pdo,$state,$victim,'str',$boost,$scope);
                $messages[] = 'Giustizia · Forza +' . $boost;
            }
        }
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
        $fresh = pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope);
        if (($fresh['hpCurrent'] ?? 0) > 0 && !pokelar_battle_new_condition_blocked($state,$fresh,'disable')) {
            $change = pokelar_battle_edit_condition($pdo,$state,$source,
                ['condition'=>'disable','moveId'=>$move['id'],'retainDisabledMoves'=>true],'Corpofunesto',$victim['key'],false,$scope);
            $state['combatEffects'][$victim['key']]['cursedMoves'][] = $move['id'];
            $messages[] = $change['label'];
        }
    }
    if ($enemy && $lost && in_array($rules['slug'] ?? '',['surf','dive'],true) &&
        pokelar_battle_has_ability($attacker,'gulp-missile','inghiottimissile')) {
        $fresh = pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope);
        if (($fresh['hpCurrent'] ?? 0) > 0) {
            $form = $fresh['hpCurrent'] * 2 > $fresh['hpMax'] ? 'Inghiottitutto' : 'Inghiottintero';
            $state['combatEffects'][$source['key']]['gulpMissile'] = $form;
            pokelar_battle_set_form($pdo,$state,$source,$fresh,$form === 'Inghiottitutto' ? 'cramorant-gulping' : 'cramorant-gorging',false,null,$scope);
            $messages[] = 'Inghiottimissile · ' . $form;
        }
    }
    if ($enemy && $lost && isset($state['combatEffects'][$victim['key']]['gulpMissile']) &&
        pokelar_battle_has_ability($target,'gulp-missile','inghiottimissile')) {
        $form = $state['combatEffects'][$victim['key']]['gulpMissile'];
        unset($state['combatEffects'][$victim['key']]['gulpMissile'],$state['battleForms'][$target['dbId']]);
        if (!pokelar_battle_has_ability($attacker,'magic-guard','magicscudo','wonder-guard','magidifesa')) {
            $roll = pokelar_battle_roll(['mode'=>'digital','pool'=>2,'formula'=>'Inghiottimissile']);
            if ($roll['successes']) pokelar_battle_apply_hp($pdo,$source['pokemonId'],-$roll['successes'],$state,true,false,false,0,null,$scope);
            $messages[] = 'Inghiottimissile · ' . $roll['successes'] . ' danni';
        }
        if ($form === 'Inghiottitutto') {
            pokelar_battle_apply_ability_trait($pdo,$state,$source,$attacker,'defense',-1,'Inghiottimissile',$victim,$scope);
        } else {
            pokelar_battle_ability_condition($pdo,$state,$victim,$source,$attacker,0,['paralysis'],'Inghiottimissile',$scope);
        }
    }
    if ($enemy && $lost && $applied['after'] === 0) {
        if (pokelar_battle_has_ability($attacker,'beast-boost','ultraboost')) {
            $live = pokelar_battle_live_pokemon($pdo,$state,$source,$attacker,$scope);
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

function pokelar_battle_printed_accuracy_penalty(array $state, array $rules, array $pokemon = [],bool $applyHeld = true): int
{
    $reduction=$applyHeld ? pokelar_item_held_bonus($pokemon,'lowAccuracyReduction') : 0;
    $weather = pokelar_battle_weather($state,$pokemon);
    switch ($rules['slug'] ?? '') {
        case 'thunder':
        case 'hurricane':
            if ($weather === 'pioggia') return 0;
            if ($weather === 'sole-cocente') return max(0,4-$reduction);
            break;
        case 'blizzard':
            if (in_array($weather,['neve','bufera','grandine'],true)) return 0;
            if ($weather === 'sole-cocente') return max(0,4-$reduction);
            break;
    }
    $penalty=preg_match('/^[−-]?(\d+)$/u',trim((string) ($rules['accuracy_penalty'] ?? '')),$match) ? (int) $match[1] : 0;
    return max(0,$penalty-$reduction);
}

function pokelar_battle_reaction_target(PDO $pdo, array $state, array $source, array $rules, array $move, array $targets,?string $scope=null): void
{
    if (!pokelar_battle_reaction_rule($rules)) return;
    $attacker=pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope);
    if (pokelar_battle_terrain_type($state)==='psychic' && $attacker && !pokelar_battle_ground_immune($attacker)) throw new DomainException('Campo Psichico impedisce le mosse con Reazione a questo utilizzatore.');
    $offensive = !pokelar_battle_is_support($move);
    foreach ($targets as $key) {
        $target = $state['participants'][$key];
        $card = empty($target['pokemonId'])?[]:(pokelar_battle_card($pdo,$state,$target['pokemonId'],$scope) ?? []);
        if ($source['team'] !== $target['team'] &&
            pokelar_battle_has_ability($card,'dazzling','corposgargiante','queenly-majesty','regalita')) {
            throw new DomainException('Il bersaglio è protetto dalle mosse con Reazione.');
        }
        if (!$offensive) continue;
        foreach ($state['participants'] as $member) {
            if (empty($member['active']) || empty($member['pokemonId']) || $member['team'] !== $target['team']) continue;
            $protector = $member['key'] === $key ? $card : (pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope) ?? []);
            if (($protector['hpCurrent'] ?? 0) > 0 && pokelar_battle_has_ability($protector,'armor-tail','codarmatura')) {
                throw new DomainException('Codarmatura protegge il bersaglio dalle mosse offensive con Reazione.');
            }
        }
    }
}

function pokelar_battle_redirect_targets(PDO $pdo, array $state, array $source, array $move, array $rules, array $targets, array $attacker = [],?string $scope=null): array
{
    if (($rules['slug'] ?? '')==='snipe-shot' || pokelar_battle_breaks_effects($attacker) || pokelar_battle_has_ability($attacker,'propeller-tail','elicopinna','stalwart','volonta-di-ferro')) return $targets;
    if (count($targets) !== 1 || !in_array(pokelar_slug((string) ($rules['target'] ?? '')),['un-bersaglio','single-target'],true)) return $targets;
    $type = pokelar_type_key((string) ($move['type'] ?? ''));
    $ability = match ($type) {
        'electric'=>['lightning-rod','parafulmine'],
        'water'=>['storm-drain','acquascolo'],
        default=>null,
    };
    $redirect = [];
    foreach ($state['participants'] as $key=>$member) {
        if ($key === $source['key'] || !empty($member['manualOutOfRange']) || in_array($key,$source['outOfRange'] ?? [],true) || empty($member['active']) || empty($member['pokemonId'])) continue;
        $card = pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope);
        if (!$card || $card['hpCurrent'] <= 0) continue;
        $redirectEffect = $state['combatEffects'][$key]['redirect'] ?? [];
        $attracts = $member['team'] !== $source['team'] && ($redirectEffect['round'] ?? null) === $state['round'] &&
            (in_array($redirectEffect['slug'] ?? '',['follow-me','spotlight'],true) || (!pokelar_battle_is_support($move) && !pokelar_battle_has_type($attacker,'grass')));
        if ($attracts || ($ability && pokelar_battle_has_ability($card,...$ability))) {
            try { pokelar_battle_validate_move_targets($state,$source,[$key],(string)($rules['target'] ?? ''),(string)($rules['slug'] ?? '')); pokelar_battle_charge_access($state,$member,$rules); } catch (DomainException $e) { continue; }
            $redirect[]=$key;
        }
    }
    if (!$redirect || in_array($targets[0],$redirect,true)) return $targets;
    if (count($redirect) !== 1) throw new DomainException('Più Pokémon attirano la mossa. Il Master deve scegliere quale di loro la intercetta.');
    return $redirect;
}

function pokelar_battle_terrain_type(array $state): ?string
{
    if (!empty($state['terrainSuppressed'])) return null;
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
    return pokelar_battle_field_has_ability_in_scope($pdo,$state,null,...$abilities);
}

function pokelar_battle_field_has_ability_in_scope(PDO $pdo,array $state,?string $scope,string ...$abilities):bool
{
    if (!empty($state['terrainSuppressed'])) return false;
    foreach (pokelar_battle_roster_abilities($pdo,$state,$state['participants'],$scope) as $slugs) {
        if (array_intersect($abilities,$slugs)) return true;
    }
    return false;
}

function pokelar_battle_opportunity(int $dice, array $source, array $target, bool $enemy, bool $move): array
{
    if ($dice === 0 || ($enemy && pokelar_battle_has_ability($target,'shield-dust','polvoscudo'))) return [];
    if ($move) $dice+=($source['_battleChanceDice'] ?? 0);
    if ($move) $dice=pokelar_item_chance_dice($dice,$source);
    if ($move && pokelar_battle_has_ability($source,'serene-grace','leggiadro')) $dice += 2;
    if (pokelar_battle_has_ability($target,'wonder-skin','splendicute')) $dice -= 2;
    $faces = [];
    for ($i=0; $i<$dice; $i++) $faces[] = random_int(1,6);
    return $faces;
}

function pokelar_battle_ability_condition(PDO $pdo, array &$state, array $origin, array $recipient, array $card,
    int $dice, array $conditions, string $label,?string $scope=null): bool
{
    if ($dice > 0 && !in_array(6,pokelar_battle_opportunity($dice,[],$card,$origin['team'] !== $recipient['team'],false),true)) return false;
    $kind = $conditions[array_rand($conditions)];
    $pokemon = pokelar_battle_card($pdo,$state,$recipient['pokemonId'],$scope);
    if ($pokemon) $pokemon = pokelar_battle_combat_type($state,$recipient['key'],$pokemon);
    if (($pokemon['hpCurrent'] ?? 0) <= 0 || pokelar_battle_new_condition_blocked($state,$pokemon,$kind) ||
        pokelar_battle_ally_status_blocked($pdo,$state,$recipient,$origin,$kind,$scope) ||
        ($kind === 'flinch' && ($state['flinchRound'][$recipient['key']] ?? null) === $state['round']) ||
        ($kind === 'majorBurn' && pokelar_battle_weather($state) === 'pioggia')) return false;
    pokelar_battle_edit_condition($pdo,$state,$recipient,['condition'=>$kind,'loved'=>$origin['key']],$label,$origin['key'],false,$scope);
    return true;
}

function pokelar_battle_set_terrain(array &$state, string $name, ?int $rounds, string $team = '', ?string $owner = null): void
{
    if (!empty($state['terrainSuppressed'])) return;
    foreach ($state['effects'] ?? [] as $existing) if (($existing['kind'] ?? '')==='Terreno' && pokelar_slug($existing['name'])===pokelar_slug($name)) return;
    foreach ($state['effects'] ?? [] as $key=>$effect) {
        if (($effect['kind'] ?? '') === 'Terreno') unset($state['effects'][$key]);
    }
    $state['effects']['managed-terrain'] = ['key'=>'managed-terrain','kind'=>'Terreno','name'=>$name,
        'rounds'=>$rounds,'team'=>$team,'secret'=>false,'owner'=>$owner];
}

function pokelar_battle_entry_abilities(PDO $pdo, array &$state, array $previousParticipants,?string $scope=null): array
{
    if($scope!==null){
        if(!$pdo->inTransaction())throw new LogicException('Scoped entry requires context lock');
        foreach($state['participants'] as $member){
            if(empty($member['active']))continue;
            if(!pokelar_battle_vitals($pdo,$member,false,$state,$scope))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
        }
    }
    $results = [];
    $roster = pokelar_battle_roster_abilities($pdo,$state,$state['participants'],$scope);
    $intimidators = [];
    foreach ($roster as $key=>$slugs) {
        if (array_intersect(['intimidate','prepotenza'],$slugs)) $intimidators[$state['participants'][$key]['team']] = true;
    }
    $terrainOwner = $state['effects']['managed-terrain']['owner'] ?? null;
    $bestWill = $terrainOwner && isset($state['participants'][$terrainOwner]) ?
        (pokelar_battle_vitals($pdo,$state['participants'][$terrainOwner],false,$state,$scope)['willMax'] ?? -1) : -1;
    foreach ($state['participants'] as $key=>$participant) {
        if (empty($participant['active']) || empty($participant['pokemonId'])) continue;
        $pokemon = pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope);
        if (($pokemon['hpCurrent'] ?? 0) <= 0) continue;
        $record = &$state['combatEffects'][$key];
        $holding = !empty($pokemon['heldItemName']) || !empty($pokemon['heldItemId']);
        if (!$holding && !empty($record['heldItemObserved']) && pokelar_battle_has_ability($pokemon,'unburden','agiltecnica')) {
            $record['abilityStats']['unburden'] = ['dex'=>2];
        }
        $record['heldItemObserved'] = $holding;
        if (empty($state['terrainSuppressed']) && array_diff(array_keys($intimidators),[$participant['team']])) {
            if (pokelar_battle_has_ability($pokemon,'rattled','paura')) $record['abilityStats']['rattled'] = ['dex'=>1];
            if (!pokelar_battle_has_ability($pokemon,'inner-focus','forza-interiore','guard-dog','cane-da-guardia') &&
                !pokelar_battle_team_protected_in_scope($pdo,$state,$participant,$scope,'flower-veil','fiorvelo') &&
                pokelar_battle_stat_change($pokemon,'str',-1,true) < 0) {
                if (pokelar_battle_has_ability($pokemon,'defiant','agonismo')) $record['defiant'] = true;
                if (pokelar_battle_has_ability($pokemon,'competitive','tenacia')) $record['competitive'] = true;
            }
        }
        unset($record);
        if (!empty($previousParticipants[$key]['active'])) continue;
        $itemCondition = pokelar_item_entry_condition($pdo,$state,$participant,$pokemon,$scope);
        if ($itemCondition !== null) $results[] = $participant['name'].' · '.$itemCondition;
        pokelar_battle_entry_identity_choices($pdo,$state,$participant,$pokemon,$scope);
        if (pokelar_battle_has_ability($pokemon,'gluttony','voracita')) {
            $state['combatEffects'][$key]['gluttonyOptions'] =
                array_column(pokelar_battle_gluttony_options($pdo,$state,$participant,$pokemon,$scope),'item_name','id');
        }
        $state['combatEffects'][$key]['escapePriorHp'] = $pokemon['hpCurrent'];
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
                if ((pokelar_battle_vitals($pdo,$ally,false,$state,$scope)['hpCurrent'] ?? -1) === 0) $ko++;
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
                $card = pokelar_battle_card($pdo,$state,$enemy['pokemonId'],$scope);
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
                $card = pokelar_battle_card($pdo,$state,$enemy['pokemonId'],$scope);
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
        $state['firstPokemonRound'][$participant['pokemonId']] ??= $state['round'];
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
            $vitals = pokelar_battle_vitals($pdo,$enemy,true,$state,$scope);
            if (!$vitals || $vitals['hpCurrent'] <= 0) continue;
            $state['combatEffects'][$enemyKey]['pressure'] = true;
            $before = $vitals['willCurrent'];
            if (!$before) continue;
            $after = intdiv($before,2);
            pokelar_battle_write_vitals($pdo,$state,$enemy,null,$after,$scope);
            if ($after === 0) $state['will'][$enemyKey]['spentLast'] = true;
            $results[] = $enemy['name'] . " · Pressione · Volontà $before → $after";
        }
    }
    return $results;
}

function pokelar_battle_ground_immune(array $pokemon): bool
{
    if (!empty($pokemon['_battleGroundVulnerable']) || !empty($pokemon['_battleGravity'])) return false;
    if (pokelar_item_held_bonus($pokemon,'removeTypeImmunity',['type'=>'ground'])) return false;
    if (pokelar_item_held_bonus($pokemon,'typeImmunity',['type'=>'ground'])) return true;
    if (pokelar_battle_has_ability($pokemon,'levitate','levitazione','earth-eater','mangiaterra')) return true;
    return pokelar_type_modifier('ground',(string) ($pokemon['types'] ?? ''),$pokemon['battleProfile']['typeOverrides'] ?? []) === null;
}

function pokelar_battle_apply_terrain_conditions(PDO $pdo, array &$state,?string $scope=null): void
{
    $terrain = pokelar_battle_terrain_type($state);
    if (!in_array($terrain,['electric','fairy'],true)) return;
    foreach ($state['participants'] as $participant) {
        if (empty($participant['active']) || empty($participant['pokemonId'])) continue;
        $pokemon = pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope);
        if (!$pokemon || $pokemon['hpCurrent'] <= 0) continue;
        $pokemon = pokelar_battle_combat_type($state,$participant['key'],$pokemon);
        if ($terrain === 'electric' && pokelar_battle_ground_immune($pokemon)) continue;
        $labels = pokelar_battle_statuses($pokemon['statusCondition']);
        $remaining = array_filter($labels,static function (string $label) use ($terrain): bool {
            $kind = pokelar_battle_status_key($label);
            return $terrain === 'electric' ? $kind !== 'sleep' : !isset(POKELAR_BATTLE_CONDITIONS[$kind]);
        });
        if ($remaining !== $labels) pokelar_battle_apply_status($pdo,$state,$participant['key'],$pokemon,implode(', ',$remaining),[],$scope);
    }
}

function pokelar_battle_reaction_with_ability(array $rules, array $move, array $pokemon): array
{
    $support = pokelar_battle_is_support($move);
    if (pokelar_battle_mechanics($rules,'terrainReaction')) $rules['reaction']=!empty($pokemon['_battleGrassTerrain']) ? 'Reazione 1' : null;
    if (pokelar_battle_has_ability($pokemon,'long-reach','distacco')) {
        $rules['properties_text'] = implode(', ',array_filter([$rules['properties_text'] ?? '', 'A distanza']));
    }
    if ($support && pokelar_battle_has_ability($pokemon,'mycelium-might','micoforza')) {
        $rules['reaction'] = 'Reazione tardiva 1';
        return $rules;
    }
    if (($support && pokelar_battle_has_ability($pokemon,'prankster','burla')) ||
        (pokelar_type_key((string) ($move['type'] ?? '')) === 'flying' && pokelar_battle_has_ability($pokemon,'gale-wings','aliraffica')) ||
        ($support && pokelar_battle_has_ability($pokemon,'triage','primacura') &&
            (pokelar_battle_move_healing([],$rules) !== null || pokelar_battle_has_move_property($rules,'cura-base','guarigione-degli-stati','guarisce-stato','basic-heal','status-heal') ||
                in_array($rules['slug'] ?? '',['aromatherapy','heal-bell','refresh','purify','jungle-healing','lunar-blessing'],true)))) {
        $rules['reaction'] = 'Reazione 1';
    }
    return $rules;
}

function pokelar_battle_round_ability_order(PDO $pdo, array &$state,?string $scope=null): void
{
    foreach ($state['participants'] as &$participant) {
        unset($participant['abilityInitiative']);
        if (empty($participant['active']) || empty($participant['pokemonId'])) continue;
        $pokemon = pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope);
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

function pokelar_battle_truant_turn(PDO $pdo, array &$state,?string $scope=null): ?string
{
    $key = $state['activeKey'] ?? '';
    $participant = $state['participants'][$key] ?? [];
    if (empty($participant['active']) || empty($participant['pokemonId'])) return null;
    $record = &$state['combatEffects'][$key];
    $turn = $state['round'] . ':' . ($state['turnSequence'] ?? 0);
    if (($record['truantTurn'] ?? null) === $turn) return null;
    $pokemon = pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope);
    if (($pokemon['hpCurrent'] ?? 0) <= 0 || !pokelar_battle_has_ability($pokemon,'truant','pigrone')) return null;
    $record['truantTurn'] = $turn;
    $record['truantCheck'] = empty($record['truantCheck']);
    $record['truantBlocked'] = false;
    if (!$record['truantCheck']) return null;
    $roll = pokelar_battle_roll(['mode'=>'digital','pool'=>max(0,(int) ($pokemon['loyalty'] ?? 0)),'difficulty'=>2,'formula'=>'Pigrone · Lealtà']);
    $record['truantBlocked'] = !$roll['passed'];
    return $participant['name'] . ' · Pigrone · Lealtà ' . $roll['successes'] . '/2' .
        ($roll['passed'] ? '' : ' · si rifiuta di agire');
}

function pokelar_battle_cannot_switch(PDO $pdo, array $state, array $participant,?string $scope=null): ?string
{
    foreach ($state['effects'] ?? [] as $effect) {
        if (empty($effect['grapple']) || ($effect['protectedKey'] ?? null)!==$participant['key']) continue;
        $owner=$state['participants'][$effect['owner']] ?? [];
        if (!empty($owner['active']) && (pokelar_battle_vitals($pdo,$owner,false,$state,$scope)['hpCurrent'] ?? 0)>0) {
            $card=empty($participant['pokemonId']) ? [] : pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope);
            if (!pokelar_battle_has_ability($card ?? [],'run-away','fugafacile')) return $effect['name'];
        }
    }
    if (empty($participant['pokemonId'])) return null;
    $pokemon = pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope);
    if (($pokemon['hpCurrent'] ?? 0) <= 0) return null;
    if (pokelar_battle_field_has($state,'block',$participant)) return 'Blocco Fatato';
    if (pokelar_battle_has_ability($pokemon,'run-away','fugafacile')) return null;
    if (!empty($state['combatEffects'][$participant['key']]['commanderBlocked']) ||
        !empty($pokemon['battleProfile']['commanderScene'])) return 'Torre di Comando';
    if (empty($state['terrainSuppressed'])) {
        foreach ($state['effects'] ?? [] as $effect) {
            if ($effect['kind'] === 'Blocco' && $effect['team'] === $participant['team'] &&
                (empty($effect['protectedKey']) || $effect['protectedKey'] === $participant['key'])) return $effect['name'];
        }
    }
    $pokemon = pokelar_battle_combat_type($state,$participant['key'],$pokemon);
    foreach ($state['participants'] as $member) {
        if (empty($member['active']) || empty($member['pokemonId']) || $member['key'] === $participant['key']) continue;
        $other = pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope);
        if (($other['hpCurrent'] ?? 0) <= 0) continue;
        if (pokelar_battle_has_type($pokemon,'steel') && pokelar_battle_has_ability($other,'magnet-pull','magnetismo')) return 'Magnetismo';
        if (!pokelar_battle_has_type($pokemon,'ghost') && !pokelar_battle_has_ability($pokemon,'shadow-tag','pedinombra') &&
            pokelar_battle_has_ability($other,'shadow-tag','pedinombra')) return 'Pedinombra';
        if ($member['team'] !== $participant['team'] && !pokelar_battle_ground_immune($pokemon) &&
            pokelar_battle_has_ability($other,'arena-trap','trappoarena')) return 'Trappoarena';
    }
    return null;
}

function pokelar_battle_weight_ability_dice(array $rules, array $attacker, array $target): int
{
    foreach (pokelar_battle_mechanics($rules,'damageDiceScaled') as $rule) {
        if (in_array($rule['source'],['targetWeight50kg','userWeightAboveTarget50kg'],true)) return 0;
    }
    $slug = $rules['slug'] ?? '';
    $relative = in_array($slug,['heat-crash','heavy-slam'],true);
    if (!$relative && !in_array($slug,['grass-knot','low-kick'],true)) return 0;
    $affected = $relative ? [$attacker,$target] : [$target];
    $weights = [];
    $changed = false;
    foreach ($affected as $card) {
        $weight = $card['weightKg'] ?? null;
        if (pokelar_battle_has_ability($card,'heavy-metal','metalpesante','light-metal','metalleggero')) {
            $weight = $card['abilityWeight'] ?? null;
            if ($weight === null) throw new DomainException('Il Master deve indicare il peso effettivo con la scelta dell’abilità.');
            $changed = true;
        }
        if ($weight === null) return 0;
        $weights[] = $weight;
    }
    if (!$changed) return 0;
    return min(4,(int) floor(max(0,$relative ? $weights[0]-$weights[1] : $weights[0])/50));
}

function pokelar_battle_damage_base(array $state, array $move, array $rules, array $attacker, ?array &$baseTrace = null, ?array &$lucky = null): ?int
{
    if (!empty($rules['heldPowerNeedsMaster'])) return null;
    $formula = $move['damageFormula'] ?? null;
    $power = $rules['power'] ?? null;
    $suppressPower = pokelar_battle_terrain_type($state) === 'fairy' &&
        pokelar_type_key((string) ($move['type'] ?? '')) === 'dragon';
    foreach (pokelar_battle_field_records($state,'typePowerSuppression') as $record) {
        if (pokelar_type_key((string) ($move['type'] ?? '')) === $record['fieldRule']['moveType']) $suppressPower = true;
    }
    if ($suppressPower && $formula) {
        // Constants in the catalogue damage expression are its base power, even
        // when they differ from the separate power column. Attribute tokens stay intact.
        $formula = preg_replace('/(?<![\p{L}\p{N}])\d+(?![\p{L}\p{N}])/u','0',$formula);
        $power = 0;
    }
    $base=pokelar_battle_formula_pool($formula,$attacker,$power);
    $effectivePower=$power;
    foreach ($suppressPower ? [] : pokelar_battle_mechanics($rules,'powerOverride') as $override) {
        foreach ($state['participants'] as $key=>$participant) if (($participant['pokemonId'] ?? null)===($attacker['dbId'] ?? null) &&
            ($state['combatEffects'][$key]['recordedMoves'][$override['condition']['slug']] ?? null)===$state['round']) {
            if ($base!==null && is_numeric($power)) {
                $base+=$override['power']-(int)$power;
                $effectivePower=$override['power'];
            }
            break;
        }
    }
    if ($base!==null && !str_contains(pokelar_slug((string)$formula),'potenza') && !str_contains(pokelar_slug((string)$formula),'power')) $base+=($rules['heldPowerDelta'] ?? 0);
    // Strip the power term actually present in the formula. Its literal can
    // differ from the catalogue Power, which determines the fixed contribution.
    if (($state['combatRules']['damageMode']??'standard')==='lucky' && $base!==null &&
        ctype_digit((string)$effectivePower) && empty($move['typelessManeuver']) &&
        !pokelar_battle_is_support($move) && !isset($move['closeoutBidePool']) &&
        !pokelar_battle_closeout_mode($rules,'closeoutPool') &&
        preg_match('/^(.+?)\s*\+\s*(?:\d+|potenza|power)\s*$/iu',$formula??'',$parts)) {
        $dice=pokelar_battle_formula_pool($parts[1],$attacker);
        if ($dice!==null) {
            $zero=!empty($state['closeout'][$attacker['dbId']??0]['powerZero'][pokelar_type_key((string)($move['type']??''))]);
            $lucky=['power'=>$suppressPower||$zero?0:(int)$effectivePower,'included'=>$base-$dice];
        }
    }
    if ($baseTrace !== null) $baseTrace = pokelar_battle_log_simple_base($formula,$attacker,$power,$base);
    return $base;
}

function pokelar_battle_absorbs_damage(?string $ability): bool
{
    return in_array($ability,['Assorbacqua','Assorbivolt','Pellearsa','Mangiaterra'],true);
}

function pokelar_battle_team_protected(PDO $pdo, array $state, array $recipient, string ...$abilities): bool
{
    return pokelar_battle_team_protected_in_scope($pdo,$state,$recipient,null,...$abilities);
}

function pokelar_battle_team_protected_in_scope(PDO $pdo,array $state,array $recipient,?string $scope,string ...$abilities):bool
{
    if (!empty($state['terrainSuppressed'])) return false;
    $allies = array_filter($state['participants'],static fn(array $member): bool => $member['team'] === $recipient['team']);
    foreach (pokelar_battle_roster_abilities($pdo,$state,$allies,$scope) as $slugs) {
        if (array_intersect($abilities,$slugs)) return true;
    }
    return false;
}

function pokelar_battle_extreme_weather_damage(PDO $pdo, array &$state,?string $scope=null): array
{
    $weather = pokelar_battle_weather($state);
    [$stat,$safeType,$formula] = match ($weather) {
        'temporale'=>['vit','water','Vitalità'],
        'desertico'=>['vit','fire','Vitalità'],
        'vento-misterioso'=>['dex','flying','Destrezza'],
        default=>[null,null,null],
    };
    if (!$stat) return [];
    if($scope!==null&&!$pdo->inTransaction())throw new LogicException('Scoped weather requires context lock');
    $events = [];
    foreach ($state['participants'] as $participant) {
        if (empty($participant['active'])) continue;
        if (empty($participant['pokemonId'])) {
            if (empty($participant['inArena']) || empty($participant['trainerId'])) continue;
            $trainer = pokelar_battle_vitals($pdo,$participant,true,$state,$scope);
            if (($trainer['hpCurrent'] ?? 0) <= 0) continue;
            $traits = pokelar_battle_trainer_traits($pdo,(int) $participant['trainerId'],$scope);
            $pool = $traits['attributes'][$stat] ?? 0;
            if ($pool > 4 || pokelar_battle_roll(['mode'=>'digital','pool'=>max(0,$pool),'difficulty'=>2,'formula'=>$formula])['passed']) continue;
            $hp = max(0,$trainer['hpCurrent']-2);
            pokelar_battle_write_vitals($pdo,$state,$participant,$hp,null,$scope);
            $events[] = $participant['name'] . ' · ' . $weather . ' · PS ' . $trainer['hpCurrent'] . ' → ' . $hp;
            continue;
        }
        $pokemon = $scope!==null?pokelar_battle_scoped_condition_card($pdo,$state,$participant['key'],$scope):pokelar_battle_card($pdo,$state,$participant['pokemonId']);
        if (($pokemon['hpCurrent'] ?? 0) <= 0 || pokelar_battle_weather_damage_blocked($pokemon,$weather) ||
            pokelar_battle_has_ability($pokemon,'cloud-nine','antimeteo')) continue;
        $pokemon = pokelar_battle_live_pokemon($pdo,$state,$participant,$pokemon,$scope);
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
        $impact = pokelar_battle_apply_hp($pdo,$participant['pokemonId'],-$damage,$state,true,false,false,0,null,$scope);
        $events[] = $participant['name'] . ' · ' . $weather . ' · PS ' . $impact['before'] . ' → ' . $impact['after'];
    }
    return $events;
}

function pokelar_battle_ability_choices(array $state, array $participant, array $pokemon): array
{
    if (empty($participant['active']) || ($pokemon['hpCurrent'] ?? 0) <= 0) return [];
    $record = $state['combatEffects'][$participant['key']] ?? [];
    $entryRound = ($record['enteredRound'] ?? null) === $state['round'];
    $options = pokelar_item_held_choices($pokemon);
    if (pokelar_battle_has_ability($pokemon,'no-guard','nullodifesa') && ($state['turnSequence'] ?? 0) === 0 &&
        ($record['actedRound'] ?? null) !== $state['round'] && ($record['noGuardRound'] ?? null) !== $state['round']) {
        $options['no-guard'] = ['label'=>'Nullodifesa · rinuncia alle difese del round','options'=>[]];
    }
    $dex = (int) ltrim((string) ($pokemon['dexNumber'] ?? ''),'#');
    if ($dex === 681 && empty($state['turnSequence']) && ($record['actedRound'] ?? null) !== $state['round'] &&
        ($record['stanceRound'] ?? null) !== $state['round'] &&
        pokelar_battle_has_ability($pokemon,'stance-change','accendilotta')) {
        $options['stance-change'] = ['label'=>'Accendilotta · scegli la forma','options'=>['shield'=>'Forma Scudo','blade'=>'Forma Spada']];
    }
    if ($dex === 1024 && $state['round'] > 1 && empty($state['turnSequence']) && ($record['actedRound'] ?? null) !== $state['round'] &&
        ($record['teraShiftRound'] ?? null) !== $state['round'] &&
        pokelar_battle_has_ability($pokemon,'tera-shift','teramorfosi')) {
        $options['tera-shift'] = ['label'=>'Teramorfosi','options'=>['keep'=>'Mantieni la forma','transform'=>'Forma Teracristal']];
    }
    $inherited = pokelar_battle_inherited_abilities($pokemon['battleProfile'] ?? []);
    if (count($inherited) > 1) {
        $choices = [];
        foreach ($inherited as $slug=>$entry) $choices[$slug] = $entry['ability']['name'] ?? $entry['ability']['nameEn'] ?? $slug;
        $options['power-of-alchemy'] = ['label'=>'Forza Chimica · scegli l’abilità attiva','options'=>$choices];
    }
    if (!empty($record['commanderOptions']) && pokelar_battle_has_ability($pokemon,'commander','torre-di-comando')) {
        $options['commander'] = ['label'=>'Torre di Comando · scegli Dondozo','options'=>$record['commanderOptions']];
    }
    if (empty($record['fusionUsed']) && !empty($record['fusionOptions']) && pokelar_battle_has_ability($pokemon,'as-one','sintonia-equina')) {
        $options['as-one'] = ['label'=>'Sintonia Equina · scegli alleato e abilità','options'=>$record['fusionOptions']];
    }
    if (pokelar_battle_has_ability($pokemon,'run-away','fugafacile')) {
        $options['run-away'] = ['label'=>'Fugafacile · dadi bonus alla prossima fuga','options'=>[],'numeric'=>true];
    }
    $sleep = $state['conditions'][$participant['key']]['sleep'] ?? [];
    if (!empty($sleep) && !isset($sleep['earlyBirdTurns']) && pokelar_slug((string) ($sleep['origin'] ?? '')) !== 'riposo' &&
        pokelar_battle_has_ability($pokemon,'early-bird','sveglialampo')) {
        $options['early-bird'] = ['label'=>'Sveglialampo · turni di sonno residui prima di dimezzarli','options'=>[],'numeric'=>true];
    }
    if ($entryRound && empty($record['hospitalityUsed']) && !empty($record['hospitalityOptions']) &&
        pokelar_battle_has_ability($pokemon,'hospitality','ospitalita')) {
        $options['hospitality'] = ['label'=>'Ospitalità · cura danni normali spendendo 1 Volontà','options'=>$record['hospitalityOptions']];
    }
    if ($dex === 746 && empty($record['schoolingDue']) && empty($record['schoolingCancelled']) &&
        $pokemon['hpCurrent'] * 2 <= $pokemon['hpMax'] && !str_contains(pokelar_slug($pokemon['species'] ?? ''),'school') &&
        pokelar_battle_has_ability($pokemon,'schooling','banco')) {
        $options['schooling'] = ['label'=>'Banco · round di attesa in base alla distanza dal mare','options'=>[],'numeric'=>true];
    }
    if ($dex === 774 && empty($record['coreApplied']) && $pokemon['hpCurrent'] * 2 <= $pokemon['hpMax'] &&
        !str_contains(pokelar_slug($pokemon['species'] ?? ''),'core') && pokelar_battle_has_ability($pokemon,'shields-down','scudosoglia')) {
        $options['shields-down'] = ['label'=>'Scudosoglia · colore del nucleo','options'=>[
            'red'=>'Rosso','orange'=>'Arancione','yellow'=>'Giallo','green'=>'Verde','blue'=>'Blu','indigo'=>'Indaco','violet'=>'Viola',
        ]];
    }
    if (($record['recycleBerryRound'] ?? null) === $state['round'] && !empty($state['usedBerries'])) {
        $options['recycle-berry'] = ['label'=>'Riciclo · scegli la Bacca per Ruminante','options'=>[]];
        foreach ($state['usedBerries'] as $slug=>$berry) $options['recycle-berry']['options'][$slug] = $berry['name'];
    }
    if (!pokelar_battle_item_restricted($state,$participant) && !empty($record['cudChew']) && pokelar_battle_has_ability($pokemon,'cud-chew','ruminante')) {
        $choices = [];
        foreach ($record['cudChew'] as $index=>$berry) $choices[$index] = $berry['name'];
        $options['cud-chew'] = ['label'=>'Ruminante · riattiva l’effetto della Bacca','options'=>$choices];
    }
    if ($entryRound && empty($record['gluttonyLocked']) && empty($state['turnSequence']) &&
        ($record['actedRound'] ?? null) !== $state['round'] && !empty($record['gluttonyOptions']) &&
        pokelar_battle_has_ability($pokemon,'gluttony','voracita')) {
        $options['gluttony'] = ['label'=>'Voracità · aggiungi una Bacca tenuta','options'=>$record['gluttonyOptions']];
    }
    if (($record['danceRound'] ?? null) === $state['round'] && !empty($record['dance']) &&
        pokelar_battle_has_ability($pokemon,'dancer','sincrodanza')) {
        $options['dancer'] = ['label'=>'Sincrodanza · ' . $record['dance']['name'],'options'=>$record['dance']['options']];
    }
    if (!empty($record['escapeOptions'])) {
        $options['escape-replacement'] = ['label'=>'Scegli il Pokémon che entra in campo','options'=>$record['escapeOptions']];
    }
    if ($entryRound && empty($record['illusionUsed']) && !empty($record['illusionOptions']) &&
        pokelar_battle_has_ability($pokemon,'illusion','illusione')) {
        $options['illusion'] = ['label'=>'Illusione · scegli l’apparenza','options'=>array_column($record['illusionOptions'],'name','id')];
    }
    if ($entryRound && empty($record['imposterUsed']) && !empty($record['imposterOptions']) &&
        pokelar_battle_has_ability($pokemon,'imposter','sosia')) {
        $options['imposter'] = ['label'=>'Sosia · scegli il Pokémon da copiare','options'=>$record['imposterOptions']];
    }
    if (!empty($record['symbiosisOptions']) && pokelar_battle_held_item($pokemon) &&
        pokelar_battle_has_ability($pokemon,'symbiosis','simbiosi')) {
        $options['symbiosis'] = ['label'=>'Simbiosi · consegna lo strumento','options'=>$record['symbiosisOptions']];
    }
    if (!empty($record['magicianChoices']) && pokelar_battle_has_ability($pokemon,'magician','prestigiatore')) {
        $options['magician'] = ['label'=>'Prestigiatore · scambia gli strumenti','options'=>$record['magicianChoices']];
    }
    if (pokelar_battle_has_ability($pokemon,'ripen','maturazione')) {
        $options['ripen'] = ['label'=>'Maturazione · PS curati dalla Bacca','options'=>[],'numeric'=>true];
    }
    foreach (['heavy-metal'=>'Metalpesante','light-metal'=>'Metalleggero'] as $ability=>$label) {
        if (pokelar_battle_has_ability($pokemon,$ability,pokelar_slug($label))) {
            $options[$ability] = ['label'=>$label . ' · peso effettivo in kg','options'=>[],'numeric'=>true];
        }
    }
    if (($record['healerRound'] ?? null) === $state['round'] &&
        pokelar_battle_has_ability($pokemon,'healer','curacuore')) {
        $options['healer'] = ['label'=>'Curacuore · scegli il problema di stato','options'=>$record['healerOptions']];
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

function pokelar_battle_choose_ability(PDO $pdo, array &$state, array $participant, array $body,?string $scope=null): array
{
    $key = $participant['key'];
    if($scope!==null){
        pokelar_battle_assert_scoped_ability_roster($pdo,$state,$scope);
        if(($state['participants'][$key]??null)!==$participant||empty($participant['active']))
            throw new DomainException('Abilità non disponibile.',409);
        if(!in_array($body['ability']??null,['escape-replacement','commander','power-of-alchemy','schooling','stance-change',
            'no-guard','early-bird','run-away','download','costar','gorilla-tactics','snow-warning','multitype','heavy-metal','light-metal','frisk','forewarn'],true))
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    }
    $pokemon = !empty($participant['pokemonId']) ? pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope) : null;
    $ability = is_string($body['ability'] ?? null) ? $body['ability'] : '';
    $value = is_scalar($body['choice'] ?? null) ? (string) $body['choice'] : '';
    $choice = $pokemon ? (pokelar_battle_ability_choices($state,$participant,$pokemon)[$ability] ?? null) : null;
    if (!$choice || ($choice['options'] && !isset($choice['options'][$value]))) throw new DomainException('Scelta abilità non disponibile.');
    $record = &$state['combatEffects'][$key];
    switch ($ability) {
        case 'held-move':
        case 'held-stat':
        case 'held-charge':
            $state['heldChoices'][$pokemon['dbId']][pokelar_item_held_identity($pokemon)][$ability==='held-move' ? 'move' : ($ability==='held-charge' ? 'chargeMove' : 'stat')]=$value;
            if ($ability==='held-move' && pokelar_item_held_bonus($pokemon,'chosenMoveReaction')) $state['heldChoices'][$pokemon['dbId']][pokelar_item_held_identity($pokemon)]['confirmReactionOverride']=true;
            break;
        case 'no-guard':
            $record['noGuardRound'] = $state['round'];
            break;
        case 'early-bird':
            $turns = filter_var($value,FILTER_VALIDATE_INT);
            if ($turns === false || $turns < 1 || $turns > 100) throw new DomainException('Indica la durata residua del sonno.');
            $state['conditions'][$key]['sleep']['earlyBirdTurns'] = intdiv($turns+1,2);
            break;
        case 'as-one':
            if (pokelar_battle_field_has_ability($pdo,$state,'dark-aura','auratetra')) {
                throw new DomainException('Auratetra impedisce ai Pokémon alleati di collaborare.');
            }
            pokelar_battle_apply_fusion($pdo,$state,$participant,$pokemon,$value);
            break;
        case 'run-away':
            $dice = filter_var($value,FILTER_VALIDATE_INT);
            if ($dice === false || $dice < 0 || $dice > 100) throw new DomainException('Indica un numero valido di dadi bonus.');
            $record['runAwayDice'] = $dice;
            break;
        case 'hospitality':
            if (pokelar_battle_field_has_ability($pdo,$state,'dark-aura','auratetra')) {
                throw new DomainException('Auratetra impedisce la collaborazione tra alleati.');
            }
            [$allyKey,$amount] = explode('|',$value,2);
            $ally = $state['participants'][$allyKey];
            $card = pokelar_battle_card($pdo,$state,$ally['pokemonId']);
            $vitals = pokelar_battle_vitals($pdo,$participant,true,$state);
            if (empty($ally['active']) || $ally['team'] !== $participant['team'] || ($card['hpCurrent'] ?? 0) <= 0 ||
                $card['hpMax'] - $card['hpCurrent'] - ($state['combatEffects'][$allyKey]['lethalHp'] ?? 0) < (int) $amount || ($vitals['willCurrent'] ?? 0) < 1) {
                throw new DomainException('L’alleato, i PS mancanti o la Volontà non sono più disponibili.');
            }
            $will = $vitals['willCurrent']-1;
            pokelar_battle_write_vitals($pdo,$state,$participant,null,$will);
            $state['will'][$key]['spentLast'] = $will === 0;
            $record['hospitalityUsed'] = true;
            $heal = pokelar_battle_apply_hp($pdo,$ally['pokemonId'],(int) $amount,$state);
            return ['kind'=>'ability_choice','key'=>$key,'public'=>false,
                'label'=>'Ospitalità · ' . $ally['name'] . ' · +' . $heal['delta'] . ' PS, −1 Volontà'];
        case 'schooling':
            $rounds = filter_var($value,FILTER_VALIDATE_INT);
            if ($rounds === false || $rounds < 0 || $rounds > 100) throw new DomainException('Indica i round di attesa stabiliti dal Master.');
            if ($rounds === 0) {
                if (!pokelar_battle_arrive_school($pdo,$state,$participant,$pokemon,$scope)) {
                    throw new DomainException('La forma Banco o il rango non sono disponibili.');
                }
            } else {
                $record['schoolingDue'] = $state['round'] + $rounds;
            }
            break;
        case 'shields-down':
            if (!pokelar_battle_set_form($pdo,$state,$participant,$pokemon,'minior-' . $value . '-core')) {
                throw new DomainException('La Forma Nucleo è assente dal catalogo.');
            }
            $override = $state['battleForms'][$pokemon['dbId']];
            $profile = $pokemon['battleProfile'];
            $profile['battlePersistentForm'] = $override;
            pokelar_battle_store_ability_profile($pdo,$pokemon['dbId'],$profile);
            $new = pokelar_battle_card($pdo,$state,$pokemon['dbId']);
            $pdo->prepare('UPDATE trainer_pokemon SET hp_current=? WHERE id=?')->execute([pokelar_battle_form_restore_hp($pdo,$pokemon,$new),$pokemon['dbId']]);
            $record['coreApplied'] = true;
            break;
        case 'power-of-alchemy':
            $profile = $pokemon['battleProfile'];
            $profile['battleInheritedActive'] = $value;
            pokelar_battle_store_ability_profile($pdo,$pokemon['dbId'],$profile,$scope);
            break;
        case 'commander':
            pokelar_battle_pair_commander($pdo,$state,$key,$value,$scope);
            break;
        case 'recycle-berry':
            if (pokelar_battle_held_berry_blocked($pdo,$state,$participant)) {
                throw new DomainException('Agitazione impedisce di consumare la Bacca riciclata.');
            }
            $berry = $state['usedBerries'][$value];
            $healing = $berry['rule']['hp'] ?? 0;
            pokelar_battle_eat_berry($pdo,$state,$participant,$pokemon,$berry['name'],$berry['rule'],$healing,$healing);
            $record['recycleBerryUses'] = ($record['recycleBerryUses'] ?? 0)+1;
            unset($record['recycleBerryRound']);
            break;
        case 'cud-chew':
            $berry = $record['cudChew'][$value];
            unset($record['cudChew'][$value]);
            pokelar_battle_apply_berry($pdo,$state,$participant,$pokemon,$berry['rule'],(int) $berry['healing'],$berry['name']);
            break;
        case 'gluttony':
            pokelar_battle_add_gluttony_berry($pdo,$state,$participant,$pokemon,$value);
            $record['gluttonyOptions'] = array_column(pokelar_battle_gluttony_options($pdo,$state,$participant,$pokemon),'item_name','id');
            break;
        case 'dancer':
            pokelar_battle_apply_dance($pdo,$state,$participant,$pokemon,$value);
            break;
        case 'escape-replacement':
            pokelar_battle_escape_replacement($pdo,$state,$participant,$value,$scope);
            break;
        case 'illusion':
            $record['illusionUsed'] = true;
            $state['illusions'][$key] = $record['illusionOptions'][$value];
            break;
        case 'imposter':
            pokelar_battle_imposter($pdo,$state,$participant,$pokemon,$value);
            break;
        case 'symbiosis':
            if (pokelar_battle_field_has_ability($pdo,$state,'dark-aura','auratetra')) {
                throw new DomainException('Auratetra impedisce la collaborazione tra alleati.');
            }
            $ally = $state['participants'][$value];
            $recipient = pokelar_battle_card($pdo,$state,$ally['pokemonId']);
            if (empty($ally['active']) || $ally['team'] !== $participant['team'] || ($recipient['hpCurrent'] ?? 0) <= 0 ||
                pokelar_battle_held_item($recipient)) throw new DomainException('L’alleato non può ricevere lo strumento.');
            $item = pokelar_battle_held_item($pokemon);
            if (!$item || pokelar_catalog_mega_equipment($pdo,(int)$item['heldItemId'],(string)$item['heldItemName'])) {
                throw new DomainException('Lo strumento non può essere trasferito.');
            }
            pokelar_battle_transfer_symbiosis($state,$participant,$item,$value);
            break;
        case 'magician':
            $opponent = $state['participants'][$value];
            $card = pokelar_battle_card($pdo,$state,$opponent['pokemonId']);
            $item = $card ? pokelar_battle_held_item($card) : null;
            $own = pokelar_battle_held_item($pokemon);
            if (empty($opponent['active']) || !$item ||
                pokelar_catalog_mega_equipment($pdo,(int)$item['heldItemId'],(string)$item['heldItemName']) ||
                ($own && pokelar_catalog_mega_equipment($pdo,(int)$own['heldItemId'],(string)$own['heldItemName'])) ||
                pokelar_battle_has_ability($card,'sticky-hold','antifurto')) {
                throw new DomainException('Lo strumento non può essere scambiato.');
            }
            $state['heldOverrides'][$card['dbId']] = pokelar_battle_held_item($pokemon) ?? [];
            $state['heldOverrides'][$pokemon['dbId']] = $item;
            unset($record['magicianChoices']);
            break;
        case 'ripen':
            $minimum = 1;
            $amount = filter_var($value,FILTER_VALIDATE_INT);
            if ($amount === false || $amount < $minimum || $amount > 999) throw new DomainException('Indica la cura stabilita dal Master.');
            $record['ripenHealing'] = $amount;
            break;
        case 'heavy-metal':
        case 'light-metal':
            if (!is_numeric($value) || !is_finite((float) $value) || (float) $value <= 0 ||
                ($pokemon['weightKg'] !== null && ($ability === 'heavy-metal' ?
                    (float) $value < $pokemon['weightKg'] : (float) $value > $pokemon['weightKg']))) {
                throw new DomainException('Indica un peso positivo coerente con l’abilità.');
            }
            $record['abilityWeight'] = ['ability'=>$ability,'kg'=>(float) $value];
            break;
        case 'stance-change':
            if (!pokelar_battle_set_form($pdo,$state,$participant,$pokemon,$value === 'blade' ? 'aegislash-blade' : '',false,null,$scope)) {
                throw new DomainException('Forma di Aegislash assente nel catalogo.');
            }
            $record['stanceRound'] = $state['round'];
            break;
        case 'tera-shift':
            if ($value === 'transform' && !pokelar_battle_set_form($pdo,$state,$participant,$pokemon,'terapagos-terastal',true)) {
                throw new DomainException('Forma Teracristal assente nel catalogo.');
            }
            $record['teraShiftRound'] = $state['round'];
            break;
        case 'healer':
            if (pokelar_battle_field_has_ability($pdo,$state,'dark-aura','auratetra')) {
                throw new DomainException('Auratetra impedisce la collaborazione tra alleati.');
            }
            [$targetKey,$kind] = explode('|',$value,2);
            $ally = $state['participants'][$targetKey];
            $card = pokelar_battle_card($pdo,$state,$ally['pokemonId']);
            $statuses = array_map('pokelar_battle_status_key',pokelar_battle_statuses($card['statusCondition'] ?? ''));
            if (empty($ally['active']) || ($card['hpCurrent'] ?? 0) <= 0 || !in_array($kind,$statuses,true)) {
                throw new DomainException('Il problema di stato non è più presente su un alleato in campo.');
            }
            unset($record['healerRound'],$record['healerOptions']);
            $faces = pokelar_battle_opportunity(3,[],$card,false,false);
            $healed = in_array(6,$faces,true);
            if ($healed) pokelar_battle_remove_condition($pdo,$state,$ally,$card,$kind);
            return ['kind'=>'ability_choice','key'=>$key,'public'=>false,
                'label'=>'Curacuore · ' . $ally['name'] . ($healed ? ' · problema di stato curato' : ' · cura fallita'),
                'details'=>['opportunity'=>$faces]];
        case 'download':
            $record['abilityStats']['download'] = [$value=>1];
            $scanned = [];
            foreach ($state['participants'] as $member) {
                if ($member['team'] === $participant['team'] || empty($member['active']) || empty($member['pokemonId'])) continue;
                $card = pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope);
                if (($card['hpCurrent'] ?? 0) > 0) $scanned[] = $card['species'] . ' (' . $card['types'] . ')';
            }
            return ['kind'=>'ability_choice','key'=>$key,'public'=>false,'trainerId'=>$participant['trainerId'],
                'label'=>'Download · ' . $choice['options'][$value] . ($scanned ? ' · ' . implode(', ',$scanned) : '')];
        case 'costar':
            $ally = $state['participants'][$value];
            $card = pokelar_battle_card($pdo,$state,$ally['pokemonId'],$scope);
            if (($card['hpCurrent'] ?? 0) <= 0) throw new DomainException('L’alleato non è disponibile.');
            $positive = pokelar_battle_passive_ability_stats($state,$card);
            foreach ($state['combatEffects'][$value]['abilityStats'] ?? [] as $boost) {
                foreach ($boost as $stat=>$amount) if ($amount > 0) $positive[$stat] = max($positive[$stat] ?? 0,$amount);
            }
            foreach ($state['statEffects'][$value] ?? [] as $stat=>$directions) {
                $positive[$stat] = ($positive[$stat] ?? 0) + ($directions['up']['amount'] ?? 0);
            }
            if (!empty($state['combatEffects'][$value]['defiant'])) $positive['str'] = ($positive['str'] ?? 0)+2;
            if (!empty($state['combatEffects'][$value]['competitive'])) $positive['spe'] = ($positive['spe'] ?? 0)+2;
            if (!empty($state['combatEffects'][$value]['speedBoost'])) $positive['dex'] = ($positive['dex'] ?? 0)+
                $state['combatEffects'][$value]['speedBoost'];
            $positive = array_filter($positive,static fn(int $amount): bool => $amount > 0);
            if (!$positive) throw new DomainException('L’alleato non ha aumenti da copiare.');
            $record['abilityStats']['costar'] = $positive;
            $record['copiedAlly'] = true;
            break;
        case 'gorilla-tactics':
            $record['gorillaMove'] = (int) $value;
            $record['abilityStats']['gorilla-tactics'] = ['str'=>1];
            break;
        case 'frisk':
        case 'forewarn':
            $opponent = pokelar_battle_card($pdo,$state,$state['participants'][$value]['pokemonId'],$scope);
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
        'label'=>$participant['name'] . ' · ' . $choice['label'] . ($value === '' ? '' : ' · ' . ($choice['options'][$value] ?? $value))];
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

function pokelar_battle_forced_critical(array $attacker, array $target, array $source, array $victim, array $move, array $rules = []): int
{
    if (pokelar_battle_is_support($move) || !empty($move['declineCritical']) || pokelar_battle_critical_blocked($target)) return 0;
    $intrinsic = (bool)pokelar_battle_mechanics($rules,'forcedCritical');
    $merciless = ($source['team'] ?? null) !== ($victim['team'] ?? null) &&
        pokelar_battle_has_ability($attacker,'merciless','spietatezza') &&
        array_intersect(['poison','toxic'],array_map('pokelar_battle_status_key',pokelar_battle_statuses($target['statusCondition'] ?? '')));
    if (!$intrinsic && !$merciless) return 0;
    return pokelar_battle_has_ability($attacker,'sniper','cecchino') ? 3 : 2;
}

function pokelar_battle_unaware_target(array $live, array $base): array
{
    $special = ($live['derived']['defenseMode'] ?? 'tabletop') === 'tabletop' ? 'vit' : 'ins';
    foreach (['defense'=>'vit','specialDefense'=>$special] as $defense=>$attribute) {
        if (isset($live['derived'][$defense],$live['stats'][$attribute],$base['stats'][$attribute])) {
            $live['derived'][$defense] = max(0,$live['derived'][$defense] + $base['stats'][$attribute] - $live['stats'][$attribute]);
        }
    }
    $live['stats'] = $base['stats'];
    return $live;
}

function pokelar_battle_damage_order_defense(PDO $pdo, array $state, array $source, array $victim, array $move, array $rules,
    array $attacker, array $target, int $critical,?string $scope=null): int
{
    $live = empty($victim['pokemonId'])?$target:pokelar_battle_live_pokemon($pdo,$state,$victim,$target,$scope);
    if (!empty($victim['pokemonId'])&&$source['team'] !== $victim['team'] && pokelar_battle_has_ability($attacker,'unaware','imprudenza')) {
        $live = pokelar_battle_unaware_target($live,pokelar_battle_effective_pokemon($target));
    }
    $defense = pokelar_battle_damage_defense($state,$move,$rules,$live,$attacker)['defense'];
    $liveAttacker = !empty($source['pokemonId']) ? pokelar_battle_live_pokemon($pdo,$state,$source,$attacker,$scope) : $attacker;
    $defense -= array_sum(pokelar_battle_mechanic_damage_dice($rules,$state,$liveAttacker,$live));
    $defense -= pokelar_battle_analytic($attacker,$source,$victim,$move);
    if (pokelar_battle_critical_blocked($target) || pokelar_battle_infatuated($state,$source['key'] ?? '',$victim['key'])) {
        return $defense + $critical;
    }
    return $defense - max(0,pokelar_battle_forced_critical($attacker,$target,$source,$victim,$move,$rules)-$critical);
}

function pokelar_battle_form_id(PDO $pdo, string $dex, string $form): ?int
{
    $query = $pdo->prepare('SELECT id FROM pokemon_species WHERE dex_number=? AND catalog_form_key=?');
    $query->execute([$dex,$form]);
    $id = $query->fetchColumn();
    return $id === false ? null : (int) $id;
}

function pokelar_battle_set_form(PDO $pdo, array &$state, array $participant, array $pokemon, string $form, bool $restore = false, ?string $rank = null,?string $scope=null): bool
{
    $id = $pokemon['dbId'];
    if($scope!==null){
        pokelar_battle_assert_scoped_ability_roster($pdo,$state,$scope);
        if(($state['participants'][$participant['key']]??null)!==$participant||($participant['pokemonId']??null)!==$id)
            throw new DomainException('Forma del Pokémon non disponibile.',409);
        $current=pokelar_battle_card($pdo,$state,$id,$scope);
        if(!$current)throw new DomainException('Pokémon non disponibile.',404);
        $pokemon=$current;
        // Full heal/status restoration across an existing form requires the
        // remaining scoped status and closeout conversions. Never silently
        // apply a partial restoration or route it through a legacy writer.
        if($restore)pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    }
    if (isset($state['battleForms'][$id]['mega'])) return false;
    $species = pokelar_battle_form_id($pdo,'#' . ltrim((string) $pokemon['dexNumber'],'#'),$form);
    if ($species === null) return false;
    $override = ['speciesId'=>$species,'slug'=>$form,'rank'=>$rank];
    $new = pokelar_admin_fetch_single_pokemon($pdo,$id,$override,$scope);
    if($scope!==null&&!$new)throw new DomainException('Forma non disponibile.',409);
    if (pokelar_battle_has_ability($pokemon,'stance-change','accendilotta')) {
        $override['sharedHp'] = max($pokemon['hpMax'],$new['hpMax']);
        if (!isset($state['battleForms'][$id])) {
            $opposite = pokelar_battle_form_id($pdo,'#681',$form === '' ? 'aegislash-blade' : '');
            if ($opposite !== null) {
                $other = pokelar_admin_fetch_single_pokemon($pdo,$id,['speciesId'=>$opposite],$scope);
                if($scope!==null&&!$other)throw new DomainException('Forma alternativa non disponibile.',409);
                $override['sharedHp'] = max($override['sharedHp'],$other['hpMax']);
            }
            if ($pokemon['hpCurrent'] > 0 && $override['sharedHp'] > $pokemon['hpMax']) {
                $pdo->prepare('UPDATE trainer_pokemon SET hp_current=? WHERE id=?'.($scope!==null?' AND campaign_id=?':''))
                    ->execute([$pokemon['hpCurrent'] + $override['sharedHp'] - $pokemon['hpMax'],$id,...($scope!==null?[$scope]:[])]);
            }
        }
    }
    $state['battleForms'][$id] = $override;
    if ($restore) {
        pokelar_battle_apply_status($pdo,$state,$participant['key'],$new,'Sano');
        $pdo->prepare('UPDATE trainer_pokemon SET hp_current=?,will_current=? WHERE id=?')
            ->execute([pokelar_battle_form_restore_hp($pdo,$pokemon,$new),$new['willMax'],$id]);
        $state['will'][$participant['key']]['spentLast'] = false;
    }
    return true;
}

function pokelar_battle_commander(PDO $pdo, array &$state,?string $scope=null): array
{
    if($scope!==null)pokelar_battle_assert_scoped_ability_roster($pdo,$state,$scope);
    $messages = [];
    foreach (pokelar_battle_roster_abilities($pdo,$state,$state['participants'],$scope) as $key=>$slugs) {
        if (!array_intersect(['commander','torre-di-comando'],$slugs) || !empty($state['combatEffects'][$key]['commanderTarget'])) continue;
        $participant = $state['participants'][$key];
        $options = [];
        foreach ($state['participants'] as $ally) {
            if ($ally['key'] === $key || $ally['team'] !== $participant['team'] || empty($ally['active']) || empty($ally['pokemonId'])) continue;
            $card = pokelar_battle_card($pdo,$state,$ally['pokemonId'],$scope);
            if (($card['hpCurrent'] ?? 0) > 0 && (int) ltrim((string) $card['dexNumber'],'#') === 977) $options[$ally['key']] = $ally['name'];
        }
        if (count($options) === 1) {
            $allyKey = array_key_first($options);
            pokelar_battle_pair_commander($pdo,$state,$key,$allyKey,$scope);
            $messages[] = $participant['name'] . ' · Torre di Comando · ' . $options[$allyKey];
        } else {
            $state['combatEffects'][$key]['commanderOptions'] = $options;
        }
    }
    return $messages;
}

function pokelar_battle_pair_commander(PDO $pdo, array &$state, string $commander, string $dondozo,?string $scope=null): void
{
    if($scope!==null){
        pokelar_battle_assert_scoped_ability_roster($pdo,$state,$scope);
        $source=$state['participants'][$commander]??[];
        $target=$state['participants'][$dondozo]??[];
        $battle=$state['sceneBattleId']??null;
        if($commander===$dondozo||empty($source['active'])||empty($target['active'])||
            empty($source['pokemonId'])||empty($target['pokemonId'])||
            ($source['team']??null)!==($target['team']??null)||!is_int($battle)||$battle<1)
            throw new DomainException('Torre di Comando non disponibile.',409);
        $q=$pdo->prepare('SELECT id FROM battle_encounters WHERE id=? AND campaign_id=?');
        $q->execute([$battle,$scope]);
        if(!$q->fetchColumn())throw new DomainException('Combattimento non disponibile.',404);
        $sourceCard=pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope);
        $targetCard=pokelar_battle_card($pdo,$state,$target['pokemonId'],$scope);
        if(!$sourceCard||!$targetCard||$sourceCard['hpCurrent']<=0||$targetCard['hpCurrent']<=0||
            !pokelar_battle_has_ability($sourceCard,'commander','torre-di-comando')||
            (int)ltrim((string)$targetCard['dexNumber'],'#')!==977||
            (($targetCard['battleProfile']['commanderScene']??$battle)!==$battle))
            throw new DomainException('Torre di Comando non disponibile.',409);
    }
    $state['combatEffects'][$commander]['commanderTarget'] = $dondozo;
    unset($state['combatEffects'][$commander]['commanderOptions']);
    $state['combatEffects'][$dondozo]['commanderBlocked'] = true;
    $battle = $state['sceneBattleId'] ?? null;
    if ($battle !== null) {
        $member = $state['participants'][$dondozo];
        $card = pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope);
        $profile = $card['battleProfile'];
        $profile['commanderScene'] ??= $battle;
        pokelar_battle_store_ability_profile($pdo,$card['dbId'],$profile,$scope);
    }
    $state['combatEffects'][$dondozo]['abilityStats']['commander'] =
        array_fill_keys([...array_keys(POKELAR_ATTRIBUTES),'defense','specialDefense'],2);
}

function pokelar_battle_release_commander(PDO $pdo, array $state, int $battle,?string $scope=null): void
{
    foreach ($state['participants'] as $participant) {
        if (empty($participant['pokemonId'])) continue;
        $card = pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope);
        $profile = $card['battleProfile'] ?? [];
        if (($profile['commanderScene'] ?? null) !== $battle) continue;
        unset($profile['commanderScene']);
        pokelar_battle_store_ability_profile($pdo,$card['dbId'],$profile,$scope);
    }
}

function pokelar_battle_ice_face(array $pokemon): bool
{
    return (int) ltrim((string) ($pokemon['dexNumber'] ?? ''),'#') === 875 &&
        pokelar_battle_has_ability($pokemon,'ice-face','gelofaccia') &&
        !str_contains(pokelar_slug($pokemon['species'] ?? ''),'no-ice');
}

function pokelar_battle_ice_weather(PDO $pdo, array &$state,?string $scope=null): void
{
    $cold = in_array(pokelar_battle_weather($state),['neve','grandine','bufera'],true);
    foreach ($state['participants'] as $key=>$participant) {
        if (empty($participant['active']) || empty($participant['pokemonId'])) {
            unset($state['combatEffects'][$key]['iceColdSince']);
            continue;
        }
        $pokemon = pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope);
        if (!$cold || ($pokemon['hpCurrent'] ?? 0) <= 0 ||
            !pokelar_battle_has_ability($pokemon,'ice-face','gelofaccia') || pokelar_battle_ice_face($pokemon)) {
            unset($state['combatEffects'][$key]['iceColdSince']);
            continue;
        }
        $state['combatEffects'][$key]['iceColdSince'] ??=
            $state['round'] + (int) (!empty($state['turnSequence']) ||
                !empty($state['combatEffects'][$key]['iceBrokenRound']) && $state['combatEffects'][$key]['iceBrokenRound'] === $state['round'] ||
                ($state['combatEffects'][$key]['enteredRound'] ?? 0) === $state['round'] && $state['round'] !== 1);
    }
}

function pokelar_battle_arrive_school(PDO $pdo, array &$state, array $participant, array $pokemon,?string $scope=null): bool
{
    $rank = pokelar_rank_index($pokemon['rank']);
    if ($rank === null || !pokelar_battle_set_form($pdo,$state,$participant,$pokemon,'wishiwashi-school',false,POKELAR_RANKS[min(7,$rank+2)]['name'],$scope)) return false;
    $new = pokelar_battle_card($pdo,$state,$pokemon['dbId'],$scope);
    $pdo->prepare('UPDATE trainer_pokemon SET hp_current=? WHERE id=?'.($scope!==null?' AND campaign_id=?':''))->execute([pokelar_battle_form_restore_hp($pdo,$pokemon,$new,$scope),$pokemon['dbId'],...($scope!==null?[$scope]:[])]);
    unset($state['combatEffects'][$participant['key']]['schoolingDue'],$state['combatEffects'][$participant['key']]['schoolingCancelled']);
    return true;
}

function pokelar_battle_form_round(PDO $pdo, array &$state,?string $scope=null): array
{
    if($scope!==null)pokelar_battle_assert_scoped_ability_roster($pdo,$state,$scope);
    $messages = [];
    foreach ($state['participants'] as $participant) {
        if (empty($participant['active']) || empty($participant['pokemonId'])) continue;
        $pokemon = pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope);
        if (($pokemon['hpCurrent'] ?? 0) <= 0) continue;
        $slug = $state['battleForms'][$pokemon['dbId']]['slug'] ?? null;
        if (($state['combatEffects'][$participant['key']]['schoolingDue'] ?? PHP_INT_MAX) <= $state['round'] + 1 &&
            $pokemon['hpCurrent'] * 2 <= $pokemon['hpMax'] && pokelar_battle_has_ability($pokemon,'schooling','banco') &&
            pokelar_battle_arrive_school($pdo,$state,$participant,$pokemon,$scope)) {
            $messages[] = $participant['name'] . ' · Banco · Forma Banco';
        }
        if ((int) ltrim((string) ($pokemon['dexNumber'] ?? ''),'#') === 555 &&
            $pokemon['hpCurrent'] * 2 <= $pokemon['hpMax'] && pokelar_battle_has_ability($pokemon,'zen-mode','stato-zen') &&
            !str_contains(pokelar_slug($pokemon['species'] ?? ''),'zen')) {
            $form = str_contains(pokelar_slug($pokemon['species'] ?? ''),'galarian') ? 'darmanitan-galarian-zen' : 'darmanitan-zen';
            if (pokelar_battle_set_form($pdo,$state,$participant,$pokemon,$form,false,null,$scope)) {
                $profile = $pokemon['battleProfile'];
                $profile['battlePersistentForm'] = $state['battleForms'][$pokemon['dbId']] +
                    ['expiresAt'=>(new DateTimeImmutable('tomorrow',new DateTimeZone('Europe/Rome')))->getTimestamp()];
                unset($state['battleForms'][$pokemon['dbId']]);
                pokelar_battle_store_ability_profile($pdo,$pokemon['dbId'],$profile,$scope);
                $messages[] = $participant['name'] . ' · Stato Zen';
            }
        }
        if (($state['combatEffects'][$participant['key']]['iceColdSince'] ?? PHP_INT_MAX) <= $state['round'] &&
            !pokelar_battle_ice_face($pokemon) && pokelar_battle_set_form($pdo,$state,$participant,$pokemon,'',false,null,$scope)) {
            $state['combatEffects'][$participant['key']]['iceFaceHp'] = 2;
            $profile = $pokemon['battleProfile'];
            unset($profile['battlePersistentForm']);
            pokelar_battle_store_ability_profile($pdo,$pokemon['dbId'],$profile,$scope);
            $messages[] = $participant['name'] . ' · Gelofaccia · blocco di ghiaccio ripristinato';
        }
        if (pokelar_battle_has_ability($pokemon,'hunger-switch','pancialterna')) {
            $hungry = $slug === 'morpeko-hangry' || ($slug === null && str_contains(pokelar_slug($pokemon['species'] ?? ''),'hangry'));
            if (pokelar_battle_set_form($pdo,$state,$participant,$pokemon,$hungry ? '' : 'morpeko-hangry',false,null,$scope)) {
                $messages[] = $participant['name'] . ' · ' . ($hungry ? 'Forma Pienapancia' : 'Forma Panciavuota');
            }
        }
        if ($pokemon['hpCurrent'] * 2 > $pokemon['hpMax'] || !pokelar_battle_has_ability($pokemon,'power-construct','sciamefusione')) continue;
        $species = pokelar_progression_species($pdo,$pokemon['speciesId']);
        $next = match ($species['catalog_form_key'] ?? null) {'zygarde-10'=>'', ''=>'zygarde-100', default=>null};
        if ($next !== null && pokelar_battle_set_form($pdo,$state,$participant,$pokemon,$next,true,null,$scope)) {
            $profile = $pokemon['battleProfile'];
            $profile['battlePersistentForm'] = $state['battleForms'][$pokemon['dbId']];
            pokelar_battle_store_ability_profile($pdo,$pokemon['dbId'],$profile,$scope);
            $messages[] = $participant['name'] . ' · Sciamefusione · PS, Volontà e stati ripristinati';
        }
    }
    return $messages;
}

function pokelar_battle_card(PDO $pdo, array $state, int $id,?string $scope=null): ?array
{
    $form = $state['battleForms'][$id] ?? [];
    $pokemon = pokelar_admin_fetch_single_pokemon($pdo,$id,$form,$scope);
    if (!$pokemon) return null;
    if(isset($state['combatRules']['defenseMode'])&&$pokemon['derived']['defenseMode']!==$state['combatRules']['defenseMode']){
        $derived=pokelar_derived($pokemon['stats'],$pokemon['skills'],$pokemon['rank'],null,$state['combatRules']['defenseMode']);
        unset($derived['maxHp'],$derived['maxWill']);
        $pokemon['derived']=array_replace($pokemon['derived'],$derived);
    }
    $originalOwner=$pokemon['trainerId'];
    $pokemon['abilities']=$form['mega']['abilities'] ?? pokelar_battle_selected_abilities($state,$id);
    if (str_starts_with($form['slug'] ?? '','terapagos-terastal') &&
        pokelar_battle_has_ability($pokemon,'tera-shift','teramorfosi')) {
        $pokemon['abilities'] = [['name'=>'Teraguscio','nameEn'=>'Tera Shell','isActive'=>true]];
    }
    $memberKey='';
    foreach ($state['participants'] as $key=>$participant) {
        if (($participant['pokemonId'] ?? null) !== $id) continue;
        $memberKey=$key;
        if (!empty($state['combatEffects'][$key]['highCriticalScene'])) $pokemon['_battleHighCritical']=true;
        $weight = $state['combatEffects'][$key]['abilityWeight'] ?? null;
        if ($weight) $pokemon['abilityWeight'] = $weight['kg'];
        if (($state['combatEffects'][$key]['groundVulnerableUntil'] ?? -1) >= ($state['round'] ?? 0)) $pokemon['_battleGroundVulnerable'] = true;
        break;
    }
    if (isset($state['transformations'][$id]) && empty($form['mega'])) {
        $pokemon = array_replace($pokemon,$state['transformations'][$id]);
        $derived = pokelar_derived($pokemon['stats'],$pokemon['skills'],$pokemon['rank'],null,$pokemon['derived']['defenseMode']);
        unset($derived['maxHp'],$derived['maxWill']);
        $pokemon['derived'] = array_replace($pokemon['derived'],$derived);
    }
    if (isset($state['heldOverrides'][$id])) {
        $pokemon = array_replace($pokemon,['heldItemName'=>null,'heldItemId'=>null,'heldInventoryId'=>null],$state['heldOverrides'][$id]);
    }
    $pokemon = pokelar_battle_apply_inherited($pokemon);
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
    if (pokelar_battle_ice_face($pokemon)) {
        foreach ($state['participants'] as $key=>$participant) {
            if (($participant['pokemonId'] ?? null) !== $id || empty($participant['active'])) continue;
            $ice = $state['combatEffects'][$key]['iceFaceHp'] ?? 2;
            if ($pokemon['hpCurrent'] > 0) $pokemon['hpCurrent'] += $ice;
            $pokemon['hpMax'] += 2;
            $pokemon['iceFaceHp'] = $ice;
            break;
        }
    }
    if (pokelar_battle_field_has($state,'gravity')) {
        $pokemon['_battleGravity']=true;
        $pokemon['_battleGroundVulnerable']=true;
    }
    $pokemon['_battleGrassTerrain']=pokelar_battle_terrain_type($state)==='grass';
    $pokemon['_battleChanceDice']=pokelar_battle_field_has($state,'chanceDice') ? 2 : 0;
    $pokemon['_battleMagicRoom'] = pokelar_battle_item_restricted($state,['pokemonId'=>$id]);
    if (isset($state['moveTypeChanges'][$id])) $pokemon=pokelar_battle_combat_type($state,$memberKey,$pokemon);
    if($scope!==null){
        if($pokemon['dbId']!==$id||$pokemon['trainerId']!==$originalOwner)throw new DomainException('Riferimento alla scheda non valido.',409);
        if(!empty($pokemon['heldItemId'])&&!pokelar_cam_item_access($pdo,['campaignId'=>$scope],$pokemon['heldItemId']))
            throw new DomainException('Equipaggiamento da verificare.',409);
        if(!empty($pokemon['heldInventoryId'])){
            $owner=(int)($pokemon['inventoryOwner']??$pokemon['trainerId']??0);
            pokelar_cam_inventory_guard($pdo,$owner,(int)$pokemon['heldInventoryId'],$scope);
            $q=$pdo->prepare('SELECT i.id FROM trainer_inventory ti'.pokelar_item_catalog_join(true).' WHERE ti.id=? AND ti.trainer_id=?');
            $q->execute([$pokemon['heldInventoryId'],$owner]);$catalog=$q->fetchColumn();
            if($catalog===false||(int)$catalog!==(int)($pokemon['heldItemId']??0))throw new DomainException('Equipaggiamento da verificare.',409);
        }
    }
    return pokelar_item_held_card($pdo,pokelar_battle_closeout_card($state,$pokemon),$state,$scope);
}

function pokelar_battle_sync_gas(PDO $pdo, array &$state,?string $scope=null): void
{
    $state['gasTeams'] = [];
    $teams = [];
    foreach (pokelar_battle_roster_abilities($pdo,$state,$state['participants'] ?? [],$scope) as $key=>$slugs) {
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

function pokelar_battle_ally_status_blocked(PDO $pdo, array $state, array $recipient, array $source, string $kind,?string $scope=null): bool
{
    if ($kind === 'sleep' && pokelar_battle_team_protected_in_scope($pdo,$state,$recipient,$scope,'sweet-veil','dolcevelo')) return true;
    if (in_array($kind,['poison','toxic'],true) && pokelar_battle_team_protected_in_scope($pdo,$state,$recipient,$scope,'pastel-veil','pastelvelo')) return true;
    if ($kind === 'attraction' && pokelar_battle_team_protected_in_scope($pdo,$state,$recipient,$scope,'aroma-veil','aromavelo')) return true;
    return $source['team'] !== $recipient['team'] && (POKELAR_BATTLE_CONDITIONS[$kind][1] ?? 'volatile') !== 'volatile' &&
        pokelar_battle_team_protected_in_scope($pdo,$state,$recipient,$scope,'flower-veil','fiorvelo');
}

function pokelar_battle_roster_abilities(PDO $pdo, array $state, array $members,?string $scope=null): array
{
    $result=[];
    foreach ($members as $member) {
        if (empty($member['active']) || empty($member['pokemonId'])) continue;
        // Same selected/replaced/suppressed abilities as every combat card.
        $card=pokelar_battle_card($pdo,$state,(int)$member['pokemonId'],$scope);
        if (!$card || $card['hpCurrent']<=0) continue;
        $names=[];
        foreach ($card['abilities'] ?? [] as $ability) if (!empty($ability['isActive'])) {
            $names=[...$names,$ability['slug'] ?? null,$ability['nameEn'] ?? null,$ability['name'] ?? null,$ability['catalogName'] ?? null];
        }
        $result[$member['key']]=array_values(array_unique(array_map('pokelar_slug',array_filter($names))));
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

function pokelar_battle_sync_teraform_zero(PDO $pdo, array &$state,?string $scope=null): bool
{
    $state['terrainSuppressed'] = false;
    foreach (pokelar_battle_roster_abilities($pdo,$state,$state['participants'],$scope) as $key=>$abilities) {
        if (!array_intersect(['teraform-zero','zeroformazione'],$abilities)) continue;
        $pokemon = pokelar_battle_card($pdo,$state,$state['participants'][$key]['pokemonId'],$scope);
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
