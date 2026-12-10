<?php
declare(strict_types=1);

function pokelar_synergy_registry(): array
{
    static $registry;
    if ($registry === null) {
        $pairs = json_decode(file_get_contents(__DIR__ . '/module-synergies.json'), true, 512, JSON_THROW_ON_ERROR);
        $registry = array_column($pairs, null, 'id');
    }
    return $registry;
}

function pokelar_synergy_pair(string $id): array
{
    $modules = explode('+', strtoupper($id));
    sort($modules, SORT_STRING);
    $pair = pokelar_synergy_registry()[implode('+', $modules)] ?? null;
    if (($pair['state'] ?? null) !== 'operational') {
        throw new DomainException('Sinergia non operativa.', 404);
    }
    return $pair;
}

function pokelar_synergy_settings(PDO $pdo,?string $scope=null): array
{
    $q=$pdo->prepare('SELECT * FROM synergy_settings'.($scope!==null?' WHERE campaign_id=?':''));$q->execute($scope!==null?[$scope]:[]);
    $saved = array_column($q->fetchAll(), null, 'synergy_id');
    $pairs = [];
    foreach (pokelar_synergy_registry() as $pair) {
        if ($pair['state'] !== 'operational') continue;
        $pair['enabled'] = (bool)($saved[$pair['id']]['is_enabled'] ?? true);
        $pair['effect'] = $saved[$pair['id']]['description'] ?? $pair['effect'];
        $pairs[$pair['id']] = $pair;
    }
    return $pairs;
}

function pokelar_synergy_available(PDO $pdo, int $trainerId, bool $lock = false,?string $scope=null): array
{
    if ($trainerId < 1||!pokelar_device_powered($pdo,$trainerId,$scope)) return [];
    $query = $pdo->prepare("SELECT tm.module_id, tm.equipped_slot
        FROM trainer_modules tm JOIN trainers t ON t.id=tm.trainer_id
        JOIN module_definitions md ON md.module_id=tm.module_id".
        ($scope!==null?' LEFT JOIN campaign_module_settings ms ON ms.module_id=md.module_id AND ms.campaign_id=t.campaign_id':'')."
        WHERE tm.trainer_id=? AND t.trainer_type='PG' AND t.is_archived=0
        AND tm.is_unlocked=1 AND tm.equipped_slot BETWEEN 1 AND 3 AND md.is_secret=0".
        ($scope!==null?' AND t.campaign_id=? AND COALESCE(ms.is_enabled,md.is_enabled)=1':' AND md.is_enabled=1')
        . ($lock ? ' FOR UPDATE' : ''));
    $query->execute([$trainerId,...($scope!==null?[$scope]:[])]);
    $slots = array_column($query->fetchAll(), 'equipped_slot', 'module_id');
    return array_filter(pokelar_synergy_settings($pdo,$scope), static function (array $pair) use ($slots): bool {
        [$first, $second] = $pair['modules'];
        return $pair['enabled'] && isset($slots[$first], $slots[$second]) && $slots[$first] !== $slots[$second];
    });
}

function pokelar_synergy_require_hardware(PDO $pdo, int $trainerId, string $id,?string $scope=null): void
{
    if (!isset(pokelar_synergy_available($pdo, $trainerId, true,$scope)[$id])) {
        throw new DomainException('Servono entrambi i moduli installati, abilitati e autorizzati.', 409);
    }
    $setting = $pdo->prepare('SELECT is_enabled FROM synergy_settings WHERE synergy_id=?'.($scope!==null?' AND campaign_id=?':'').' FOR UPDATE');
    $setting->execute([$id,...($scope!==null?[$scope]:[])]);
    $enabled = $setting->fetchColumn();
    if ($enabled !== false && !(bool)$enabled) throw new DomainException('Sinergia disabilitata.', 409);
}

function pokelar_synergy_text(mixed $value, int $max = 2000, bool $required = false): string
{
    if ($value !== null && !is_string($value)) throw new DomainException('Testo non valido.');
    $text = trim($value ?? '');
    if (mb_strlen($text) > $max || ($required && $text === '')) throw new DomainException('Compila i campi richiesti rispettando la lunghezza indicata.');
    return $text;
}

function pokelar_synergy_int(mixed $value, int $min, int $max): int
{
    $number = filter_var($value, FILTER_VALIDATE_INT, ['options'=>['min_range'=>$min,'max_range'=>$max]]);
    if ($number === false) throw new DomainException('Valore numerico fuori intervallo.');
    return $number;
}

function pokelar_synergy_request_key(array $body): string
{
    $key = $body['requestKey'] ?? '';
    if (!is_string($key) || !preg_match('/^[a-zA-Z0-9_-]{8,64}$/D', $key)) {
        throw new DomainException('Identificativo richiesta non valido.');
    }
    return $key;
}

function pokelar_synergy_archive_image(PDO $pdo, int $id, int $trainerId, bool $authorize = false,?string $scope=null): int
{
    $query = $pdo->prepare("SELECT ad.*, ada.id AS assignment_id FROM archive_documents ad
        LEFT JOIN archive_document_assignments ada ON ada.document_id=ad.id AND ada.trainer_id=?
        WHERE ad.id=? AND ad.category='image' AND ad.content_type IN ('image/png','image/jpeg','image/webp','image/gif') AND ad.storage_path IS NOT NULL".
        ($scope!==null?' AND ad.campaign_id=?':'').' FOR UPDATE');
    $query->execute([$trainerId,$id,...($scope!==null?[$scope]:[])]);
    $image = $query->fetch();
    if (!$image || (!$authorize && !$image['assignment_id'])) {
        throw new DomainException('Immagine ARCHIVE non disponibile per questo allenatore.');
    }
    if($scope!==null){
        pokelar_archive_guard_document($pdo,$id,$scope);
        if(!pokelar_archive_storage_allowed($pdo,$image['storage_path'],$scope)||
            (!$authorize&&!pokelar_accessible_archive_documents($pdo,$trainerId,$id,$scope)))throw new DomainException('Immagine ARCHIVE non disponibile.',404);
    }
    if ($image['assignment_id']) return $id;

    // Publish only the chosen image. The source document and its notes keep their original permissions.
    $pdo->prepare("INSERT INTO archive_documents
        (owner_trainer_id,title,category,visibility,content_type,storage_path,original_filename,file_size_bytes,copied_from_doc_id".($scope!==null?',campaign_id':'').")
        VALUES (?,?,'image','restricted',?,?,?,?,?".($scope!==null?',?':'').")")
        ->execute([$trainerId,'Immagine autorizzata · Evidenza TRACE',$image['content_type'],$image['storage_path'],
            $image['original_filename'],$image['file_size_bytes'],$id,...($scope!==null?[$scope]:[])]);
    $copy = (int)$pdo->lastInsertId();
    $pdo->prepare('INSERT INTO archive_document_assignments (document_id,trainer_id,can_copy) VALUES (?,?,0)')
        ->execute([$copy,$trainerId]);
    return $copy;
}

function pokelar_synergy_result(PDO $pdo, array $pair, array $body, int $trainerId, array $defaults = [],?string $scope=null): array
{
    $result = ['title'=>pokelar_synergy_text($body['title'] ?? null,250,true),
        'description'=>pokelar_synergy_text($body['description'] ?? null,12000),'fields'=>[]];
    if (isset($body['fields']) && !is_array($body['fields'])) throw new DomainException('Campi risultato non validi.');
    $raw = array_replace($defaults, $body['fields'] ?? []);
    foreach ($pair['fields'] as $entry) {
        $key = $entry['key'];
        $value = $raw[$key] ?? null;
        if ($value === null || $value === '') continue;
        if ($key === 'imageDocumentId') {
            $result['fields'][$key] = pokelar_synergy_archive_image($pdo, pokelar_synergy_int($value,1,PHP_INT_MAX), $trainerId,true,$scope);
            continue;
        }
        if ($key === 'presences') {
            $result['fields'][$key] = pokelar_synergy_int($value,1,999);
            continue;
        }
        $result['fields'][$key] = pokelar_synergy_text($value);
    }
    $state = $result['fields']['detection'] ?? null;
    if ($state !== null && !in_array($state, ['presence','identified','threat'], true)) {
        throw new DomainException('Stato rilevazione non valido.');
    }
    if ($state === 'identified' && empty($result['fields']['species'])) {
        throw new DomainException('Indica la specie per pubblicare un’identificazione.');
    }
    if ($state === 'presence' && !empty($result['fields']['species'])) $result['fields']['detection'] = 'identified';
    if ($result['description'] === '' && !$result['fields']) throw new DomainException('Inserisci il contenuto del risultato.');
    return $result;
}

function pokelar_synergy_operation_payload(array $row, bool $master): array
{
    $payload = [
        'id'=>(int)$row['id'],'trainerId'=>(int)$row['trainer_id'],'synergyId'=>$row['synergy_id'],
        'target'=>$row['target'],'intention'=>$row['intention'],'status'=>$row['status'],'createdAt'=>$row['created_at'],
        'input'=>pokelar_json_decode_array($row['input_json']),
        'trial'=>pokelar_json_decode_array($row['trial_json']) ?: null,
        'roll'=>pokelar_json_decode_array($row['roll_json']) ?: null,
        'result'=>$row['status'] === 'published' ? pokelar_json_decode_array($row['result_json']) : null,
        'decision'=>$row['decision'],'acknowledged'=>$row['acknowledged_at'] !== null,
        'archiveDocumentId'=>$row['archive_document_id'] !== null ? (int)$row['archive_document_id'] : null,
    ];
    if ($payload['result']) $payload['result']['fields'] = (object)$payload['result']['fields'];
    if ($master) {
        $payload['trainerName'] = $row['trainer_name'] ?? null;
        $payload['trainerCode'] = $row['trnr_code'] ?? null;
    }
    return $payload;
}

function pokelar_synergy_project_operation(PDO $pdo,array $row,bool $master,?string $scope=null):array{
    $p=pokelar_synergy_operation_payload($row,$master);if($scope===null)return $p;
    $tid=(int)$row['trainer_id'];
    $imageAllowed=static function($id)use($pdo,$tid,$scope){
        $r=pokelar_accessible_archive_documents($pdo,$tid,(int)$id,$scope)[0]??null;
        return $r&&pokelar_archive_storage_allowed($pdo,$r['storage_path']??'',$scope);
    };
    if(isset($p['input']['imageDocumentId'])&&!$imageAllowed($p['input']['imageDocumentId']))unset($p['input']['imageDocumentId']);
    if(isset($p['input']['dexScanId'])&&!pokelar_synergy_dex_scan($pdo,$tid,(int)$p['input']['dexScanId'],$scope))unset($p['input']['dexScanId']);
    if(isset($p['input']['subjectOperationId'])){
        $q=$pdo->prepare('SELECT 1 FROM synergy_operations WHERE id=? AND trainer_id=?');$q->execute([$p['input']['subjectOperationId'],$tid]);
        if(!$q->fetchColumn())unset($p['input']['subjectOperationId']);
    }
    if(isset($p['result']['fields']->imageDocumentId)&&!$imageAllowed($p['result']['fields']->imageDocumentId))unset($p['result']['fields']->imageDocumentId);
    if($p['archiveDocumentId']&&!pokelar_accessible_archive_documents($pdo,$tid,$p['archiveDocumentId'],$scope))$p['archiveDocumentId']=null;
    return $p;
}

function pokelar_synergy_operations(PDO $pdo, int $trainerId, bool $master, ?int $before,?string $scope=null): array
{
    $sql = 'SELECT o.*, t.name AS trainer_name, t.trnr_code FROM synergy_operations o JOIN trainers t ON t.id=o.trainer_id WHERE ';
    $filters = $master ? [] : ['o.trainer_id=?'];
    $args = $master ? [] : [$trainerId];
    if($scope!==null){$filters[]='t.campaign_id=?';$args[]=$scope;}
    // Keep active operations separate from paged terminal history.
    $active = "o.status IN ('pending','authorized','rolled')";
    $history = "o.status IN ('published','rejected','cancelled')";
    $prefix = $filters ? implode(' AND ', $filters) . ' AND ' : '';
    $query = $pdo->prepare($sql . $prefix . $history . ($before ? ' AND o.id < ?' : '') . ' ORDER BY o.id DESC LIMIT 51');
    $query->execute($before ? [...$args,$before] : $args);
    $rows = $query->fetchAll();
    $more = count($rows) > 50;
    if ($more) array_pop($rows);
    $next = $more ? (int)end($rows)['id'] : null;
    if (!$before) {
        $query = $pdo->prepare($sql . $prefix . $active . ' ORDER BY o.id DESC');
        $query->execute($args);
        $rows = [...$query->fetchAll(), ...$rows];
    }
    return ['operations'=>array_map(fn(array $row): array => pokelar_synergy_project_operation($pdo,$row,$master,$scope),$rows),
        'nextBefore'=>$next];
}

function pokelar_synergy_lock_trainer(PDO $pdo, int $trainerId,?string $scope=null): void
{
    $query = $pdo->prepare('SELECT id FROM trainers WHERE id=?'.($scope!==null?' AND campaign_id=? AND is_archived=0':'').' FOR UPDATE');
    $query->execute([$trainerId,...($scope!==null?[$scope]:[])]);
    if (!$query->fetchColumn()) throw new DomainException('Allenatore non trovato.', 404);
}

function pokelar_synergy_store_request(PDO $pdo, int $trainerId, array $pair, array $body, bool $detection,?string $scope=null): int
{
    $key = pokelar_synergy_request_key($body);
    pokelar_synergy_lock_trainer($pdo,$trainerId,$scope);
    $lookup = $pdo->prepare('SELECT o.id,o.synergy_id FROM synergy_request_replays r
        JOIN synergy_operations o ON o.id=r.operation_id AND o.trainer_id=r.trainer_id WHERE r.trainer_id=? AND r.request_key=?');
    $lookup->execute([$trainerId,$key]);
    $replay = $lookup->fetch();
    $lookup = $pdo->prepare('SELECT id,synergy_id FROM synergy_operations WHERE trainer_id=? AND request_key=? FOR UPDATE');
    $lookup->execute([$trainerId,$key]);
    if ($replay = $replay ?: $lookup->fetch()) {
        if ($replay['synergy_id'] !== $pair['id']) throw new DomainException('Identificativo già utilizzato.', 409);
        return (int)$replay['id'];
    }
    pokelar_synergy_require_hardware($pdo,$trainerId,$pair['id'],$scope);
    $target = pokelar_synergy_text($body['target'] ?? ($detection ? 'Presenza RADAR' : null),255,true);
    $intention = $detection ? 'Rilevazione inviata dal Master' : pokelar_synergy_text($body['intention'] ?? null,2000,true);
    $input = [];
    if ($pair['resultType'] === 'evidence' && !empty($body['imageDocumentId'])) {
        $input['imageDocumentId'] = pokelar_synergy_archive_image($pdo,pokelar_synergy_int($body['imageDocumentId'],1,PHP_INT_MAX),$trainerId,false,$scope);
    }
    if ($pair['resultType'] === 'biological' && !empty($body['subjectOperationId'])) {
        $query = $pdo->prepare("SELECT target FROM synergy_operations WHERE id=? AND trainer_id=? AND status='published'
            AND synergy_id IN ('DEX+MED','DEX+RADAR')");
        $source = pokelar_synergy_int($body['subjectOperationId'],1,PHP_INT_MAX);
        $query->execute([$source,$trainerId]);
        $sameTarget = $query->fetchColumn();
        if ($sameTarget === false) throw new DomainException('Referto del soggetto non disponibile.');
        $target = $sameTarget;
        $input['subjectOperationId'] = $source;
    }
    if ($pair['resultType'] === 'biological' && !isset($input['subjectOperationId']) && !empty($body['dexScanId'])) {
        $scanId = pokelar_synergy_int($body['dexScanId'],1,PHP_INT_MAX);
        if (!pokelar_synergy_dex_scan($pdo,$trainerId,$scanId,$scope)) throw new DomainException('Scansione DEX non disponibile.');
        $input['dexScanId'] = $scanId;
    }
    $normalize = static fn(string $text): string => mb_strtolower(preg_replace('/\s+/u', ' ', $text));
    $open = $detection ? null : hash('sha256',json_encode([$normalize($target),$normalize($intention),$input],JSON_THROW_ON_ERROR));
    if ($open !== null) {
        $lookup = $pdo->prepare('SELECT id FROM synergy_operations WHERE trainer_id=? AND synergy_id=? AND open_key=? FOR UPDATE');
        $lookup->execute([$trainerId,$pair['id'],$open]);
        if ($existing = $lookup->fetchColumn()) {
            $pdo->prepare('INSERT INTO synergy_request_replays (trainer_id,request_key,operation_id) VALUES (?,?,?)')
                ->execute([$trainerId,$key,$existing]);
            return (int)$existing;
        }
    }
    $result = null;
    if ($detection) {
        if (!is_array($body['result'] ?? null)) throw new DomainException('Risultato non valido.');
        $result = pokelar_synergy_result($pdo,$pair,$body['result'],$trainerId,[],$scope);
        if (empty($result['fields']['detection'])) throw new DomainException('Seleziona lo stato della rilevazione.');
    }
    $pdo->prepare('INSERT INTO synergy_operations (trainer_id,synergy_id,request_key,open_key,status,target,intention,input_json,result_json,published_at)
        VALUES (?,?,?,?,?,?,?,?,?,IF(?,NOW(6),NULL))')->execute([$trainerId,$pair['id'],$key,$open,$detection ? 'published' : 'pending',
        $target,$intention,pokelar_json_encode_nullable($input),pokelar_json_encode_nullable($result),$detection ? 1 : 0]);
    return (int)$pdo->lastInsertId();
}

function pokelar_synergy_dex_scan(PDO $pdo, int $trainerId, int $scanId,?string $scope=null): array
{
    $query = $pdo->prepare('SELECT pokemon_name,dex_number FROM dex_scan_logs WHERE trainer_id=? AND id=?'.($scope!==null?' AND campaign_id=?':''));
    $query->execute([$trainerId,$scanId,...($scope!==null?[$scope]:[])]);
    $scan = $query->fetch();
    return $scan ? ['species'=>$scan['pokemon_name'],'dex'=>$scan['dex_number'] ? 'Voce DEX ' . $scan['dex_number'] : ''] : [];
}

function pokelar_synergy_input_fields(PDO $pdo, int $trainerId, array $input,?string $scope=null): array
{
    if (isset($input['subjectOperationId'])) return pokelar_synergy_reused_fields($pdo,$trainerId,$input['subjectOperationId']);
    if (isset($input['dexScanId'])) return pokelar_synergy_dex_scan($pdo,$trainerId,$input['dexScanId'],$scope);
    return [];
}

function pokelar_synergy_reused_fields(PDO $pdo, int $trainerId, int $subjectId): array
{
    $source = $pdo->prepare("SELECT result_json FROM synergy_operations WHERE id=? AND trainer_id=? AND status='published'
        AND synergy_id IN ('DEX+MED','DEX+RADAR')");
    $source->execute([$subjectId,$trainerId]);
    $previous = pokelar_json_decode_array($source->fetchColumn() ?: null);
    return array_intersect_key($previous['fields'] ?? [],array_flip(['species','dex']));
}

function pokelar_synergy_response_rows(PDO $pdo, string $id,?string $scope=null): array
{
    $stmt = $pdo->prepare('SELECT r.*,synergy_id AS module_id FROM synergy_responses r WHERE synergy_id=?'.
        ($scope!==null?' AND campaign_id=? AND ((trainer_id IS NULL AND trainer_scope_id=0) OR (trainer_id=trainer_scope_id AND EXISTS(SELECT 1 FROM trainers t WHERE t.id=r.trainer_id AND t.campaign_id=r.campaign_id)))':'').' ORDER BY trainer_scope_id,successes');
    $stmt->execute([$id,...($scope!==null?[$scope]:[])]);
    return $stmt->fetchAll();
}

function pokelar_synergy_archive_result(PDO $pdo, array $pair, array $row,?string $scope=null): int
{
    if (!$pair['archive'] || $row['status'] !== 'published') throw new DomainException('Questo risultato non è archiviabile.', 409);
    if ($row['archive_document_id']){
        if($scope!==null&&!pokelar_accessible_archive_documents($pdo,(int)$row['trainer_id'],(int)$row['archive_document_id'],$scope))throw new DomainException('Documento non disponibile.',404);
        return (int)$row['archive_document_id'];
    }
    $result = pokelar_json_decode_array($row['result_json']);
    $content = [$result['description']];
    foreach ($pair['fields'] as $field) {
        $key = $field['key'];
        if ($key !== 'imageDocumentId' && isset($result['fields'][$key])) $content[] = $field['label'] . ' · ' . $result['fields'][$key];
    }
    $trainerId = (int)$row['trainer_id'];
    $image = [];
    if (isset($result['fields']['imageDocumentId'])) {
        $image = pokelar_accessible_archive_documents($pdo,$trainerId,(int)$result['fields']['imageDocumentId'],$scope)[0] ?? [];
        if($scope!==null&&(!$image||!pokelar_archive_storage_allowed($pdo,$image['storage_path']??'',$scope)))throw new DomainException('Immagine non disponibile.',404);
    }
    $pdo->prepare("INSERT INTO archive_documents
        (owner_trainer_id,title,category,visibility,content_type,content_text,storage_path,original_filename,file_size_bytes".($scope!==null?',campaign_id':'').")
        VALUES (?,?,?,'restricted',?,?,?,?,?".($scope!==null?',?':'').")")->execute([$trainerId,$result['title'],$image ? 'image' : 'doc',
        $image['content_type'] ?? 'text/plain',implode("\n\n",array_filter($content)),$image['storage_path'] ?? null,
        $image['original_filename'] ?? null,$image['file_size_bytes'] ?? null,...($scope!==null?[$scope]:[])]);
    $doc = (int)$pdo->lastInsertId();
    $pdo->prepare('INSERT INTO archive_document_assignments (document_id,trainer_id,can_copy) VALUES (?,?,0)')->execute([$doc,$trainerId]);
    return $doc;
}

function pokelar_synergy_mutate(PDO $pdo, array $actor, bool $master, int $operationId, string $action, array $body,?string $scope=null): void
{
    $lookup = $pdo->prepare('SELECT o.trainer_id FROM synergy_operations o JOIN trainers t ON t.id=o.trainer_id WHERE o.id=?'.($scope!==null?' AND t.campaign_id=?':''));
    $lookup->execute([$operationId,...($scope!==null?[$scope]:[])]);
    $owner = (int)$lookup->fetchColumn();
    if (!$owner || (!$master && $owner !== (int)$actor['trainer_id'])) {
        throw new DomainException('Operazione non trovata.', 404);
    }
    pokelar_synergy_lock_trainer($pdo,$owner,$scope);
    $query = $pdo->prepare('SELECT * FROM synergy_operations WHERE id=? FOR UPDATE');
    $query->execute([$operationId]);
    $row = $query->fetch();
    if (!$row || (!$master && (int)$row['trainer_id'] !== (int)$actor['trainer_id'])) {
        throw new DomainException('Operazione non trovata.', 404);
    }
    $pair = pokelar_synergy_pair($row['synergy_id']);
    $trainerId = (int)$row['trainer_id'];
    $status = $row['status'];

    if (!$master && $action === 'ack' && $status === 'published' && $pair['resultType'] === 'detection') {
        $pdo->prepare('UPDATE synergy_operations SET acknowledged_at=COALESCE(acknowledged_at,NOW()) WHERE id=?')->execute([$operationId]);
    } elseif (!$master && $action === 'archive') {
        $doc = pokelar_synergy_archive_result($pdo,$pair,$row,$scope);
        $pdo->prepare('UPDATE synergy_operations SET archive_document_id=? WHERE id=?')->execute([$doc,$operationId]);
    } elseif (!$master && $action === 'roll') {
        if ($row['roll_json']) return;
        if ($status !== 'authorized') throw new DomainException('Prova non autorizzata.', 409);
        pokelar_synergy_require_hardware($pdo,$trainerId,$pair['id'],$scope);
        $trial = pokelar_json_decode_array($row['trial_json']);
        $roll = pokelar_roll_pool($trial['dice']);
        $roll['passed'] = $roll['successes'] >= $trial['difficulty'];
        $pdo->prepare("UPDATE synergy_operations SET status='rolled',roll_json=? WHERE id=?")
            ->execute([pokelar_json_encode_nullable($roll),$operationId]);
    } elseif ($master && $action === 'authorize') {
        if ($status === 'authorized' && $row['trial_json']) return;
        if ($status !== 'pending') throw new DomainException('La richiesta non è in attesa.', 409);
        pokelar_synergy_require_hardware($pdo,$trainerId,$pair['id'],$scope);
        $trial = ['formula'=>pokelar_synergy_text($body['formula'] ?? null,250,true),
            'dice'=>pokelar_synergy_int($body['dice'] ?? null,1,50),
            'difficulty'=>pokelar_synergy_int($body['difficulty'] ?? null,1,50),
            'modifiers'=>pokelar_synergy_text($body['modifiers'] ?? null,1000)];
        $pdo->prepare("UPDATE synergy_operations SET status='authorized',trial_json=? WHERE id=?")
            ->execute([pokelar_json_encode_nullable($trial),$operationId]);
    } elseif ($master && $action === 'publish') {
        if ($status === 'published') return;
        if (!in_array($status,['pending','authorized','rolled'],true)) throw new DomainException('Operazione già chiusa.',409);
        // Publishing a completed trial delivers an acquired result. A direct resolution still requires the hardware.
        if ($status !== 'rolled') pokelar_synergy_require_hardware($pdo,$trainerId,$pair['id'],$scope);
        $input = pokelar_json_decode_array($row['input_json']);
        $defaults = isset($input['imageDocumentId']) ? ['imageDocumentId'=>$input['imageDocumentId']] : [];
        $defaults += pokelar_synergy_input_fields($pdo,$trainerId,$input,$scope);
        if (!is_array($body['result'] ?? null)) throw new DomainException('Risultato non valido.');
        $result = pokelar_synergy_result($pdo,$pair,$body['result'],$trainerId,$defaults,$scope);
        $pdo->prepare("UPDATE synergy_operations SET status='published',open_key=NULL,result_json=?,published_at=NOW(6) WHERE id=?")
            ->execute([pokelar_json_encode_nullable($result),$operationId]);
    } elseif ($master && in_array($action,['reject','cancel'],true)) {
        $next = $action === 'reject' ? 'rejected' : 'cancelled';
        if ($status === $next) return;
        if (!in_array($status,['pending','authorized','rolled'],true)) throw new DomainException('Operazione già chiusa.',409);
        $decision = pokelar_synergy_text($body['reason'] ?? null,2000,$next === 'rejected');
        $pdo->prepare('UPDATE synergy_operations SET status=?,open_key=NULL,decision=? WHERE id=?')->execute([$next,$decision,$operationId]);
    } else {
        throw new DomainException('Azione non disponibile.', 403);
    }
    pokelar_log_operation($pdo,$actor,'synergy_' . $action,'synergy_operation',(string)$operationId,['synergyId'=>$pair['id']],$scope!==null,$scope);
}

function pokelar_synergy_save_response(PDO $pdo, array $pair, array $body,?string $campaign=null): void
{
    $scope = empty($body['trainerId']) ? 0 : pokelar_synergy_int($body['trainerId'],1,PHP_INT_MAX);
    if($campaign!==null&&$scope) pokelar_archive_validate_trainers($pdo,[$scope],$campaign);
    $tier = pokelar_synergy_int($body['successes'] ?? null,0,50);
    $contents = [pokelar_synergy_text($body['successLabel'] ?? null,120,true),
        pokelar_synergy_text($body['title'] ?? null,300,true),pokelar_synergy_text($body['description'] ?? null,12000),
        pokelar_synergy_text($body['telemetry'] ?? null,500),pokelar_synergy_text($body['notes'] ?? null,500),
        !empty($body['isSecret']) ? 1 : 0,!isset($body['isActive']) || $body['isActive'] ? 1 : 0];
    if (isset($body['id'])) {
        $match = [$body['id'],$pair['id'],$scope,$tier,...($campaign!==null?[$campaign]:[])];
        $where=$campaign!==null?' AND campaign_id=?':'';
        $query = $pdo->prepare('SELECT id FROM synergy_responses WHERE id=? AND synergy_id=? AND trainer_scope_id=? AND successes=?'.$where.' FOR UPDATE');
        $query->execute($match);
        if (!$query->fetchColumn()) throw new DomainException('Risposta cambiata. Aggiorna la scheda.',409);
        $pdo->prepare('UPDATE synergy_responses SET success_label=?,title=?,description=?,telemetry=?,notes=?,is_secret=?,is_active=?
            WHERE id=? AND synergy_id=? AND trainer_scope_id=? AND successes=?'.$where)->execute([...$contents,...$match]);
        return;
    }
    try {
        $pdo->prepare('INSERT INTO synergy_responses
            (synergy_id,trainer_id,trainer_scope_id,successes,success_label,title,description,telemetry,notes,is_secret,is_active'.($campaign!==null?',campaign_id':'').')
            VALUES (?,?,?,?,?,?,?,?,?,?,?'.($campaign!==null?',?':'').')')->execute([$pair['id'],$scope ?: null,$scope,$tier,...$contents,...($campaign!==null?[$campaign]:[])]);
    } catch (PDOException $error) {
        if ((int)($error->errorInfo[1] ?? 0) === 1062) throw new DomainException('Esiste già una risposta per questa soglia e destinatario.',409);
        throw $error;
    }
}

function pokelar_synergy_match(string $route):?bool{
    if($route==='/admin/synergies'||str_starts_with($route,'/admin/synergies/'))return true;
    if($route==='/synergies'||str_starts_with($route,'/synergies/'))return false;
    return null;
}
function pokelar_synergy_service(PDO $pdo,array $actor,bool $master,string $method,string $route,array $body,?string $scope=null):array{
    $trainerId = (int)($actor['trainer_id'] ?? 0);
    $path = $master ? substr($route,strlen('/admin/synergies')) : substr($route,strlen('/synergies'));
    if (!pokelar_table_exists($pdo,'synergy_request_replays')) {
        if ($method === 'GET' && ($path === '' || ($master && $path === '/settings'))) {
            return [200,['ready'=>false,'available'=>[],'definitions'=>[],'operations'=>[],'nextBefore'=>null]];
        }
        return [503,['error'=>'Applica la migrazione SQL delle sinergie.']];
    }
    if($scope!==null&&!$pdo->inTransaction())throw new LogicException('Scoped synergy requires context');
        if ($master && $method === 'GET' && $path === '/settings') {
            return [200,['ready'=>true,'definitions'=>array_values(pokelar_synergy_settings($pdo,$scope))]];
        }
        if ($method === 'GET' && $path === '') {
            $before = isset($_GET['before']) ? pokelar_synergy_int($_GET['before'],1,PHP_INT_MAX) : null;
            $dashboard = pokelar_synergy_operations($pdo,$trainerId,$master,$before,$scope);
            if ($master) {
                $dashboard['definitions'] = array_values(pokelar_synergy_settings($pdo,$scope));
                foreach ($dashboard['operations'] as &$operation) {
                    $operation['input']['reusedFields'] = (object)pokelar_synergy_input_fields($pdo,$operation['trainerId'],$operation['input'],$scope);
                }
                unset($operation);
            } else {
                $dashboard['available'] = array_values(pokelar_synergy_available($pdo,$trainerId,false,$scope));
                $latest = $pdo->prepare("SELECT * FROM synergy_operations WHERE trainer_id=? AND synergy_id='DEX+RADAR'
                    AND status='published' AND JSON_VALID(result_json)
                    AND JSON_EXTRACT(result_json,'$.fields.detection') IS NOT NULL ORDER BY published_at DESC,id DESC LIMIT 1");
                $latest->execute([$trainerId]);
                $row = $latest->fetch();
                $dashboard['detection'] = $row ? pokelar_synergy_project_operation($pdo,$row,false,$scope) : null;
                if (!$before) {
                    $recent = $pdo->prepare("SELECT ranked.* FROM (SELECT o.*,
                        ROW_NUMBER() OVER (PARTITION BY synergy_id ORDER BY published_at DESC,id DESC) AS position
                        FROM synergy_operations o WHERE trainer_id=? AND status='published') ranked WHERE ranked.position=1");
                    $recent->execute([$trainerId]);
                    $dashboard['latest'] = array_map(fn(array $result): array =>
                        pokelar_synergy_project_operation($pdo,$result,false,$scope),$recent->fetchAll());
                }
            }
            return [200,['ready'=>true,...$dashboard]];
        }

        if (!$master && $method === 'GET' && $path === '/dex-scans') {
            $query = $pdo->prepare('SELECT id,pokemon_name AS name,dex_number AS dexNumber,created_at AS createdAt
                FROM dex_scan_logs WHERE trainer_id=?'.($scope!==null?' AND campaign_id=?':'').' ORDER BY id DESC LIMIT 50');
            $query->execute([$trainerId,...($scope!==null?[$scope]:[])]);
            return [200,['scans'=>$query->fetchAll()]];
        }

        if ($master && preg_match('~^/([A-Za-z+]+)/responses(?:/(\d+))?$~D',$path,$match)) {
            $pair = pokelar_synergy_pair($match[1]);
            if ($method === 'GET' && !isset($match[2])) return [200,['responses'=>pokelar_synergy_response_rows($pdo,$pair['id'],$scope)]];
            
            if ($method === 'POST' && !isset($match[2])) pokelar_synergy_save_response($pdo,$pair,$body,$scope);
            elseif ($method === 'DELETE' && isset($match[2])) {
                $q=$pdo->prepare('DELETE FROM synergy_responses WHERE id=? AND synergy_id=?'.($scope!==null?' AND campaign_id=?':''));
                $q->execute([(int)$match[2],$pair['id'],...($scope!==null?[$scope]:[])]);
                if($scope!==null&&!$q->rowCount())throw new DomainException('Risposta non disponibile.',404);
            } else throw new DomainException('Azione non disponibile.',404);
            
            if($scope!==null)pokelar_log_operation($pdo,$actor,'synergy_response_'.strtolower($method),'synergy_responses',$pair['id'],[],true,$scope);
            return [200,['ok'=>true]];
        }

        if ($master && $method === 'PUT' && preg_match('~^/([A-Za-z+]+)/settings$~D',$path,$match)) {
            $pair = pokelar_synergy_pair($match[1]);
            $desc=pokelar_synergy_text($body['description']??null,2000,true);$enabled=!empty($body['enabled'])?1:0;
            if($scope===null)$pdo->prepare('INSERT INTO synergy_settings(synergy_id,description,is_enabled) VALUES(?,?,?) ON DUPLICATE KEY UPDATE description=VALUES(description),is_enabled=VALUES(is_enabled)')->execute([$pair['id'],$desc,$enabled]);
            else{
                $q=$pdo->prepare('SELECT 1 FROM synergy_settings WHERE campaign_id=? AND synergy_id=? FOR UPDATE');$q->execute([$scope,$pair['id']]);
                if($q->fetchColumn())$pdo->prepare('UPDATE synergy_settings SET description=?,is_enabled=? WHERE campaign_id=? AND synergy_id=?')->execute([$desc,$enabled,$scope,$pair['id']]);
                else try{$pdo->prepare('INSERT INTO synergy_settings(campaign_id,synergy_id,description,is_enabled) VALUES(?,?,?,?)')->execute([$scope,$pair['id'],$desc,$enabled]);}
                catch(PDOException $e){if((int)($e->errorInfo[1]??0)===1062)throw new DomainException('Chiave sinergia non disponibile prima del cutover.',409);throw $e;}
            }
            if($scope!==null)pokelar_log_operation($pdo,$actor,'synergy_settings','synergy_settings',$pair['id'],[],true,$scope);
            return [200,['ok'=>true]];
        }

        if ($method === 'POST' && ($master ? $path === '/detection' : $path === '/request')) {
            $pair = pokelar_synergy_pair($master ? 'DEX+RADAR' : (string)($body['synergyId'] ?? ''));
            $recipient = $master ? pokelar_synergy_int($body['trainerId'] ?? null,1,PHP_INT_MAX) : $trainerId;
            
            $id = pokelar_synergy_store_request($pdo,$recipient,$pair,$body,$master,$scope);
            
            return [200,['id'=>$id]];
        }
        if ($method === 'POST' && preg_match('~^/operations/(\d+)/([a-z]+)$~D',$path,$match)) {
            
            pokelar_synergy_mutate($pdo,$actor,$master,(int)$match[1],$match[2],$body,$scope);
            
            return [200,['ok'=>true]];
        }
        throw new DomainException('Azione non disponibile.',404);

}
function pokelar_handle_synergies(PDO $pdo,array $cfg,string $method,string $route):void{
    $master=pokelar_synergy_match($route);if($master===null)return;
    $actor=$master?pokelar_require_master($pdo,$cfg):pokelar_require_auth($pdo,$cfg);
    $body=in_array($method,['POST','PUT'],true)?pokelar_read_json_body():[];
    try{
        if($method!=='GET')$pdo->beginTransaction();
        [$status,$payload]=pokelar_synergy_service($pdo,$actor,$master,$method,$route,$body);
        if($pdo->inTransaction())$pdo->commit();
        pokelar_json($status,$payload);
    }catch(DomainException $e){if($pdo->inTransaction())$pdo->rollBack();pokelar_json($e->getCode()?:422,['error'=>$e->getMessage()]);}
    catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();throw $e;}
}
