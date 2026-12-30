#!/usr/bin/env bash
# Run only from a trusted checkout. The disposable MariaDB has no network listener.
set -euo pipefail
umask 077
if [[ "${IMPORT_INITIAL_DATA:-}" != verify ]]; then
  if [[ "${GITHUB_EVENT_NAME:-}" != workflow_dispatch || "${GITHUB_REF:-}" != refs/heads/cloudflare || "${PREPARE_D1:-}" != yes ]]; then
    echo 'Staging remoto consentito solo da avvio manuale esplicito su cloudflare.' >&2
    exit 1
  fi
  : "${CLOUDFLARE_API_TOKEN:?Configura il secret CLOUDFLARE_API_TOKEN}"
fi
work=$(mktemp -d)
container="pokelar-source-${RANDOM}-$$"
cleanup() {
  docker exec -u 0 "$container" sh -c 'chown "$1:$2" /run/mysqld' sh "$(id -u)" "$(id -g)" >/dev/null 2>&1 || true
  docker rm -f "$container" >/dev/null 2>&1 || true
  rm -rf -- "$work"
}
trap cleanup EXIT
export WRANGLER_SEND_METRICS=false
wrangler=(npx --yes wrangler@4.50.0)
if [[ "${IMPORT_INITIAL_DATA:-}" != verify && "${IMPORT_INITIAL_DATA:-}" != media && "$IMPORT_INITIAL_DATA" != content ]]; then
  "${wrangler[@]}" d1 migrations apply DB --remote
  if [[ "${IMPORT_INITIAL_DATA:-}" != yes ]]; then IMPORT_INITIAL_DATA=$(node cloudflare/needs-stock.mjs); fi
fi
if [[ "${IMPORT_INITIAL_DATA:-}" == content || "$IMPORT_INITIAL_DATA" == media || "${IMPORT_INITIAL_DATA:-}" == stock || "${IMPORT_INITIAL_DATA:-}" == yes || "${IMPORT_INITIAL_DATA:-}" == verify ]]; then
  # Only the reviewed source snapshot, never a floating branch or arbitrary URL.
  sha=e82de1e993740fdc774b752a0a76c0fbe74de482
  gh api -H 'Accept: application/vnd.github.raw+json' "repos/claudio-corona/PokeLar/git/blobs/$sha" > "$work/source.sql"
  [[ "$(git hash-object "$work/source.sql")" == "$sha" ]]
  mkdir "$work/socket"
  image=mariadb:10.11
  if ! docker pull -q "$image" >/dev/null; then
    image=mirror.gcr.io/library/mariadb:10.11
    docker pull -q "$image" >/dev/null
  fi
  docker run -d --name "$container" --network none -v "$work/socket:/run/mysqld" \
    -e MARIADB_ALLOW_EMPTY_ROOT_PASSWORD=1 -e MARIADB_DATABASE=pokelar "$image" --skip-networking >/dev/null
  for i in {1..60}; do
    if docker exec "$container" sh -c 'test "$(cat /proc/1/comm)" = mariadbd && mariadb-admin -uroot ping' >/dev/null 2>&1; then break; fi
    sleep 1
  done
  docker exec -u 0 "$container" chmod 755 /run/mysqld
  docker exec -u 0 "$container" chmod 777 /run/mysqld/mysqld.sock
  php -r 'if (!extension_loaded("pdo_mysql") || !extension_loaded("mbstring")) exit(1);' || { echo 'Estensioni PHP mancanti'; exit 1; }
  flags=(--defer-media)
  if [[ "$IMPORT_INITIAL_DATA" == media || "$IMPORT_INITIAL_DATA" == content ]]; then
    php -r 'exit(extension_loaded("gd") ? 0 : 1);'
    python3 cloudflare/staging-media.py "$work" "$IMPORT_INITIAL_DATA"
    flags=()
  fi
  docker exec -i "$container" mariadb --binary-mode -uroot pokelar < "$work/source.sql" 2>"$work/mysql.log" || { echo 'Ripristino temporaneo fallito'; exit 1; }
  docker exec "$container" mariadb -uroot -e "CREATE USER 'reader'@'localhost' IDENTIFIED BY ''; GRANT SELECT ON pokelar.* TO 'reader'@'localhost';"
  DB_USER=reader DB_HOST=localhost DB_NAME=pokelar UPLOADS_DIR="$work/uploads" php -d memory_limit=512M \
    -d pdo_mysql.default_socket="$work/socket/mysqld.sock" cloudflare/export.php "$work/private" "${flags[@]}" >"$work/export.log" 2>&1 || { echo 'Conversione non riuscita'
    grep -Eo 'SQLSTATE\[[A-Z0-9]+\]|[a-z_]+\.php on line [0-9]+|[a-z_]+\.php:[0-9]+|[a-z_]+\.php\([0-9]+\)' "$work/export.log" | head -8 || true
    exit 1; }
  node cloudflare/import.mjs "$work/private" --check
  if [[ "$IMPORT_INITIAL_DATA" == media ]]; then node cloudflare/import.mjs "$work/private" --append-media --skip-changed-maps; exit 0; fi
  if [[ "$IMPORT_INITIAL_DATA" == verify && "${SAVE_BASELINE:-}" == yes ]]; then
    cp "$work/private/rows.jsonl" "$RUNNER_TEMP/base-content.jsonl"
  fi
  if [[ "$IMPORT_INITIAL_DATA" == content ]]; then
    node cloudflare/import.mjs "$work/private" --content "$RUNNER_TEMP/base-content.jsonl"
    exit 0
  fi
  if [[ "$IMPORT_INITIAL_DATA" == verify ]]; then exit 0; fi
fi
if [[ "${IMPORT_INITIAL_DATA:-}" == "yes" ]]; then
  node cloudflare/import.mjs "$work/private" --apply-staging
elif [[ "${IMPORT_INITIAL_DATA:-}" == stock ]]; then
  node cloudflare/import.mjs "$work/private" --stock
fi
if [[ "${PUBLISH_WORKER:-no}" == yes ]]; then
  "${wrangler[@]}" deploy
fi
