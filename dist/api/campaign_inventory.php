<?php
declare(strict_types=1);

// A malformed foreign link must never turn into a free unit or let an old
// catalog row become a local one. No writes on inconsistent stock.
function pokelar_cam_inventory_guard(PDO $pdo,int $trainer,int $inventory,string $scope):void{
    if(!pokelar_cam_inventory_exists($pdo,['campaignId'=>$scope],$inventory,(string)$trainer,true))pokelar_cam_deny(404,'INVENTORY_NOT_AVAILABLE');
    $q=$pdo->prepare('SELECT item_id FROM trainer_inventory WHERE id=? AND trainer_id=? FOR UPDATE');$q->execute([$inventory,$trainer]);$r=$q->fetch();
    if($r['item_id']!==null&&!pokelar_cam_item_access($pdo,['campaignId'=>$scope],$r['item_id']))pokelar_cam_deny(409,'INVENTORY_SCOPE_INVALID');
    $q=$pdo->prepare('SELECT 1 FROM trainer_pokemon WHERE held_inventory_id=? AND (NOT(campaign_id <=> ?) OR NOT(trainer_id <=> ?)) LIMIT 1');
    $q->execute([$inventory,$scope,$trainer]);if($q->fetchColumn())pokelar_cam_deny(409,'INVENTORY_SCOPE_INVALID');
}
// The caller holds the inventory locks. Split a pocket stack inside the
// existing transaction, retaining each row's equipment and usage history.
function pokelar_pocket_parts(PDO $pdo,int $trainer,array $item,int $quantity,bool $internal,string $scope):array{
    if($item['section']!=='TASCA'||!$item['item_id'])throw new DomainException('Aggiorna la Tasca.',409);
    $q=$pdo->prepare("SELECT id, quantity FROM trainer_inventory
        WHERE trainer_id=? AND item_id=? AND section='TASCA' ORDER BY slot_index,id FOR UPDATE");
    $q->execute([$trainer,$item['item_id']]);
    $rows=$q->fetchAll(PDO::FETCH_ASSOC);
    $all=$internal && $quantity===array_sum(array_column($rows,'quantity'));
    $parts=[];
    foreach($rows as $row){
        $id=(int)$row['id'];
        $free=(int)$row['quantity']-($all?0:pokelar_inventory_reserved($pdo,$id,0,$scope));
        if($free<=0)continue;
        $parts[$id]=min($free,$quantity);
        $quantity-=$parts[$id];
        if(!$quantity)return $parts;
    }
    throw new DomainException('Disponibilità insufficiente. Sposta solo gli esemplari liberi o l’intera pila nello Zaino.',409);
}

function pokelar_inventory_pocket(PDO $pdo,array $user,int $trainerId,int $inventoryId,array $body,?string $scope=null,bool $part=false):array{
    $section = $body['section'] ?? '';
    $quantity = filter_var($body['quantity'] ?? null, FILTER_VALIDATE_INT);
    if ($trainerId <= 0 || $quantity === false || $quantity < 1 || !in_array($section, ['BORSA', 'TASCA'], true)) {
        throw new DomainException('Destinazione o quantità non valida.',400);
    }

    if(!$pdo->inTransaction())throw new LogicException('Inventory requires transaction');
    pokelar_lock_trainer_inventory($pdo,$trainerId,$scope);
    if($scope!==null)pokelar_cam_inventory_guard($pdo,$trainerId,$inventoryId,$scope);
        $get = $pdo->prepare(
            'SELECT ti.*, COALESCE(i.is_stackable, 1) AS is_stackable
             FROM trainer_inventory ti'.($scope!==null?pokelar_item_catalog_join(true):' LEFT JOIN items i ON i.id = ti.item_id').'
             WHERE ti.id = ? AND ti.trainer_id = ? FOR UPDATE'
        );
        $get->execute([$inventoryId,$trainerId]);
        $item = $get->fetch();
        if($scope!==null && $item && ($body['grouped']??false)===true && $item['is_stackable']){
            foreach(pokelar_pocket_parts($pdo,$trainerId,$item,$quantity,true,$scope) as $id=>$count){
                pokelar_inventory_pocket($pdo,$user,$trainerId,$id,['section'=>$section,'quantity'=>$count],$scope,true);
            }
            return ['ok'=>true,'trainerId'=>$trainerId,'items'=>pokelar_fetch_trainer_inventory($pdo,$trainerId,$scope)];
        }
        if (!$item || $quantity > (int) $item['quantity'] || $item['section'] === $section) {
            throw new DomainException('Disponibilità in Borsa insufficiente o sezione già aggiornata.',409);
        }
        if (!$item['is_stackable'] && $quantity > 1) {
            throw new DomainException('Trasferisci una sola unità alla volta per gli strumenti non impilabili.',409);
        }

        $slot = $pdo->prepare('SELECT COALESCE(MAX(slot_index), 0) + 1 FROM trainer_inventory WHERE trainer_id = ? AND section = ?');
        $slot->execute([$trainerId, $section]);
        $nextSlot = (int) $slot->fetchColumn();
        $remaining = (int) $item['quantity'] - $quantity;
        if ($remaining > 0 && $remaining < pokelar_inventory_reserved($pdo,(int)$item['id'],0,$scope)) {
            throw new DomainException('Puoi spostare l’intera riga oppure soltanto gli esemplari liberi.',409);
        }
        if ($remaining === 0) {
            // Keep the same ID so an equipped item remains linked to its Pokémon.
            $pdo->prepare('UPDATE trainer_inventory SET section = ?, slot_index = ? WHERE id = ?')
                ->execute([$section, $nextSlot, $item['id']]);
        } else {
            $units = pokelar_json_decode_array($item['units_json']);
            $selected = array_splice($units, 0, $quantity);
            // A legacy row without per-unit bookkeeping tracks use on the first unit.
            $countUses = static fn(array $part): int => array_sum(array_map(static fn(array $unit): int => (int) ($unit['usedCount'] ?? 0), $part));
            $movedUsed = $selected ? $countUses($selected) : (int) $item['used_count'];
            $remainingUsed = $countUses($units);
            $reindex = static function (array $part): array {
                foreach ($part as $index => &$unit) {
                    $unit['unitIndex'] = $index + 1;
                }
                return $part;
            };
            $pdo->prepare(
                'INSERT INTO trainer_inventory
                 (trainer_id, item_id, section, slot_index, item_name, category, description, quantity, max_uses, used_count, units_json, image_url)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )->execute([
                $trainerId, $item['item_id'], $section, $nextSlot, $item['item_name'], $item['category'], $item['description'],
                $quantity, $item['max_uses'], $movedUsed, pokelar_json_encode_nullable($selected ? $reindex($selected) : null), $item['image_url'],
            ]);
            $pdo->prepare('UPDATE trainer_inventory SET quantity = ?, used_count = ?, units_json = ? WHERE id = ?')
                ->execute([$remaining, $remainingUsed, pokelar_json_encode_nullable($units ? $reindex($units) : null), $item['id']]);
        }
        pokelar_log_operation($pdo, $user, 'transfer_inventory_section', 'trainer_inventory', (string) $item['id'],
            ['trainerId' => $trainerId, 'quantity' => $quantity, 'from' => $item['section'], 'to' => $section],false,$scope);
        if($part)return ['ok'=>true];
        return ['ok'=>true,'trainerId'=>$trainerId,'items'=>pokelar_fetch_trainer_inventory($pdo,$trainerId,$scope)];

}

function pokelar_inventory_transfer(PDO $pdo,array $user,int $sourceId,int $inventoryId,array $body,?string $scope=null):array{
    $targetId = (int) ($body['targetTrainerId'] ?? 0);
    $quantity = (int) ($body['quantity'] ?? 0);
    if ($sourceId <= 0 || $quantity < 1 || $targetId < 0 || $sourceId === $targetId) {
        throw new DomainException('Trasferimento non valido.',400);
    }
    if(!$pdo->inTransaction())throw new LogicException('Inventory requires transaction');
    if($scope!==null){
        if(!is_int($body['targetTrainerId']??null)||!is_int($body['quantity']??null))throw new DomainException('Trasferimento non valido.',400);
        if($targetId===0)pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        $q=$pdo->prepare('SELECT id FROM trainers WHERE id=? AND campaign_id=? AND is_archived=0');
        $q->execute([$targetId,$scope]);if(!$q->fetchColumn())pokelar_cam_deny(404,'TRAINER_NOT_AVAILABLE');
    }
    if ($targetId > 0) {
            pokelar_lock_trainer_inventory($pdo,min($sourceId,$targetId),$scope);
            pokelar_lock_trainer_inventory($pdo,max($sourceId,$targetId),$scope);
            $target = $pdo->prepare('SELECT id FROM trainers WHERE id = ? AND is_archived = 0'.($scope!==null?' AND campaign_id=?':''));
            $target->execute([$targetId,...($scope!==null?[$scope]:[])]);
            if (!$target->fetchColumn()) {
                    throw new DomainException('Allenatore destinatario non disponibile.',404);
            }
        } else {
            pokelar_lock_trainer_inventory($pdo,$sourceId,$scope);
        }
        if($scope!==null)pokelar_cam_inventory_guard($pdo,$sourceId,$inventoryId,$scope);
        $query = $pdo->prepare('SELECT * FROM trainer_inventory WHERE id = ? AND trainer_id = ? FOR UPDATE');
        $query->execute([$inventoryId,$sourceId]);
        $item = $query->fetch();
        if($scope!==null && $item && ($body['grouped']??false)===true){
            foreach(pokelar_pocket_parts($pdo,$sourceId,$item,$quantity,false,$scope) as $id=>$count){
                pokelar_inventory_transfer($pdo,$user,$sourceId,$id,['targetTrainerId'=>$targetId,'quantity'=>$count],$scope);
            }
            return ['ok'=>true];
        }
        if (!$item || (int)$item['quantity'] - pokelar_inventory_reserved($pdo,(int)$item['id'],0,$scope) < $quantity) {
            throw new DomainException('Disponibilità in Borsa insufficiente.',409);
        }
        if ($scope===null&&$quantity===(int)$item['quantity'] && pokelar_mega_inventory_locked($pdo,(int)$item['id'])) {
            throw new DomainException('La Megapietra resta equipaggiata durante la lotta.',409);
        }
        $units = pokelar_json_decode_array($item['units_json']);
        if($scope!==null){
            // Preserve legacy aggregate use if no unit ledger exists; an
            // existing complete ledger is never reset or silently repaired.
            if($units&&count($units)!==(int)$item['quantity'])throw new DomainException('Dosi da verificare prima del trasferimento.',409);
            if(!$units&&(int)$item['used_count']>0){
                $max=(int)$item['max_uses'];
                if($max<=0||(int)$item['used_count']>$max)throw new DomainException('Dosi da verificare prima del trasferimento.',409);
                $units=array_map(static fn($n)=>['unitIndex'=>$n,'maxUses'=>$max,'usedCount'=>$n===1?(int)$item['used_count']:0],range(1,(int)$item['quantity']));
            }
        }
        $selected = array_splice($units, 0, $quantity);
        if($scope!==null){
            foreach($selected as $i=>&$unit)$unit['unitIndex']=$i+1;
            unset($unit);
            foreach($units as $i=>&$unit)$unit['unitIndex']=$i+1;
            unset($unit);
        }
        if ($targetId > 0) {
            pokelar_append_inventory($pdo, $targetId, $item, $quantity, $item['section'], $selected ?: null);
        } else {
            if ((!$selected && (int) $item['used_count'] > 0) || array_filter($selected, static fn(array $unit): bool => (int) ($unit['usedCount'] ?? 0) > 0)) {
                    throw new DomainException('Deposita solo unità integre in Magazzino.',409);
            }
            $find = $pdo->prepare('SELECT id FROM warehouse_items WHERE item_name = ? LIMIT 1 FOR UPDATE');
            $find->execute([$item['item_name']]);
            $warehouseId = $find->fetchColumn();
            if ($warehouseId === false) {
                $pdo->prepare('INSERT INTO warehouse_items (slug,item_id,item_name,category,description,image_url,stock_qty) VALUES (?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id), stock_qty=stock_qty+VALUES(stock_qty)')
                    ->execute([pokelar_slug($item['item_name']), $item['item_id'], $item['item_name'], $item['category'], $item['description'], $item['image_url'], $quantity]);
                $warehouseId = (int) $pdo->lastInsertId();
            } else {
                $pdo->prepare('UPDATE warehouse_items SET stock_qty = stock_qty + ? WHERE id = ?')->execute([$quantity, $warehouseId]);
            }
            $pdo->prepare('INSERT INTO warehouse_movements (warehouse_item_id,item_name,trainer_id,delta_qty,reason,actor_email) VALUES (?,?,?,?,?,?)')
                ->execute([$warehouseId, $item['item_name'], $sourceId, $quantity, 'Deposito', $user['email']]);
        }

        $remaining = (int) $item['quantity'] - $quantity;
        if ($remaining === 0) {
            $pdo->prepare('UPDATE trainer_pokemon SET held_inventory_id = NULL, held_item_id = NULL, held_item_name = NULL WHERE trainer_id = ? AND held_inventory_id = ?'.($scope!==null?' AND campaign_id=?':''))->execute([$sourceId,$item['id'],...($scope!==null?[$scope]:[])]);
            $pdo->prepare('DELETE FROM trainer_inventory WHERE id = ?')->execute([$item['id']]);
        } else {
            $pdo->prepare('UPDATE trainer_inventory SET quantity = ?, used_count = ?, units_json = ? WHERE id = ?')
                ->execute([$remaining,array_sum(array_column($units,'usedCount')), pokelar_json_encode_nullable($units ?: null), $item['id']]);
        }

        if($scope!==null)pokelar_log_operation($pdo,$user,'transfer_inventory','trainer_inventory',(string)$item['id'],['targetTrainerId'=>$targetId,'quantity'=>$quantity],true,$scope);
        return ['ok'=>true];

}

/** Scoped manual inventory edits, using the existing roster stock writers.
 * The player owns the row, not the catalogue model; stale snapshots cannot
 * overwrite newer quantities or refill used doses by accident. */
function pokelar_inventory_adjust_scoped(PDO $pdo,array $actor,int $tid,array $body,string $scope):array{
    if(!$pdo->inTransaction())throw new LogicException('Inventory requires transaction');
    if(($actor['role']??null)==='trainer')pokelar_cam_deny(403,'INVENTORY_ADJUST_FORBIDDEN');
    if(array_diff(array_keys($body),['action','dbId','itemId','name','section','category','description','quantity','maxUses','usedCount','units','imageUrl','expectedTrainerId','expectedInventoryToken']))
        throw new DomainException('Campi della Borsa non validi.',400);
    if(($body['expectedTrainerId']??null)!==$tid)throw new DomainException('Allenatore o snapshot non valido.',409);
    $action=$body['action']??'upsert';
    if(!in_array($action,['upsert','delete'],true)||isset($body['section'])&&!in_array($body['section'],['BORSA','HEALING','TASCA'],true))
        throw new DomainException('Operazione della Borsa non valida.',400);
    foreach(['dbId','itemId','quantity','usedCount'] as $f)if(isset($body[$f])&&(!is_int($body[$f])||$body[$f]<0||$body[$f]>2147483647))
        throw new DomainException('Parametro della Borsa non valido.',400);
    if(isset($body['maxUses'])&&(!is_int($body['maxUses'])||$body['maxUses']<1))throw new DomainException('Capacità non valida.',400);
    foreach(['name','category','description'] as $f)if(isset($body[$f])&&!is_string($body[$f]))throw new DomainException('Testo non valido.',400);
    pokelar_lock_trainer_inventory($pdo,$tid,$scope);
    $q=$pdo->prepare('SELECT id FROM trainer_inventory WHERE trainer_id=? ORDER BY id FOR UPDATE');$q->execute([$tid]);$q->fetchAll();
    $current=pokelar_fetch_trainer_inventory($pdo,$tid,$scope);
    pokelar_require_inventory_snapshot($tid,$current,$body['expectedInventoryToken']??null);
    $id=$body['dbId']??null;
    $owner=pokelar_cam_admin_trainer_guard($pdo,$scope,$tid,true);
    if($id!==null){
        if($id<1)throw new DomainException('Riga della Borsa non valida.',400);
        pokelar_cam_inventory_guard($pdo,$tid,$id,$scope);
        $row=array_column($current,null,'dbId')[$id]??null;
        if(!$row)throw new DomainException('Strumento non disponibile.',404);
        foreach(['itemId','name','category','description','maxUses','imageUrl'] as $f)
            if(array_key_exists($f,$body)&&$body[$f]!==($row[$f]??null))throw new DomainException('Il modello dello strumento non può essere modificato.',409);
        $state=pokelar_progression_state($owner);
        if((int)($state['megaDevice']??0)===$id&&($action==='delete'||array_intersect(['quantity','usedCount','units'],array_keys($body))))
            throw new DomainException('Rimuovi prima il dispositivo Mega selezionato.',409);
        if($action==='delete'){
            [$status,$payload]=pokelar_admin_roster_service($pdo,$actor,'DELETE','/admin/inventory/'.$id,[],$scope);
        }else{
            $change=array_intersect_key($body,array_flip(['quantity','usedCount','units']));
            // Use the canonical dose ledger validation in the shared writer.
            [$status,$payload]=pokelar_admin_roster_service($pdo,$actor,'PATCH','/admin/inventory/'.$id,$change,$scope);
            if($status<400&&isset($body['section'])&&$body['section']!==$row['section']){
                $q=$pdo->prepare('SELECT COALESCE(MAX(slot_index),0)+1 FROM trainer_inventory WHERE trainer_id=? AND section=?');
                $q->execute([$tid,$body['section']]);$slot=(int)$q->fetchColumn();
                $pdo->prepare('UPDATE trainer_inventory SET section=?,slot_index=? WHERE id=? AND trainer_id=?')->execute([$body['section'],$slot,$id,$tid]);
                pokelar_log_operation($pdo,$actor,'move_inventory_section','trainer_inventory',(string)$id,['section'=>$body['section']],true,$scope);
            }
        }
        if($status>=400)throw new DomainException($payload['error']??'Operazione non completata.',$status);
        return [200,['ok'=>true,'dbId'=>$id]];
    }
    if($action==='delete')throw new DomainException('Riga della Borsa non valida.',400);
    $model=$body['itemId']??null;$name=trim($body['name']??'');
    $q=$pdo->prepare('SELECT i.id,i.name,i.category,i.description,COALESCE(i.default_max_uses,i.healing_units) AS capacity
        FROM items i WHERE '.pokelar_item_scope_sql('i','?').' AND (i.id=? OR (? IS NULL AND LOWER(i.name)=LOWER(?)))');
    $q->execute([$scope,$model,$model,$name]);$models=$q->fetchAll();
    if(count($models)!==1)throw new DomainException('Seleziona un modello univoco del catalogo.',409);
    $m=$models[0];$capacity=$m['capacity']===null?null:(int)$m['capacity'];
    if(isset($body['maxUses'])&&$body['maxUses']!==$capacity)throw new DomainException('Capacità diversa dal modello.',409);
    $quantity=$body['quantity']??1;if($quantity<1)throw new DomainException('Quantità non valida.',400);
    $new=['itemId'=>(int)$m['id'],'name'=>$m['name'],'category'=>$m['category'],'description'=>$m['description'],'section'=>$body['section']??'BORSA',
        'quantity'=>$quantity,'maxUses'=>$capacity,'usedCount'=>$body['usedCount']??0,'units'=>$body['units']??[]];
    [$status,$payload]=pokelar_admin_roster_service($pdo,$actor,'POST','/admin/trainers/'.$tid.'/inventory',$new,$scope);
    if($status>=400)throw new DomainException($payload['error']??'Operazione non completata.',$status);
    return [201,['ok'=>true,'dbId'=>$payload['inventoryId']]];
}
