#!/usr/bin/env bash
set -euo pipefail

usage() {
    cat <<'HELP'
Uso: upgrade_db_3_0_legacy.sh CONFIG_PHP NOME_DATABASE [--apply --backup-verified]

Da un checkout sorgente PokéLar, con PHP CLI e pdo_mysql.
CONFIG_PHP è il file pokelar-config.php privato usato da Cloudways.
Senza opzioni esegue solo controlli sullo schema. L'upgrade richiede
manutenzione attiva e un backup di DB, configurazione e media già
verificato con ripristino isolato. Si applica alla build legacy.
HELP
}

if [[ ${1:-} == --help ]]; then
    usage
    exit 0
fi
if [[ $# != 2 ]] && [[ $# != 4 || $3 != --apply || $4 != --backup-verified ]]; then
    usage >&2
    exit 2
fi
if [[ ! -r $1 || ! -f $1 ]]; then
    printf 'File di configurazione non leggibile.\n' >&2
    exit 2
fi

repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
config=$(realpath -- "$1")
php -- "$repo" "$config" "$2" "${3:-}" <<'PHP'
<?php
declare(strict_types=1);

try {
    [, $repo, $config, $database, $apply] = $argv;
    require_once "$repo/public/api/bootstrap.php";
    require_once "$repo/public/api/campaign_http.php";
    require_once "$repo/public/api/schema_readiness.php";
    require_once "$repo/public/api/schema_migrator.php";

    $cfg = require $config;
    if (!is_array($cfg) || $database === '' || ($cfg['DB_NAME'] ?? '') !== $database) {
        throw new LogicException('Il nome del database deve coincidere con DB_NAME nel file privato.');
    }
    $camMode = ($cfg['CAM_API_MODE'] ?? '') ?: (getenv('CAM_API_MODE') ?: 'legacy');
    if ($camMode !== 'legacy') {
        throw new LogicException('Il database deve essere configurato in modalità legacy.');
    }
    $pdo = pokelar_get_pdo($cfg + ['DB_HOST' => '127.0.0.1', 'DB_PORT' => 3306, 'DB_USER' => '', 'DB_PASS' => '']);
    if ($pdo->query('SELECT DATABASE()')->fetchColumn() !== $database) {
        throw new LogicException('Il database selezionato non coincide con quello richiesto.');
    }
    if (!str_contains((string)$pdo->query('SELECT VERSION()')->fetchColumn(), 'MariaDB')) {
        throw new LogicException('Questo aggiornamento richiede MariaDB.');
    }
    if ((int)$pdo->query("SELECT COUNT(*) FROM campaign_config WHERE BINARY id='master'")->fetchColumn() !== 1
        || !pokelar_cam_legacy_safe($pdo)) {
        throw new LogicException('Stato CAM incompatibile con la build legacy.');
    }
    $missing = array_keys(array_filter(pokelar_feature_readiness($pdo), static fn(bool $ready): bool => !$ready));
    if ($missing) {
        throw new LogicException('Prerequisiti DB mancanti: ' . implode(', ', $missing));
    }

    $files = [
        '2026_12_08_master_private_workspace.sql',
        '2026_12_09_pokemon_ball_column.sql',
    ];
    $migrations = [];
    foreach ($files as $file) {
        $sql = file_get_contents("$repo/database/migrations/$file");
        if ($sql === false || trim($sql) === '') {
            throw new LogicException("Migrazione non leggibile: $file");
        }
        $migrations[$file] = $sql;
    }

    if ($apply === '') {
        fwrite(STDOUT, "Preflight completato. Migrazioni additive previste:\n" . implode("\n", $files) . "\n");
        exit(0);
    }
    foreach ($migrations as $file => $sql) {
        fwrite(STDOUT, "Applico $file\n");
        $pdo->exec($sql);
    }
    foreach (['campaign_id', 'user_id', 'notes', 'notes_revision', 'rolls_json'] as $column) {
        if (!pokelar_col_exists($pdo, 'master_private_workspace', $column)) {
            throw new LogicException("Verifica fallita per master_private_workspace.$column.");
        }
    }
    if (!pokelar_col_exists($pdo, 'trainer_pokemon', 'pokeball_item_id')) {
        throw new LogicException('Verifica fallita per trainer_pokemon.pokeball_item_id.');
    }
    fwrite(STDOUT, "Schema verificato.\n");
} catch (LogicException $error) {
    fwrite(STDERR, $error->getMessage() . "\n");
    exit(1);
} catch (Throwable $error) {
    fwrite(STDERR, "Operazione interrotta (" . get_class($error) . "). Verificare lo stato prima di riaprire l'app.\n");
    exit(1);
}
PHP
