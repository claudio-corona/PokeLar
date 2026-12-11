<?php
declare(strict_types=1);

/**
 * Gestione upload e streaming sicuro dei media locali su Cloudways (fuori da public_html/dist).
 */

function pokelar_handle_media_upload(PDO $pdo, array $cfg, array $actor, string $forcedAssetType = '',?string $scope=null,?string &$writtenPath=null): array
{
    if($scope!==null&&!$pdo->inTransaction())throw new LogicException('Scoped upload requires transaction');
    $fail=static function(int $status,string $error)use($scope):never{
        if($scope!==null)throw new DomainException($error,$status);
        pokelar_json($status,['ok'=>false,'error'=>$error]);
    };
    if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
        $fail(400,'Nessun file inviato nel campo multipart "file".');
    }

    $file = $_FILES['file'];
    $errCode = (int) ($file['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($errCode !== UPLOAD_ERR_OK) {
        $fail(400,'Errore durante il caricamento del file (codice ' . $errCode . ').');
    }

    $tmpName = (string) ($file['tmp_name'] ?? '');
    if ($tmpName === '' || !is_uploaded_file($tmpName)) {
        $fail(400,'File temporaneo non valido.');
    }

    $sizeBytes = (int) ($file['size'] ?? 0);
    $assetType = $forcedAssetType !== '' ? $forcedAssetType : trim((string) ($_POST['assetType'] ?? 'general'));
    if($scope!==null&&!in_array($assetType,$forcedAssetType===''?['location_image','machinery_image','archive_doc','item_icon','trainer_avatar','screensaver']:['trainer_avatar','screensaver'],true))
        $fail(422,'Tipo di immagine non ancora disponibile nella campagna.');
    $allowedTypes = ['trainer_avatar', 'item_icon', 'species_sprite', 'location_image', 'machinery_image', 'archive_doc', 'screensaver', 'general'];
    if (!in_array($assetType, $allowedTypes, true)) {
        $assetType = 'general';
    }

    $maxBytes = $assetType === 'archive_doc' ? 12 * 1024 * 1024 : 5 * 1024 * 1024;
    if ($sizeBytes <= 0 || $sizeBytes > $maxBytes) {
        $fail(400,'Dimensione file fuori limite (max ' . round($maxBytes / (1024 * 1024)) . ' MB).');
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
        $fail(400,'Formato file non consentito (' . $mime . '). Sono accettati solo PNG, JPG, WEBP, GIF' . ($assetType === 'archive_doc' ? ', PDF e TXT.' : '.'));
    }

    $ext = $allowedMimeMap[$mime];
    $subdir = match ($assetType) {
        'trainer_avatar' => 'avatars',
        'item_icon' => 'items',
        'species_sprite' => 'sprites',
        'location_image' => 'locations',
        'machinery_image' => 'machinery',
        'archive_doc' => 'archive',
        'screensaver' => 'screensavers',
        default => 'misc',
    };

    $dir = pokelar_ensure_uploads_dir($cfg, $subdir);
    if($scope!==null){
        $base=realpath($cfg['UPLOADS_DIR']);$target=realpath($dir);
        if($base===false||$target!==$base.DIRECTORY_SEPARATOR.$subdir||is_link($dir))$fail(500,'Cartella upload non valida.');
    }
    $uniqueName = date('Ymd_His') . '_' . bin2hex(random_bytes(16)) . '.' . $ext;
    $destPath = $dir . '/' . $uniqueName;
    if (file_exists($destPath)||!move_uploaded_file($tmpName, $destPath)) {
        $fail(500,'Impossibile salvare il file nella cartella uploads del server.');
    }
    $writtenPath=$destPath;
    @chmod($destPath, 0640);

    $relPath = $subdir . '/' . $uniqueName;
    $origName = substr(basename((string) ($file['name'] ?? $uniqueName)), 0, 250);

    $ins = $pdo->prepare(
        'INSERT INTO media_assets (asset_type, original_filename, mime_type, size_bytes, storage_path, uploaded_by_email'.
        ($scope!==null?',campaign_id':'').') VALUES (?, ?, ?, ?, ?, ?'.($scope!==null?',?':'').')'
    );
    try {
        $ins->execute([
        $assetType,
        $origName,
        $mime,
        $sizeBytes,
        $relPath,
        $actor['email'] ?? null,
        ...($scope!==null?[$assetType==='item_icon'?null:$scope]:[]),
        ]);
    } catch (Throwable $error) {
        unlink($destPath);$writtenPath=null;
        throw $error;
    }
    $assetId = (int) $pdo->lastInsertId();

    pokelar_log_operation($pdo, $actor, 'upload_media', 'media_assets', (string) $assetId, [
        'assetType' => $assetType,
        'filename' => $origName,
        'mime' => $mime,
        'sizeBytes' => $sizeBytes,
    ],$scope!==null,$scope);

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

function pokelar_accessible_archive_documents(PDO $pdo, int $trainerId, ?int $documentId = null,?string $scope=null): array
{
    if ($trainerId <= 0) return [];
    $sql = "SELECT ad.*, t.name AS owner_name, af.label AS resolved_folder_label,
                   afa.trainer_id IS NOT NULL AS can_open_folder, ada.can_copy AS can_share
            FROM archive_document_assignments ada
            JOIN archive_documents ad ON ad.id = ada.document_id
            LEFT JOIN trainers t ON t.id = ad.owner_trainer_id".($scope!==null?' AND t.campaign_id=ad.campaign_id':'')."
            LEFT JOIN archive_folders af ON af.label = ad.folder_label".($scope!==null?' AND af.campaign_id=ad.campaign_id':'')."
            LEFT JOIN archive_folder_assignments afa ON afa.folder_label = af.label AND afa.trainer_id = ada.trainer_id".
            ($scope!==null&&pokelar_cam_schema_col($pdo,'archive_folder_assignments','campaign_id')?' AND afa.campaign_id=ad.campaign_id':'')."
            WHERE ada.trainer_id = ?";
    $args = [$trainerId];
    if($scope!==null){
        $sql.=" AND ad.campaign_id=? AND EXISTS(SELECT 1 FROM trainers own WHERE own.id=ada.trainer_id AND own.campaign_id=ad.campaign_id AND own.is_archived=0)
          AND (ad.owner_trainer_id IS NULL OR t.id IS NOT NULL)
          AND (ad.copied_from_doc_id IS NULL OR EXISTS(SELECT 1 FROM archive_documents src WHERE src.id=ad.copied_from_doc_id AND src.campaign_id=ad.campaign_id))
          AND (ad.folder_label IS NULL OR ad.folder_label='' OR af.label IS NOT NULL)";
        $args[]=$scope;
    }
    if ($documentId !== null) {
        $sql .= ' AND ad.id = ?';
        $args[] = $documentId;
    }
    $query = $pdo->prepare($sql . ' ORDER BY ad.id DESC');
    $query->execute($args);
    return $query->fetchAll();
}

function pokelar_accessible_archive_folders(PDO $pdo, int $trainerId,?string $scope=null): array
{
    if ($trainerId <= 0) return [];
    $query = $pdo->prepare(
        'SELECT af.label FROM archive_folder_assignments afa
         JOIN archive_folders af ON af.label = afa.folder_label
         WHERE afa.trainer_id = ?'.($scope!==null?' AND af.campaign_id=? AND EXISTS(SELECT 1 FROM trainers t WHERE t.id=afa.trainer_id AND t.campaign_id=af.campaign_id AND t.is_archived=0)':'').
         ($scope!==null&&pokelar_cam_schema_col($pdo,'archive_folder_assignments','campaign_id')?' AND afa.campaign_id=af.campaign_id':'').' ORDER BY af.label'
    );
    $query->execute([$trainerId,...($scope!==null?[$scope]:[])]);
    return $query->fetchAll(PDO::FETCH_COLUMN);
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
        'folderLabel' => $master || !empty($row['can_open_folder']) ? ($row['resolved_folder_label'] ?? $row['folder_label']) : null,
        'visibility' => 'restricted',
        'description' => $row['description'],
        'contentType' => $row['content_type'],
        'contentText' => $row['content_text'],
        'fileUrl' => $row['storage_path'] ? (($master ? '/api/media/admin/archive/' : '/api/media/archive/') . $row['id']) : null,
        'originalFilename' => $row['original_filename'],
        'fileSizeBytes' => isset($row['file_size_bytes']) ? (int) $row['file_size_bytes'] : null,
        'assignedTrainerIds' => $master && !empty($row['assigned_trainer_ids'])
            ? array_map('intval', explode(',', $row['assigned_trainer_ids'])) : [],
        'copiedFromDocId' => isset($row['copied_from_doc_id']) ? (int) $row['copied_from_doc_id'] : null,
        'masterNotes' => $master ? $row['master_notes'] : null,
        'createdAt' => $row['created_at'],
    ];
}

// Policy for legacy full-location media only; R03 owns future per-person redaction.
// A file shared with a secret/unpublished location is never served to a PG.
function pokelar_location_media_allowed(string $role, array $references): bool
{
    if ($role === 'master') return true;
    if ($role !== 'trainer') return false;
    if (!$references) return false;
    foreach ($references as $row) {
        if ((int)($row['is_published'] ?? 0) !== 1 || (int)($row['is_secret'] ?? 1) !== 0) return false;
    }
    return true;
}

// Canonical player-facing location URLs are local assets. Legacy absolute
// URLs and aliases still participate in authorization, even though they are
// not exposed to a player until the Master reconciles the reference.
function pokelar_location_reference_id(mixed $value): ?int
{
    if (!is_string($value) || !preg_match('~^/api/media/asset/([1-9][0-9]*)$~D',$value,$m)) return null;
    $id=filter_var($m[1],FILTER_VALIDATE_INT,['options'=>['min_range'=>1]]);
    return $id === false ? null : $id;
}

function pokelar_location_reference_matches_asset(mixed $value,array $ids,string $storagePath): bool
{
    if (!is_string($value) || trim($value)==='') return false;
    $path=parse_url(trim($value),PHP_URL_PATH);
    if (!is_string($path)) return false;
    $path=rawurldecode($path);
    if (preg_match('~(?:^|/)api/media/asset/([0-9]+)$~D',$path,$m) &&
        in_array((int)$m[1],$ids,true)) return true;
    return ltrim($path,'/')===$storagePath || str_ends_with($path,'/uploads/'.$storagePath);
}

// R03 original images must not escape through legacy aliases (MAP/CAMERA,
// direct asset URLs, or reused covers). Only the future redacted endpoint may
// return pixels to a player. Until it is active, deny these original bytes.
function pokelar_r03_reserved_location_asset(PDO $pdo,array $ids,string $storage):bool{
    if(!$ids)return false;
    $ids=array_values(array_unique(array_map('intval',$ids)));
    $ph=implode(',',array_fill(0,count($ids),'?'));
    if(pokelar_table_exists($pdo,'location_maps')){
        $q=$pdo->prepare("SELECT 1 FROM location_maps WHERE asset_id IN ($ph) LIMIT 1");$q->execute($ids);
        if($q->fetchColumn()!==false)return true;
        foreach($pdo->query("SELECT legacy_image_url FROM location_maps WHERE legacy_image_url IS NOT NULL") as $row)
            if(pokelar_location_reference_matches_asset($row['legacy_image_url'],$ids,$storage))return true;
    }
    // The foundation may have stopped mid-DDL. Detect the column separately.
    $q=$pdo->prepare("SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='locations' AND COLUMN_NAME='cover_asset_id'");
    $q->execute();
    if($q->fetchColumn()!==false){
        $q=$pdo->prepare("SELECT 1 FROM locations WHERE cover_asset_id IN ($ph) LIMIT 1");$q->execute($ids);
        if($q->fetchColumn()!==false)return true;
    }
    return false;
}

function pokelar_asset_location_context(PDO $pdo,int $id,array $asset): array
{
    $storage=(string)$asset['storage_path'];
    // File aliases must not weaken the privacy of another record.
    $aliases=$pdo->prepare('SELECT id,asset_type FROM media_assets WHERE BINARY storage_path=?');
    $aliases->execute([$storage]);
    $rows=$aliases->fetchAll(PDO::FETCH_ASSOC);
    $ids=array_values(array_unique([$id,...array_map('intval',array_column($rows,'id'))]));
    $types=array_column($rows,'asset_type');
    $privateArchive=$asset['asset_type']==='archive_doc' || in_array('archive_doc',$types,true) || str_starts_with($storage,'archive/');
    if (!$privateArchive && pokelar_table_exists($pdo,'archive_documents')) {
        $docs=$pdo->prepare('SELECT 1 FROM archive_documents WHERE BINARY storage_path=? LIMIT 1');
        $docs->execute([$storage]);
        $privateArchive=(bool)$docs->fetchColumn();
    }
    $references=[];
    $privateLocation=$asset['asset_type']==='location_image' || in_array('location_image',$types,true) || str_starts_with($storage,'locations/');
    if (!pokelar_table_exists($pdo,'locations')) throw new RuntimeException('Location references unavailable.');
    {
        $locations=$pdo->query('SELECT is_published,is_secret,map_image_url,camera_image_url FROM locations WHERE map_image_url IS NOT NULL OR camera_image_url IS NOT NULL');
        foreach ($locations as $row) {
            if (pokelar_location_reference_matches_asset($row['map_image_url'],$ids,$storage) ||
                pokelar_location_reference_matches_asset($row['camera_image_url'],$ids,$storage)) {
                $privateLocation=true;
                $references[]=$row;
            }
        }
    }
    if(pokelar_r03_reserved_location_asset($pdo,$ids,$storage)){$privateLocation=true;$references[]=['is_published'=>0,'is_secret'=>1];}
    return ['archive'=>$privateArchive,'location'=>$privateLocation,'references'=>$references];
}

// New links must not turn a previously public asset into a private image.
// Preserve unmodified legacy values for Master review; never rewrite them.
function pokelar_validate_location_media_change(PDO $pdo,mixed $value,mixed $previous): void
{
    if ($value === $previous || $value === null || $value === '') return;
    $id=pokelar_location_reference_id($value);
    if ($id === null) pokelar_json(422,['ok'=>false,'error'=>'Carica una nuova immagine del luogo con PokéLar.']);
    $q=$pdo->prepare("SELECT asset_type,storage_path FROM media_assets WHERE id=? AND asset_type='location_image'");
    $q->execute([$id]);
    $asset=$q->fetch(PDO::FETCH_ASSOC);
    if (!$asset || !str_starts_with((string)$asset['storage_path'],'locations/') ||
        pokelar_asset_location_context($pdo,$id,$asset)['archive']) {
        pokelar_json(422,['ok'=>false,'error'=>'Usa un’immagine caricata per i Luoghi, non un asset pubblico o ARCHIVE.']);
    }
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
        if($row['asset_type']==='machinery_image')pokelar_json(403,['ok'=>false,'error'=>'Immagine disponibile soltanto nel contesto autenticato della campagna.']);
        // Preserve the ARCHIVE route boundary even for a missing file.
        if ($row['asset_type'] === 'archive_doc') {
            header('Cache-Control: private, no-store');
            pokelar_json(403,['ok'=>false,'error'=>'Usa la rotta autenticata /api/media/archive per i documenti ARCHIVE.']);
        }
        // Never expose noncanonical paths or aliases under a weaker asset type.
        $fullPath = pokelar_resolve_safe_upload_path($cfg, (string)$row['storage_path']);
        $base = realpath($cfg['UPLOADS_DIR']);
        if ($fullPath === null || $base === false ||
            substr($fullPath,strlen($base)+1) !== $row['storage_path']) {
            pokelar_json(404,['ok'=>false,'error'=>'File non disponibile.']);
        }
        // ARCHIVE remains on its own authenticated document route.
        try {
            $context = pokelar_asset_location_context($pdo,$assetId,$row);
        } catch (Throwable $e) {
            error_log('Pokelar asset reference check failed: '.get_class($e));
            pokelar_json(503,['ok'=>false,'error'=>'Immagine temporaneamente non disponibile.']);
        }
        if ($context['archive']) {
            header('Cache-Control: private, no-store');
            pokelar_json(403, ['ok' => false, 'error' => 'Usa la rotta autenticata /api/media/archive per i documenti ARCHIVE.']);
        }
        $privateLocation = $context['location'];
        if ($privateLocation) {
            header('Cache-Control: private, no-store');
            header('Vary: Authorization');
            $user = pokelar_require_auth($pdo, $cfg);
            pokelar_require_feature_schema($pdo,'locationMedia');
            if (!pokelar_location_media_allowed((string)$user['role'], $context['references'])) {
                pokelar_json(404, ['ok'=>false,'error'=>'Immagine non disponibile.']);
            }
        }
        $safeMime = (string) $row['mime_type'];
        if (!in_array($safeMime, ['image/png', 'image/jpeg', 'image/webp', 'image/gif'], true)) {
            pokelar_json(403, ['ok' => false, 'error' => 'Tipo media non erogabile.']);
        }
        header('Content-Type: ' . $safeMime);
        header('Content-Length: ' . (string) filesize($fullPath));
        if (!$privateLocation) header('Cache-Control: public, max-age=604800');
        header('Content-Disposition: inline; filename="' . rawurlencode((string) $row['original_filename']) . '"');
        readfile($fullPath);
        exit;
    }

    if ($method === 'GET' && preg_match('#^/media/(admin/)?archive/(\d+)$#', $route, $m)) {
        $user = pokelar_require_auth($pdo, $cfg);
        header('Cache-Control: private, no-store');
        header('Vary: Authorization');
        $docId = (int) $m[2];
        if ($m[1] !== '') {
            if ($user['role'] !== 'master') {
                pokelar_json(403, ['ok' => false, 'error' => 'Accesso riservato al Master.']);
            }
            $st = $pdo->prepare('SELECT * FROM archive_documents WHERE id = ? LIMIT 1');
            $st->execute([$docId]);
            $doc = $st->fetch();
        } else {
            $doc = pokelar_accessible_archive_documents($pdo, (int) ($user['trainer_id'] ?? 0), $docId)[0] ?? null;
            if (!$doc) {
                pokelar_json(403, ['ok' => false, 'error' => 'Accesso negato al documento ARCHIVE.']);
            }
        }
        if (!$doc) {
            pokelar_json(404, ['ok' => false, 'error' => 'Documento ARCHIVE non trovato.']);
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


// CAM-D7-E5: personal image ACL. Ownership follows the authorized trainer,
// not the uploader account (co-controllers share the same trainer).
function pokelar_cam_personal_media(PDO $pdo,array $ctx,int $id,bool $allowUnlinked=false):?array{
    $q=$pdo->prepare("SELECT id,asset_type,mime_type,original_filename,storage_path FROM media_assets
        WHERE id=? AND campaign_id=? AND asset_type IN ('trainer_avatar','screensaver')");
    $q->execute([$id,$ctx['campaignId']]);$r=$q->fetch(PDO::FETCH_ASSOC);
    if(!$r)return null;
    $dir=$r['asset_type']==='trainer_avatar'?'avatars/':'screensavers/';
    if(!str_starts_with($r['storage_path'],$dir))return null;
    $q=$pdo->prepare('SELECT id,asset_type,campaign_id FROM media_assets WHERE BINARY storage_path=?');
    $q->execute([$r['storage_path']]);$aliases=$q->fetchAll(PDO::FETCH_ASSOC);
    foreach($aliases as $a)if($a['campaign_id']!==$ctx['campaignId']||$a['asset_type']!==$r['asset_type'])return null;
    $ids=array_map('intval',array_column($aliases,'id'));
    $q=$pdo->prepare('SELECT 1 FROM archive_documents WHERE BINARY storage_path=? LIMIT 1');
    $q->execute([$r['storage_path']]);if($q->fetchColumn()!==false)return null;
    foreach($pdo->query('SELECT map_image_url,camera_image_url FROM locations WHERE map_image_url IS NOT NULL OR camera_image_url IS NOT NULL')->fetchAll(PDO::FETCH_ASSOC) as $l)
        if(pokelar_location_reference_matches_asset($l['map_image_url'],$ids,$r['storage_path'])||pokelar_location_reference_matches_asset($l['camera_image_url'],$ids,$r['storage_path']))return null;
    // Never attach or expose assets already referenced by a different domain.
    foreach(['trainer_pokemon'=>['sprite_url'],'pokemon_species'=>['sprite_url'],'items'=>['image_url']] as $table=>$fields){
        foreach($pdo->query('SELECT '.implode(',',$fields).' FROM '.$table)->fetchAll(PDO::FETCH_ASSOC) as $row)
            foreach($fields as $f)if(pokelar_location_reference_matches_asset($row[$f],$ids,$r['storage_path']))return null;
    }
    if(function_exists('pokelar_r03_reserved_location_asset')&&pokelar_r03_reserved_location_asset($pdo,$ids,$r['storage_path']))return null;
    $field=$r['asset_type']==='trainer_avatar'?'image_url':'screensaver_url';
    $matched=false;
    foreach($pdo->query('SELECT id,campaign_id,is_archived,image_url,screensaver_url FROM trainers WHERE image_url IS NOT NULL OR screensaver_url IS NOT NULL')->fetchAll(PDO::FETCH_ASSOC) as $t){
        foreach(['image_url','screensaver_url'] as $col){
            if(!pokelar_location_reference_matches_asset($t[$col],$ids,$r['storage_path']))continue;
            if($t['campaign_id']!==$ctx['campaignId']||$col!==$field)return null;
            if(($ctx['role']!=='master'||$allowUnlinked)&&((string)$t['id']!==(string)$ctx['trainerId']||($ctx['role']!=='master'&&(int)$t['is_archived']!==0)))return null;
            $matched=true;
        }
    }
    return $matched||($allowUnlinked&&$ctx['role']==='master')?$r:null;
}
// Only canonical local images with a compatible type, campaign and reference
// may be newly attached. Preserve historical redacted URLs on unrelated saves.
function pokelar_cam_master_personal_image(PDO $pdo,string $scope,int $trainer,mixed $value,mixed $previous,string $type):?string{
    if($value===$previous)return $previous;
    if($value===null||$value===''){
        if($previous!==null&&pokelar_cam_personal_media_url($pdo,$scope,$trainer,true,$previous,$type)===null)return $previous;
        return null;
    }
    $id=pokelar_location_reference_id($value);
    $r=$id===null?null:pokelar_cam_personal_media($pdo,['campaignId'=>$scope,'role'=>'master','trainerId'=>(string)$trainer],$id,true);
    if(!$r||$r['asset_type']!==$type)throw new DomainException('Immagine non disponibile per questo allenatore o campagna.',409);
    return '/api/media/asset/'.$id;
}
function pokelar_cam_personal_media_url(PDO $pdo,string $scope,int $trainer,bool $master,mixed $url,string $type):?string{
    $id=pokelar_location_reference_id($url);
    if($id===null)return null;
    $r=pokelar_cam_personal_media($pdo,['campaignId'=>$scope,'role'=>$master?'master':'trainer','trainerId'=>(string)$trainer],$id);
    return $r&&$r['asset_type']===$type?$url:null;
}


// Catalog icons are shared; a private file never becomes accessible just
// because a catalog model refers to it.
function pokelar_cam_local_item_media(PDO $pdo,array $ctx,int $id):?array{
    $q=$pdo->prepare("SELECT id,asset_type,mime_type,original_filename,storage_path FROM media_assets
        WHERE id=? AND campaign_id IS NULL AND asset_type='item_icon'");
    $q->execute([$id]);$r=$q->fetch(PDO::FETCH_ASSOC);
    if(!$r||!str_starts_with($r['storage_path'],'items/'))return null;
    $q=$pdo->prepare('SELECT id,asset_type,campaign_id FROM media_assets WHERE BINARY storage_path=?');
    $q->execute([$r['storage_path']]);$aliases=$q->fetchAll(PDO::FETCH_ASSOC);
    foreach($aliases as $a)if($a['campaign_id']!==null||$a['asset_type']!=='item_icon')return null;
    $ids=array_map('intval',array_column($aliases,'id'));
    $q=$pdo->prepare('SELECT 1 FROM archive_documents WHERE BINARY storage_path=? LIMIT 1');
    $q->execute([$r['storage_path']]);if($q->fetchColumn()!==false)return null;
    // Cross-domain references are ambiguous and fail closed. Existing stock
    // and inventory snapshots do not grant any access independently.
    foreach(['locations'=>['map_image_url','camera_image_url'],'trainers'=>['image_url','screensaver_url'],
        'trainer_pokemon'=>['sprite_url'],'pokemon_species'=>['sprite_url']] as $table=>$fields){
        $q=$pdo->query('SELECT '.implode(',',$fields).' FROM '.$table.' WHERE '.implode(' OR ',array_map(static fn($f)=>$f.' IS NOT NULL',$fields)));
        foreach($q->fetchAll(PDO::FETCH_ASSOC) as $row)foreach($fields as $f)
            if(pokelar_location_reference_matches_asset($row[$f],$ids,$r['storage_path']))return null;
    }
    $linked=false;
    $q=$pdo->query('SELECT id,image_url FROM items WHERE image_url IS NOT NULL');
    foreach($q->fetchAll(PDO::FETCH_ASSOC) as $model){
        if(!pokelar_location_reference_matches_asset($model['image_url'],$ids,$r['storage_path']))continue;
        $linked=true;
    }
    // Master may preview a newly uploaded icon before attaching the model;
    // player access requires a reference from a shared model.
    return $linked||$ctx['role']==='master'?$r:null;
}
function pokelar_cam_local_item_media_url(PDO $pdo,string $scope,mixed $url):?string{
    $id=pokelar_location_reference_id($url);
    return $id!==null&&pokelar_cam_local_item_media($pdo,['campaignId'=>$scope,'role'=>'trainer'],$id)!==null?$url:null;
}
