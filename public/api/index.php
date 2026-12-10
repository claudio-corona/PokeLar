<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/schema_migrator.php';
require_once __DIR__ . '/schema_readiness.php';
require_once __DIR__ . '/media_routes.php';
require_once __DIR__ . '/db_ops.php';
require_once __DIR__ . '/admin_routes.php';
require_once __DIR__ . '/progression.php';
require_once __DIR__ . '/type_effectiveness.php';
require_once __DIR__ . '/battle_routes.php';
require_once __DIR__ . '/com_routes.php';
require_once __DIR__ . '/synergy_routes.php';
require_once __DIR__ . '/campaign_http.php';
require_once __DIR__ . '/master_private_workspace.php';

set_exception_handler(static function (Throwable $error): void {
    if ($error instanceof PokelarCamDenied) pokelar_json($error->httpStatus,['ok'=>false,'code'=>$error->reason,'error'=>$error->getMessage()]);
    error_log('Pokelar API failure: ' . get_class($error));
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

// PokéLar 3.0 has a single HTTP router. Campaign ownership is always
// resolved from the authenticated account and the selected campaign.
try {
    $pdo = pokelar_get_pdo($cfg);
    pokelar_cam_schema_guard($pdo,$cfg);
} catch (Throwable $e) {
    error_log('Pokelar database/configuration unavailable: '.get_class($e));
    pokelar_json(503,['ok'=>false,'dbConnected'=>isset($pdo),'schemaReady'=>false,
        'error'=>'Database o configurazione PokéLar 3.0 non disponibile.']);
}
if ($method==='GET' && $route==='/health') {
    // Public readiness must not expose campaign or account statistics.
    pokelar_json(200,['ok'=>true,'backend'=>'cloudways-php','dbConnected'=>true,'schemaReady'=>true]);
}
pokelar_cam_dispatch($pdo,$cfg,$method,$route);
