# PokéLar — Dossier Campagne: ownership, database e ruoli
v0.3 · 7 dicembre 2026 · 21 decisioni funzionali approvate; specifica tecnica da validare. Non è un prompt Codex, né DDL, né autorizzazione a implementare. Sostituisce come consegna di questa chat il precedente mandato CAM-SCOPE; il suo file rimane un riferimento storico già citato dalla regia. Nessuna modifica alle decisioni funzionali approvate degli altri domini.

## 1. Decisioni funzionali approvate e raccordi tecnici
Fonte: conferma esplicita dell'utente nella chat Campagne, 7 dicembre 2026. La numerazione CAM-Q01–Q21 corrisponde ai due questionari esplicitamente approvati. Le Q7–Q21 recepiscono anche Luoghi H1–H3 (DISTRIBUZIONE.md). Prevalgono sulle precedenti ipotesi incompatibili di questo dossier.

| ID decisione | Approvazione |
|---|---|
| CAM-Q01 | Predisposizione multicampagna, inizialmente una sola. |
| CAM-Q02 | Admin separato dal Master. |
| CAM-Q03 | Master invita e gestisce i giocatori della propria campagna. |
| CAM-Q04 | Enciclopedie ufficiali globali, modelli personalizzati locali. |
| CAM-Q05 | Solo Admin crea campagne. |
| CAM-Q06 | Copia indipendente dei modelli tra campagne, con perimetro ristretto da Q15–Q16. |
| CAM-Q07 | Solo Admin nomina i Master. |
| CAM-Q08 | Admin non può consultare contenuti riservati della campagna senza essere anche Master della stessa. |
| CAM-Q09 | Più Master per campagna, con uguali permessi. |
| CAM-Q10 | Un solo PG per account per campagna. |
| CAM-Q11 | Più account possono controllare lo stesso PG se autorizzati dal Master. |
| CAM-Q12 | Accesso diretto con una campagna accessibile; selettore con più campagne accessibili. |
| CAM-Q13 | Il Master non può personalizzare strumenti ufficiali. |
| CAM-Q14 | Tutti gli strumenti locali sono immediatamente consultabili nell'Enciclopedia della propria campagna. |
| CAM-Q15 | Solo Admin può copiare modelli fra campagne, con accesso esplicito a entrambe. |
| CAM-Q16 | La copia tra campagne riguarda soltanto modelli degli oggetti d'inventario. |
| CAM-Q17 | Scorte completamente indipendenti per ogni istanza di Distribuzione. |
| CAM-Q18 | La duplicazione di una Distribuzione copia anche le quantità attuali delle scorte. |
| CAM-Q19 | Admin può archiviare, riaprire o eliminare definitivamente una campagna. |
| CAM-Q20 | Non prevedere duplicazione delle campagne. |
| CAM-Q21 | Mantenere il sistema di quantità e inventario attuale; nessun nuovo sistema di oggetti individuali. |

Queste 21 scelte sono definitive per la progettazione corrente; non autorizzano autonomamente modifiche runtime, SQL, merge o deploy. La soluzione A (nessuna predisposizione) non è la direzione scelta; C (multicampagna operativa da subito) non è approvata. B è la baseline funzionale.

### Raccordi tecnici proposti (non ulteriori decisioni approvate)
**CAM-01:** ownership nelle radici, derivata nei figli con padre obbligatorio e stabile, esplicita nelle operazioni storiche, nei singleton e quando non ricostruibile. Nessun campaign_id indiscriminato. Una sola campagna iniziale; accesso diretto con una sola membership accessibile, selettore quando più di una (Q12).
**CAM-02:** account e ruolo amministratore di piattaforma globali, ruolo Master/giocatore per campagna mediante membership. Separazione e assenza di accesso narrativo automatico approvate. Solo Admin nomina Master; più Master equiparati. Un solo PG per account/campagna, ma più account autorizzati possono condividere il PG. Dettagli tecnici di capability, revoca e bootstrap da validare.
**CAM-03:** cataloghi ufficiali globali non personalizzabili dal Master, modelli custom locali immediatamente consultabili, copia indipendente solo Admin con accesso Master esplicito a entrambe le campagne, limitata ai modelli di oggetti d'inventario. Nuovi ID per le copie, nessuna propagazione automatica. Nessuna libreria custom globale né copia intercampagna di Entità, Luoghi, ricette o profili. Conservare quantità/inventario e units_json; nessun item_instances. Q17–18: scorte per singola Distribuzione, copia intra-campagna dello stock corrente.
**CAM-04:** una sola fonte di configurazione e orologio. Riutilizzare la PK VARCHAR(32) di campaign_config come identità della campagna nella soluzione minima (id legacy 'master' invariato), rinominare semanticamente tramite helper/contratto. Alternativa: tabella campaigns con PK propria e campaign_config 1:1, dopo giustificazione e migrazione esplicita. Scelta fisica ancora aperta.
**CAM-05:** solo Admin crea campagne (approvato); non rendere operativa una seconda campagna prima del collaudo di isolamento (gate tecnico proposto). Admin può archiviare, riaprire o eliminare definitivamente (Q19); nessuna duplicazione campagna (Q20). Cancellazione definitiva richiede specifica tecnica e verifica di isolamento; nessuna cancellazione eseguita o autorizzata ora. Trasferimenti di istanze tra campagne fuori scope.

Restano da validare colonne e vincoli, policy dettagliate, migrazione, UI e collocazione nella roadmap. La matrice delle 46 tabelle è una proposta tecnica coerente con le 21 decisioni, non DDL approvato.

## 2. Fonti ed evidenze
Runtime main SHA 3d1639b76ff0a2d1e677357e7620b6295a6f3456. Snapshot documentale 80a3eb4432f31e844313fea7de8aa990ca5bc198 (HEAD letto durante audit; altri lavori in parallelo). Consultati i dossier e la regia, in particolare:
- docs/coordination/{README,DECISIONS,MASTER_ROADMAP,CAMPAIGNS_PREFLIGHT,R00_PROMPT_CODEX}.md e delta R01/Dispositivo/Training.
- docs/luoghi/DATABASE.md, docs/entities/{ENTITA,MODELLI_E_MATERIALI,CONTRATTO_REGIA_DATI}.md, docs/crafting-foraging/DATABASE.md, docs/modules/STATUS_ACCESS.md, docs/master-console/02_AUDIT.md.
- [schema.sql](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/database/schema.sql) 35 CREATE TABLE; full_install.sql, 01_upgrade_database.sql, schema_migrator.php confermano ripetizione di schema legacy. Inventario dei 52 percorsi .sql dal Git tree non troncato; esaminati gli schemi/migrazioni con DDL strutturale rilevanti e i pacchetti V6. La ricerca di codice non è un censimento esaustivo di ogni seed/query, né SHOW CREATE TABLE del DB reale.
- 9 tabelle ulteriori identificate nelle migrazioni (battle 3, sinergie 4, item receipt 1, effetti tempo 1); 2 tabelle in DDL condizionale del pacchetto V6. Totale 46 definizioni distinte censite, di cui 44 schema+migrazioni e 2 pacchetto V6; installazione reale non verificata.
- bootstrap.php:206–255 autenticazione globale, ruolo e trainer_id, allowlist MASTER_EMAILS che riattiva/promuove il Master. index.php:132–188 login/upsert; :238–241 tutte le route /admin/* protette da require_master. admin_routes.php:379–530 dashboard/account globali; :537 ss. schede; :2349–2367 config fissa. App.tsx:71, cloudDbClient.ts:453 ss. assumono Master globale. Il prefisso /admin non identifica un nuovo ruolo: è la Console Master attuale.
- campaign_time.php:12,161,212,252 singleton 'master'; :148–172 batch fame e inizializzazione PG; :188 gate lotte attive/sospese; :193 query effetti da processare. progression.php, pokemon_mega.php, battle_routes.php, battle_wounds.php e index.php leggono o lockano la stessa riga. media_routes.php:178–230 asset diretto e archivio; R00-C resta necessario anche con un solo tenant.
- Luoghi DATABASE.md:16 esclude multicampagna in questa fase; :273 prevede già location_runtime.campaign_id PK/FK campaign_config.id, riga master. Non contraddire tale specifica con implementazioni autonome. Entità Q01–Q12 e AS01–AS15 restano approvate, con estensione esplicita H1–H3 e Q17–Q18 per Distribuzione; consultato docs/luoghi/DISTRIBUZIONE.md (blob 6776b3a7bacc22754490ed388994cb4a8970d74a); i nomi delle tabelle future non sono contratti DDL definitivi.

## 3. Matrice completa: tabelle esistenti (35)
Legenda: **C** = campo campaign_id diretto NOT NULL nella soluzione target, salvo identità campagna stessa; **D** = derivato da padre stabile (nessuna colonna ridondante, validare cross-link); **G** = globale; **M** = misto, scope esplicito, campaign_id nullable solo con scope globale validato. **I** = identità campagna, PK esistente. Tutte le classificazioni sono proposte. NOT NULL è il target dopo backfill verificato, non l'istruzione di migrazione immediata.

| Tabella (schema.sql, riga) | Scope | Padre/vincoli e motivazione |
|---|---|---|
| campaign_config :6 | I | id è la radice; nome, status di campagna da definire, settings/tempo/revision, nessun altro campaign_id su se stessa |
| trainers :18 | C | PG e PNG indipendenti da account; code unico per campagna se usato in namespace locale, mantenere ID e legacy_sheet unico se identifica una fonte esterna |
| app_users :60 | G | account email/google_sub globali; role e trainer_id legacy da migrare a membership; amministrazione piattaforma distinta |
| trainer_skills :81 | D | trainer_id NOT NULL FK; UNIQUE trainer+skill; nessun campo duplicato |
| pokemon_species :94 | G | Pokédex ufficiale condiviso (eventuale specie custom fuori scope, da valutare senza alterare catalogo) |
| pokemon_natures :124 | G | nature ufficiali |
| moves :133 | G | mosse e profili meccanici ufficiali; override per campagna non approvati |
| move_property_notes :165 | G | proprietà tecniche delle mosse; se note narrative locali separarle, non riusare questa tabella |
| abilities :174 | G | abilità ufficiali |
| items :190 | M | definizioni ufficiali globali e modelli custom locali; scope esplicito e chiave slug per namespace; preservare item_id e use/held profiles |
| warehouse_items :211 | C → D* | legacy scope diretto fino al cutover H1–H3; target stock per istanza Distribuzione obbligatoria, UNIQUE istanza+articolo/chiave locale. Scope derivato dall'istanza o colonna C vincolata; preservare ID, quantità, limiti, prezzo e nullable item_id legacy |
| mensa_items :233 | C → D* | legacy scope diretto fino al cutover; target offerta e stock per istanza Distribuzione, UNIQUE istanza+articolo/chiave locale; preservare quantità nullable, limiti e prezzi, nessun catalogo parallelo |
| trainer_pokemon :255 | C | esemplari anche selvatici o senza owner (trainer_id nullable); ownership propria, owner stesso scope |
| trainer_pokemon_moves :306 | D | esemplare FK obbligatoria; riferimento move globale; non confondere nome storico e ID |
| trainer_pokemon_abilities :327 | D | esemplare FK obbligatoria; riferimento ability globale |
| trainer_inventory :340 | D | trainer_id NOT NULL; item ammesso globale o della stessa campagna; conservare slot, quantity, units_json, held_inventory_id. Q21: nessun nuovo record di oggetto univoco, mantenere il sistema attuale |
| trainer_pokedex :361 | D | trainer_id + species_id globale |
| module_definitions :375 | G* | tipi/contratti dei moduli implementati nel software, ID stabili; config_json e testi verificare: configurazione Master locale in overlay campaign_module_settings proposto, non modificare definizione globale per cambiare una campagna. Se definizioni custom ammesse, scelta separata M |
| trainer_modules :388 | D | trainer_id; module_id globale, configurazione locale risolta dal contesto; ACCESS/NERO e slot preservati |
| master_module_responses :402 | C | trainer_id nullable (risposte comuni alla campagna); UNIQUE campagna+module+trainer_scope_id+successes; scope 0 non globale a tutta l'app |
| master_dex_target :422 | C | singleton logico di campagna anche se species/PKMN nullabili; PK composta campagna+id o ID globale più unique; futuri grant per target, non duplicare sorgente |
| archive_folders :446 | C | label attualmente PK: proposta PK/unique campagna+label o ID stabile e unique; cartelle di campagne diverse possono avere lo stesso nome |
| archive_folder_assignments :451 | D* | padre cartella con chiave composta e trainer; campaign_id necessario come parte FK se si conserva label come identificatore (non come ownership indipendente); oppure folder_id globale, deriva dal padre |
| archive_documents :459 | C | owner_trainer_id/folder_label nullable, copie e documenti senza owner; privacy separata da scope; cartella/owner/copia stessa campagna, nessuna copia intercampagna di documenti prevista |
| archive_document_assignments :484 | D | document_id FK + trainer_id FK; entrambi stesso scope, grants e revoche preservati |
| locations :495 | C | root luogo; UNIQUE campagna+slug, gerarchia e cross-link locale |
| location_loot :511 | D | location_id FK, item locale o globale, collector e POI stesso scope; E18 Master autorizza sempre |
| warehouse_movements :526 | C | riferimenti storici nullable e non tutti FK; storico conserva scope e riferimento/snapshot della Distribuzione anche dopo rimozione stock/trainer (fatto salvo Q19 cancellazione campagna) |
| mensa_transactions :539 | C | storico economico, mensa_item_id nullable, trainer_id non ha FK nella baseline; scope diretto e riferimento/snapshot del servizio, preservato fino a cancellazione definitiva della campagna |
| com_messages :552 | C | sender/recipient possono essere NULL; broadcast/base/channel locali; filtri e unread isolati |
| dice_roll_logs :568 | C | tiro Master senza trainer possibile; audit privacy e proiezioni per campagna |
| dex_scan_logs :583 | C | trainer_id nullable, specie globale; dati e storico DEX isolati |
| operation_logs :595 | M | audit di piattaforma o campagna; scope obbligatorio, campaign_id solo per eventi locali; actor_user_id non determina da solo scope; accessi log distinti |
| media_assets :609 | M | asset pubblici globali di catalogo vs asset di campagna (anche non assegnati); ownership all'upload, ACL separata e download autenticato per privati; non dedurre scope da uploader o asset_type |
| pokemon_training_history :625 | D | pokemon_id FK NOT NULL; esemplare resta nella stessa campagna; storico TP/Will, request_id e AS15 preservati |

## 4. Tabelle da migrazioni/pacchetti (11)
| Tabella | Fonte | Scope | Raccordo |
|---|---|---|---|
| battle_encounters | 2026_11_29_battle_organizer.sql:3 | C | combattimento autonomo, lock/stato attivo e storico locali |
| battle_memberships | stessa :12 | D | battle_id + trainer_id, stesso scope, no join cross |
| battle_events | stessa :21 | D | battle_id FK; actor_user_id globale, autorizzato nel contesto; request unique per incontro/attore |
| item_use_receipts | 02_item_effects_upgrade.sql:3 | D | trainer_id FK obbligatoria, inventory/pokemon stesso scope; non riusare receipt in altra campagna |
| campaign_item_effects | 2026_12_02_campaign_time.sql:12 | C | destinatario/consumatore storici senza FK intenzionali; ora di attivazione/scadenza locale, anche se oggetto o owner spariscono; index campagna+state+ora |
| synergy_settings | 2026_12_05_module_synergies.sql:2 | C | abilitazione/descrizione locali; PK campagna+synergy_id, definizione tecnica nel catalogo software |
| synergy_responses | stessa :8 | C | trainer nullable, scope 0 locale; UNIQUE campagna+synergy+trainer_scope_id+successes |
| synergy_operations | stessa :24 | D | trainer_id FK obbligatoria, ARCHIVE stessa campagna; coda e replay devono filtrare per contesto, indice diretto opzionale misurato |
| synergy_request_replays | stessa :52 | D | operation_id FK e trainer_id validati; no riuso cross scope |
| battle_shadow_wounds | packages/mosse-v2-v3/v6/01_schema_SOLO_DOPO_CODEX.sql:1 | C | pokemon_id non FK; scadenza sul clock, preservare ID; D possibile solo con FK stabile e semantica cancellazione approvata |
| battle_stabilizations | stessa :9 | C | soggetto e target polimorfici senza FK, used_hour locale; validare entrambi e PK coerente; D possibile solo con nuova identità referenziabile stabile |
I pacchetti V6 sono definiti nel repository ma non è provato che le due tabelle siano installate. Nessuna modifica o importazione.

## 5. Tabelle future: raccordo con i dossier
Nomi esatti quando definiti nelle specifiche; dove non esistono DDL/nome concordato è indicata una responsabilità, non viene introdotta una tabella obbligatoria.

| Dominio / tabella o responsabilità | Scope | Motivo |
|---|---|---|
| campaign_memberships (nuova proposta) | C | legame account, ruolo, PG e stato per campagna; UNIQUE(campaign_id,user_id), trainer_id NON UNIQUE; PG condiviso solo con assegnazione Master |
| campaign_module_settings (nuova proposta se config locale necessaria) | C | FK module_id; unique campagna+modulo; nessuna duplicazione dei tipi |
| location_runtime | C | già PK campaign_id nella proposta Luoghi, singola riga per campagna |
| location_maps | D | locations.id padre obbligatorio |
| location_map_areas | D | map_id e sottoluogo stesso scope, anche con cambio parent |
| location_pois | D | luogo padre, mappa/documento/item/Entità autorizzati nella stessa campagna o catalogo globale ammesso |
| location_links | D | luogo di origine e destinazione entrambi stesso scope, mappe coerenti |
| location_positions | D | soggetto PG/PNG/esemplare obbligatorio XOR e stabile; luogo/mappe stessi scope; non inventare ID duplicato soggetto |
| location_visibility | D | viewer e bersaglio XOR coerenti; risolvere padre canonico con vincoli |
| location_action_requests | D | soggetto/posizione e richiedente obbligatori; destination/loot e Master decisione stessa campagna; idempotenza e replay |
| Entità: modelli | C proposto | Q01–Q03: modello obbligatorio, copia iniziale indipendente; locali; copia intercampagna esclusa da Q16; duplicazione interna secondo Entità. Non assimilare a items |
| Entità: istanze, stato | C | possibile oggetto non collocato in Luogo; se padre stabile obbligatorio D da valutare; stesso scope modello/POI |
| Distribuzione: istanza/servizio | C | H1–H3: categoria Entità, luogo/POI e policy propri, scope canonico dell'istanza; nessuna seconda identità fisica |
| Distribuzione: stock/offerte | D | Q17–Q18: padre istanza obbligatorio; quantità indipendenti, anche dopo copia; eventuale unificazione di warehouse_items/mensa_items da coordinare, non seconda fonte |
| Distribuzione: storico operazioni | C | conserva campagna e istanza/identità storica, attore account e PG; approvazione e trasferimento atomici, nessuna copia dei movimenti |
| Entità: interazioni, componenti, tentativi, sequenze | D | da istanza/operazione canonica; se coda autonoma o sequenza senza istanza obbligatoria C |
| Entità: link conseguenze e grants documenti | D | sorgente, destinazione e documento stesso scope; ACL ARCHIVE non sostituita; durata/replay locali |
| crafting_recipes | C | recipe_key+version per campagna, revisione immutabile e ingredienti/output risolti nello scope |
| crafting_station_types | G* | tipi/livelli tecnici generali; se seed collega item custom locale, configurazione/associazione per campagna (C) da separare; non lasciare puntatori globali a item locali |
| location_crafting_stations | D | padre fisico POI/Entità canonico e location coerenti; nessun duplicato stato |
| foraging_profiles | C | key+version per campagna; profili e distribuzione modificabili localmente; nessuna copia intercampagna di profili |
| location_foraging | D | location_id PK FK |
| location_foraging_activities | D | location_id + activity, profile stesso scope |
| as_windows | C | giorno canonico può coincidere in campagne distinte; unique campagna+giorno |
| as_trainer_days | D | trainer_id+giorno; giorno e window della campagna; budget UT indipendente dal clock |
| as_operations | D | trainer obbligatorio, contesto/versioni/receipt immutabili; se futura operazione senza trainer C; request_key per scope |
| as_participants | D | op_id+trainer_id, aiutante stessa campagna; debito atomico |
| as_training_requests | D | op/batch padre; Pokemon autorizzato stessa campagna |
| as_training_links | D | pokemon_id/giorno, link a sessione e ricevuta canoniche; no TP duplicati |
| as_entity_links | D | operation_id e tentativo Entità stesso scope; costi una sola volta |
| Console Master: note/preferenze e dashboard | C o D | note di campagna C, note di scheda D; preferenze puramente account G, preferenze per campaign membership D; nessuna tabella definitiva dedotta |
| DEX mirato | C o D | target di campagna; grant per trainer/target D con stessa appartenenza e revoca; nessuna riapertura di permessi approvati |
| Dispositivo batteria / ACCESS | D | stato individuale trainers/trainer_modules già proposto; rate C in campaign_config; nessuna seconda fonte |
| Combat Rework campo/azioni/effetti | D | battle_id e stato canonico; terreno locale senza scrivere il luogo; nessuna nuova tabella solo per scope |
| Missioni, sessioni e fazioni (eventuali futuri) | C | radici di campagna; passaggi/assegnazioni D; non presenti nella baseline verificata e non parte di R00–R06 |

## 6. Modelli e oggetti: distinzione concreta
Oggi items è la definizione; trainer_inventory è lo stock con slot/quantità/unità, warehouse_items e mensa_items sono stock/offerte, location_loot è raccolta fissa. Non introdurre item_instances per ogni pozione. Modello ufficiale globale leggibile; modello custom della campagna in items con proprietà diretta. Scope funzionali: official_global e campaign. Il Master non modifica né crea varianti di uno strumento ufficiale (Q13); può creare strumenti originali locali distinti, immediatamente visibili nell'Enciclopedia locale (Q14), senza esporre stock/posizioni/ACL. Nessuna libreria custom globale prevista. Non identificare ufficiali/custom da slug o nome.
- In MariaDB UNIQUE(campaign_id,slug) con NULL non impedisce duplicati globali. Usare discriminante non nullo e chiave namespace univoca, oppure separate tabelle/overlay se il costo lo giustifica. Non imporre DDL ora.
- Conservare ID globalmente univoci e tutti i riferimenti esistenti. Rifiutare collisioni nel namespace; se stesso slug globale e locale, evitare precedenza silenziosa e risolvere ID esplicito, import con namespace. Audit seed, item_name fallback, slug lookup, profili JSON e held.
- Q21: nessun nuovo sistema di oggetti univoci/serializzati, nessuna tabella item_instances. Stack, quantità, units_json, slot e profili held/dosi esistenti restano il sistema canonico. Nessuna seconda Borsa.
- Stessa campagna per tutti i trasferimenti ordinari. Q15–Q16: solo Admin con membership Master attiva in entrambe le campagne copia un modello custom di oggetto d'inventario. Nuovo ID, dati di definizione indipendenti, niente stock, receipt, ACL, cronologia o ID di istanze. Rifiutare riferimenti locali non risolti e collisioni; nessuna copia implicita di altri modelli o dati riservati. Gli ufficiali sono già condivisi e non si duplicano per personalizzazione.
- Q18 è una duplicazione interna di un punto Distribuzione (non copia intercampagna di modelli): copiare articoli/configurazione e quantità correnti in righe indipendenti, senza decrementare la sorgente; l'atto è esplicitamente Master. Snapshot atomico coerente, nessuna copia di storico, richieste, ricevute o assegnazioni personali. Limiti giornalieri e disponibilità nullable da raccordare con Inventario; non inventare semantiche di prezzo/stock. Il modello non possiede stock live: per copiare le quantità correnti serve un'istanza sorgente, non un modello astratto.

## 7. Account, Admin, Master, giocatore
Struttura candidata:
- app_users: id, email/google_sub unici, stato account globale (active/pending/disabled/revoked), flag/ruolo piattaforma admin o standard. Conservare profilo. NON aggiungere soltanto admin all'enum legacy. Non associare qui un singolo trainer globale nel target.
- campaign_memberships: campaign_id (FK), user_id (FK), campaign_role master/trainer, stato membership pending/active/revoked (eventuale disabled), trainer_id nullable, invited_by_user_id e audit. UNIQUE(campaign_id,user_id) per una membership; Master può avere trainer_id opzionale se autorizzato (dettaglio tecnico da validare); giocatore attivo con un solo PG assegnato nella campagna, membership pending senza PG ammessa. trainer_id NON UNIQUE: più account autorizzati dal Master possono controllare lo stesso PG; nessuna copia di schede/stock/UT/memoria/posizione. Attore account separato dal soggetto PG nei log; lock e revisione del PG condivisi.
- Admin: account e revoca globale, creazione/archiviazione/riapertura/eliminazione definitiva campagne, nomina Master (solo Admin), revoca Master proposta, cataloghi ufficiali, configurazione tecnica; non legge automaticamente segreti, note, documenti o schede delle campagne. Può ottenere membership Master esplicita e auditata; senza di essa non accede ai contenuti riservati. Più Master hanno uguali permessi, nessuna gerarchia interna (Q09). Admin può disabilitare account, Master soltanto membership della sua campagna. Non dare al Master facoltà di concedere Admin globale. Proposta: nomina del Master e gestione ultimo Admin/ultimo Master con protezione e transazione; nessuna auto-promozione silenziosa.
- Master: gestione personaggi, inventario, modelli locali, Luoghi/Entità, ARCHIVE, Moduli/DEX, tempo, battaglia, attività, inviti giocatori, assegnazioni nella propria campagna. Non cambia o personalizza strumenti ufficiali, non cambia account globale, non nomina Master e non copia modelli tra campagne. Può assegnare lo stesso PG a più account locali. Giocatore: solo proprio PG e dati autorizzati. Un Admin può essere giocatore in altra campagna. Nessun privilege inheritance implicito.
- Separare autenticazione (account), autorizzazione (membership attiva e capability), scope (campagna selezionata validata dal server) e ACL (oggetto/visibilità). Se il contesto è mancante/ambiguo, fail closed; accesso diretto se una campagna accessibile, selettore se più di una, nessun accesso di gioco se zero. Console Admin separata e disponibile secondo ruolo piattaforma. Master/PG restano UI separate secondo AGENTS e Silph.
- API legacy /admin/* è Console Master, NON richiede admin globale. Mappare route una per una: dashboard locale, trainers, Pokemon, luoghi, battaglie, archive, tempo restano Master; utenti/inviti dividere global account e membership; cataloghi ufficiali diventano Admin; cataloghi locali Master; schema readiness/manutenzione globale Admin, deploy resta fuori UI. Futuro namespace /platform/* proposto. Non cambiare indiscriminatamente require_master in require_admin.
- MASTER_EMAILS oggi promuove e riattiva account. Separare bootstrap iniziale admin affidabile da ruoli runtime; non elevare/riattivare automaticamente membership revocate a ogni richiesta. Prima migrazione deve preservare almeno un Admin esplicitamente scelto e tutti i Master/PG legittimi. Non dedurre chi è Admin da email pubblicate nel repo; nessun dato reale qui.
- Frontend: sessione restituisce role piattaforma e membership effettiva, capability e campaign ID; compatibilità transitoria del campo role per il contesto corrente. Nessun redesign. Cambio contesto futuro invalida cache, abort request, token snapshot/receipts e polling, ricarica bundle; server rivalida membership e richieste stale. Non accettare campaign_id arbitrario dal body senza membership. Cache/asset private per account+campagna, no fallback a cache dell'altra. Grant, revoca e cambio ruolo con invalidazione e audit.

## 8. Vincoli e strategia di migrazione (proposta non eseguibile)
- Campagna unica iniziale: preservare id 'master' della config nella soluzione minima e tutti gli ID record attuali. Campo nuovo nullable temporaneo, backfill documentato e verificato; target NOT NULL sulle radici. Una sola fonte di verità e un solo clock. Non trasformare 'master' automaticamente in nome del ruolo.
- Usare FK campaign_id della stessa tipologia, indici con scope iniziale per scansioni, unique locali dove serve. Per relazioni di due radici validare same campaign nella transazione e preferire FK composta (campaign_id,id) se necessaria; colonna ridondante solo se vincolo/indici motivati. Derivazione non autorizza automaticamente un join per ID; query tenant-scoped sempre. Rifiutare cross-link anche fra record visibili al medesimo account.
- Backfill: radici live mappate alla campagna unica verificata; account migrati in membership; ruoli Admin espliciti; account globalmente pending non automaticamente attivi; cataloghi e media classificati da provenienza verificata, non nome; operation_logs globali/locali da azione e riferimenti, ambigui da isolare e segnalare, non assegnare d'ufficio. Conservare valori, idempotenza e riferimenti storici. Controlli prima di convertire vincoli. Non eliminare legacy_role/trainer_id o leggere doppia fonte dopo cutover.
- Migrazioni fresh/upgrade/schema_migrator/full_install/generatori e import devono convergere; MariaDB DDL commit implicito, quindi backup, maintenance gate, rollback per restore testato, non promettere rollback atomico DDL. Nessun DDL/SQL eseguito. Nessun truncate, reset dei clock/HP/TP/quantità, nessuna duplicazione seed o ruoli. Test DB isolato solo dopo autorizzazione.
- Tempo: lock campagna prima delle risorse secondo R00 lock order da confermare, batch fame/batteria/effetti, gate battaglie attive e revision nel solo scope. Clock, UT e log temporali non condivisi. Transazioni corte e stesso ordine tra writer, non tenere lock durante decisione Master. Ricevute e chiavi request non attraversano campagna; operazioni in corso rivalidate.
- Ciclo vita Q19: archiviazione/riapertura/cancellazione definitiva riservate Admin. Proposta tecnica: archiviazione blocca mutazioni gioco e sessioni attive (lettura Master autorizzata da convalidare); riapertura preserva ID e dati. Eliminazione esplicita, doppia conferma, preflight delle dipendenze, revoca/invalidazione contesto e richieste, cancellazione limitata alle righe e asset della campagna, preservare account, cataloghi ufficiali, altre campagne e copie indipendenti. Nessuna duplicazione campagna (Q20). Definire ritenzione backup/audit minimale di piattaforma senza contenuti narrativi e gestione failure/rollback; niente cancellazione a cascata indiscriminata o operazioni reali ora.
- Media: scope al momento creazione, servizio autorizzato lato server, asset riservati fuori percorso statico, revoca e cache; R00-C non viene sostituita dal nuovo campo. ARCHIVE, MAP, CAMERA e DEX mantengono le loro ACL distinte.

## 9. Alternative e roadmap
A (solo confini logici): minimo rischio immediato, rischio retrofit alto su nuove radici. B (fondazione single-campaign con campagna esplicita e membership): direzione funzionale approvata CAM-Q01, costo medio/alto su autenticazione e query condivise; accesso diretto con una sola campagna, selettore quando più di una (Q12), compatibilità e test obbligatori. C (multi operativa): dipendenza da B, costi e superficie di sicurezza maggiori; non autorizzata. Evitare approccio ibrido che fa apparire supporto multi con scope incompleto.
- R00: continuare correzioni legacy e mappa lock, non includere refactor non autorizzato. Registrare CAM-SCOPE e potenziali conflict con writer/ACL. R01: mantenere Combat Rework e gate; definire ownership battle e context prima di migrare, non riscrivere resolver.
- Proposta per la regia: gate CAM-01–05 dopo R00/R01 o in fondazione separata al punto meno invasivo, prima dei nuovi schemi R03–R05; non cambiare ordine unilateralmente. R02 raccorda separazione Console Master / Admin e skill. R03 ownership Luoghi, R04 modelli/istanze e dispositivi, R05 ricette/profili/ledger; R06 sinergie restano rinviate.
- E18 (loot esplorativo), AS01–AS15, ENT-Q01–Q12, COM, MOD, MC e UI Silph invariati salvo estensione esplicita H1–H3 e Q17–Q18 per Distribuzione; prelievo libero solo del servizio autorizzato, non loot. Nessun nuovo motore, nuovo clock, nuovo inventario, copia non autorizzata di media/permessi. Nessun aggiornamento autonomo a dossier tematici.

## 10. Casi di accettazione proposti (non eseguiti)
| ID | Scenario | Atteso |
|---|---|---|
| CAM-T01 | Upgrade single-campaign | ID/FK/quantità/slot/units/held/HP/TP/clock invariati; nessun reset |
| CAM-T02 | Seconda esecuzione migrazione | Nessuna duplicazione, scope o promozione modificata |
| CAM-T03 | Fresh install vs upgrade | schema, default e readiness coerenti |
| CAM-T04 | Account Master A, giocatore B | stesso login, capability diversa; negato Master B |
| CAM-T05 | Admin senza membership | gestisce piattaforma, nessuna lettura segreta gioco |
| CAM-T06 | Master invita e gestisce giocatori | solo membership locale; non concede Admin né ruolo in B; nomina Master solo Admin |
| CAM-T07 | Revoca membership e account | revoca locale non tocca B; globale blocca tutte; allowlist non riattiva |
| CAM-T08 | Ultimo Admin/Master e concorrenza | protezione policy e audit |
| CAM-T09 | ID trainer/PKMN di B in A, anche bulk/sync | nessuna mutazione né fuga |
| CAM-T10 | Selvatico/PKMN senza owner | scope persistente e cattura same campagna |
| CAM-T11 | Slug locale duplicato tra A/B e globale | consentito se namespace differente; duplicate nel medesimo scope rifiutato, nessun fallback ambiguo |
| CAM-T12 | Item custom B assegnato/held/crafting in A | negato; item ufficiale ammesso |
| CAM-T13 | Magazzino/mensa/loot/transfer | stock per istanza, H2/H3, E18 loot separato e receipt preservati |
| CAM-T14 | Clock A avanzato, B giorno diverso | nessun effetto, fame o batteria in B |
| CAM-T15 | Battaglia attiva B, cambio ora A | gate solo A; resolver/lock locali |
| CAM-T16 | Effetto storico con item/target eliminato | scope resta, skipped/expire come previsto |
| CAM-T17 | ARCHIVE folder label uguale e documento senza owner | isolamento, grants non copiati |
| CAM-T18 | Link mappa/POI/Entità/documento cross | negato da server e vincoli pertinenti |
| CAM-T19 | Media URL noto / cache offline | nessuna esposizione tra A/B o dopo revoca |
| CAM-T20 | COM base/broadcast e tiro Master | scope locale anche senza trainer |
| CAM-T21 | Modulo e sinergia trainer_scope_id=0 | risposte locali, non globali; NERO/DEX rispettati |
| CAM-T22 | AS stessa data A/B, aiuto e retry | finestre e UT separate, nessun doppio costo |
| CAM-T23 | Cambio campagna, polling/response tardiva | nessuna scrittura o render stale |
| CAM-T24 | Storico globale vs locale | log Admin e Master filtrati, scope esplicito |
| CAM-T25 | Trasferimenti e clock concorrenti | no cross-link, retry idempotente, ordine lock verificato |
| CAM-T26 | Snapshot catalogo/duplicazione modello | solo Admin con accesso Master a entrambe, modello inventario custom indipendente; no copia stock/grant/receipt |
| CAM-T27 | UI attuale single campagna | nessun restyling o regressione dei percorsi legittimi |
| CAM-T28 | Schema incompleto/record ambiguo | fail closed, diagnosi e nessuna distruzione |
| CAM-T29 | Due Master stessa campagna | uguali permessi; solo Admin nomina altri Master |
| CAM-T30 | Due account assegnati allo stesso PG | un solo stato, stock, UT, memoria e posizione; revoca di un account non revoca l'altro; CAS e audit distinguono attori |
| CAM-T31 | Login con zero/una/più membership | nessuna campagna giocabile / accesso diretto / selettore; Console Admin distinta |
| CAM-T32 | Master prova a personalizzare ufficiale | rifiuto lato server; ufficiale invariato, nuovo custom originale locale ammesso |
| CAM-T33 | Nuovo item custom | consultabile immediatamente solo nella campagna, senza stock/posizioni riservate |
| CAM-T34 | Copia tra campagne di modello Entità/ricetta/luogo o copia item da Master non Admin | rifiuto senza mutazioni |
| CAM-T35 | Due Distribuzioni stesso modello | stock e policy indipendenti, presenza stanza esatta e H3 |
| CAM-T36 | Duplica Distribuzione mentre cambia stock | snapshot coerente del valore corrente, nuove righe indipendenti, sorgente invariata, nessuno storico/receipt copiato |
| CAM-T37 | Archivio e riapertura | Admin-only, dati e scope preservati, contesti stale invalidati |
| CAM-T38 | Eliminazione definitiva campagna A | Admin-only, conferma esplicita, nessun dato di B o globale eliminato, copie indipendenti intatte, verifica asset e richieste |
| CAM-T39 | Tentativo duplicazione campagna | nessuna funzionalità o endpoint di duplicazione |
| CAM-T40 | Quantità, dosi e held | nessun item_instances, comportamento inventario invariato |
T01–T40 sono specifiche, non risultati. La prova A/B può usare fixture sintetiche anche se UI single-campaign; non rendere operativa una seconda campagna prima del gate.

## 11. Decisioni chiuse e dettagli tecnici ancora aperti
CAM-Q01–Q21 chiuse. Non riproporre le decisioni funzionali già approvate. Rimangono:
- scelta fisica PK/radice campaign_config oppure campaigns + config 1:1, FK/indici, strategie fresh/upgrade;
- bootstrap del primo Admin, revoca ruoli, protezione ultimo Admin/Master; dettagli account/PG condiviso e attore distinto;
- autorizzazione esplicita e validazione riferimenti per copia dei soli modelli custom inventario; nessun altro tipo copiabile tra campagne;
- procedura sicura di archiviazione/riapertura/eliminazione definitiva, ritenzione backup e audit, isolamento dei file e gestione fallimenti; nessuna duplicazione campagna;
- raccordo stock Distribuzione con Luoghi H1–H3, Entità e Inventario: migrazione legacy, chiavi per istanza, snapshot duplicazione, policy di prelievo, limiti, prezzi, quantità nullable e storico. La copia delle quantità è approvata, le altre regole operative non sono inventate qui;
- sequenza di implementazione, collaudo e regia R00–R06.

Le scelte tecniche non costituiscono nuove approvazioni. Nessun cambio al runtime da questa conferma.

## 12. Verifica e limiti
Audit statico GitHub, lettura schemi/DDL strutturali, codice campagna, autenticazione, asset, e dossier collegati. 46 definizioni distinte censite, 40 scenari proposti (28 originali + 12 nuovi). Non verificati DB installato, tutti i consumer/seed, tutte le query frontend/backend o esecuzione dei test; nessun test runtime o migrazione. Non dichiarare multicampagna funzionante. Nessun dato riservato, codice applicativo, branch runtime, SQL, merge o deploy. La regia mantiene il controllo delle decisioni trasversali e dei prompt operativi.
