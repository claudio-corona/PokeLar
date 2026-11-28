-- PokéLar Silph Corporation — Schema Relazionale Completo MySQL 8 / MariaDB 10+
-- Charset: utf8mb4_unicode_ci

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS `campaign_config` (
  `id` VARCHAR(32) NOT NULL PRIMARY KEY,
  `campaign_name` VARCHAR(120) NOT NULL DEFAULT 'Progetto Argento',
  `legacy_master_sheet_id` VARCHAR(128) NULL,
  `legacy_archive_folder_id` VARCHAR(128) NULL,
  `data_mode` ENUM('hybrid', 'db_only') NOT NULL DEFAULT 'hybrid',
  `migration_completed_at` DATETIME NULL,
  `updated_by_email` VARCHAR(191) NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `trainers` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `trnr_code` VARCHAR(64) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `age` VARCHAR(32) NULL,
  `rank_label` VARCHAR(64) NULL,
  `nature` VARCHAR(64) NULL,
  `concept` TEXT NULL,
  `image_url` TEXT NULL,
  `hp_current` INT NOT NULL DEFAULT 4,
  `hp_max` INT NOT NULL DEFAULT 4,
  `will_current` INT NOT NULL DEFAULT 4,
  `will_max` INT NOT NULL DEFAULT 4,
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
  `legacy_spreadsheet_id` VARCHAR(128) NULL,
  `legacy_spreadsheet_title` VARCHAR(191) NULL,
  `notes` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_trainers_code` (`trnr_code`),
  UNIQUE KEY `uq_trainers_legacy_sheet` (`legacy_spreadsheet_id`),
  KEY `idx_trainers_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `app_users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `google_sub` VARCHAR(128) NULL,
  `email` VARCHAR(191) NOT NULL,
  `display_name` VARCHAR(191) NULL,
  `avatar_url` TEXT NULL,
  `role` ENUM('master', 'trainer') NOT NULL DEFAULT 'trainer',
  `trainer_id` BIGINT UNSIGNED NULL,
  `last_login_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_app_users_email` (`email`),
  UNIQUE KEY `uq_app_users_sub` (`google_sub`),
  KEY `idx_app_users_trainer` (`trainer_id`),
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
  `id` INT UNSIGNED NOT NULL PRIMARY KEY,
  `dex_number` VARCHAR(16) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `gen` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `types_json` LONGTEXT NULL,
  `base_hp` INT UNSIGNED NULL,
  `base_stats_json` LONGTEXT NULL,
  `abilities_json` LONGTEXT NULL,
  `learnset_json` LONGTEXT NULL,
  `sprite_url` TEXT NULL,
  `notes` TEXT NULL,
  UNIQUE KEY `uq_species_dex` (`dex_number`),
  KEY `idx_species_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `moves` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `slug` VARCHAR(128) NOT NULL,
  `name_it` VARCHAR(150) NOT NULL,
  `name_en` VARCHAR(150) NULL,
  `move_type` VARCHAR(32) NOT NULL DEFAULT 'Normale',
  `category` VARCHAR(32) NOT NULL DEFAULT 'Fisico',
  `power` VARCHAR(32) NULL,
  `accuracy` VARCHAR(64) NULL,
  `pp` INT NOT NULL DEFAULT 15,
  `priority` INT NOT NULL DEFAULT 0,
  `accuracy_stat` VARCHAR(64) NULL,
  `accuracy_skill` VARCHAR(64) NULL,
  `accuracy_formula` VARCHAR(120) NULL,
  `damage_stat` VARCHAR(64) NULL,
  `damage_formula` VARCHAR(120) NULL,
  `target` VARCHAR(120) NULL,
  `effect_description` TEXT NULL,
  `short_description` TEXT NULL,
  `properties_text` VARCHAR(255) NULL,
  `properties_json` LONGTEXT NULL,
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
  `sort_order` INT NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_warehouse_slug` (`slug`),
  KEY `idx_warehouse_item` (`item_id`),
  CONSTRAINT `fk_warehouse_item` FOREIGN KEY (`item_id`) REFERENCES `items` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `mensa_items` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `slug` VARCHAR(128) NOT NULL,
  `item_name` VARCHAR(150) NOT NULL,
  `category` VARCHAR(64) NULL,
  `price` VARCHAR(64) NULL,
  `stock_qty` INT NULL,
  `effect` TEXT NULL,
  `description` TEXT NULL,
  `image_url` TEXT NULL,
  `available` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `raw_columns_json` LONGTEXT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_mensa_slug` (`slug`),
  KEY `idx_mensa_name` (`item_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `trainer_pokemon` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `trainer_id` BIGINT UNSIGNED NOT NULL,
  `species_id` INT UNSIGNED NULL,
  `slot_number` INT NOT NULL DEFAULT 1,
  `name` VARCHAR(120) NOT NULL,
  `nickname` VARCHAR(120) NULL,
  `species_name` VARCHAR(120) NULL,
  `dex_number` VARCHAR(16) NULL,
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
  `status_condition` VARCHAR(64) NOT NULL DEFAULT 'Sano',
  `happiness` VARCHAR(64) NULL,
  `loyalty` VARCHAR(64) NULL,
  `hunger_percent` TINYINT UNSIGNED NULL,
  `happiness_percent` TINYINT UNSIGNED NULL,
  `stats_json` LONGTEXT NULL,
  `skills_json` LONGTEXT NULL,
  `type_matchups_json` LONGTEXT NULL,
  `evolution_line` TEXT NULL,
  `learnset_summary` TEXT NULL,
  `notes` TEXT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_trainer_pkmn_slot` (`trainer_id`, `slot_number`),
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
  `successes` TINYINT UNSIGNED NOT NULL,
  `success_label` VARCHAR(120) NOT NULL,
  `title` VARCHAR(300) NOT NULL,
  `description` TEXT NULL,
  `telemetry` VARCHAR(500) NULL,
  `notes` VARCHAR(500) NULL,
  `updated_by_email` VARCHAR(191) NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_module_tier` (`module_id`, `successes`),
  CONSTRAINT `fk_master_resp_def` FOREIGN KEY (`module_id`) REFERENCES `module_definitions` (`module_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `master_dex_target` (
  `id` VARCHAR(32) NOT NULL PRIMARY KEY,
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
  CONSTRAINT `fk_dex_target_species` FOREIGN KEY (`species_id`) REFERENCES `pokemon_species` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `archive_documents` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `owner_trainer_id` BIGINT UNSIGNED NULL,
  `title` VARCHAR(255) NOT NULL,
  `category` ENUM('pdf', 'image', 'doc', 'other') NOT NULL DEFAULT 'other',
  `content_type` VARCHAR(120) NULL,
  `content_text` LONGTEXT NULL,
  `external_url` TEXT NULL,
  `legacy_drive_file_id` VARCHAR(128) NULL,
  `copied_from_doc_id` BIGINT UNSIGNED NULL,
  `created_by_email` VARCHAR(191) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_archive_owner` (`owner_trainer_id`),
  KEY `idx_archive_copied_from` (`copied_from_doc_id`),
  CONSTRAINT `fk_archive_owner` FOREIGN KEY (`owner_trainer_id`) REFERENCES `trainers` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_archive_copy` FOREIGN KEY (`copied_from_doc_id`) REFERENCES `archive_documents` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
