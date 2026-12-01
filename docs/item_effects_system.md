# Pokelar Item Effects System

## Overview

This document describes the enhanced item effects system implemented in Pokelar. The system provides a structured approach to defining and applying item effects, making it easier to implement complex item behaviors while maintaining backward compatibility with existing items.

## Database Schema Changes

### `items` table
- Added `effect_definitions_json`: JSON field containing structured effect definitions
- Added `effect_type`: Enum field specifying the type of effect (healing, stat_modification, etc.)
- Added `usage_requirements_json`: JSON field for defining usage conditions

### `trainer_inventory` table  
- Added `effect_application_type`: Enum field indicating how effects are applied (single_use, reusable, consumable)
- Added `effect_history_json`: JSON field to track effect usage history

## Implementation Details

### ItemEffectHandler Class
The `ItemEffectHandler` class provides the core functionality for applying item effects:

```php
// Apply an item effect
$result = ItemEffectHandler::applyItemEffect($pdo, $trainerId, $itemData, [
    'inventory_id' => $inventoryId,
    'target' => 'trainer' // or 'pokemon'
]);
```

### Effect Types Supported

1. **Healing**: Restores HP to trainer or pokemon
2. **Stat Modification**: Modifies trainer/pokemon stats 
3. **Status Condition**: Applies/removes status conditions
4. **Basic**: Default behavior for simple items

### API Endpoint

**POST /api/items/use**

Parameters:
- `trainerId`: ID of the trainer using the item
- `inventoryId`: ID of the inventory item being used  
- `target`: Optional - 'trainer' or 'pokemon'

Response:
```json
{
  "ok": true,
  "message": "Item used successfully",
  "result": {
    "success": true,
    "effect": "heal",
    "healed_amount": 10
  }
}
```

## Usage Examples

### Creating Structured Effect Definitions

```php
$effectData = [
    'type' => 'healing',
    'description' => 'Restores 10 HP to the user',
    'parameters' => ['heal_amount' => 10],
    'target' => 'trainer'
];

$definitionJson = ItemEffectHandler::createEffectDefinition($effectData);
```

### Database Migration

Run `database/02_item_effects_upgrade.sql` to add new columns to existing tables.

## Backward Compatibility

The system maintains full backward compatibility:
- Existing items without structured effects continue to work as before
- The `effect` field is still used for simple text descriptions
- All existing inventory and operation logging continues to function