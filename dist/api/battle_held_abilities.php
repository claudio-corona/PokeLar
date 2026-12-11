<?php
declare(strict_types=1);
require_once __DIR__.'/item_passives.php';

function pokelar_battle_held_item(array $pokemon): ?array
{
    if (empty($pokemon['heldItemName']) && empty($pokemon['heldItemId'])) return null;
    return [
        'heldItemName'=>$pokemon['heldItemName'] ?? null,
        'heldItemId'=>$pokemon['heldItemId'] ?? null,
        'heldInventoryId'=>$pokemon['heldInventoryId'] ?? null,
        'inventoryOwner'=>$pokemon['inventoryOwner'] ?? $pokemon['trainerId'] ?? null,
        'originalHolder'=>$pokemon['originalHolder'] ?? $pokemon['dbId'] ?? null,
    ];
}

function pokelar_battle_berry_rule(?string $name): array
{
    return match (pokelar_slug((string) $name)) {
        'baccarancia'=>['hp'=>1], 'baccacedro'=>['hp'=>3],
        'baccafrangia'=>['conditions'=>['freeze']], 'baccaliegia'=>['conditions'=>['paralysis']],
        'baccacastagna'=>['conditions'=>['sleep']], 'baccapesca'=>['conditions'=>['poison']],
        'baccakaki'=>['conditions'=>['confusion']], 'baccapera'=>['conditions'=>['burn','majorBurn']],
        'baccalum'=>['conditions'=>POKELAR_V6_AILMENTS],
        default=>[],
    };
}

function pokelar_battle_held_hit(PDO $pdo,array &$state, array $source, array $victim, array $attacker, array $target,
    array $move, array $rules,?string $scope=null): ?string
{
    if (pokelar_battle_field_has($state,'itemRestriction')) return null;
    $item = pokelar_battle_held_item($target);
    if (!$item || pokelar_battle_has_ability($target,'sticky-hold','antifurto') ||
        pokelar_catalog_mega_equipment($pdo,(int)$item['heldItemId'],(string)$item['heldItemName'],$scope)) return null;
    $magician = pokelar_battle_has_ability($attacker,'magician','prestigiatore');
    $pickpocket = pokelar_battle_has_ability($attacker,'pickpocket','arraffalesto') &&
        pokelar_battle_is_close_physical($move,$rules,$attacker);
    if (!$magician && !$pickpocket) return null;
    $own = pokelar_battle_held_item($attacker);
    if ($own) {
        if ($magician) $state['combatEffects'][$source['key']]['magicianChoices'][$victim['key']] = $victim['name'];
        return null;
    }
    $state['heldOverrides'][$attacker['dbId']] = $item;
    $state['heldOverrides'][$target['dbId']] = [];
    return ($magician ? 'Prestigiatore' : 'Arraffalesto') . ' · ' . $item['heldItemName'];
}

function pokelar_battle_held_berry_blocked(PDO $pdo, array $state, array $participant,?string $scope=null): bool
{
    foreach (pokelar_battle_roster_abilities($pdo,$state,$state['participants'],$scope) as $key=>$slugs) {
        if ($state['participants'][$key]['team'] !== $participant['team'] && array_intersect(['unnerve','agitazione'],$slugs)) {
            return true;
        }
    }
    return false;
}

function pokelar_battle_held_activation_reason(PDO $pdo,array $state,array $member,array $card,?int $extraBerry=null): ?string
{
    if (empty($member['active']) || ($card['hpCurrent'] ?? 0)<=0) return 'Il Pokémon deve essere in campo e cosciente.';
    if (pokelar_battle_item_restricted($state,$member)) return 'Un effetto di lotta impedisce l’uso degli strumenti.';
    if (!pokelar_battle_held_effects_allowed($pdo,$card)) return 'Impaccio impedisce l’uso dello strumento tenuto.';
    if ($extraBerry !== null && !pokelar_battle_has_ability($card,'gluttony','voracita')) return 'Voracità non è attiva.';
    $item = $extraBerry === null ? pokelar_battle_held_item($card) :
        ($state['combatEffects'][$member['key']]['gluttonyBerries'][$extraBerry] ?? null);
    if (!$item) return 'Nessuno strumento da attivare.';
    if ($extraBerry !== null) {
        $stock = $pdo->prepare('SELECT quantity FROM trainer_inventory WHERE id=? AND trainer_id=?');
        $stock->execute([$item['heldInventoryId'],$item['inventoryOwner']]);
        if ((int)$stock->fetchColumn()<=pokelar_inventory_reserved($pdo,(int)$item['heldInventoryId'])) return 'La Bacca non è più disponibile.';
    }
    if (pokelar_catalog_mega_equipment($pdo,(int)$item['heldItemId'],(string)$item['heldItemName'])) {
        return 'L’equipaggiamento Mega ha un comando dedicato.';
    }
    $rule = pokelar_battle_berry_rule($item['heldItemName']);
    if (!$rule) return 'Per questo strumento non è prevista un’attivazione manuale.';
    if (pokelar_battle_held_berry_blocked($pdo,$state,$member)) return 'Agitazione impedisce di consumare la Bacca.';
    if (isset($rule['hp']) && pokelar_battle_has_ability($card,'ripen','maturazione') &&
        ($state['combatEffects'][$member['key']]['ripenHealing'] ?? 0)<$rule['hp']) {
        return 'Il Master deve indicare la cura della Bacca con Maturazione.';
    }
    return null;
}

function pokelar_battle_held_equipment(PDO $pdo,array $state,array $member,array $card): ?array
{
    $equipment = pokelar_held_equipment($pdo,$card);
    if (!$equipment && !array_key_exists($member['pokemonId'],$state['heldOverrides'] ?? [])) return null;
    $reason = pokelar_battle_held_activation_reason($pdo,$state,$member,$card);
    $restricted = pokelar_battle_item_restricted($state,$member) || !pokelar_battle_held_effects_allowed($pdo,$card);
    $extra = [];
    foreach ($state['combatEffects'][$member['key']]['gluttonyBerries'] ?? [] as $id=>$item) {
        if (pokelar_battle_held_activation_reason($pdo,$state,$member,$card,(int)$id)===null) $extra[$id]=$item['heldItemName'];
    }
    $temporary = array_key_exists($member['pokemonId'],$state['heldOverrides'] ?? []);
    return ($equipment ?? ['status'=>'removed']) + ['temporary'=>$temporary,'manualAvailable'=>$reason===null,'manualReason'=>$reason,
        'blocked'=>$equipment && $restricted,'extraBerries'=>$extra];
}

function pokelar_battle_use_held_berry(PDO $pdo, array &$state, array $participant, array $pokemon, ?int $extraBerry = null,?string $scope=null): array
{
    $item = $extraBerry === null ? pokelar_battle_held_item($pokemon) :
        ($state['combatEffects'][$participant['key']]['gluttonyBerries'][$extraBerry] ?? null);
    if ($extraBerry !== null && !pokelar_battle_has_ability($pokemon,'gluttony','voracita')) {
        throw new DomainException('Voracità non è attiva.');
    }
    if($scope!==null){
        if($extraBerry!==null||!$item)throw new DomainException('Bacca non disponibile.',409);
        $pokemon=pokelar_battle_scoped_held_card($pdo,$state,$participant,$item,$scope);
        $id=$pokemon['dbId'];
        // This path supports the current physical berry, not a pending
        // transfer, special form or delayed berry replay.
        if($item['originalHolder']!==$id||!empty($state['heldOverrides'][$id])||
            !empty($state['battleForms'][$id])||!empty($state['transformations'][$id])||
            isset($pokemon['iceFaceHp'])||!empty($pokemon['battleProfile']['battlePersistentForm'])||
            !empty($state['combatEffects'][$participant['key']]['commanderTarget']))
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        if($pokemon['hpCurrent']<=0||pokelar_battle_item_restricted($state,$participant))
            throw new DomainException('Bacca non utilizzabile.',409);
    }
    $name = $item['heldItemName'] ?? null;
    $rule = pokelar_battle_berry_rule($name);
    if (!$rule) throw new DomainException('Il Pokémon non tiene una Bacca con un effetto registrato.');
    if (pokelar_battle_held_berry_blocked($pdo,$state,$participant,$scope)) {
        throw new DomainException('Agitazione impedisce di consumare la Bacca tenuta.');
    }
    if (pokelar_battle_has_ability($pokemon,'klutz','impaccio')) throw new DomainException('Impaccio impedisce l’uso della Bacca tenuta.');
    $key = $participant['key'];
    $state['combatEffects'][$key]['gluttonyLocked'] = true;
    $id = $pokemon['dbId'];
    $healing = $rule['hp'] ?? 0;
    $originalHealing = $healing;
    if ($healing && pokelar_battle_has_ability($pokemon,'ripen','maturazione')) {
        $ripening = $state['combatEffects'][$key]['ripenHealing'] ?? null;
        if ($ripening === null || $ripening < $healing) throw new DomainException('Il Master deve indicare la cura della Bacca con Maturazione.');
        $healing = $ripening;
        unset($state['combatEffects'][$key]['ripenHealing']);
    }
    pokelar_battle_consume_equipped_berry($pdo,$state,$participant,$pokemon,$item,$extraBerry,true,$scope);
    return pokelar_battle_eat_berry($pdo,$state,$participant,$pokemon,$name,$rule,$healing,$originalHealing,true,true,$scope);
}

// Internal guard: a scoped held mutation must refer to the current
// roster member and exact equipped object, not just an inventory ID.
function pokelar_battle_scoped_held_card(PDO $pdo,array $state,array $member,array $item,string $scope,bool $closeoutCleanup=false):array
{
    if(!$pdo->inTransaction())throw new LogicException('Scoped held mutation requires context lock');
    $key=$member['key']??null;$id=$member['pokemonId']??null;
    if(!is_string($key)||!is_int($id)||$id<1||($member['kind']??null)!=='pokemon'||
        ($member['sourceId']??null)!==$id||($state['participants'][$key]??null)!==$member||(!$closeoutCleanup&&empty($member['active'])))
        pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    pokelar_battle_scoped_held_transfer_guard($pdo,$item,null,$scope);
    $card=pokelar_battle_card($pdo,$state,$id,$scope);
    if(!$card||$card['trainerId']!==($member['trainerId']??null)||pokelar_battle_held_item($card)!==$item)
        throw new DomainException('Strumento tenuto non più disponibile.',409);
    $q=$pdo->prepare('SELECT held_item_id,held_item_name,held_inventory_id FROM trainer_pokemon WHERE id=? AND campaign_id=? FOR UPDATE');
    $q->execute([$item['originalHolder'],$scope]);$row=$q->fetch(PDO::FETCH_ASSOC);
    if(!$row||$row['held_item_id']!=$item['heldItemId']||$row['held_item_name']!==$item['heldItemName']||
        $row['held_inventory_id']!=$item['heldInventoryId'])throw new DomainException('Strumento tenuto non più disponibile.',409);
    return $card;
}

function pokelar_battle_consume_equipped_berry(PDO $pdo, array &$state, array $participant, array $pokemon, array $item,
    ?int $extraBerry = null, bool $record = true,?string $scope=null): void
{
    if($scope!==null){
        // Extra Gluttony berries have a different provenance contract.
        if($extraBerry!==null)pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        $pokemon=pokelar_battle_scoped_held_card($pdo,$state,$participant,$item,$scope);
    }
    $name = $item['heldItemName'];
    if (pokelar_catalog_mega_equipment($pdo,(int)$item['heldItemId'],$name,$scope)) {
        throw new DomainException('L’equipaggiamento Mega non è consumabile.');
    }
    if (!empty($item['heldInventoryId']) && !empty($item['inventoryOwner'])) {
        pokelar_lock_trainer_inventory($pdo,$item['inventoryOwner'],$scope);
        if ($extraBerry !== null) {
            $stock = pokelar_locked_use_item($pdo,(int)$item['inventoryOwner'],(int)$item['heldInventoryId']);
            if (!$stock) throw new DomainException('La Bacca non è più disponibile.');
            pokelar_inventory_require_free($pdo,$stock);
        }
        pokelar_battle_transfer_held_inventory($pdo,$item,null,$scope);
    }
    if ($extraBerry !== null) {
        unset($state['combatEffects'][$participant['key']]['gluttonyBerries'][$extraBerry]);
    } else {
        $pdo->prepare('UPDATE trainer_pokemon SET held_item_id=NULL,held_inventory_id=NULL,held_item_name=NULL
            WHERE id=? AND held_item_name <=> ? AND held_inventory_id <=> ?'.($scope!==null?' AND campaign_id=?':''))
            ->execute([$item['originalHolder'],$name,$item['heldInventoryId'],...($scope!==null?[$scope]:[])]);
        $state['heldOverrides'][$pokemon['dbId']] = [];
    }
    if ($record) pokelar_battle_item_event($state,$participant,$participant,$name,'spent',1,['item'=>$item]);
    if ($record && pokelar_battle_berry_rule($name) && pokelar_battle_has_ability($pokemon,'harvest','coglibacche')) $state['combatEffects'][$participant['key']]['harvestedBerries'][] = $item;
}

function pokelar_battle_berry_move_abilities(PDO $pdo, array &$state, array $source, array $victim, array $rules): ?array
{
    $slug = $rules['slug'] ?? '';
    if (!in_array($slug,['natural-gift','fling','bug-bite','pluck'],true) || $source['key'] === $victim['key']) return null;
    if ($slug === 'natural-gift') {
        $card = pokelar_battle_card($pdo,$state,$source['pokemonId']);
        $item = $card ? pokelar_battle_held_item($card) : null;
        if ($item && pokelar_battle_has_ability($card,'ripen','maturazione') && pokelar_battle_berry_rule($item['heldItemName']) &&
            !pokelar_battle_has_ability($card,'sticky-hold','antifurto')) {
            pokelar_battle_consume_equipped_berry($pdo,$state,$source,$card,$item);
            return ['usedItem'=>$item['heldItemName']];
        }
        return null;
    }
    $fling = $slug === 'fling';
    [$holder,$recipient] = $fling ? [$source,$victim] : [$victim,$source];
    $consumer = pokelar_battle_card($pdo,$state,$recipient['pokemonId']);
    if (($consumer['hpCurrent'] ?? 0) <= 0 ||
        !pokelar_battle_has_ability($consumer,'cud-chew','ruminante',...($fling ? [] : ['cheek-pouch','guancegonfie','ripen','maturazione']))) return null;
    $card = pokelar_battle_card($pdo,$state,$holder['pokemonId']);
    if (!$card || pokelar_battle_has_ability($card,'sticky-hold','antifurto')) return null;
    $item = pokelar_battle_held_item($card);
    $name = $item['heldItemName'] ?? null;
    $rule = pokelar_battle_berry_rule($name);
    if (!$rule) return null;
    $hp = $rule['hp'] ?? 0;
    $healing = $hp;
    if ($hp && pokelar_battle_has_ability($consumer,'ripen','maturazione')) {
        $healing = $state['combatEffects'][$recipient['key']]['ripenHealing'] ?? 0;
        if ($healing < $hp) throw new DomainException('Indica la cura stabilita per la Bacca con Maturazione.');
        unset($state['combatEffects'][$recipient['key']]['ripenHealing']);
    }
    pokelar_battle_consume_equipped_berry($pdo,$state,$holder,$card,$item);
    return pokelar_battle_eat_berry($pdo,$state,$recipient,$consumer,$name,$rule,$healing,$hp);
}

function pokelar_battle_eat_berry(PDO $pdo, array &$state, array $participant, array $pokemon, string $name, array $rule,
    int $healing, int $originalHealing, bool $record = true, bool $consumed = true,?string $scope=null): array
{
    $consumedCatalog=$pokemon['heldItemId']??null;
    if($scope!==null){
        if(!$consumed||!$record||($state['participants'][$participant['key']]??null)!==$participant||
            empty($participant['active'])||$pokemon['dbId']!==($participant['pokemonId']??null))
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        $pokemon=pokelar_battle_scoped_condition_card($pdo,$state,$participant['key'],$scope);
    }
    if ($record) pokelar_battle_item_event($state,$participant,$participant,$name,'eaten',1,$consumed ? ['berryRule'=>$rule] : []);
    $state['usedBerries'][pokelar_slug($name)] = compact('name','rule');
    if ($record && pokelar_battle_has_ability($pokemon,'cud-chew','ruminante')) {
        $state['combatEffects'][$participant['key']]['cudChew'][] = compact('name','rule','healing');
    }
    if ($originalHealing === 0 && pokelar_battle_has_ability($pokemon,'cheek-pouch','guancegonfie')) $healing += 2;
    $applied = pokelar_battle_apply_berry($pdo,$state,$participant,$pokemon,$rule,$healing,$name,$scope);
    if ($consumed && pokelar_col_exists($pdo,'items','use_profile_json')) {
        if($scope!==null){
            // Exact consumed catalog ID only; a same-name custom item in
            // another campaign must never affect hunger.
            $query=$pdo->prepare('SELECT use_profile_json FROM items i WHERE id=? AND '.pokelar_item_scope_sql('i','?'));
            $query->execute([$consumedCatalog,$scope]);
        }else{
            $query = $pdo->prepare('SELECT use_profile_json FROM items WHERE name=? OR slug=? ORDER BY name=? DESC,id LIMIT 1');
            $query->execute([$name,pokelar_slug($name),$name]);
        }
        $profile = pokelar_json_decode_array($query->fetchColumn() ?: null);
        foreach ($profile['effects'] ?? [] as $effect) {
            if (($effect['type'] ?? null)!=='hunger' || !empty($effect['delayHours']) || !is_int($effect['amount'] ?? null)) continue;
            $pdo->prepare('UPDATE trainer_pokemon SET hunger_percent=GREATEST(0,LEAST(100,CAST(hunger_percent AS SIGNED)+?)) WHERE id=?'.($scope!==null?' AND campaign_id=?':''))
                ->execute([$effect['amount'],$pokemon['dbId'],...($scope!==null?[$scope]:[])]);
        }
    }
    return ['usedItem'=>$name,'applied'=>$applied,'healing'=>$applied['delta'] ?? 0];
}

function pokelar_battle_apply_berry(PDO $pdo, array &$state, array $participant, array $pokemon, array $rule, int $healing,string $name='',?string $scope=null): array
{
    foreach ($rule['conditions'] ?? [] as $condition) {
        pokelar_battle_remove_condition($pdo,$state,$participant,$pokemon,$condition,$scope);
        $pokemon = pokelar_battle_card($pdo,$state,$pokemon['dbId'],$scope);
    }
    $missing = max(0,$pokemon['hpMax']-$pokemon['hpCurrent']);
    $lethal=min($missing,$state['combatEffects'][$participant['key']]['lethalHp'] ?? 0);
    $healing=min($healing,$missing-$lethal+(pokelar_slug($name)==='baccacedro' ? min(1,$lethal) : 0));
    if (!$healing) return [];
    $key = $participant['key'];
    $amount = min($missing,$healing,max(0,3-($state['healing'][$key] ?? 0)));
    $applied = pokelar_battle_apply_hp($pdo,$pokemon['dbId'],$amount,$state,true,false,false,0,null,$scope);
    $state['healing'][$key] = ($state['healing'][$key] ?? 0) + $applied['delta'];
    return $applied;
}

function pokelar_battle_harvest(PDO $pdo, array &$state): void
{
    $equip = $pdo->prepare('UPDATE trainer_pokemon SET held_item_id=?,held_item_name=?,held_inventory_id=?
        WHERE id=? AND held_item_id IS NULL AND (held_item_name IS NULL OR held_item_name=\'\') AND trainer_id <=> ?');
    foreach ($state['participants'] as $key=>$participant) {
        foreach ($state['combatEffects'][$key]['harvestedBerries'] ?? [] as $item) {
            if ($item['heldInventoryId'] && $item['inventoryOwner']) {
                pokelar_lock_trainer_inventory($pdo,$item['inventoryOwner']);
                $pdo->prepare('UPDATE trainer_inventory SET quantity=quantity+1 WHERE id=? AND trainer_id=?')
                    ->execute([$item['heldInventoryId'],$item['inventoryOwner']]);
            }
            $equip->execute([$item['heldItemId'],$item['heldItemName'],$item['heldInventoryId'],$item['originalHolder'],$item['inventoryOwner']]);
        }
    }
}

function pokelar_battle_held_effects_allowed(PDO $pdo, array $pokemon,?string $scope=null): bool
{
    if (!empty($pokemon['_battleMagicRoom'])) return false;
    if (!pokelar_battle_has_ability($pokemon,'klutz','impaccio')) return true;
    $name = pokelar_slug((string) ($pokemon['heldItemName'] ?? ''));
    if (str_starts_with($name,'lastra-') || str_starts_with($name,'maschera-') || str_ends_with($name,'-rom')) return true;
    $query = $pdo->prepare('SELECT category FROM items i WHERE (id=? OR slug=?)'.($scope!==null?' AND '.pokelar_item_scope_sql('i','?'):''));
    $query->execute([$pokemon['heldItemId'] ?? null,$name,...($scope!==null?[$scope]:[])]);
    foreach ($query as $item) {
        if (in_array(pokelar_slug($item['category']),['mega-stones','mega-stone','z-crystals','z-crystal','dynamax','gigantamax'],true)) return true;
    }
    return false;
}

function pokelar_battle_symbiosis(PDO $pdo, array &$state,?string $scope=null): array
{
    if($scope!==null)pokelar_battle_assert_scoped_ability_roster($pdo,$state,$scope);
    if (pokelar_battle_field_has($state,'itemRestriction') || pokelar_battle_field_has_ability_in_scope($pdo,$state,$scope,'dark-aura','auratetra')) return [];
    $messages = [];
    $roster = pokelar_battle_roster_abilities($pdo,$state,$state['participants'],$scope);
    foreach ($roster as $key=>$slugs) {
        if (!array_intersect(['symbiosis','simbiosi'],$slugs)) continue;
        $giver = $state['participants'][$key];
        $card = pokelar_battle_card($pdo,$state,$giver['pokemonId'],$scope);
        $item = pokelar_battle_held_item($card);
        if (!$item || pokelar_battle_has_ability($card,'sticky-hold','antifurto') ||
            pokelar_catalog_mega_equipment($pdo,(int)$item['heldItemId'],(string)$item['heldItemName'],$scope)) continue;
        $options = [];
        foreach ($state['participants'] as $allyKey=>$ally) {
            if ($allyKey === $key || $ally['team'] !== $giver['team'] || empty($ally['active']) || empty($ally['pokemonId']) ||
                empty($state['combatEffects'][$allyKey]['heldItemObserved'])) continue;
            $recipient = pokelar_battle_card($pdo,$state,$ally['pokemonId'],$scope);
            if (($recipient['hpCurrent'] ?? 0) <= 0 || pokelar_battle_held_item($recipient)) continue;
            if($scope!==null){
                // Validate physical provenance before creating a temporary held transfer.
                // Multi-hop overrides and unsupported held profiles remain gated.
                $physical=pokelar_battle_scoped_condition_card($pdo,$state,$key,$scope,true);
                if(pokelar_battle_held_item($physical)!==$item)
                    pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
                pokelar_battle_scoped_condition_card($pdo,$state,$allyKey,$scope);
                pokelar_battle_scoped_held_transfer_guard($pdo,$item,$ally['trainerId']??null,$scope);
            }
            $options[$allyKey] = $ally['name'];
        }
        if (count($options) === 1) {
            $allyKey = array_key_first($options);
            pokelar_battle_transfer_symbiosis($state,$giver,$item,$allyKey);
            $messages[] = $giver['name'] . ' · Simbiosi · ' . $options[$allyKey];
        } elseif ($options) {
            $state['combatEffects'][$key]['symbiosisOptions'] = $options;
        }
    }
    return $messages;
}

function pokelar_battle_transfer_symbiosis(array &$state, array $giver, array $item, string $allyKey): void
{
    $recipient = $state['participants'][$allyKey];
    $state['heldOverrides'][$giver['pokemonId']] = [];
    $state['heldOverrides'][$recipient['pokemonId']] = $item;
    unset($state['combatEffects'][$giver['key']]['symbiosisOptions']);
}

function pokelar_battle_gluttony_options(PDO $pdo, array $state, array $participant, array $pokemon,?string $scope=null): array
{
    if (empty($participant['trainerId']) || !pokelar_battle_has_ability($pokemon,'gluttony','voracita')) return [];
    $existing = $state['combatEffects'][$participant['key']]['gluttonyBerries'] ?? [];
    $primary = pokelar_battle_held_item($pokemon);
    if (count($existing) + (int) ($primary !== null) >= 3 || ($primary && !pokelar_battle_berry_rule($primary['heldItemName']))) return [];
    $query = $pdo->prepare('SELECT ti.id,ti.item_id,ti.item_name,ti.quantity FROM trainer_inventory ti'.($scope!==null?' JOIN trainers t ON t.id=ti.trainer_id':'').' WHERE ti.trainer_id=? AND ti.quantity>0'.($scope!==null?' AND t.campaign_id=?':'').' ORDER BY ti.item_name,ti.id');
    $query->execute([$participant['trainerId'],...($scope!==null?[$scope]:[])]);
    $options = [];
    $effects = array_map(static fn(array $item): array => pokelar_battle_berry_rule($item['heldItemName']),$existing);
    if ($primary) $effects[] = pokelar_battle_berry_rule($primary['heldItemName']);
    foreach ($query as $item) {
        if($scope!==null&&($item['item_id']===null||!pokelar_cam_item_access($pdo,['campaignId'=>$scope],(int)$item['item_id'])))continue;
        $rule = pokelar_battle_berry_rule($item['item_name']);
        if (!$rule || in_array($rule,$effects,true) || (int)$item['quantity']<=pokelar_inventory_reserved($pdo,(int)$item['id'],0,$scope)) continue;
        $options[$item['id']] = $item;
    }
    return $options;
}

function pokelar_battle_add_gluttony_berry(PDO $pdo, array &$state, array $participant, array $pokemon, string $choice): void
{
    $item = pokelar_battle_gluttony_options($pdo,$state,$participant,$pokemon)[$choice] ?? null;
    if (!$item) throw new DomainException('La Bacca non è disponibile o il suo effetto è già presente.');
    $state['combatEffects'][$participant['key']]['gluttonyBerries'][$choice] = [
        'heldInventoryId'=>(int) $item['id'],'heldItemId'=>$item['item_id'] ? (int) $item['item_id'] : null,
        'heldItemName'=>$item['item_name'],'inventoryOwner'=>$participant['trainerId'],'originalHolder'=>$pokemon['dbId'],
    ];
}

// Closeout may mutate vitals, held items, recovered balls and harvested berries.
// Lock owner rows in the same order as administrative transfers, before any
// Pokemon row is locked. The initial owner read is only a plan: validate it
// against the current locking read, and roll back rather than acquiring a
// previously unknown owner after a child row.
function pokelar_battle_lock_closeout_owners(PDO $pdo,array $state,?string $scope=null): void
{
    if (!$pdo->inTransaction()) return; // Runtime encounter handlers own the transaction.
    $pokemonIds = [];
    $trainerIds = [];
    $add = static function(array &$ids,mixed $id): void {
        if (is_numeric($id) && (int)$id > 0) $ids[(int)$id] = (int)$id;
    };
    $itemOwners = static function(array $item) use (&$pokemonIds,&$trainerIds,$add): void {
        $add($trainerIds,$item['inventoryOwner'] ?? null);
        $add($pokemonIds,$item['originalHolder'] ?? null);
    };
    foreach ($state['participants'] ?? [] as $member) {
        $add($pokemonIds,$member['pokemonId'] ?? null);
        $add($trainerIds,$member['trainerId'] ?? null);
        if (($member['kind'] ?? '') === 'trainer') $add($trainerIds,$member['sourceId'] ?? null);
    }
    foreach ($state['pending'] ?? [] as $pending) {
        $add($trainerIds,$pending['trainerId'] ?? null);
        $add($pokemonIds,$pending['deployPokemonId'] ?? null);
    }
    foreach (array_keys($state['battleForms'] ?? []) as $id) $add($pokemonIds,$id);
    foreach ($state['heldOverrides'] ?? [] as $id=>$item) {
        $add($pokemonIds,$id);
        $itemOwners($item);
    }
    foreach ($state['displacedHeld'] ?? [] as $record) {
        $add($pokemonIds,$record['holder'] ?? null);
        $itemOwners($record['item'] ?? []);
    }
    foreach ($state['combatEffects'] ?? [] as $effects) {
        foreach (['harvestedBerries','gluttonyBerries'] as $list) {
            foreach ($effects[$list] ?? [] as $item) $itemOwners($item);
        }
    }
    foreach (['recoverableBalls','roundBalls'] as $queue) {
        foreach ($state[$queue] ?? [] as $ball) $add($trainerIds,$ball['trainer_id'] ?? null);
    }
    sort($pokemonIds,SORT_NUMERIC);
    $read = $pdo->prepare('SELECT trainer_id FROM trainer_pokemon WHERE id=?'.($scope!==null?' AND campaign_id=?':''));
    $planned = [];
    foreach ($pokemonIds as $id) {
        $read->execute([$id,...($scope!==null?[$scope]:[])]);
        $row = $read->fetch(PDO::FETCH_ASSOC);
        $planned[$id] = $row === false ? false : ($row['trainer_id'] === null ? null : (int)$row['trainer_id']);
        if ($row !== false) $add($trainerIds,$row['trainer_id']);
    }
    sort($trainerIds,SORT_NUMERIC);
    foreach ($trainerIds as $id) pokelar_lock_trainer_inventory($pdo,$id,$scope);
    $locked = $pdo->prepare('SELECT trainer_id FROM trainer_pokemon WHERE id=?'.($scope!==null?' AND campaign_id=?':'').' FOR UPDATE');
    foreach ($pokemonIds as $id) {
        $locked->execute([$id,...($scope!==null?[$scope]:[])]);
        $row = $locked->fetch(PDO::FETCH_ASSOC);
        $current = $row === false ? false : ($row['trainer_id'] === null ? null : (int)$row['trainer_id']);
        if ($current !== $planned[$id]) throw new DomainException('La squadra è cambiata durante l’operazione. Aggiorna il combattimento.',409);
    }
}

// Validate the provenance of a held object before changing its inventory.
function pokelar_battle_scoped_held_transfer_guard(PDO $pdo,array $item,?int $owner,string $scope):void
{
    if(!$pdo->inTransaction())throw new LogicException('Scoped held transfer requires context lock');
    foreach(['heldItemId','heldItemName','heldInventoryId','inventoryOwner','originalHolder'] as $field)
        if(!array_key_exists($field,$item))throw new DomainException('Registro strumento non valido.',409);
    $from=$item['inventoryOwner'];
    if(($from!==null&&(!is_int($from)||$from<1))||!is_int($item['originalHolder'])||$item['originalHolder']<1||
        ($item['heldItemId']!==null&&(!is_int($item['heldItemId'])||$item['heldItemId']<1))||
        ($item['heldInventoryId']!==null&&(!is_int($item['heldInventoryId'])||$item['heldInventoryId']<1||$from===null))||
        (!is_string($item['heldItemName'])&&$item['heldItemName']!==null)||
        (empty($item['heldItemName'])&&empty($item['heldItemId'])))
        throw new DomainException('Registro strumento non valido.',409);
    $owners=array_values(array_unique(array_filter([$from,$owner],static fn($id)=>$id!==null)));
    sort($owners,SORT_NUMERIC);
    foreach($owners as $id){
        $q=$pdo->prepare('SELECT id FROM trainers WHERE id=? AND campaign_id=? AND is_archived=0 FOR UPDATE');
        $q->execute([$id,$scope]);if(!$q->fetchColumn())throw new DomainException('Allenatore non disponibile.',404);
    }
    $q=$pdo->prepare('SELECT trainer_id FROM trainer_pokemon WHERE id=? AND campaign_id=? FOR UPDATE');
    $q->execute([$item['originalHolder'],$scope]);$row=$q->fetch(PDO::FETCH_ASSOC);
    if(!$row||($row['trainer_id']===null?null:(int)$row['trainer_id'])!==$from)
        throw new DomainException('Provenienza dello strumento non valida.',409);
    if($item['heldItemId']!==null&&!pokelar_cam_item_access($pdo,['campaignId'=>$scope],$item['heldItemId'],false,true))
        throw new DomainException('Strumento non disponibile.',404);
    if($item['heldInventoryId']!==null){
        pokelar_cam_inventory_guard($pdo,$from,$item['heldInventoryId'],$scope);
        $q=$pdo->prepare('SELECT item_id,item_name,quantity FROM trainer_inventory WHERE id=? AND trainer_id=? FOR UPDATE');
        $q->execute([$item['heldInventoryId'],$from]);$stock=$q->fetch(PDO::FETCH_ASSOC);
        if(!$stock||$stock['quantity']<1||
            ($stock['item_id']===null?null:(int)$stock['item_id'])!==$item['heldItemId']||
            $stock['item_name']!==$item['heldItemName'])
            throw new DomainException('Lo strumento scambiato non è più disponibile nella borsa di origine.',409);
    }
}

function pokelar_battle_finalize_held_transfers(PDO $pdo, array $state,?string $scope=null): void
{
    $placements = array_filter($state['heldOverrides'] ?? []);
    if (!$placements) return;

    if($scope!==null&&!$pdo->inTransaction())throw new LogicException('Scoped held closeout requires context lock');
    pokelar_battle_lock_closeout_owners($pdo,$state,$scope);
    $ids = array_unique([...array_keys($placements),...array_column($placements,'originalHolder')]);
    sort($ids,SORT_NUMERIC);
    $find = $pdo->prepare('SELECT trainer_id,held_item_id,held_item_name,held_inventory_id FROM trainer_pokemon WHERE id=?'.($scope!==null?' AND campaign_id=?':'').' FOR UPDATE');
    $rows = [];
    foreach ($ids as $id) {
        $find->execute([$id,...($scope!==null?[$scope]:[])]);
        $rows[$id] = $find->fetch();
        if (!$rows[$id]) throw new DomainException('Un Pokémon coinvolto nello scambio non è più disponibile.');
    }
    // Owner locks were acquired before the Pokemon locks above.

    $originalHolders = array_column($placements,'originalHolder');
    if($scope!==null){
        $roster=[];
        foreach($state['participants']??[] as $member)
            if(($member['kind']??null)==='pokemon'&&($member['pokemonId']??null)===($member['sourceId']??null))
                $roster[$member['pokemonId']]=$member;
        if(count($originalHolders)!==count($placements)||count(array_unique($originalHolders))!==count($placements))
            throw new DomainException('Strumento duplicato nello scambio.',409);
        // Preflight every placement before clearing any original holder.
        foreach($placements as $id=>$item){
            $original=$item['originalHolder']??null;
            foreach([$id,$original] as $pid){
                if(!isset($roster[$pid],$rows[$pid])||
                    ($rows[$pid]['trainer_id']===null?null:(int)$rows[$pid]['trainer_id'])!==($roster[$pid]['trainerId']??null))
                    throw new DomainException('Pokémon dello scambio non disponibile.',409);
            }
            $owner=$rows[$id]['trainer_id']===null?null:(int)$rows[$id]['trainer_id'];
            pokelar_battle_scoped_held_transfer_guard($pdo,$item,$owner,$scope);
            if(pokelar_catalog_mega_equipment($pdo,$item['heldItemId'],(string)$item['heldItemName'],$scope))
                throw new DomainException('L’equipaggiamento Mega non può lasciare il portatore.');
            $row=$rows[$original];
            if($row['held_item_name']!==$item['heldItemName']||$row['held_item_id']!=$item['heldItemId']||
                $row['held_inventory_id']!=$item['heldInventoryId'])
                throw new DomainException('Uno strumento scambiato è stato modificato nella scheda durante la lotta.');
        }
    }
    foreach ($placements as $id=>$item) {
        if (!in_array($id,$originalHolders,true) && ($rows[$id]['held_item_name'] !== null || $rows[$id]['held_item_id'] !== null)) {
            throw new DomainException('Il Pokémon destinatario tiene già un altro strumento nella scheda.');
        }
    }
    $clear = $pdo->prepare('UPDATE trainer_pokemon SET held_item_id=NULL,held_item_name=NULL,held_inventory_id=NULL WHERE id=?'.($scope!==null?' AND campaign_id=?':''));
    foreach ($placements as $item) {
        $original = $item['originalHolder'];
        $row = $rows[$original];
        if ($row['held_item_name'] !== $item['heldItemName'] || $row['held_item_id'] != $item['heldItemId'] ||
            $row['held_inventory_id'] != $item['heldInventoryId']) {
            throw new DomainException('Uno strumento scambiato è stato modificato nella scheda durante la lotta.');
        }
        $clear->execute([$original,...($scope!==null?[$scope]:[])]);
    }
    $equip = $pdo->prepare('UPDATE trainer_pokemon SET held_item_id=?,held_item_name=?,held_inventory_id=? WHERE id=?'.($scope!==null?' AND campaign_id=?':''));
    foreach ($placements as $id=>$item) {
        $owner = isset($rows[$id]['trainer_id']) ? (int) $rows[$id]['trainer_id'] : null;
        $inventory = pokelar_battle_transfer_held_inventory($pdo,$item,$owner,$scope);
        $equip->execute([$item['heldItemId'],$item['heldItemName'],$inventory,$id,...($scope!==null?[$scope]:[])]);
    }
}

// Inventory rows use aggregate used_count for explicit units. A legacy
// partially used stack without units is ambiguous; never guess its unit.
function pokelar_battle_scoped_held_unit_split(array $entry):array
{
    $quantity=(int)$entry['quantity'];$used=(int)$entry['used_count'];
    $units=pokelar_json_decode_array($entry['units_json']);
    if($quantity<1||$used<0)throw new DomainException('Contatore strumento non valido.',409);
    if(!$units){
        if(!in_array($entry['units_json'],[null,'','[]'],true)||($quantity>1&&$used>0)||
            ($entry['max_uses']!==null&&$used>(int)$entry['max_uses']))
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        return ['unit'=>null,'remaining'=>[],'movedUsed'=>$used,'remainingUsed'=>0];
    }
    if(!array_is_list($units)||count($units)!==$quantity)pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    $seen=[];
    foreach($units as $u){
        if(!is_array($u)||!is_int($u['unitIndex']??null)||$u['unitIndex']<1||isset($seen[$u['unitIndex']])||
            !is_int($u['maxUses']??null)||$u['maxUses']<1||!is_int($u['usedCount']??null)||
            $u['usedCount']<0||$u['usedCount']>$u['maxUses'])
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        $seen[$u['unitIndex']]=true;
    }
    if(array_sum(array_column($units,'usedCount'))!==$used)pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    $first=array_shift($units);
    return ['unit'=>[$first],'remaining'=>$units,'movedUsed'=>$first['usedCount'],'remainingUsed'=>array_sum(array_column($units,'usedCount'))];
}

function pokelar_battle_transfer_held_inventory(PDO $pdo, array $item, ?int $owner,?string $scope=null): ?int
{
    if($scope!==null)pokelar_battle_scoped_held_transfer_guard($pdo,$item,$owner,$scope);
    $inventory = $item['heldInventoryId'];
    if ($owner === $item['inventoryOwner']) return $inventory;
    if (pokelar_catalog_mega_equipment($pdo,(int)$item['heldItemId'],(string)$item['heldItemName'],$scope)) {
        throw new DomainException('L’equipaggiamento Mega non può lasciare il portatore.');
    }
    $entry = ['item_id'=>$item['heldItemId'],'item_name'=>$item['heldItemName']];
    $unit = null;
    if ($inventory !== null) {
        $query = $pdo->prepare('SELECT ti.* FROM trainer_inventory ti'.($scope!==null?' JOIN trainers t ON t.id=ti.trainer_id':'').' WHERE ti.id=? AND ti.trainer_id=? AND ti.quantity>0'.($scope!==null?' AND t.campaign_id=?':'').' FOR UPDATE');
        $query->execute([$inventory,$item['inventoryOwner'],...($scope!==null?[$scope]:[])]);
        $entry = $query->fetch();
        if (!$entry) throw new DomainException('Lo strumento scambiato non è più disponibile nella borsa di origine.');
        if($scope!==null){
            $split=pokelar_battle_scoped_held_unit_split($entry);
            // With several holders no explicit unit-to-holder mapping exists.
            if(($split['unit']!==null||$split['movedUsed']>0)&&
                pokelar_inventory_reserved($pdo,$inventory,$item['originalHolder'],$scope)>0)
                pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
            $unit=$split['unit'];$entry['used_count']=$split['movedUsed'];
            $pdo->prepare('UPDATE trainer_inventory SET quantity=quantity-1,units_json=?,used_count=? WHERE id=? AND trainer_id=? AND EXISTS(SELECT 1 FROM trainers t WHERE t.id=trainer_inventory.trainer_id AND t.campaign_id=?)')
                ->execute([pokelar_json_encode_nullable($split['remaining'] ?: null),$split['remainingUsed'],$inventory,$item['inventoryOwner'],$scope]);
        }else{
            $units = pokelar_json_decode_array($entry['units_json']);
            if ($units) $unit = [array_shift($units)];
            $pdo->prepare('UPDATE trainer_inventory SET quantity=quantity-1,units_json=? WHERE id=?')
                ->execute([pokelar_json_encode_nullable($units ?: null),$inventory]);
        }
    } elseif ($item['heldItemId'] !== null) {
        $query = $pdo->prepare('SELECT category,description,image_url FROM items i WHERE id=?'.($scope!==null?' AND '.pokelar_item_scope_sql('i','?'):''));
        $query->execute([$item['heldItemId'],...($scope!==null?[$scope]:[])]);
        $entry += $query->fetch() ?: [];
    }
    if ($owner === null) return null;
    pokelar_append_inventory($pdo,$owner,$entry,1,'BORSA',$unit,$scope);
    $new = (int) $pdo->lastInsertId();
    if ($unit === null && !empty($entry['used_count'])) {
        $pdo->prepare('UPDATE trainer_inventory SET used_count=? WHERE id=?'.($scope!==null?' AND trainer_id=? AND EXISTS(SELECT 1 FROM trainers t WHERE t.id=trainer_inventory.trainer_id AND t.campaign_id=?)':''))->execute([$entry['used_count'],$new,...($scope!==null?[$owner,$scope]:[])]);
    }
    return $new;
}
