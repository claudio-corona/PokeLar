<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli' || $argc !== 4) {
    exit(2);
}

$root = dirname(__DIR__);
foreach ([
    'schema_migrator', 'schema_readiness', 'campaign_backfill', 'campaign_scope_schema',
    'location_foundation', 'campaign_device', 'campaign_entities', 'entity_operations',
    'campaign_distribution', 'campaign_cf_config', 'campaign_activity_training',
    'campaign_activity_repair',
] as $library) {
    require_once "$root/public/api/$library.php";
}

/** Track original binary values, IDs and row multiplicity independently of new keys. */
function legacyContentDigest(PDO $pdo, array $columns): array
{
    $result = [];
    foreach ($columns as $table => $fields) {
        $names = implode(',', array_map('pokelar_cam_ident', $fields));
        $query = $pdo->query('SELECT ' . $names . ' FROM ' . pokelar_cam_ident($table));
        $hashes = [];
        while (($row = $query->fetch(PDO::FETCH_NUM)) !== false) {
            $hashes[] = hash('sha256', serialize($row));
        }
        sort($hashes, SORT_STRING);
        $result[$table] = hash('sha256', implode('', $hashes));
    }
    return $result;
}

function legacyContentColumns(PDO $pdo): array
{
    $tables = [
        'pokemon_species', 'pokemon_natures', 'moves', 'abilities', 'items',
        'trainers', 'trainer_skills', 'trainer_pokemon', 'trainer_pokemon_moves',
        'trainer_pokemon_abilities', 'trainer_inventory', 'warehouse_items', 'mensa_items',
        'archive_documents', 'archive_document_assignments', 'archive_folders',
        'archive_folder_assignments', 'media_assets', 'operation_logs', 'app_users',
    ];
    $query = $pdo->prepare(
        'SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION'
    );
    $result = [];
    foreach ($tables as $table) {
        $query->execute([$table]);
        $fields = $query->fetchAll(PDO::FETCH_COLUMN);
        if (!$fields) {
            throw new LogicException("Tabella richiesta assente: $table.");
        }
        // CAM initializes missing batteries and may refresh the legacy timestamp.
        $result[$table] = $table === 'trainers'
            ? array_values(array_diff($fields, ['battery_percent', 'updated_at']))
            : $fields;
    }
    return $result;
}

$stage = 'connessione';
try {
    [, $mode, $configPath, $name] = $argv;
    if (!in_array($mode, ['--manifest-template', '--apply-to-copy'], true)
        || !preg_match('/\A[a-zA-Z0-9_]+\z/', $name) || !is_readable($configPath)) {
        throw new LogicException('Argomenti o configurazione non validi.');
    }
    $cfg = require $configPath;
    if (!is_array($cfg) || ($cfg['DB_HOST'] ?? '') !== 'localhost' || ($cfg['DB_NAME'] ?? '') !== $name) {
        throw new LogicException('Usa il nome esatto della copia MariaDB su localhost.');
    }
    $socket = $cfg['DB_SOCKET'] ?? ini_get('pdo_mysql.default_socket');
    if (!is_string($socket) || !preg_match('~\A/[^;\r\n]+\z~', $socket)) {
        throw new LogicException('Specifica il percorso assoluto del socket MariaDB.');
    }
    $pdo = new PDO("mysql:unix_socket=$socket;dbname=$name;charset=utf8mb4", $cfg['DB_USER'] ?? '', $cfg['DB_PASS'] ?? '', [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::MYSQL_ATTR_MULTI_STATEMENTS => true,
    ]);
    if ($pdo->query('SELECT DATABASE()')->fetchColumn() !== $name
        || !str_contains((string)$pdo->query('SELECT VERSION()')->fetchColumn(), 'MariaDB')
        || (int)$pdo->query('SELECT @@skip_networking')->fetchColumn() !== 1) {
        throw new LogicException('È richiesta una copia MariaDB isolata e avviata senza rete.');
    }

    $stage = 'prerequisiti';
    if (array_filter(pokelar_feature_readiness($pdo), static fn(bool $ready): bool => !$ready)
        || $pdo->query('SELECT id FROM campaign_config ORDER BY id')->fetchAll(PDO::FETCH_COLUMN) !== ['master']) {
        throw new LogicException('La copia deve avere lo schema della build precedente e una sola campagna legacy.');
    }
    if (pokelar_cam_schema_table($pdo, 'campaign_platform_state')
        && $pdo->query('SELECT legacy_backfilled_at FROM campaign_platform_state WHERE id=1')->fetchColumn()) {
        throw new LogicException('La copia contiene già un backfill CAM. Usa un ripristino precedente alla migrazione.');
    }
    if ($mode === '--apply-to-copy' && $pdo->query(
        "SELECT 1 FROM battle_encounters WHERE status IN ('active','paused') OR
         (status='ended' AND JSON_UNQUOTE(JSON_EXTRACT(state_json,'$.sceneEnded'))='false') LIMIT 1"
    )->fetchColumn() !== false) {
        throw new LogicException('Chiudi i combattimenti e le scene aperte prima di preparare la copia.');
    }
    $lock = $pdo->prepare('SELECT GET_LOCK(?, 0)');
    $lock->execute(['pokelar-upgrade:'.substr(hash('sha256', $name), 0, 40)]);
    if ((int)$lock->fetchColumn() !== 1) {
        throw new LogicException('Una verifica o migrazione è già in corso.');
    }

    $stage = 'classificazione';
    $template = [];
    foreach (pokelar_cam_mixed_tables() as $table) {
        $query = $pdo->query('SELECT * FROM '.pokelar_cam_ident($table).' ORDER BY id');
        foreach ($query as $row) {
            $template[$table][$row['id']] = ['scope'=>null, 'fingerprint'=>pokelar_cam_legacy_fingerprint($row)];
        }
        $template[$table] ??= [];
    }
    if ($mode === '--manifest-template') {
        echo json_encode(array_map(static fn(array $entries):object => (object)$entries,$template), JSON_THROW_ON_ERROR|JSON_PRETTY_PRINT)."\n";
        exit(0);
    }
    $manifestPath = $cfg['CAM_MIGRATION_MANIFEST'] ?? '';
    if (!is_string($manifestPath) || !is_file($manifestPath) || !is_readable($manifestPath)) {
        throw new LogicException('Indica il manifesto privato verificato in CAM_MIGRATION_MANIFEST.');
    }
    $manifest = json_decode(file_get_contents($manifestPath), true, 512, JSON_THROW_ON_ERROR);
    if (!is_array($manifest) || array_diff_key($manifest, $template)) {
        throw new LogicException('Manifesto non valido.');
    }
    foreach ($template as $table=>$rows) {
        $entries = $manifest[$table] ?? [];
        if (!is_array($entries) || array_diff_key($rows, $entries) || array_diff_key($entries, $rows)) {
            throw new LogicException("Il manifesto deve coprire tutte le righe di $table.");
        }
        foreach ($rows as $id=>$row) {
            $entry = $entries[$id];
            if (!is_array($entry) || !in_array($entry['scope'] ?? null, ['campaign', $table==='items'?'official':'global'], true)
                || ($entry['fingerprint'] ?? null)!==$row['fingerprint']) {
                throw new LogicException("Classificazione assente, non valida o obsoleta in $table.");
            }
        }
    }

    // Finalization can rewrite items.is_custom. Preserve the legacy value by
    // rejecting any classification that would rewrite it.
    foreach ($pdo->query('SELECT id,is_custom FROM items') as $item) {
        if (($manifest['items'][$item['id']]['scope']==='campaign') !== ((int)$item['is_custom']===1)) {
            throw new LogicException('La classificazione modificherebbe il flag originale di uno strumento.');
        }
    }
    $stage = 'impronte iniziali';
    $columns = legacyContentColumns($pdo);
    $before = legacyContentDigest($pdo,$columns);
    $stage = 'schema additivo';
    foreach (['2026_12_08_master_private_workspace.sql','2026_12_09_pokemon_ball_column.sql'] as $file) {
        $sql = file_get_contents("$root/database/migrations/$file");
        if ($sql === false) {
            throw new LogicException("Migrazione assente: $file.");
        }
        $pdo->exec($sql);
    }
    $moveSchema = file_get_contents("$root/database/migrations/move_effects_v1/01_schema.sql");
    if ($moveSchema === false) {
        throw new LogicException('Schema degli effetti mossa assente.');
    }
    $definition = preg_replace('/^--[^\n]*\n/m', '', $moveSchema);
    // The following SHOW COLUMNS statement is an interactive inspection.
    $pdo->exec(explode(';', $definition, 2)[0]);
    pokelar_cam_schema_install($pdo);
    $stage = 'backfill CAM';
    $plan = pokelar_cam_backfill_legacy($pdo,$manifest,true);
    if ($plan['quarantined'] || array_filter($plan['reference_review'])) {
        throw new LogicException('Il preflight CAM ha trovato record o riferimenti da riconciliare.');
    }
    pokelar_cam_backfill_legacy($pdo,$manifest,false);
    $stage = 'vincoli CAM';
    pokelar_cam_finalize_schema($pdo,true);
    $stage = 'Luoghi, Entità e Attività';
    foreach ([
        'pokelar_locations_install','pokelar_locations_backfill','pokelar_device_install',
        'pokelar_entities_install','pokelar_entity_operations_install','pokelar_terminals_install',
        'pokelar_distribution_install','pokelar_as_install','pokelar_as_operations_install',
        'pokelar_as_sessions_install','pokelar_as_collaboration_install','pokelar_as_control_install',
        'pokelar_cf_config_install','pokelar_as_training_install','pokelar_as_repair_install',
    ] as $install) {
        $install($pdo,true);
    }
    $stage = 'verifica contenuti';
    if (legacyContentDigest($pdo,$columns)!==$before || array_filter(pokelar_cam_scope_review($pdo))) {
        throw new LogicException('Le impronte dei contenuti o i riferimenti CAM non coincidono.');
    }
    echo "Migrazione della copia completata. Enciclopedie, PG, PNG, Pokémon, inventario e Archive verificati.\n";
} catch (Throwable $failure) {
    $detail = $failure instanceof LogicException ? ' '.$failure->getMessage() : '';
    fwrite(STDERR,"Migrazione interrotta durante $stage.$detail Riparti da una copia integra se sono state applicate modifiche.\n");
    exit(1);
}
