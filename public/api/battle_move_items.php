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

function pokelar_battle_displace_item(PDO $pdo,array &$state,array $holder,array $item,string $disposition,string $event,?string $scope=null): void
{
    if($scope!==null){
        if(!in_array($disposition,['field','destroyed'],true)||isset($state['displacedHeld'][$event]))
            throw new DomainException('Registro strumento non valido.',409);
        pokelar_battle_scoped_held_card($pdo,$state,$holder,$item,$scope);
    }
    if (pokelar_catalog_mega_equipment($pdo,(int)$item['heldItemId'],(string)$item['heldItemName'],$scope)) {
        throw new DomainException('L’equipaggiamento Mega non può lasciare il portatore.');
    }
    if (!empty($item['inventoryOwner'])) pokelar_lock_trainer_inventory($pdo,(int)$item['inventoryOwner'],$scope);
    $lock = $pdo->prepare('SELECT held_item_name,held_inventory_id,held_item_id FROM trainer_pokemon WHERE id=?'.($scope!==null?' AND campaign_id=?':'').' FOR UPDATE');
    $lock->execute([$item['originalHolder'],...($scope!==null?[$scope]:[])]);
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
    if (in_array($disposition,['destroyed','field'],true)) pokelar_battle_transfer_held_inventory($pdo,$item,null,$scope);
    $pdo->prepare('UPDATE trainer_pokemon SET held_item_id=NULL,held_inventory_id=NULL,held_item_name=NULL WHERE id=?'.($scope!==null?' AND campaign_id=?':''))
        ->execute([$item['originalHolder'],...($scope!==null?[$scope]:[])]);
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

// Closeout recovery is deliberately narrower than the legacy field
// ledger: only a physical, owned, non-serialized unit with an exact
// surviving inventory row and an unambiguous before/after quantity.
// This read-only preflight runs for the entire ledger before cleanup.
function pokelar_battle_scoped_field_closeout_guard(PDO $pdo,array $state,string $scope):void
{
    if(!$pdo->inTransaction())throw new LogicException('Scoped field closeout requires context lock');
    $records=$state['displacedHeld']??[];
    if(!is_array($records))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    $roster=[];$holders=[];$stocks=[];
    foreach($state['participants'] as $member)
        if(($member['kind']??null)==='pokemon')$roster[$member['pokemonId']]=$member;
    foreach($records as $event=>$record){
        if(!is_string($event)||$event===''||!is_array($record)||
            !in_array($record['disposition']??null,['field','recovered'],true)||
            !is_array($record['item']??null)||!is_array($record['inventory']??null)||isset($record['unit']))
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        $item=$record['item'];$snapshot=$record['inventory'];
        $holder=$record['holder']??null;$owner=$item['inventoryOwner']??null;$stock=$item['heldInventoryId']??null;
        if(!is_int($holder)||!isset($roster[$holder])||isset($holders[$holder])||
            ($item['originalHolder']??null)!==$holder||!is_int($owner)||$owner!==($roster[$holder]['trainerId']??null)||
            ($record['team']??null)!==($roster[$holder]['team']??null)||
            !is_int($stock)||$stock<1||isset($stocks[$stock])||
            !is_int($item['heldItemId']??null)||($state['heldOverrides'][$holder]??null)!==[])
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        $provenance=$item;$provenance['heldInventoryId']=null;
        pokelar_battle_scoped_held_transfer_guard($pdo,$provenance,$owner,$scope);
        if(pokelar_catalog_mega_equipment($pdo,$item['heldItemId'],(string)$item['heldItemName'],$scope))
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        $card=$pdo->prepare('SELECT held_item_id,held_item_name,held_inventory_id FROM trainer_pokemon WHERE id=? AND campaign_id=? FOR UPDATE');
        $card->execute([$holder,$scope]);$equipment=$card->fetch(PDO::FETCH_ASSOC);
        if(!$equipment||$equipment['held_item_id']!==null||$equipment['held_inventory_id']!==null||
            !in_array($equipment['held_item_name'],[null,''],true))pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        pokelar_cam_inventory_guard($pdo,$owner,$stock,$scope);
        $q=$pdo->prepare('SELECT id,trainer_id,item_id,item_name,quantity,used_count,units_json FROM trainer_inventory WHERE id=? AND trainer_id=? FOR UPDATE');
        $q->execute([$stock,$owner]);$current=$q->fetch(PDO::FETCH_ASSOC);
        $before=(int)($snapshot['quantity']??0);
        if(!$current||$before<1||(int)($snapshot['id']??0)!==$stock||(int)($snapshot['trainer_id']??0)!==$owner||
            (int)($snapshot['item_id']??0)!==$item['heldItemId']||($snapshot['item_name']??null)!==$item['heldItemName']||
            (int)$current['item_id']!==$item['heldItemId']||$current['item_name']!==$item['heldItemName']||
            !array_key_exists('used_count',$snapshot)||!array_key_exists('units_json',$snapshot)||
            (int)$snapshot['used_count']!==0||(int)$current['used_count']!==0||
            pokelar_json_decode_array($snapshot['units_json'])||pokelar_json_decode_array($current['units_json'])||
            (int)$current['quantity']!==$before-($record['disposition']==='field'?1:0))
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        $holders[$holder]=true;$stocks[$stock]=true;
    }
}

function pokelar_battle_recover_field_item(PDO $pdo,array &$state,string $event,?string $scope=null): ?string
{
    $record = $state['displacedHeld'][$event] ?? [];
    if (($record['disposition'] ?? '')!=='field') return null;
    $item = $record['item'];
    $owner = $item['inventoryOwner'];
    if($scope!==null){
        if(!$pdo->inTransaction())throw new LogicException('Scoped item recovery requires context lock');
        // A dropped item has already left the inventory; stock may be zero
        // or the row removed. Validate the original holder and catalog,
        // then separately validate any surviving inventory row.
        $provenance=$item;$provenance['heldInventoryId']=null;
        pokelar_battle_scoped_held_transfer_guard($pdo,$provenance,$owner,$scope);
        $holder=null;$original=null;
        foreach($state['participants']??[] as $member){
            if(($member['kind']??null)!=='pokemon'||($member['sourceId']??null)!==($member['pokemonId']??null))continue;
            if($member['pokemonId']===$record['holder'])$holder=$member;
            if($member['pokemonId']===$item['originalHolder'])$original=$member;
        }
        if(!$holder||!$original||($original['trainerId']??null)!==$owner||
            !pokelar_admin_fetch_single_pokemon($pdo,$record['holder'],[],$scope))
            throw new DomainException('Registro strumento non valido.',409);
        if($owner===null&&$record['holder']!==$item['originalHolder'])pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        if(!empty($item['heldInventoryId'])){
            $q=$pdo->prepare('SELECT trainer_id,item_id,item_name FROM trainer_inventory WHERE id=? FOR UPDATE');
            $q->execute([$item['heldInventoryId']]);$stock=$q->fetch(PDO::FETCH_ASSOC);
            if($stock){
                pokelar_cam_inventory_guard($pdo,(int)$owner,$item['heldInventoryId'],$scope);
                if((int)$stock['trainer_id']!==$owner||($stock['item_id']===null?null:(int)$stock['item_id'])!==$item['heldItemId']||
                    $stock['item_name']!==$item['heldItemName'])throw new DomainException('Registro strumento non valido.',409);
            }
            if(isset($record['inventory'])&&(($record['inventory']['item_id']===null?null:(int)$record['inventory']['item_id'])!==$item['heldItemId']||
                $record['inventory']['item_name']!==$item['heldItemName']))throw new DomainException('Registro strumento non valido.',409);
        }
    }
    if ($owner) {
        pokelar_lock_trainer_inventory($pdo,(int)$owner,$scope);
        if (!empty($item['heldInventoryId'])) {
            $query = $pdo->prepare('SELECT units_json FROM trainer_inventory WHERE id=? AND trainer_id=? FOR UPDATE');
            $query->execute([$item['heldInventoryId'],$owner]);
            $row = $query->fetch();
            if ($row) {
                $units = pokelar_json_decode_array($row['units_json']);
                if (isset($record['unit'])) array_unshift($units,$record['unit']);
                $pdo->prepare('UPDATE trainer_inventory SET quantity=quantity+1,units_json=? WHERE id=?'.($scope!==null?' AND trainer_id=? AND EXISTS(SELECT 1 FROM trainers t WHERE t.id=trainer_inventory.trainer_id AND t.campaign_id=?)':''))
                    ->execute([pokelar_json_encode_nullable($units ?: null),$item['heldInventoryId'],...($scope!==null?[$owner,$scope]:[])]);
            } else {
                pokelar_append_inventory($pdo,$owner,$record['inventory'] ?? ['item_id'=>$item['heldItemId'],'item_name'=>$item['heldItemName']],1,'BORSA',isset($record['unit']) ? [$record['unit']] : null,$scope);
            }
        } else {
            pokelar_append_inventory($pdo,$owner,['item_id'=>$item['heldItemId'],'item_name'=>$item['heldItemName']],1,'BORSA',null,$scope);
        }
    } elseif (!pokelar_battle_held_item(pokelar_battle_card($pdo,$state,$record['holder'],$scope) ?? [])) {
        $pdo->prepare('UPDATE trainer_pokemon SET held_item_id=?,held_item_name=? WHERE id=?'.($scope!==null?' AND campaign_id=?':''))
            ->execute([$item['heldItemId'],$item['heldItemName'],$record['holder'],...($scope!==null?[$scope]:[])]);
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
