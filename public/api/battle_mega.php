<?php
declare(strict_types=1);

function pokelar_battle_has_mega(array $state,int $id): bool
{
    return isset($state['battleForms'][$id]['mega']);
}

function pokelar_battle_mega_check(PDO $pdo,array $state,array $member): ?array
{
    $id = (int)($member['pokemonId'] ?? 0);
    $trainer = (int)($member['trainerId'] ?? 0);
    if (!$id || !$trainer) return null;
    $q = $pdo->prepare('SELECT p.*, t.progression_json AS trainer_progression,
        i.id AS equipped_slot, i.item_id AS equipped_catalog FROM trainer_pokemon p JOIN trainers t ON t.id=p.trainer_id
        LEFT JOIN trainer_inventory i ON i.id=p.held_inventory_id AND i.trainer_id=t.id AND i.quantity>0 WHERE p.id=?');
    $q->execute([$id]);
    $pokemon = $q->fetch();
    if (!$pokemon || (int)$pokemon['trainer_id']!==$trainer) return null;
    $species = pokelar_progression_species($pdo,(int)$pokemon['species_id']);
    $links = pokelar_mega_catalog($pdo,$species);
    if (!$links) return null;
    $options = pokelar_mega_options($pdo,$pokemon,$species,pokelar_progression_state($pokemon),$links);
    $reasons = [];
    if (empty($member['active'])) $reasons[] = 'Il Pokémon non è schierato.';
    if ($member['key']!==($state['activeKey'] ?? null)) $reasons[] = 'Attendi il turno del Pokémon.';
    if (isset($state['megaUsed'][$trainer])) $reasons[] = 'L’Allenatore ha già usato la Megaevoluzione.';
    if (isset($state['battleForms'][$id]) || isset($state['transformations'][$id])) $reasons[] = 'È già attiva una trasformazione.';
    if ($state['pending']) $reasons[] = 'Risolvi le azioni in attesa.';
    if (!empty($state['combatEffects'][$member['key']]['charge'])) $reasons[] = 'Il Pokémon è in carica.';
    if (pokelar_battle_recharge_due($state,$member)>0) $reasons[] = 'Il Pokémon deve ricaricare.';
    $card = pokelar_battle_card($pdo,$state,$id);
    if (!$card || $card['hpCurrent']<=0) $reasons[] = 'Il Pokémon è svenuto o non disponibile.';
    if ($card && $card['willCurrent']<1) $reasons[] = 'Serve almeno 1 punto Volontà.';
    if ($card && $card['speciesId']!==(int)$pokemon['species_id']) $reasons[] = 'La forma attuale è incompatibile.';
    $device = pokelar_json_decode_array($pokemon['trainer_progression'])['megaDevice'] ?? 0;
    if (!$device) $reasons[] = 'L’Allenatore deve equipaggiare un dispositivo Mega.';
    elseif (!isset(pokelar_mega_devices($pdo,$trainer)[$device])) $reasons[] = 'Il dispositivo Mega equipaggiato non è valido.';
    $stone = (int)$pokemon['held_item_id'];
    $matching = array_keys(array_filter($links,static fn(array $link): bool => $link['stoneId']===$stone));
    if (!$stone && empty($pokemon['held_item_name'])) $reasons[] = 'Equipaggia la Megapietra richiesta.';
    elseif (!$matching) $reasons[] = 'La Megapietra equipaggiata è errata o priva di collegamento al catalogo.';
    elseif (empty($pokemon['equipped_slot']) || $stone!==(int)$pokemon['equipped_catalog'] || isset($state['heldOverrides'][$id]) ||
        (pokelar_held_equipment($pdo,$card ?? [])['status'] ?? null)!=='linked') {
        $reasons[] = 'La Megapietra deve essere collegata a uno strumento disponibile nell’inventario.';
    }
    $profile = null;
    $formReasons = [];
    foreach ($matching ?: array_keys($links) as $formId) {
        $option = $options[$formId] ?? [];
        if (!$option) { $formReasons[] = 'Verifica il rango prima di configurare la scheda Mega.'; continue; }
        if (!$option['saved']) { $formReasons[] = 'Configura la scheda Mega.'; continue; }
        if (($option['saved']['rank'] ?? null)!==$pokemon['rank_label']) { $formReasons[] = 'Riconfigura la scheda Mega per il rango attuale.'; continue; }
        try {
            $profile = pokelar_mega_profile($pdo,$option,$option['saved']) + ['speciesId'=>$option['id'],'name'=>$option['name']];
            break;
        } catch (DomainException $error) {
            $formReasons[] = $error->getMessage();
        }
    }
    if (!$profile) $reasons = [...$reasons,...$formReasons];
    return ['reasons'=>array_values(array_unique($reasons)), 'profile'=>$reasons ? null : $profile];
}

function pokelar_battle_mega_options(PDO $pdo,array $state,array $member): ?array
{
    return pokelar_battle_mega_check($pdo,$state,$member)['profile'] ?? null;
}

function pokelar_battle_mega(PDO $pdo,array &$state,?array $member,string $status,bool $master,array $body,bool $request): array
{
    if ($status!=='active' || !$member || (!$request && !$master)) throw new DomainException('Megaevoluzione non disponibile.');
    $id = (int)($member['pokemonId'] ?? 0);
    $key = $member['key'];
    // Lock the original row before charging Will and before rechecking the equipment.
    pokelar_battle_vitals($pdo,$member,true,$state);
    $check = pokelar_battle_mega_check($pdo,$state,$member);
    $profile = $check['profile'] ?? null;
    if (!$profile) throw new DomainException(implode(' ',$check['reasons'] ?? ['Megaevoluzione non disponibile.']));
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
