#!/usr/bin/env bash
# Run only from a trusted checkout. Applies the D1 migrations and, when authorized, publishes the Worker.
set -euo pipefail
umask 077
if [[ "${GITHUB_EVENT_NAME:-}" != workflow_dispatch || "${GITHUB_REF:-}" != refs/heads/cloudflare || "${PREPARE_D1:-}" != yes ]]; then
  echo 'Staging remoto consentito solo da avvio manuale esplicito su cloudflare.' >&2
  exit 1
fi
: "${CLOUDFLARE_API_TOKEN:?Configura il secret CLOUDFLARE_API_TOKEN}"
export WRANGLER_SEND_METRICS=false
wrangler=(npx --yes wrangler@4.50.0)
"${wrangler[@]}" d1 migrations apply DB --remote
if [[ "${PUBLISH_WORKER:-no}" == yes ]]; then
  "${wrangler[@]}" deploy
fi