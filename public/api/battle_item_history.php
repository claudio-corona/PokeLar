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
        if (isset($event['berryRule']) || isset($event['potionUnits'])) {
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
    $card = pokelar_battle_card($pdo,$state,$source['pokemonId']) ?? [];
    if (($card['hpCurrent'] ?? 0)<=0) return null;
    if (isset($event['berryRule'])) {
        if (pokelar_battle_held_berry_blocked($pdo,$state,$source) || !pokelar_battle_held_effects_allowed($pdo,$card)) return null;
        $hp = $event['berryRule']['hp'] ?? 0;
        $healing = $hp;
        if ($hp && pokelar_battle_has_ability($card,'ripen','maturazione')) {
            $healing = $state['combatEffects'][$source['key']]['ripenHealing'] ?? 0;
            if ($healing<$hp) throw new DomainException('Indica la cura della Bacca con Maturazione.');
            unset($state['combatEffects'][$source['key']]['ripenHealing']);
        }
        pokelar_battle_eat_berry($pdo,$state,$source,$card,$event['name'],$event['berryRule'],$healing,$hp,false);
    } else {
        pokelar_battle_field_heal($pdo,$state,$source,$event['potionUnits']);
    }
    $state['itemHistory'][$id]['recycled'] = true;
    $state['recycleUses'][$source['pokemonId']] = ($state['recycleUses'][$source['pokemonId']] ?? 0)+1;
    pokelar_battle_item_event($state,$source,$source,$event['name'],'reused',$event['quantity'],['originalEvent'=>$event['id']]);
    return 'Riciclo · '.$event['name'];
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

function pokelar_battle_tea_use(PDO $pdo,array &$state,array $pending,array $source,array $body): ?string
{
    if (isset($state['teaActions'][$pending['id']]) || pokelar_battle_item_restricted($state,$source)) return null;
    $targets = array_keys($state['participants']);
    $owners = [];
    foreach ($targets as $key) {
        $id = $state['participants'][$key]['trainerId'] ?? null;
        if ($id) $owners[$id] = $id;
    }
    sort($owners,SORT_NUMERIC);
    foreach ($owners as $id) pokelar_lock_trainer_inventory($pdo,$id);
    $preview = pokelar_battle_tea_preview($pdo,$state,$targets);
    if (($body['teaToken'] ?? '')!==pokelar_battle_tea_token($preview)) return null;
    $state['teaActions'][$pending['id']] = true;
    foreach ($preview['held'] as $key=>$item) {
        $member = $state['participants'][$key];
        $card = pokelar_battle_card($pdo,$state,$member['pokemonId']);
        pokelar_battle_consume_equipped_berry($pdo,$state,$member,$card,$item,null,false);
        pokelar_battle_item_event($state,$member,$member,$item['heldItemName'],'discarded');
    }
    foreach ($preview['bag'] as $row) {
        pokelar_battle_resolve_inventory($pdo,(int)$row['trainer_id'],(int)$row['id'],(int)$row['quantity']);
        pokelar_battle_item_event($state,$source,$source,$row['item_name'],'discarded',(int)$row['quantity']);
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
    if (pokelar_battle_mechanics($rules,'teaTime')) return pokelar_battle_tea_use($pdo,$state,$pending,$source,$body);
    if (pokelar_battle_mechanics($rules,'reuseSpentItem')) return pokelar_battle_recycle_event($pdo,$state,$source,$body);
    return null;
}
