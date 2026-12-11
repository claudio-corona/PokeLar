-- PokéLar: aggiornamento dello schema applicativo per MariaDB 10.11.
-- Eseguire sul database selezionato prima di 02_import_encyclopedias.sql.
ALTER TABLE pokemon_species
  MODIFY COLUMN id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  ADD COLUMN IF NOT EXISTS form_name VARCHAR(120) NULL AFTER name,
  ADD COLUMN IF NOT EXISTS attr_limits_json LONGTEXT NULL AFTER base_stats_json,
  ADD COLUMN IF NOT EXISTS social_base_json LONGTEXT NULL AFTER attr_limits_json,
  ADD COLUMN IF NOT EXISTS evolution_json LONGTEXT NULL AFTER learnset_json,
  ADD COLUMN IF NOT EXISTS is_custom TINYINT(1) NOT NULL DEFAULT 0 AFTER sprite_url,
  ADD COLUMN IF NOT EXISTS catalog_form_key VARCHAR(120) NOT NULL DEFAULT '' AFTER dex_number,
  ADD COLUMN IF NOT EXISTS catalog_name VARCHAR(120) NULL AFTER form_name,
  ADD COLUMN IF NOT EXISTS height_m DECIMAL(8,3) UNSIGNED NULL AFTER base_hp,
  ADD COLUMN IF NOT EXISTS weight_kg DECIMAL(8,3) UNSIGNED NULL AFTER height_m,
  ADD UNIQUE INDEX IF NOT EXISTS uq_species_dex_form (dex_number, catalog_form_key),
  DROP INDEX IF EXISTS uq_species_dex;

ALTER TABLE moves
  MODIFY COLUMN power VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS accuracy_penalty VARCHAR(64) NULL AFTER accuracy_formula,
  ADD COLUMN IF NOT EXISTS reaction VARCHAR(120) NULL AFTER target,
  ADD COLUMN IF NOT EXISTS move_group VARCHAR(64) NULL AFTER properties_json,
  ADD COLUMN IF NOT EXISTS source_page VARCHAR(16) NULL AFTER move_group;

ALTER TABLE abilities
  ADD COLUMN IF NOT EXISTS mechanical_effects TEXT NULL AFTER description,
  ADD COLUMN IF NOT EXISTS is_custom TINYINT(1) NOT NULL DEFAULT 0 AFTER mechanical_effects,
  ADD COLUMN IF NOT EXISTS source_page VARCHAR(16) NULL AFTER mechanical_effects;

ALTER TABLE items
  ADD COLUMN IF NOT EXISTS is_consumable TINYINT(1) NOT NULL DEFAULT 1 AFTER default_max_uses,
  ADD COLUMN IF NOT EXISTS is_stackable TINYINT(1) NOT NULL DEFAULT 1 AFTER is_consumable,
  ADD COLUMN IF NOT EXISTS healing_units INT NULL AFTER is_stackable,
  ADD COLUMN IF NOT EXISTS special_properties TEXT NULL AFTER healing_units,
  ADD COLUMN IF NOT EXISTS is_custom TINYINT(1) NOT NULL DEFAULT 0 AFTER special_properties;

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
  ADD COLUMN IF NOT EXISTS `training_points` INT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS `sprite_url` TEXT NULL AFTER `learnset_summary`,
  ADD COLUMN IF NOT EXISTS `master_notes` TEXT NULL AFTER `notes`;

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

ALTER TABLE trainer_pokemon
  ADD INDEX IF NOT EXISTS idx_trainer_pkmn_slot (trainer_id, is_reserve, slot_number),
  DROP INDEX IF EXISTS uq_trainer_pkmn_slot;

UPDATE master_module_responses SET trainer_scope_id = COALESCE(trainer_id, 0)
WHERE trainer_scope_id <> COALESCE(trainer_id, 0);

ALTER TABLE master_module_responses
  ADD UNIQUE INDEX IF NOT EXISTS uq_module_scope_tier (module_id, trainer_scope_id, successes),
  DROP INDEX IF EXISTS uq_module_tier;

ALTER TABLE archive_documents
  ADD COLUMN IF NOT EXISTS visibility ENUM('restricted','campaign') NOT NULL DEFAULT 'restricted',
  ADD COLUMN IF NOT EXISTS description TEXT NULL;

CREATE TABLE IF NOT EXISTS `archive_folders` (
  `label` VARCHAR(120) NOT NULL PRIMARY KEY,
  `visibility` ENUM('restricted','campaign') NOT NULL DEFAULT 'campaign'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `archive_folders`
  ADD COLUMN IF NOT EXISTS `visibility` ENUM('restricted','campaign') NOT NULL DEFAULT 'campaign';

CREATE TABLE IF NOT EXISTS `archive_folder_assignments` (
  `folder_label` VARCHAR(120) NOT NULL,
  `trainer_id` BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (`folder_label`, `trainer_id`),
  CONSTRAINT `fk_afa_folder` FOREIGN KEY (`folder_label`) REFERENCES `archive_folders` (`label`) ON DELETE CASCADE,
  CONSTRAINT `fk_afa_trainer` FOREIGN KEY (`trainer_id`) REFERENCES `trainers` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `archive_document_assignments` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `document_id` BIGINT UNSIGNED NOT NULL,
  `trainer_id` BIGINT UNSIGNED NOT NULL,
  `can_copy` TINYINT(1) NOT NULL DEFAULT 1,
  `assigned_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_archive_assign` (`document_id`, `trainer_id`),
  CONSTRAINT `fk_ada_doc` FOREIGN KEY (`document_id`) REFERENCES `archive_documents` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ada_trainer` FOREIGN KEY (`trainer_id`) REFERENCES `trainers` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `locations` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `slug` VARCHAR(128) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `region_label` VARCHAR(120) NULL,
  `description` TEXT NULL,
  `map_image_url` TEXT NULL,
  `camera_image_url` TEXT NULL,
  `radar_notes` TEXT NULL,
  `is_published` TINYINT(1) NOT NULL DEFAULT 1,
  `is_secret` TINYINT(1) NOT NULL DEFAULT 0,
  `sort_order` INT NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_locations_slug` (`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `location_loot` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `location_id` BIGINT UNSIGNED NOT NULL,
  `item_id` BIGINT UNSIGNED NULL,
  `item_name` VARCHAR(150) NOT NULL,
  `quantity` INT NOT NULL DEFAULT 1,
  `rarity` VARCHAR(64) NULL,
  `notes` TEXT NULL,
  `is_collected` TINYINT(1) NOT NULL DEFAULT 0,
  `collected_by_trainer_id` BIGINT UNSIGNED NULL,
  `collected_at` DATETIME NULL,
  KEY `idx_loc_loot_loc` (`location_id`),
  CONSTRAINT `fk_loc_loot_loc` FOREIGN KEY (`location_id`) REFERENCES `locations` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `warehouse_movements` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `warehouse_item_id` BIGINT UNSIGNED NULL,
  `item_name` VARCHAR(150) NOT NULL,
  `trainer_id` BIGINT UNSIGNED NULL,
  `delta_qty` INT NOT NULL,
  `reason` VARCHAR(255) NULL,
  `actor_email` VARCHAR(191) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_wh_mov_item` (`warehouse_item_id`),
  KEY `idx_wh_mov_trainer` (`trainer_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `mensa_transactions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `mensa_item_id` BIGINT UNSIGNED NULL,
  `item_name` VARCHAR(150) NOT NULL,
  `trainer_id` BIGINT UNSIGNED NOT NULL,
  `quantity` INT NOT NULL DEFAULT 1,
  `unit_price` INT NOT NULL DEFAULT 0,
  `total_price` INT NOT NULL DEFAULT 0,
  `actor_email` VARCHAR(191) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_mensa_tx_trainer` (`trainer_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `com_messages` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `channel` VARCHAR(120) NOT NULL,
  `sender_trainer_id` BIGINT UNSIGNED NULL,
  `recipient_trainer_id` BIGINT UNSIGNED NULL,
  `recipient_is_base` TINYINT(1) NOT NULL DEFAULT 0,
  `sender_name` VARCHAR(120) NOT NULL,
  `message` TEXT NOT NULL,
  `is_master_broadcast` TINYINT(1) NOT NULL DEFAULT 0,
  `recipient_has_read` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_com_channel` (`channel`),
  KEY `idx_com_created` (`created_at`),
  KEY `idx_com_recipient_read` (`recipient_trainer_id`, `recipient_has_read`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `com_messages`
  ADD COLUMN IF NOT EXISTS `recipient_is_base` TINYINT(1) NOT NULL DEFAULT 0 AFTER `recipient_trainer_id`,
  ADD COLUMN IF NOT EXISTS `recipient_has_read` TINYINT(1) NOT NULL DEFAULT 1,
  ADD INDEX IF NOT EXISTS `idx_com_recipient_read` (`recipient_trainer_id`, `recipient_has_read`);

CREATE TABLE IF NOT EXISTS `dice_roll_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `trainer_id` BIGINT UNSIGNED NULL,
  `user_email` VARCHAR(191) NULL,
  `module_id` VARCHAR(32) NULL,
  `action_name` VARCHAR(191) NOT NULL,
  `dice_count` INT NOT NULL DEFAULT 1,
  `results_json` TEXT NOT NULL,
  `successes` INT NOT NULL DEFAULT 0,
  `outcome` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_dice_trainer` (`trainer_id`),
  KEY `idx_dice_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `dex_scan_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `trainer_id` BIGINT UNSIGNED NULL,
  `species_id` INT UNSIGNED NULL,
  `pokemon_name` VARCHAR(120) NOT NULL,
  `dex_number` VARCHAR(32) NULL,
  `dex_level_used` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `scanned_by_email` VARCHAR(191) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_dex_scan_trainer` (`trainer_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `operation_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `actor_user_id` BIGINT UNSIGNED NULL,
  `actor_email` VARCHAR(191) NULL,
  `actor_role` VARCHAR(32) NULL,
  `action` VARCHAR(120) NOT NULL,
  `entity_type` VARCHAR(64) NOT NULL,
  `entity_id` VARCHAR(64) NULL,
  `details_json` LONGTEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_oplog_created` (`created_at`),
  KEY `idx_oplog_entity` (`entity_type`, `entity_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `media_assets` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `asset_type` VARCHAR(48) NOT NULL,
  `original_filename` VARCHAR(255) NOT NULL,
  `mime_type` VARCHAR(120) NOT NULL,
  `size_bytes` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `storage_path` VARCHAR(500) NOT NULL,
  `uploaded_by_email` VARCHAR(191) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_media_type` (`asset_type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO archive_folders (label)
SELECT DISTINCT folder_label FROM archive_documents
WHERE folder_label IS NOT NULL AND TRIM(folder_label) <> ''
ON DUPLICATE KEY UPDATE label = archive_folders.label;

UPDATE campaign_config SET data_mode = 'db_only' WHERE id = 'master';

-- Existing Master assignments take precedence over the legacy campaign flag.
UPDATE archive_documents ad
SET ad.visibility = 'restricted'
WHERE ad.visibility = 'campaign' AND EXISTS (
  SELECT 1 FROM archive_document_assignments ada WHERE ada.document_id = ad.id AND ada.can_copy = 1
);

-- R02.4: private Master workspace (never included in player projections).
CREATE TABLE IF NOT EXISTS master_private_workspace (
  campaign_id VARCHAR(32) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  notes MEDIUMTEXT NULL,
  notes_revision INT UNSIGNED NOT NULL DEFAULT 0,
  rolls_json MEDIUMTEXT NULL,
  PRIMARY KEY (campaign_id,user_id),
  CONSTRAINT fk_master_workspace_campaign FOREIGN KEY (campaign_id) REFERENCES campaign_config(id) ON DELETE CASCADE,
  CONSTRAINT fk_master_workspace_user FOREIGN KEY (user_id) REFERENCES app_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
