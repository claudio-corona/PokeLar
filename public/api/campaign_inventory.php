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
function pokelar_inventory_pocket(PDO $pdo,array $user,int $trainerId,int $inventoryId,array $body,?string $scope=null):array{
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
        return ['ok'=>true,'trainerId'=>$trainerId,'items'=>pokelar_fetch_trainer_inventory($pdo,$trainerId,$scope)];

}
