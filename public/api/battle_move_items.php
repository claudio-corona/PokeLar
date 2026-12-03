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
    if (!empty($item['inventoryOwner'])) pokelar_lock_trainer_inventory($pdo,(int)$item['inventoryOwner']);
    $lock = $pdo->prepare('SELECT held_item_name,held_inventory_id,held_item_id FROM trainer_pokemon WHERE id=? FOR UPDATE');
    $lock->execute([$item['originalHolder']]);
    $original = $lock->fetch();
    if (!$original || $original['held_item_name']!==$item['heldItemName'] ||
        $original['held_item_id']!=$item['heldItemId'] || $original['held_inventory_id']!=$item['heldInventoryId']) {
        throw new DomainException('Lo strumento tenuto è cambiato durante la lotta.');
    }
    if ($disposition==='destroyed') pokelar_battle_transfer_held_inventory($pdo,$item,null);
    $pdo->prepare('UPDATE trainer_pokemon SET held_item_id=NULL,held_inventory_id=NULL,held_item_name=NULL WHERE id=?')
        ->execute([$item['originalHolder']]);
    $state['heldOverrides'][$holder['pokemonId']] = [];
    $state['displacedHeld'][$event] = ['item'=>$item,'holder'=>$holder['pokemonId'],'team'=>$holder['team'],'disposition'=>$disposition];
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
    pokelar_battle_displace_item($pdo,$state,$victim,$other,$loss['disposition'],$pending['id'].':'.$victim['key']);
    return $other['heldItemName'].($loss['disposition']==='destroyed' ? ' · distrutto' : ' · perso, unità conservata');
}
