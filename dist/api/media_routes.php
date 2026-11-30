<?php
declare(strict_types=1);

/**
 * Gestione upload e streaming sicuro dei media locali su Cloudways (fuori da public_html/dist).
 */

function pokelar_handle_media_upload(PDO $pdo, array $cfg, array $actor, string $forcedAssetType = ''): array
{
    if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
        pokelar_json(400, ['ok' => false, 'error' => 'Nessun file inviato nel campo multipart "file".']);
    }

    $file = $_FILES['file'];
    $errCode = (int) ($file['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($errCode !== UPLOAD_ERR_OK) {
        pokelar_json(400, ['ok' => false, 'error' => 'Errore durante il caricamento del file (codice ' . $errCode . ').']);
    }

    $tmpName = (string) ($file['tmp_name'] ?? '');
    if ($tmpName === '' || !is_uploaded_file($tmpName)) {
        pokelar_json(400, ['ok' => false, 'error' => 'File temporaneo non valido.']);
    }

    $sizeBytes = (int) ($file['size'] ?? 0);
    $assetType = $forcedAssetType !== '' ? $forcedAssetType : trim((string) ($_POST['assetType'] ?? 'general'));
    $allowedTypes = ['trainer_avatar', 'item_icon', 'species_sprite', 'location_image', 'archive_doc', 'screensaver', 'general'];
    if (!in_array($assetType, $allowedTypes, true)) {
        $assetType = 'general';
    }

    $maxBytes = $assetType === 'archive_doc' ? 12 * 1024 * 1024 : 5 * 1024 * 1024;
    if ($sizeBytes <= 0 || $sizeBytes > $maxBytes) {
        pokelar_json(400, ['ok' => false, 'error' => 'Dimensione file fuori limite (max ' . round($maxBytes / (1024 * 1024)) . ' MB).']);
    }

    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = (string) $finfo->file($tmpName);

    $imageMap = [
        'image/png' => 'png',
        'image/jpeg' => 'jpg',
        'image/webp' => 'webp',
        'image/gif' => 'gif',
    ];
    $docMap = [
        'application/pdf' => 'pdf',
        'text/plain' => 'txt',
    ];

    $allowedMimeMap = $assetType === 'archive_doc' ? array_merge($imageMap, $docMap) : $imageMap;
    if (!isset($allowedMimeMap[$mime])) {
        pokelar_json(400, [
            'ok' => false,
            'error' => 'Formato file non consentito (' . $mime . '). Sono accettati solo PNG, JPG, WEBP, GIF' . ($assetType === 'archive_doc' ? ', PDF e TXT.' : '.'),
        ]);
    }

    $ext = $allowedMimeMap[$mime];
    $subdir = match ($assetType) {
        'trainer_avatar' => 'avatars',
        'item_icon' => 'items',
        'species_sprite' => 'sprites',
        'location_image' => 'locations',
        'archive_doc' => 'archive',
        'screensaver' => 'screensavers',
        default => 'misc',
    };

    $dir = pokelar_ensure_uploads_dir($cfg, $subdir);
    $uniqueName = date('Ymd_His') . '_' . bin2hex(random_bytes(8)) . '.' . $ext;
    $destPath = $dir . '/' . $uniqueName;
    if (!move_uploaded_file($tmpName, $destPath)) {
        pokelar_json(500, ['ok' => false, 'error' => 'Impossibile salvare il file nella cartella uploads del server.']);
    }
    @chmod($destPath, 0640);

    $relPath = $subdir . '/' . $uniqueName;
    $origName = substr(basename((string) ($file['name'] ?? $uniqueName)), 0, 250);

    $ins = $pdo->prepare(
        'INSERT INTO media_assets (asset_type, original_filename, mime_type, size_bytes, storage_path, uploaded_by_email)
         VALUES (?, ?, ?, ?, ?, ?)'
    );
    try {
        $ins->execute([
        $assetType,
        $origName,
        $mime,
        $sizeBytes,
        $relPath,
        $actor['email'] ?? null,
        ]);
    } catch (Throwable $error) {
        unlink($destPath);
        throw $error;
    }
    $assetId = (int) $pdo->lastInsertId();

    pokelar_log_operation($pdo, $actor, 'upload_media', 'media_assets', (string) $assetId, [
        'assetType' => $assetType,
        'filename' => $origName,
        'mime' => $mime,
        'sizeBytes' => $sizeBytes,
    ]);

    return [
        'id' => $assetId,
        'assetType' => $assetType,
        'url' => '/api/media/asset/' . $assetId,
        'storagePath' => $relPath,
        'originalFilename' => $origName,
        'mimeType' => $mime,
        'sizeBytes' => $sizeBytes,
    ];
}

function pokelar_archive_document_visibility_sql(): string
{
    // Historical Master assignments grant copying. Copies received from a player or Rocket do not.
    return "CASE WHEN ad.visibility = 'campaign' AND EXISTS (
                  SELECT 1 FROM archive_document_assignments a WHERE a.document_id = ad.id AND a.can_copy = 1
              ) THEN 'restricted' ELSE ad.visibility END";
}

function pokelar_accessible_archive_documents(PDO $pdo, int $trainerId, bool $master = false, ?int $documentId = null): array
{
    $visibility = pokelar_archive_document_visibility_sql();
    $folderAccess = "(COALESCE(af.visibility, 'campaign') = 'campaign' OR afa.trainer_id IS NOT NULL)";
    $audience = "(($visibility) = 'campaign' AND $folderAccess)";
    $sql = "SELECT ad.*, ($visibility) AS effective_visibility, t.name AS owner_name, af.label AS resolved_folder_label,
                   $folderAccess AS can_open_folder,
                   (? = 1 OR COALESCE(ad.owner_trainer_id = ?, 0) OR COALESCE(ada.can_copy, $audience)) AS can_share
            FROM archive_documents ad
            LEFT JOIN trainers t ON t.id = ad.owner_trainer_id
            LEFT JOIN archive_document_assignments ada ON ada.document_id = ad.id AND ada.trainer_id = ?
            LEFT JOIN archive_folders af ON af.label = ad.folder_label
            LEFT JOIN archive_folder_assignments afa ON afa.folder_label = af.label AND afa.trainer_id = ?
            WHERE (? = 1 OR (? > 0 AND (
                ad.owner_trainer_id = ? OR ada.trainer_id IS NOT NULL OR $audience
            )))";
    $args = [(int) $master, $trainerId, $trainerId, $trainerId, (int) $master, $trainerId, $trainerId];
    if ($documentId !== null) {
        $sql .= ' AND ad.id = ?';
        $args[] = $documentId;
    }
    $query = $pdo->prepare($sql . ' ORDER BY ad.id DESC');
    $query->execute($args);
    return $query->fetchAll();
}

function pokelar_can_access_archive(PDO $pdo, array $user, array $doc, bool $copy = false): bool
{
    $rows = pokelar_accessible_archive_documents(
        $pdo, (int) ($user['trainer_id'] ?? 0), $user['role'] === 'master', (int) $doc['id']
    );
    return isset($rows[0]) && (!$copy || (bool) $rows[0]['can_share']);
}

function pokelar_archive_document_payload(array $row, bool $master = false): array
{
    return [
        'id' => (int) $row['id'],
        'ownerTrainerId' => isset($row['owner_trainer_id']) ? (int) $row['owner_trainer_id'] : null,
        'ownerName' => $row['owner_name'] ?? null,
        'canShare' => $master || (bool) ($row['can_share'] ?? false),
        'title' => $row['title'],
        'category' => $row['category'],
        'folderLabel' => !$master && !(bool) ($row['can_open_folder'] ?? true) ? null : ($row['resolved_folder_label'] ?? $row['folder_label']),
        'visibility' => $row['effective_visibility'] ?? $row['visibility'],
        'description' => $row['description'],
        'contentType' => $row['content_type'],
        'contentText' => $row['content_text'],
        'fileUrl' => $row['storage_path'] ? ('/api/media/archive/' . $row['id']) : null,
        'originalFilename' => $row['original_filename'],
        'fileSizeBytes' => isset($row['file_size_bytes']) ? (int) $row['file_size_bytes'] : null,
        'assignedTrainerIds' => $master && !empty($row['assigned_trainer_ids'])
            ? array_map('intval', explode(',', $row['assigned_trainer_ids'])) : [],
        'copiedFromDocId' => isset($row['copied_from_doc_id']) ? (int) $row['copied_from_doc_id'] : null,
        'masterNotes' => $master ? $row['master_notes'] : null,
        'createdAt' => $row['created_at'],
    ];
}

function pokelar_handle_media_routes(PDO $pdo, array $cfg, string $method, string $route): bool
{
    // GET /api/media/asset/{id} — Streaming sicuro per immagini (avatar, sprite, strumenti, luoghi, screensaver)
    if ($method === 'GET' && preg_match('#^/media/asset/(\d+)$#', $route, $m)) {
        $assetId = (int) $m[1];
        $st = $pdo->prepare('SELECT asset_type, mime_type, original_filename, storage_path FROM media_assets WHERE id = ? LIMIT 1');
        $st->execute([$assetId]);
        $row = $st->fetch();
        if (!$row) {
            pokelar_json(404, ['ok' => false, 'error' => 'Asset multimediale non trovato.']);
        }
        // I documenti ARCHIVE privati non sono servibili pubblicamente da /media/asset
        if ($row['asset_type'] === 'archive_doc') {
            pokelar_json(403, ['ok' => false, 'error' => 'Usa la rotta autenticata /api/media/archive per i documenti ARCHIVE.']);
        }
        $safeMime = (string) $row['mime_type'];
        if (!in_array($safeMime, ['image/png', 'image/jpeg', 'image/webp', 'image/gif'], true)) {
            pokelar_json(403, ['ok' => false, 'error' => 'Tipo media non erogabile.']);
        }
        $fullPath = pokelar_resolve_safe_upload_path($cfg, (string) $row['storage_path']);
        if ($fullPath === null) {
            pokelar_json(404, ['ok' => false, 'error' => 'File su disco non trovato.']);
        }

        header('Content-Type: ' . $safeMime);
        header('Content-Length: ' . (string) filesize($fullPath));
        header('Cache-Control: public, max-age=604800');
        header('Content-Disposition: inline; filename="' . rawurlencode((string) $row['original_filename']) . '"');
        readfile($fullPath);
        exit;
    }

    // GET /api/media/archive/{docId} — Streaming protetto da Bearer JWT per file ARCHIVE
    if ($method === 'GET' && preg_match('#^/media/archive/(\d+)$#', $route, $m)) {
        $user = pokelar_require_auth($pdo, $cfg);
        $docId = (int) $m[1];
        $st = $pdo->prepare('SELECT * FROM archive_documents WHERE id = ? LIMIT 1');
        $st->execute([$docId]);
        $doc = $st->fetch();
        if (!$doc) {
            pokelar_json(404, ['ok' => false, 'error' => 'Documento ARCHIVE non trovato.']);
        }

        if (!pokelar_can_access_archive($pdo, $user, $doc)) {
            pokelar_json(403, ['ok' => false, 'error' => 'Accesso negato al documento ARCHIVE.']);
        }

        if (empty($doc['storage_path'])) {
            pokelar_json(404, ['ok' => false, 'error' => 'Nessun file locale associato a questo documento.']);
        }
        $fullPath = pokelar_resolve_safe_upload_path($cfg, (string) $doc['storage_path']);
        if ($fullPath === null) {
            pokelar_json(404, ['ok' => false, 'error' => 'File ARCHIVE non presente sul disco.']);
        }

        $mime = (string) ($doc['content_type'] ?: 'application/octet-stream');
        $filename = (string) ($doc['original_filename'] ?: ($doc['title'] ?: 'documento'));
        header('Content-Type: ' . $mime);
        header('Content-Length: ' . (string) filesize($fullPath));
        header('Cache-Control: private, no-store');
        header('Content-Disposition: inline; filename="' . rawurlencode($filename) . '"');
        readfile($fullPath);
        exit;
    }

    if ($method === 'POST' && $route === '/player/avatar-upload') {
        $user = pokelar_require_auth($pdo, $cfg);
        if ($user['trainer_id'] === null) {
            pokelar_json(403, ['ok' => false, 'error' => 'Nessun allenatore collegato.']);
        }
        $asset = pokelar_handle_media_upload($pdo, $cfg, $user, 'trainer_avatar');
        $pdo->prepare('UPDATE trainers SET image_url = ? WHERE id = ?')
            ->execute([$asset['url'], (int) $user['trainer_id']]);
        pokelar_json(200, ['ok' => true, 'asset' => $asset]);
    }

    if ($method === 'DELETE' && $route === '/player/avatar') {
        $user = pokelar_require_auth($pdo, $cfg);
        if ($user['trainer_id'] === null) {
            pokelar_json(403, ['ok' => false, 'error' => 'Nessun allenatore collegato.']);
        }
        $pdo->prepare('UPDATE trainers SET image_url = NULL WHERE id = ?')->execute([(int) $user['trainer_id']]);
        pokelar_json(200, ['ok' => true]);
    }

    // POST /api/player/screensaver-upload — Upload screensaver personale per l'allenatore collegato
    if ($method === 'POST' && $route === '/player/screensaver-upload') {
        $user = pokelar_require_auth($pdo, $cfg);
        if ($user['trainer_id'] === null) {
            pokelar_json(403, ['ok' => false, 'error' => 'Nessun allenatore associato a questo account.']);
        }
        $uploaded = pokelar_handle_media_upload($pdo, $cfg, $user, 'screensaver');
        $up = $pdo->prepare('UPDATE trainers SET screensaver_url = ? WHERE id = ?');
        $up->execute([$uploaded['url'], (int) $user['trainer_id']]);
        pokelar_json(200, ['ok' => true, 'asset' => $uploaded, 'screensaverUrl' => $uploaded['url']]);
    }

    return false;
}
