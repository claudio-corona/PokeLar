<?php
declare(strict_types=1);

function pokelar_battle_item_move_managed(array $rules): bool
{
    foreach (['heldTransfer','heldLoss','eatHeldBerry','heldThrow','naturalGift','reuseSpentItem'] as $kind) {
        if (pokelar_battle_mechanics($rules,$kind)) return true;
    }
    return false;
}

function pokelar_battle_item_move_protected(PDO $pdo,array $card,array $item,bool $breaker): bool
{
    if (pokelar_catalog_mega_equipment($pdo,(int)$item['heldItemId'],(string)$item['heldItemName'])) return true;
    if (!$breaker && pokelar_battle_has_ability($card,'sticky-hold','antifurto')) return true;
    $name = pokelar_slug((string)$item['heldItemName']);
    if (str_starts_with($name,'lastra-') || str_starts_with($name,'maschera-') || str_ends_with($name,'-rom')) return true;
    $query = $pdo->prepare('SELECT category FROM items WHERE id=? OR slug=?');
    $query->execute([$item['heldItemId'],$name]);
    foreach ($query->fetchAll(PDO::FETCH_COLUMN) as $category) {
        if (preg_match('/evolut|mega-(?:stone|pietr)|megapietr|z-crystal|cristall.*-z/',pokelar_slug($category))) return true;
    }
    return false;
}

function pokelar_battle_held_move_dice(array $rules,array $target): int
{
    $item = pokelar_battle_held_item($target);
    if (!$item) return 0;
    $bonus = 0;
    foreach (pokelar_battle_mechanics($rules,'heldDamageDice') as $rule) {
        if ($rule['itemFilter']==='any' || pokelar_battle_is_berry($item)) $bonus += $rule['amount'];
    }
    return $bonus;
}

function pokelar_battle_is_berry(array $item): bool
{
    return str_starts_with(pokelar_slug((string)$item['heldItemName']),'bacca');
}

function pokelar_battle_displace_item(PDO $pdo,array &$state,array $holder,array $item,string $disposition,string $event): void
{
    if (pokelar_catalog_mega_equipment($pdo,(int)$item['heldItemId'],(string)$item['heldItemName'])) {
        throw new DomainException('L’equipaggiamento Mega non può lasciare il portatore.');
    }
    if (!empty($item['inventoryOwner'])) pokelar_lock_trainer_inventory($pdo,(int)$item['inventoryOwner']);
    $lock = $pdo->prepare('SELECT held_item_name,held_inventory_id,held_item_id FROM trainer_pokemon WHERE id=? FOR UPDATE');
    $lock->execute([$item['originalHolder']]);
    $original = $lock->fetch();
    if (!$original || $original['held_item_name']!==$item['heldItemName'] ||
        $original['held_item_id']!=$item['heldItemId'] || $original['held_inventory_id']!=$item['heldInventoryId']) {
        throw new DomainException('Lo strumento tenuto è cambiato durante la lotta.');
    }
    $snapshot = [];
    if ($disposition==='field' && !empty($item['heldInventoryId'])) {
        $query = $pdo->prepare('SELECT * FROM trainer_inventory WHERE id=? AND trainer_id=? FOR UPDATE');
        $query->execute([$item['heldInventoryId'],$item['inventoryOwner']]);
        $inventory = $query->fetch();
        if (!$inventory) throw new DomainException('Lo strumento lanciato non è più disponibile.');
        $units = pokelar_json_decode_array($inventory['units_json']);
        $snapshot = ['inventory'=>$inventory,'unit'=>$units[0] ?? null];
    }
    if (in_array($disposition,['destroyed','field'],true)) pokelar_battle_transfer_held_inventory($pdo,$item,null);
    $pdo->prepare('UPDATE trainer_pokemon SET held_item_id=NULL,held_inventory_id=NULL,held_item_name=NULL WHERE id=?')
        ->execute([$item['originalHolder']]);
    $state['heldOverrides'][$holder['pokemonId']] = [];
    $state['displacedHeld'][$event] = ['item'=>$item,'holder'=>$holder['pokemonId'],'team'=>$holder['team'],'disposition'=>$disposition]+$snapshot;
}

function pokelar_battle_item_move_hit(PDO $pdo,array &$state,array $pending,array $rules,array $source,array $victim,array $body,bool $breaker): ?string
{
    $transfer = pokelar_battle_mechanics($rules,'heldTransfer')[0] ?? null;
    $loss = pokelar_battle_mechanics($rules,'heldLoss')[0] ?? null;
    if (!$transfer && !$loss) return null;
    $attacker = pokelar_battle_card($pdo,$state,$source['pokemonId']) ?? [];
    $target = pokelar_battle_card($pdo,$state,$victim['pokemonId']) ?? [];
    $own = pokelar_battle_held_item($attacker);
    $other = pokelar_battle_held_item($target);
    if ($transfer) {
        if ($source['pokemonId']===$victim['pokemonId']) return null;
        $mode = $transfer['mode'];
        if (($mode==='steal' && ($own || !$other)) || ($mode==='give' && (!$own || $other)) || (!$own && !$other)) return null;
        if ($own && pokelar_battle_item_move_protected($pdo,$attacker,$own,false) ||
            $other && pokelar_battle_item_move_protected($pdo,$target,$other,$breaker)) return null;
        $state['heldOverrides'][$source['pokemonId']] = $other ?? [];
        $state['heldOverrides'][$victim['pokemonId']] = $own ?? [];
        return $rules['name_it'].' · strumenti tenuti trasferiti';
    }
    if (!$other || pokelar_battle_item_move_protected($pdo,$target,$other,$breaker)) return null;
    $disposition = $loss['disposition'];
    if ($disposition==='lost' && ($body['lostItemOnField'] ?? false)===true) $disposition = 'field';
    pokelar_battle_displace_item($pdo,$state,$victim,$other,$disposition,$pending['id'].':'.$victim['key']);
    return $other['heldItemName'].match ($disposition) {
        'destroyed'=>' · distrutto','field'=>' · recuperabile sul campo',default=>' · perso, unità conservata',
    };
}

function pokelar_battle_prepare_item_move(array $move,array $rules,array $card,array $choice): array
{
    $throw = pokelar_battle_mechanics($rules,'heldThrow')[0] ?? null;
    $gift = pokelar_battle_mechanics($rules,'naturalGift')[0] ?? null;
    if (!$throw && !$gift) return $move;
    $item = pokelar_battle_held_item($card);
    if (!$item || $gift && !pokelar_battle_is_berry($item)) throw new DomainException('La mossa richiede uno strumento tenuto adatto.');
    $move['moveHeldIdentity'] = pokelar_item_held_identity($card);
    if ($throw) {
        $class = pokelar_battle_is_berry($item) ? ($choice['berryClass'] ?? '') : 'heldItem';
        if (!is_string($class) || !isset($throw['damageDiceByClass'][$class]) || pokelar_battle_is_berry($item) && $class==='heldItem') {
            throw new DomainException('Il Master deve indicare la rarità della Bacca lanciata.');
        }
        $move['throwDice'] = $throw['damageDiceByClass'][$class];
    }
    if ($gift) {
        $flavor = $choice['flavor'] ?? '';
        if (!is_string($flavor) || !isset($gift['flavorTypes'][$flavor])) throw new DomainException('Il Master deve indicare il sapore della Bacca.');
        $move['naturalGiftType'] = $gift['flavorTypes'][$flavor];
    }
    return $move;
}

function pokelar_battle_recover_field_item(PDO $pdo,array &$state,string $event): ?string
{
    $record = $state['displacedHeld'][$event] ?? [];
    if (($record['disposition'] ?? '')!=='field') return null;
    $item = $record['item'];
    $owner = $item['inventoryOwner'];
    if ($owner) {
        pokelar_lock_trainer_inventory($pdo,(int)$owner);
        if (!empty($item['heldInventoryId'])) {
            $query = $pdo->prepare('SELECT units_json FROM trainer_inventory WHERE id=? AND trainer_id=? FOR UPDATE');
            $query->execute([$item['heldInventoryId'],$owner]);
            $row = $query->fetch();
            if ($row) {
                $units = pokelar_json_decode_array($row['units_json']);
                if (isset($record['unit'])) array_unshift($units,$record['unit']);
                $pdo->prepare('UPDATE trainer_inventory SET quantity=quantity+1,units_json=? WHERE id=?')
                    ->execute([pokelar_json_encode_nullable($units ?: null),$item['heldInventoryId']]);
            } else {
                pokelar_append_inventory($pdo,$owner,$record['inventory'] ?? ['item_id'=>$item['heldItemId'],'item_name'=>$item['heldItemName']],1,'BORSA',isset($record['unit']) ? [$record['unit']] : null);
            }
        } else {
            pokelar_append_inventory($pdo,$owner,['item_id'=>$item['heldItemId'],'item_name'=>$item['heldItemName']],1,'BORSA',null);
        }
    } elseif (!pokelar_battle_held_item(pokelar_battle_card($pdo,$state,$record['holder']) ?? [])) {
        $pdo->prepare('UPDATE trainer_pokemon SET held_item_id=?,held_item_name=? WHERE id=?')
            ->execute([$item['heldItemId'],$item['heldItemName'],$record['holder']]);
        $state['heldOverrides'][$record['holder']] = $item;
    } else {
        return null;
    }
    $state['displacedHeld'][$event]['disposition'] = 'recovered';
    return $item['heldItemName'];
}

function pokelar_battle_berry_move_hit(PDO $pdo,array &$state,array $pending,array $rules,array $source,array $victim,array $body,bool $breaker): ?array
{
    $eat = pokelar_battle_mechanics($rules,'eatHeldBerry')[0] ?? null;
    $throw = pokelar_battle_mechanics($rules,'heldThrow')[0] ?? null;
    $gift = pokelar_battle_mechanics($rules,'naturalGift')[0] ?? null;
    if (!$eat && !$throw && !$gift || pokelar_battle_item_restricted($state,$source)) return null;
    $holder = ($eat['holder'] ?? '')==='resolved_target' ? $victim : $source;
    $consumer = $throw ? $victim : $source;
    $card = pokelar_battle_card($pdo,$state,$holder['pokemonId']) ?? [];
    $item = pokelar_battle_held_item($card);
    if (!$item || pokelar_battle_item_move_protected($pdo,$card,$item,$breaker && $holder['key']!==$source['key'])) return null;
    if (($throw || $gift) && ($pending['move']['moveHeldIdentity'] ?? null)!==pokelar_item_held_identity($card)) return null;
    $berry = pokelar_battle_is_berry($item);
    if (($eat || $gift) && !$berry) return null;
    $name = $item['heldItemName'];
    $receiver = pokelar_battle_card($pdo,$state,$consumer['pokemonId']) ?? [];
    $canEat = ($receiver['hpCurrent'] ?? 0)>0 && pokelar_battle_held_effects_allowed($pdo,$receiver) &&
        !pokelar_battle_held_berry_blocked($pdo,$state,$consumer);
    $berryRule = pokelar_battle_berry_rule($name);
    $eatThrown = $throw && $berry && $berryRule && $canEat && pokelar_battle_has_ability($receiver,'cud-chew','ruminante');
    if ($throw && !$eatThrown) {
        pokelar_battle_displace_item($pdo,$state,$holder,$item,'field',$pending['id'].'-throw');
        return ['usedItem'=>$name,'disposition'=>'field'];
    }
    if (!$canEat && !$gift) return null;
    if (!$berryRule && $eat && ($body['manualBerry'] ?? false)!==true) return ['manual'=>'Conferma la risoluzione manuale della Bacca.'];
    $healing = $berryRule['hp'] ?? 0;
    $originalHealing = $healing;
    if (!$gift && $healing && pokelar_battle_has_ability($receiver,'ripen','maturazione')) {
        $healing = $state['combatEffects'][$consumer['key']]['ripenHealing'] ?? 0;
        if ($healing<$originalHealing) throw new DomainException('Indica la cura della Bacca con Maturazione.');
        unset($state['combatEffects'][$consumer['key']]['ripenHealing']);
    }
    if ($gift || $eatThrown || !empty($eat['consume'])) pokelar_battle_consume_equipped_berry($pdo,$state,$holder,$card,$item);
    if ($gift) return ['usedItem'=>$name,'disposition'=>'spent'];
    $result = $berryRule ? pokelar_battle_eat_berry($pdo,$state,$consumer,$receiver,$name,$berryRule,$healing,$originalHealing,true,$eatThrown || !empty($eat['consume'])) : ['usedItem'=>$name,'manual'=>true];
    if (isset($eat['afterStat'])) {
        $stat = $eat['afterStat'];
        pokelar_battle_apply_trait($state,$consumer,$receiver,$stat['stat'],$stat['amount'],$rules['name_it'],false);
    }
    return $result;
}
