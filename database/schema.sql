-- PokéLar Silph Corporation — Schema Relazionale Completo MariaDB 10.11+ / MySQL 8
-- Charset: utf8mb4_unicode_ci

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `campaign_config` (
  `id` VARCHAR(32) NOT NULL PRIMARY KEY,
  `campaign_name` VARCHAR(120) NOT NULL DEFAULT 'Progetto Argento',
  `legacy_master_sheet_id` VARCHAR(128) NULL,
  `legacy_archive_folder_id` VARCHAR(128) NULL,
  `data_mode` ENUM('hybrid', 'db_only') NOT NULL DEFAULT 'db_only',
  `migration_completed_at` DATETIME NULL,
  `settings_json` LONGTEXT NULL,
  `updated_by_email` VARCHAR(191) NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `trainers` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `trnr_code` VARCHAR(64) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `trainer_type` ENUM('PG', 'PNG') NOT NULL DEFAULT 'PG',
  `age` VARCHAR(32) NULL,
  `rank_label` VARCHAR(64) NULL,
  `nature` VARCHAR(64) NULL,
  `concept` TEXT NULL,
  `image_url` TEXT NULL,
  `hp_current` INT NOT NULL DEFAULT 4,
  `hp_max` INT NOT NULL DEFAULT 4,
  `will_current` INT NOT NULL DEFAULT 4,
  `will_max` INT NOT NULL DEFAULT 4,
  `pokedollars` INT NOT NULL DEFAULT 0,
  `strength` INT NOT NULL DEFAULT 1,
  `dexterity` INT NOT NULL DEFAULT 1,
  `vitality` INT NOT NULL DEFAULT 1,
  `special` INT NOT NULL DEFAULT 1,
  `insight` INT NOT NULL DEFAULT 1,
  `accuracy` INT NOT NULL DEFAULT 1,
  `tough` INT NOT NULL DEFAULT 1,
  `cool` INT NOT NULL DEFAULT 1,
  `beauty` INT NOT NULL DEFAULT 1,
  `cute` INT NOT NULL DEFAULT 1,
  `clever` INT NOT NULL DEFAULT 1,
  `specializations_json` LONGTEXT NULL,
  `public_notes` TEXT NULL,
  `notes` TEXT NULL,
  `screensaver_url` TEXT NULL,
  `porygon_state_json` LONGTEXT NULL,
  `is_archived` TINYINT(1) NOT NULL DEFAULT 0,
  `legacy_spreadsheet_id` VARCHAR(128) NULL,
  `legacy_spreadsheet_title` VARCHAR(191) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_trainers_code` (`trnr_code`),
  UNIQUE KEY `uq_trainers_legacy_sheet` (`legacy_spreadsheet_id`),
  KEY `idx_trainers_name` (`name`),
  KEY `idx_trainers_type_arch` (`trainer_type`, `is_archived`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `app_users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `google_sub` VARCHAR(128) NULL,
  `email` VARCHAR(191) NOT NULL,
  `display_name` VARCHAR(191) NULL,
  `avatar_url` TEXT NULL,
  `role` ENUM('master', 'trainer') NOT NULL DEFAULT 'trainer',
  `status` ENUM('active', 'pending', 'disabled', 'revoked') NOT NULL DEFAULT 'active',
  `trainer_id` BIGINT UNSIGNED NULL,
  `access_note` VARCHAR(500) NULL,
  `invited_by_email` VARCHAR(191) NULL,
  `last_login_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_app_users_email` (`email`),
  UNIQUE KEY `uq_app_users_sub` (`google_sub`),
  KEY `idx_app_users_trainer` (`trainer_id`),
  KEY `idx_app_users_status` (`status`),
  CONSTRAINT `fk_app_users_trainer` FOREIGN KEY (`trainer_id`) REFERENCES `trainers` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `trainer_skills` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `trainer_id` BIGINT UNSIGNED NOT NULL,
  `skill_key` VARCHAR(64) NOT NULL,
  `skill_name` VARCHAR(120) NOT NULL,
  `category` VARCHAR(32) NOT NULL DEFAULT 'EXTRA',
  `base_attr_name` VARCHAR(64) NULL,
  `base_attr_val` INT NOT NULL DEFAULT 0,
  `value` INT NOT NULL DEFAULT 0,
  UNIQUE KEY `uq_trainer_skill` (`trainer_id`, `skill_key`),
  CONSTRAINT `fk_trainer_skills_trainer` FOREIGN KEY (`trainer_id`) REFERENCES `trainers` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pokemon_species` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `dex_number` VARCHAR(16) NOT NULL,
  `catalog_form_key` VARCHAR(120) NOT NULL DEFAULT '',
  `name` VARCHAR(120) NOT NULL,
  `form_name` VARCHAR(120) NULL,
  `catalog_name` VARCHAR(120) NULL,
  `gen` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `types_json` LONGTEXT NULL,
  `base_hp` INT UNSIGNED NULL,
  `height_m` DECIMAL(8,3) UNSIGNED NULL,
  `weight_kg` DECIMAL(8,3) UNSIGNED NULL,
  `category_it` VARCHAR(160) NULL,
  `pokedex_description_it` TEXT NULL,
  `pokedex_description_source` VARCHAR(180) NULL,
  `cry_url` TEXT NULL,
  `pokeapi_pokemon_id` INT UNSIGNED NULL,
  `base_stats_json` LONGTEXT NULL,
  `attr_limits_json` LONGTEXT NULL,
  `social_base_json` LONGTEXT NULL,
  `abilities_json` LONGTEXT NULL,
  `learnset_json` LONGTEXT NULL,
  `evolution_json` LONGTEXT NULL,
  `sprite_url` TEXT NULL,
  `is_custom` TINYINT(1) NOT NULL DEFAULT 0,
  `notes` TEXT NULL,
  UNIQUE KEY `uq_species_dex_form` (`dex_number`, `catalog_form_key`),
  KEY `idx_species_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pokemon_natures (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name_it VARCHAR(80) NOT NULL,
  name_en VARCHAR(80) NOT NULL,
  temperament TEXT NOT NULL,
  description TEXT NOT NULL,
  UNIQUE KEY uq_nature_en (name_en)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `moves` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `slug` VARCHAR(128) NOT NULL,
  `name_it` VARCHAR(150) NOT NULL,
  `name_en` VARCHAR(150) NULL,
  `move_type` VARCHAR(32) NOT NULL DEFAULT 'Normale',
  `category` VARCHAR(32) NOT NULL DEFAULT 'Fisico',
  `power` VARCHAR(120) NULL,
  `accuracy` VARCHAR(64) NULL,
  `pp` INT NOT NULL DEFAULT 15,
  `priority` INT NOT NULL DEFAULT 0,
  `accuracy_stat` VARCHAR(64) NULL,
  `accuracy_skill` VARCHAR(64) NULL,
  `accuracy_formula` VARCHAR(120) NULL,
  `accuracy_penalty` VARCHAR(64) NULL,
  `damage_stat` VARCHAR(64) NULL,
  `damage_formula` VARCHAR(120) NULL,
  `target` VARCHAR(120) NULL,
  `reaction` VARCHAR(120) NULL,
  `effect_description` TEXT NULL,
  `short_description` TEXT NULL,
  `properties_text` VARCHAR(255) NULL,
  `properties_json` LONGTEXT NULL,
  `move_group` VARCHAR(64) NULL,
  `source_page` VARCHAR(16) NULL,
  `comments` TEXT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_moves_slug` (`slug`),
  KEY `idx_moves_name_it` (`name_it`),
  KEY `idx_moves_type` (`move_type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `move_property_notes` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `property_key` VARCHAR(128) NOT NULL,
  `label` VARCHAR(160) NOT NULL,
  `description` TEXT NULL,
  `notes` TEXT NULL,
  UNIQUE KEY `uq_move_prop_key` (`property_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `abilities` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `slug` VARCHAR(128) NOT NULL,
  `name_it` VARCHAR(150) NOT NULL,
  `name_en` VARCHAR(150) NULL,
  `ability_type` VARCHAR(32) NOT NULL DEFAULT 'Passiva',
  `trigger_text` VARCHAR(255) NULL,
  `description` TEXT NULL,
  `mechanical_effects` TEXT NULL,
  `source_page` VARCHAR(16) NULL,
  `is_custom` TINYINT(1) NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_abilities_slug` (`slug`),
  KEY `idx_abilities_name_it` (`name_it`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `items` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `slug` VARCHAR(128) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `category` VARCHAR(64) NOT NULL DEFAULT 'Strumento Base',
  `description` TEXT NULL,
  `effect` TEXT NULL,
  `cost` VARCHAR(64) NULL,
  `image_url` TEXT NULL,
  `is_healing_item` TINYINT(1) NOT NULL DEFAULT 0,
  `default_max_uses` INT NULL,
  `is_consumable` TINYINT(1) NOT NULL DEFAULT 1,
  `is_stackable` TINYINT(1) NOT NULL DEFAULT 1,
  `healing_units` INT NULL,
  `special_properties` TEXT NULL,
  `is_custom` TINYINT(1) NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_items_slug` (`slug`),
  KEY `idx_items_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `warehouse_items` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `item_id` BIGINT UNSIGNED NULL,
  `slug` VARCHAR(128) NOT NULL,
  `item_name` VARCHAR(150) NOT NULL,
  `category` VARCHAR(64) NULL,
  `impiego` VARCHAR(160) NULL,
  `stock_qty` INT NOT NULL DEFAULT 0,
  `price` VARCHAR(64) NULL,
  `description` TEXT NULL,
  `effect` TEXT NULL,
  `image_url` TEXT NULL,
  `is_available` TINYINT(1) NOT NULL DEFAULT 1,
  `max_limit_per_trainer` INT NULL,
  `notes` TEXT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_warehouse_slug` (`slug`),
  KEY `idx_warehouse_item` (`item_id`),
  CONSTRAINT `fk_warehouse_item` FOREIGN KEY (`item_id`) REFERENCES `items` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `mensa_items` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `item_id` BIGINT UNSIGNED NULL,
  `slug` VARCHAR(128) NOT NULL,
  `item_name` VARCHAR(150) NOT NULL,
  `category` VARCHAR(64) NULL,
  `price` VARCHAR(64) NULL,
  `stock_qty` INT NULL,
  `effect` TEXT NULL,
  `description` TEXT NULL,
  `image_url` TEXT NULL,
  `available` TINYINT(1) NOT NULL DEFAULT 1,
  `daily_limit` INT NULL,
  `notes` TEXT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `raw_columns_json` LONGTEXT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_mensa_slug` (`slug`),
  KEY `idx_mensa_name` (`item_name`),
  CONSTRAINT `fk_mensa_catalog_item` FOREIGN KEY (`item_id`) REFERENCES `items` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `trainer_pokemon` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `trainer_id` BIGINT UNSIGNED NULL,
  `species_id` INT UNSIGNED NULL,
  `slot_number` INT NOT NULL DEFAULT 1,
  `is_reserve` TINYINT(1) NOT NULL DEFAULT 0,
  `name` VARCHAR(120) NOT NULL,
  `nickname` VARCHAR(120) NULL,
  `species_name` VARCHAR(120) NULL,
  `form_name` VARCHAR(120) NULL,
  `dex_number` VARCHAR(16) NULL,
  `gender` VARCHAR(32) NULL,
  `rank_label` VARCHAR(64) NULL,
  `level_label` VARCHAR(32) NULL,
  `nature` VARCHAR(64) NULL,
  `types` VARCHAR(64) NOT NULL DEFAULT 'Normale',
  `size_label` VARCHAR(32) NULL,
  `hp_current` INT NOT NULL DEFAULT 4,
  `hp_max` INT NOT NULL DEFAULT 4,
  `hp_base` INT NULL,
  `will_current` INT NOT NULL DEFAULT 4,
  `will_max` INT NOT NULL DEFAULT 4,
  `will_base` INT NULL,
  `status_condition` VARCHAR(255) NOT NULL DEFAULT 'Sano',
  `battle_conditions_json` LONGTEXT NULL,
  `happiness` VARCHAR(64) NULL,
  `loyalty` VARCHAR(64) NULL,
  `hunger_percent` TINYINT UNSIGNED NULL,
  `happiness_percent` TINYINT UNSIGNED NULL,
  `held_item_id` BIGINT UNSIGNED NULL,
  `held_item_name` VARCHAR(150) NULL,
  `held_inventory_id` BIGINT UNSIGNED NULL,
  `stats_json` LONGTEXT NULL,
  `attr_limits_json` LONGTEXT NULL,
  `social_stats_json` LONGTEXT NULL,
  `skills_json` LONGTEXT NULL,
  `training_points` INT UNSIGNED NOT NULL DEFAULT 0,
  `modifiers_json` LONGTEXT NULL,
  `type_matchups_json` LONGTEXT NULL,
  `evolution_line` TEXT NULL,
  `learnset_summary` TEXT NULL,
  `sprite_url` TEXT NULL,
  `notes` TEXT NULL,
  `master_notes` TEXT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY `idx_trainer_pkmn_slot` (`trainer_id`, `is_reserve`, `slot_number`),
  KEY `idx_trainer_pkmn_species` (`species_id`),
  CONSTRAINT `fk_trainer_pkmn_trainer` FOREIGN KEY (`trainer_id`) REFERENCES `trainers` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_trainer_pkmn_species` FOREIGN KEY (`species_id`) REFERENCES `pokemon_species` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `trainer_pokemon_moves` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `trainer_pokemon_id` BIGINT UNSIGNED NOT NULL,
  `move_id` BIGINT UNSIGNED NULL,
  `slot_order` INT NOT NULL DEFAULT 1,
  `move_name` VARCHAR(150) NOT NULL,
  `move_type` VARCHAR(32) NULL,
  `category` VARCHAR(32) NULL,
  `accuracy_formula` VARCHAR(120) NULL,
  `accuracy_dice` INT NULL,
  `damage_formula` VARCHAR(120) NULL,
  `damage_dice` INT NULL,
  `effects` TEXT NULL,
  `is_learned` TINYINT(1) NOT NULL DEFAULT 1,
  `is_prepared` TINYINT(1) NOT NULL DEFAULT 1,
  KEY `idx_tpm_pokemon` (`trainer_pokemon_id`),
  KEY `idx_tpm_move` (`move_id`),
  CONSTRAINT `fk_tpm_pokemon` FOREIGN KEY (`trainer_pokemon_id`) REFERENCES `trainer_pokemon` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_tpm_move` FOREIGN KEY (`move_id`) REFERENCES `moves` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `trainer_pokemon_abilities` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `trainer_pokemon_id` BIGINT UNSIGNED NOT NULL,
  `ability_id` BIGINT UNSIGNED NULL,
  `ability_name` VARCHAR(150) NOT NULL,
  `description` TEXT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  KEY `idx_tpa_pokemon` (`trainer_pokemon_id`),
  KEY `idx_tpa_ability` (`ability_id`),
  CONSTRAINT `fk_tpa_pokemon` FOREIGN KEY (`trainer_pokemon_id`) REFERENCES `trainer_pokemon` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_tpa_ability` FOREIGN KEY (`ability_id`) REFERENCES `abilities` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `trainer_inventory` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `trainer_id` BIGINT UNSIGNED NOT NULL,
  `item_id` BIGINT UNSIGNED NULL,
  `section` ENUM('BORSA', 'HEALING', 'TASCA') NOT NULL DEFAULT 'BORSA',
  `slot_index` INT NOT NULL DEFAULT 1,
  `item_name` VARCHAR(150) NOT NULL,
  `category` VARCHAR(64) NULL,
  `description` TEXT NULL,
  `quantity` INT NOT NULL DEFAULT 1,
  `max_uses` INT NULL,
  `used_count` INT NOT NULL DEFAULT 0,
  `units_json` LONGTEXT NULL,
  `image_url` TEXT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_trainer_inv_slot` (`trainer_id`, `section`, `slot_index`),
  KEY `idx_trainer_inv_item` (`item_id`),
  CONSTRAINT `fk_trainer_inv_trainer` FOREIGN KEY (`trainer_id`) REFERENCES `trainers` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_trainer_inv_item` FOREIGN KEY (`item_id`) REFERENCES `items` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `trainer_pokedex` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `trainer_id` BIGINT UNSIGNED NOT NULL,
  `species_id` INT UNSIGNED NOT NULL,
  `seen` TINYINT(1) NOT NULL DEFAULT 0,
  `caught` TINYINT(1) NOT NULL DEFAULT 0,
  `notes` TEXT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_trainer_dex` (`trainer_id`, `species_id`),
  KEY `idx_trainer_dex_species` (`species_id`),
  CONSTRAINT `fk_trainer_dex_trainer` FOREIGN KEY (`trainer_id`) REFERENCES `trainers` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_trainer_dex_species` FOREIGN KEY (`species_id`) REFERENCES `pokemon_species` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `module_definitions` (
  `module_id` VARCHAR(32) NOT NULL PRIMARY KEY,
  `display_name` VARCHAR(160) NOT NULL,
  `description` TEXT NULL,
  `icon_name` VARCHAR(64) NULL,
  `category` VARCHAR(64) NULL,
  `behavior_type` VARCHAR(64) NULL,
  `config_json` LONGTEXT NULL,
  `is_enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `is_secret` TINYINT(1) NOT NULL DEFAULT 0,
  `sort_order` INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `trainer_modules` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `trainer_id` BIGINT UNSIGNED NOT NULL,
  `module_id` VARCHAR(32) NOT NULL,
  `is_unlocked` TINYINT(1) NOT NULL DEFAULT 1,
  `level` INT NOT NULL DEFAULT 1,
  `equipped_slot` TINYINT UNSIGNED NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_trainer_module` (`trainer_id`, `module_id`),
  KEY `idx_trainer_module_def` (`module_id`),
  CONSTRAINT `fk_trainer_mod_trainer` FOREIGN KEY (`trainer_id`) REFERENCES `trainers` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_trainer_mod_def` FOREIGN KEY (`module_id`) REFERENCES `module_definitions` (`module_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `master_module_responses` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `module_id` VARCHAR(32) NOT NULL,
  `trainer_id` BIGINT UNSIGNED NULL,
  `trainer_scope_id` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `successes` TINYINT UNSIGNED NOT NULL,
  `success_label` VARCHAR(120) NOT NULL,
  `title` VARCHAR(300) NOT NULL,
  `description` TEXT NULL,
  `telemetry` VARCHAR(500) NULL,
  `notes` VARCHAR(500) NULL,
  `is_secret` TINYINT(1) NOT NULL DEFAULT 0,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `updated_by_email` VARCHAR(191) NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_module_scope_tier` (`module_id`, `trainer_scope_id`, `successes`),
  KEY `idx_mmr_trainer` (`trainer_id`),
  CONSTRAINT `fk_master_resp_def` FOREIGN KEY (`module_id`) REFERENCES `module_definitions` (`module_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `master_dex_target` (
  `id` VARCHAR(32) NOT NULL PRIMARY KEY,
  `trainer_pokemon_id` BIGINT UNSIGNED NULL,
  `species_id` INT UNSIGNED NULL,
  `pokemon_name` VARCHAR(120) NOT NULL,
  `dex_number` VARCHAR(32) NOT NULL,
  `variant` VARCHAR(160) NULL,
  `context_notes` TEXT NULL,
  `rank_nature` VARCHAR(160) NULL,
  `rank_label` VARCHAR(64) NULL,
  `nature_label` VARCHAR(64) NULL,
  `dex_level` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `level_status` VARCHAR(160) NULL,
  `sheet_stats_json` LONGTEXT NULL,
  `sheet_hp_json` LONGTEXT NULL,
  `sheet_skills_json` LONGTEXT NULL,
  `sheet_moves_json` LONGTEXT NULL,
  `updated_by_email` VARCHAR(191) NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY `idx_dex_target_species` (`species_id`),
  CONSTRAINT `fk_dex_target_species` FOREIGN KEY (`species_id`) REFERENCES `pokemon_species` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_dex_target_pokemon` FOREIGN KEY (`trainer_pokemon_id`) REFERENCES `trainer_pokemon` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `archive_folders` (
  `label` VARCHAR(120) NOT NULL PRIMARY KEY,
  `visibility` ENUM('restricted','campaign') NOT NULL DEFAULT 'campaign'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `archive_folder_assignments` (
  `folder_label` VARCHAR(120) NOT NULL,
  `trainer_id` BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (`folder_label`, `trainer_id`),
  CONSTRAINT `fk_afa_folder` FOREIGN KEY (`folder_label`) REFERENCES `archive_folders` (`label`) ON DELETE CASCADE,
  CONSTRAINT `fk_afa_trainer` FOREIGN KEY (`trainer_id`) REFERENCES `trainers` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `archive_documents` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `owner_trainer_id` BIGINT UNSIGNED NULL,
  `title` VARCHAR(255) NOT NULL,
  `category` ENUM('pdf', 'image', 'doc', 'other') NOT NULL DEFAULT 'other',
  `folder_label` VARCHAR(120) NULL,
  `visibility` ENUM('restricted','campaign') NOT NULL DEFAULT 'restricted',
  `description` TEXT NULL,
  `content_type` VARCHAR(120) NULL,
  `content_text` LONGTEXT NULL,
  `external_url` TEXT NULL,
  `storage_path` VARCHAR(500) NULL,
  `original_filename` VARCHAR(255) NULL,
  `file_size_bytes` BIGINT UNSIGNED NULL,
  `legacy_drive_file_id` VARCHAR(128) NULL,
  `copied_from_doc_id` BIGINT UNSIGNED NULL,
  `master_notes` TEXT NULL,
  `created_by_email` VARCHAR(191) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_archive_owner` (`owner_trainer_id`),
  KEY `idx_archive_copied_from` (`copied_from_doc_id`),
  CONSTRAINT `fk_archive_owner` FOREIGN KEY (`owner_trainer_id`) REFERENCES `trainers` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_archive_copy` FOREIGN KEY (`copied_from_doc_id`) REFERENCES `archive_documents` (`id`) ON DELETE SET NULL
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

ALTER TABLE trainers ADD COLUMN IF NOT EXISTS progression_json LONGTEXT NULL;
ALTER TABLE trainer_pokemon ADD COLUMN IF NOT EXISTS progression_json LONGTEXT NULL;
ALTER TABLE trainer_pokemon_moves ADD COLUMN IF NOT EXISTS learning_source VARCHAR(48) NULL;

CREATE TABLE IF NOT EXISTS pokemon_training_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  pokemon_id BIGINT UNSIGNED NOT NULL,
  request_id VARCHAR(64) NOT NULL,
  actor_email VARCHAR(191) NOT NULL,
  action VARCHAR(40) NOT NULL,
  points_delta BIGINT NOT NULL,
  points_after INT UNSIGNED NOT NULL,
  details_json LONGTEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_pokemon_training_request (pokemon_id, request_id),
  CONSTRAINT fk_training_history_pokemon FOREIGN KEY (pokemon_id) REFERENCES trainer_pokemon(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
