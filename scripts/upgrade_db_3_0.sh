#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 3 || ( ${1:-} != --manifest-template && ${1:-} != --apply-to-copy ) ]]; then
    cat <<'HELP'
Uso su copia isolata di MariaDB:
  upgrade_db_3_0.sh --manifest-template CONFIG_PHP NOME_DATABASE
  upgrade_db_3_0.sh --apply-to-copy CONFIG_PHP NOME_DATABASE

CONFIG_PHP contiene i parametri DB della copia e CAM_MIGRATION_MANIFEST, il
percorso del manifesto privato verificato. Collegamento tramite socket locale
(DB_HOST=localhost, eventuale DB_SOCKET) con MariaDB avviato senza rete.
HELP
    if [[ ${1:-} == --help ]]; then exit 0; fi
    exit 2
fi

repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
exec php -d display_errors=stderr "$repo/scripts/upgrade_db_3_0.php" "$@"
