<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/db_ops.php';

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
    $dataMode = 'hybrid';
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
} catch (Throwable $e) {
    pokelar_json(503, [
        'ok' => false,
        'error' => 'Database MySQL non raggiungibile: ' . $e->getMessage(),
    ]);
}

// POST /api/auth/google — verifica Google Access Token (o ID Token) ed emette sessione server firmata
if ($method === 'POST' && $route === '/auth/google') {
    $body = pokelar_read_json_body();
    $accessToken = trim((string) ($body['accessToken'] ?? ''));
    if ($accessToken === '') {
        pokelar_json(400, ['ok' => false, 'error' => 'Token Google mancante.']);
    }

    // 1. Verifica tokeninfo (audience/clientId) + userinfo ufficiale Google
    $tokenInfoRes = pokelar_http_get_json('https://oauth2.googleapis.com/tokeninfo?access_token=' . urlencode($accessToken));
    if ($tokenInfoRes['status'] !== 200 || !is_array($tokenInfoRes['data'])) {
        pokelar_json(401, ['ok' => false, 'error' => 'Token Google non valido o scaduto.']);
    }
    $tokenInfo = $tokenInfoRes['data'];
    $aud = (string) ($tokenInfo['aud'] ?? $tokenInfo['azp'] ?? '');
    $allowedClientIds = array_values(array_filter(array_map('trim', explode(',', (string) $cfg['GOOGLE_OAUTH_CLIENT_ID']))));
    if (!empty($allowedClientIds) && $aud !== '' && !in_array($aud, $allowedClientIds, true)) {
        pokelar_json(401, ['ok' => false, 'error' => 'Client ID OAuth non autorizzato per questo server.']);
    }

    $userInfoRes = pokelar_http_get_json('https://www.googleapis.com/oauth2/v3/userinfo', $accessToken);
    $profile = is_array($userInfoRes['data']) ? $userInfoRes['data'] : $tokenInfo;

    $email = strtolower(trim((string) ($profile['email'] ?? $tokenInfo['email'] ?? '')));
    $emailVerified = filter_var($profile['email_verified'] ?? $tokenInfo['email_verified'] ?? false, FILTER_VALIDATE_BOOLEAN);
    $sub = trim((string) ($profile['sub'] ?? $tokenInfo['sub'] ?? ''));
    $displayName = trim((string) ($profile['name'] ?? $email));
    $avatarUrl = trim((string) ($profile['picture'] ?? ''));

    if ($email === '' || !$emailVerified) {
        pokelar_json(401, ['ok' => false, 'error' => 'Account Google privo di email verificata.']);
    }

    $isMaster = in_array($email, $cfg['MASTER_EMAILS'], true);

    $existingStmt = $pdo->prepare('SELECT id, role, trainer_id FROM app_users WHERE email = ? LIMIT 1');
    $existingStmt->execute([$email]);
    $existing = $existingStmt->fetch();

    if ($existing) {
        $role = $isMaster ? 'master' : (string) $existing['role'];
        $upd = $pdo->prepare(
            'UPDATE app_users SET google_sub = COALESCE(NULLIF(?, \'\'), google_sub), display_name = ?, avatar_url = ?, role = ?, last_login_at = NOW() WHERE id = ?'
        );
        $upd->execute([$sub, $displayName, $avatarUrl !== '' ? $avatarUrl : null, $role, $existing['id']]);
        $userId = (int) $existing['id'];
        $trainerId = $existing['trainer_id'] !== null ? (int) $existing['trainer_id'] : null;
    } else {
        $role = $isMaster ? 'master' : 'trainer';
        $ins = $pdo->prepare(
            'INSERT INTO app_users (google_sub, email, display_name, avatar_url, role, last_login_at) VALUES (?, ?, ?, ?, ?, NOW())'
        );
        $ins->execute([$sub !== '' ? $sub : null, $email, $displayName, $avatarUrl !== '' ? $avatarUrl : null, $role]);
        $userId = (int) $pdo->lastInsertId();
        $trainerId = null;
    }

    $sessionToken = pokelar_sign_session($cfg, [
        'uid' => $userId,
        'email' => $email,
        'role' => $role,
    ]);

    $trainerBundle = $trainerId !== null ? pokelar_fetch_trainer_bundle($pdo, $trainerId) : null;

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
            'trainerId' => $trainerId,
        ],
        'trainer' => $trainerId !== null ? pokelar_fetch_trainer_bundle($pdo, $trainerId) : null,
    ]);
}

// GET /api/master/bootstrap
if ($method === 'GET' && $route === '/master/bootstrap') {
    pokelar_require_auth($pdo, $cfg);
    pokelar_json(200, array_merge(['ok' => true], pokelar_fetch_master_bootstrap($pdo)));
}

// GET /api/master/modules/{id}
if ($method === 'GET' && preg_match('#^/master/modules/([A-Za-z0-9_-]+)$#', $route, $m)) {
    pokelar_require_auth($pdo, $cfg);
    $modId = strtoupper($m[1]);
    $bootstrap = pokelar_fetch_master_bootstrap($pdo);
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

// POST /api/master/sync (solo Game Master)
if ($method === 'POST' && $route === '/master/sync') {
    $user = pokelar_require_master($pdo, $cfg);
    $body = pokelar_read_json_body();
    $email = (string) $user['email'];

    $pdo->beginTransaction();
    try {
        if (!empty($body['masterSpreadsheetId'])) {
            $st = $pdo->prepare(
                "INSERT INTO campaign_config (id, legacy_master_sheet_id, updated_by_email)
                 VALUES ('master', ?, ?)
                 ON DUPLICATE KEY UPDATE legacy_master_sheet_id = VALUES(legacy_master_sheet_id), updated_by_email = VALUES(updated_by_email)"
            );
            $st->execute([trim((string) $body['masterSpreadsheetId']), $email]);
        }

        if (!empty($body['dataMode']) && in_array($body['dataMode'], ['hybrid', 'db_only'], true)) {
            $st = $pdo->prepare("UPDATE campaign_config SET data_mode = ?, updated_by_email = ? WHERE id = 'master'");
            $st->execute([$body['dataMode'], $email]);
        }

        $tiersSaved = 0;
        if (!empty($body['moduleResponses']) && is_array($body['moduleResponses'])) {
            $tiersSaved = pokelar_upsert_module_responses($pdo, $body['moduleResponses'], $email);
        }

        if (!empty($body['dexTarget']) && is_array($body['dexTarget'])) {
            pokelar_upsert_dex_target($pdo, $body['dexTarget'], $email);
        }

        $encCounts = [];
        if (!empty($body['encyclopedias']) && is_array($body['encyclopedias'])) {
            $encCounts = pokelar_upsert_encyclopedias($pdo, $body['encyclopedias']);
        }

        $pdo->commit();
        pokelar_json(200, [
            'ok' => true,
            'tiersSaved' => $tiersSaved,
            'encyclopediasSaved' => $encCounts,
        ]);
    } catch (Throwable $e) {
        $pdo->rollBack();
        pokelar_json(500, ['ok' => false, 'error' => 'Errore salvataggio Master su MySQL: ' . $e->getMessage()]);
    }
}

// GET /api/trainers/me
if ($method === 'GET' && $route === '/trainers/me') {
    $user = pokelar_require_auth($pdo, $cfg);
    if ($user['trainer_id'] === null) {
        pokelar_json(200, ['ok' => true, 'trainer' => null]);
    }
    $bundle = pokelar_fetch_trainer_bundle($pdo, (int) $user['trainer_id']);
    pokelar_json(200, ['ok' => true, 'trainer' => $bundle]);
}

// POST /api/trainers/me/sync (salva stato slot/borsa/hp/pokedex del TRNR dell'utente loggato)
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

        $pdo->commit();
        pokelar_json(200, ['ok' => true, 'trainerId' => $trainerId]);
    } catch (Throwable $e) {
        $pdo->rollBack();
        pokelar_json(500, ['ok' => false, 'error' => 'Errore salvataggio TRNR: ' . $e->getMessage()]);
    }
}

// POST /api/warehouse/adjust (aggiorna scorta Magazzino Silph atomicamente)
if ($method === 'POST' && $route === '/warehouse/adjust') {
    pokelar_require_auth($pdo, $cfg);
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
        pokelar_json(200, ['ok' => true, 'itemName' => $itemName, 'stockQty' => $delta]);
    }
    if (!$row) {
        pokelar_json(404, ['ok' => false, 'error' => 'Articolo non trovato nel Magazzino Silph DB.']);
    }

    $newQty = max(0, (int) $row['stock_qty'] + $delta);
    $upd = $pdo->prepare('UPDATE warehouse_items SET stock_qty = ? WHERE id = ?');
    $upd->execute([$newQty, $row['id']]);
    pokelar_json(200, ['ok' => true, 'itemName' => $itemName, 'stockQty' => $newQty]);
}

// GET /api/trainers (solo Game Master — elenca tutti i TRNR e gli utenti Google)
if ($method === 'GET' && $route === '/trainers') {
    pokelar_require_master($pdo, $cfg);
    $trainers = $pdo->query(
        'SELECT t.id, t.trnr_code, t.name, t.rank_label, t.nature, t.legacy_spreadsheet_id, t.legacy_spreadsheet_title,
                (SELECT COUNT(*) FROM trainer_pokemon tp WHERE tp.trainer_id = t.id) AS pokemon_count,
                (SELECT COUNT(*) FROM trainer_inventory ti WHERE ti.trainer_id = t.id) AS inventory_count,
                (SELECT GROUP_CONCAT(au.email SEPARATOR \', \') FROM app_users au WHERE au.trainer_id = t.id) AS linked_emails
         FROM trainers t ORDER BY t.name ASC'
    )->fetchAll();
    $users = $pdo->query('SELECT id, email, display_name, role, trainer_id, last_login_at FROM app_users ORDER BY email ASC')->fetchAll();
    pokelar_json(200, ['ok' => true, 'trainers' => $trainers, 'users' => $users]);
}

// POST /api/trainers/assign-user (solo Game Master)
if ($method === 'POST' && $route === '/trainers/assign-user') {
    pokelar_require_master($pdo, $cfg);
    $body = pokelar_read_json_body();
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $trainerId = isset($body['trainerId']) && $body['trainerId'] !== null && $body['trainerId'] !== ''
        ? (int) $body['trainerId']
        : null;
    if ($email === '') {
        pokelar_json(400, ['ok' => false, 'error' => 'Email utente non valida.']);
    }

    $stmt = $pdo->prepare(
        "INSERT INTO app_users (email, role, trainer_id) VALUES (?, 'trainer', ?)
         ON DUPLICATE KEY UPDATE trainer_id = VALUES(trainer_id)"
    );
    $stmt->execute([$email, $trainerId]);
    pokelar_json(200, ['ok' => true, 'email' => $email, 'trainerId' => $trainerId]);
}

// POST /api/migration/import (solo Game Master — migrazione atomica completa Firestore + Foglio PokéLar + TRNR Drive)
if ($method === 'POST' && $route === '/migration/import') {
    $user = pokelar_require_master($pdo, $cfg);
    $body = pokelar_read_json_body();
    $email = (string) $user['email'];

    $pdo->beginTransaction();
    try {
        // 1. Config campagna
        $sheetId = isset($body['masterSpreadsheetId']) ? trim((string) $body['masterSpreadsheetId']) : null;
        $folderId = isset($body['archiveFolderId']) ? trim((string) $body['archiveFolderId']) : null;
        $dataMode = !empty($body['switchToDbOnly']) ? 'db_only' : 'hybrid';

        $cfgStmt = $pdo->prepare(
            "INSERT INTO campaign_config (id, campaign_name, legacy_master_sheet_id, legacy_archive_folder_id, data_mode, migration_completed_at, updated_by_email)
             VALUES ('master', ?, ?, ?, ?, NOW(), ?)
             ON DUPLICATE KEY UPDATE
               campaign_name = VALUES(campaign_name),
               legacy_master_sheet_id = COALESCE(VALUES(legacy_master_sheet_id), legacy_master_sheet_id),
               legacy_archive_folder_id = COALESCE(VALUES(legacy_archive_folder_id), legacy_archive_folder_id),
               data_mode = VALUES(data_mode),
               migration_completed_at = NOW(),
               updated_by_email = VALUES(updated_by_email)"
        );
        $cfgStmt->execute([
            (string) ($body['campaignName'] ?? 'Progetto Argento'),
            $sheetId !== '' ? $sheetId : null,
            $folderId !== '' ? $folderId : null,
            $dataMode,
            $email,
        ]);

        // 2. Moduli Master & DEX Target
        $tiersSaved = 0;
        if (!empty($body['moduleResponses']) && is_array($body['moduleResponses'])) {
            $tiersSaved = pokelar_upsert_module_responses($pdo, $body['moduleResponses'], $email);
        }
        if (!empty($body['dexTarget']) && is_array($body['dexTarget'])) {
            pokelar_upsert_dex_target($pdo, $body['dexTarget'], $email);
        }

        // 3. Tutte le enciclopedie & cataloghi
        $encCounts = [];
        if (!empty($body['encyclopedias']) && is_array($body['encyclopedias'])) {
            $encCounts = pokelar_upsert_encyclopedias($pdo, $body['encyclopedias']);
        }

        // 4. Tutti i TRNR esistenti (attributi, skill, squadra, mosse, abilità, borsa, pokedex, moduli)
        $trainersImported = [];
        if (!empty($body['trainers']) && is_array($body['trainers'])) {
            foreach ($body['trainers'] as $trBundle) {
                if (!is_array($trBundle)) {
                    continue;
                }
                $tid = pokelar_upsert_full_trainer($pdo, $trBundle);
                $trainersImported[] = $tid;
            }
        }

        // 5. Documenti ARCHIVE (se esportati)
        $docsSaved = 0;
        if (!empty($body['archiveDocuments']) && is_array($body['archiveDocuments'])) {
            $findTr = $pdo->prepare('SELECT id FROM trainers WHERE LOWER(name) LIKE LOWER(?) OR trnr_code = ? LIMIT 1');
            $docCheck = $pdo->prepare('SELECT id FROM archive_documents WHERE legacy_drive_file_id = ? AND COALESCE(owner_trainer_id, 0) = ? LIMIT 1');
            $docIns = $pdo->prepare(
                'INSERT INTO archive_documents (owner_trainer_id, title, category, content_type, external_url, legacy_drive_file_id, created_by_email)
                 VALUES (?, ?, ?, ?, ?, ?, ?)'
            );
            foreach ($body['archiveDocuments'] as $ad) {
                $title = trim((string) ($ad['title'] ?? $ad['name'] ?? ''));
                if ($title === '') {
                    continue;
                }
                $ownerId = null;
                if (!empty($ad['folderName'])) {
                    $fn = trim((string) $ad['folderName']);
                    $findTr->execute(['%' . $fn . '%', strtoupper(pokelar_slug($fn, 'TRNR', 0))]);
                    $found = $findTr->fetchColumn();
                    if ($found !== false) {
                        $ownerId = (int) $found;
                    }
                }
                $driveId = isset($ad['driveFileId']) ? trim((string) $ad['driveFileId']) : null;
                if ($driveId !== null && $driveId !== '') {
                    $docCheck->execute([$driveId, $ownerId ?? 0]);
                    if ($docCheck->fetchColumn() !== false) {
                        continue;
                    }
                }
                $cat = in_array($ad['category'] ?? '', ['pdf', 'image', 'doc', 'other'], true) ? $ad['category'] : 'other';
                $docIns->execute([
                    $ownerId,
                    $title,
                    $cat,
                    isset($ad['mimeType']) ? (string) $ad['mimeType'] : null,
                    isset($ad['webViewLink']) ? (string) $ad['webViewLink'] : null,
                    $driveId,
                    $email,
                ]);
                $docsSaved++;
            }
        }

        $pdo->commit();
        pokelar_json(200, [
            'ok' => true,
            'dataMode' => $dataMode,
            'tiersSaved' => $tiersSaved,
            'encyclopediasSaved' => $encCounts,
            'trainersCount' => count($trainersImported),
            'archiveDocumentsSaved' => $docsSaved,
        ]);
    } catch (Throwable $e) {
        $pdo->rollBack();
        pokelar_json(500, ['ok' => false, 'error' => 'Migrazione DB fallita: ' . $e->getMessage()]);
    }
}

pokelar_json(404, ['ok' => false, 'error' => 'Endpoint API non trovato: ' . $route]);
