# Pokelar - Enhanced Item Effects System

## Overview

This project implements a structured, modular system for managing item effects in Pokelar. The system provides a centralized approach to defining and applying various types of item effects while maintaining backward compatibility with existing functionality.

## Key Features

### 1. Structured Item Effects
- Support for multiple effect types (healing, stat modification, status conditions)
- JSON-based definitions for complex effect parameters
- Backward compatibility with existing simple text effects

### 2. Database Enhancements
- Added `effect_definitions_json` column to `items` table for structured definitions
- Added `effect_type` column to categorize item effects
- Enhanced `trainer_inventory` with tracking capabilities

### 3. API Integration
- `/api/items/use` endpoint for applying item effects
- Proper inventory management and locking
- Operation logging for all item usage

## Database Migration

Run the following migration scripts in order:
1. `01_upgrade_database.sql` (if not already run)
2. `02_item_effects_upgrade.sql` (this file)

## Usage Examples

### Using the API
```bash
curl -X POST /api/items/use \
  -H "Content-Type: application/json" \
  -d '{
    "trainerId": 1,
    "inventoryId": 5,
    "target": "trainer"
  }'
```

### Creating Structured Effects
```php
$effectData = [
    'type' => 'healing',
    'description' => 'Restores 10 HP to the user',
    'parameters' => ['heal_amount' => 10],
    'target' => 'trainer'
];

$definitionJson = ItemEffectHandler::createEffectDefinition($effectData);
```

## Implementation Details

The system is built around the `ItemEffectHandler` class which:
- Handles different effect types with appropriate logic
- Manages inventory updates and locking
- Logs all operations to the `operation_logs` table
- Supports both simple text effects and structured JSON definitions

## Backward Compatibility

All existing items and functionality continue to work without modification. The new system enhances rather than replaces existing capabilities.

## Testing

Run `tests/item_effects_test.php` to verify the system works correctly.