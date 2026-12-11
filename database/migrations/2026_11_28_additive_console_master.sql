-- PokéLar — Migrazione Additiva Sicura per Console Master & DB Unica Fonte
-- Compatibile con MariaDB 10.11.19+ (preserva tutti i dati e le 21 tabelle esistenti).
-- Eseguita automaticamente in modo idempotente tramite public/api/schema_migrator.php.

ALTER TABLE `app_users`
  ADD COLUMN IF NOT EXISTS `status` ENUM('active', 'pending', 'disabled', 'revoked') NOT NULL DEFAULT 'active' AFTER `role`,
  ADD COLUMN IF NOT EXISTS `access_note` VARCHAR(500) NULL AFTER `trainer_id`,
  ADD COLUMN IF NOT EXISTS `invited_by_email` VARCHAR(191) NULL AFTER `access_note`;

ALTER TABLE `trainers`
  ADD COLUMN IF NOT EXISTS `trainer_type` ENUM('PG', 'PNG') NOT NULL DEFAULT 'PG' AFTER `name`,
  ADD COLUMN IF NOT EXISTS `pokedollars` INT NOT NULL DEFAULT 0 AFTER `will_max`,
  ADD COLUMN IF NOT EXISTS `specializations_json` LONGTEXT NULL AFTER `clever`,
  ADD COLUMN IF NOT EXISTS `public_notes` TEXT NULL AFTER `specializations_json`,
  ADD COLUMN IF NOT EXISTS `screensaver_url` TEXT NULL AFTER `notes`,
  ADD COLUMN IF NOT EXISTS `porygon_state_json` LONGTEXT NULL AFTER `screensaver_url`,
  ADD COLUMN IF NOT EXISTS `is_archived` TINYINT(1) NOT NULL DEFAULT 0 AFTER `porygon_state_json`;

ALTER TABLE `pokemon_species`
  ADD COLUMN IF NOT EXISTS `form_name` VARCHAR(120) NULL AFTER `name`,
  ADD COLUMN IF NOT EXISTS `attr_limits_json` LONGTEXT NULL AFTER `base_stats_json`,
  ADD COLUMN IF NOT EXISTS `social_base_json` LONGTEXT NULL AFTER `attr_limits_json`,
  ADD COLUMN IF NOT EXISTS `evolution_json` LONGTEXT NULL AFTER `learnset_json`,
  ADD COLUMN IF NOT EXISTS `is_custom` TINYINT(1) NOT NULL DEFAULT 0 AFTER `sprite_url`;

ALTER TABLE `trainer_pokemon`
  ADD COLUMN IF NOT EXISTS `is_reserve` TINYINT(1) NOT NULL DEFAULT 0 AFTER `slot_number`,
  ADD COLUMN IF NOT EXISTS `form_name` VARCHAR(120) NULL AFTER `species_name`,
  ADD COLUMN IF NOT EXISTS `gender` VARCHAR(32) NULL AFTER `dex_number`,
  ADD COLUMN IF NOT EXISTS `held_item_id` BIGINT UNSIGNED NULL AFTER `happiness_percent`,
  ADD COLUMN IF NOT EXISTS `held_item_name` VARCHAR(150) NULL AFTER `held_item_id`,
  ADD COLUMN IF NOT EXISTS `held_inventory_id` BIGINT UNSIGNED NULL AFTER `held_item_name`,
  ADD COLUMN IF NOT EXISTS `attr_limits_json` LONGTEXT NULL AFTER `stats_json`,
  ADD COLUMN IF NOT EXISTS `social_stats_json` LONGTEXT NULL AFTER `attr_limits_json`,
  ADD COLUMN IF NOT EXISTS `modifiers_json` LONGTEXT NULL AFTER `skills_json`,
  ADD COLUMN IF NOT EXISTS `sprite_url` TEXT NULL AFTER `learnset_summary`,
  ADD COLUMN IF NOT EXISTS `master_notes` TEXT NULL AFTER `notes`;

ALTER TABLE `abilities`
  ADD COLUMN IF NOT EXISTS `mechanical_effects` TEXT NULL AFTER `description`,
  ADD COLUMN IF NOT EXISTS `is_custom` TINYINT(1) NOT NULL DEFAULT 0 AFTER `mechanical_effects`;

ALTER TABLE `items`
  ADD COLUMN IF NOT EXISTS `is_consumable` TINYINT(1) NOT NULL DEFAULT 1 AFTER `default_max_uses`,
  ADD COLUMN IF NOT EXISTS `is_stackable` TINYINT(1) NOT NULL DEFAULT 1 AFTER `is_consumable`,
  ADD COLUMN IF NOT EXISTS `healing_units` INT NULL AFTER `is_stackable`,
  ADD COLUMN IF NOT EXISTS `special_properties` TEXT NULL AFTER `healing_units`,
  ADD COLUMN IF NOT EXISTS `is_custom` TINYINT(1) NOT NULL DEFAULT 0 AFTER `special_properties`;

ALTER TABLE `warehouse_items`
  ADD COLUMN IF NOT EXISTS `is_available` TINYINT(1) NOT NULL DEFAULT 1 AFTER `image_url`,
  ADD COLUMN IF NOT EXISTS `max_limit_per_trainer` INT NULL AFTER `is_available`,
  ADD COLUMN IF NOT EXISTS `notes` TEXT NULL AFTER `max_limit_per_trainer`;

ALTER TABLE `mensa_items`
  ADD COLUMN IF NOT EXISTS `daily_limit` INT NULL AFTER `available`,
  ADD COLUMN IF NOT EXISTS `notes` TEXT NULL AFTER `daily_limit`;

ALTER TABLE `module_definitions`
  ADD COLUMN IF NOT EXISTS `icon_name` VARCHAR(64) NULL AFTER `description`,
  ADD COLUMN IF NOT EXISTS `category` VARCHAR(64) NULL AFTER `icon_name`,
  ADD COLUMN IF NOT EXISTS `behavior_type` VARCHAR(64) NULL AFTER `category`,
  ADD COLUMN IF NOT EXISTS `config_json` LONGTEXT NULL AFTER `behavior_type`,
  ADD COLUMN IF NOT EXISTS `is_enabled` TINYINT(1) NOT NULL DEFAULT 1 AFTER `config_json`;

ALTER TABLE `master_module_responses`
  ADD COLUMN IF NOT EXISTS `trainer_id` BIGINT UNSIGNED NULL AFTER `module_id`,
  ADD COLUMN IF NOT EXISTS `trainer_scope_id` BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER `trainer_id`,
  ADD COLUMN IF NOT EXISTS `is_secret` TINYINT(1) NOT NULL DEFAULT 0 AFTER `notes`,
  ADD COLUMN IF NOT EXISTS `is_active` TINYINT(1) NOT NULL DEFAULT 1 AFTER `is_secret`;

ALTER TABLE `archive_documents`
  ADD COLUMN IF NOT EXISTS `folder_label` VARCHAR(120) NULL AFTER `category`,
  ADD COLUMN IF NOT EXISTS `storage_path` VARCHAR(500) NULL AFTER `external_url`,
  ADD COLUMN IF NOT EXISTS `original_filename` VARCHAR(255) NULL AFTER `storage_path`,
  ADD COLUMN IF NOT EXISTS `file_size_bytes` BIGINT UNSIGNED NULL AFTER `original_filename`,
  ADD COLUMN IF NOT EXISTS `master_notes` TEXT NULL AFTER `copied_from_doc_id`;

ALTER TABLE `campaign_config`
  ADD COLUMN IF NOT EXISTS `settings_json` LONGTEXT NULL AFTER `migration_completed_at`;
