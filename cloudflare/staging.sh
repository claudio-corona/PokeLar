#!/usr/bin/env bash
# Run only from a trusted checkout. The disposable MariaDB has no network listener.
set -euo pipefail
umask 077
if [[ "${IMPORT_INITIAL_DATA:-}" != verify ]]; then
  : "${CLOUDFLARE_API_TOKEN:?Configura il secret CLOUDFLARE_API_TOKEN}"
fi
work=$(mktemp -d)
container="pokelar-source-${RANDOM}-$$"
cleanup() {
  docker rm -f "$container" >/dev/null 2>&1 || true
  rm -rf -- "$work"
}
trap cleanup EXIT
export WRANGLER_SEND_METRICS=false
wrangler=(npx --yes wrangler@4.50.0)
if [[ "${IMPORT_INITIAL_DATA:-}" == yes || "${IMPORT_INITIAL_DATA:-}" == verify ]]; then
  # Only the reviewed source snapshot, never a floating branch or arbitrary URL.
  sha=e82de1e993740fdc774b752a0a76c0fbe74de482
  gh api -H 'Accept: application/vnd.github.raw+json' "repos/claudio-corona/PokeLar/git/blobs/$sha" > "$work/source.sql"
  [[ "$(git hash-object "$work/source.sql")" == "$sha" ]]
  mkdir "$work/socket"
  docker run -d --name "$container" --network none -v "$work/socket:/run/mysqld" \
    -e MARIADB_ALLOW_EMPTY_ROOT_PASSWORD=1 -e MARIADB_DATABASE=pokelar mariadb:10.11 --skip-networking >/dev/null
  for i in {1..60}; do
    if docker exec "$container" sh -c 'test "$(cat /proc/1/comm)" = mariadbd && mariadb-admin -uroot ping' >/dev/null 2>&1; then break; fi
    sleep 1
  done
  docker exec -i "$container" mariadb --binary-mode -uroot pokelar < "$work/source.sql" 2>"$work/mysql.log" || { echo 'Ripristino temporaneo fallito'; exit 1; }
  docker exec "$container" mariadb -uroot -e "CREATE USER 'reader'@'localhost' IDENTIFIED BY ''; GRANT SELECT ON pokelar.* TO 'reader'@'localhost';"
  DB_USER=reader DB_HOST=localhost DB_NAME=pokelar UPLOADS_DIR="$work/uploads" php -d memory_limit=512M \
    -d pdo_mysql.default_socket="$work/socket/mysqld.sock" cloudflare/export.php "$work/private" --defer-media >"$work/export.log" 2>&1 || { echo 'Conversione non riuscita'; exit 1; }
  node cloudflare/import.mjs "$work/private" --check
  if [[ "$IMPORT_INITIAL_DATA" == verify ]]; then exit 0; fi
fi
"${wrangler[@]}" d1 migrations apply DB --remote
if [[ "${IMPORT_INITIAL_DATA:-}" == "yes" ]]; then
  node cloudflare/import.mjs "$work/private" --apply-staging
fi
"${wrangler[@]}" deploy
