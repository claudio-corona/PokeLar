# PokeLar · Stato della migrazione Cloudflare

Branch `cloudflare` · base della revisione `b29db11`. Base Gelofaccia `ff7f105`. Nessun deploy o intervento sui dati.

## Lavori in corso

| ID | Agente | Ambito occupato |
|---|---|---|
| 3.01 | Qwen locale | Presa in carico: rotte `/api/progression/{me,pokemon/:id,trainer/:id}` (GET payload + POST azioni) da `pokelar_progression_service`, adattate allo schema D1 (`item_progression`). Include schede salvabili con limiti, punti storici, anteprima e decisione Master su D1. |
| 3.04 | Codex | Verifica dei flussi Entità e Luoghi. |

Codex, Google AI Studio e Qwen locale possono lavorare contemporaneamente su qualsiasi task libero delle fasi 0.00–3.00. Registrare qui solo prese in carico effettive e preservare quelle altrui. Nessun ordine tra macrofasi. Vedi [AGENTS](AGENTS.md) e [ROADMAP](ROADMAP.md). Tutti gli sviluppi futuri sono DEFERRED fino a sblocco esplicito del proprietario.

## Riscontri sul codice pubblicato e lavoro residuo

- **1.08 e 2.01** · [Guida di staging](docs/COLLAUDO_CLOUDFLARE.md) su base `07212fd`. Verificare disponibilità del workflow sul ramo predefinito prima del primo avvio. Staging pubblicato con run 52718773679. Corretto il 503 di login riprodotto su workerd (redirect non supportato). Fix 503 pubblicato (b8d24cb). D1 di staging ha restituito revisioni con suffisso .0. Migrazione 0084 e import corretto, login e refresh verificati con client reale e Google simulato. Resta verifica sullo staging con account reale. Decisioni A–E registrate in [GAME_RULES](docs/GAME_RULES.md). Da controllare anche la gestione dei soli successi dichiarati senza facce.

- **1.06** · Presa in carico rilasciata alla consegna: parità amministrativa residua pubblicata su `cloudflare` (`933d844` + fix `78e07af`, CI staging verde) — CRUD cataloghi Master, rifiuto 409 delle vecchie operazioni per nome di magazzino e mensa, scritture inventario (`PATCH/DELETE /api/admin/inventory/:id`), private workspace (`POST /admin/private-workspace/roll` + note, migrazione 0083) e pulizia campagna (`POST /admin/campaign/cleanup`: conferma, ambiti, transizioni di reset, guardie di ritenzione PHP riprodotte e isolamento), tutti con smoke dedicati nel Worker. Famiglie Luoghi/Entità rimandate a 3.04. Restano verifica media e collaudo D1 su staging.

- **1.05, 2.02–2.04, 3.02** · Integrate le quattro patch su base `fdabe77`. I 14 smoke sono inclusi nella suite Worker. A04 e A05 aggiungono 12 moduli puri, senza sostituire i gestori delle forme già attivi. Riparazioni con schema `0082_repair.sql` e vincolo di campagna, sette rotte Hono registrate e verificate localmente. Gli strumenti di recupero audio restano disponibili come riferimento facoltativo.

- **0.00** · Priorità e coordinamento aggiornati. Collaudo, sicurezza, migrazione finale, ripristino e rilascio rientrano nelle fasi attive.
- **1.00** · Ingresso Hono presente. In `cloudflare/worker.ts` le rotte non gestite terminano in 501. Per 1.07 confrontare le richieste effettive delle viste con gli handler. Google simulato e revoche verificati localmente, restano OAuth reale dopo refresh, amministrazione su D1 e prove multiplayer in staging.
- **1.04–1.05** · CI su `dbd0820` con 16.511 righe e 30 oggetti verificati. Due effetti senza allenatore conservati senza riattivazione. I 106 media differiti restano da confrontare su copia completa con `--audit-staging`. Il proprietario ricaricherà manualmente la musica tramite Regia Audio. Escluso il recupero delle parti MariaDB. Verificare in staging con una traccia di prova che i riferimenti senza file nel mixer importato non impediscano il salvataggio. Conservare la configurazione originale fino alla verifica.
- **2.00** · Torre di Comando, Pancialterna e Accendilotta provate localmente. Gelofaccia verificata localmente per assorbimento, replay, cambio dei PS massimi, persistenza nel profilo e recupero con neve. Stato Zen verificato in SQLite per entrambe le forme, soglia PS, replay e persistenza. Scadenza a mezzanotte di Roma verificata ai cambi di ora. Banco verificato localmente con scelta Master, replay, cura durante attesa e rango temporaneo. Sciamefusione verificata per progressione su due round e rientro senza ripetere la cura. Restano selvatici e D1. In `cloudflare/battle.ts` rimangono risposte 501 per combinazioni di effetti con bersagli multipli, contrasti e immunità. Verificare i casi approvati e le decisioni aperte in [GAME_RULES](docs/GAME_RULES.md).
- **3.01–3.03** · Verificare progressione, evoluzioni e inventari. Training su schema 0075 con catalogo, sessioni, tiri, storico e cinque POST in `cloudflare/activities-router.ts`. Qwen ha completato il confronto dei contratti e TypeScript su `b29db11`. Restano prova nel Worker con D1, collaudo riparazioni su D1 e integrazione raccolta e crafting.
- **3.04–3.07** · Cambio e rimozione copertine verificati su upload validati, con controllo campagna e revisione. Per assegnare media importati serve una mappa con proiezione generata. `cloudflare/distribution-admin.ts` rifiuta `bind` e `associate`. Confrontati i nove accessi e i dodici tipi di puzzle. I documenti escludono tre minigiochi come in PHP. Verificata in SQLite la visibilità LIVE per due osservatori, con esclusione dei POI fuori mappa e dei comandi del contenitore. Per 3.06 mantenere il saldo unico nella sorgente storica e verificare anche il percorso giocatore prima di abilitare la riconciliazione. Verificare su D1 LIVE, moduli, dispositivi e riconnessione audio. Un ramo 501 va confrontato con i flussi supportati prima di estendere il codice.

## 1.07 · Verifica copertura API (esito Qwen locale)

Verifica eseguita sulla base `ff7f105`, ri-confermata su `67d908d` (i commit successivi toccano solo l'interno di battle, non router o chiamate frontend). Metodo: estrazione delle ~190 chiamate frontend (`apiRequest`, `campaignSession.scoped`, `client.scoped`, `client.platform`) e confronto con le ~186 rotte realmente registrate dai 15 router montati in `cloudflare/worker.ts` più le rotte di `createApi` (`http.ts`). Semantica di match di Hono 5 verificata con test locale. Il fallback `GET *` di `resourcesRouter` è escluso dal conteggio: serve solo letture GET con riga presente in `resources` (snapshot R2); il resto del traffico è coperto solo da rotte reali. Nessun riferimento PHP/MariaDB diretto nel frontend; unico fetch esterno `pokeapi.co` (`pokeApiItemService.ts:935`), fuori perimetro.

Coperti da rotte reali o per progetto: piattaforma (inclusi `PUT/DELETE /platform/campaigns/:id/masters/:id` via `platform.on` e il POST catalogo limitato a `items` dalla UI), media (asset/archive/camera/portrait/cover/terminal, `/admin/upload`, `/player/avatar-upload`, `/player/avatar`), `/master/bootstrap` (fallback per progetto), battle, attività (history/invites/cf/training, `cf/receipt/:key`), `entities/:id/terminal`, trainer (modules transfer, pokemon vitals/transfer/gift, peers slots), `progression/rules`, locations (GET, me, actions, map-history, silph-live, avatar), campagna (config, `rest/:id` via `ALL`, feed, time, effects), `modules/operations`, dex, roster, inventory equip.

Gap veri (viste montate raggiungibili → 501), per task proprietario:

- **1.06** parità amministrativa (residuo): chiusi anche `PATCH/DELETE /api/admin/inventory/:id`, `POST /api/admin/private-workspace/roll` + `PUT .../notes` (migrazione 0083) e `POST /api/admin/campaign/cleanup` (conferma, ambiti, transizioni di reset, guardie di ritenzione PHP riprodotte come NOT EXISTS statici e isolamento, con smoke dedicato). Famiglie Luoghi/Entità (`POST /api/admin/locations`, `PUT/DELETE /api/admin/locations/:id`, `DELETE /api/admin/location-loot/:id`, `GET /api/admin/requests`) rimandate a 3.04. Chiusi in precedenza: CRUD Master `{abilities,items,moves,move-properties,natures,species}` (+`/:id`) e `POST /api/warehouse/withdraw` / `POST /api/mensa/purchase` (contratto di distribuzione a nome dismessa).
- **3.01** progressione: `GET/POST /api/progression/{me,pokemon/:id,trainer/:id}` (registrato solo `/rules`).
- **3.02** · Catalogo giocatore e Master, configurazione, anteprima, avvio, conclusione e riconciliazione REPAIR su 0082. Verificati in SQLite replay, addebito UT, isolamento, sospensione e revisione Master obsoleta. Il blocco per attività in corso riguarda solo REPAIR. Resta `POST /api/activities/skill/roll`. Per questa rotta e 3.01 è disponibile il modulo puro `cloudflare/progression-planner.ts` con smoke, da collegare alle rotte di competenza di Qwen per la progressione.
- **3.04** luoghi e terminali: `PATCH /api/admin/location-live/requests/:id` — la rotta è registrata solo come `PUT` (mismatch di metodo); `GET /api/admin/location-preview/:viewer`; `GET/POST /api/rocket/terminal` (RocketTouchScreen).
- **Da assegnare**: `POST /api/player/screensaver-upload` (screensaver personalizzato, `PokelarChassis`).

Codice morto nel client (funzioni senza uso nei componenti montati → non percorsi necessari): import-csv, CRUD admin warehouse/mensa (+movimenti/transazioni), diagnostics e migrazioni additive, transfer inventario, update/save loot, `fetchRocketTerminal`.

1.07 non si chiude DONE finché i gap sopra restano aperti: dopo i fix di 1.06/3.01/3.02/3.04 ri-eseguire la verifica e chiudere. Stato task: IMPLEMENTED (verifica eseguita e mappata).

## Decisioni e rilascio

Servono conferme sui casi di regole dubbi e sulle eventuali esclusioni di associazioni storiche. Restano da verificare staging, collaudo 3.08 e procedura di migrazione e ripristino 1.09. Produzione 1.10 non autorizzata. Conservare il precedente ambiente fino a verifica e approvazione separata della dismissione. Il completamento della migrazione non sblocca le espansioni.
