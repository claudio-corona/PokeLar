# PokeLar 5.0

PWA per gestire campagne Pokérole, schede, esplorazione e combattimenti dalle viste Master e giocatore.

App nativa Cloudflare: React 19, TypeScript, Vite, Tailwind, Workers con Hono, D1, R2 e Durable Objects. Il ramo `cloudflare` è il riferimento per lo sviluppo; la migrazione dal vecchio ambiente PHP/MariaDB è chiusa.

## Sviluppo locale

Usare Node 24 e npm dalla radice. Per lo smoke serve anche ImageMagick.

```sh
npm ci
npm ci --prefix cloudflare
npm run dev
```

Aprire `http://localhost:3000`. Vite avvia il frontend. Per login e dati serve anche un backend configurato con origine OAuth autorizzata.

## Controlli e build

| Comando | Scopo |
|---|---|
| `npm run lint` | TypeScript frontend |
| `npx tsc -p cloudflare` | TypeScript Worker |
| `node cloudflare/smoke.mjs` | Smoke Worker e SQLite locale |
| `npm run build:cloudflare` | PWA per Workers Assets in `dist-cloudflare` |
| `npx --yes wrangler@4.50.0 deploy --dry-run` | Controllo del pacchetto Worker senza pubblicazione |

`wrangler.jsonc` punta allo staging. I push eseguono solo verifiche. La preparazione di D1 richiede un avvio manuale. La pubblicazione del Worker è manuale e richiede autorizzazione.

[Stato](STATUS.md) · [Roadmap](ROADMAP.md) · [Agenti](AGENTS.md) · [Architettura](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [Regole](docs/GAME_RULES.md) · [Collaudo Cloudflare](docs/COLLAUDO_CLOUDFLARE.md)
