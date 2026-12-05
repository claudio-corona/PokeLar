<?php
declare(strict_types=1);

function pokelar_battle_item_event(array &$state,array $user,array $recipient,string $name,string $outcome,int $quantity=1,array $extra=[]): void
{
    $state['itemHistory'][] = $extra + [
        'id'=>count($state['itemHistory'] ?? []),'round'=>$state['round'],'team'=>$user['team'],
        'user'=>$user['pokemonId'] ?? null,'recipient'=>$recipient['pokemonId'] ?? null,
        'name'=>$name,'outcome'=>$outcome,'quantity'=>$quantity,
    ];
}

function pokelar_battle_food_event(array $state,array $source): ?int
{
    foreach (array_reverse($state['itemHistory'] ?? [],true) as $index=>$event) {
        if ($event['outcome']==='eaten' && $event['round']===$state['round'] &&
            $event['recipient']===$source['pokemonId'] && empty($event['belch'])) return $index;
    }
    return null;
}

function pokelar_battle_item_presence(array $state,array $target,array $card): bool
{
    if (pokelar_battle_held_item($card)) return true;
    foreach ($state['itemHistory'] ?? [] as $event) {
        if ($event['team']===$target['team'] && in_array($event['outcome'],['used','spent','eaten','reused'],true)) return true;
    }
    return false;
}

function pokelar_battle_item_restricted(array $state,array $source): bool
{
    return pokelar_battle_field_has($state,'itemRestriction') ||
        isset($state['itemEmbargo']['pokemon'][$source['pokemonId'] ?? 0]) ||
        empty($source['pokemonId']) && isset($state['itemEmbargo']['trainer'][$source['trainerId'] ?? 0]);
}

function pokelar_battle_recycle_options(array $state,array $source): array
{
    if (($state['recycleUses'][$source['pokemonId']] ?? 0)>=3 || pokelar_battle_item_restricted($state,$source)) return [];
    $options = [];
    foreach ($state['itemHistory'] ?? [] as $event) {
        if (isset($event['berryRule']) || isset($event['potionUnits']) || isset($event['medicineRule']) || isset($event['useProfile'])) {
            $options[$event['id']] = $event['name'].' · round '.$event['round'].(!empty($event['recycled']) ? ' · già riutilizzato' : '');
        }
    }
    return $options;
}

function pokelar_battle_recycle_event(PDO $pdo,array &$state,array $source,array $body): ?string
{
    $id = $body['recycleEvent'] ?? '';
    if (!is_string($id) || !array_key_exists($id,pokelar_battle_recycle_options($state,$source))) return null;
    $event = $state['itemHistory'][$id];
    if (!empty($event['recycled']) && ($body['repeatRecycle'] ?? false)!==true) return null;
    $key = $body['recycleTarget'] ?? $source['key'];
    $recipient = is_string($key) ? ($state['participants'][$key] ?? []) : [];
    if (empty($recipient['active']) || empty($recipient['pokemonId']) || $recipient['team']!==$source['team']) return null;
    $card = pokelar_battle_card($pdo,$state,$recipient['pokemonId']) ?? [];
    if (($card['hpCurrent'] ?? 0)<=0) return null;
    $block = null;
    if (isset($event['berryRule'])) {
        if (pokelar_battle_held_berry_blocked($pdo,$state,$recipient) || !pokelar_battle_held_effects_allowed($pdo,$card)) return null;
        $hp = $event['berryRule']['hp'] ?? 0;
        $healing = $hp;
        if ($hp && pokelar_battle_has_ability($card,'ripen','maturazione')) {
            $healing = $state['combatEffects'][$recipient['key']]['ripenHealing'] ?? 0;
            if ($healing<$hp) throw new DomainException('Indica la cura della Bacca con Maturazione.');
            unset($state['combatEffects'][$recipient['key']]['ripenHealing']);
        }
        pokelar_battle_eat_berry($pdo,$state,$recipient,$card,$event['name'],$event['berryRule'],$healing,$hp,false);
    } elseif (isset($event['potionUnits'])) {
        pokelar_battle_field_heal($pdo,$state,$recipient,$event['potionUnits']);
    } elseif (isset($event['medicineRule'])) {
        $medicine = $event['medicineRule'];
        if (!empty($medicine['full'])) {
            $locks = $medicine['blocksCampaignHealing'] ??
                (pokelar_battle_healing_rule($event['name'])['blocksCampaignHealing'] ?? false);
            if ($locks) {
                $hour = pokelar_campaign_require_healing_day(pokelar_campaign_lock($pdo));
                $trainer = $source['trainerId'] ?? $event['usingTrainerId'] ?? $recipient['trainerId'] ?? null;
                if ($trainer === null && isset($event['inventoryId'])) {
                    $owner = $pdo->prepare('SELECT trainer_id FROM trainer_inventory WHERE id=?');
                    $owner->execute([$event['inventoryId']]);
                    $trainer = $owner->fetchColumn() ?: null;
                }
                if ($trainer === null) throw new DomainException('Risolvi il riuso della cura completa con il Master.');
            }
            $missing = max(0,$card['hpMax']-$card['hpCurrent']);
            if ($missing) {
                $applied = pokelar_battle_apply_hp($pdo,$recipient['pokemonId'],$missing,$state);
                if ($applied['delta']>0) $state['healing'][$recipient['key']] = max(3,$state['healing'][$recipient['key']] ?? 0);
            }
            if ($locks) {
                $request = substr(hash('sha256',implode(':',['recycle',$state['sceneBattleId'] ?? 0,$state['round'],
                    $source['pokemonId'],$id,$state['recycleUses'][$source['pokemonId']] ?? 0])),0,36);
                $block = pokelar_campaign_record_heal_block($pdo,(int)$trainer,$recipient['pokemonId'],
                    ['item_id'=>$event['itemId'] ?? null,'item_name'=>$event['name']],$request,$hour);
            }
        }
        $cures = $medicine['conditions'] ?? (!empty($medicine['allConditions']) ? POKELAR_V6_AILMENTS : []);
        foreach (pokelar_battle_statuses($card['statusCondition']) as $condition) {
            $kind = pokelar_battle_status_key($condition);
            if (in_array($kind,$cures,true)) {
                pokelar_battle_remove_condition($pdo,$state,$recipient,$card,$kind);
                $card = pokelar_battle_card($pdo,$state,$recipient['pokemonId']);
            }
        }
    } else {
        $profile = $event['useProfile'];
        if (!in_array($profile['target'],['pokemon','either'],true)) return null;
        $query = $pdo->prepare('SELECT * FROM trainer_pokemon WHERE id=? FOR UPDATE');
        $query->execute([$recipient['pokemonId']]);
        $row = $query->fetch();
        if (!$row) return null;
        pokelar_apply_item_effects($pdo,$profile,$row,true,$state,$recipient,$event['name']);
    }
    $state['itemHistory'][$id]['recycled'] = true;
    $state['recycleUses'][$source['pokemonId']] = ($state['recycleUses'][$source['pokemonId']] ?? 0)+1;
    pokelar_battle_item_event($state,$source,$recipient,$event['name'],'reused',$event['quantity'],['originalEvent'=>$event['id']]);
    return 'Riciclo · '.$event['name'].($block === null ? '' : ' · '.pokelar_campaign_heal_block_message($block));
}

function pokelar_battle_tea_preview(PDO $pdo,array $state,array $targets): array
{
    $held = [];
    $owners = [];
    foreach ($targets as $key) {
        $member = $state['participants'][$key] ?? [];
        if (empty($member['active']) || empty($member['pokemonId'])) continue;
        $card = pokelar_battle_card($pdo,$state,$member['pokemonId']) ?? [];
        if (($card['hpCurrent'] ?? 0)<=0) continue;
        $item = pokelar_battle_held_item($card);
        if ($item && pokelar_battle_is_berry($item) && !pokelar_battle_item_move_protected($pdo,$card,$item,false)) $held[$key] = $item;
        if ($member['trainerId']) $owners[$member['trainerId']] = true;
    }
    $bag = [];
    $query = $pdo->prepare("SELECT id,trainer_id,item_name,quantity,units_json,used_count FROM trainer_inventory WHERE trainer_id=? AND section IN ('BORSA','TASCA') AND quantity>0 ORDER BY id");
    foreach (array_keys($owners) as $owner) {
        $query->execute([$owner]);
        foreach ($query as $row) {
            if (!pokelar_battle_is_berry(['heldItemName'=>$row['item_name']])) continue;
            $equipped = 0;
            // Equipped units are treated separately and counted only once.
            foreach ($state['participants'] as $member) {
                if (empty($member['pokemonId'])) continue;
                $card = pokelar_battle_card($pdo,$state,$member['pokemonId']) ?? [];
                if (($card['heldInventoryId'] ?? null)===$row['id']) $equipped++;
            }
            $row['quantity'] = max(0,(int)$row['quantity']-$equipped);
            if ($row['quantity']) $bag[$row['id']] = $row;
        }
    }
    return ['held'=>$held,'bag'=>$bag];
}

function pokelar_battle_tea_token(array $preview): string
{
    return hash('sha256',json_encode($preview,JSON_THROW_ON_ERROR));
}

function pokelar_battle_tea_use(PDO $pdo,array &$state,array $pending,array $source,array $victim,array $body): ?string
{
    $action = $pending['id'];
    $key = $victim['key'];
    $owner = $victim['trainerId'] ?? null;
    if (isset($state['teaActions'][$action]['targets'][$key]) || pokelar_battle_item_restricted($state,$source)) return null;
    if ($owner) pokelar_lock_trainer_inventory($pdo,(int)$owner);
    $preview = pokelar_battle_tea_preview($pdo,$state,[$key]);
    if ($owner && isset($state['teaActions'][$action]['owners'][$owner])) $preview['bag'] = [];
    if (($body['teaToken'] ?? '')!==pokelar_battle_tea_token($preview)) return null;
    $quantities = $body['teaQuantities'] ?? [];
    if (!is_array($quantities)) throw new DomainException('Quantità delle Bacche non valide.');
    foreach ($quantities as $inventory=>$quantity) {
        if (!is_int($quantity) || $quantity<0 || $quantity>($preview['bag'][$inventory]['quantity'] ?? 0)) {
            throw new DomainException('Le quantità confermate superano le Bacche disponibili.');
        }
    }
    $state['teaActions'][$action]['targets'][$key] = true;
    if ($owner) $state['teaActions'][$action]['owners'][$owner] = true;
    foreach ($preview['held'] as $memberKey=>$item) {
        $member = $state['participants'][$memberKey];
        $card = pokelar_battle_card($pdo,$state,$member['pokemonId']);
        pokelar_battle_consume_equipped_berry($pdo,$state,$member,$card,$item,null,false);
        pokelar_battle_item_event($state,$member,$member,$item['heldItemName'],'discarded');
    }
    foreach ($preview['bag'] as $row) {
        $quantity = $quantities[$row['id']] ?? 0;
        if (!$quantity) continue;
        pokelar_battle_resolve_inventory($pdo,(int)$row['trainer_id'],(int)$row['id'],$quantity);
        pokelar_battle_item_event($state,$source,$victim,$row['item_name'],'discarded',$quantity);
    }
    return 'Ora del Tè · Bacche confermate rimosse senza effetti alimentari';
}

function pokelar_battle_history_move_hit(PDO $pdo,array &$state,array $pending,array $rules,array $source,array $victim,array $body): ?string
{
    $restriction = pokelar_battle_mechanics($rules,'itemUseRestriction')[0] ?? null;
    if (($restriction['scope'] ?? '')==='battlefield' && empty($state['terrainSuppressed'])) {
        $state['effects']['magic-room'] ??= ['key'=>'magic-room','name'=>'Magicozona','kind'=>'Altro','team'=>'',
            'rounds'=>$restriction['durationRounds'],'secret'=>false,'fieldRule'=>['effect'=>'itemRestriction']];
        return 'Magicozona · effetti e uso degli strumenti sospesi';
    }
    if (($restriction['scope'] ?? '')==='targetTrainerAndPartners') {
        $state['itemEmbargo']['pokemon'][$victim['pokemonId']] = true;
        if ($victim['trainerId']) $state['itemEmbargo']['trainer'][$victim['trainerId']] = true;
        return 'Divieto · utilizzo di strumenti impedito per la scena';
    }
    if (pokelar_battle_mechanics($rules,'teaTime')) return pokelar_battle_tea_use($pdo,$state,$pending,$source,$victim,$body);
    if (pokelar_battle_mechanics($rules,'reuseSpentItem')) return pokelar_battle_recycle_event($pdo,$state,$source,$body);
    return null;
}
