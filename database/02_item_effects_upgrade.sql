-- Final comprehensive migration for item effects system
-- This script should be run after 01_upgrade_database.sql

-- Ensure the new columns exist (they might already be added in previous migrations)
ALTER TABLE `items` 
ADD COLUMN IF NOT EXISTS `effect_definitions_json` LONGTEXT NULL AFTER `special_properties`,
ADD COLUMN IF NOT EXISTS `effect_type` VARCHAR(64) NULL AFTER `effect_definitions_json`,
ADD COLUMN IF NOT EXISTS `usage_requirements_json` LONGTEXT NULL AFTER `effect_type`;

-- Ensure the new columns exist in trainer_inventory
ALTER TABLE `trainer_inventory`
ADD COLUMN IF NOT EXISTS `effect_application_type` ENUM('single_use', 'reusable', 'consumable') NOT NULL DEFAULT 'single_use' AFTER `units_json`,
ADD COLUMN IF NOT EXISTS `effect_history_json` LONGTEXT NULL AFTER `effect_application_type`;

-- Add indexes for better performance
ALTER TABLE `items` 
ADD INDEX IF NOT EXISTS `idx_items_effect_type` (`effect_type`);

ALTER TABLE `trainer_inventory` 
ADD INDEX IF NOT EXISTS `idx_trainer_inv_effect_app_type` (`effect_application_type`);

-- Update existing healing items with effect definitions
UPDATE items SET 
    effect_type = 'healing',
    effect_definitions_json = '{"type": "healing", "description": "Restores HP to the user", "parameters": {"heal_amount": 2}, "target": "trainer"}'
WHERE slug IN ('pozione', 'superpozione', 'iperpozione');

-- Update existing status items with effect definitions  
UPDATE items SET 
    effect_type = 'status_condition',
    effect_definitions_json = '{"type": "status_condition", "description": "Removes negative status conditions", "conditions": ["poisoned", "burned", "paralyzed"], "target": "trainer"}'
WHERE slug = 'antidoto';

-- Update consumable items to be marked as such
UPDATE items SET 
    is_consumable = 1
WHERE slug IN ('pozione', 'superpozione', 'iperpozione', 'antidoto');