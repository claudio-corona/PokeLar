# Architettura del ramo Cloudflare

La richiesta parte dalla PWA, attraversa Hono e raggiunge i servizi TypeScript. Il Worker serve gli asset e le API sulla stessa origine. Le operazioni prive di un gestore terminano con 501. Per priorità e copertura consultare la [roadmap](../ROADMAP.md).

## Dove intervenire

| Percorso | Responsabilità |
|---|---|
| `src/main.tsx`, `src/App.tsx` | Avvio React, sessione e navigazione |
| `src/components/` | Console, dispositivo, `touchscreen/`, `locations/`, `battle/`. Riutilizzare il [tema Silph](../SILPH_UI_GUIDELINES.md) |
| `src/services/` | `apiClient.ts`, contesto in `campaignSession.ts`, media, audio, SceneSync e notifiche Cloudflare |
| `src/data/`, `src/types/`, `src/utils/` | Dati e tipi condivisi, trasformazioni per la UI |
| `cloudflare/worker.ts`, `http.ts`, `auth.ts` | Ingresso, middleware, errori, sessione e appartenenza |
| `cloudflare/*-router.ts` | Metodo, percorso, parsing, delega e notifiche. Estendere il router competente |
| `cloudflare/*.ts` | Servizi di dominio, regole, proiezioni e scritture. Riutilizzare le funzioni pure prima di crearne altre |
| `cloudflare/migrations/`, `import.mjs`, `export.php` | [Schema e conversione](DATABASE.md) |
| `packages/mosse-v2-v3/` | Profili e decisioni da confrontare con [le regole](GAME_RULES.md) |

## Richiesta e permessi

1. Wrangler invia prima al Worker `/api` e `/uploads` con i relativi sottopercorsi. Upload diretti negati. Le altre richieste passano ad `ASSETS` con fallback SPA.
2. Hono rimuove il prefisso `/api`. Health verifica l’accesso a D1 e la presenza di membri. La connessione sync usa un ticket. L’accesso Google verifica token, destinatario, scadenza, profilo e account attivo. Le richieste successive usano Bearer e sessione con digest. Il Worker imposta un cookie HttpOnly, Secure e SameSite Strict limitato a `/api/auth/restore`. La scheda conserva in sessionStorage solo un identificatore privo di valore di autenticazione. Alla ricarica il POST di ripristino verifica origine, identificatore, cookie, sessione e account, poi rilegge le campagne autorizzate. La scadenza originale di un’ora resta invariata. Il logout elimina subito il riferimento locale e richiede la revoca su D1 e la cancellazione del cookie.
3. Dopo login e `/auth/me`, il middleware incrocia account, `x-pokelar-campaign` e `x-pokelar-context-revision`. Contesto obsoleto 409, campagna non accessibile o scrittura su archivio 403. Ogni servizio deve verificare ruolo, proprietà e visibilità anche conoscendo l’ID.
4. I 15 router registrati in [worker.ts](../cloudflare/worker.ts) coprono campagna, roster, inventario, dispositivi, ARCHIVE, COM, risorse, attività, battaglie, CAMERA, sinergie, Luoghi, DEX, audio ed entità. La presenza di un router non garantisce tutte le operazioni del frontend.

## Stato, immagini e sincronizzazione

- D1 conserva lo stato autorevole. Le proiezioni giocatore escludono dati Master. In Luoghi tenere distinti posizione fisica, vista Regia e proiezione SILPH LIVE. Usare `locations.ts`, `silph-live.ts` e `map-mask.ts` prima di inviare dati e immagini.
- R2 privato usa il binding `MEDIA`. Controllare l’accesso su ogni lettura, anche per audio, CAMERA, ARCHIVE e ritratti. Le risorse grafiche pubbliche passano dalla lista consentita di `build.mjs`. Verificare sempre origine e licenza prima di aggiungere asset.
- `CampaignRoom` in `sync.ts` usa il binding `ROOMS` e WebSocket con ticket monouso. Invia avvisi mirati o di scena. Le azioni e la rilettura autorizzata viaggiano via HTTP. `cloudflareSync.ts` e `sceneSync.ts` coordinano aggiornamenti e polling. La [proposta SSE](architecture/locations-realtime.md) è storica.
- `src/data/synergies.ts` legge `public/api/module-synergies.json`. Il Worker dichiara separatamente le sinergie in `synergies.ts`. I quattro ID operativi coincidono alla base esaminata (DEX+MED, DEX+RADAR, CAMERA+TRACE, REPAIR+SCAN). Verificare anche autorizzazioni ed effetti nel task 3.05.
- Il Battle Organizer usa `battle-router.ts` e `battle.ts`. Un calcolo isolato in `battle-*.ts` richiede anche validazione del catalogo, applicazione, persistenza, registro e proiezione. Evitare duplicazioni fra planner, frontend e backend.

## Verifiche e ambienti

[Comandi](../README.md) per TypeScript, smoke con SQLite e build. Gli smoke dei singoli calcoli affiancano `cloudflare/smoke.mjs`. I test in `tests/` includono percorsi legacy. Verificare il workflow effettivo prima di attribuire copertura a un ramo.

`wrangler.jsonc` definisce `pokelar-staging`. La build Cloudflare imposta API sulla stessa origine e `VITE_CF_SYNC=1`, esclude la copia integrale di `public/` e controlla i file riservati. [GitHub Actions](../.github/workflows/cloudflare.yml) esegue build, smoke e dry run. Consultare la [procedura staging](../cloudflare/README.md) prima di ogni push. Il workflow Cloudways riguarda altri rami. Nessuna configurazione di produzione Cloudflare è stata validata.

## Confine legacy

`public/api/` contiene il backend PHP di confronto e cataloghi ancora importati dal Worker, fra cui `battle-stat-catalog.json` e `battle-status-catalog.json`. Gli esportatori PHP e MariaDB servono alla preparazione dei dati. Non rimuovere questa cartella finché import, cataloghi e parità funzionale non sono verificati. Il Worker non inoltra chiamate a Cloudways.

Le specifiche R04/R05 in `docs/` conservano contratti e casi limite, anche PHP. Le note in [archive](archive/) conservano passaggi conclusi e procedure storiche. Solo [STATUS](../STATUS.md) indica il turno corrente.
