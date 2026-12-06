# PokéLar — Audit tecnico Luoghi

> Revisione documentale 1.1: applicare [DECISIONI.md](DECISIONI.md) A1–F20, approvate il 6 dicembre 2026. Le specifiche tecniche restano proposte da validare.

- Versione: **0.2 — ricognizione statica mirata**
- Data: 2026-12-06
- Repository: `claudio-corona/PokeLar`, branch `main`
- Snapshot verificato: [`3d1639b76ff0a2d1e677357e7620b6295a6f3456`](https://github.com/claudio-corona/PokeLar/tree/3d1639b76ff0a2d1e677357e7620b6295a6f3456)
- Specifica funzionale: `LUOGHI.md` v1.1, baseline approvata v1.0.
- Stato: analisi in sola lettura; nessun commit, migrazione, test eseguito o modifica al deployment.

## 0. Come leggere l'audit

**Verificato** = riscontro nel codice dello snapshot indicato. **Proposta tecnica** = soluzione da validare prima dell'implementazione, non nuova funzionalità approvata. **Da verificare** = assenza di prova sufficiente, non prova di assenza.

Il documento accompagna `LUOGHI.md` senza sostituirlo. Non è un prompt per Codex. Il repository può cambiare: verificare il commit effettivo prima di applicare le conclusioni. L'audit copre i file mirati elencati, non una revisione esaustiva del repository, dell'infrastruttura o del DB di produzione.

## 1. Mappa dei componenti esistenti

I collegamenti sottostanti puntano allo snapshot verificato.

| Componente | Evidenza | Indicazione |
|---|---|---|
| Schema luoghi | [schema_migrator.php:190–219](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/public/api/schema_migrator.php#L190-L219); [schema.sql:495–529](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/database/schema.sql#L495-L529) | Estendere `locations`; mantenere `location_loot`. |
| CRUD Master | [admin_routes.php:2251–2330](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/public/api/admin_routes.php#L2251-L2330) | Ampliare API esistenti; evitare un secondo archivio. |
| API giocatore | [index.php:929–983](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/public/api/index.php#L929-L983) | Proiezioni autorizzate e raccolta contestuale. |
| Tipi TS | [pokelar.ts:672–699](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/src/types/pokelar.ts#L672-L699) | `LocationEntry`, `LocationLootEntry`: preservare compatibilità mentre si separano DTO Master/PG. |
| Client | [cloudDbClient.ts:383–390](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/src/services/cloudDbClient.ts#L383-L390), [1037–1091](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/src/services/cloudDbClient.ts#L1037-L1091) | Riutilizzare `apiRequest` e gestione errori. |
| Editor attuale | [MasterAdminModal.tsx:317–326](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/src/components/MasterAdminModal.tsx#L317-L326) | Evolvere la voce Luoghi; separare preparazione e live. |
| MAP/RADAR | [MapRadarTouchScreen.tsx:79–91](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/src/components/touchscreen/MapRadarTouchScreen.tsx#L79-L91), [466–475](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/src/components/touchscreen/MapRadarTouchScreen.tsx#L466-L475) | Conservare consultazione e loot; adeguare al contesto autorizzato. |
| CAMERA | [CameraTouchScreen.tsx:73–79](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/src/components/touchscreen/CameraTouchScreen.tsx#L73-L79) | Preservare immagini CAMERA separate dalle planimetrie. |
| Navigazione | [App.tsx:1–95](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/src/App.tsx#L1-L95), [TopNav.tsx](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/src/components/TopNav.tsx), [MobileBottomNav.tsx:17–100](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/src/components/MobileBottomNav.tsx#L17-L100) | Luoghi come voce autonoma, non touchscreen MAP. |
| Autenticazione | [bootstrap.php:186–258](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/public/api/bootstrap.php#L186-L258), [index.php:239–244](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/public/api/index.php#L239-L244) | Riutilizzare sessione server, attore e ruolo Master. |
| Proiezione combattimenti | [battle_routes.php:202–245](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/public/api/battle_routes.php#L202-L245), [713–720](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/public/api/battle_routes.php#L713-L720) | Modello per filtraggio; non chiamare il motore battaglia per esplorare. |
| Sincronizzazione combattimenti | [battleModel.ts:59–85](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/src/components/battle/battleModel.ts#L59-L85), [battle_routes.php:799–827](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/public/api/battle_routes.php#L799-L827) | Pattern polling + revisione. |
| Media | [media_routes.php:178–245](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/public/api/media_routes.php#L178-L245), [cloudDbClient.ts:433–480](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/src/services/cloudDbClient.ts#L433-L480) | Riutilizzare storage; creare distribuzione autorizzata. |
| PWA | [vite.config.ts:55–67](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/vite.config.ts#L55-L67) | API/upload NetworkOnly: mantenere; evitare cache HTTP di contenuti privati. |
| Sinergie | [docs/module-synergies.md](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/docs/module-synergies.md), `public/api/synergy_routes.php`, `module-synergies.json` | Quattro coppie operative, otto MAP rimandate; non implementarle qui. |
| Test | [tests/module_synergies.py](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/tests/module_synergies.py), `tests/battle_targets_balls.php` | Riutilizzare convenzioni fixture e DB isolato. |

## 2. Database e dati da preservare

### Verificato

- `locations`: `id`, `slug` univoco, `name`, `region_label`, `description`, `map_image_url`, `camera_image_url`, `radar_notes`, `is_published`, `is_secret`, `sort_order`, `updated_at`. Mappa singola e visibilità globale. Nessun campo padre nel modello letto.
- `location_loot`: relazione FK con `locations` (cancellazione a cascata), identificativo articolo facoltativo, nome, quantità, rarità, note, raccolta e raccoglitore. L'API di raccolta apre una transazione, blocca inventario e riga del loot, marca raccolto, inserisce nella BORSA e registra l'operazione.
- `trainers` già distingue `PG`/`PNG` e contiene nome, immagine e statistiche.
- `trainer_pokemon` conserva l'esemplare (non la specie), `trainer_id` nullable, `is_reserve`, slot, specie e nome; esiste anche `pokeball_item_id` (migrazione). L'app già utilizza le schede e la proprietà per la squadra.
- Nel profilo combattimento `battle_profile_json` esiste anche `location` testuale (battle_routes.php:695–711), oltre a stato narrativo/comportamento. Non è una posizione grafica né una FK.

### Proposta tecnica

1. Migrazione additiva, preservando ID, URL e relazioni di tutte le righe attuali. Convertire ogni `map_image_url` non vuoto in una mappa iniziale una sola volta; `camera_image_url` non va convertito automaticamente in planimetria. Conservare descrizioni, note e stati pubblicazione. Non assegnare arbitrariamente padri o categorie sulla base di nomi/regioni.
2. Estendere `locations` con padre facoltativo e campi approvati; bloccare cicli gerarchici e auto-parent. Nome unico campo utente obbligatorio; slug tecnico generato senza sovrascrivere luoghi omonimi. Oggi POST usa `ON DUPLICATE KEY UPDATE` sullo slug: evitare collisioni silenziose nel nuovo archivio.
3. Mappe, rappresentazioni poligonali dei sottoluoghi, posizioni, visibilità, POI, accessi e richieste di movimento sono responsabilità dati da modellare in `DATABASE.md`; non assumere una tabella per ciascun concetto.
4. Stabilire un'unica posizione canonica per personaggio/esemplare. Il testo `battle_profile_json.location` va trattato come nota legacy o derivato, non come una seconda posizione modificabile indipendentemente. Nessun aggiornamento arbitrario dei testi preesistenti.
5. Mantenere `location_loot` e la transazione di raccolta. Lo stato raccolto non va azzerato dalla migrazione. L'eventuale collegamento a POI/contenitore va concordato con Entità.
6. Verificare insieme `database/schema.sql`, `database/01_upgrade_database.sql`, `database/full_install.sql`, migrazioni separate e `schema_migrator.php`: installazione nuova e aggiornamento devono convergere. Verificare cancellazioni e FK prima di permettere rimozione di un luogo con posizioni, figli o accessi collegati.

## 3. Registro delle criticità e delle azioni

| ID | Priorità | Riscontro / rischio | Indicazione per progettazione |
|---|---|---|---|
| LOC-A01 | P0 | Il GET `/locations/published` usa `SELECT *` e include tutti i loot del luogo pubblicato, con `notes`. | Risposte giocatore con lista esplicita di campi autorizzati; niente note Master, identità, destinazioni segrete o contenuti non rivelati. |
| LOC-A02 | P0 | `/media/asset/{id}` non autentica nell'handler; esclude `archive_doc` ma non `location_image`; cache pubblica 604800 s. | Separare file originali privati e rappresentazioni PG; bloccare bypass via URL storico e cache. |
| LOC-A03 | P0 | MAP e CAMERA ricevono URL da luoghi pubblicati. | Stessi controlli di autorizzazione su tutti i consumatori, incluse immagini e richieste dirette. |
| LOC-A04 | P0 | La raccolta verifica disponibilità e pubblicazione, non posizione del PG. | Validare contesto fisico, visibilità e approvazione Master specifica nella stessa transazione; nessun loot diretto, remoto o doppio. |
| LOC-A05 | P0 | Posizioni e visibilità individuale non modellate nelle tabelle lette. | Proiezioni per PG, stato persistente, verifiche server per ogni azione. |
| LOC-A06 | P1 | Slug univoco globale e POST upsert implicito. | Creazione distinta da modifica; supportare nomi uguali in luoghi differenti. |
| LOC-A07 | P1 | `map_image_url` singolo; MAP/CAMERA leggono modello legacy. | Migrare mappe senza interrompere consumatori; definire comportamento con più mappe. |
| LOC-A08 | P1 | La posizione testuale del profilo Pokémon può divergere dalla futura posizione strutturata. | Concordare fonte canonica con Combattimenti. |
| LOC-A09 | P1 | `is_reserve`, `pokeball_item_id` e stato battaglia non esprimono «nella ball / segue / resta». | Separare stato esplorazione da proprietà, riserva e stato di battaglia. |
| LOC-A10 | P1 | La navigazione attuale non ha `locations` in `AppNavTab`. | Aggiungere una vista autonoma nelle navigazioni desktop/mobile, senza rimuovere funzioni esistenti. |
| LOC-A11 | P1 | Eliminazione luogo già a cascata sul loot. | Proteggere dati referenziati e stabilire regole esplicite di cancellazione. |
| LOC-A12 | P1 | Upload `location_map` e `location_camera` confluiscono nel tipo `location_image`; limite 5 MiB. | Mantenere upload e validazioni esistenti; distinguere immagini protette; verificare dimensioni planimetrie reali. |
| LOC-A13 | P1 | Stato live concorrente: richieste PG e azioni Master possono interlecciarsi. | Backend autorevole, revisione e transazioni; rifiutare richieste obsolete. |
| LOC-A14 | P1 | Dati già scaricati non possono essere fatti dimenticare. | Non inviare segreti in anticipo; revoca per letture future, pulizia delle viste/cache locali. |
| LOC-A15 | P2 | Il PATCH amministrativo del loot cambia flag e raccoglitore, non effettua il trasferimento inventario mostrato nel POST player. | Definire semantica correzione Master; evitare che riapertura di loot produca duplicazioni involontarie. |

P0 = blocca una distribuzione sicura; P1 = necessario per correttezza/compatibilità; P2 = verifica prima del rilascio. Le priorità sono proposte tecniche, non una stima.

## 4. Autenticazione, visibilità e immagini

### Verificato

`pokelar_require_auth` verifica la sessione Bearer, legge `app_users` con `role`, `status`, `trainer_id` e respinge account pending, disabilitati o revocati. `/admin/*` usa `pokelar_require_master`. Il frontend `apiRequest` allega Bearer. L'assert frontend Master non sostituisce la verifica backend.

`pokelar_battle_projection` filtra i partecipanti non propri/non Master: rimuove riserve inattive e usa una lista di campi ammessi, con `photo` condizionata a `visible`. È un riferimento progettuale, non un sistema già pronto per tre stati individuali di Luoghi.

`media_routes.php:208–245` protegge ARCHIVE con autenticazione, assegnazioni, `private, no-store` e `Vary: Authorization`. `fetchAuthorizedMediaBlobUrl` accetta intenzionalmente solo URL `/api/media/archive/<id>`: non va usato direttamente per mappe senza estensione controllata. `vite.config.ts` usa NetworkOnly per `/api/` e `/uploads/`.

### Proposta tecnica

- Derivare sempre il PG dalla sessione, non fidarsi di trainerId fornito dal giocatore. Per anteprima Master verificare il ruolo e riusare esattamente il proiettore PG.
- Tre stati: nascosto (nessun marker/ID nella proiezione), sconosciuto (token opaco, posizione consentita, etichetta generica; senza ID scheda, sprite, nome reale, metadati identificativi), identificato (solo campi esplicitamente autorizzati).
- Applicare i controlli anche a liste, dettaglio, media, link, log pubblici, operazioni dei moduli e trasferimenti. Nessun segreto recuperabile da richieste dirette o cambiando ID. Evitare indizi indiretti nei filename originali.
- Mappe: proposta semplice di generare lato server un'immagine della planimetria con le aree non rivelate effettivamente coperte, mantenendo identico rapporto d'aspetto; il Master conserva l'originale privato. Verificare supporto libreria immagini PHP, carico, dimensioni e storage prima di adottarla. Nessun motore di illuminazione. Un'alternativa con immagini pre-redatte è accettabile se soddisfa il fog of war manuale e la riservatezza.
- Non inviare al PG l'originale, neppure come risorsa precaricata. Bloccare accesso alle immagini riservate attraverso endpoint generici e vecchi URL (comprese eventuali copie esposte dal web server/CDN da verificare). Non imporre autenticazione a tutti gli avatar e sprite pubblici senza analisi dei consumatori.
- Le rappresentazioni protette non vanno conservate in cache condivise. Revocare Blob URL al cambio account/mappa e rimuovere i dati precedenti al logout; gestire 401/403 senza continuare a mostrare una scena non autorizzata. Le immagini già salvate legittimamente non sono revocabili retroattivamente.

## 5. Sincronizzazione e gestione live

### Verificato

`usePlayerBattle` legge `/api/battle/me?version=...` con revisione `id-revision`, aggiorna solo se cambiato e ripete dopo 3 secondi; cancella timer all'unmount e isola il risultato per `trainerId`. Il server restituisce `unchanged` quando coincide la revisione. `battle_routes.php:1411–1418` aggiorna la revisione nella transazione di mutazione e registra eventi con request ID. `PlayerSynergies.tsx:17–42` ha polling a 8 secondi, controllo visibilità documento e generazione per ignorare risposte obsolete.

### Proposta tecnica

- Per la prima versione riutilizzare il modello polling HTTP (indicativamente 2–3 s con vista live attiva; intervallo da misurare), senza aggiungere WebSocket o nuovi servizi.
- Revisioni incrementate per ogni mutazione rilevante della vista, comprese posizione, rivelazioni individuali, stato POI e accessi. Una revisione di una mappa non basta se cambiano permessi o posizione del PG su un'altra mappa.
- Il server restituisce proiezione autorizzata o `unchanged`; non trasferire un personaggio perché si è cambiata la mappa osservata. Aggiornamento immediato dopo un'azione e al ritorno in primo piano.
- Per click, trasferimenti e comandi Pokémon usare azioni mirate, non riscrivere l'intera scena. Transazione per spostamento PG e Pokémon che seguono; richieste di movimento identificabili, idempotenti e rivalidate all'approvazione.
- In caso di connessione persa: mostrare stato non aggiornato e impedire scritture offline; non promettere autorizzazioni non ricevute. Non usare dati di un altro PG. Prevenire sovrapposizione delle richieste di polling.

## 6. Pokémon, combattimenti e navigazione

Il valore `pokeball_item_id` identifica la Pokéball assegnata, non se l'esemplare si trovi al suo interno. `is_reserve` identifica la riserva, non la posizione. Il nuovo stato esplorazione non deve modificare HP, Will, fedeltà, proprietà, slot o riserva. `battle_routes.php:665–676` aggiorna la proprietà nell'operazione di cattura e verifica che il Pokémon sia ancora selvatico.

**Aggiornamento:** D13–D15 approvati (DECISIONI.md): avvio da presenze, sospensione dei soli partecipanti e riconciliazione esiti. Rimangono da concordare agganci e transazioni con Combattimenti; nessun motore tattico duplicato.

Per la vista giocatore `App.tsx` possiede `activeTab`, `pokemonSquad`, `trainerStatus`, sessione e pulizia dati. `AppNavTab` non contiene Luoghi; `TopNav` e `MobileBottomNav` sono i punti di ingresso. Proposta: componente Luoghi indipendente, con viewport condivisa fra Master ed esplorazione; nessuna dipendenza dal modulo MAP, nessuna duplicazione del catalogo di squadra. La disposizione esatta su mobile va verificata in `INTERFACCIA.md` senza rimuovere Terminale, Slot, Strumenti o Menu.

## 7. Entità, Moduli, Sinergie

- Verificato: `docs/module-synergies.md` dichiara operative DEX+RADAR, DEX+MED, SCAN+REPAIR e CAMERA+TRACE; otto MAP rimandate. Operazioni e risposte hanno già un ciclo autorizzato e persistente.
- Verificato: `/rocket/terminal` in `index.php:868–927` lavora con una cartella selezionata e il Modulo Nero; non è un catalogo generico di terminali posizionati. Non sostituirlo durante le prime fasi di Luoghi.
- Proposta: Luoghi fornisce contesto (luogo corrente, bersaglio, posizione e accessibilità), Entità risolve interazioni/stati, Moduli risolvono rilevamenti e risposte. Evitare copie del dato. Definire il contratto con le chat competenti prima di creare riferimenti SQL a entità non ancora implementate.
- I moduli possono avere una politica di conoscenza diversa da una presenza visiva, secondo le loro specifiche; non assumere che la stessa proiezione visiva costituisca il risultato di RADAR/SONAR.

## 8. Test di audit da consegnare a Codex

Questi sono casi attesi, non test già eseguiti. Usare PG A, PG B e Master in ambiente isolato. `tests/module_synergies.py` documenta una suite con PHP/PDO e MariaDB temporaneo; riutilizzare fixture e convenzioni dopo aver controllato gli script attuali. Non eseguire sul DB della campagna.

| ID | Scenario | Verifica |
|---|---|---|
| SEC-01 | Utente anonimo/pending/revocato richiede scena o file privato | 401/403 (o risposta non rivelatrice), nessun contenuto. |
| SEC-02 | PG A richiede azione Master o modifica PG B | Rifiuto; DB invariato. |
| SEC-03 | A vede presenza anonima, B identificata | Ispezionare JSON e media, non solo UI. A non riceve ID reale/URL/identità. |
| SEC-04 | Stanza/POI/passaggio nascosto | Nessuna coordinata sensibile, destinazione o nota in risposta non autorizzata. |
| SEC-05 | Tentativo di recuperare mappa originale con URL diretto o legacy | Rifiuto; immagine PG realmente redatta; nessuna cache pubblica. |
| SEC-06 | Cambio account e anteprima PG | Nessuna risposta o blob dell'account precedente. Master preview uguale alla proiezione PG. |
| LIVE-01 | Master rivela elemento mentre PG ha vista aperta | Revisione cambia; proiezione si aggiorna. |
| LIVE-02 | Master sposta PG mentre è pendente una richiesta vecchia | Richiesta rivalidata, nessuno spostamento obsoleto. |
| LIVE-03 | Party diviso; Master cambia mappa osservata | Posizioni invariate. |
| LIVE-04 | Connessione persa/ricarica | Nessuna mutazione offline; ripresa dallo stato DB. |
| DB-01 | Migrazione su snapshot con luoghi e loot già raccolti | ID, note, stati e immagini preservati; nuova mappa creata una volta. |
| DB-02 | Seconda esecuzione migrazione | Nessuna duplicazione; schema coerente. |
| DB-03 | Creazione omonimi, padre inesistente, ciclo gerarchico | Nessuna sovrascrittura; dati incoerenti respinti. |
| DB-04 | Cancellazione luogo referenziato | Nessuna perdita accidentale di personaggi o inventario; politica esplicita. |
| LOOT-01 | A e B tentano raccolta simultanea | Una sola raccolta; quantità corretta. |
| LOOT-02 | A tenta raccolta a distanza o POI nascosto | Rifiuto; nessun oggetto creato. |
| PKM-01 | Cinque comandi; PG si sposta o cambia mappa | Solo Pokémon al seguito si spostano; proprietà e scheda intatte. |
| PKM-02 | Pokémon altrui o in riserva come bersaglio di comando | Rifiuto secondo autorizzazione e squadra valida. |
| REG-01 | MAP/CAMERA legacy dopo migrazione | Mappe e immagini autorizzate funzionanti; nessun accesso extra. |
| REG-02 | PG senza MAP | Vista Luoghi funzionante. |
| REG-03 | Sinergie operative, ARCHIVE e combattimenti | Nessuna regressione rispetto alle suite preesistenti. |
| UI-01 | Zoom, pan, touch, cambio risoluzione | Coordinate coerenti; gesto di pan non genera movimento. |

Integrare questi casi con i criteri funzionali della sezione 14 di `LUOGHI.md`.

## 9. Decisioni ancora da chiudere (non nuove feature)

| Tema | Proposta minima / dipendenza |
|---|---|
| Precedenza modalità movimento | Default party + override PG; decidere se il blocco globale prevalga sugli override. |
| Ordini Pokémon con blocco PG | Definire applicabilità del blocco a tutti i movimenti controllati dal PG e possibilità di intervento Master. |
| Accesso nascosto e accesso già noto | Chiarire differenza tra oscurare vista attuale e dimenticare conoscenza; non aggiungere livelli avanzati. |
| Migrazione pubblicazione legacy | Non divulgare luoghi segreti; preservare accesso legittimo ai luoghi pubblici compatibilmente con le nuove autorizzazioni. |
| Mappe con più piani | Definire mappa corrente e rappresentazione consultata; distinguere consultazione da presenza fisica. |
| POI–Entità | Contratto condiviso da definire con la chat Entità; un solo stato. |
| Combattimenti | Accordo su partecipanti e passaggio di controllo senza simulazione tattica. |
| Console Master | Collocazione live concordata nella chat competente. |

## 10. Stato e prossimi deliverable

- [x] Lettura `LUOGHI.md` v1.1 e ricognizione repository mirata.
- [x] Mappatura componenti esistenti, criticità di sicurezza, pattern live e dati legacy.
- [x] Casi di test preliminari di sicurezza, concorrenza, migrazione e regressione.
- [ ] `DATABASE.md`: relazioni, campi, vincoli e piano migrazione (proposta da convalidare).
- [ ] `API.md` + `REGOLE.md`: contratti, precedenze e transizioni.
- [ ] `INTERFACCIA.md`, `INTEGRAZIONI.md`, `TEST.md`, roadmap coordinata.
- [ ] Confronto con audit delle altre chat e schema MariaDB effettivo; ricontrollo branch prima dell'implementazione.
- [ ] Test eseguibili e verifica in staging: non eseguiti in questo audit.

Limiti: analisi statica di file e ricerche del repository allo snapshot indicato. Non è stata ispezionata l'istanza Cloudways, la configurazione reale di Apache/CDN, il DB in esercizio o il contenuto effettivo delle mappe della campagna. Non si può concludere che l'intero progetto sia privo di altri riferimenti o vulnerabilità. La fattibilità e prestazioni della redazione server delle immagini richiedono verifica tecnica. Nessuna modifica al perimetro di `LUOGHI.md`, nessuna scrittura su GitHub e nessun prompt per Codex.

## Addendum — decisioni successive all’audit statico

Le decisioni A1–F20 sono approvate in DECISIONI.md; in caso di divergenza prevalgono su proposte storiche dell’audit. E18 rende P0 la prevenzione di qualsiasi raccolta PG senza approvazione Master, anche da API legacy. F19 riserva la consultazione delle planimetrie precedenti a MAP. B8/B9 richiedono persistenza individuale di identità e rivelazione stanza all’ingresso autorizzato. D13/E17 sono nuove funzionalità esplicitamente approvate. Questo addendum non rappresenta una nuova ispezione runtime del repository.
