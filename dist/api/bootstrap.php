<?php
declare(strict_types=1);

$reqPathForHeaders = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
if (!str_contains($reqPathForHeaders, '/api/media/')) {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
}
header('X-Content-Type-Options: nosniff');

/**
 * Carica la configurazione lato server in ordine di priorità:
 * 1. File esterno alla webroot (../../pokelar-config.php o ../../../pokelar-config.php)
 * 2. File locale api/config.local.php (escluso da Git)
 * 3. Variabili d'ambiente PHP/Cloudways
 */
function pokelar_load_config(): array
{
    $candidates = [
        dirname(__DIR__, 2) . '/pokelar-config.php',
        dirname(__DIR__, 3) . '/pokelar-config.php',
        __DIR__ . '/config.local.php',
    ];

    $fileCfg = [];
    foreach ($candidates as $path) {
        if (is_file($path) && is_readable($path)) {
            $loaded = require $path;
            if (is_array($loaded)) {
                $fileCfg = $loaded;
                break;
            }
        }
    }

    $get = static function (string $key, string $default = '') use ($fileCfg): string {
        if (isset($fileCfg[$key]) && $fileCfg[$key] !== '') {
            return (string) $fileCfg[$key];
        }
        $envVal = getenv($key);
        if ($envVal !== false && $envVal !== '') {
            return (string) $envVal;
        }
        return $default;
    };

    $masterEmailsRaw = $get('MASTER_EMAILS', 'claudio.corona.1@gmail.com');
    $masterEmails = array_values(array_filter(array_map(
        static fn(string $e): string => strtolower(trim($e)),
        explode(',', $masterEmailsRaw)
    )));

    // Su Cloudways webroot è public_html/dist -> api si trova in public_html/dist/api
    // dirname(__DIR__, 2) corrisponde a public_html/, quindi public_html/uploads resta persistente tra i deploy.
    $defaultUploadsDir = dirname(__DIR__, 2) . '/uploads';

    return [
        'DB_HOST' => $get('DB_HOST', '127.0.0.1'),
        'DB_PORT' => (int) ($get('DB_PORT', '3306') ?: '3306'),
        'DB_NAME' => $get('DB_NAME', ''),
        'DB_USER' => $get('DB_USER', ''),
        'DB_PASS' => $get('DB_PASS', ''),
        'GOOGLE_OAUTH_CLIENT_ID' => $get(
            'GOOGLE_OAUTH_CLIENT_ID',
            '939731658661-f3d40bqfs54jnsra14bahg7cbs9naals.apps.googleusercontent.com'
        ),
        'SESSION_SECRET' => $get('SESSION_SECRET', ''),
        'MASTER_EMAILS' => $masterEmails,
        'UPLOADS_DIR' => rtrim($get('UPLOADS_DIR', $defaultUploadsDir), '/\\'),
    ];
}

function pokelar_json(int $status, array $payload): never
{
    if (!headers_sent()) {
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    }
    http_response_code($status);
    $json=json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    // Compare only the final authorized response, never a global revision or raw DB state.
    $known=$_SERVER['HTTP_X_POKELAR_SNAPSHOT']??null;
    if ($known!==null && ($_SERVER['REQUEST_METHOD']??'')==='GET' && $status===200
        && !empty($payload['ok']) && is_string($json) && strlen($json)>256) {
        $hash=hash('sha256',$json);
        $json=hash_equals($hash,$known)
            ? json_encode(['ok'=>true,'snapshotMatch'=>$hash])
            : '{"snapshotHash":"'.$hash.'",'.substr($json,1);
    }
    echo $json;
    exit;
}

function pokelar_read_json_body(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        pokelar_json(400, ['ok' => false, 'error' => 'Payload JSON non valido.']);
    }
    return $decoded;
}

function pokelar_get_pdo(array $cfg): PDO
{
    if ($cfg['DB_NAME'] === '' || $cfg['DB_USER'] === '') {
        throw new RuntimeException('Credenziali database MySQL non configurate sul server.');
    }

    $dsn = sprintf(
        'mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
        $cfg['DB_HOST'],
        $cfg['DB_PORT'],
        $cfg['DB_NAME']
    );

    return new PDO($dsn, $cfg['DB_USER'], $cfg['DB_PASS'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
}

function pokelar_base64url_encode(string $data): string
{
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function pokelar_base64url_decode(string $data): string|false
{
    $pad = strlen($data) % 4;
    if ($pad > 0) {
        $data .= str_repeat('=', 4 - $pad);
    }
    return base64_decode(strtr($data, '-_', '+/'), true);
}

function pokelar_effective_secret(array $cfg): string
{
    if ($cfg['SESSION_SECRET'] !== '' && strlen($cfg['SESSION_SECRET']) >= 16) {
        return $cfg['SESSION_SECRET'];
    }
    if ($cfg['DB_PASS'] !== '' || $cfg['DB_NAME'] !== '') {
        return hash('sha256', 'pokelar-session|' . $cfg['DB_HOST'] . '|' . $cfg['DB_NAME'] . '|' . $cfg['DB_PASS']);
    }
    throw new RuntimeException('SESSION_SECRET non configurato sul server.');
}

function pokelar_sign_session(array $cfg, array $claims, int $ttlSeconds = 604800): string
{
    $secret = pokelar_effective_secret($cfg);
    $now = time();
    $payload = array_merge($claims, [
        'iat' => $now,
        'exp' => $now + $ttlSeconds,
    ]);
    $headerB64 = pokelar_base64url_encode(json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
    $payloadB64 = pokelar_base64url_encode(json_encode($payload, JSON_UNESCAPED_UNICODE));
    $sig = hash_hmac('sha256', $headerB64 . '.' . $payloadB64, $secret, true);
    return $headerB64 . '.' . $payloadB64 . '.' . pokelar_base64url_encode($sig);
}

function pokelar_verify_session(array $cfg, string $token): ?array
{
    $parts = explode('.', $token);
    if (count($parts) !== 3) {
        return null;
    }
    [$headerB64, $payloadB64, $sigB64] = $parts;
    try {
        $secret = pokelar_effective_secret($cfg);
    } catch (Throwable) {
        return null;
    }
    $expectedSig = pokelar_base64url_encode(hash_hmac('sha256', $headerB64 . '.' . $payloadB64, $secret, true));
    if (!hash_equals($expectedSig, $sigB64)) {
        return null;
    }
    $decodedPayload = pokelar_base64url_decode($payloadB64);
    if ($decodedPayload === false) {
        return null;
    }
    $claims = json_decode($decodedPayload, true);
    if (!is_array($claims)) {
        return null;
    }
    if (!isset($claims['exp']) || (int) $claims['exp'] < time()) {
        return null;
    }
    return $claims;
}

function pokelar_get_bearer_token(): ?string
{
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if ($header === '' && function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        if (is_array($headers)) {
            foreach ($headers as $k => $v) {
                if (strtolower((string) $k) === 'authorization') {
                    $header = (string) $v;
                    break;
                }
            }
        }
    }
    if (preg_match('/^Bearer\s+(.+)$/i', trim($header), $m)) {
        return trim($m[1]);
    }
    return null;
}

function pokelar_require_auth(PDO $pdo, array $cfg): array
{
    $token = pokelar_get_bearer_token();
    if ($token === null || $token === '') {
        pokelar_json(401, ['ok' => false, 'code' => 'UNAUTHENTICATED', 'error' => 'Sessione assente. Effettua il login con Google.']);
    }
    $claims = pokelar_verify_session($cfg, $token);
    if ($claims === null || empty($claims['email'])) {
        pokelar_json(401, ['ok' => false, 'code' => 'SESSION_EXPIRED', 'error' => 'Sessione scaduta o non valida.']);
    }

    $stmt = $pdo->prepare('SELECT id, google_sub, email, display_name, avatar_url, role, status, trainer_id, access_note FROM app_users WHERE email = ? LIMIT 1');
    $stmt->execute([strtolower(trim((string) $claims['email']))]);
    $user = $stmt->fetch();
    if (!$user) {
        pokelar_json(401, ['ok' => false, 'code' => 'USER_NOT_FOUND', 'error' => 'Utente non registrato.']);
    }

    $isMasterAllowlisted = in_array(strtolower((string) $user['email']), $cfg['MASTER_EMAILS'], true);
    if ($isMasterAllowlisted && ($user['role'] !== 'master' || ($user['status'] ?? 'active') !== 'active')) {
        $upd = $pdo->prepare("UPDATE app_users SET role = 'master', status = 'active' WHERE id = ?");
        $upd->execute([$user['id']]);
        $user['role'] = 'master';
        $user['status'] = 'active';
    }

    $status = (string) ($user['status'] ?? 'active');
    if ($status === 'pending') {
        pokelar_json(403, [
            'ok' => false,
            'code' => 'ACCOUNT_PENDING',
            'error' => 'Account in attesa di approvazione da parte del Game Master.',
        ]);
    }
    if ($status === 'disabled' || $status === 'revoked') {
        pokelar_json(403, [
            'ok' => false,
            'code' => $status === 'revoked' ? 'ACCOUNT_REVOKED' : 'ACCOUNT_DISABLED',
            'error' => 'Accesso revocato o disabilitato dal Game Master.',
        ]);
    }

    return $user;
}

function pokelar_require_master(PDO $pdo, array $cfg): array
{
    $user = pokelar_require_auth($pdo, $cfg);
    if ($user['role'] !== 'master') {
        pokelar_json(403, ['ok' => false, 'code' => 'FORBIDDEN_MASTER_ONLY', 'error' => 'Operazione riservata all\'account Game Master.']);
    }
    return $user;
}

function pokelar_log_operation(
    PDO $pdo,
    ?array $actor,
    string $action,
    string $entityType,
    ?string $entityId = null,
    ?array $details = null,
    bool $required = false,
    ?string $scope = null
): void {
    try {
        $st = $pdo->prepare(
            'INSERT INTO operation_logs (actor_user_id, actor_email, actor_role, action, entity_type, entity_id, details_json'.
            ($scope!==null?',campaign_id':'').') VALUES (?, ?, ?, ?, ?, ?, ?'.($scope!==null?',?':'').')'
        );
        $st->execute([
            $actor['id'] ?? null,
            $actor['email'] ?? null,
            $actor['role'] ?? null,
            substr($action, 0, 120),
            substr($entityType, 0, 64),
            $entityId !== null ? substr($entityId, 0, 64) : null,
            $details !== null ? json_encode($details, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null,
            ...($scope!==null?[$scope]:[]),
        ]);
    } catch (Throwable $error) {
        if ($required||$scope!==null) throw $error;
    }
}

function pokelar_ensure_uploads_dir(array $cfg, string $subdir = ''): string
{
    $base = $cfg['UPLOADS_DIR'];
    if (!is_dir($base)) {
        @mkdir($base, 0755, true);
    }
    $resolved = realpath($base);
    $webroot = realpath($_SERVER['DOCUMENT_ROOT'] ?? '');
    if (!$resolved || !is_writable($resolved) || ($webroot && (
        $resolved === $webroot || str_starts_with($resolved, $webroot . DIRECTORY_SEPARATOR)
    ))) {
        pokelar_json(500, ['ok' => false, 'error' => 'UPLOADS_DIR deve essere scrivibile e fuori dalla webroot.']);
    }
    $htaccess = $base . '/.htaccess';
    if (!is_file($htaccess)) {
        @file_put_contents($htaccess, "Require all denied\n");
    }
    if ($subdir === '') {
        return $base;
    }
    $cleanSub = trim((string) preg_replace('/[^a-zA-Z0-9_-]/', '', $subdir));
    $target = $base . '/' . $cleanSub;
    if (!is_dir($target)) {
        @mkdir($target, 0755, true);
    }
    return $target;
}

function pokelar_resolve_safe_upload_path(array $cfg, string $relativeStoragePath): ?string
{
    $baseReal = realpath($cfg['UPLOADS_DIR']);
    if ($baseReal === false) {
        return null;
    }
    $cleanRel = ltrim(str_replace(['..', '\\'], ['', '/'], $relativeStoragePath), '/');
    $fullReal = realpath($baseReal . DIRECTORY_SEPARATOR . $cleanRel);
    if ($fullReal === false || !str_starts_with($fullReal, $baseReal . DIRECTORY_SEPARATOR) || !is_file($fullReal)) {
        return null;
    }
    return $fullReal;
}

function pokelar_slug(string $raw, string $prefix = 'entry', int $index = 0): string
{
    $ascii = @iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $raw);
    if ($ascii === false) {
        $ascii = $raw;
    }
    $slug = strtolower(trim((string) preg_replace('/[^a-zA-Z0-9]+/', '-', $ascii), '-'));
    return $slug !== '' ? substr($slug, 0, 120) : ($prefix . '-' . $index);
}

function pokelar_http_get_json(string $url, ?string $bearerToken = null): array
{
    $headers = ['Accept: application/json'];
    if ($bearerToken !== null && $bearerToken !== '') {
        $headers[] = 'Authorization: Bearer ' . $bearerToken;
    }

    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 10,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_SSL_VERIFYPEER => true,
        ]);
        $body = curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
    } else {
        $ctx = stream_context_create([
            'http' => [
                'method' => 'GET',
                'timeout' => 10,
                'header' => implode("\r\n", $headers),
                'ignore_errors' => true,
            ],
        ]);
        $body = @file_get_contents($url, false, $ctx);
        $code = 0;
        if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m)) {
            $code = (int) $m[1];
        }
    }

    if (!is_string($body) || $body === '') {
        return ['status' => $code, 'data' => null];
    }
    $decoded = json_decode($body, true);
    return ['status' => $code, 'data' => is_array($decoded) ? $decoded : null];
}
