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
            $pdo->beginTransaction();
            try {
                // Lock inventory row for update
                $stmt = $pdo->prepare('SELECT * FROM trainer_inventory WHERE id = ? AND trainer_id = ? FOR UPDATE');
                $stmt->execute([$inventoryId, $trainerId]);
                $inventoryRow = $stmt->fetch();
                
                if (!$inventoryRow) {
                    $pdo->rollBack();
                    return ['success' => false, 'error' => 'Item not found in inventory'];
                }
                
                // Handle consumable items
                if ($itemData['is_consumable'] ?? 1) {
                    if ($inventoryRow['quantity'] > 0) {
                        $stmt = $pdo->prepare('UPDATE trainer_inventory SET quantity = quantity - 1 WHERE id = ? AND trainer_id = ?');
                        $stmt->execute([$inventoryId, $trainerId]);
                    } else {
                        $pdo->rollBack();
                        return ['success' => false, 'error' => 'Item quantity is zero'];
                    }
                }
                
                // Apply effect based on item type
                $result = self::applyEffect($pdo, $trainerId, $itemData, $context);
                
                if ($result['success']) {
                    // Log the operation
                    self::logOperation($pdo, $trainerId, $itemData, $context, $result);
                }
                
                $pdo->commit();
                return $result;
            } catch (Throwable $e) {
                $pdo->rollBack();
                error_log('Item effect application error: ' . $e->getMessage());
                return ['success' => false, 'error' => 'Failed to apply item effect'];
            }
        }
        
        return ['success' => false, 'error' => 'No inventory ID provided'];
    }
    
    /**
     * Apply the specific effect
     */
    private static function applyEffect(PDO $pdo, int $trainerId, array $itemData, array $context): array
    {
        // Parse effect definitions from JSON if available
        $effectDefinitions = [];
        if (!empty($itemData['effect_definitions_json'])) {
            $effectDefinitions = json_decode($itemData['effect_definitions_json'], true);
        }
        
        $effectType = $itemData['effect_type'] ?? ($effectDefinitions['type'] ?? 'basic');
        
        switch ($effectType) {
            case 'healing':
                return self::applyHealingEffect($pdo, $trainerId, $itemData, $context, $effectDefinitions);
            case 'status_condition':
                return self::applyStatusEffect($pdo, $trainerId, $itemData, $context, $effectDefinitions);
            case 'stat_modification':
                return self::applyStatModificationEffect($pdo, $trainerId, $itemData, $context, $effectDefinitions);
            default:
                return ['success' => true, 'effect' => 'basic', 'message' => $itemData['effect'] ?? 'Item used successfully'];
        }
    }
    
    /**
     * Apply healing effect
     */
    private static function applyHealingEffect(PDO $pdo, int $trainerId, array $itemData, array $context, array $effectDefinitions): array
    {
        $healingUnits = $effectDefinitions['parameters']['heal_amount'] ?? 10;
        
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
     * Apply status condition effect
     */
    private static function applyStatusEffect(PDO $pdo, int $trainerId, array $itemData, array $context, array $effectDefinitions): array
    {
        // Remove negative status conditions
        $stmt = $pdo->prepare('UPDATE trainers SET status_condition = NULL WHERE id = ? AND status_condition IN (\'poisoned\', \'burned\', \'paralyzed\')');
        $stmt->execute([$trainerId]);
        
        return [
            'success' => true,
            'effect' => 'status_removal',
            'message' => 'Status conditions removed'
        ];
    }
    
    /**
     * Apply stat modification effect
     */
    private static function applyStatModificationEffect(PDO $pdo, int $trainerId, array $itemData, array $context, array $effectDefinitions): array
    {
        // For now just return success - in a real implementation this would modify stats
        return [
            'success' => true,
            'effect' => 'stat_modification',
            'message' => 'Stat modification applied'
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
        $stmt->execute([
            'item_use',
            $trainerId,
            $itemData['id'] ?? null,
            $itemData['name'] ?? 'Unknown Item',
            json_encode($context),
            json_encode($result)
        ]);
    }
    
    /**
     * Get available effect types
     */
    public static function getAvailableEffectTypes(): array
    {
        return ['healing', 'status_condition', 'stat_modification', 'basic'];
    }
    
    /**
     * Create effect definition JSON
     */
    public static function createEffectDefinition(array $effectData): string
    {
        return json_encode($effectData, JSON_UNESCAPED_UNICODE);
    }
}