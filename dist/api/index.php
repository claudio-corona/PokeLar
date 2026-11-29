<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/schema_migrator.php';
require_once __DIR__ . '/media_routes.php';
require_once __DIR__ . '/db_ops.php';
require_once __DIR__ . '/admin_routes.php';
require_once __DIR__ . '/progression.php';
require_once __DIR__ . '/type_effectiveness.php';
require_once __DIR__ . '/battle_routes.php';

set_exception_handler(static function (Throwable $error): void {
    error_log($error->__toString());
    pokelar_json(500, ['ok' => false, 'error' => 'Operazione MariaDB non completata.']);
});

$cfg = pokelar_load_config();
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

if ($method === 'OPTIONS') {
    pokelar_json(204, []);
}

$requestPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$apiPos = strpos($requestPath, '/api/');
$route = $apiPos !== false ? substr($requestPath, $apiPos + 4) : $requestPath;
$route = '/' . ltrim($route, '/');

// GET /api/health
if ($method === 'GET' && $route === '/health') {
    $dbConnected = false;
    $schemaReady = false;
    $counts = [];
    $dataMode = 'db_only';
    $migrationCompletedAt = null;
    $errorMsg = null;

    try {
        $pdo = pokelar_get_pdo($cfg);
        $dbConnected = true;

        $check = $pdo->query("SHOW TABLES LIKE 'campaign_config'")->fetchColumn();
        if ($check !== false) {
            $schemaReady = pokelar_col_exists($pdo, 'pokemon_species', 'catalog_form_key')
                && pokelar_col_exists($pdo, 'archive_documents', 'visibility')
                && pokelar_table_exists($pdo, 'archive_folders')
                && pokelar_table_exists($pdo, 'media_assets');
            if (!$schemaReady) {
                $errorMsg = 'Schema da aggiornare con 01_upgrade_database.sql.';
            }
            $cRow = $pdo->query("SELECT data_mode, migration_completed_at FROM campaign_config WHERE id = 'master' LIMIT 1")->fetch();
            if ($cRow) {
                $dataMode = (string) $cRow['data_mode'];
                $migrationCompletedAt = $cRow['migration_completed_at'];
            }
            foreach (['pokemon_species', 'items', 'warehouse_items', 'mensa_items', 'moves', 'abilities', 'master_module_responses', 'trainers', 'app_users'] as $tbl) {
                $counts[$tbl] = (int) $pdo->query("SELECT COUNT(*) FROM `{$tbl}`")->fetchColumn();
            }
        }
    } catch (Throwable $e) {
        $errorMsg = $e->getMessage();
    }

    pokelar_json(200, [
        'ok' => true,
        'backend' => 'cloudways-php',
        'dbConnected' => $dbConnected,
        'schemaReady' => $schemaReady,
        'dataMode' => $dataMode,
        'migrationCompletedAt' => $migrationCompletedAt,
        'counts' => $counts,
        'error' => $errorMsg,
    ]);
}

// Tutte le rotte successive richiedono DB pronto
try {
    $pdo = pokelar_get_pdo($cfg);
    pokelar_ensure_schema_upgraded($pdo);
} catch (Throwable $e) {
    pokelar_json(503, [
        'ok' => false,
        'error' => 'Database MariaDB non raggiungibile: ' . $e->getMessage(),
    ]);
}

// Rotte Media (/api/media/asset/{id}, /api/media/archive/{docId}, /api/player/screensaver-upload)
if (pokelar_handle_media_routes($pdo, $cfg, $method, $route)) {
    exit;
}

// POST /api/auth/google — verifica Google Access Token ed emette sessione server firmata (con coda pending per sconosciuti)
if ($method === 'POST' && $route === '/auth/google') {
    $body = pokelar_read_json_body();
    $accessToken = trim((string) ($body['accessToken'] ?? ''));
    if ($accessToken === '') {
        pokelar_json(400, ['ok' => false, 'code' => 'MISSING_TOKEN', 'error' => 'Token Google mancante.']);
    }

    $tokenInfoRes = pokelar_http_get_json('https://oauth2.googleapis.com/tokeninfo?access_token=' . urlencode($accessToken));
    if ($tokenInfoRes['status'] !== 200 || !is_array($tokenInfoRes['data'])) {
        pokelar_json(401, ['ok' => false, 'code' => 'INVALID_GOOGLE_TOKEN', 'error' => 'Token Google non valido o scaduto.']);
    }
    $tokenInfo = $tokenInfoRes['data'];
    $aud = (string) ($tokenInfo['aud'] ?? $tokenInfo['azp'] ?? '');
    $allowedClientIds = array_values(array_filter(array_map('trim', explode(',', (string) $cfg['GOOGLE_OAUTH_CLIENT_ID']))));
    if (!empty($allowedClientIds) && $aud !== '' && !in_array($aud, $allowedClientIds, true)) {
        pokelar_json(401, ['ok' => false, 'code' => 'INVALID_CLIENT_ID', 'error' => 'Client ID OAuth non autorizzato per questo server.']);
    }

    $userInfoRes = pokelar_http_get_json('https://www.googleapis.com/oauth2/v3/userinfo', $accessToken);
    $profile = is_array($userInfoRes['data']) ? $userInfoRes['data'] : $tokenInfo;

    $email = strtolower(trim((string) ($profile['email'] ?? $tokenInfo['email'] ?? '')));
    $emailVerified = filter_var($profile['email_verified'] ?? $tokenInfo['email_verified'] ?? false, FILTER_VALIDATE_BOOLEAN);
    $sub = trim((string) ($profile['sub'] ?? $tokenInfo['sub'] ?? ''));
    $displayName = trim((string) ($profile['name'] ?? $email));
    $avatarUrl = trim((string) ($profile['picture'] ?? ''));

    if ($email === '' || !$emailVerified) {
        pokelar_json(401, ['ok' => false, 'code' => 'UNVERIFIED_EMAIL', 'error' => 'Account Google privo di email verificata.']);
    }

    $isMaster = in_array($email, $cfg['MASTER_EMAILS'], true);

    $existingStmt = $pdo->prepare('SELECT id, role, status, trainer_id, access_note FROM app_users WHERE email = ? LIMIT 1');
    $existingStmt->execute([$email]);
    $existing = $existingStmt->fetch();

    if ($existing) {
        $role = $isMaster ? 'master' : (string) $existing['role'];
        $status = $isMaster ? 'active' : (string) ($existing['status'] ?? 'active');

        $upd = $pdo->prepare(
            'UPDATE app_users SET google_sub = COALESCE(NULLIF(?, \'\'), google_sub), display_name = ?, avatar_url = ?, role = ?, status = ?, last_login_at = NOW() WHERE id = ?'
        );
        $upd->execute([$sub, $displayName, $avatarUrl !== '' ? $avatarUrl : null, $role, $status, $existing['id']]);
        $userId = (int) $existing['id'];
        $trainerId = $existing['trainer_id'] !== null ? (int) $existing['trainer_id'] : null;
    } else {
        $role = $isMaster ? 'master' : 'trainer';
        $status = $isMaster ? 'active' : 'pending';
        $ins = $pdo->prepare(
            'INSERT INTO app_users (google_sub, email, display_name, avatar_url, role, status, last_login_at) VALUES (?, ?, ?, ?, ?, ?, NOW())'
        );
        $ins->execute([$sub !== '' ? $sub : null, $email, $displayName, $avatarUrl !== '' ? $avatarUrl : null, $role, $status]);
        $userId = (int) $pdo->lastInsertId();
        $trainerId = null;

        if ($status === 'pending') {
            pokelar_log_operation($pdo, ['id' => $userId, 'email' => $email, 'role' => $role], 'account_pending_request', 'app_users', (string) $userId, [
                'displayName' => $displayName,
            ]);
        }
    }

    if ($status === 'pending') {
        pokelar_json(403, [
            'ok' => false,
            'code' => 'ACCOUNT_PENDING',
            'error' => 'Account registrato in coda di attesa. Il Game Master deve approvare l\'accesso e collegare un profilo TRNR.',
            'email' => $email,
            'displayName' => $displayName,
        ]);
    }
    if ($status === 'disabled' || $status === 'revoked') {
        pokelar_json(403, [
            'ok' => false,
            'code' => $status === 'revoked' ? 'ACCOUNT_REVOKED' : 'ACCOUNT_DISABLED',
            'error' => 'Accesso revocato o disabilitato dal Game Master.',
            'email' => $email,
        ]);
    }

    $sessionToken = pokelar_sign_session($cfg, [
        'uid' => $userId,
        'email' => $email,
        'role' => $role,
    ]);

    $trainerBundle = $trainerId !== null
        ? pokelar_fetch_trainer_bundle($pdo, $trainerId, $role === 'master')
        : null;

    pokelar_json(200, [
        'ok' => true,
        'sessionToken' => $sessionToken,
        'user' => [
            'uid' => $sub !== '' ? $sub : ('db-user-' . $userId),
            'dbId' => $userId,
            'email' => $email,
            'displayName' => $displayName,
            'photoURL' => $avatarUrl !== '' ? $avatarUrl : null,
            'emailVerified' => true,
            'role' => $role,
            'status' => $status,
            'trainerId' => $trainerId,
        ],
        'trainer' => $trainerBundle,
    ]);
}

// GET /api/auth/me
if ($method === 'GET' && $route === '/auth/me') {
    $user = pokelar_require_auth($pdo, $cfg);
    $trainerId = $user['trainer_id'] !== null ? (int) $user['trainer_id'] : null;
    pokelar_json(200, [
        'ok' => true,
        'user' => [
            'uid' => $user['google_sub'] ?: ('db-user-' . $user['id']),
            'dbId' => (int) $user['id'],
            'email' => (string) $user['email'],
            'displayName' => $user['display_name'],
            'photoURL' => $user['avatar_url'],
            'emailVerified' => true,
            'role' => (string) $user['role'],
            'status' => (string) ($user['status'] ?? 'active'),
            'trainerId' => $trainerId,
        ],
        'trainer' => $trainerId !== null
            ? pokelar_fetch_trainer_bundle($pdo, $trainerId, $user['role'] === 'master')
            : null,
    ]);
}

pokelar_handle_progression($pdo, $cfg, $method, $route);
pokelar_handle_battle_dex($pdo, $cfg, $method, $route);
pokelar_handle_battle($pdo, $cfg, $method, $route);

// Console Master Routes (/api/admin/*)
if (str_starts_with($route, '/admin/')) {
    $admin = pokelar_require_master($pdo, $cfg);
    if (pokelar_handle_admin_routes($pdo, $cfg, $admin, $method, $route)) {
        exit;
    }
}

// GET /api/master/bootstrap
if ($method === 'GET' && $route === '/master/bootstrap') {
    $user = pokelar_require_auth($pdo, $cfg);
    $trainerId = $user['trainer_id'] !== null ? (int) $user['trainer_id'] : null;
    pokelar_json(200, array_merge(
        ['ok' => true],
        pokelar_fetch_master_bootstrap($pdo, $user['role'] === 'master', $trainerId)
    ));
}

// GET /api/master/modules/{id}
if ($method === 'GET' && preg_match('#^/master/modules/([A-Za-z0-9_-]+)$#', $route, $m)) {
    $user = pokelar_require_auth($pdo, $cfg);
    $trainerId = $user['trainer_id'] !== null ? (int) $user['trainer_id'] : null;
    $modId = strtoupper($m[1]);
    $bootstrap = pokelar_fetch_master_bootstrap($pdo, $modId !== 'DEX' && $user['role'] === 'master', $trainerId, false);
    if ($modId === 'DEX') {
        pokelar_json(200, [
            'ok' => true,
            'moduleId' => 'DEX',
            'dexTarget' => $bootstrap['dexTarget'],
            'lastUpdated' => $bootstrap['dexTarget']['lastUpdated'] ?? '',
        ]);
    }
    $modData = $bootstrap['moduleResponses'][$modId] ?? ['tiers' => [], 'lastUpdated' => ''];
    pokelar_json(200, [
        'ok' => true,
        'moduleId' => $modId,
        'tiers' => $modData['tiers'],
        'lastUpdated' => $modData['lastUpdated'],
    ]);
}

// GET /api/trainers/me
if ($method === 'GET' && $route === '/trainers/me') {
    $user = pokelar_require_auth($pdo, $cfg);
    if ($user['trainer_id'] === null) {
        pokelar_json(200, ['ok' => true, 'trainer' => null]);
    }
    $bundle = pokelar_fetch_trainer_bundle($pdo, (int) $user['trainer_id'], $user['role'] === 'master');
    pokelar_json(200, ['ok' => true, 'trainer' => $bundle]);
}

// GET /api/trainers/peers (directory pubblica sicura per COM — senza master_notes)
if ($method === 'GET' && $route === '/trainers/peers') {
    pokelar_require_auth($pdo, $cfg);
    $rows = $pdo->query(
        'SELECT id, trnr_code, name, trainer_type, rank_label, image_url
         FROM trainers
         WHERE is_archived = 0
         ORDER BY trainer_type ASC, name ASC'
    )->fetchAll();
    $peers = array_map(static fn(array $r): array => [
        'id' => (int) $r['id'],
        'trnrCode' => (string) $r['trnr_code'],
        'name' => (string) $r['name'],
        'trainerType' => (string) $r['trainer_type'],
        'rank' => $r['rank_label'] ?: null,
        'imageUrl' => $r['image_url'] ?: null,
    ], $rows);
    pokelar_json(200, ['ok' => true, 'peers' => $peers]);
}

// POST /api/trainers/me/sync (salva stato slot/borsa/hp/porygon/screensaver del TRNR loggato)
if ($method === 'POST' && $route === '/trainers/me/sync') {
    $user = pokelar_require_auth($pdo, $cfg);
    $body = pokelar_read_json_body();
    $trainerId = $user['trainer_id'] !== null ? (int) $user['trainer_id'] : null;

    if ($trainerId === null) {
        pokelar_json(404, ['ok' => false, 'error' => 'Nessun profilo TRNR associato a questo account Google.']);
    }

    if (array_key_exists('expectedTrainerId', $body) && (int) $body['expectedTrainerId'] !== $trainerId) {
        pokelar_json(409, ['ok' => false, 'error' => 'L’allenatore collegato è cambiato. Aggiorna la Borsa e riprova.']);
    }

    $pdo->beginTransaction();
    try {
        if (!empty($body['installedSlots']) && is_array($body['installedSlots'])) {
            $pdo->prepare('UPDATE trainer_modules SET equipped_slot = NULL WHERE trainer_id = ?')->execute([$trainerId]);
            $updSlot = $pdo->prepare(
                'UPDATE trainer_modules tm JOIN module_definitions md ON md.module_id = tm.module_id
                 SET tm.equipped_slot = ? WHERE tm.trainer_id = ? AND tm.module_id = ? AND tm.is_unlocked = 1 AND md.is_enabled = 1'
            );
            foreach ($body['installedSlots'] as $idx => $modRaw) {
                $slotNum = $idx + 1;
                if ($slotNum >= 1 && $slotNum <= 3 && is_string($modRaw) && trim($modRaw) !== '') {
                    $modId = strtoupper(trim($modRaw));
                    if ($modId === 'NERO') {
                        $modId = 'ROCKET';
                    }
                    $updSlot->execute([$slotNum, $trainerId, $modId]);
                }
            }
        }

        if (isset($body['borsaItems']) && is_array($body['borsaItems'])) {
            pokelar_sync_trainer_inventory($pdo, $trainerId, $body['borsaItems']);
        }

        if (isset($body['trainerStatus']) && is_array($body['trainerStatus'])) {
            pokelar_sync_trainer_vitals($pdo, $trainerId, $body['trainerStatus']);
        }

        if (array_key_exists('porygonInsideIds', $body) && is_array($body['porygonInsideIds'])) {
            $pdo->prepare('UPDATE trainers SET porygon_state_json = ? WHERE id = ?')
                ->execute([pokelar_json_encode_nullable($body['porygonInsideIds']), $trainerId]);
        }

        if (array_key_exists('screensaverUrl', $body)) {
            $pdo->prepare('UPDATE trainers SET screensaver_url = ? WHERE id = ?')
                ->execute([$body['screensaverUrl'] ?: null, $trainerId]);
        }

        $pdo->commit();
        pokelar_json(200, ['ok' => true, 'trainerId' => $trainerId]);
    } catch (Throwable $e) {
        $pdo->rollBack();
        pokelar_json(500, ['ok' => false, 'error' => 'Errore salvataggio TRNR: ' . $e->getMessage()]);
    }
}

// PATCH /api/trainers/me/vitals
if ($method === 'PATCH' && $route === '/trainers/me/vitals') {
    $user = pokelar_require_auth($pdo, $cfg);
    if ($user['trainer_id'] === null) {
        pokelar_json(404, ['ok' => false, 'error' => 'Nessun allenatore collegato.']);
    }
    $tid = (int) $user['trainer_id'];
    $b = pokelar_read_json_body();
    pokelar_sync_trainer_vitals($pdo, $tid, $b);
    if (array_key_exists('porygonInsideIds', $b) && is_array($b['porygonInsideIds'])) {
        $pdo->prepare('UPDATE trainers SET porygon_state_json = ? WHERE id = ?')
            ->execute([pokelar_json_encode_nullable($b['porygonInsideIds']), $tid]);
    }
    if (array_key_exists('publicNotes', $b)) {
        $pdo->prepare('UPDATE trainers SET public_notes = ? WHERE id = ?')
            ->execute([$b['publicNotes'] ?: null, $tid]);
    }
    pokelar_json(200, ['ok' => true]);
}

// PATCH /api/trainers/me/pokemon/{id}/vitals
if ($method === 'PATCH' && preg_match('#^/trainers/me/pokemon/(\d+)/vitals$#', $route, $m)) {
    $user = pokelar_require_auth($pdo, $cfg);
    if ($user['trainer_id'] === null) {
        pokelar_json(404, ['ok' => false, 'error' => 'Nessun allenatore collegato.']);
    }
    $tid = (int) $user['trainer_id'];
    $tpId = (int) $m[1];
    $b = pokelar_read_json_body();

    $chk = $pdo->prepare('SELECT * FROM trainer_pokemon WHERE id = ? AND trainer_id = ? LIMIT 1');
    $chk->execute([$tpId, $tid]);
    $row = $chk->fetch();
    if (!$row) {
        pokelar_json(404, ['ok' => false, 'error' => 'Pokémon non trovato nella tua squadra.']);
    }

    $species = pokelar_progression_species($pdo, isset($row['species_id']) ? (int) $row['species_id'] : null);
    $derived = pokelar_pokemon_derived($row, $species, pokelar_defense_mode($pdo));
    $pdo->prepare(
        'UPDATE trainer_pokemon SET
           hp_current = ?, will_current = ?, status_condition = ?,
           hunger_percent = ?, happiness_percent = ?,
           held_item_name = ?, held_inventory_id = ?, notes = ?
         WHERE id = ? AND trainer_id = ?'
    )->execute([
        array_key_exists('hpCurrent', $b) ? max(0, min($derived['maxHp'] ?? (int) $row['hp_max'], (int) $b['hpCurrent'])) : (int) $row['hp_current'],
        array_key_exists('willCurrent', $b) ? max(0, min($derived['maxWill'] ?? (int) $row['will_max'], (int) $b['willCurrent'])) : (int) $row['will_current'],
        array_key_exists('statusCondition', $b) ? (string) $b['statusCondition'] : (string) $row['status_condition'],
        array_key_exists('hungerPercent', $b) ? ($b['hungerPercent'] !== null ? max(0, min(100, (int) $b['hungerPercent'])) : null) : $row['hunger_percent'],
        array_key_exists('happinessPercent', $b) ? ($b['happinessPercent'] !== null ? max(0, min(100, (int) $b['happinessPercent'])) : null) : $row['happiness_percent'],
        array_key_exists('heldItemName', $b) ? ($b['heldItemName'] ?: null) : $row['held_item_name'],
        array_key_exists('heldInventoryId', $b) ? (is_numeric($b['heldInventoryId']) ? (int) $b['heldInventoryId'] : null) : $row['held_inventory_id'],
        array_key_exists('notes', $b) ? ($b['notes'] ?: null) : $row['notes'],
        $tpId,
        $tid,
    ]);
    pokelar_json(200, ['ok' => true]);
}

// POST /api/trainers/me/pokemon/{id}/transfer (sposta Pokémon Squadra <-> Box/Riserva)
if ($method === 'POST' && preg_match('#^/trainers/me/pokemon/(\d+)/transfer$#', $route, $m)) {
    $user = pokelar_require_auth($pdo, $cfg);
    if ($user['trainer_id'] === null) {
        pokelar_json(404, ['ok' => false, 'error' => 'Nessun allenatore collegato.']);
    }
    $tid = (int) $user['trainer_id'];
    $tpId = (int) $m[1];
    $b = pokelar_read_json_body();
    $isReserve = !empty($b['isReserve']) ? 1 : 0;

    if ($isReserve === 0) {
        $cntQ = $pdo->prepare('SELECT COUNT(*) FROM trainer_pokemon WHERE trainer_id = ? AND is_reserve = 0 AND id <> ?');
        $cntQ->execute([$tid, $tpId]);
        $activeCount = (int) $cntQ->fetchColumn();
        if ($activeCount >= 6) {
            pokelar_json(400, ['ok' => false, 'error' => 'Squadra piena (max 6 Pokémon attivi). Sposta prima un membro nel Box.']);
        }
    }

    $maxSlotQ = $pdo->prepare('SELECT COALESCE(MAX(slot_number), 0) + 1 FROM trainer_pokemon WHERE trainer_id = ? AND is_reserve = ?');
    $maxSlotQ->execute([$tid, $isReserve]);
    $nextSlot = isset($b['slotNumber']) && (int) $b['slotNumber'] > 0 ? (int) $b['slotNumber'] : (int) $maxSlotQ->fetchColumn();

    $pdo->prepare('UPDATE trainer_pokemon SET is_reserve = ?, slot_number = ? WHERE id = ? AND trainer_id = ?')
        ->execute([$isReserve, $nextSlot, $tpId, $tid]);
    pokelar_json(200, ['ok' => true, 'trainer' => pokelar_fetch_trainer_bundle($pdo, $tid, $user['role'] === 'master')]);
}

if ($method === 'GET' && preg_match('#^/trainers/peers/(\d+)/slots$#', $route, $match)) {
    pokelar_require_auth($pdo, $cfg);
    $query = $pdo->prepare("SELECT slot_number FROM trainer_pokemon p JOIN trainers t ON t.id = p.trainer_id
        WHERE t.id = ? AND t.trainer_type = 'PG' AND t.is_archived = 0 AND p.is_reserve = 0");
    $query->execute([(int) $match[1]]);
    pokelar_json(200, ['ok' => true, 'available' => array_values(array_diff(range(1, 12), array_map('intval', $query->fetchAll(PDO::FETCH_COLUMN))))]);
}

if ($method === 'POST' && preg_match('#^/trainers/me/pokemon/(\d+)/gift$#', $route, $match)) {
    $user = pokelar_require_auth($pdo, $cfg);
    $body = pokelar_read_json_body();
    $source = (int) ($user['trainer_id'] ?? 0);
    $target = (int) ($body['targetTrainerId'] ?? 0);
    $slot = (int) ($body['slotNumber'] ?? 0);
    if (!$source || !$target || $source === $target || $slot < 1 || $slot > 12) {
        pokelar_json(400, ['ok' => false, 'error' => 'Destinatario o slot non valido.']);
    }
    $pdo->beginTransaction();
    try {
        pokelar_lock_trainer_inventory($pdo, min($source, $target));
        pokelar_lock_trainer_inventory($pdo, max($source, $target));
        $recipient = $pdo->prepare("SELECT id FROM trainers WHERE id = ? AND trainer_type = 'PG' AND is_archived = 0");
        $recipient->execute([$target]);
        $occupied = $pdo->prepare('SELECT 1 FROM trainer_pokemon WHERE trainer_id = ? AND is_reserve = 0 AND slot_number = ?');
        $occupied->execute([$target, $slot]);
        if (!$recipient->fetchColumn() || $occupied->fetchColumn()) {
            $pdo->rollBack();
            pokelar_json(409, ['ok' => false, 'error' => 'Allenatore o slot non disponibile.']);
        }
        $update = $pdo->prepare(
            'UPDATE trainer_pokemon SET trainer_id = ?, slot_number = ?, is_reserve = 0, held_item_id = NULL,
                held_item_name = NULL, held_inventory_id = NULL WHERE id = ? AND trainer_id = ?'
        );
        $update->execute([$target, $slot, (int) $match[1], $source]);
        if ($update->rowCount() !== 1) {
            $pdo->rollBack();
            pokelar_json(404, ['ok' => false, 'error' => 'Pokémon non trovato nella tua squadra.']);
        }
        $pdo->commit();
        pokelar_log_operation($pdo, $user, 'transfer_pokemon', 'trainer_pokemon', $match[1], ['targetTrainerId' => $target]);
        pokelar_json(200, ['ok' => true]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
}

// POST /api/trainers/me/inventory/adjust
if ($method === 'POST' && $route === '/trainers/me/inventory/adjust') {
    $user = pokelar_require_auth($pdo, $cfg);
    if ($user['trainer_id'] === null) {
        pokelar_json(404, ['ok' => false, 'error' => 'Nessun allenatore collegato.']);
    }
    $tid = (int) $user['trainer_id'];
    $b = pokelar_read_json_body();
    $action = (string) ($b['action'] ?? 'upsert');

    if ($action === 'delete' && !empty($b['dbId'])) {
        $pdo->prepare('DELETE FROM trainer_inventory WHERE id = ? AND trainer_id = ?')->execute([(int) $b['dbId'], $tid]);
        pokelar_json(200, ['ok' => true]);
    }
    if (!empty($b['dbId'])) {
        $invId = (int) $b['dbId'];
        $pdo->prepare(
            'UPDATE trainer_inventory SET quantity = ?, used_count = ?, units_json = ?, section = COALESCE(?, section) WHERE id = ? AND trainer_id = ?'
        )->execute([
            max(0, (int) ($b['quantity'] ?? 1)),
            max(0, (int) ($b['usedCount'] ?? 0)),
            pokelar_json_encode_nullable($b['units'] ?? null),
            isset($b['section']) ? strtoupper((string) $b['section']) : null,
            $invId,
            $tid,
        ]);
        pokelar_json(200, ['ok' => true]);
    }
    $name = trim((string) ($b['name'] ?? ''));
    if ($name === '') {
        pokelar_json(400, ['ok' => false, 'error' => 'Nome strumento mancante.']);
    }
    $sec = strtoupper((string) ($b['section'] ?? 'BORSA'));
    if (!in_array($sec, ['BORSA', 'HEALING', 'TASCA'], true)) {
        $sec = 'BORSA';
    }
    $maxSlot = $pdo->prepare('SELECT COALESCE(MAX(slot_index), 0) + 1 FROM trainer_inventory WHERE trainer_id = ? AND section = ?');
    $maxSlot->execute([$tid, $sec]);
    $slotIdx = (int) $maxSlot->fetchColumn();
    $pdo->prepare(
        'INSERT INTO trainer_inventory (trainer_id, section, slot_index, item_name, category, description, quantity, max_uses, used_count, units_json, image_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )->execute([
        $tid, $sec, $slotIdx, $name,
        (string) ($b['category'] ?? 'Strumento Base'),
        (string) ($b['description'] ?? ''),
        max(1, (int) ($b['quantity'] ?? 1)),
        isset($b['maxUses']) ? (int) $b['maxUses'] : null,
        (int) ($b['usedCount'] ?? 0),
        pokelar_json_encode_nullable($b['units'] ?? null),
        $b['imageUrl'] ?? null,
    ]);
    pokelar_json(201, ['ok' => true, 'dbId' => (int) $pdo->lastInsertId()]);
}

// POST /api/trainers/me/pokedex
if ($method === 'POST' && $route === '/trainers/me/pokedex') {
    $user = pokelar_require_auth($pdo, $cfg);
    $tid = (int) ($user['trainer_id'] ?? 0);
    if ($tid <= 0) {
        pokelar_json(409, ['ok' => false, 'error' => 'Collega un allenatore per salvare il Pokédex.']);
    }
    $b = pokelar_read_json_body();
    $speciesId = pokelar_requested_dex_species($pdo, $b, $b['name'] ?? null);
    if ($speciesId === null) {
        pokelar_json(404, ['ok' => false, 'error' => 'Specie Pokédex non trovata.']);
    }
    $field = $b['field'] ?? null;
    if ($field !== null && (!in_array($field, ['seen', 'caught'], true) || !is_bool($b['value'] ?? null))) {
        pokelar_json(400, ['ok' => false, 'error' => 'Stato Pokédex non valido.']);
    }
    if ($field === null && (!is_bool($b['seen'] ?? null) || !is_bool($b['caught'] ?? null))) {
        pokelar_json(400, ['ok' => false, 'error' => 'Stato Pokédex non valido.']);
    }

    $pdo->beginTransaction();
    try {
        $seen = $field !== null ? (int) $b['value'] : (int) ($b['seen'] || $b['caught']);
        $caught = $field === 'seen' ? 0 : ($field === 'caught' ? (int) $b['value'] : (int) $b['caught']);
        $update = match ($field) {
            'seen' => 'seen = GREATEST(VALUES(seen), caught)',
            'caught' => 'seen = GREATEST(VALUES(caught), seen), caught = VALUES(caught)',
            default => 'seen = VALUES(seen), caught = VALUES(caught), notes = COALESCE(VALUES(notes), notes)',
        };
        $pdo->prepare(
            "INSERT INTO trainer_pokedex (trainer_id, species_id, seen, caught, notes)
             VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE $update"
        )->execute([$tid, $speciesId, $seen, $caught, $b['notes'] ?? null]);
        $entry = pokelar_pokedex_entry($pdo, $tid, $speciesId);
        $pdo->commit();
        pokelar_json(200, ['ok' => true, 'trainerId' => $tid, 'entry' => $entry]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
}

// POST /api/dex/scan
if ($method === 'POST' && $route === '/dex/scan') {
    $user = pokelar_require_auth($pdo, $cfg);
    $tid = $user['trainer_id'] !== null ? (int) $user['trainer_id'] : null;
    $b = pokelar_read_json_body();
    if (pokelar_equipped_module_level($pdo, $tid, 'DEX') === 0) {
        pokelar_json(403, ['ok' => false, 'error' => 'Equipaggia il modulo DEX per scansionare.']);
    }
    $target = pokelar_fetch_master_bootstrap($pdo, false, $tid, false)['dexTarget'];
    if (!$target) {
        pokelar_json(409, ['ok' => false, 'error' => 'Nessun bersaglio impostato dal Master.']);
    }
    $pokemonName = $target['pokemonName'];
    $dexNumber = $target['dexNumber'];
    $dexLevel = $target['authorizedDexLevel'];
    $speciesId = $target['speciesId'];
    if (($b['pokemonName'] ?? $pokemonName) !== $pokemonName || ($b['speciesId'] ?? $speciesId) !== $speciesId) {
        pokelar_json(409, ['ok' => false, 'error' => 'Il bersaglio è cambiato. Avvia una nuova scansione.']);
    }

    $pdo->beginTransaction();
    try {
        $pdo->prepare(
            'INSERT INTO dex_scan_logs (trainer_id, species_id, pokemon_name, dex_number, dex_level_used, scanned_by_email)
             VALUES (?, ?, ?, ?, ?, ?)'
        )->execute([$tid, $speciesId, $pokemonName, $dexNumber, $dexLevel, $user['email']]);

        $entry = null;
        if ($tid !== null && $speciesId !== null) {
            $pdo->prepare(
                'INSERT INTO trainer_pokedex (trainer_id, species_id, seen, caught)
                 VALUES (?, ?, 1, 0) ON DUPLICATE KEY UPDATE seen = 1'
            )->execute([$tid, $speciesId]);
            $entry = pokelar_pokedex_entry($pdo, $tid, $speciesId);
        }
        $pdo->commit();
        pokelar_json(200, ['ok' => true, 'speciesId' => $speciesId, 'trainerId' => $tid, 'entry' => $entry, 'dexTarget' => $target]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
}

// GET / POST /api/com/messages
if ($route === '/com/messages') {
    $user = pokelar_require_auth($pdo, $cfg);
    if ($method === 'GET') {
        $channel = trim((string) ($_GET['channel'] ?? ''));
        $trainerId = (int) ($user['trainer_id'] ?? 0);
        $st = $pdo->prepare(
            "SELECT * FROM com_messages
             WHERE (? = '' OR channel = ?) AND
                (recipient_trainer_id IS NULL OR ? = 'master' OR recipient_trainer_id = ? OR sender_trainer_id = ?)
             ORDER BY id DESC LIMIT 120"
        );
        $st->execute([$channel, $channel, $user['role'], $trainerId, $trainerId]);
        $rows = array_reverse($st->fetchAll());
        pokelar_json(200, ['ok' => true, 'messages' => $rows]);
    }
    if ($method === 'POST') {
        $b = pokelar_read_json_body();
        $channel = trim((string) ($b['channel'] ?? 'RADIO-SILPH'));
        $msg = trim((string) ($b['message'] ?? ''));
        if ($msg === '') {
            pokelar_json(400, ['ok' => false, 'error' => 'Messaggio vuoto.']);
        }
        $senderName = (string) ($user['display_name'] ?: 'Allenatore');
        $senderTrainerId = $user['trainer_id'] !== null ? (int) $user['trainer_id'] : null;
        if ($senderTrainerId === null && $user['role'] !== 'master') {
            pokelar_json(403, ['ok' => false, 'error' => 'Nessun allenatore collegato.']);
        }
        $recipientTrainerId = isset($b['recipientTrainerId']) && is_numeric($b['recipientTrainerId']) ? (int) $b['recipientTrainerId'] : null;
        $isBroadcast = ($user['role'] === 'master' && !empty($b['isMasterBroadcast'])) ? 1 : 0;

        $pdo->prepare(
            'INSERT INTO com_messages (channel, sender_trainer_id, recipient_trainer_id, sender_name, message, is_master_broadcast)
             VALUES (?, ?, ?, ?, ?, ?)'
        )->execute([$channel, $senderTrainerId, $recipientTrainerId, $senderName, $msg, $isBroadcast]);
        pokelar_json(201, ['ok' => true, 'id' => (int) $pdo->lastInsertId()]);
    }
}

// GET / POST /api/dice/logs
if ($route === '/dice/logs') {
    $user = pokelar_require_auth($pdo, $cfg);
    $tid = $user['trainer_id'] !== null ? (int) $user['trainer_id'] : null;
    if ($method === 'GET') {
        $st = $pdo->prepare(
            'SELECT * FROM dice_roll_logs
             WHERE (? = \'master\' OR trainer_id = ? OR user_email = ?)
             ORDER BY id DESC LIMIT 50'
        );
        $st->execute([$user['role'], $tid ?? 0, $user['email']]);
        pokelar_json(200, ['ok' => true, 'logs' => $st->fetchAll()]);
    }
    if ($method === 'POST') {
        $b = pokelar_read_json_body();
        $pdo->prepare(
            'INSERT INTO dice_roll_logs (trainer_id, user_email, module_id, action_name, dice_count, results_json, successes, outcome)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([
            $tid,
            $user['email'],
            isset($b['moduleId']) ? strtoupper((string) $b['moduleId']) : null,
            substr((string) ($b['actionName'] ?? 'Tiro D6'), 0, 190),
            max(1, (int) ($b['diceCount'] ?? 1)),
            json_encode($b['results'] ?? []),
            max(0, (int) ($b['successes'] ?? 0)),
            isset($b['outcome']) ? (string) $b['outcome'] : null,
        ]);
        $id = (int) $pdo->lastInsertId();
        if (pokelar_table_exists($pdo,'battle_encounters')) pokelar_battle_log_module_roll($pdo,$user,$b,$id);
        pokelar_json(201, ['ok' => true, 'id' => $id]);
    }
}

// GET /api/archive/my & POST /api/archive/{id}/copy
if ($method === 'GET' && $route === '/archive/my') {
    $user = pokelar_require_auth($pdo, $cfg);
    $tid = $user['trainer_id'] !== null ? (int) $user['trainer_id'] : 0;
    $st = $pdo->prepare(
        "SELECT ad.*, t.name AS owner_name,
                (? = 'master' OR ad.owner_trainer_id = ? OR
                    COALESCE((SELECT ada.can_copy FROM archive_document_assignments ada
                              WHERE ada.document_id = ad.id AND ada.trainer_id = ?), ad.visibility = 'campaign')) AS can_share
         FROM archive_documents ad
         LEFT JOIN trainers t ON t.id = ad.owner_trainer_id
         WHERE ? = 'master' OR (? > 0 AND (
           ad.visibility = 'campaign' OR ad.owner_trainer_id = ? OR EXISTS (
             SELECT 1 FROM archive_document_assignments ada WHERE ada.document_id = ad.id AND ada.trainer_id = ?
           )
         ))
         ORDER BY ad.id DESC"
    );
    $st->execute([$user['role'], $tid, $tid, $user['role'], $tid, $tid, $tid]);
    $docs = array_map(
        static fn(array $row): array => pokelar_archive_document_payload($row, $user['role'] === 'master'),
        $st->fetchAll()
    );
    pokelar_json(200, ['ok' => true, 'documents' => $docs]);
}

if ($method === 'POST' && preg_match('#^/archive/(\d+)/copy$#', $route, $m)) {
    $user = pokelar_require_auth($pdo, $cfg);
    $body = pokelar_read_json_body();
    $srcId = (int) $m[1];
    $st = $pdo->prepare('SELECT * FROM archive_documents WHERE id = ? LIMIT 1');
    $st->execute([$srcId]);
    $src = $st->fetch();
    if (!$src) {
        pokelar_json(404, ['ok' => false, 'error' => 'Documento sorgente non trovato.']);
    }

    $callerTid = $user['trainer_id'] !== null ? (int) $user['trainer_id'] : 0;
    if (!pokelar_can_access_archive($pdo, $user, $src, true)) {
        pokelar_json(403, ['ok' => false, 'error' => 'Copia del documento ARCHIVE non autorizzata.']);
    }

    $targetTid = (int) ($body['recipientTrainerId'] ?? 0);
    if ($targetTid <= 0 || $callerTid === $targetTid) {
        pokelar_json(400, ['ok' => false, 'error' => 'Seleziona un altro allenatore.']);
    }
    $chkTr = $pdo->prepare('SELECT id FROM trainers WHERE id = ? AND is_archived = 0 LIMIT 1');
    $chkTr->execute([$targetTid]);
    if ($chkTr->fetchColumn() === false) {
        pokelar_json(404, ['ok' => false, 'error' => 'Allenatore destinatario non trovato.']);
    }
    $assign = $pdo->prepare(
        'INSERT INTO archive_document_assignments (document_id, trainer_id, can_copy) VALUES (?, ?, 0)
         ON DUPLICATE KEY UPDATE document_id = VALUES(document_id)'
    );
    $assign->execute([$srcId, $targetTid]);
    pokelar_json(200, ['ok' => true, 'id' => $srcId]);
}

if (in_array($method, ['GET', 'POST'], true) && $route === '/rocket/terminal') {
    $user = pokelar_require_auth($pdo, $cfg);
    $trainerId = (int) ($user['trainer_id'] ?? 0);
    $accessSql = "SELECT 1 FROM trainer_modules tm JOIN trainers t ON t.id = tm.trainer_id
         JOIN module_definitions md ON md.module_id = 'ROCKET' AND md.is_enabled = 1
         WHERE tm.trainer_id = ? AND t.is_archived = 0 AND tm.module_id IN ('ROCKET', 'NERO') AND tm.is_unlocked = 1 LIMIT 1";
    $access = $pdo->prepare($accessSql);
    $access->execute([$trainerId]);
    if (!$access->fetchColumn()) {
        pokelar_json(403, ['ok' => false, 'error' => 'Il Modulo Nero non è disponibile per questo allenatore.']);
    }
    if ($method === 'GET') {
        $folder = pokelar_rocket_folder($pdo);
        $query = $pdo->prepare(
            "SELECT ad.id, ad.title, ad.category,
                    (ada.trainer_id IS NOT NULL OR COALESCE(ad.owner_trainer_id = ?, 0)) AS available
             FROM archive_documents ad
             LEFT JOIN archive_document_assignments ada ON ada.document_id = ad.id AND ada.trainer_id = ?
             WHERE ad.folder_label = ? ORDER BY ad.title, ad.id"
        );
        $query->execute([$trainerId, $trainerId, $folder]);
        $documents = array_map(static fn(array $row): array => [
            'id' => (int) $row['id'], 'title' => $row['title'], 'category' => $row['category'], 'available' => (bool) $row['available'],
        ], $query->fetchAll());
        pokelar_json(200, ['ok' => true, 'folder' => $folder, 'documents' => $documents]);
    }
    $body = pokelar_read_json_body();
    $ids = $body['documentIds'] ?? [];
    if (!is_array($ids) || !$ids || count($ids) > 1000 || array_filter($ids, static fn($id): bool => !is_int($id) || $id < 1)) {
        pokelar_json(400, ['ok' => false, 'error' => 'Seleziona documenti validi.']);
    }
    $ids = array_values(array_unique($ids));
    $pdo->beginTransaction();
    try {
        $folder = pokelar_rocket_folder($pdo, true);
        $lockedAccess = $pdo->prepare($accessSql . ' LOCK IN SHARE MODE');
        $lockedAccess->execute([$trainerId]);
        if (!$lockedAccess->fetchColumn()) {
            $pdo->rollBack();
            pokelar_json(403, ['ok' => false, 'error' => 'Il Modulo Nero non è disponibile per questo allenatore.']);
        }
        if ($folder === null || $folder !== ($body['folder'] ?? null)) {
            $pdo->rollBack();
            pokelar_json(409, ['ok' => false, 'error' => 'Il terminale è cambiato. Scansiona il PC di nuovo.']);
        }
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $query = $pdo->prepare("SELECT id FROM archive_documents WHERE folder_label = ? AND id IN ($placeholders) ORDER BY id FOR UPDATE");
        $query->execute([$folder, ...$ids]);
        if (count($query->fetchAll(PDO::FETCH_COLUMN)) !== count($ids)) {
            $pdo->rollBack();
            pokelar_json(404, ['ok' => false, 'error' => 'Uno o più documenti non sono disponibili nel terminale selezionato.']);
        }
        $assign = $pdo->prepare(
            "INSERT INTO archive_document_assignments (document_id, trainer_id, can_copy)
             SELECT id, ?, 0 FROM archive_documents WHERE id IN ($placeholders)
             ON DUPLICATE KEY UPDATE document_id = VALUES(document_id)"
        );
        $assign->execute([$trainerId, ...$ids]);
        pokelar_log_operation($pdo, $user, 'rocket_archive_access', 'archive_folders', $folder, ['documentIds' => $ids]);
        $pdo->commit();
        pokelar_json(200, ['ok' => true, 'documentIds' => $ids]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
}

// GET /api/locations/published & POST /api/locations/loot/{lootId}/collect
if ($method === 'GET' && $route === '/locations/published') {
    $user = pokelar_require_auth($pdo, $cfg);
    $sql = $user['role'] === 'master'
        ? 'SELECT * FROM locations ORDER BY sort_order ASC, id DESC'
        : 'SELECT * FROM locations WHERE is_published = 1 AND is_secret = 0 ORDER BY sort_order ASC, id DESC';
    $locs = $pdo->query($sql)->fetchAll();
    $lootQ = $pdo->prepare('SELECT id, item_id, item_name, quantity, rarity, notes, is_collected FROM location_loot WHERE location_id = ? ORDER BY id ASC');
    foreach ($locs as &$l) {
        $lootQ->execute([$l['id']]);
        $l['loot'] = $lootQ->fetchAll();
    }
    pokelar_json(200, ['ok' => true, 'locations' => $locs]);
}

if ($method === 'POST' && preg_match('#^/locations/loot/(\d+)/collect$#', $route, $m)) {
    $user = pokelar_require_auth($pdo, $cfg);
    if ($user['trainer_id'] === null) {
        pokelar_json(400, ['ok' => false, 'error' => 'Nessun allenatore collegato per raccogliere l\'oggetto.']);
    }
    $tid = (int) $user['trainer_id'];
    $lootId = (int) $m[1];

    $pdo->beginTransaction();
    try {
        pokelar_lock_trainer_inventory($pdo, $tid);
        $q = $pdo->prepare(
            "SELECT ll.* FROM location_loot ll JOIN locations l ON l.id = ll.location_id
             WHERE ll.id = ? AND (? = 'master' OR (l.is_published = 1 AND l.is_secret = 0)) FOR UPDATE"
        );
        $q->execute([$lootId, $user['role']]);
        $loot = $q->fetch();
        if (!$loot || !empty($loot['is_collected'])) {
            $pdo->rollBack();
            pokelar_json(409, ['ok' => false, 'error' => 'Oggetto già raccolto o non disponibile.']);
        }
        $pdo->prepare('UPDATE location_loot SET is_collected = 1, collected_by_trainer_id = ?, collected_at = NOW() WHERE id = ?')
            ->execute([$tid, $lootId]);

        $maxSlot = $pdo->prepare('SELECT COALESCE(MAX(slot_index), 0) + 1 FROM trainer_inventory WHERE trainer_id = ? AND section = \'BORSA\'');
        $maxSlot->execute([$tid]);
        $slotIdx = (int) $maxSlot->fetchColumn();
        $pdo->prepare(
            'INSERT INTO trainer_inventory (trainer_id, item_id, section, slot_index, item_name, category, description, quantity)
             VALUES (?, ?, \'BORSA\', ?, ?, \'Oggetto Raccolto\', ?, ?)'
        )->execute([$tid, $loot['item_id'], $slotIdx, $loot['item_name'], $loot['notes'] ?? 'Raccolto sul campo', max(1, (int) $loot['quantity'])]);

        $pdo->commit();
        pokelar_log_operation($pdo, $user, 'collect_loot', 'location_loot', (string) $lootId, ['trainerId' => $tid, 'itemName' => $loot['item_name']]);
        pokelar_json(200, ['ok' => true, 'itemName' => $loot['item_name']]);
    } catch (Throwable $e) {
        $pdo->rollBack();
        pokelar_json(500, ['ok' => false, 'error' => $e->getMessage()]);
    }
}

if ($method === 'POST' && preg_match('#^/(trainers/me|admin/trainers/(\d+))/inventory/(\d+)/pocket$#', $route, $match)) {
    $user = $match[2] === '' ? pokelar_require_auth($pdo, $cfg) : $admin;
    $trainerId = (int) ($match[2] === '' ? ($user['trainer_id'] ?? 0) : $match[2]);
    $body = pokelar_read_json_body();
    $section = $body['section'] ?? '';
    $quantity = filter_var($body['quantity'] ?? null, FILTER_VALIDATE_INT);
    if ($trainerId <= 0 || $quantity === false || $quantity < 1 || !in_array($section, ['BORSA', 'TASCA'], true)) {
        pokelar_json(400, ['ok' => false, 'error' => 'Destinazione o quantità non valida.']);
    }

    $pdo->beginTransaction();
    try {
        pokelar_lock_trainer_inventory($pdo, $trainerId);
        $get = $pdo->prepare(
            'SELECT ti.*, COALESCE(i.is_stackable, 1) AS is_stackable
             FROM trainer_inventory ti LEFT JOIN items i ON i.id = ti.item_id
             WHERE ti.id = ? AND ti.trainer_id = ? FOR UPDATE'
        );
        $get->execute([(int) $match[3], $trainerId]);
        $item = $get->fetch();
        if (!$item || $quantity > (int) $item['quantity'] || $item['section'] === $section || $item['section'] === 'HEALING') {
            $pdo->rollBack();
            pokelar_json(409, ['ok' => false, 'error' => 'Disponibilità in Borsa insufficiente o sezione già aggiornata.']);
        }
        if (!$item['is_stackable'] && $quantity > 1) {
            $pdo->rollBack();
            pokelar_json(409, ['ok' => false, 'error' => 'Trasferisci una sola unità alla volta per gli strumenti non impilabili.']);
        }

        $slot = $pdo->prepare('SELECT COALESCE(MAX(slot_index), 0) + 1 FROM trainer_inventory WHERE trainer_id = ? AND section = ?');
        $slot->execute([$trainerId, $section]);
        $nextSlot = (int) $slot->fetchColumn();
        $remaining = (int) $item['quantity'] - $quantity;
        if ($remaining === 0) {
            // Keep the same ID so an equipped item remains linked to its Pokémon.
            $pdo->prepare('UPDATE trainer_inventory SET section = ?, slot_index = ? WHERE id = ?')
                ->execute([$section, $nextSlot, $item['id']]);
        } else {
            $units = pokelar_json_decode_array($item['units_json']);
            $selected = array_splice($units, 0, $quantity);
            // A legacy row without per-unit bookkeeping tracks use on the first unit.
            $countUses = static fn(array $part): int => array_sum(array_map(static fn(array $unit): int => (int) ($unit['usedCount'] ?? 0), $part));
            $movedUsed = $selected ? $countUses($selected) : (int) $item['used_count'];
            $remainingUsed = $countUses($units);
            $reindex = static function (array $part): array {
                foreach ($part as $index => &$unit) {
                    $unit['unitIndex'] = $index + 1;
                }
                return $part;
            };
            $pdo->prepare(
                'INSERT INTO trainer_inventory
                 (trainer_id, item_id, section, slot_index, item_name, category, description, quantity, max_uses, used_count, units_json, image_url)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )->execute([
                $trainerId, $item['item_id'], $section, $nextSlot, $item['item_name'], $item['category'], $item['description'],
                $quantity, $item['max_uses'], $movedUsed, pokelar_json_encode_nullable($selected ? $reindex($selected) : null), $item['image_url'],
            ]);
            $pdo->prepare('UPDATE trainer_inventory SET quantity = ?, used_count = ?, units_json = ? WHERE id = ?')
                ->execute([$remaining, $remainingUsed, pokelar_json_encode_nullable($units ? $reindex($units) : null), $item['id']]);
        }
        pokelar_log_operation($pdo, $user, 'transfer_inventory_section', 'trainer_inventory', (string) $item['id'],
            ['trainerId' => $trainerId, 'quantity' => $quantity, 'from' => $item['section'], 'to' => $section]);
        $inventory = pokelar_fetch_trainer_inventory($pdo, $trainerId);
        $pdo->commit();
        pokelar_json(200, ['ok' => true, 'trainerId' => $trainerId, 'items' => $inventory]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
}

if ($method === 'POST' && preg_match('#^/trainers/me/inventory/(\d+)/transfer$#', $route, $match)) {
    $user = pokelar_require_auth($pdo, $cfg);
    $sourceId = (int) ($user['trainer_id'] ?? 0);
    $body = pokelar_read_json_body();
    $targetId = (int) ($body['targetTrainerId'] ?? 0);
    $quantity = (int) ($body['quantity'] ?? 0);
    if ($sourceId <= 0 || $quantity < 1 || $targetId < 0 || $sourceId === $targetId) {
        pokelar_json(400, ['ok' => false, 'error' => 'Trasferimento non valido.']);
    }
    $pdo->beginTransaction();
    try {
        if ($targetId > 0) {
            pokelar_lock_trainer_inventory($pdo, min($sourceId, $targetId));
            pokelar_lock_trainer_inventory($pdo, max($sourceId, $targetId));
            $target = $pdo->prepare('SELECT id FROM trainers WHERE id = ? AND trainer_type = \'PG\' AND is_archived = 0');
            $target->execute([$targetId]);
            if (!$target->fetchColumn()) {
                $pdo->rollBack();
                pokelar_json(404, ['ok' => false, 'error' => 'Allenatore destinatario non disponibile.']);
            }
        } else {
            pokelar_lock_trainer_inventory($pdo, $sourceId);
        }
        $query = $pdo->prepare('SELECT * FROM trainer_inventory WHERE id = ? AND trainer_id = ? FOR UPDATE');
        $query->execute([(int) $match[1], $sourceId]);
        $item = $query->fetch();
        if (!$item || (int) $item['quantity'] < $quantity) {
            $pdo->rollBack();
            pokelar_json(409, ['ok' => false, 'error' => 'Disponibilità in Borsa insufficiente.']);
        }
        $units = pokelar_json_decode_array($item['units_json']);
        $selected = array_splice($units, 0, $quantity);
        if ($targetId > 0) {
            pokelar_append_inventory($pdo, $targetId, $item, $quantity, $item['section'], $selected ?: null);
        } else {
            if (((int) $item['used_count'] > 0) || array_filter($selected, static fn(array $unit): bool => (int) ($unit['usedCount'] ?? 0) > 0)) {
                $pdo->rollBack();
                pokelar_json(409, ['ok' => false, 'error' => 'Deposita solo unità integre in Magazzino.']);
            }
            $find = $pdo->prepare('SELECT id FROM warehouse_items WHERE item_name = ? LIMIT 1 FOR UPDATE');
            $find->execute([$item['item_name']]);
            $warehouseId = $find->fetchColumn();
            if ($warehouseId === false) {
                $pdo->prepare('INSERT INTO warehouse_items (slug,item_id,item_name,category,description,image_url,stock_qty) VALUES (?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id), stock_qty=stock_qty+VALUES(stock_qty)')
                    ->execute([pokelar_slug($item['item_name']), $item['item_id'], $item['item_name'], $item['category'], $item['description'], $item['image_url'], $quantity]);
                $warehouseId = (int) $pdo->lastInsertId();
            } else {
                $pdo->prepare('UPDATE warehouse_items SET stock_qty = stock_qty + ? WHERE id = ?')->execute([$quantity, $warehouseId]);
            }
            $pdo->prepare('INSERT INTO warehouse_movements (warehouse_item_id,item_name,trainer_id,delta_qty,reason,actor_email) VALUES (?,?,?,?,?,?)')
                ->execute([$warehouseId, $item['item_name'], $sourceId, $quantity, 'Deposito', $user['email']]);
        }

        $remaining = (int) $item['quantity'] - $quantity;
        if ($remaining === 0) {
            $pdo->prepare('UPDATE trainer_pokemon SET held_inventory_id = NULL, held_item_id = NULL, held_item_name = NULL WHERE trainer_id = ? AND held_inventory_id = ?')->execute([$sourceId, $item['id']]);
            $pdo->prepare('DELETE FROM trainer_inventory WHERE id = ?')->execute([$item['id']]);
        } else {
            $pdo->prepare('UPDATE trainer_inventory SET quantity = ?, units_json = ? WHERE id = ?')
                ->execute([$remaining, pokelar_json_encode_nullable($units ?: null), $item['id']]);
        }

        $pdo->commit();
        pokelar_json(200, ['ok' => true]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
}

// Catalog purchases move stock, money, and inventory in a single transaction.
if ($method === 'POST' && in_array($route, ['/warehouse/withdraw', '/mensa/purchase'], true)) {
    $user = pokelar_require_auth($pdo, $cfg);
    $trainerId = (int) ($user['trainer_id'] ?? 0);
    $body = pokelar_read_json_body();
    $name = trim((string) ($body['itemName'] ?? ''));
    $quantity = (int) ($body['quantity'] ?? 1);
    $section = $body['section'] ?? 'BORSA';
    if ($trainerId <= 0 || $name === '' || $quantity < 1 || $quantity > 99 || !in_array($section, ['BORSA', 'TASCA', 'HEALING'], true)) {
        pokelar_json(400, ['ok' => false, 'error' => 'Allenatore, articolo o quantità non validi.']);
    }
    $isMensa = $route === '/mensa/purchase';
    $pdo->beginTransaction();
    try {
        pokelar_lock_trainer_inventory($pdo, $trainerId);
        $query = $pdo->prepare($isMensa
            ? 'SELECT * FROM mensa_items WHERE item_name = ? AND available = 1 LIMIT 1 FOR UPDATE'
            : 'SELECT * FROM warehouse_items WHERE item_name = ? AND is_available = 1 LIMIT 1 FOR UPDATE');
        $query->execute([$name]);
        $item = $query->fetch();
        if (!$item || ($item['stock_qty'] !== null && (int) $item['stock_qty'] < $quantity)) {
            $pdo->rollBack();
            pokelar_json(409, ['ok' => false, 'error' => 'Scorta insufficiente o articolo non disponibile.']);
        }

        $limit = $isMensa ? $item['daily_limit'] : $item['max_limit_per_trainer'];
        if ($limit !== null) {
            $count = $pdo->prepare($isMensa
                ? 'SELECT COALESCE(SUM(quantity), 0) FROM mensa_transactions WHERE mensa_item_id = ? AND trainer_id = ? AND created_at >= CURRENT_DATE'
                : 'SELECT COALESCE(SUM(-delta_qty), 0) FROM warehouse_movements WHERE warehouse_item_id = ? AND trainer_id = ?');
            $count->execute([$item['id'], $trainerId]);
            if ((int) $count->fetchColumn() + $quantity > (int) $limit) {
                $pdo->rollBack();
                pokelar_json(409, ['ok' => false, 'error' => 'Limite per allenatore raggiunto.']);
            }
        }

        $unitPrice = $isMensa ? (int) preg_replace('/[^0-9]/', '', (string) ($item['price'] ?? '')) : 0;
        $total = $unitPrice * $quantity;
        if ($total > 0) {
            $debit = $pdo->prepare('UPDATE trainers SET pokedollars = pokedollars - ? WHERE id = ? AND pokedollars >= ?');
            $debit->execute([$total, $trainerId, $total]);
            if ($debit->rowCount() !== 1) {
                $pdo->rollBack();
                pokelar_json(409, ['ok' => false, 'error' => 'Pokédollari insufficienti.']);
            }
        }
        $stock = $item['stock_qty'] === null ? null : (int) $item['stock_qty'] - $quantity;
        if ($isMensa) {
            $pdo->prepare('UPDATE mensa_items SET stock_qty = ? WHERE id = ?')->execute([$stock, $item['id']]);
            $pdo->prepare('INSERT INTO mensa_transactions (mensa_item_id, item_name, trainer_id, quantity, unit_price, total_price, actor_email) VALUES (?, ?, ?, ?, ?, ?, ?)')
                ->execute([$item['id'], $item['item_name'], $trainerId, $quantity, $unitPrice, $total, $user['email']]);
        } else {
            $pdo->prepare('UPDATE warehouse_items SET stock_qty = ? WHERE id = ?')->execute([$stock, $item['id']]);
            $pdo->prepare('INSERT INTO warehouse_movements (warehouse_item_id, item_name, trainer_id, delta_qty, reason, actor_email) VALUES (?, ?, ?, ?, ?, ?)')
                ->execute([$item['id'], $item['item_name'], $trainerId, -$quantity, 'Prelievo', $user['email']]);
        }
        $catalog = $pdo->prepare('SELECT id, default_max_uses, healing_units FROM items WHERE id = ? OR name = ? ORDER BY id = ? DESC LIMIT 1');
        $catalog->execute([$item['item_id'] ?? 0, $item['item_name'], $item['item_id'] ?? 0]);
        $details = $catalog->fetch() ?: [];
        $item['item_id'] = $details['id'] ?? null;
        $item['max_uses'] = $details['default_max_uses'] ?? $details['healing_units'] ?? null;
        $units = null;
        if ($section === 'HEALING' && (int) $item['max_uses'] > 0) {
            $units = array_map(static fn(int $unit): array => [
                'unitIndex' => $unit, 'maxUses' => (int) $item['max_uses'], 'usedCount' => 0,
            ], range(1, $quantity));
        }
        pokelar_append_inventory($pdo, $trainerId, $item, $quantity, $section, $units);
        $pdo->commit();
        pokelar_json(200, ['ok' => true, 'stockQty' => $stock, 'totalPrice' => $total, 'trainer' => pokelar_fetch_trainer_bundle($pdo, $trainerId)]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
}

pokelar_json(404, ['ok' => false, 'error' => 'Endpoint API non trovato: ' . $route]);
