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

/**
 * Cloud hosting has a shared MariaDB process. Permit only a dedicated
 * staging database account, never a server administrator or wildcard grant.
 * Do not print SHOW GRANTS: it may include authentication material.
 */
function verifyStagingPrivileges(PDO $pdo, string $database): void
{
    $role = $pdo->query('SELECT CURRENT_ROLE()')->fetchColumn();
    if ($role !== null && $role !== false && $role !== 'NONE') {
        throw new LogicException('Account di staging con ruolo DB attivo: non consentito.');
    }
    $target = '`'.str_replace('_', '\\_', $database).'`.*';
    $hasScope = false;
    foreach ($pdo->query('SHOW GRANTS')->fetchAll(PDO::FETCH_COLUMN) as $grant) {
        if (preg_match('/\\bWITH GRANT OPTION\\b/i', $grant)) {
            throw new LogicException('Account di staging con facoltà di concedere privilegi: non consentito.');
        }
        if (preg_match('/^GRANT USAGE ON \\*\\.\\* TO /i', $grant)) {
            continue;
        }
        if (preg_match('/^GRANT [A-Z ,]+ ON (.+?) TO /i', $grant, $matches)
            && $matches[1] === $target) {
            $hasScope = true;
            continue;
        }
        throw new LogicException('Privilegi non limitati al solo database di staging. Usa le credenziali della nuova applicazione, non quelle master del server.');
    }
    if (!$hasScope) {
        throw new LogicException('Nessun privilegio esplicito sul database di staging.');
    }
}

/**
 * Read-only legacy integrity checks. Report aggregate counts only, never IDs,
 * emails, manifest contents, credentials or application data.
 */
function camLegacyBlockers(PDO $pdo): array
{
    $queries = [
        'unknown_user_role_status' => "SELECT COUNT(*) FROM app_users WHERE role IS NULL OR status IS NULL OR role NOT IN ('master','trainer') OR status NOT IN ('active','pending','disabled','revoked')",
        'unresolved_trainer_reference' => "SELECT COUNT(*) FROM app_users u LEFT JOIN trainers t ON t.id=u.trainer_id WHERE u.role='trainer' AND u.trainer_id IS NOT NULL AND t.id IS NULL",
        'active_trainer_archived_or_non_pg' => "SELECT COUNT(*) FROM app_users u JOIN trainers t ON t.id=u.trainer_id WHERE u.role='trainer' AND u.status='active' AND (BINARY t.trainer_type<>'PG' OR t.trainer_type IS NULL OR t.is_archived<>0 OR t.is_archived IS NULL)",
        'held_inventory' => 'SELECT COUNT(*) FROM trainer_pokemon p LEFT JOIN trainer_inventory i ON i.id=p.held_inventory_id WHERE p.held_inventory_id IS NOT NULL AND (i.id IS NULL OR NOT(i.trainer_id <=> p.trainer_id))',
        'loot_item' => 'SELECT COUNT(*) FROM location_loot l LEFT JOIN items i ON i.id=l.item_id WHERE l.item_id IS NOT NULL AND i.id IS NULL',
    ];
    $result = [];
    foreach ($queries as $key => $query) {
        $result[$key] = (int)$pdo->query($query)->fetchColumn();
    }
    return $result;
}

function camStagingDiagnostics(PDO $pdo): array
{
    $report = [
        'legacy_blockers' => camLegacyBlockers($pdo),
        'cam_schema_present' => [],
        'cam_backfill_completed' => false,
        'cam_memberships' => null,
        'cam_module_settings' => null,
        'scoped_rows' => [],
    ];
    foreach (['campaign_platform_state','campaign_memberships','campaign_module_settings'] as $table) {
        $report['cam_schema_present'][$table] = pokelar_cam_schema_table($pdo, $table) !== null;
    }
    if ($report['cam_schema_present']['campaign_platform_state']) {
        $report['cam_backfill_completed'] = (bool)$pdo->query('SELECT legacy_backfilled_at FROM campaign_platform_state WHERE id=1')->fetchColumn();
    }
    foreach (['campaign_memberships','campaign_module_settings'] as $table) {
        if ($report['cam_schema_present'][$table]) {
            $report[str_replace('campaign_', 'cam_', $table)] = (int)$pdo->query('SELECT COUNT(*) FROM '.pokelar_cam_ident($table))->fetchColumn();
        }
    }
    foreach (array_merge(pokelar_cam_direct_tables(), pokelar_cam_mixed_tables()) as $table) {
        if (!pokelar_cam_schema_table($pdo,$table) || !pokelar_cam_schema_col($pdo,$table,'campaign_id')) {
            continue;
        }
        $report['scoped_rows'][$table] = (int)$pdo->query('SELECT COUNT(*) FROM '.pokelar_cam_ident($table).' WHERE campaign_id IS NOT NULL')->fetchColumn();
    }
    return $report;
}

$stage = 'connessione';
try {
    [, $mode, $configPath, $name] = $argv;
    $staging = in_array($mode, ['--staging-manifest', '--apply-to-staging', '--diagnose-staging'], true);
    $apply = in_array($mode, ['--apply-to-copy', '--apply-to-staging'], true);
    if (!in_array($mode, ['--manifest-template', '--apply-to-copy', '--staging-manifest', '--apply-to-staging', '--diagnose-staging'], true)
        || !preg_match('/\A[a-zA-Z0-9_]+\z/', $name) || !is_readable($configPath)) {
        throw new LogicException('Argomenti o configurazione non validi.');
    }
    $cfg = require $configPath;
    if (!is_array($cfg) || ($cfg['DB_NAME'] ?? '') !== $name) {
        throw new LogicException('Il nome del database deve coincidere con DB_NAME.');
    }
    $host = $cfg['DB_HOST'] ?? '';
    if ($staging) {
        $production = $cfg['CAM_PRODUCTION_DATABASE'] ?? null;
        if (($cfg['CAM_STAGING_DATABASE'] ?? null) !== $name
            || !is_string($production) || !preg_match('/\A[a-zA-Z0-9_]+\z/', $production)
            || strcasecmp($production, $name) === 0
            || !in_array($host, ['localhost', '127.0.0.1'], true)
            || empty($cfg['DB_USER'])) {
            throw new LogicException('Specifica il nome esatto dello staging e quello distinto della produzione nel file privato. Solo connessioni MariaDB locali.');
        }
        if ($apply && ($cfg['CAM_STAGING_MAINTENANCE_CONFIRMED'] ?? false) !== true) {
            throw new LogicException('Conferma manutenzione e backup verificato dello staging nel file privato.');
        }
    } elseif ($host !== 'localhost') {
        throw new LogicException('Usa il nome esatto della copia MariaDB su localhost.');
    }
    if ($host === '127.0.0.1') {
        $port = filter_var($cfg['DB_PORT'] ?? 3306, FILTER_VALIDATE_INT, ['options'=>['min_range'=>1,'max_range'=>65535]]);
        if ($port === false) {
            throw new LogicException('Porta MariaDB non valida.');
        }
        $dsn = "mysql:host=127.0.0.1;port=$port;dbname=$name;charset=utf8mb4";
    } else {
        $socket = $cfg['DB_SOCKET'] ?? ini_get('pdo_mysql.default_socket');
        if (!is_string($socket) || !preg_match('~\A/[^;\r\n]+\z~', $socket)) {
            throw new LogicException('Specifica il percorso assoluto del socket MariaDB.');
        }
        $dsn = "mysql:unix_socket=$socket;dbname=$name;charset=utf8mb4";
    }
    $pdo = new PDO($dsn, $cfg['DB_USER'] ?? '', $cfg['DB_PASS'] ?? '', [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::MYSQL_ATTR_MULTI_STATEMENTS => true,
    ]);
    if ($pdo->query('SELECT DATABASE()')->fetchColumn() !== $name
        || !str_contains((string)$pdo->query('SELECT VERSION()')->fetchColumn(), 'MariaDB')) {
        throw new LogicException('Database selezionato o motore non compatibile.');
    }
    if ($staging) {
        verifyStagingPrivileges($pdo, $name);
    } elseif ((int)$pdo->query('SELECT @@skip_networking')->fetchColumn() !== 1) {
        throw new LogicException('È richiesta una copia MariaDB isolata e avviata senza rete.');
    }

    if ($mode === '--diagnose-staging') {
        $stage = 'diagnostica staging (sola lettura)';
        echo json_encode(camStagingDiagnostics($pdo), JSON_THROW_ON_ERROR|JSON_PRETTY_PRINT)."\n";
        exit(0);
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
    if ($apply && $pdo->query(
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
    if (!$apply) {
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

    // The classification may explicitly normalize a legacy false-custom flag.
    // Never mark an unreviewed item global, and never convert a custom flag to official.
    $expectedItemFlags = [];
    $normalizedItems = 0;
    foreach ($pdo->query('SELECT id,is_custom FROM items') as $item) {
        $entry = $manifest['items'][$item['id']];
        $isCampaign = $entry['scope'] === 'campaign';
        $original = (int)$item['is_custom'];
        if (!in_array($original, [0,1], true)
            || (!$isCampaign && $original !== 0)
            || ($isCampaign && $original !== 1 && ($entry['normalizeCustomFlag'] ?? false) !== true)) {
            throw new LogicException('La classificazione modificherebbe il flag originale di uno strumento senza riconciliazione esplicita.');
        }
        $expectedItemFlags[(string)$item['id']] = $isCampaign ? 1 : 0;
        if ($original !== $expectedItemFlags[(string)$item['id']]) {
            $normalizedItems++;
        }
    }
    $stage = 'preflight integrita legacy';
    $blockers = array_filter(camLegacyBlockers($pdo));
    if ($blockers) {
        throw new LogicException('Riferimenti legacy da riconciliare: '.json_encode($blockers, JSON_THROW_ON_ERROR));
    }
    $stage = 'impronte iniziali';
    $columns = legacyContentColumns($pdo);
    if ($normalizedItems > 0) {
        // Only the reviewed is_custom metadata can change; all other columns
        // and every final item flag are checked separately.
        $columns['items'] = array_values(array_diff($columns['items'], ['is_custom']));
    }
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
    $actualItemFlags = [];
    foreach ($pdo->query('SELECT id,is_custom FROM items') as $item) {
        $actualItemFlags[(string)$item['id']] = (int)$item['is_custom'];
    }
    ksort($expectedItemFlags);
    ksort($actualItemFlags);
    if ($expectedItemFlags !== $actualItemFlags) {
        throw new LogicException('Flag degli strumenti diversi dalla classificazione approvata.');
    }
    if (legacyContentDigest($pdo,$columns)!==$before || array_filter(pokelar_cam_scope_review($pdo))) {
        throw new LogicException('Le impronte dei contenuti o i riferimenti CAM non coincidono.');
    }
    echo "Flag strumenti riconciliati esplicitamente: $normalizedItems.\n";
    echo "Migrazione della copia completata. Enciclopedie, PG, PNG, Pokémon, inventario e Archive verificati.\n";
} catch (Throwable $failure) {
    // Do not expose SQL statements, values, stack arguments or credentials.
    $detail = ' ['.get_class($failure).' '.basename($failure->getFile()).':'.$failure->getLine().']';
    if ($failure instanceof PDOException) {
        $state = (string)$failure->getCode();
        if (preg_match('/\\A[A-Z0-9]{5}\\z/', $state)) {
            $detail .= ' SQLSTATE='.$state;
        }
        $driverCode = $failure->errorInfo[1] ?? null;
        if (is_int($driverCode) || (is_string($driverCode) && ctype_digit($driverCode))) {
            $detail .= ' MariaDB='.$driverCode;
        }
    } elseif ($failure instanceof LogicException || (
        $failure instanceof RuntimeException &&
        basename($failure->getFile()) === 'campaign_backfill.php' &&
        in_array($failure->getMessage(), [
            'CAM-C requires exactly the legacy campaign root',
            'Missing CAM platform marker',
            'Unknown legacy role/status',
            'Unresolved legacy trainer reference',
            'Active legacy account assigned to archived or non-PG trainer',
            'Invalid or stale private classification entry',
            'Official classification conflicts with legacy custom flag; reconcile explicitly',
            'Unknown manifest table',
            'Required CAM root missing',
            'Unexpected root scope or legacy writer after staging',
            'Unexpected module settings before legacy staging',
            'Unexpected membership inventory',
            'Legacy membership changed after staging',
            'Malformed private manifest entry',
            'Unexpected preclassified mixed row',
            'Unclassified row created after staging',
            'Invalid stored mixed scope',
            'Invalid stored item namespace',
            'Existing classification cannot be reassigned',
            'Private manifest references missing row',
        ], true)
    )) {
        $detail .= ' '.$failure->getMessage();
    }
    fwrite(STDERR,"Migrazione interrotta durante $stage.$detail Riparti da una copia integra se sono state applicate modifiche.\n");
    exit(1);
}
