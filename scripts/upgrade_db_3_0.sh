#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 3 || ( ${1:-} != --manifest-template && ${1:-} != --apply-to-copy && ${1:-} != --staging-manifest && ${1:-} != --apply-to-staging && ${1:-} != --diagnose-staging ) ]]; then
    cat <<'HELP'
Uso su copia isolata di MariaDB:
  upgrade_db_3_0.sh --manifest-template CONFIG_PHP NOME_DATABASE
  upgrade_db_3_0.sh --apply-to-copy CONFIG_PHP NOME_DATABASE

CONFIG_PHP contiene i parametri DB della copia. Nessun manifesto necessario. Collegamento tramite socket locale
(DB_HOST=localhost, eventuale DB_SOCKET) con MariaDB avviato senza rete.

Hosting condiviso: --staging-manifest CONFIG_PHP NOME_DATABASE
                    --apply-to-staging CONFIG_PHP NOME_DATABASE
                    --diagnose-staging CONFIG_PHP NOME_DATABASE (sola lettura)
Richiede CAM_STAGING_DATABASE, CAM_PRODUCTION_DATABASE distinti, account DB
limitato allo staging e, per applicare, CAM_STAGING_MAINTENANCE_CONFIRMED=true.
Tutti i cataloghi sono universali; nessun deploy o cutover.
Le opzioni *-manifest sono alias di diagnostica in sola lettura.
HELP
    if [[ ${1:-} == --help ]]; then exit 0; fi
    exit 2
fi

repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
exec php -d display_errors=stderr "$repo/scripts/upgrade_db_3_0.php" "$@"
