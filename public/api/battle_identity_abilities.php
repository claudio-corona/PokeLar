<?php
declare(strict_types=1);

// Internal battle ability hooks require the existing campaign transaction.
function pokelar_battle_assert_scoped_ability_roster(PDO $pdo,array $state,string $scope):void
{
    if(!$pdo->inTransaction())throw new LogicException('Scoped ability requires context lock');
    $q=$pdo->prepare('SELECT p.trainer_id FROM trainer_pokemon p LEFT JOIN trainers t
        ON t.id=p.trainer_id AND t.campaign_id=p.campaign_id
        WHERE p.id=? AND p.campaign_id=? AND (p.trainer_id IS NULL OR (t.id IS NOT NULL AND t.is_archived=0)) FOR UPDATE');
    $seen=[];
    foreach($state['participants'] as $key=>$member){
        if(($member['kind']??null)!=='pokemon'&&empty($member['pokemonId']))continue;
        $id=$member['pokemonId']??null;
        if(!is_int($id)||$id<1||($member['kind']??null)!=='pokemon'||
            ($member['sourceId']??null)!==$id||($member['key']??null)!==$key||isset($seen[$id]))
            throw new DomainException('Schieramento Pokémon da verificare.',409);
        $seen[$id]=true;
        $q->execute([$id,$scope]);$row=$q->fetch(PDO::FETCH_ASSOC);
        if(!$row)throw new DomainException('Pokémon non disponibile.',404);
        $owner=$row['trainer_id']===null?null:(int)$row['trainer_id'];
        if($owner!==($member['trainerId']??null))throw new DomainException('Proprietà Pokémon cambiata.',409);
    }
}

function pokelar_battle_entry_identity_choices(PDO $pdo, array &$state, array $participant, array $pokemon,?string $scope=null): void
{
    $record = &$state['combatEffects'][$participant['key']];
    if (!empty($participant['trainerId']) && pokelar_battle_has_ability($pokemon,'illusion','illusione')) {
        $query = $pdo->prepare('SELECT id,name,nickname,species_name,'.($scope!==null?'NULL AS sprite_url':'sprite_url').' FROM trainer_pokemon
            WHERE trainer_id=? AND id<>? AND is_reserve=0'.($scope!==null?' AND campaign_id=?':'').' ORDER BY slot_number,id');
        $query->execute([$participant['trainerId'],$pokemon['dbId'],...($scope!==null?[$scope]:[])]);
        $record['illusionOptions'] = array_column($query->fetchAll(),null,'id');
    }
    if (pokelar_battle_has_ability($pokemon,'hospitality','ospitalita')) {
        $record['hospitalityOptions'] = [];
        foreach ($state['participants'] as $candidate) {
            if ($candidate['key'] === $participant['key'] || $candidate['team'] !== $participant['team'] ||
                empty($candidate['active']) || empty($candidate['pokemonId'])) continue;
            $card = pokelar_battle_card($pdo,$state,$candidate['pokemonId'],$scope);
            if (($card['hpCurrent'] ?? 0) <= 0) continue;
            $maximum = min(3,$card['hpMax']-$card['hpCurrent']-($state['combatEffects'][$candidate['key']]['lethalHp'] ?? 0));
            for ($hp=1;$hp<=$maximum;$hp++) {
                $record['hospitalityOptions'][$candidate['key'] . '|' . $hp] = $candidate['name'] . ' · ' . $hp . ' PS';
            }
        }
        unset($record['hospitalityUsed']);
    }
    if (pokelar_battle_has_ability($pokemon,'imposter','sosia')) {
        $options = [];
        foreach ($state['participants'] as $candidate) {
            if ($candidate['key'] === $participant['key'] || empty($candidate['active']) || empty($candidate['pokemonId'])) continue;
            $card = pokelar_battle_card($pdo,$state,$candidate['pokemonId'],$scope);
            if (($card['hpCurrent'] ?? 0) > 0) $options[$candidate['key']] = $candidate['name'];
        }
        $record['imposterOptions'] = $options;
    }
}

function pokelar_battle_imposter(PDO $pdo, array &$state, array $participant, array $pokemon, string $target, bool $fromAbility=true): void
{
    $opponent = $state['participants'][$target];
    $card = pokelar_battle_card($pdo,$state,$opponent['pokemonId']);
    if (empty($opponent['active']) || ($card['hpCurrent'] ?? 0) <= 0) throw new DomainException('Il Pokémon da copiare non è più in campo.');
    $card=pokelar_item_unproject_held($card);
    $card['_heldEffects']=array_values(array_filter($card['_heldEffects'] ?? [],static fn($e)=>!in_array($e['kind'],['stat','chosenStat'],true)));
    $card = pokelar_battle_live_pokemon($pdo,$state,$opponent,$card);
    $learned = array_filter($card['moves'],static fn(array $move): bool => !empty($move['isLearned']));
    foreach ($pokemon['moves'] as $ownMove) {
        if ((pokelar_battle_move_rules($pdo,$ownMove)['slug'] ?? '') === 'transform') {
            $learned[] = array_replace($ownMove,['isLearned'=>true]);
            break;
        }
    }
    $id = $pokemon['dbId'];
    // A copied statistic must not retain the opponent's equipment bonus.
    foreach ($card['_heldStatBonuses'] ?? [] as $stat=>$amount) {
        if (isset($card['stats'][$stat])) $card['stats'][$stat]-=$amount;
    }
    if ($fromAbility) $state['combatEffects'][$participant['key']]['imposterUsed'] = true;
    $state['transformations'][$id] = [
        'species'=>$card['species'],'formName'=>$card['formName'],'spriteUrl'=>$card['spriteUrl'],'types'=>$card['types'],
        'stats'=>array_intersect_key($card['stats'],POKELAR_ATTRIBUTES) + $pokemon['stats'],
        'moves'=>array_values($learned),
    ];
    $state['abilityOverrides'][$id] = $card['abilities'];
    $state['statEffects'][$participant['key']] = [];
    unset($state['combatEffects'][$participant['key']]['abilityStats']);
}

function pokelar_battle_escape_replacement(PDO $pdo, array &$state, array $participant, string $choice,?string $scope=null): ?string
{
    $key = $participant['key'];
    // A replacement is a server-owned roster operation. Validate every
    // participant and the incoming candidate before modifying the old one.
    if($scope!==null){
        pokelar_battle_assert_scoped_ability_roster($pdo,$state,$scope);
        if(($state['participants'][$key]??null)!==$participant||empty($participant['active'])||empty($participant['pokemonId']))
            throw new DomainException('Pokémon da ritirare non disponibile.',409);
        if($choice!=='none'){
            if(!empty($participant['trainerId'])){
                if(!ctype_digit($choice)||strlen($choice)>10||(int)$choice<1||(int)$choice>4294967295)
                    throw new DomainException('Sostituto non valido.',400);
                [, $existing]=pokelar_battle_deploy_candidate($pdo,$state['participants'],$participant['trainerId'],(int)$choice,$state,$scope);
                if($existing!==null&&($state['participants'][$existing]['team']??null)!==$participant['team'])
                    throw new DomainException('Sostituto in un altro schieramento.',409);
            }else{
                $alternative=$state['participants'][$choice]??[];
                if(empty($alternative['pokemonId'])||!empty($alternative['active'])||
                    ($alternative['team']??null)!==$participant['team']||
                    (pokelar_battle_card($pdo,$state,$alternative['pokemonId'],$scope)['hpCurrent']??0)<=0)
                    throw new DomainException('Sostituto non disponibile.',409);
            }
        }
        // Validate the post-switch official lineup before fury or other
        // closeout hooks can persist any changes.
        $candidateState=$state;
        $candidateState['participants'][$key]['active']=false;
        if($choice!=='none'){
            if(!empty($participant['trainerId'])){
                [$source,$existing]=pokelar_battle_deploy_candidate($pdo,$state['participants'],$participant['trainerId'],(int)$choice,$state,$scope);
                $enter=$existing??'__scope_preview__';
                if($existing===null)$candidateState['participants'][$enter]=pokelar_battle_participant($enter,$source,'pokemon',$participant['team'],false,true);
            }else $enter=$choice;
            $candidateState['participants'][$enter]['active']=true;
        }
        pokelar_battle_validate_official_lineup($candidateState);
    }
    pokelar_battle_closeout_end_fury($pdo,$state,$participant,$scope);
    $state['participants'][$key]['active'] = false;
    unset($state['combatEffects'][$key]['escapeOptions']);
    if ($choice === 'none') return null;
    if (!empty($participant['trainerId'])) {
        [$pokemon,$existing] = pokelar_battle_deploy_candidate($pdo,$state['participants'],$participant['trainerId'],(int)$choice,$state,$scope);
        $entering = $existing ?? pokelar_battle_participant_key();
        if ($existing === null) {
            $state['participants'][$entering] = pokelar_battle_participant($entering,$pokemon,'pokemon',$participant['team'],false,true);
        }
    } else {
        $entering = $choice;
        $alternative = $state['participants'][$entering];
        if (!empty($alternative['active']) || $alternative['team'] !== $participant['team'] ||
            (pokelar_battle_card($pdo,$state,$alternative['pokemonId'],$scope)['hpCurrent'] ?? 0) <= 0) {
            throw new DomainException('Il Pokémon non può sostituire chi si ritira.');
        }
    }
    $state['participants'][$entering]['active'] = true;
    pokelar_battle_v6_inherit_wish($state,$key,$entering);
    $state['combatEffects'][$entering]['switchGeneration'] = ($state['combatEffects'][$entering]['switchGeneration'] ?? 0)+1;
    pokelar_battle_validate_official_lineup($state);
    return $entering;
}

function pokelar_battle_escape_abilities(PDO $pdo, array &$state, array $previousParticipants,?string $scope=null): array
{
    if($scope!==null)pokelar_battle_assert_scoped_ability_roster($pdo,$state,$scope);
    $events = [];
    foreach ($state['participants'] as $key=>$participant) {
        if (empty($participant['active']) || empty($participant['pokemonId']) || empty($previousParticipants[$key]['active'])) continue;
        $pokemon = pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope);
        $label = match (true) {
            pokelar_battle_has_ability($pokemon ?? [],'wimp-out','fuggifuggi')=>'Fuggifuggi',
            pokelar_battle_has_ability($pokemon ?? [],'emergency-exit','passoindietro')=>'Passoindietro',
            default=>null,
        };
        if ($label === null || ($pokemon['hpCurrent'] ?? 0) <= 0) continue;
        $prior = $state['combatEffects'][$key]['escapePriorHp'] ?? $pokemon['hpMax'];
        $state['combatEffects'][$key]['escapePriorHp'] = $pokemon['hpCurrent'];
        if ($pokemon['hpCurrent'] * 2 > $pokemon['hpMax'] || $prior * 2 <= $pokemon['hpMax']) continue;
        $options = [];
        if (!empty($participant['trainerId'])) {
            $query = $pdo->prepare('SELECT id,COALESCE(NULLIF(nickname,\'\'),name) AS name FROM trainer_pokemon
                WHERE trainer_id=? AND hp_current>0 AND is_reserve=0'.($scope!==null?' AND campaign_id=?':'').' ORDER BY slot_number,id');
            $query->execute([$participant['trainerId'],...($scope!==null?[$scope]:[])]);
            $options = array_column($query->fetchAll(),'name','id');
            foreach ($state['participants'] as $candidate) {
                if (!empty($candidate['pokemonId']) && (!empty($candidate['active']) || ($scope!==null && $candidate['team']!==$participant['team']))) unset($options[$candidate['pokemonId']]);
            }
        } else {
            foreach ($state['participants'] as $candidate) {
                if (!empty($candidate['active']) || empty($candidate['pokemonId']) || $candidate['team'] !== $participant['team']) continue;
                $card = pokelar_battle_card($pdo,$state,$candidate['pokemonId'],$scope);
                if (($card['hpCurrent'] ?? 0) > 0) $options[$candidate['key']] = $candidate['name'];
            }
        }
        if (count($options) < 2) {
            pokelar_battle_escape_replacement($pdo,$state,$participant,(string) (array_key_first($options) ?? 'none'),$scope);
        } else {
            $state['combatEffects'][$key]['escapeOptions'] = $options;
        }
        $events[] = $participant['name'] . ' · ' . $label . ' · rientra nella Poké Ball';
    }
    return $events;
}

function pokelar_battle_inherited_abilities(array $profile): array
{
    return array_filter($profile['battleInheritedAbilities'] ?? [],
        static fn(array $entry): bool => ($entry['expiresAt'] ?? 0) > time() && !empty($entry['ability']));
}

function pokelar_battle_apply_inherited(array $pokemon): array
{
    $profile = $pokemon['battleProfile'] ?? [];
    $entries = pokelar_battle_inherited_abilities($profile);
    $active = $profile['battleInheritedActive'] ?? '';
    if (isset($entries[$active])) $pokemon['abilities'] = [$entries[$active]['ability']];
    return $pokemon;
}

function pokelar_battle_inheritance(PDO $pdo, array &$state,?string $scope=null): array
{
    if($scope!==null)pokelar_battle_assert_scoped_ability_roster($pdo,$state,$scope);
    $messages = [];
    foreach ($state['participants'] as $key=>$participant) {
        if (empty($participant['active']) || empty($participant['pokemonId'])) continue;
        $fainted = pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope);
        if (!$fainted || $fainted['hpCurrent'] > 0) {
            unset($state['combatEffects'][$key]['inheritanceHandled']);
            continue;
        }
        if (!empty($state['combatEffects'][$key]['inheritanceHandled'])) continue;
        $state['combatEffects'][$key]['inheritanceHandled'] = true;
        foreach ($state['participants'] as $ally) {
            if ($ally['key'] === $key || $ally['team'] !== $participant['team'] || empty($ally['active']) || empty($ally['pokemonId'])) continue;
            $onField = pokelar_battle_card($pdo,$state,$ally['pokemonId'],$scope);
            $recipient = $onField;
            if (($recipient['hpCurrent'] ?? 0) <= 0 || !empty($onField['abilitiesSuppressed'])) continue;
            $receiver = pokelar_battle_has_ability($recipient,'receiver','ricezione');
            if (!$receiver && !pokelar_battle_has_ability($recipient,'power-of-alchemy','forza-chimica')) continue;
            $profile = $recipient['battleProfile'];
            $entries = pokelar_battle_inherited_abilities($profile);
            if ($receiver && $entries) continue;
            foreach ($fainted['abilities'] ?? [] as $ability) {
                if (empty($ability['isActive'])) continue;
                $slug = pokelar_slug((string) ($ability['nameEn'] ?? $ability['name'] ?? ''));
                if ($slug === '' || in_array($slug,['receiver','ricezione','power-of-alchemy','forza-chimica'],true)) continue;
                $entries[$slug] = ['expiresAt'=>time()+86400,'ability'=>$ability];
                if ($receiver) {
                    $profile['battleInheritedActive'] = $slug;
                    break;
                }
            }
            if (!$entries) continue;
            $profile['battleInheritedAbilities'] = $entries;
            if (count($entries) === 1) $profile['battleInheritedActive'] = array_key_first($entries);
            pokelar_battle_store_ability_profile($pdo,$recipient['dbId'],$profile,$scope);
            $messages[] = $ally['name'] . ' · ' . ($receiver ? 'Ricezione' : 'Forza Chimica');
        }
    }
    return $messages;
}

function pokelar_battle_store_ability_profile(PDO $pdo, int $id, array $profile,?string $scope=null): void
{
    $pdo->prepare('UPDATE trainer_pokemon SET battle_profile_json=? WHERE id=?'.($scope!==null?' AND campaign_id=?':''))
        ->execute([json_encode($profile,JSON_THROW_ON_ERROR),$id,...($scope!==null?[$scope]:[])]);
}

function pokelar_battle_fusion_options(PDO $pdo, array $state, array $participant, array $pokemon,?string $scope=null): array
{
    if($scope!==null)pokelar_battle_assert_scoped_ability_roster($pdo,$state,$scope);
    if ((int) ltrim((string) $pokemon['dexNumber'],'#') !== 898 || !pokelar_battle_has_ability($pokemon,'as-one','sintonia-equina')) return [];
    $options = [];
    foreach ($state['participants'] as $candidate) {
        if ($candidate['team'] !== $participant['team'] || empty($candidate['active']) || empty($candidate['pokemonId'])) continue;
        $card = pokelar_battle_card($pdo,$state,$candidate['pokemonId'],$scope);
        if (($card['hpCurrent'] ?? 0) <= 0 || !in_array((int) ltrim((string) $card['dexNumber'],'#'),[896,897],true)) continue;
        foreach ($pokemon['abilities'] as $first=>$primary) {
            if (pokelar_battle_has_ability(['abilities'=>[array_replace($primary,['isActive'=>true])]],'as-one','sintonia-equina')) continue;
            foreach ($card['abilities'] as $second=>$partner) {
                $options[$candidate['key'] . '|' . $first . '|' . $second] =
                    $candidate['name'] . ' · ' . $primary['name'] . ' + ' . $partner['name'];
            }
        }
    }
    return $options;
}

function pokelar_battle_apply_fusion(PDO $pdo, array &$state, array $participant, array $pokemon, string $choice): void
{
    [$allyKey,$first,$second] = explode('|',$choice,3);
    $options = pokelar_battle_fusion_options($pdo,$state,$participant,$pokemon);
    if (!isset($options[$choice])) throw new DomainException('Il Pokémon alleato o le abilità non sono più disponibili.');
    $ally = $state['participants'][$allyKey];
    $card = pokelar_battle_card($pdo,$state,$ally['pokemonId']);
    $form = (int) ltrim((string) $card['dexNumber'],'#') === 896 ? 'calyrex-ice-rider' : 'calyrex-shadow-rider';
    if (!pokelar_battle_set_form($pdo,$state,$participant,$pokemon,$form)) {
        throw new DomainException('La forma congiunta è assente dal catalogo.');
    }
    $moves = [];
    foreach ([$pokemon,$card] as $component) {
        foreach ($component['moves'] as $move) {
            if (!empty($move['isLearned'])) $moves[$move['moveId'] ?? ('custom-' . $move['id'])] ??= $move;
        }
    }
    $id = $pokemon['dbId'];
    $state['transformations'][$id] = ['moves'=>array_values($moves)];
    $state['abilityOverrides'][$id] = [
        array_replace($pokemon['abilities'][$first],['isActive'=>true]),
        array_replace($card['abilities'][$second],['isActive'=>true]),
    ];
    $state['combatEffects'][$participant['key']]['fusionUsed'] = true;
    $state['participants'][$allyKey]['active'] = false;
}
