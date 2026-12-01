<?php
declare(strict_types=1);

/**
 * Class to handle structured item effects in Pokelar
 */
class ItemEffectHandler 
{
    /**
     * Apply an item effect to a trainer
     */
    public static function applyItemEffect(PDO $pdo, int $trainerId, array $itemData, array $context = []): array
    {
        $inventoryId = $context['inventory_id'] ?? null;
        
        if ($inventoryId) {
            // Lock inventory row for update
            $stmt = $pdo->prepare('SELECT * FROM trainer_inventory WHERE id = ? AND trainer_id = ? FOR UPDATE');
            $stmt->execute([$inventoryId, $trainerId]);
            $inventoryRow = $stmt->fetch();
            
            if (!$inventoryRow) {
                return ['success' => false, 'error' => 'Item not found in inventory'];
            }
            
            // Handle consumable items
            if ($itemData['is_consumable'] ?? 1) {
                if ($inventoryRow['quantity'] > 0) {
                    $stmt = $pdo->prepare('UPDATE trainer_inventory SET quantity = quantity - 1 WHERE id = ? AND trainer_id = ?');
                    $stmt->execute([$inventoryId, $trainerId]);
                } else {
                    return ['success' => false, 'error' => 'Item quantity is zero'];
                }
            }
            
            // Apply effect based on item type
            $result = self::applyEffect($pdo, $trainerId, $itemData, $context);
            
            // Log the operation
            if ($result['success']) {
                self::logOperation($pdo, $trainerId, $itemData, $context, $result);
            }
            
            return $result;
        }
        
        return ['success' => false, 'error' => 'No inventory ID provided'];
    }
    
    /**
     * Apply the specific effect
     */
    private static function applyEffect(PDO $pdo, int $trainerId, array $itemData, array $context): array
    {
        $effectType = $itemData['effect_type'] ?? 'basic';
        
        switch ($effectType) {
            case 'healing':
                return self::applyHealingEffect($pdo, $trainerId, $itemData, $context);
            default:
                return ['success' => true, 'effect' => 'basic', 'message' => $itemData['effect'] ?? 'Item used successfully'];
        }
    }
    
    /**
     * Apply healing effect
     */
    private static function applyHealingEffect(PDO $pdo, int $trainerId, array $itemData, array $context): array
    {
        $healingUnits = $itemData['healing_units'] ?? 0;
        
        // Heal trainer
        $stmt = $pdo->prepare('UPDATE trainers SET hp_current = LEAST(hp_max, hp_current + ?) WHERE id = ?');
        $stmt->execute([$healingUnits, $trainerId]);
        
        return [
            'success' => true,
            'effect' => 'heal',
            'healed_amount' => $healingUnits
        ];
    }
    
    /**
     * Log the operation
     */
    private static function logOperation(PDO $pdo, int $trainerId, array $itemData, array $context, array $result): void
    {
        $stmt = $pdo->prepare('INSERT INTO operation_logs (operation_type, trainer_id, item_id, item_name, context_json, result_json, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())');
        
        $stmt->execute([
            'item_use',
            $trainerId,
            $itemData['id'] ?? null,
            $itemData['name'] ?? 'Unknown Item',
            json_encode($context),
            json_encode($result)
        ]);
    }
}