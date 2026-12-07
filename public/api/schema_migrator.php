<?php
declare(strict_types=1);

/**
 * Migratore idempotente MariaDB 10.11+ / MySQL 8 tramite INFORMATION_SCHEMA.
 * Aggiunge colonne mancanti e nuove tabelle senza mai eliminare o svuotare dati esistenti.
 */

function pokelar_col_exists(PDO $pdo, string $table, string $column): bool
{
    $st = $pdo->prepare(
        'SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1'
    );
    $st->execute([$table, $column]);
    return $st->fetchColumn() !== false;
}

function pokelar_index_exists(PDO $pdo, string $table, string $indexName): bool
{
    $st = $pdo->prepare(
        'SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1'
    );
    $st->execute([$table, $indexName]);
    return $st->fetchColumn() !== false;
}

function pokelar_table_exists(PDO $pdo, string $table): bool
{
    $st = $pdo->prepare(
        'SELECT 1 FROM INFORMATION_SCHEMA.TABLES
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? LIMIT 1'
    );
    $st->execute([$table]);
    return $st->fetchColumn() !== false;
}

function pokelar_add_col_if_missing(PDO $pdo, string $table, string $column, string $ddl, array &$log): void
{
    if (!pokelar_table_exists($pdo, $table)) {
        return;
    }
    if (!pokelar_col_exists($pdo, $table, $column)) {
        $pdo->exec("ALTER TABLE `{$table}` ADD COLUMN `{$column}` {$ddl}");
        $log[] = "ADD COLUMN {$table}.{$column}";
    }
}

function pokelar_run_additive_migrations(PDO $pdo): array
{
    $applied = [];

    // 1. Nuove colonne sulle tabelle esistenti
    pokelar_add_col_if_missing($pdo, 'com_messages', 'recipient_is_base', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER `recipient_trainer_id`', $applied);
    // I messaggi precedenti all'introduzione delle notifiche restano nello storico.
    pokelar_add_col_if_missing($pdo, 'com_messages', 'recipient_has_read', 'TINYINT(1) NOT NULL DEFAULT 1', $applied);
    if (pokelar_table_exists($pdo, 'com_messages') && !pokelar_index_exists($pdo, 'com_messages', 'idx_com_recipient_read')) {
        $pdo->exec('ALTER TABLE `com_messages` ADD INDEX `idx_com_recipient_read` (`recipient_trainer_id`, `recipient_has_read`)');
        $applied[] = 'ADD INDEX com_messages.idx_com_recipient_read';
    }
    pokelar_add_col_if_missing(
        $pdo,
        'app_users',
        'status',
        "ENUM('active','pending','disabled','revoked') NOT NULL DEFAULT 'active' AFTER `role`",
        $applied
    );
    pokelar_add_col_if_missing($pdo, 'app_users', 'access_note', 'VARCHAR(500) NULL AFTER `trainer_id`', $applied);
    pokelar_add_col_if_missing($pdo, 'app_users', 'invited_by_email', 'VARCHAR(191) NULL AFTER `access_note`', $applied);

    pokelar_add_col_if_missing(
        $pdo,
        'trainers',
        'trainer_type',
        "ENUM('PG','PNG') NOT NULL DEFAULT 'PG' AFTER `name`",
        $applied
    );
    pokelar_add_col_if_missing($pdo, 'trainers', 'pokedollars', 'INT NOT NULL DEFAULT 0 AFTER `will_max`', $applied);
    pokelar_add_col_if_missing($pdo, 'trainers', 'specializations_json', 'LONGTEXT NULL AFTER `clever`', $applied);
    pokelar_add_col_if_missing($pdo, 'trainers', 'public_notes', 'TEXT NULL AFTER `specializations_json`', $applied);
    pokelar_add_col_if_missing($pdo, 'trainers', 'screensaver_url', 'TEXT NULL AFTER `notes`', $applied);
    pokelar_add_col_if_missing($pdo, 'trainers', 'porygon_state_json', 'LONGTEXT NULL AFTER `screensaver_url`', $applied);
    pokelar_add_col_if_missing($pdo, 'trainers', 'is_archived', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER `porygon_state_json`', $applied);

    pokelar_add_col_if_missing($pdo, 'pokemon_species', 'form_name', 'VARCHAR(120) NULL AFTER `name`', $applied);
    pokelar_add_col_if_missing($pdo, 'pokemon_species', 'attr_limits_json', 'LONGTEXT NULL AFTER `base_stats_json`', $applied);
    pokelar_add_col_if_missing($pdo, 'pokemon_species', 'social_base_json', 'LONGTEXT NULL AFTER `attr_limits_json`', $applied);
    pokelar_add_col_if_missing($pdo, 'pokemon_species', 'evolution_json', 'LONGTEXT NULL AFTER `learnset_json`', $applied);
    pokelar_add_col_if_missing($pdo, 'pokemon_species', 'is_custom', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER `sprite_url`', $applied);

    pokelar_add_col_if_missing($pdo, 'trainer_pokemon', 'is_reserve', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER `slot_number`', $applied);
    pokelar_add_col_if_missing($pdo, 'trainer_pokemon', 'form_name', 'VARCHAR(120) NULL AFTER `species_name`', $applied);
    pokelar_add_col_if_missing($pdo, 'trainer_pokemon', 'gender', 'VARCHAR(32) NULL AFTER `dex_number`', $applied);
    pokelar_add_col_if_missing($pdo, 'trainer_pokemon', 'pokeball_item_id', 'BIGINT UNSIGNED NULL', $applied);
    pokelar_add_col_if_missing($pdo, 'trainer_pokemon', 'held_item_id', 'BIGINT UNSIGNED NULL AFTER `happiness_percent`', $applied);
    pokelar_add_col_if_missing($pdo, 'trainer_pokemon', 'held_item_name', 'VARCHAR(150) NULL AFTER `held_item_id`', $applied);
    pokelar_add_col_if_missing($pdo, 'trainer_pokemon', 'held_inventory_id', 'BIGINT UNSIGNED NULL AFTER `held_item_name`', $applied);
    pokelar_add_col_if_missing($pdo, 'trainer_pokemon', 'attr_limits_json', 'LONGTEXT NULL AFTER `stats_json`', $applied);
    pokelar_add_col_if_missing($pdo, 'trainer_pokemon', 'social_stats_json', 'LONGTEXT NULL AFTER `attr_limits_json`', $applied);
    pokelar_add_col_if_missing($pdo, 'trainer_pokemon', 'modifiers_json', 'LONGTEXT NULL AFTER `skills_json`', $applied);
    pokelar_add_col_if_missing($pdo, 'trainer_pokemon', 'sprite_url', 'TEXT NULL AFTER `learnset_summary`', $applied);
    pokelar_add_col_if_missing($pdo, 'trainer_pokemon', 'master_notes', 'TEXT NULL AFTER `notes`', $applied);

    // Aggiorna indice slot Pokémon per supportare Box/Riserva senza collisioni
    if (pokelar_table_exists($pdo, 'trainer_pokemon')) {
        if (!pokelar_index_exists($pdo, 'trainer_pokemon', 'idx_trainer_pkmn_slot')) {
            $pdo->exec('ALTER TABLE `trainer_pokemon` ADD INDEX `idx_trainer_pkmn_slot` (`trainer_id`, `is_reserve`, `slot_number`)');
            $applied[] = 'ADD INDEX trainer_pokemon.idx_trainer_pkmn_slot';
        }
        if (pokelar_index_exists($pdo, 'trainer_pokemon', 'uq_trainer_pkmn_slot')) {
            $pdo->exec('ALTER TABLE `trainer_pokemon` DROP INDEX `uq_trainer_pkmn_slot`');
            $applied[] = 'DROP INDEX trainer_pokemon.uq_trainer_pkmn_slot';
        }
    }

    pokelar_add_col_if_missing($pdo, 'abilities', 'mechanical_effects', 'TEXT NULL AFTER `description`', $applied);
    pokelar_add_col_if_missing($pdo, 'abilities', 'is_custom', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER `mechanical_effects`', $applied);

    pokelar_add_col_if_missing($pdo, 'items', 'is_consumable', 'TINYINT(1) NOT NULL DEFAULT 1 AFTER `default_max_uses`', $applied);
    pokelar_add_col_if_missing($pdo, 'items', 'is_stackable', 'TINYINT(1) NOT NULL DEFAULT 1 AFTER `is_consumable`', $applied);
    pokelar_add_col_if_missing($pdo, 'items', 'healing_units', 'INT NULL AFTER `is_stackable`', $applied);
    pokelar_add_col_if_missing($pdo, 'items', 'special_properties', 'TEXT NULL AFTER `healing_units`', $applied);
    pokelar_add_col_if_missing($pdo, 'items', 'is_custom', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER `special_properties`', $applied);

    pokelar_add_col_if_missing($pdo, 'warehouse_items', 'is_available', 'TINYINT(1) NOT NULL DEFAULT 1 AFTER `image_url`', $applied);
    pokelar_add_col_if_missing($pdo, 'warehouse_items', 'max_limit_per_trainer', 'INT NULL AFTER `is_available`', $applied);
    pokelar_add_col_if_missing($pdo, 'warehouse_items', 'notes', 'TEXT NULL AFTER `max_limit_per_trainer`', $applied);

    pokelar_add_col_if_missing($pdo, 'mensa_items', 'daily_limit', 'INT NULL AFTER `available`', $applied);
    pokelar_add_col_if_missing($pdo, 'mensa_items', 'notes', 'TEXT NULL AFTER `daily_limit`', $applied);

    pokelar_add_col_if_missing($pdo, 'module_definitions', 'icon_name', 'VARCHAR(64) NULL AFTER `description`', $applied);
    pokelar_add_col_if_missing($pdo, 'module_definitions', 'category', 'VARCHAR(64) NULL AFTER `icon_name`', $applied);
    pokelar_add_col_if_missing($pdo, 'module_definitions', 'behavior_type', 'VARCHAR(64) NULL AFTER `category`', $applied);
    pokelar_add_col_if_missing($pdo, 'module_definitions', 'config_json', 'LONGTEXT NULL AFTER `behavior_type`', $applied);
    pokelar_add_col_if_missing($pdo, 'module_definitions', 'is_enabled', 'TINYINT(1) NOT NULL DEFAULT 1 AFTER `config_json`', $applied);

    pokelar_add_col_if_missing($pdo, 'master_module_responses', 'trainer_id', 'BIGINT UNSIGNED NULL AFTER `module_id`', $applied);
    pokelar_add_col_if_missing($pdo, 'master_module_responses', 'trainer_scope_id', 'BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER `trainer_id`', $applied);
    pokelar_add_col_if_missing($pdo, 'master_module_responses', 'is_secret', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER `notes`', $applied);
    pokelar_add_col_if_missing($pdo, 'master_module_responses', 'is_active', 'TINYINT(1) NOT NULL DEFAULT 1 AFTER `is_secret`', $applied);

    if (pokelar_table_exists($pdo, 'master_module_responses')) {
        $pdo->exec('UPDATE `master_module_responses` SET `trainer_scope_id` = COALESCE(`trainer_id`, 0) WHERE `trainer_scope_id` <> COALESCE(`trainer_id`, 0)');
        if (!pokelar_index_exists($pdo, 'master_module_responses', 'uq_module_scope_tier')) {
            $pdo->exec('ALTER TABLE `master_module_responses` ADD UNIQUE KEY `uq_module_scope_tier` (`module_id`, `trainer_scope_id`, `successes`)');
            $applied[] = 'ADD UNIQUE uq_module_scope_tier';
        }
        if (pokelar_index_exists($pdo, 'master_module_responses', 'uq_module_tier')) {
            $pdo->exec('ALTER TABLE `master_module_responses` DROP INDEX `uq_module_tier`');
            $applied[] = 'DROP INDEX uq_module_tier';
        }
    }

    pokelar_add_col_if_missing($pdo, 'archive_documents', 'folder_label', 'VARCHAR(120) NULL AFTER `category`', $applied);
    pokelar_add_col_if_missing($pdo, 'archive_documents', 'storage_path', 'VARCHAR(500) NULL AFTER `external_url`', $applied);
    pokelar_add_col_if_missing($pdo, 'archive_documents', 'original_filename', 'VARCHAR(255) NULL AFTER `storage_path`', $applied);
    pokelar_add_col_if_missing($pdo, 'archive_documents', 'file_size_bytes', 'BIGINT UNSIGNED NULL AFTER `original_filename`', $applied);
    pokelar_add_col_if_missing($pdo, 'archive_documents', 'master_notes', 'TEXT NULL AFTER `copied_from_doc_id`', $applied);
    pokelar_add_col_if_missing($pdo, 'archive_folders', 'visibility', "ENUM('restricted','campaign') NOT NULL DEFAULT 'campaign'", $applied);

    pokelar_add_col_if_missing($pdo, 'campaign_config', 'settings_json', 'LONGTEXT NULL AFTER `migration_completed_at`', $applied);

    // 2. Nuove tabelle operative
    $newTables = [
        'archive_folders' => "CREATE TABLE IF NOT EXISTS `archive_folders` (
          `label` VARCHAR(120) NOT NULL PRIMARY KEY,
          `visibility` ENUM('restricted','campaign') NOT NULL DEFAULT 'campaign'
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        'archive_folder_assignments' => "CREATE TABLE IF NOT EXISTS `archive_folder_assignments` (
          `folder_label` VARCHAR(120) NOT NULL,
          `trainer_id` BIGINT UNSIGNED NOT NULL,
          PRIMARY KEY (`folder_label`, `trainer_id`),
          CONSTRAINT `fk_afa_folder` FOREIGN KEY (`folder_label`) REFERENCES `archive_folders` (`label`) ON DELETE CASCADE,
          CONSTRAINT `fk_afa_trainer` FOREIGN KEY (`trainer_id`) REFERENCES `trainers` (`id`) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        'archive_document_assignments' => "CREATE TABLE IF NOT EXISTS `archive_document_assignments` (
          `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
          `document_id` BIGINT UNSIGNED NOT NULL,
          `trainer_id` BIGINT UNSIGNED NOT NULL,
          `can_copy` TINYINT(1) NOT NULL DEFAULT 1,
          `assigned_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE KEY `uq_archive_assign` (`document_id`, `trainer_id`),
          CONSTRAINT `fk_ada_doc` FOREIGN KEY (`document_id`) REFERENCES `archive_documents` (`id`) ON DELETE CASCADE,
          CONSTRAINT `fk_ada_trainer` FOREIGN KEY (`trainer_id`) REFERENCES `trainers` (`id`) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        'locations' => "CREATE TABLE IF NOT EXISTS `locations` (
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        'location_loot' => "CREATE TABLE IF NOT EXISTS `location_loot` (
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        'warehouse_movements' => "CREATE TABLE IF NOT EXISTS `warehouse_movements` (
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        'mensa_transactions' => "CREATE TABLE IF NOT EXISTS `mensa_transactions` (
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        'com_messages' => "CREATE TABLE IF NOT EXISTS `com_messages` (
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        'dice_roll_logs' => "CREATE TABLE IF NOT EXISTS `dice_roll_logs` (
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        'dex_scan_logs' => "CREATE TABLE IF NOT EXISTS `dex_scan_logs` (
          `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
          `trainer_id` BIGINT UNSIGNED NULL,
          `species_id` INT UNSIGNED NULL,
          `pokemon_name` VARCHAR(120) NOT NULL,
          `dex_number` VARCHAR(32) NULL,
          `dex_level_used` TINYINT UNSIGNED NOT NULL DEFAULT 1,
          `scanned_by_email` VARCHAR(191) NULL,
          `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          KEY `idx_dex_scan_trainer` (`trainer_id`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        'operation_logs' => "CREATE TABLE IF NOT EXISTS `operation_logs` (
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        'media_assets' => "CREATE TABLE IF NOT EXISTS `media_assets` (
          `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
          `asset_type` VARCHAR(48) NOT NULL,
          `original_filename` VARCHAR(255) NOT NULL,
          `mime_type` VARCHAR(120) NOT NULL,
          `size_bytes` BIGINT UNSIGNED NOT NULL DEFAULT 0,
          `storage_path` VARCHAR(500) NOT NULL,
          `uploaded_by_email` VARCHAR(191) NULL,
          `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          KEY `idx_media_type` (`asset_type`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
    ];

    foreach ($newTables as $tbl => $ddl) {
        if (!pokelar_table_exists($pdo, $tbl)) {
            $pdo->exec($ddl);
            $applied[] = "CREATE TABLE {$tbl}";
        }
    }

    $pdo->exec(
        "INSERT INTO archive_folders (label)
         SELECT DISTINCT folder_label FROM archive_documents
         WHERE folder_label IS NOT NULL AND TRIM(folder_label) <> ''
         ON DUPLICATE KEY UPDATE label = archive_folders.label"
    );
    if (pokelar_col_exists($pdo, 'archive_documents', 'visibility')) {
        $pdo->exec(
            "UPDATE archive_documents ad
             SET ad.visibility = 'restricted'
             WHERE ad.visibility = 'campaign' AND EXISTS (
                 SELECT 1 FROM archive_document_assignments ada WHERE ada.document_id = ad.id AND ada.can_copy = 1
             )"
        );
    }

    // Seed definizioni moduli base se vuote o mancanti
    if (pokelar_table_exists($pdo, 'module_definitions')) {
        $baseMods = [
            ['DEX', 'Modulo DEX', 'Identificazione specie e analisi Pokérole', 'Disc', 'Esplorazione', 'dex_scanner', 0, 1],
            ['MAP', 'Modulo MAP', 'Cartografia tattica di settore', 'MapPin', 'Esplorazione', 'map_viewer', 0, 2],
            ['RADAR', 'Modulo RADAR', 'Rilevamento bio-segnali a corto raggio', 'Radar', 'Esplorazione', 'radar', 0, 3],
            ['SONAR', 'Modulo SONAR', 'Eco-localizzazione subacquea e sotterranea', 'Waves', 'Esplorazione', 'sonar', 0, 4],
            ['SCAN', 'Modulo SCAN', 'Scansione ambientale e spettrometria', 'ScanLine', 'Investigazione', 'scan', 0, 5],
            ['TRACE', 'Modulo TRACE', 'Analisi forense e ricostruzione tracce', 'Footprints', 'Investigazione', 'trace', 0, 6],
            ['CAMERA', 'Modulo CAMERA', 'Sensore ottico ad alta risoluzione', 'Camera', 'Investigazione', 'camera', 0, 7],
            ['SPETTROSONDA', 'Modulo SPETTROSONDA', 'Rilevazione anomalie spettrali ed ectoplasma', 'Ghost', 'Investigazione', 'spettrosonda', 0, 8],
            ['MED', 'Modulo MED', 'Diagnostica biologica e supporto medico', 'HeartPulse', 'Supporto', 'med', 0, 9],
            ['REPAIR', 'Modulo REPAIR', 'Diagnostica meccanica e riparazioni sul campo', 'Wrench', 'Supporto', 'repair', 0, 10],
            ['ROCKET', 'Modulo Nero / Rocket', 'Accesso clandestino a terminali e varchi protetti', 'ShieldAlert', 'Anomalo', 'rocket', 1, 11],
        ];
        $st = $pdo->prepare(
            'INSERT IGNORE INTO module_definitions (module_id, display_name, description, icon_name, category, behavior_type, is_secret, sort_order)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        );
        foreach ($baseMods as $bm) {
            $st->execute($bm);
        }
    }

    // Assicura record campaign_config 'master' in db_only
    if (pokelar_table_exists($pdo, 'campaign_config')) {
        $pdo->exec(
            "INSERT IGNORE INTO campaign_config (id, campaign_name, data_mode) VALUES ('master', 'Progetto Argento', 'db_only')"
        );
    }

    return $applied;
}

function pokelar_ensure_schema_upgraded(PDO $pdo): void
{
    static $checked = false;
    if ($checked) {
        return;
    }
    $checked = true;
    try {
        if (!pokelar_col_exists($pdo, 'trainer_pokemon', 'pokeball_item_id') || !pokelar_col_exists($pdo, 'app_users', 'status') || !pokelar_table_exists($pdo, 'operation_logs') ||
            !pokelar_col_exists($pdo, 'com_messages', 'recipient_has_read') ||
            !pokelar_col_exists($pdo, 'archive_folders', 'visibility') || !pokelar_table_exists($pdo, 'archive_folder_assignments')) {
            pokelar_run_additive_migrations($pdo);
        }
    } catch (Throwable $error) {
        // Preserve legacy bootstrap behavior until the feature readiness gate is validated.
        error_log('Pokelar schema upgrade check failed: ' . get_class($error));
    }
}
