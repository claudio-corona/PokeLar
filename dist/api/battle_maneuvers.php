<?php
declare(strict_types=1);

function pokelar_battle_maneuver_card(PDO $pdo, array $state, array $member,?string $scope=null): array
{
    if (!empty($member['pokemonId'])) {
        $card = pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope) ?? [];
        return $card ? pokelar_battle_live_pokemon($pdo,$state,$member,$card,$scope) : [];
    }
    $traits = pokelar_battle_trainer_traits($pdo,(int)$member['trainerId'],$scope);
    $social=[];
    foreach (['tough'=>'tou','cool'=>'coo','beauty'=>'bea','cute'=>'cut','clever'=>'cle'] as $name=>$key) {
        if (isset($traits['social'][$name])) $social[$key]=$traits['social'][$name];
    }
    return (pokelar_battle_vitals($pdo,$member,false,$state,$scope) ?? []) + [
        'stats'=>($traits['attributes'] ?? []) + $social + ['spe'=>$traits['maneuverSpecial'] ?? null],
        'skills'=>$traits['skills'] ?? [],'derived'=>$traits['maneuverDerived'] ?? [],'statusCondition'=>'Sano',
    ];
}

function pokelar_battle_maneuver_guard(PDO $pdo, array $state, array $member,?string $scope=null): ?string
{
    foreach ($state['effects'] ?? [] as $effect) {
        if (empty($effect['grapple']) || $effect['owner'] !== $member['key']) continue;
        $target = $state['participants'][$effect['protectedKey']] ?? [];
        if (!empty($target['active']) && (pokelar_battle_vitals($pdo,$target,false,$state,$scope)['hpCurrent'] ?? 0)>0) return $effect['name'];
    }
    return null;
}

function pokelar_battle_maneuver_input(PDO $pdo, int $battleId, array &$state, array $source, array $card, string $kind, array $targets, array $body,?string $scope=null): array
{
    if($scope!==null&&($kind!=='flee'||!$pdo->inTransaction()))pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    $key = $source['key'];
    $reaction = in_array($kind,['cover-an-ally','help-another'],true);
    $hour = $kind==='stabilize-an-ally' ? pokelar_battle_campaign_hour($pdo) : null;
    foreach ($state['pending'] as $action) if ($action['key']===$key && !empty($action['maneuver'])) {
        throw new DomainException('Risolvi prima la manovra già in attesa.');
    }
    if (($state['maneuverUses'][$key][$kind] ?? null) === ($hour ?? $state['round'])) throw new DomainException('Manovra già utilizzata.');
    // A trainer outside the arena may escape on an owned Pokémon's turn.
    $turn=$state['participants'][$state['activeKey'] ?? ''] ?? [];
    $trainerFlee=$kind==='flee' && empty($source['pokemonId']) && empty($source['inArena']) &&
        !empty($source['trainerId']) && !empty($turn['active']) && !empty($turn['pokemonId']) &&
        $turn['trainerId']===$source['trainerId'] && $turn['team']===$source['team'];
    if ($kind!=='ambush' && !$reaction && !$trainerFlee && ($state['activeKey'] ?? $key)!==$key) throw new DomainException('Attendi il turno del combattente.');
    if ($kind==='ambush' && array_filter($state['participants'],static fn(array $p): bool => isset($p['initiative']))) {
        throw new DomainException('Dichiara Imboscata prima dell’iniziativa.');
    }
    if ($kind==='flee' && ($block=pokelar_battle_cannot_switch($pdo,$state,$source,$scope))) throw new DomainException($block.' impedisce la fuga.');
    if ($kind==='cover-an-ally' && !empty($source['pokemonId']) && ($card['loyalty'] ?? 0)<=2) throw new DomainException('Lealtà insufficiente per proteggere un alleato.');
    if (!in_array($kind,['flee','help-another'],true)) {
        $target = $state['participants'][$targets[0] ?? ''] ?? [];
        if (count($targets)!==1 || !$target || $target['key']===$key ||
            ($target['team']===$source['team']) !== in_array($kind,['cover-an-ally','stabilize-an-ally'],true)) {
            throw new DomainException('Scegli un bersaglio valido per la manovra.');
        }
        pokelar_battle_target_access($state,$source,$target);
    }
    $parentId = $body['maneuverAction'] ?? '';
    $parent = is_string($parentId) ? ($state['pending'][$parentId] ?? []) : [];
    if ($reaction) {
        $ally = $kind==='help-another' ? ($parent['key'] ?? '') : ($targets[0] ?? '');
        if (!$parent || $ally===$key || ($state['participants'][$ally]['team'] ?? null)!==$source['team']) throw new DomainException('Scegli l’azione e l’alleato coinvolto.');
        if ($kind==='help-another') pokelar_battle_target_access($state,$source,$state['participants'][$ally]);
        if (($parent['reactionRule']['timing'] ?? null)==='late') {
            throw new DomainException('Una manovra di Reazione normale non può rispondere a una Reazione tardiva.');
        }
        if ($kind==='help-another' && (isset($parent['roll']) || (($parent['kind'] ?? '')!=='move' && empty($parent['deferredSkill'])) ||
            isset($parent['maneuverHelp'][$key]) || count($parent['maneuverHelp'] ?? [])>=3 ||
            empty($parent['move']['accuracyFormula'] ?? $parent['deferredSkill']['formula'] ?? ''))) throw new DomainException('Il tiro dell’alleato non può ricevere altro Aiuto.');
        if ($kind==='cover-an-ally' && (!in_array($ally,$parent['targets'],true) || ($parent['kind'] ?? '')!=='move' ||
            pokelar_battle_is_support($parent['move']) || isset($parent['damageByTarget'][$ally]) ||
            isset($parent['responsesByTarget'][$ally]) || pokelar_battle_pending_responses($state,$parentId,$ally) ||
            ($state['participants'][$parent['key']]['team'] ?? null)===$source['team'])) throw new DomainException('L’attacco non può essere deviato.');
    }
    if ($kind!=='ambush') pokelar_battle_check_move_usage($pdo,$battleId,$state,$key,$kind,null,$reaction ? $parentId : null,$targets,$scope);
    $formula = match($kind) {
        'ambush'=>'Destrezza + Furtività','cover-an-ally'=>'Volontà','grapple'=>'Forza + Atletica/Lotta',
        'help-another'=>$parent['move']['accuracyFormula'] ?? $parent['deferredSkill']['formula'],'stabilize-an-ally'=>'Acume + Medicina','flee'=>'Destrezza + Atletica',
    };
    $pool = pokelar_battle_formula_pool($formula,$card);
    if ($pool===null || !is_array($body['roll'] ?? null)) throw new DomainException('Registra il tiro della manovra.');
    $input = $body['roll'];
    unset($input['ignorePain']);
    if ($kind==='flee' && pokelar_battle_has_ability($card,'run-away','fugafacile')) {
        $pool += $state['combatEffects'][$key]['runAwayDice'] ?? 0;
        unset($state['combatEffects'][$key]['runAwayDice']);
    }
    $input = array_replace($input,['pool'=>min(100,$pool),'automatic'=>0,'formula'=>$formula,
        'difficulty'=>in_array($kind,['ambush','help-another'],true) ? 1 : pokelar_battle_accuracy_minimum($pdo,$battleId,$state,$key,$scope)]);
    if ($kind==='help-another' && ($input['mode'] ?? '')==='successes') throw new DomainException('Indica le facce dei dadi per Aiutare un alleato.');
    $roll = $kind==='help-another' ? pokelar_battle_roll($input) : pokelar_battle_combat_roll($input,$state,$source,$card);
    if($scope!==null&&$roll['successes']>$roll['pool'])throw new DomainException('Successi superiori ai dadi disponibili.',400);
    return ['roll'=>$roll,'maneuverParent'=>$reaction ? $parentId : null,'maneuverHour'=>$hour]+($reaction ?
        ['reactionTo'=>$parentId,'reactionRoot'=>pokelar_battle_reaction_root($state,$parentId),'reactionRule'=>['timing'=>'early','number'=>1]] : []);
}

function pokelar_battle_maneuver_resolve(PDO $pdo, array &$state, array $source, array $pending, array $body, array $entry,?string $scope=null): array
{
    $kind = $pending['kind'];
    if($scope!==null&&($kind!=='flee'||!$pdo->inTransaction()))pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    $key = $source['key'];
    $targetKey = $pending['targets'][0] ?? '';
    $target = $state['participants'][$targetKey] ?? [];
    // Resolve against the same campaign hour and pre-initiative phase as the declaration.
    if ($kind==='stabilize-an-ally' && $pending['maneuverHour']!==pokelar_battle_campaign_hour($pdo)) {
        throw new DomainException('Ora di campagna cambiata: annulla e ripresenta Stabilizzare.');
    }
    if ($kind==='ambush' && array_filter($state['participants'],static fn(array $p):bool=>isset($p['initiative']))) {
        throw new DomainException('L’iniziativa è già stata registrata: annulla Imboscata.');
    }
    $successes = pokelar_battle_effective_successes($pending['roll']);
    $passed = $entry['decision']==='confirm' && $pending['roll']['passed'];
    if ($passed && $kind!=='flee') {
        $recipient = $kind==='help-another' ? ($state['pending'][$pending['maneuverParent']]['key'] ?? '') : $targetKey;
        if (empty($state['participants'][$recipient]['active'])) throw new DomainException('Il bersaglio della manovra non è più in campo.');
        pokelar_battle_target_access($state,$source,$state['participants'][$recipient]);
    }
    if ($passed && in_array($kind,['ambush','grapple','flee'],true)) {
        $opponents = $kind==='flee' ? array_filter($state['participants'],static fn(array $p): bool => !empty($p['active']) && $p['team']!==$source['team']) : [$targetKey=>$target];
        foreach ($opponents as $opponentKey=>$opponent) {
            $card = pokelar_battle_maneuver_card($pdo,$state,$opponent,$scope);
            if (($card['hpCurrent'] ?? 0)<=0) continue;
            $opposition = $body['opposition'][$opponentKey] ?? null;
            if ($opposition==='pass' && $kind==='flee') continue;
            if (!is_array($opposition)) throw new DomainException('Registra la resistenza di '.$opponent['name'].'.');
            $formula = match($kind) {
                'ambush'=>'Intuito + Allerta','flee'=>'Destrezza + Atletica',
                'grapple'=>match($opposition['attribute'] ?? null) {
                    'str'=>'Forza','dex'=>'Destrezza',default=>throw new DomainException('Scegli Forza o Destrezza per resistere.'),
                },
            };
            $roll = pokelar_battle_combat_roll(array_replace($opposition,['pool'=>pokelar_battle_formula_pool($formula,$card) ?? 0,
                'formula'=>$formula,'difficulty'=>1,'automatic'=>0,'ignorePain'=>false]),$state,$opponent,$card);
            if($scope!==null&&$roll['successes']>$roll['pool'])throw new DomainException('Successi superiori ai dadi disponibili.',400);
            $entry['details']['opposition'][$opponentKey]=$roll;
            if ($successes<=pokelar_battle_effective_successes($roll)) $passed=false;
        }
    }
    if ($passed && $kind==='stabilize-an-ally') {
        $wounds = pokelar_battle_wounds($pdo,$state,$target);
        $lethal = $wounds['verified'] ? $wounds['lethal'] : pokelar_battle_int($body['lethalWounds'] ?? null,0,100);
        $entry['roll']['accuracyPenalty']=$lethal;
        $passed=$successes-$lethal >= $pending['roll']['difficulty'];
        $entry['roll']['passed']=$passed;
        if ($pending['maneuverHour']===null || !$wounds['verified']) $entry['details']['guidedWounds']=true;
        if ($passed) {
            pokelar_battle_stabilize($state,$target,$pending['maneuverHour']);
            $entry['details']['effectMessages'][]=$target['name'].' · stabilizzato';
        }
    }
    if ($kind==='stabilize-an-ally') pokelar_battle_stabilization_attempt($pdo,$source,$target,$pending['maneuverHour'],$passed);
    if ($passed && $kind==='grapple') {
        $effect = 'grapple:'.$key;
        $state['effects'][$effect]=['key'=>$effect,'kind'=>'Blocco','name'=>'Lotta in presa','team'=>$target['team'],'rounds'=>null,
            'secret'=>false,'protectedKey'=>$targetKey,'linkedTarget'=>$key,'timingBlock'=>true,'owner'=>$key,'grapple'=>true];
    }
    if ($passed && $kind==='ambush') {
        if (!empty($state['ambush'])) throw new DomainException('Un’Imboscata è già pronta.');
        $state['ambush']=['source'=>$key,'target'=>$targetKey];
    }
    if ($passed && $kind==='flee') {
        if ($block=pokelar_battle_cannot_switch($pdo,$state,$source,$scope)) throw new DomainException($block.' impedisce la fuga.');
        if (empty($source['pokemonId'])) {
            // Approved campaign policy: the trainer recalls the whole deployed
            // roster in one successful flight, without lineup charges or extra rolls.
            $leaving=[$key];
            foreach ($state['participants'] as $member) {
                if (!empty($member['active']) && !empty($member['pokemonId']) && !empty($source['trainerId']) &&
                    $member['trainerId']===$source['trainerId']) {
                    if ($block=pokelar_battle_cannot_switch($pdo,$state,$member,$scope))
                        throw new DomainException($member['name'].' · '.$block.' impedisce il richiamo.');
                    $leaving[]=$member['key'];
                }
            }
            foreach ($state['pending'] as $other) {
                if (in_array($other['key'],$leaving,true) || array_intersect($other['targets'] ?? [],$leaving))
                    throw new DomainException('Risolvi prima le azioni in attesa dei partecipanti in fuga.');
            }
            foreach ($leaving as $leavingKey) $state['participants'][$leavingKey]['active']=false;
            $entry['details']['recalledKeys']=array_slice($leaving,1);
            foreach($entry['details']['recalledKeys'] as $recalledKey)
                $entry['details']['locationExits'][]=['key'=>$recalledKey,'outcome'=>'recalled'];
            $entry['details']['effectMessages'][]=$source['name'].' · fuga con tutti i Pokémon schierati';
            $teams=[];
            foreach ($state['participants'] as $member) {
                if (pokelar_battle_has_ordinary_turn($member) &&
                    (pokelar_battle_vitals($pdo,$member,false,$state,$scope)['hpCurrent'] ?? 0)>0) $teams[$member['team']]=true;
            }
            if (count($teams)<2) $entry['details']['fleeEnd']=true;
        } else {
            $active = array_filter($state['participants'],static fn(array $p): bool => !empty($p['active']) &&
                (!empty($p['pokemonId']) || !empty($p['inArena'])));
            $exit = count($active)<=2 ? 'end' : ($body['fleeOutcome'] ?? '');
            if ($exit==='end') $entry['details']['fleeEnd']=true;
            elseif ($exit==='withdraw') $state['participants'][$key]['active']=false;
            else throw new DomainException('Indica se ritirare il partecipante o concludere lo scontro.');
        }
        // Only a successful resolved flee emits this physical outcome.
        $entry['details']['locationExits'][]=['key'=>$key,'outcome'=>'fled'];
    }
    $parentId = $pending['maneuverParent'];
    if ($passed && $kind==='cover-an-ally') {
        $parent = $state['pending'][$parentId] ?? [];
        if (!$parent || !in_array($targetKey,$parent['targets'],true) || isset($parent['damageByTarget'][$targetKey]) ||
            isset($parent['responsesByTarget'][$targetKey]) || in_array($key,$parent['targets'],true)) throw new DomainException('L’attacco non può più essere deviato.');
        foreach (['targets','originalTargets'] as $list) $state['pending'][$parentId][$list]=array_map(static fn(string $id): string => $id===$targetKey ? $key : $id,$parent[$list]);
        unset($state['pending'][$parentId]['move']['targetAccuracyPenalties'][$targetKey]);
        $state['combatEffects'][$targetKey]['maneuverCover']=$key;
    }
    if ($kind==='help-another' && $entry['decision']==='confirm') {
        $parent = $state['pending'][$parentId] ?? [];
        if (!$parent || isset($parent['roll']) || count($parent['maneuverHelp'] ?? [])>=3) throw new DomainException('Il tiro non può più ricevere Aiuto.');
        $dice=count(array_keys($pending['roll']['faces'],6,true));
        // Persist only the dice actually granted, preserving zero-die helpers
        // for the limit of three participants and the per-round usage check.
        $granted=min($dice,max(0,6-array_sum($parent['maneuverHelp'] ?? [])));
        $state['pending'][$parentId]['maneuverHelp'][$key]=$granted;
        $entry['details']['helpDice']=$granted;
        $passed=true;
    }
    $state['maneuverUses'][$key][$kind]=$pending['maneuverHour'] ?? $state['round'];
    if (!$passed) $entry['decision']='fail';
    return $entry;
}

function pokelar_battle_cover_turn(array &$state, ?string $arriving): void
{
    if ($arriving===null) return;
    foreach ($state['combatEffects'] ?? [] as $covered=>$effects) {
        if (($effects['maneuverCover'] ?? null)===$arriving) unset($state['combatEffects'][$covered]['maneuverCover']);
    }
}
