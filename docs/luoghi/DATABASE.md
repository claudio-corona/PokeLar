# PokéLar — Luoghi: modello dati e migrazione

> Revisione documentale 1.1: applicare [DECISIONI.md](DECISIONI.md) A1–F20, approvate il 6 dicembre 2026. Le specifiche tecniche restano proposte da validare.

> Versione **0.1 — proposta tecnica da convalidare** | 6 dicembre 2026
> Specifica funzionale: [LUOGHI.md](LUOGHI.md) v1.2. Audit: [AUDIT.md](AUDIT.md) v0.2.
> Repository: [claudio-corona/PokeLar](https://github.com/claudio-corona/PokeLar), `main`, snapshot [3d1639b76ff0a2d1e677357e7620b6295a6f3456](https://github.com/claudio-corona/PokeLar/commit/3d1639b76ff0a2d1e677357e7620b6295a6f3456).
> Stato: progettazione; nessuna modifica al codice, nessuna migrazione eseguita, nessun accesso al database di produzione.

## 0. Perimetro e convenzioni

Il documento traduce la baseline approvata in una proposta relazionale per MariaDB. I nomi delle nuove tabelle, i campi, i valori tecnici e le politiche di default sono proposte, non funzionalità ulteriori approvate. In caso di conflitto prevale `LUOGHI.md` e una decisione esplicita più recente dell'utente. Le decisioni ancora aperte sono elencate nella sezione 15; non implementarle arbitrariamente.

- Un'unica posizione canonica per PG, PNG ed esemplare Pokémon. Un'unica fonte dello stato funzionale di ogni entità interattiva.
- Estendere `locations` e `location_loot`; conservare ID, dati, relazioni e inventari esistenti.
- Preparazione e live condividono il database, senza copie della scena per ogni sessione. Il contesto corrente è persistente anche chiudendo la console. Non introdurre gestione multi-campagna, versioni temporali, storico narrativo dedicato, fisica o motore di interazioni.
- Tabelle InnoDB, `utf8mb4`, collation coerente con lo schema effettivo. Gli ID delle FK devono avere tipo e signedness identici al campo referenziato.
- Nelle tabelle sotto: `ID` = `BIGINT UNSIGNED`; PK = chiave primaria; FK = chiave esterna; UQ = univoco. Le colonne sono NOT NULL salvo indicazione `NULL`. Gli ID autonomi sono auto-incrementali; le chiavi esterne nullable non usano zero come valore sentinella.
- Coordinate normalizzate `DECIMAL(9,8)` nell'intervallo inclusivo [0,1], origine in alto a sinistra dell'immagine originale. Coppia x/y entrambe presenti o entrambe NULL. Dimensioni immagine in pixel interi positivi. I valori tecnici sono in inglese; etichette dell'interfaccia in italiano.
- Le tabelle proposte non sono DDL eseguibile. Codex dovrà verificare versione MariaDB, colonne realmente presenti, vincoli e procedure di deploy prima di produrre SQL.

## 1. Riscontri sullo schema esistente

| Tabella verificata | Campi rilevanti / funzione | Azione |
|---|---|---|
| `locations` | id, slug, name, region_label, description, map_image_url, camera_image_url, radar_notes, is_published, is_secret, sort_order, updated_at | Ampliare, non sostituire. |
| `location_loot` | id, location_id, item_id, item_name, quantity, rarity, notes, is_collected, collected_by_trainer_id, collected_at | Preservare; associare facoltativamente a POI. |
| `trainers` | id, trainer_type (`PG`/`PNG`), name, image_url | FK dei personaggi; nessuna nuova scheda. |
| `trainer_pokemon` | id dell'esemplare, trainer_id nullable, is_reserve, slot_number, species_id, name, sprite, pokeball_item_id | FK dei Pokémon; non usare species_id come identità fisica. |
| `trainer_inventory`, `items` | inventario, quantità, catalogo | Riutilizzare la transazione di raccolta. |
| `archive_documents`, `archive_document_assignments` | contenuti, assegnazioni per allenatore | Collegare documenti, rispettare permessi ARCHIVE. |
| `media_assets` | id, asset_type, mime_type, storage_path, original_filename | Riutilizzare storage, proteggere gli originali riservati. |
| `app_users`, `operation_logs` | autenticazione, ruolo, trainer_id, log | Riutilizzare attore server e audit esistente. |
| `campaign_config` | id VARCHAR(32), riga `master`, settings_json | Riferimento al contesto di campagna già esistente. |

Fonti: [schema.sql:6–39](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/database/schema.sql#L6-L39), [190–209](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/database/schema.sql#L190-L209), [255–278](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/database/schema.sql#L255-L278), [340–359](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/database/schema.sql#L340-L359), [459–524](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/database/schema.sql#L459-L524), [609–619](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/database/schema.sql#L609-L619).

Le definizioni legacy di `locations`, `location_loot` e `media_assets` sono presenti anche in [01_upgrade_database.sql](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/database/01_upgrade_database.sql) e [full_install.sql](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/database/full_install.sql). La funzione [pokelar_run_additive_migrations](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/public/api/schema_migrator.php#L39-L70) crea colonne mancanti e tabelle; il controllo automatico a [righe 374–391](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/public/api/schema_migrator.php#L374-L391) non verifica ancora le future tabelle Luoghi. Non basta aggiornare un singolo file SQL.

## 2. Modello relazionale proposto

| Tabella | Stato | Responsabilità |
|---|---|---|
| `locations` | Esistente, estesa | Luoghi e gerarchia |
| `location_maps` | Nuova | Rappresentazioni grafiche |
| `location_map_areas` | Nuova | Poligoni collegati ai sottoluoghi |
| `location_pois` | Nuova | Punti di interesse e riferimenti |
| `location_links` | Nuova | Accessi fra luoghi/mappe |
| `location_loot` | Esistente, estesa | Oggetti raccoglibili e raccolta |
| `location_positions` | Nuova | Posizione e comportamento di PG/PNG/Pokémon |
| `location_visibility` | Nuova | Override individuali della visibilità |
| `location_action_requests` | Nuova | Richieste persistenti di movimento, ordini e raccolta; idempotenza |
| `location_runtime` | Nuova | Modalità party e revisione del mondo live |

Otto tabelle nuove e due estensioni, come soluzione relazionale di riferimento. Se il repository introduce nel frattempo un equivalente, riutilizzarlo: non è obbligatorio mantenere il conteggio. Le categorie sono testi configurabili, non nuove tabelle per ogni tipo; nessun registro generale delle Entità duplicato.

```mermaid
erDiagram
    locations o|--o{ locations : contiene
    locations ||--o{ location_maps : rappresentato_da
    location_maps ||--o{ location_map_areas : delimita
    locations ||--o{ location_map_areas : sottoluogo
    locations ||--o{ location_pois : contiene
    location_maps o|--o{ location_pois : visualizza
    locations ||--o{ location_links : partenza
    locations ||--o{ location_links : destinazione
    location_maps o|--o{ location_links : mappa_partenza
    location_maps o|--o{ location_links : mappa_arrivo
    locations ||--o{ location_loot : contiene
    location_pois o|--o{ location_loot : ospita
    trainers o|--o| location_positions : personaggio
    trainer_pokemon o|--o| location_positions : esemplare
    locations o|--o{ location_positions : posizione
    location_maps o|--o{ location_positions : mappa
    trainers ||--o{ location_visibility : destinatario
    location_positions o|--o{ location_visibility : presenza
    locations o|--o{ location_visibility : luogo
    location_maps o|--o{ location_visibility : mappa
    location_map_areas o|--o{ location_visibility : area
    location_pois o|--o{ location_visibility : poi
    location_links o|--o{ location_visibility : accesso
    location_positions ||--o{ location_action_requests : soggetto
    trainers ||--o{ location_action_requests : richiedente
    location_loot o|--o{ location_action_requests : bersaglio
    campaign_config ||--o| location_runtime : contesto
```

Il diagramma omette FK accessorie e vincoli XOR, descritti sotto. Una riga posizione riferisce esattamente un personaggio o un esemplare; una riga di visibilità riferisce esattamente un bersaglio.

## 3. `locations` — estensione dell'archivio

Mantenere tutte le colonne attuali. Aggiunte proposte:

| Campo | Tipo | Default / vincolo |
|---|---|---|
| `parent_id` | ID NULL | FK `locations.id`, RESTRICT |
| `public_name` | VARCHAR(160) NULL | Se assente, nome reale solo se autorizzato |
| `category` | VARCHAR(80) NULL | Testo personalizzabile; nessun ENUM chiuso |
| `master_notes` | TEXT NULL | Mai incluso nella proiezione PG |
| `cover_asset_id` | ID NULL | FK `media_assets.id`, RESTRICT; immagine illustrativa |

`description` resta descrizione per i giocatori, soggetta alla visibilità. `region_label` resta compatibilità legacy, non è la gerarchia. `map_image_url`, `camera_image_url`, `radar_notes` non vengono eliminati in questa fase. La prima è compatibilità transitoria derivata dalla mappa principale quando la lettura passa al nuovo modello; CAMERA conserva la propria immagine e RADAR il proprio contenuto, entrambi filtrati.

Proposta di politica di visibilità: `is_published=0` indica bozza Master, non rivelabile senza pubblicazione. `is_secret=1` indica nascosto di default, rivelabile a singoli PG o al party dopo pubblicazione. `is_secret=0` su un luogo pubblicato mantiene l'accesso di default dei luoghi legacy. Per un nuovo luogo: default non pubblicato lato server, anche se oggi la colonna DB ha default 1; migrare il default senza alterare le righe. Distinguere pubblicazione da accessibilità fisica.

**Indici:** esistente UQ(slug); aggiungere `(parent_id, sort_order, id)`. Slug tecnico generato dal server, con suffisso univoco in caso di omonimia; il nome resta unico campo utente obbligatorio. Sostituire l'upsert implicito di POST con creazione distinta da PUT, senza sovrascrivere una riga per collisione dello slug. Controllare parent esistente, assenza di auto-parent e cicli, anche con modifiche concorrenti (lock comune, sezione 11). Non dedurre padri dal testo legacy.

## 4. `location_maps` e `location_map_areas`

### 4.1 `location_maps`

| Campo | Tipo | Default / vincolo |
|---|---|---|
| `id` | ID | PK |
| `location_id` | ID | FK locations, RESTRICT |
| `name` | VARCHAR(160) | Nome visuale, es. Piano terra |
| `asset_id` | ID NULL | FK media_assets, RESTRICT; originale Master |
| `legacy_image_url` | TEXT NULL | Solo importazione/risoluzione legacy, mai URL privato inviato al PG |
| `width_px`, `height_px` | INT UNSIGNED NULL | Misurati sul file normalizzato; coppia coerente |
| `default_visible` | TINYINT(1) | 0 |
| `initial_visibility` | ENUM('full','partial','hidden') | `hidden` proposto; descrive copertura iniziale, non sostituisce ACL |
| `sort_order` | INT | 0; ordinamento e scelta principale |
| `legacy_origin_location_id` | ID NULL | FK locations RESTRICT, UQ; marcatore idempotente per una sola importazione legacy |
| `updated_at` | TIMESTAMP | CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP |

Una mappa utilizzabile richiede originale valido e dimensioni note. Una riga legacy non risolta può essere conservata ma resta non distribuibile finché non è stata validata. Nessun campo obbligatorio aggiuntivo per creare un *luogo*; zero mappe è valido. Mappa principale = prima mappa autorizzata per ordinamento `(sort_order,id)` nel relativo consumatore. Non crea un sottoluogo piano implicitamente. Se una mappa proviene da `locations.map_image_url`, il marcatore legacy deve coincidere con il luogo proprietario. Non sovrascrivere immagini già importate a ogni migrazione.

**Indici:** `(location_id, sort_order, id)`, `asset_id`, UQ(legacy_origin_location_id). Asset in uso non eliminabile senza sostituzione. L'originale non è un URL di accesso giocatore. La compatibilità con MAP e CAMERA si realizza tramite rappresentazioni autorizzate, non tramite doppia scrittura perpetua.

### 4.2 `location_map_areas`

| Campo | Tipo | Default / vincolo |
|---|---|---|
| `id` | ID | PK |
| `map_id` | ID | FK location_maps, RESTRICT |
| `location_id` | ID | FK locations, RESTRICT; sottoluogo rappresentato |
| `polygon_json` | LONGTEXT | Array JSON di punti `{x,y}` normalizzati |
| `default_visible` | TINYINT(1) | 0 |
| `updated_at` | TIMESTAMP | Come sopra |

Il poligono non è una scheda stanza. Lo stesso sottoluogo può essere rappresentato da più poligoni o su più mappe. Nome e descrizione provengono dal sottoluogo; il modello non duplica segreti o descrizioni. La location rappresentata deve essere il luogo della mappa o un suo discendente. Verificare anche la coerenza dopo cambio padre. Validare JSON, almeno tre punti distinti, area non nulla, assenza di auto-intersezioni, coordinate valide; limite tecnico di vertici da fissare dopo misura, non limite narrativo.

**Indici:** `(map_id, location_id)`, `(location_id, map_id)`. L'assenza di poligono non impedisce l'esistenza di un luogo. Non calcolare automaticamente accessi o traiettorie dai poligoni. Non inviare geometria nascosta; per la redazione server adottare una politica conservativa in presenza di sovrapposizioni (un'area protetta non deve essere resa visibile per errore). Concordare con `REGOLE.md` il comportamento dello sfondo senza poligoni.

## 5. `location_pois` e `location_loot`

### 5.1 `location_pois`

| Campo | Tipo | Default / vincolo |
|---|---|---|
| `id` | ID | PK |
| `location_id` | ID | FK locations, RESTRICT |
| `map_id` | ID NULL | FK location_maps, RESTRICT |
| `x`, `y` | DECIMAL(9,8) NULL | Coppia facoltativa; richiede mappa |
| `name` | VARCHAR(160) | Nome del POI |
| `poi_type` | VARCHAR(80) NULL | Tipologia configurabile |
| `icon_key` | VARCHAR(80) NULL | Identificatore di icona ammesso, non HTML |
| `description` | TEXT NULL | Descrizione pubblicabile |
| `master_notes` | TEXT NULL | Riservate |
| `state_label` | VARCHAR(120) NULL | Stato del POI autonomo; non stato duplicato dell'entità |
| `default_visible` | TINYINT(1) | 0 |
| `archive_document_id` | ID NULL | FK archive_documents, RESTRICT |
| `item_id` | ID NULL | FK items, RESTRICT; solo catalogo/riferimento descrittivo |
| `updated_at` | TIMESTAMP | Come sopra |

**Indici:** `(location_id, map_id)`, `map_id`, `archive_document_id`, `item_id`. Un POI può esistere senza mappa o coordinate. Per una mappa di un luogo padre, il `location_id` del POI può essere un suo sottoluogo. Nessuna risoluzione di prove o regole dei moduli in questa tabella. `Esamina`, `Interagisci` e l'accesso ai moduli restano azioni del sistema competente.

Proposta: distinguere POI autonomo, POI che rimanda a un documento/oggetto, e POI che rimanda a una futura entità interattiva. Il collegamento a documento non conferisce accesso ARCHIVE; `item_id` non crea una quantità raccoglibile. Per PG, PNG e Pokémon usare `location_positions`, non un POI duplicato. Eventuali rappresentazioni multiple di uno stesso soggetto/entità vanno coordinate senza duplicare la posizione canonica.

**DIPENDENZA ENTITÀ:** `entity_id` non è una colonna da creare prima di conoscere tabella e chiave effettive della sezione Entità. Se il contratto condiviso usa una FK, aggiungerla con migrazione separata e vincolo di unicità/associazione coerente con la posizione fisica. Se usa un modello unificato, adattare `location_pois` senza creare una seconda fonte. Non introdurre un riferimento polimorfico non validato (`type` + ID arbitrario) per terminali/macchinari. `state_label` rimane riservato ai POI autonomi: per gli elementi collegati lo stato operativo è letto/scritto dal sistema proprietario.

### 5.2 Estensione `location_loot`

Preservare tutte le colonne e ogni stato `is_collected`. Aggiungere facoltativamente `poi_id` ID NULL, FK `location_pois.id` RESTRICT; indice `(poi_id,is_collected)` e `(location_id,is_collected)`. Il POI può rappresentare una cassa con più righe loot. Quando assegnato, il `location_id` deve coincidere con il luogo del POI (aggiornamenti congiunti). Se non assegnato, il loot rimane associato al luogo come oggi. Nessuna tabella inventario nuova.

Non azzerare quantità, raccoglitore o data. Non creare una seconda riga per un oggetto già migrato. La raccolta usa il flusso esistente di [index.php:944–982](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/public/api/index.php#L944-L982): autenticazione, lock inventario, lock loot, marcatura e inserimento in BORSA nella stessa transazione. Aggiungere controlli di posizione, accessibilità, visibilità e approvazione Master specifica all'interno della transazione. Il PG crea richiesta pendente, non effettua direttamente la raccolta; il legacy POST non può aggirarla. Nessuna raccolta remota da MAP; non inventare una distanza metrica. Il reset del flag da parte del Master non deve creare o sottrarre inventario in modo implicito: la semantica della correzione va stabilita in `REGOLE.md`.

Il loot non è una settima categoria autonoma della tabella di visibilità: per elementi nuovi o riservati usare un POI, per il legacy senza POI la visibilità del luogo e la politica esplicita di compatibilità. Le note legacy non sono automaticamente descrizioni pubbliche. Se si sposta un contenitore, i suoi loot seguono il luogo tramite aggiornamento transazionale; quantità e stato non cambiano.

## 6. `location_links` — collegamenti fisici

| Campo | Tipo | Default / vincolo |
|---|---|---|
| `id` | ID | PK |
| `name` | VARCHAR(160) | Etichetta dell'accesso |
| `link_type` | VARCHAR(80) NULL | Porta, scala, tunnel, ecc. |
| `from_location_id`, `to_location_id` | ID | FK locations, RESTRICT |
| `from_map_id`, `to_map_id` | ID NULL | FK location_maps, RESTRICT |
| `from_x`, `from_y`, `to_x`, `to_y` | DECIMAL(9,8) NULL | Coppie facoltative |
| `is_bidirectional` | TINYINT(1) | 1 proposto |
| `access_state` | ENUM('available','blocked') | `blocked` per nuovo accesso fino a configurazione (proposta conservativa) |
| `requirements_note` | TEXT NULL | Condizioni narrative Master, non motore di regole |
| `default_visible` | TINYINT(1) | 0 |
| `requires_master_approval` | TINYINT(1) | 1 proposto; regole definitive in REGOLE.md |
| `controller_poi_id` | ID NULL | FK location_pois, RESTRICT; riferimento, non secondo stato |
| `updated_at` | TIMESTAMP | Come sopra |

**Indici:** `(from_location_id,from_map_id)`, `(to_location_id,to_map_id)`, `controller_poi_id`. Entrambe le estremità devono essere coerenti con il luogo rappresentato dalla mappa; consentire un collegamento tra due mappe dello stesso luogo o tra due punti distinti, non un auto-collegamento identico. Un collegamento bidirezionale è una sola riga, con due estremità; non creare due stati di porta. La visibilità dell'accesso è distinta dal suo blocco. La destinazione sconosciuta non viene trasmessa al PG.

Per v1, `controller_poi_id` è un riferimento potenziale; se Entità non è pronta, l'accesso autonomo usa `access_state`. Quando un'entità controlla il passaggio, concordare come lo stato effettivo sia derivato: il campo autonomo non deve diventare una seconda serratura indipendente. Una modifica di stato non trasferisce automaticamente alcun personaggio. Le condizioni non strutturate richiedono decisione Master, non valutazione automatica di testo.

## 7. `location_positions` — presenza canonica

| Campo | Tipo | Default / vincolo |
|---|---|---|
| `id` | ID | PK interna |
| `public_key` | CHAR(36) ASCII | UQ; UUID casuale, non derivato dal soggetto |
| `trainer_id` | ID NULL | FK trainers, UQ, RESTRICT |
| `pokemon_id` | ID NULL | FK trainer_pokemon, UQ, RESTRICT |
| `location_id` | ID NULL | FK locations, RESTRICT |
| `map_id` | ID NULL | FK location_maps, RESTRICT |
| `x`, `y` | DECIMAL(9,8) NULL | Coppia facoltativa, solo con mappa |
| `pokemon_mode` | ENUM('ball','follow','stay') NULL | NULL per personaggi; `stay` per Pokémon libero/posizionato |
| `default_visibility` | ENUM('hidden','unknown','identified') | `hidden` |
| `anonymous_kind` | ENUM('person','pokemon','presence') | `presence`; etichetta generica consentita |
| `movement_mode_override` | ENUM('free','request','locked') NULL | Solo PG; NULL = usa default party |
| `revision` | BIGINT UNSIGNED | 0; incremento su modifica significativa |
| `updated_at` | TIMESTAMP | Come sopra |

Vincoli: esattamente uno fra `trainer_id` e `pokemon_id`; UQ su ciascuno (NULL multipli consentiti). FK riferita all'esemplare, mai alla specie. Se `location_id` è NULL, mappa e coordinate sono NULL. Se `map_id` è NULL, coordinate NULL. Per `ball` tutte le coordinate/posizione fisica sono NULL: l'esemplare non ha un marker e il luogo dell'allenatore può essere derivato se necessario, non duplicato. `follow` richiede proprietario valido e posizione sincronizzata; i Pokémon senza proprietario non possono essere `ball` o `follow` salvo gestione futura esplicitamente autorizzata. Per personaggi `pokemon_mode` NULL; per Pokémon `movement_mode_override` NULL.

**Indici:** UQ(public_key), UQ(trainer_id), UQ(pokemon_id), `(location_id,map_id)`, `map_id`. La rimozione dalla scena può mantenere la riga con luogo/mappa NULL; non cancellare la scheda. Un esemplare non posizionato o non ancora configurato non viene mostrato agli altri. Nessuna assegnazione arbitraria del party o dei Pokémon alla migrazione. L'assenza di una posizione non dimostra che un Pokémon sia nella Pokéball: il Master definisce lo stato iniziale effettivo. La UI può mostrare «non posizionato» come condizione tecnica, non come nuova regola di gioco.

### 7.1 Comandi e fonte unica

| Comando approvato | Effetto persistente proposto |
|---|---|
| Esci dalla Pokéball | `ball` → `follow`, posizione valida accanto al proprietario; solo se autorizzato |
| Rientra | `follow`/`stay` → `ball`, azzera posizione fisica; verifica Master/contesto |
| Seguimi | `stay` → `follow`, sincronizza con proprietario quando consentito |
| Resta qui | `follow` → `stay`, conserva posizione |
| Vai lì | `follow`/`stay` → `stay`, destinazione convalidata |

Le transizioni sono una proposta tecnica che attua i cinque comandi, non regole nuove di obbedienza o gittata. Per Pokémon non ancora posizionato la regia Master può impostare lo stato iniziale. Il comando non cambia `trainer_id` proprietario, `is_reserve`, `slot_number`, `pokeball_item_id`, HP/Will o profilo combattimento. Il proprietario è sempre ricavato da `trainer_pokemon`. Gli spostamenti di un PG e dei Pokémon al seguito si salvano insieme; quelli `stay` non lo seguono. Una posizione su un sottoluogo può riferire una mappa del padre; non si duplicano righe per piano o area.

Il campo legacy `battle_profile_json.location` in [battle_routes.php:695–711](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/public/api/battle_routes.php#L695-L711) è testo, non una FK: conservare come nota legacy e concordare con Combattimenti la visualizzazione derivata della posizione canonica. Non trasformarlo automaticamente in un luogo, non sincronizzarlo bidirezionalmente. D13–D15 approvano avvio da presenze, sospensione partecipanti e riconciliazione degli esiti (DECISIONI.md). Restano da concordare con Combattimenti i punti di integrazione tecnici, inclusi cambio proprietario/riserva.

## 8. `location_visibility` — override per giocatore

Proposta: un'unica tabella di override con FK tipizzate, evitando sei tabelle quasi identiche e riferimenti polimorfici non verificabili. I valori default delle tabelle di origine si applicano quando non c'è override; una modifica di gruppo cambia il default e, se il Master sceglie «tutto il party», rimuove o riallinea gli override relativi. La semantica di modifica di gruppo della visibilità va convalidata; A1 approva esplicitamente la sovrascrittura degli override di movimento.

| Campo | Tipo | Default / vincolo |
|---|---|---|
| `id` | ID | PK |
| `viewer_trainer_id` | ID | FK trainers, CASCADE sugli override; solo PG validi |
| `location_id` | ID NULL | FK locations, CASCADE |
| `map_id` | ID NULL | FK location_maps, CASCADE |
| `area_id` | ID NULL | FK location_map_areas, CASCADE |
| `poi_id` | ID NULL | FK location_pois, CASCADE |
| `link_id` | ID NULL | FK location_links, CASCADE |
| `position_id` | ID NULL | FK location_positions, CASCADE |
| `visibility` | ENUM('hidden','unknown','identified') NULL | NULL = eredita default; per bersagli non-presenza usare solo hidden/identified (=visibile) |
| `identity_known` | TINYINT(1) | 0; solo per position_id, memoria per PG distinta dalla presenza attuale |
| `identity_masked` | TINYINT(1) | 0; solo per position_id; mascheramento esplicito Master |
| `anonymous_kind_override` | ENUM('person','pokemon','presence') NULL | Solo posizione unknown, se serve una diversa etichetta individuale |
| `updated_at` | TIMESTAMP | Come sopra |

Esattamente un bersaglio non NULL. Sei UQ composte: `(viewer_trainer_id, location_id)` e analoghe per map_id, area_id, poi_id, link_id, position_id. Aggiungere indici con ciascun bersaglio come prima colonna per operazioni Master e FK; evitare duplicati se già coperti. Validare XOR e restrizioni di stato via CHECK compatibile con MariaDB effettivo e sempre lato server. Il CASCADE elimina solo override di un bersaglio esplicitamente eliminato, mai il soggetto, la mappa o la scheda.

### 8.1 Proiezione e precedenze (proposte da convalidare)

- Master legge lo stato reale; anteprima giocatore usa esattamente la stessa proiezione autorizzata del PG. Il PG deriva l'identità dalla sessione, non da `viewer_trainer_id` passato dal client.
- Luogo in bozza (`is_published=0`): non disponibile al PG. Pubblicato: override del PG se presente, altrimenti default `is_secret`. Mappe/aree/POI/accessi: override o default proprio, subordinato al contesto autorizzato. Gerarchia non significa concessione automatica di accesso; non svelare nomi di antenati nascosti quando si mostra un discendente autorizzato.
- Una presenza è fisicamente presente solo se posizionata e non in ball. Stato hidden = nessun marker; unknown = solo token opaco, coordinate e natura autorizzata; identified = campi esplicitamente consentiti. Nessun ID reale di scheda o sprite per unknown. Il giocatore riceve la propria posizione e squadra autorizzata, senza bypassare segreti su ambiente/altri soggetti. Il Master deve poter rendere fruibile il contesto in cui colloca il PG.
- Mappa precedente consultata tramite MAP (non ARCHIVE) ≠ mappa corrente in Luoghi. Conoscere una planimetria non autorizza presenze live, accessi o interazioni a distanza. La visibilità della stanza non sblocca automaticamente tutti i suoi POI o soggetti.
- La proiezione usa liste di campi ammesse, non `SELECT *` riversato nel JSON. Non trasmettere note riservate, geometrie nascoste, destinazioni non autorizzate, ID/filename identificativi o log Master. La stessa policy si applica ai consumatori MAP/CAMERA/Moduli, fatti salvi i risultati specificamente autorizzati dal loro sistema.
- B8: conservare identità nota per PG anche dopo rimozione/ricollocazione (mantenere la riga posizione). Proposta tecnica: identity_known e identity_masked nello stesso record ACL; visibilità effettiva unknown + memoria nota => identified se presente e non mascherato, hidden prevale sempre; identificazione per il party materializza conoscenza per i PG destinatari. Conservare le righe con memoria anche se si rimuove un override: impostare visibility NULL invece di cancellare la riga. I campi di memoria sono significativi solo per una presenza; non confondere mascheramento con occultamento. La mappa initial_visibility inizializza la copertura, mentre le modifiche live restano nelle ACL. B7/B9: salvare rivelazione della stanza al PG nell’ACL area/luogo alla mutazione di ingresso; oscuramento Master modifica l’accesso attuale. Nessuna tabella scoperte avanzata. Revoca non fa dimenticare dati già ricevuti.

## 9. `location_runtime` — stato globale minimale

| Campo | Tipo | Default / vincolo |
|---|---|---|
| `campaign_id` | VARCHAR(32) | PK, FK campaign_config.id RESTRICT; riga `master` nel modello attuale |
| `default_movement_mode` | ENUM('free','request','locked') | `locked` al primo avvio, proposta conservativa |
| `revision` | BIGINT UNSIGNED | 0; revisione globale interna |
| `updated_at` | TIMESTAMP | Come sopra |

Una riga di runtime per il contesto esistente, non una tabella di sessioni o campagne nuove. Separare il lock/revisione di Luoghi da `settings_json` di altri sistemi evita sovrascritture concorrenti di configurazioni generali. Non salvare qui la mappa che il Master sta guardando, né un singolo luogo corrente del party. Le posizioni individuali sono in `location_positions`.

Proposta: modalità effettiva = override PG se presente, altrimenti default globale. **DA DECIDERE** se un blocco globale deve prevalere sempre sugli override; il modello supporta entrambe le politiche. Non fissare la regola in SQL prima dell'accordo in `REGOLE.md`. Per il momento non serve un quarto stato di movimento.

Revisione incrementata nella stessa transazione di ogni modifica che cambia la vista autorizzata: editor, posizione, rivelazione, accesso, loot, POI e integrazioni pertinenti. Usarla come segnale interno di invalidazione; la versione inviata al PG deve essere associata al suo contesto e non rivelare dati nascosti. Se necessario, derivare un token/hash della proiezione autorizzata e dei media redatti; evitare che il contatore grezzo diventi un indizio su azioni segrete. Polling HTTP sul modello `usePlayerBattle`, senza nuova infrastruttura. La revisione non è un timer di gioco.

## 10. `location_action_requests` — richieste e concorrenza

| Campo | Tipo | Default / vincolo |
|---|---|---|
| `id` | ID | PK |
| `request_key` | VARCHAR(64) ASCII binaria | Idempotenza; UQ con requester_trainer_id |
| `requester_trainer_id` | ID | FK trainers, RESTRICT; dalla sessione |
| `subject_position_id` | ID | FK location_positions, RESTRICT |
| `action_type` | ENUM('move','transfer','pokemon_command','collect_loot') | Tipi tecnici; command solo se previsto dalle regole concordate |
| `command` | ENUM('release','recall','follow','stay','goto') NULL | Solo pokemon_command |
| `target_location_id`, `target_map_id` | ID NULL | FK rispettive, RESTRICT |
| `target_x`, `target_y` | DECIMAL(9,8) NULL | Coppia facoltativa |
| `link_id` | ID NULL | FK location_links, RESTRICT; per transfer da accesso |
| `loot_id` | ID NULL | FK location_loot, RESTRICT; obbligatorio per collect_loot |
| `expected_position_revision` | BIGINT UNSIGNED | Versione del soggetto al momento della richiesta |
| `status` | ENUM('pending','applied','rejected','cancelled') | `pending` |
| `resolved_by_user_id` | ID NULL | FK app_users, SET NULL; Master se ha deciso |
| `decision_note` | TEXT NULL | Riservata salvo testo esplicitamente pubblicabile |
| `created_at` | DATETIME(6) | CURRENT_TIMESTAMP(6) |
| `resolved_at` | DATETIME(6) NULL | Solo stato terminale |

**Indici:** UQ(requester_trainer_id, request_key), `(status,created_at,id)`, `(subject_position_id,status)`, FK destinazioni/link/loot/attore. Controllare il tipo effettivo di `app_users.id` prima del DDL. Non usare dati della richiesta come stato corrente. L'eventuale FK di una richiesta storica non deve impedire per sempre la rimozione legittima di un luogo: per la v1 adottare archiviazione logica/conservazione e decidere separatamente retention o rimozione esplicita delle richieste chiuse. Non aggiungere uno storico consultabile lato giocatore.

Il record permette richiesta pendente, approvazione o rifiuto, e deduplicazione dei retry per le azioni dirette PG. La richiesta terminale non viene rieseguita: stesso request_key e stesso payload = restituisce esito; stesso key con payload diverso = conflitto. L'approvazione Master applica azione (movimento o raccolta) e stato `applied` nella stessa transazione; nessuno stato «approvato ma non applicato» separato. Rivalidare posizione, proprietario, policy, accesso, visibilità e destinazione attuali; una modifica significativa del soggetto invalida la vecchia richiesta. Una revisione globale cambiata per un'altra stanza non deve, da sola, annullarla. Per intervento Master diretto usare operazioni autorizzate e audit già esistente. Applicare A1–A4 e C11; raccolta `collect_loot` sempre pending per richieste PG, anche con movimento free; subject = PG richiedente, revision e loot rivalidati dal Master prima di mutare inventario. Retry terminale non ripete l’assegnazione. Il nome esteso della tabella è una proposta tecnica per non aggiungere una nona tabella; il contratto con Inventari resta da validare.

## 11. Integrità, transazioni e cancellazioni

### 11.1 Invarianti comuni

| Vincolo | Responsabilità |
|---|---|
| FK, unique, tipi, XOR, coppia coordinate | DB (ove supportato) + validazione server |
| Intervallo coordinate e poligoni validi | DB per intervalli semplici, server per geometria |
| Gerarchia senza cicli e mappa coerente con luogo/discendente | Server, sotto lock comune durante mutazioni |
| Identità PG, possesso Pokémon, permessi, stato del link | Server; mai fidarsi di ruolo/owner ricevuti dal client |
| Dati riservati e media | Proiettore/API e distribuzione file; DB non sostituisce ACL |
| Idempotenza richieste e raccolta | Unique key, lock e transazione |

Proposta semplice per un party GdR: serializzare le mutazioni Luoghi con lock sulla riga `location_runtime` (`SELECT ... FOR UPDATE`) all'inizio della transazione, poi bloccare soggetti/risorse in ordine stabile per ID. Tenere le transazioni brevi; niente rendering immagini o chiamate esterne sotto lock. Coordinare l'ordine con i lock inventario/campagna/combattimento già esistenti (l'API loot blocca inventario prima del loot): non introdurre inversioni di lock fra route. Se una mutazione attraversa più domini, definire e testare un ordine unico prima dell'implementazione; nessun lock acquisito arbitrariamente a metà di un altro flusso. Il singleton è un punto di partenza, da misurare, non una garanzia di scalabilità.

Un movimento di gruppo e i follower sono atomici. Una rivelazione e la revisione sono atomiche. Un trasferimento con accesso rivalida la riga del link e lo stato proprietario del macchinario se collegato. Per le letture live, proiezione e token devono riferirsi allo stesso snapshot coerente; non associare una nuova revisione a dati precedenti. La risoluzione delle risorse segrete non dipende dal rendering client.

### 11.2 Politica di rimozione

- Non cancellare `trainers` o `trainer_pokemon` per togliere il marker; rimuovere soltanto la presenza fisica. Le FK delle posizioni non devono ostacolare i flussi già esistenti di eliminazione/archiviazione delle schede: aggiornare quei flussi con un distacco esplicito, dopo verifica delle dipendenze.
- `locations` non può essere eliminato se contiene figli, mappe, POI, accessi, posizioni o loot. L'attuale FK `fk_loc_loot_loc` è CASCADE: passare a RESTRICT nella migrazione finale (dopo verifica del nome reale) oppure bloccare ogni cancellazione applicativa finché il vincolo non viene aggiornato. Non perdere loot raccolti o riferimenti storici per una cancellazione accidentale.
- Rimuovere una mappa solo dopo aver spostato o rimosso consapevolmente poligoni, marker, POI, estremità link e richieste dipendenti. Non lasciare coordinate orfane.
- L'eventuale cancellazione di POI/archivio/media usati richiede distacco o sostituzione esplicita; le autorizzazioni relative sono gli unici figli eliminabili automaticamente. Le azioni esistenti di cancellazione vanno riviste perché possano fornire errori leggibili e conservare integrità.
- Non introdurre un cestino o una funzionalità di versioning nella v1. In caso di riferimenti storici, conservare l'elemento e nasconderlo/non pubblicarlo; la cancellazione fisica non è necessaria per la normale sessione.

## 12. Media e compatibilità legacy

Riscontro: [media_routes.php:178–205](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/public/api/media_routes.php#L178-L205) distribuisce `location_image` attraverso una rotta pubblica con cache di sette giorni; [cloudDbClient.ts:459–480](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/src/services/cloudDbClient.ts#L459-L480) converte upload `location_map` e `location_camera` in quel tipo. Il client ARCHIVE ha invece un caricatore autenticato limitato alle proprie URL.

Proposta: `media_assets` resta il catalogo dei file. Introdurre un tipo riservato per gli originali delle mappe (es. `location_map_private`) e una rotta autorizzata per la proiezione PG. Aggiornare upload/allowlist/lettura; nessun nuovo catalogo media. Verificare che un asset condiviso da più riferimenti non sia riclassificato senza analisi dei consumatori; eventuale copia protetta richiede anche il blocco del vecchio originale pubblico quando contiene segreti. Non basta creare una nuova copia privata lasciando quella pubblica accessibile.

La planimetria PG deve essere già redatta lato server (o una rappresentazione pre-redatta equivalente), mantenendo dimensioni e coordinate; l'immagine originale non deve arrivare al client non autorizzato. Asset legacy con URL esterno: inventariare e importare/privatizzare soltanto da fonte verificata; niente fetch arbitrario server di URL forniti dagli utenti. Se non è possibile verificare/proteggere l'originale, conservarne il riferimento per il Master e non esporre la mappa al PG. Non pubblicare il filename originale riservato.

Le immagini protette usano `private, no-store`, `Vary: Authorization`, fetch autenticato e Blob URL revocati al cambio vista/account. PWA mantiene API/upload non memorizzate in cache condivisa. Verificare web server, storage, CDN, copie e cache già esistenti; contenuti in precedenza pubblicamente scaricati non sono recuperabili retroattivamente. La redazione immagini richiede controllo librerie PHP, prestazioni e dimensioni (limite upload attuale 5 MiB). Nessuna illuminazione dinamica.

Per il periodo di compatibilità, `GET /locations/published` e i relativi consumatori MAP/RADAR/CAMERA devono usare proiezioni autorizzate esplicite; mai lasciare il vecchio endpoint come bypass. Se serve un solo campo `map_image_url` per il consumer legacy, derivarlo dalla prima mappa autorizzata e servire un URL protetto compatibile col client adattato. Non inventare le otto sinergie MAP. `camera_image_url` continua a riferire l'immagine CAMERA, non diventa una seconda planimetria.

## 13. Piano di migrazione non distruttivo

La migrazione è proposta come script esplicito versionato in `database/migrations/` (nome da assegnare alla release effettiva), coerente con [2026_12_05_module_synergies.sql](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/database/migrations/2026_12_05_module_synergies.sql). Non assumere che il deploy applicativo esegua lo script; la documentazione sinergie specifica il contrario per la relativa migrazione. Le DDL MariaDB possono causare commit impliciti: separare backup, DDL, backfill DML e cutover; non promettere rollback atomico dell'intero script.

| Passo | Azione | Condizione di riuscita |
|---|---|---|
| M0 — Preflight | Confermare branch, MariaDB/versione, SHOW CREATE TABLE, engine, FK, indici, app user, percorsi media, spazio, schema migrator e consumatori legacy; acquisire backup DB + media con ripristino provato. | Snapshot verificato, nessuna modifica produzione. |
| M1 — Struttura | Aggiungere colonne nullable e tabelle in ordine di dipendenza: locations → maps → areas/POI → links/positions → visibility/requests; runtime dopo campaign_config; poi poi_id su loot. | ID e righe legacy invariati; DDL ripetibile. |
| M2 — Backfill mappe | Per ogni `map_image_url` non vuoto creare una sola mappa con `legacy_origin_location_id=locations.id`, nome neutro «Mappa principale», sort_order iniziale; risolvere asset e dimensioni senza dedurre piani. | Una riga per origine; nessun duplicato alla seconda esecuzione. |
| M3 — Dati legacy | Conservare descrizioni, region_label, radar_notes, camera_image_url, slug, sort_order, flag e loot. Padre/categoria/note nuove NULL salvo dato verificato. Non convertire testi battaglia in posizioni; non assegnare PG o Pokémon al caso. | Confronto riga per riga dei campi preservati, raccolte e inventario invariati. |
| M4 — Privacy | Inventariare asset e URL legacy; validare/privatizzare originali, negare route pubbliche alternative. Mappa non risolta resta nascosta finché verificata. Per mappe legacy sicure il default segue la pubblicazione precedente del luogo, senza override che divulghino segreti. | Nessun originale riservato accessibile da endpoint o storage pubblico; legittimi accessi ripristinati in modo esplicito. |
| M5 — Cutover | Finestra di manutenzione o gate esistente da concordare; evitare scritture legacy durante backfill. Distribuire insieme backend, client e controllo media; leggere il nuovo modello, mantenere campi legacy come compatibilità temporanea, non doppia fonte. Attivare raccolta contestuale solo con posizione e policy disponibili. | Versioni compatibili; nessun bypass legacy, nessun errore silenzioso per schema parziale. |
| M6 — Vincoli | Verificare dati orfani e dipendenze; introdurre/rafforzare FK RESTRICT e CHECK; allineare schema installazione e upgrade. | Nessun orfano; test di eliminazione, cicli e concorrenza superati. |
| M7 — Validazione | Eseguire migrazione due volte in staging; verificare inventari, MAP/CAMERA, ARCHIVE, sinergie e combattimenti. Master assegna posizioni iniziali prima dell'uso live. | Tutti i criteri sezione 14 superati. |

La migrazione non deve sovrascrivere modifiche Master già effettuate sul nuovo modello: il marcatore univoco impedisce reimportazioni; una mappa legacy già importata non si aggiorna automaticamente dal vecchio URL. Non utilizzare `ON DUPLICATE KEY UPDATE` per ricreare luoghi da nomi. Righe legacy con URL vuoto non generano una mappa. Nessun loot iniziale aggiunto o reset.

**Dati di verifica pre/post:** conteggio locations e location_loot; elenco ID e hash dei campi legacy preservati; quantità loot e stato raccolto per ID; raccoglitore/data; conteggi e quantità inventario per trainer/item; numero di URL non vuoti rispetto al numero di importazioni; asset mancanti e permessi; elenco orfani/FK; ripetibilità. Eseguire controlli sensibili solo nell'ambiente autorizzato, non pubblicare dati campagna o credenziali nel repository.

**Fresh install / upgrade:** `database/schema.sql`, `database/full_install.sql`, `database/01_upgrade_database.sql`, `public/api/schema_migrator.php` e script di generazione/deploy da allineare secondo il percorso realmente usato. Non duplicare il backfill in più procedure concorrenti. Lo schema migrator deve rilevare esplicitamente la disponibilità Luoghi e non attivare route che assumono tabelle mancanti. Documentare la migrazione separata e l'ordine di applicazione; aggiornare i test e la documentazione di deploy.

**Rollback:** prima del cutover, lasciare lo schema additivo inutilizzato o ripristinare snapshot se necessario; non rimuovere automaticamente colonne/tabelle contenenti dati nuovi. Dopo il cutover, disabilitare le scritture Luoghi, preservare lo stato nuovo e ripristinare la versione compatibile solo se non riapre accessi riservati. Se necessario ripristinare DB e media coerenti dal backup, previa valutazione delle scritture successive (potenziale perdita dati). Preferire fix forward per modifiche additive. Nessun rollback alla vecchia distribuzione pubblica di mappe segrete.

## 14. Test del modello dati (da eseguire, non eseguiti)

Riprendere i test di `AUDIT.md` e i criteri della sezione 14 di `LUOGHI.md`. Fixture temporanea MariaDB secondo [tests/module_synergies.py](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/tests/module_synergies.py); mai test distruttivi sul DB reale.

| ID | Scenario | Verifica persistente |
|---|---|---|
| DB-01 | Migrazione con luogo pubblico, segreto, senza mappa; loot già raccolto | ID e dati preservati, nessun leak, nessun nuovo inventario |
| DB-02 | Seconda esecuzione dopo modifica della mappa importata | Una sola importazione, nessuna modifica sovrascritta |
| DB-03 | Due stanze omonime sotto padri differenti | Slug distinti, ID distinti |
| DB-04 | Auto-parent, ciclo a più livelli, due cambi padre concorrenti | Transazione respinta, albero valido |
| DB-05 | Luogo senza mappa; mappa del padre; coordinate parziali o fuori range | Primo e secondo validi se coerenti; input invalidi respinti |
| DB-06 | Poligono non valido o sottoluogo estraneo | Rifiuto; nessun riferimento incoerente |
| DB-07 | Posizione con due soggetti o duplicato dello stesso Pokémon | Vincolo respinge; una sola posizione fisica |
| DB-08 | Pokémon nella ball, al seguito, resta e cambia piano il PG | Ball senza marker, follower atomici, stay invariato |
| DB-09 | Due PG vedono lo stesso PNG diversamente | Override univoci e proiezioni differenziate, identità non esposta |
| DB-10 | Override con due target, target inesistente o PG non autorizzato | Rifiuto, FK/XOR rispettati |
| DB-11 | Passaggio bidirezionale, bloccato o nascosto | Un'unica riga/stato, direzione e autorizzazioni rispettate |
| DB-12 | Richiesta ripetuta, approvazione doppia, richiesta ormai obsoleta | Un solo esito/movimento, nessuna scrittura obsoleta |
| DB-13 | Due PG raccolgono contemporaneamente lo stesso loot | Una sola marcatura e una sola quantità in inventario |
| DB-14 | Tentativo di raccolta remota o con POI nascosto | Rifiuto, DB invariato |
| DB-15 | Rimozione di mappa/luogo/POI/scheda ancora referenziati | Nessun orfano, nessuna perdita accidentale |
| DB-16 | Stato POI collegato e aggiornamento dal sistema proprietario | Una sola fonte di stato; revisione/proiezione aggiornata |
| DB-17 | Cambio autorizzazione durante polling e accesso a vecchio URL | Vista aggiornata, file protetti, nessuna identità in JSON non autorizzato |
| DB-18 | Fresh install vs upgrade, migrazione parzialmente applicata | Schema convergente; route non attive con prerequisiti mancanti |
| DB-19 | Cattura/cambio proprietario e riserva | Nessuna posizione o comando attribuito al vecchio proprietario; politica concordata con Combattimenti |
| DB-20 | Riapertura app / perdita connessione / richiesta in retry | Stato DB autorevole e persistente, nessuna azione offline duplicata |

## 15. Decisioni aperte e confini con le altre chat

| ID | Decisione / proposta | Competenza |
|---|---|---|
| D01 | Schema proposto a otto tabelle; verificare se esiste un equivalente introdotto da altre chat | Luoghi / audit generale |
| D02 | Movimento A1 approvato; default tecnico iniziale e semantica gruppo visibilità da convalidare | Luoghi — REGOLE.md |
| D03 | A2/A3/C10–C12/F20 approvati; validare implementazione concorrenza | Luoghi — REGOLE.md |
| D04 | Confine esatto POI–Entità, riferimento a terminali/macchinari, stato porta e revisioni integrate | Luoghi + Entità |
| D05 | Fonte canonica rispetto a battle_profile_json.location e transizioni inizio/fine combattimento/cattura/fuga | Luoghi + Combattimenti |
| D06 | Mappa principale legacy, criteri di consultazione, sfondo redatto e aree sovrapposte | Luoghi + Moduli/MAP |
| D07 | Correzione Master della raccolta e comportamento dei loot legacy non associati a POI | Luoghi + Inventari |
| D08 | Implementazione della distribuzione immagini private, versioni MariaDB/PHP, storage e cutover | Verifica tecnica Codex/staging |
| D09 | Regola di invalidazione/versione per modifiche da Entità/Moduli e ordine unico dei lock cross-domain | Audit generale + API.md |
| D10 | B8 approvato: memoria persistente e mascheramento; campi tecnici proposti sopra | Luoghi — REGOLE.md |

Nessuna nuova regola Pokérole; niente timer di esplorazione, collisioni, distanze automatiche, editor di disegno, automazioni o versioni temporali. L'architettura è riusabile ma non richiede un motore generico di entità o sessioni multi-campagna.

## 16. Consegna al lavoro successivo

- [x] Verifica statica dei modelli esistenti e delle varianti schema/upgrade.
- [x] Proposta campi, tipi, chiavi, relazioni, indici, vincoli e politiche di cancellazione.
- [x] Piano conservativo di migrazione, compatibilità, media e rollback.
- [x] Matrice di test dati preliminare.
- [ ] Convalidare i default e i contratti aperti con le chat competenti.
- [ ] `API.md`: endpoint, payload, proiezioni, autorizzazioni, errori, revisioni, integrazioni.
- [ ] `REGOLE.md`: precedenze, stati, transizioni, richieste e comandi.
- [ ] SQL eseguibile, implementazione e test in ambiente isolato/staging: non ancora effettuati.

**Limiti:** l'analisi è basata sullo snapshot indicato e sui due Markdown di progetto; non su SHOW CREATE TABLE in produzione, contenuti effettivi della campagna o prove del runtime. Non è stato verificato il repository Terminale-Silph né il modello dati definitivo Entità. Le proposte tecniche devono essere riesaminate rispetto al branch corrente e all'audit trasversale prima della codifica. Nessun prompt per Codex e nessuna modifica a GitHub.

## Addendum 1.2 — contratti ancora tecnici

Le nuove colonne ACL, initial_visibility e l’estensione della coda richieste sono proposte di schema, non SQL eseguito. Per B7/B9, conservare rivelazioni individuali senza concedere automaticamente contenuti. Per D15 conservare la riga posizione anche per fuggiti/ball, con coordinate nulle. Per E17 la posizione del Pokémon è il contesto dell’interazione fisica, non autorizzazione del PokéLar remoto. F19 richiede filtraggio delle mappe precedenti tramite MAP, non tramite ARCHIVE.

## Nota di coordinamento per l'import documentale

La proposta di lock locale nella sezione 11 non costituisce un ordine cross-domain approvato. Applicare il gate CF-INT-03 di [coordinamento](../coordination/README.md): inventario dei lock di clock, trainer, loot, battle, item, transfer ed Entità prima della scelta; conservare gli ordini clock→trainer e trainer→loot nel percorso legacy fino a migrazione coordinata. Nessun lock durante l'attesa della decisione Master. Il riferimento a Entità resta non implementato fino al contratto D04/CF-INT-01.
