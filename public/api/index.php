<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/schema_migrator.php';
require_once __DIR__ . '/media_routes.php';
require_once __DIR__ . '/db_ops.php';
require_once __DIR__ . '/admin_routes.php';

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
            $schemaReady = true;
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
    $bootstrap = pokelar_fetch_master_bootstrap($pdo, $user['role'] === 'master', $trainerId);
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

    $pdo->beginTransaction();
    try {
        if (!empty($body['installedSlots']) && is_array($body['installedSlots'])) {
            $pdo->prepare('UPDATE trainer_modules SET equipped_slot = NULL WHERE trainer_id = ?')->execute([$trainerId]);
            $defCheck = $pdo->prepare('INSERT IGNORE INTO module_definitions (module_id, display_name) VALUES (?, ?)');
            $updSlot = $pdo->prepare(
                'INSERT INTO trainer_modules (trainer_id, module_id, is_unlocked, level, equipped_slot)
                 VALUES (?, ?, 1, 1, ?)
                 ON DUPLICATE KEY UPDATE equipped_slot = VALUES(equipped_slot)'
            );
            foreach ($body['installedSlots'] as $idx => $modRaw) {
                $slotNum = $idx + 1;
                if ($slotNum >= 1 && $slotNum <= 3 && is_string($modRaw) && trim($modRaw) !== '') {
                    $modId = strtoupper(trim($modRaw));
                    if ($modId === 'NERO') {
                        $modId = 'ROCKET';
                    }
                    $defCheck->execute([$modId, 'Modulo ' . $modId]);
                    $updSlot->execute([$trainerId, $modId, $slotNum]);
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

    $pdo->prepare(
        'UPDATE trainer_pokemon SET
           hp_current = ?, will_current = ?, status_condition = ?,
           hunger_percent = ?, happiness_percent = ?,
           held_item_name = ?, held_inventory_id = ?, notes = ?
         WHERE id = ? AND trainer_id = ?'
    )->execute([
        array_key_exists('hpCurrent', $b) ? max(0, (int) $b['hpCurrent']) : (int) $row['hp_current'],
        array_key_exists('willCurrent', $b) ? max(0, (int) $b['willCurrent']) : (int) $row['will_current'],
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
    if ($user['trainer_id'] === null) {
        pokelar_json(404, ['ok' => false, 'error' => 'Nessun allenatore collegato.']);
    }
    $tid = (int) $user['trainer_id'];
    $b = pokelar_read_json_body();
    $speciesId = isset($b['speciesId']) ? (int) $b['speciesId'] : pokelar_resolve_species_id($pdo, $b['dexNumber'] ?? null, $b['name'] ?? null);
    if (!$speciesId) {
        pokelar_json(400, ['ok' => false, 'error' => 'Specie Pokédex non identificata.']);
    }
    $pdo->prepare(
        'INSERT INTO trainer_pokedex (trainer_id, species_id, seen, caught, notes)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE seen = VALUES(seen), caught = VALUES(caught), notes = COALESCE(VALUES(notes), notes)'
    )->execute([
        $tid, $speciesId,
        !empty($b['seen']) ? 1 : 0,
        !empty($b['caught']) ? 1 : 0,
        isset($b['notes']) ? (string) $b['notes'] : null,
    ]);
    pokelar_json(200, ['ok' => true]);
}

// POST /api/dex/scan
if ($method === 'POST' && $route === '/dex/scan') {
    $user = pokelar_require_auth($pdo, $cfg);
    $tid = $user['trainer_id'] !== null ? (int) $user['trainer_id'] : null;
    $b = pokelar_read_json_body();
    $pokemonName = trim((string) ($b['pokemonName'] ?? ''));
    if ($pokemonName === '') {
        pokelar_json(400, ['ok' => false, 'error' => 'Nome specie da scansionare mancante.']);
    }
    $speciesId = pokelar_resolve_species_id($pdo, $b['dexNumber'] ?? null, $pokemonName);
    $dexLevel = max(1, min(3, (int) ($b['dexLevelUsed'] ?? 1)));

    $pdo->prepare(
        'INSERT INTO dex_scan_logs (trainer_id, species_id, pokemon_name, dex_number, dex_level_used, scanned_by_email)
         VALUES (?, ?, ?, ?, ?, ?)'
    )->execute([$tid, $speciesId, $pokemonName, $b['dexNumber'] ?? null, $dexLevel, $user['email']]);

    if ($tid !== null && $speciesId !== null) {
        $pdo->prepare(
            'INSERT INTO trainer_pokedex (trainer_id, species_id, seen, caught)
             VALUES (?, ?, 1, 0)
             ON DUPLICATE KEY UPDATE seen = 1'
        )->execute([$tid, $speciesId]);
    }
    pokelar_json(200, ['ok' => true, 'speciesId' => $speciesId]);
}

// GET / POST /api/com/messages
if ($route === '/com/messages') {
    $user = pokelar_require_auth($pdo, $cfg);
    if ($method === 'GET') {
        $channel = trim((string) ($_GET['channel'] ?? ''));
        if ($channel !== '') {
            $st = $pdo->prepare('SELECT * FROM com_messages WHERE channel = ? ORDER BY id ASC LIMIT 200');
            $st->execute([$channel]);
            $rows = $st->fetchAll();
        } else {
            $rows = $pdo->query('SELECT * FROM com_messages ORDER BY id DESC LIMIT 120')->fetchAll();
            $rows = array_reverse($rows);
        }
        pokelar_json(200, ['ok' => true, 'messages' => $rows]);
    }
    if ($method === 'POST') {
        $b = pokelar_read_json_body();
        $channel = trim((string) ($b['channel'] ?? 'RADIO-SILPH'));
        $msg = trim((string) ($b['message'] ?? ''));
        if ($msg === '') {
            pokelar_json(400, ['ok' => false, 'error' => 'Messaggio vuoto.']);
        }
        $senderName = trim((string) ($b['senderName'] ?? $user['display_name'] ?? $user['email']));
        $senderTrainerId = $user['trainer_id'] !== null ? (int) $user['trainer_id'] : null;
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
        pokelar_json(201, ['ok' => true, 'id' => (int) $pdo->lastInsertId()]);
    }
}

// GET /api/archive/my & POST /api/archive/{id}/copy
if ($method === 'GET' && $route === '/archive/my') {
    $user = pokelar_require_auth($pdo, $cfg);
    $tid = $user['trainer_id'] !== null ? (int) $user['trainer_id'] : 0;
    $st = $pdo->prepare(
        'SELECT DISTINCT ad.*, t.name AS owner_name
         FROM archive_documents ad
         LEFT JOIN trainers t ON t.id = ad.owner_trainer_id
         LEFT JOIN archive_document_assignments ada ON ada.document_id = ad.id AND ada.trainer_id = ?
         WHERE ad.owner_trainer_id = ? OR ada.trainer_id = ? OR (? = \'master\')
         ORDER BY ad.id DESC'
    );
    $st->execute([$tid, $tid, $tid, $user['role']]);
    $docs = array_map(static fn(array $r) use ($user): array => [
        'id' => (int) $r['id'],
        'ownerTrainerId' => $r['owner_trainer_id'] !== null ? (int) $r['owner_trainer_id'] : null,
        'ownerName' => $r['owner_name'] ?: null,
        'title' => (string) $r['title'],
        'category' => (string) $r['category'],
        'folderLabel' => $r['folder_label'] ?: null,
        'contentType' => $r['content_type'] ?: null,
        'contentText' => $r['content_text'] ?: null,
        'externalUrl' => $r['external_url'] ?: null,
        'fileUrl' => !empty($r['storage_path']) ? ('/api/media/archive/' . $r['id']) : ($r['external_url'] ?: null),
        'originalFilename' => $r['original_filename'] ?: null,
        'fileSizeBytes' => $r['file_size_bytes'] !== null ? (int) $r['file_size_bytes'] : null,
        'copiedFromDocId' => $r['copied_from_doc_id'] !== null ? (int) $r['copied_from_doc_id'] : null,
        'masterNotes' => $user['role'] === 'master' ? ($r['master_notes'] ?: null) : null,
        'createdAt' => (string) $r['created_at'],
    ], $st->fetchAll());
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
    if ($user['role'] !== 'master') {
        $chkAssign = $pdo->prepare('SELECT 1 FROM archive_document_assignments WHERE document_id = ? AND trainer_id = ? LIMIT 1');
        $chkAssign->execute([$srcId, $callerTid]);
        $isAssigned = $chkAssign->fetchColumn() !== false;
        if ((int) ($src['owner_trainer_id'] ?? 0) !== $callerTid && !$isAssigned) {
            pokelar_json(403, ['ok' => false, 'error' => 'Non hai accesso a questo documento ARCHIVE.']);
        }
    }

    $targetTid = isset($body['recipientTrainerId']) && is_numeric($body['recipientTrainerId'])
        ? (int) $body['recipientTrainerId']
        : $callerTid;
    if ($targetTid <= 0) {
        pokelar_json(400, ['ok' => false, 'error' => 'Nessun allenatore destinatario valido per salvare la copia in ARCHIVE.']);
    }

    $chkTr = $pdo->prepare('SELECT id FROM trainers WHERE id = ? AND is_archived = 0 LIMIT 1');
    $chkTr->execute([$targetTid]);
    if ($chkTr->fetchColumn() === false) {
        pokelar_json(404, ['ok' => false, 'error' => 'Allenatore destinatario non trovato.']);
    }

    $customTitle = trim((string) ($body['customTitle'] ?? ''));
    $finalTitle = $customTitle !== '' ? $customTitle : ($src['title'] . ' (Copia)');

    $ins = $pdo->prepare(
        'INSERT INTO archive_documents (owner_trainer_id, title, category, folder_label, content_type, content_text, external_url, storage_path, original_filename, file_size_bytes, copied_from_doc_id, created_by_email)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    $ins->execute([
        $targetTid, $finalTitle, $src['category'], $src['folder_label'], $src['content_type'],
        $src['content_text'], $src['external_url'], $src['storage_path'], $src['original_filename'],
        $src['file_size_bytes'], $srcId, $user['email'],
    ]);
    pokelar_json(201, ['ok' => true, 'id' => (int) $pdo->lastInsertId()]);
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
        $q = $pdo->prepare('SELECT * FROM location_loot WHERE id = ? FOR UPDATE');
        $q->execute([$lootId]);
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

// POST /api/warehouse/adjust (aggiorna scorta Magazzino Silph atomicamente + storico)
if ($method === 'POST' && $route === '/warehouse/adjust') {
    $user = pokelar_require_auth($pdo, $cfg);
    $body = pokelar_read_json_body();
    $itemName = trim((string) ($body['itemName'] ?? ''));
    $delta = (int) ($body['delta'] ?? 0);
    if ($itemName === '' || $delta === 0) {
        pokelar_json(400, ['ok' => false, 'error' => 'Parametri articolo o delta mancanti.']);
    }

    $slug = pokelar_slug($itemName, 'wh', 0);
    $stmt = $pdo->prepare('SELECT id, stock_qty FROM warehouse_items WHERE slug = ? OR LOWER(item_name) = LOWER(?) LIMIT 1');
    $stmt->execute([$slug, $itemName]);
    $row = $stmt->fetch();

    if (!$row && $delta > 0) {
        $ins = $pdo->prepare('INSERT INTO warehouse_items (slug, item_name, category, stock_qty) VALUES (?, ?, ?, ?)');
        $ins->execute([$slug, $itemName, 'Oggetti Restituiti', $delta]);
        $whId = (int) $pdo->lastInsertId();
        $pdo->prepare('INSERT INTO warehouse_movements (warehouse_item_id, item_name, trainer_id, delta_qty, reason, actor_email) VALUES (?, ?, ?, ?, ?, ?)')
            ->execute([$whId, $itemName, $user['trainer_id'], $delta, (string) ($body['reason'] ?? 'Restituzione'), $user['email']]);
        pokelar_json(200, ['ok' => true, 'itemName' => $itemName, 'stockQty' => $delta]);
    }
    if (!$row) {
        pokelar_json(404, ['ok' => false, 'error' => 'Articolo non trovato nel Magazzino Silph DB.']);
    }
    if ($delta < 0 && ((int) $row['stock_qty'] + $delta) < 0) {
        pokelar_json(409, ['ok' => false, 'error' => 'Scorta insufficiente in Magazzino per questa richiesta.']);
    }

    $newQty = max(0, (int) $row['stock_qty'] + $delta);
    $pdo->prepare('UPDATE warehouse_items SET stock_qty = ? WHERE id = ?')->execute([$newQty, $row['id']]);
    $pdo->prepare('INSERT INTO warehouse_movements (warehouse_item_id, item_name, trainer_id, delta_qty, reason, actor_email) VALUES (?, ?, ?, ?, ?, ?)')
        ->execute([$row['id'], $itemName, $user['trainer_id'], $delta, (string) ($body['reason'] ?? 'Prelievo/Restituzione'), $user['email']]);
    pokelar_json(200, ['ok' => true, 'itemName' => $itemName, 'stockQty' => $newQty]);
}

// POST /api/mensa/purchase
if ($method === 'POST' && $route === '/mensa/purchase') {
    $user = pokelar_require_auth($pdo, $cfg);
    if ($user['trainer_id'] === null) {
        pokelar_json(400, ['ok' => false, 'error' => 'Nessun allenatore collegato per ordinare in Mensa.']);
    }
    $tid = (int) $user['trainer_id'];
    $b = pokelar_read_json_body();
    $itemName = trim((string) ($b['itemName'] ?? ''));
    $qty = max(1, (int) ($b['quantity'] ?? 1));
    if ($itemName === '') {
        pokelar_json(400, ['ok' => false, 'error' => 'Voce mensa mancante.']);
    }
    $q = $pdo->prepare('SELECT * FROM mensa_items WHERE (id = ? OR LOWER(item_name) = LOWER(?)) AND available = 1 LIMIT 1');
    $q->execute([(int) ($b['mensaItemId'] ?? 0), $itemName]);
    $item = $q->fetch();
    $unitPrice = $item && preg_match('/(\d+)/', (string) ($item['price'] ?? '0'), $pm) ? (int) $pm[1] : 0;
    $totalPrice = $unitPrice * $qty;

    $pdo->beginTransaction();
    try {
        if ($totalPrice > 0) {
            $trQ = $pdo->prepare('SELECT pokedollars FROM trainers WHERE id = ? FOR UPDATE');
            $trQ->execute([$tid]);
            $pd = (int) $trQ->fetchColumn();
            if ($pd < $totalPrice) {
                $pdo->rollBack();
                pokelar_json(409, ['ok' => false, 'error' => 'Pokédollari insufficienti per questo acquisto in Mensa.']);
            }
            $pdo->prepare('UPDATE trainers SET pokedollars = pokedollars - ? WHERE id = ?')->execute([$totalPrice, $tid]);
        }
        if ($item && $item['stock_qty'] !== null) {
            $newStock = max(0, (int) $item['stock_qty'] - $qty);
            $pdo->prepare('UPDATE mensa_items SET stock_qty = ? WHERE id = ?')->execute([$newStock, $item['id']]);
        }
        $pdo->prepare(
            'INSERT INTO mensa_transactions (mensa_item_id, item_name, trainer_id, quantity, unit_price, total_price, actor_email)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        )->execute([$item['id'] ?? null, $itemName, $tid, $qty, $unitPrice, $totalPrice, $user['email']]);
        $pdo->commit();
        pokelar_json(200, ['ok' => true, 'totalPrice' => $totalPrice]);
    } catch (Throwable $e) {
        $pdo->rollBack();
        pokelar_json(500, ['ok' => false, 'error' => $e->getMessage()]);
    }
}

pokelar_json(404, ['ok' => false, 'error' => 'Endpoint API non trovato: ' . $route]);
