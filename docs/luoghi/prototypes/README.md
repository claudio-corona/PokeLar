# PokéLar — Luoghi / prototipi isolati, revisione 0.1

Data: 6 dicembre 2026. Destinazione proposta: `docs/luoghi/prototypes/` sul ramo `docs/implementation-plans`.

Fonti: `../DECISIONI.md` (A1–F20 approvate), `../DATABASE.md`, `../API.md`, `../REGOLE.md`, `../TEST.md`, `../../coordination/README.md` consultati nel ramo comune. Baseline dello schema applicativo: main `3d1639b76ff0a2d1e677357e7620b6295a6f3456`. Il pacchetto non cambia i Markdown già pubblicati. Non integra codice nel runtime, non introduce nuove funzionalità di gioco, non contiene dati di campagna. Le scelte di implementazione sono candidate per la review globale, non approvazioni del DDL.

## Contenuto

| File | Finalità | Stato |
|---|---|---|
| `sql/00_preflight_candidate.sql` | Inventario versione, colonne, tipi e FK | Non eseguito |
| `sql/01_foundation_candidate.sql` | 8 tabelle, estensioni locations/location_loot, FK, indici, CHECK | Bozza non eseguita |
| `sql/02_backfill_candidate.sql` | Import idempotente mappe legacy e runtime, senza sovrascritture | Bozza non eseguita |
| `php/Geometry.php` | Coordinate, validazione poligoni, point-in-polygon, prevenzione cicli | Test unitari passati |
| `php/LocationRules.php` | Decisioni pure movimento, accessi, Pokémon, revisione e marker | Test unitari passati |
| `php/ActionInput.php` | Parsing stretto, normalizzazione e fingerprint per retry | Test unitari passati |
| `ts/contracts.ts` | DTO candidati, union discriminata azioni/presenze | Typecheck passato |
| `ts/viewport.ts` | Fit, pan, zoom ancorato, conversione coordinate, centro, gesti | Test unitari passati |
| `fixtures/decisions.json` | Vettori sintetici per A2, C11, D14, E18, B8 | Usato nei test |
| `tests/rules_test.php` | Test PHP senza PDO | 65 asserzioni passate |
| `tests/viewport_test.ts` | Test viewport e contratti negativi di compilazione | 19 asserzioni passate, due `@ts-expect-error` controllati |
| `tests/run.sh` | Runner locale, build temporanea, nessuna rete o DB | Eseguito con successo |

## Riproduzione dei test puri

Dalla cartella di questo README, con PHP CLI 64 bit, Node e TypeScript (`tsc`) disponibili:

```sh
bash tests/run.sh
```

Verifica realmente eseguita nell'ambiente isolato: PHP 8.4.24, Node v22.16.0, TypeScript 5.8.3. Il runner ha controllato la sintassi dei 4 file PHP, eseguito 65 asserzioni PHP e 19 asserzioni JS compilate da TypeScript, con `--strict --noEmitOnError` e due test negativi di tipo. Nessun accesso a MariaDB, nessuna query SQL eseguita. La verifica non equivale a test delle route, della concorrenza, del rendering React o della sicurezza dei media.

## SQL: limiti e sequenza per Codex

**NON ESEGUIRE DAL RAMO DOCS.** Gli script sono candidati, non una release e non vanno copiati automaticamente in `database/migrations/` senza revisione. Serve il preflight reale in ambiente autorizzato (versione e SQL mode, SHOW CREATE TABLE, tipi, engine, collation, vincoli, orfani, disponibilità spazio e backup/ripristino), poi test su DB isolato e integrazione con schema.sql, full_install, upgrade e migrator secondo la strategia globale. Non applicare in produzione. Le DDL fanno commit impliciti in MariaDB: non si promette rollback atomico dell'intera migrazione.

- Il candidato preserva colonne, righe e ID legacy. Non modifica `is_published` sulle righe esistenti, non importa CAMERA come planimetria, non crea posizioni iniziali, non assegna loot o inventari. Nessuna tabella Entità aggiuntiva.
- `IF NOT EXISTS` e marcatori univoci rendono ripetibile la proposta su schema compatibile; non riconciliano uno schema divergente. La verifica della ripetizione deve essere eseguita da Codex su MariaDB, con verifica delle definizioni (non soltanto dei nomi) di colonne e FK e con scrittori sospesi durante il backfill.
- Gli originali legacy importati sono inizialmente `hidden`; solo dopo verifica degli asset e autorizzazioni si può ripristinare la consultazione legittima. Il vecchio endpoint `published` e `media/asset` non vengono corretti da questi SQL. Non esporre la funzionalità né immagini prima del gate L3: proteggere storage/URL/cache, adattare MAP/CAMERA e bloccare bypass.
- Il vincolo legacy `fk_loc_loot_loc` a cascata e il default di `locations.is_published` non vengono cambiati in questa bozza per evitare regressioni con CRUD ancora attivo. Prima del cutover, adattare tutte le cancellazioni e le nuove creazioni e migrare la FK a RESTRICT dopo verifica del nome reale. Le nuove FK RESTRICT possono bloccare vecchi flussi di cancellazione schede/asset: coordinare quei flussi prima dell'attivazione.
- FKs cross-domain a Entità, stato porta e consumi non implementati (CF-INT-01). D07/D09: audit completo dell'ordine dei lock; non attivare mutex o transazioni concorrenti prima dell'accordo globale. Conservare clock→trainer e trainer→loot nel percorso legacy fino a migrazione coordinata. Nessun lock durante l'attesa della risposta del Master.
- `payload_hash` CHAR(64) è una proposta tecnica aggiuntiva rispetto alla tabella di DATABASE.md, necessaria per confrontare lo stesso payload originale normalizzato anche se il bersaglio risolto o la posizione sono cambiati. Non aggiunge uno stato o una regola di gioco. La coppia requester+request_key è la chiave di idempotenza. Il servizio dovrà confrontare l'hash prima di rivalidare la richiesta terminale, in transazione; nessun retry può ripetere una raccolta.
- Le CHECK locali non convalidano discendenza, cicli, proprietario del Pokémon, mappe compatibili con sottoluoghi, validità geometrica o autorizzazioni. Queste verifiche appartengono al server. Il backend deve proteggere i cambi di gerarchia e gli aggiornamenti multi-riga con il piano di lock condiviso. I valori booleani 0/1 e gli stati devono essere verificati lato server; verificare supporto CHECK nella versione MariaDB effettiva.

## PHP: confini di fiducia e riutilizzo

I moduli sono funzioni pure sotto namespace `Pokelar\Docs\Locations`, non handler di produzione. `ActionInput::parse` normalizza soltanto i parametri ammessi, esclude ID attore e flag client di approvazione, e calcola un hash. Il servizio deve derivare identità, ruolo, proprietà, disponibilità, revisione, battaglia e visibilità da sessione e dati autorizzati, non dai valori ricevuti nel JSON. Non usare il valore `eligible` o `remoteApproved` se proviene dal client.

- `disposition` pianifica `denied`, `pending` o `apply`, non modifica DB. `apply` non è una ricevuta di avvenuto salvataggio. La risoluzione Master deve rileggere una richiesta pending, verificarne revisione, policy e validità correnti e applicarla/chiuderla atomicamente; per una richiesta di movimento ancora in modalità request, usare la funzione di pianificazione con l'autorizzazione Master già verificata (modalità esecutiva free per quella singola richiesta, mai sbloccare il PG), solo dopo aver verificato che la modalità effettiva non sia locked. `remoteApproved` è limitato a quella risoluzione. Non è implementato l'handler di approvazione o il trasferimento inventario.
- E18: `collect_loot` produce sempre `pending` se il contesto è eleggibile e fuori da combattimento, anche con movimento locked; il blocco del movimento non è una regola generale di interazione. Il Master deve approvare specificamente; la transazione inventario esistente va integrata con factory, posizione, autorizzazioni, idempotenza e protezione dalla sync obsoleta. Non chiamare il vecchio endpoint per la raccolta diretta.
- `pokemonPlan` usa solo posizione e modalità, non modifica HP/Will, proprietario, riserva, slot o ball assegnata. C11: una posizione diversa per luogo o mappa richiede Master. La distinzione tra stessa stanza e altro luogo è conservativa, da validare nel contratto finale. Le posizioni follower devono essere sincronizzate; il piano del movimento PG+follower va applicato in una transazione. F20 non presume che un Pokémon senza posizione sia in ball.
- `visibility` e `marker` sono una porzione del proiettore: il chiamante verifica luogo/mappa corrente, ACL, pubblicazione, identità/mascheramento e sicurezza degli asset. Un marker sconosciuto ha solo chiave opaca, coordinate, natura ed etichetta generica; `authorizedLabel` e `authorizedAvatar` devono essere già filtrati e autorizzati. Niente JSON DB grezzo. Non è ancora implementata la redazione delle immagini, né il salvataggio B7/B9 di conoscenze/stanze, né la consultazione MAP F19. Non riutilizzare il marker isolatamente come autorizzazione completa.
- `Geometry::polygon` usa la precisione DECIMAL(9,8) per verifiche esatte su griglia intera; massimo candidato di 128 vertici per contenere il costo quadratico, non limite narrativo. `contains` include il bordo; il resolver finale deve gestire sovrapposizioni e aree segrete, non basarsi soltanto sulla geometria. La validazione gerarchica richiede una mappa server completa e lock coordinati.

## TypeScript: parti pronte e parti da integrare

I tipi distinguono mappa corrente da consultazione MAP senza presenze remote; presenza sconosciuta senza avatar, target obbligatorio per goto, ID e revisioni numerici coerenti con il contratto attuale (il parser rifiuta numeri oltre la precisione sicura JavaScript; migrare a stringhe solo se necessario, globalmente). Le definizioni non sostituiscono il parsing/filtraggio server. `viewport.ts` opera in pixel CSS e coordinate normalizzate; non ha effetti collaterali, non invia richieste e non gestisce collisioni. I componenti React futuri dovranno gestire eventi pointer, pointercancel, resize, focus, immagini protette, fetch e sincronizzazione. Nessun nuovo framework o dipendenza runtime.

## Gate rimasti

| Gate | Responsabile / verifica |
|---|---|
| D01/D08: DDL su versione MariaDB reale e schema install/upgrade coerente | Regia / infrastruttura |
| D04: POI–Entità, porta, E16/E17 | Entità + Luoghi |
| D05: avvio da presenze, partecipanti sospesi, cattura/fuga/riserva | Combattimenti + Luoghi |
| D06/D08: mappa precedente solo MAP, redazione, cache e immagini | Moduli + Luoghi |
| D07/D09: richiesta approvata, factory inventario, receipt, lock, sync | Inventari + regia |
| D10/B7/B9: persistenza conoscenze e rivelazione atomica, proiezioni complete | Luoghi |
| API e UI effettive, autenticazione, polling, errori, preview, test integrazione | Codex, dopo gate pertinenti |

Non attivare le route e non mettere SQL in produzione prima di questi controlli. Tutte le decisioni funzionali rimangono nel registro A1–F20. Le funzioni pure possono essere riusate e testate prima delle integrazioni, senza importare motori duplicati. Nessun push effettuato da questa preparazione locale.

## Revisione successiva

Per il pacchetto cumulativo v0.2 (API, letture PDO candidate, React e nuovi test) vedere [NEXT_STEPS.md](NEXT_STEPS.md). Le dichiarazioni di stato sopra si riferiscono alla v0.1.

Per la revisione cumulativa v0.3 (editor, console live, redazione server candidata) vedere [V03.md](V03.md), che prevale per stato dei test e limiti attuali.

Per la revisione cumulativa v0.4 (scritture candidate, CRUD, G1–G4, 300 asserzioni isolate), vedere [V04.md](V04.md) e [DECISIONI_G.md](../DECISIONI_G.md), prevalenti per stato attuale e limiti. Nessuna migrazione SQL è stata eseguita.
