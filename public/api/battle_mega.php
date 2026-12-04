<?php
declare(strict_types=1);

function pokelar_battle_has_mega(array $state,int $id): bool
{
    return isset($state['battleForms'][$id]['mega']);
}

function pokelar_battle_mega_options(PDO $pdo,array $state,array $member): ?array
{
    $id = (int)($member['pokemonId'] ?? 0);
    $trainer = (int)($member['trainerId'] ?? 0);
    if (!$id || !$trainer || empty($member['active']) || $member['key']!==($state['activeKey'] ?? null) ||
        isset($state['megaUsed'][$trainer]) ||
        isset($state['battleForms'][$id]) || isset($state['transformations'][$id]) || $state['pending']) return null;
    $q = $pdo->prepare('SELECT p.*, t.progression_json AS trainer_progression,
        i.id AS equipped_slot, i.item_id AS equipped_catalog FROM trainer_pokemon p JOIN trainers t ON t.id=p.trainer_id
        LEFT JOIN trainer_inventory i ON i.id=p.held_inventory_id AND i.trainer_id=t.id AND i.quantity>0 WHERE p.id=?');
    $q->execute([$id]);
    $pokemon = $q->fetch();
    if (!$pokemon || (int)$pokemon['trainer_id']!==$trainer || empty($pokemon['equipped_slot']) ||
        (int)$pokemon['held_item_id']!==(int)$pokemon['equipped_catalog'] || isset($state['heldOverrides'][$id])) return null;
    $progression = pokelar_progression_state($pokemon);
    if (empty($progression['megaProfiles'])) return null;
    $card = pokelar_battle_card($pdo,$state,$id);
    if (!$card || $card['hpCurrent']<=0 || $card['willCurrent']<1 || empty($pokemon['species_id']) ||
        $card['speciesId']!==(int)$pokemon['species_id'] ||
        !empty($state['combatEffects'][$member['key']]['charge']) || pokelar_battle_recharge_due($state,$member)>0) return null;
    $device = pokelar_json_decode_array($pokemon['trainer_progression'])['megaDevice'] ?? 0;
    if (!$device || !isset(pokelar_mega_devices($pdo,$trainer)[$device])) return null;
    $species = pokelar_progression_species($pdo,(int)$pokemon['species_id']);
    foreach (pokelar_mega_options($pdo,$pokemon,$species,$progression) as $option) {
        if ($option['stoneId']!==(int)$pokemon['equipped_catalog'] || !$option['saved'] ||
            ($option['saved']['rank'] ?? null)!==$pokemon['rank_label']) continue;
        try {
            $profile = pokelar_mega_profile($pdo,$option,$option['saved']);
        } catch (DomainException) {
            continue;
        }
        $profile['speciesId'] = $option['id'];
        $profile['name'] = $option['name'];
        return $profile;
    }
    return null;
}

function pokelar_battle_mega(PDO $pdo,array &$state,?array $member,string $status,bool $master,array $body,bool $request): array
{
    if ($status!=='active' || !$member || (!$request && !$master)) throw new DomainException('Megaevoluzione non disponibile.');
    $id = (int)($member['pokemonId'] ?? 0);
    $key = $member['key'];
    // Lock the original row before charging Will and before rechecking the equipment.
    pokelar_battle_vitals($pdo,$member,true,$state);
    $profile = pokelar_battle_mega_options($pdo,$state,$member);
    if (!$profile) throw new DomainException('Verifica turno, Volontà, scheda Mega ed equipaggiamento. È ammessa una Megaevoluzione per Allenatore.');
    if ($request) {
        $state['megaRequests'][$key] = [$state['round'],$state['turnSequence'] ?? 0];
        return ['kind'=>'mega_request','label'=>'Richiesta Megaevoluzione · '.$profile['name'],'key'=>$key,
            'trainerId'=>$member['trainerId'],'public'=>false];
    }
    if (($body['bondConfirmed'] ?? null)!==true) throw new DomainException('Il Master deve verificare il legame e valutare il controllo della forma Mega.');
    $ability = $pdo->prepare('SELECT id AS abilityId,name_it AS name,name_en AS nameEn,slug,ability_type AS type,
        mechanical_effects AS mechanicalEffects,description FROM abilities WHERE id=?');
    $ability->execute([$profile['abilityId']]);
    $selected = $ability->fetch();
    if (!$selected) throw new DomainException('L’abilità Mega non è più disponibile.');
    $original = pokelar_battle_card($pdo,$state,$id);
    $will = $original['willCurrent']-1;
    pokelar_battle_write_vitals($pdo,$state,$member,null,$will);
    $effects = &$state['combatEffects'][$key];
    $profile['abilities'] = [$selected + ['id'=>(int)$selected['abilityId'],'isActive'=>true]];
    $profile['originalConditions'] = $state['conditions'][$key] ?? [];
    $profile['originalWill'] = array_replace($state['will'][$key] ?? [],['spentLast'=>$will===0]);
    $profile['originalWounds'] = array_intersect_key($effects ?? [],array_flip(['lethalHp','shadowLethalHp','stabilized']));
    $profile['vitals'] = ['status'=>'Sano'];
    $state['conditions'][$key] = [];
    $state['will'][$key] = [];
    unset($effects['lethalHp'],$effects['shadowLethalHp'],$effects['stabilized'],$state['flinchRound'][$key],
        $state['abilityOverrides'][$id],$state['megaRequests'][$key],$state['illusions'][$key]);
    $state['battleForms'][$id] = ['speciesId'=>$profile['speciesId'],'mega'=>$profile];
    $card = pokelar_battle_card($pdo,$state,$id);
    $state['battleForms'][$id]['mega']['vitals'] += ['hp'=>$card['hpMax'],'will'=>$card['willMax']];
    $state['megaUsed'][$member['trainerId']] = $id;
    return ['kind'=>'mega','label'=>$member['name'].' · '.$profile['name'],'key'=>$key,'public'=>true,
        'details'=>['transformationWill'=>['before'=>$will+1,'after'=>$will]]];
}

function pokelar_battle_end_mega(PDO $pdo,array &$state): array
{
    $exhausted = [];
    foreach ($state['participants'] as $key=>$member) {
        $id = (int)($member['pokemonId'] ?? 0);
        $mega = $state['battleForms'][$id]['mega'] ?? null;
        if (!$mega) continue;
        $hp = $mega['vitals']['hp'];
        $will = $mega['vitals']['will'];
        unset($state['battleForms'][$id],$state['abilityOverrides'][$id]);
        $state['conditions'][$key] = $mega['originalConditions'];
        $state['will'][$key] = $mega['originalWill'];
        $state['megaRestored'][$id] = true;
        unset($state['combatEffects'][$key]['lethalHp'],$state['combatEffects'][$key]['shadowLethalHp'],$state['combatEffects'][$key]['stabilized']);
        $state['combatEffects'][$key] = ($state['combatEffects'][$key] ?? []) + $mega['originalWounds'];
        if ($hp<=0 || $will<=0) {
            pokelar_battle_write_vitals($pdo,$state,$member,0,null);
            $exhausted[] = $member['name'];
        }
    }
    unset($state['megaRequests'],$state['megaUsed']);
    return $exhausted;
}
