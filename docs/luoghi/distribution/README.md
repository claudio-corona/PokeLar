# Distribuzione — prototipo isolato v0.1 (H1–H3)

7 dicembre 2026. **Decisioni funzionali approvate:** [DISTRIBUZIONE.md](../DISTRIBUZIONE.md). Raccordo con [regia](../../coordination/README.md), [Entità](../../entities/ENTITA.md), [Luoghi v0.4](../prototypes/V04.md). È materiale per Codex, non codice registrato nel runtime. Nessun dato di campagna, nessuna dipendenza aggiuntiva, nessuna esecuzione SQL.

## Codice disponibile

| File | Scopo |
|---|---|
| `php/Distribution.php` | Input stretti, policy H2/H3, servizio con coda/receipt, accesso e proiezione autorizzata, rivalidazione e idempotenza |
| `php/Routes.php` | Adapter HTTP isolato per submit PG e decisione Master; 202 pending, 200 terminale, 400/403/404/409 |
| `php/LegacyPlan.php` | Piano puro di associazione delle righe legacy; chiave origine (sorgente, ID), fingerprint, rilevazione conflitti; nessuna copia delle quantità |
| `ts/distribution.ts` | DTO candidati, selezione articolo, richiesta stabile, esiti UI e refresh inventario canonico |
| `sql/00_preflight_candidate.sql` | Diagnostica SQL read-only da eseguire solo in preflight autorizzato; non eseguita |
| `fixtures/sample.json` | Due stanze, due servizi, due PG, articolo comune e dati esclusivamente sintetici |
| `tests/` | MemoryStore transazionale simulato, test PHP/TS e runner |

## Test realmente svolti

Da questa cartella: `bash tests/run.sh` (PHP CLI, Node e tsc disponibili). Ambiente verificato: PHP 8.4.24, Node 22.16.0, TypeScript 5.8.3. Compilazione strict e lint PHP positivi.

- 124 asserzioni sul servizio/distribuzione, 18 sul piano legacy, 29 TypeScript: **171 asserzioni passate**.
- Rieseguita la suite cumulativa Luoghi v0.4 (ZIP precedente): **300 asserzioni passate**, test GD pixel encode/decode saltato per estensione assente. Nessuna modifica ai prototipi v0.4.
- Le prove di competizione sono seriali (due richieste per l'ultima unità) e il rollback usa un double in memoria. Non sono test di lock, deadlock, isolamento SQL, browser o concorrenza reale. Non è stato eseguito SQL.

| Scenario | Copertura / gate residuo |
|---|---|
| D01 libero stessa stanza | Test servizio, stock e Borsa simulati |
| D02 pending, approvazione/rifiuto | Test servizio + HTTP; nessuna mutazione prima di approvazione |
| D03 stanza errata, MAP remoto | Test contesto canonico; route legacy ancora da adeguare |
| D04 catalogo remoto e note | Test allowlist/deny; bundle legacy da filtrare |
| D05 istanze indipendenti | Test stesso articolo e row ID in due istanze |
| D06 ultimo articolo/retry | Test seriale e hash; concorrenza DB reale aperta |
| D07 policy, ACL, posizione, stock, prezzo, account, fondi, battaglia | Test annullamento conservativo e rollback |
| D08 E18 / Foraging | Test rifiuto sorgente loot; gate integrazione AS-01/02, nessun bypass |
| D09 migrazione | Planner puro idempotente e conflitti; DDL/backfill/DB non eseguiti |
| D10 deposito/consumo/vendita | Solo esclusione payload non ammessi; regressione runtime da collaudare |

## Contratto di integrazione (candidato, non implementato)

Il server verifica `app_users` e ricava attore/allenatore; non accetta `role`, `trainerId`, `locationId`, stock o approvazione dal body. `Store::station` risolve l'istanza canonica e il POI, disponibilità, ACL, eventuale policy dispositivo/ACCESS secondo R04; nessun bypass tramite consultazione MAP o movimento libero. `Store::trainer` risolve presenza effettiva nella stanza più specifica, tipo PG, stato e partecipazione alla battaglia. In `Store::row` la quantità e il prezzo sono normalizzati solo dopo preflight: `null` stock/limite significa illimitato solo se verificato, mai "campo assente". Prezzo numerico in Pokédollari e sezioni ammesse provengono dal catalogo/servizio. Il client manda il prezzo atteso come quote guard, non come autorità. Il massimo 99 è già presente nella route legacy.

Esempio submit (ID sintetici): `{ "requestKey":"synthetic_key_000001", "stationId":21, "rowId":31, "quantity":2, "section":"BORSA", "expectedUnitPrice":0 }`. Risposta `202 {"ok":true,"requestKey":"synthetic_key_000001","status":"pending"}`; 200 con `applied` dopo mutazione. Stesso attore/chiave/hash restituisce il receipt originale, stesso key con payload diverso conflitto. `resolvedBy` e dettagli interni non proiettati. Retry anche dopo cambio stanza può ottenere il solo esito storico proprio, senza nuovi dati del servizio. Il client non decrementa stock o modifica la Borsa ottimisticamente. Perdita di risposta: stesso payload/key, ricaricare il bundle dal server dopo `applied`.

Proposta conservativa: variazione di `policyRevision` (incluso cambio modalità, trasferimento del POI o riconfigurazione servizio) annulla le richieste pendenti alla loro approvazione, anche se il servizio è ora libero. Non applicarle automaticamente. La decisione Master rivalida account, posizione, ACL, disponibilità, fondi, prezzo, stock e limiti. Nessun lock mentre il Master decide. Una richiesta pending non prenota scorte: primo grant valido consuma, l'altro viene cancellato se insufficiente. Sono dettagli tecnici proposti, non nuove regole funzionali.

**Adapter reale mancante intenzionalmente.** Tutti i metodi Store devono operare nello stesso confine transazionale, con rilettura autorevole e lock concordati. `grant` deve usare gli helper Inventario, i ledger e il writer condivisi esistenti, includere prezzo, stock, limiti, profilo dosi/stack, log e receipt senza commit interno; una failure deve fare rollback di tutto. Non costruire un secondo inventario o ledger giornaliero. Implementare unique scoped key e compare/hash persistente, verificare collisioni concorrenti e l'ordine dei lock INT-05; non utilizzare MemoryStore fuori dai test. H3 si riferisce al prelievo ordinario, non autorizza automaticamente un deposito, una vendita, un premio da minigioco o loot esplorativo.

## Audit della baseline e lavori per Codex

Runtime audit pin `3d1639b76ff0a2d1e677357e7620b6295a6f3456` (non attestazione dello stato del server):

- `public/api/index.php:1136–1210`: POST `/warehouse/withdraw`, `/mensa/purchase` verifica quantità 1–99, sezioni, disponibilità e fondi, blocca trainer poi stock, aggiorna scorte e ledger, usa `pokelar_append_inventory`. Seleziona per nome e non istanza; non controlla posizione o policy Master. Mensa prezzo da cifre estratte da testo; non cambiare questa semantica silenziosamente, normalizzazione da concordare. Magazzino prezzo operativo zero. `stock_qty NULL` mensa non decrementato. Mensa limite da `CURRENT_DATE`, magazzino da `SUM(-delta_qty)` inclusi depositi: preservare fino a decisione esplicita sul giorno narrativo e sui resi.
- `public/api/index.php:1061–1133`: POST `/trainers/me/inventory/{id}/transfer`, `targetTrainerId=0` deposita in magazzino globale cercando per nome; impedisce deposito unità non integre, gestisce riserve/equipaggiamento. Conservare controlli e trasferimenti tra PG; per deposito esigere destinazione di servizio esplicita e contesto corretto dopo cutover, non riusare indiscriminatamente H3.
- `public/api/db_ops.php:449–495`: bundle enciclopedie filtra disponibilità ma contiene stock, note e costi dei servizi. Separare proiezione Enciclopedia neutra dalla proiezione di servizio autorizzata. Verificare anche cache del client e revoca al cambio stanza. Non divulgare note Master.
- `database/schema.sql`: `warehouse_items`, `mensa_items` hanno slug globalmente univoco nella rispettiva tabella, FK nullable verso items. `warehouse_movements`, `mensa_transactions` mantengono storico. Preflight su prezzi, nullable, collegamenti ambigui e scorte. Usare associazione canonica per origine senza duplicare stock; non riscrivere storici. Planner segnala conflitti senza modificare righe. Nessun DDL finché il contratto Entità/POI e l'audit dei lock non sono chiusi; non scegliere arbitrariamente schema unificato vs estensione.
- `src/services/cloudDbClient.ts:414–418` usa nome, quantità e sezione; adeguare `SilphDatasheetModal.tsx`, `AddToBagConfirmModal.tsx`, gestione errore/pending e cache. Non lasciare vecchio percorso che consegni direttamente oggetti quando modalità su richiesta. Integrare nella Console Master esistente, non una seconda coda autonoma.

## Gate aperti

R03 presenza/POI/ACL; R04 Entità/Moduli, nuova categoria H1 e policy dispositivo; D04 relazione canonica; D07 Inventari e ledger (anche depositi, resi, acquisti/vendite e limiti); D09/INT-05 lock, replay, stale sync; integrazione coda e UI reale. Validare il DDL e la migrazione ripetibile su MariaDB isolato dopo preflight, concorrenza reale, privacy legacy e rollback. Non eseguire SQL dal branch documentale, non attivare runtime prima della regia. La regia mantiene l'ordine definitivo.
