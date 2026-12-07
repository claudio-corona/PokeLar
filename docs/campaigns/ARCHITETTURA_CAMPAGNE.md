# PokéLar — Dossier Campagne: ownership, database e ruoli
v0.2 · 7 dicembre 2026 · sei decisioni funzionali approvate; specifica tecnica da validare. Non è un prompt Codex, né DDL, né autorizzazione a implementare. Sostituisce come consegna di questa chat il precedente mandato CAM-SCOPE; il suo file rimane un riferimento storico già citato dalla regia. Nessuna modifica alle decisioni funzionali approvate degli altri domini.

## 1. Decisioni funzionali approvate e raccordi tecnici
Fonte: conferma esplicita dell'utente nella chat Campagne, 7 dicembre 2026. La numerazione Q1–Q6 di seguito corrisponde al questionario effettivamente approvato; sostituisce la numerazione delle domande aperte della v0.1.

| ID decisione | Approvazione |
|---|---|
| CAM-Q01 | Predisposizione multicampagna, inizialmente una sola. |
| CAM-Q02 | Admin separato dal Master. |
| CAM-Q03 | Master invita e gestisce i giocatori della propria campagna. |
| CAM-Q04 | Enciclopedie ufficiali globali, modelli personalizzati locali. |
| CAM-Q05 | Solo Admin crea campagne. |
| CAM-Q06 | Copia indipendente dei modelli tra campagne. |

Queste sei scelte sono definitive per la progettazione corrente; non autorizzano autonomamente modifiche runtime, SQL, merge o deploy. La soluzione A (nessuna predisposizione) non è la direzione scelta; C (multicampagna operativa da subito) non è approvata. B è la baseline funzionale.

### Raccordi tecnici proposti (non ulteriori decisioni approvate)
**CAM-01:** ownership nelle radici, derivata nei figli con padre obbligatorio e stabile, esplicita nelle operazioni storiche, nei singleton e quando non ricostruibile. Nessun campaign_id indiscriminato. Una sola campagna attiva iniziale, senza obbligo di selector.
**CAM-02:** account e ruolo amministratore di piattaforma globali, ruolo Master/giocatore per campagna mediante membership. Separazione dei ruoli approvata; proposta tecnica di ruoli indipendenti e cumulabili, senza accesso narrativo automatico per Admin. Limiti dettagliati e nomina Master da convalidare.
**CAM-03:** cataloghi ufficiali globali, modelli custom locali e copia indipendente approvati. Nuovi ID per le copie, nessuna propagazione automatica; eventuale libreria globale custom distinta non approvata. Non trasformare oggetti ordinari in Entità. Configurazioni dei moduli e ricette locali come proposto nella matrice.
**CAM-04:** una sola fonte di configurazione e orologio. Riutilizzare la PK VARCHAR(32) di campaign_config come identità della campagna nella soluzione minima (id legacy 'master' invariato), rinominare semanticamente tramite helper/contratto. Alternativa: tabella campaigns con PK propria e campaign_config 1:1, dopo giustificazione e migrazione esplicita. Scelta fisica ancora aperta.
**CAM-05:** solo Admin crea campagne (approvato); non rendere operativa una seconda campagna prima del collaudo di isolamento (gate tecnico proposto). Archiviazione in luogo di cancellazione fisica e trasferimenti tra campagne fuori scope, da convalidare.

Restano da validare colonne e vincoli, policy dettagliate, migrazione, UI e collocazione nella roadmap. La matrice delle 46 tabelle è una proposta tecnica coerente con le sei decisioni, non DDL approvato.

## 2. Fonti ed evidenze
Runtime main SHA 3d1639b76ff0a2d1e677357e7620b6295a6f3456. Snapshot documentale 80a3eb4432f31e844313fea7de8aa990ca5bc198 (HEAD letto durante audit; altri lavori in parallelo). Consultati i dossier e la regia, in particolare:
- docs/coordination/{README,DECISIONS,MASTER_ROADMAP,CAMPAIGNS_PREFLIGHT,R00_PROMPT_CODEX}.md e delta R01/Dispositivo/Training.
- docs/luoghi/DATABASE.md, docs/entities/{ENTITA,MODELLI_E_MATERIALI,CONTRATTO_REGIA_DATI}.md, docs/crafting-foraging/DATABASE.md, docs/modules/STATUS_ACCESS.md, docs/master-console/02_AUDIT.md.
- [schema.sql](https://github.com/claudio-corona/PokeLar/blob/3d1639b76ff0a2d1e677357e7620b6295a6f3456/database/schema.sql) 35 CREATE TABLE; full_install.sql, 01_upgrade_database.sql, schema_migrator.php confermano ripetizione di schema legacy. Inventario dei 52 percorsi .sql dal Git tree non troncato; esaminati gli schemi/migrazioni con DDL strutturale rilevanti e i pacchetti V6. La ricerca di codice non è un censimento esaustivo di ogni seed/query, né SHOW CREATE TABLE del DB reale.
- 9 tabelle ulteriori identificate nelle migrazioni (battle 3, sinergie 4, item receipt 1, effetti tempo 1); 2 tabelle in DDL condizionale del pacchetto V6. Totale 46 definizioni distinte censite, di cui 44 schema+migrazioni e 2 pacchetto V6; installazione reale non verificata.
- bootstrap.php:206–255 autenticazione globale, ruolo e trainer_id, allowlist MASTER_EMAILS che riattiva/promuove il Master. index.php:132–188 login/upsert; :238–241 tutte le route /admin/* protette da require_master. admin_routes.php:379–530 dashboard/account globali; :537 ss. schede; :2349–2367 config fissa. App.tsx:71, cloudDbClient.ts:453 ss. assumono Master globale. Il prefisso /admin non identifica un nuovo ruolo: è la Console Master attuale.
- campaign_time.php:12,161,212,252 singleton 'master'; :148–172 batch fame e inizializzazione PG; :188 gate lotte attive/sospese; :193 query effetti da processare. progression.php, pokemon_mega.php, battle_routes.php, battle_wounds.php e index.php leggono o lockano la stessa riga. media_routes.php:178–230 asset diretto e archivio; R00-C resta necessario anche con un solo tenant.
- Luoghi DATABASE.md:16 esclude multicampagna in questa fase; :273 prevede già location_runtime.campaign_id PK/FK campaign_config.id, riga master. Non contraddire tale specifica con implementazioni autonome. Entità Q01–Q12 e AS01–AS15 restano approvate; i nomi delle tabelle future non sono contratti DDL definitivi.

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
| warehouse_items :211 | C | stock, prezzo e disponibilità del magazzino locale; item_id può essere NULL legacy; UNIQUE campagna+slug |
| mensa_items :233 | C | offerta, quantità e prezzo della mensa; non fa parte del modello globale; UNIQUE campagna+slug |
| trainer_pokemon :255 | C | esemplari anche selvatici o senza owner (trainer_id nullable); ownership propria, owner stesso scope |
| trainer_pokemon_moves :306 | D | esemplare FK obbligatoria; riferimento move globale; non confondere nome storico e ID |
| trainer_pokemon_abilities :327 | D | esemplare FK obbligatoria; riferimento ability globale |
| trainer_inventory :340 | D | trainer_id NOT NULL; item ammesso globale o della stessa campagna; conservare slot, quantity, units_json, held_inventory_id. Se in futuro un item univoco esiste fuori borsa, serve ownership autonoma in un record dedicato da approvare |
| trainer_pokedex :361 | D | trainer_id + species_id globale |
| module_definitions :375 | G* | tipi/contratti dei moduli implementati nel software, ID stabili; config_json e testi verificare: configurazione Master locale in overlay campaign_module_settings proposto, non modificare definizione globale per cambiare una campagna. Se definizioni custom ammesse, scelta separata M |
| trainer_modules :388 | D | trainer_id; module_id globale, configurazione locale risolta dal contesto; ACCESS/NERO e slot preservati |
| master_module_responses :402 | C | trainer_id nullable (risposte comuni alla campagna); UNIQUE campagna+module+trainer_scope_id+successes; scope 0 non globale a tutta l'app |
| master_dex_target :422 | C | singleton logico di campagna anche se species/PKMN nullabili; PK composta campagna+id o ID globale più unique; futuri grant per target, non duplicare sorgente |
| archive_folders :446 | C | label attualmente PK: proposta PK/unique campagna+label o ID stabile e unique; cartelle di campagne diverse possono avere lo stesso nome |
| archive_folder_assignments :451 | D* | padre cartella con chiave composta e trainer; campaign_id necessario come parte FK se si conserva label come identificatore (non come ownership indipendente); oppure folder_id globale, deriva dal padre |
| archive_documents :459 | C | owner_trainer_id/folder_label nullable, copie e documenti senza owner; privacy separata da scope; cartella/owner/copia stessa campagna, copia intercampagna eventuale esplicita |
| archive_document_assignments :484 | D | document_id FK + trainer_id FK; entrambi stesso scope, grants e revoche preservati |
| locations :495 | C | root luogo; UNIQUE campagna+slug, gerarchia e cross-link locale |
| location_loot :511 | D | location_id FK, item locale o globale, collector e POI stesso scope; E18 Master autorizza sempre |
| warehouse_movements :526 | C | riferimenti storici nullable e non tutti FK; audit immutabile anche dopo rimozione stock/trainer |
| mensa_transactions :539 | C | storico economico, mensa_item_id nullable, trainer_id non ha FK nella baseline; ownership storica indipendente da cancellazioni |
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
| campaign_memberships (nuova proposta) | C | legame account, ruolo, PG e stato per campagna |
| campaign_module_settings (nuova proposta se config locale necessaria) | C | FK module_id; unique campagna+modulo; nessuna duplicazione dei tipi |
| location_runtime | C | già PK campaign_id nella proposta Luoghi, singola riga per campagna |
| location_maps | D | locations.id padre obbligatorio |
| location_map_areas | D | map_id e sottoluogo stesso scope, anche con cambio parent |
| location_pois | D | luogo padre, mappa/documento/item/Entità autorizzati nella stessa campagna o catalogo globale ammesso |
| location_links | D | luogo di origine e destinazione entrambi stesso scope, mappe coerenti |
| location_positions | D | soggetto PG/PNG/esemplare obbligatorio XOR e stabile; luogo/mappe stessi scope; non inventare ID duplicato soggetto |
| location_visibility | D | viewer e bersaglio XOR coerenti; risolvere padre canonico con vincoli |
| location_action_requests | D | soggetto/posizione e richiedente obbligatori; destination/loot e Master decisione stessa campagna; idempotenza e replay |
| Entità: modelli | C proposto | Q01–Q03: modello obbligatorio, copia iniziale indipendente; globalizzazione/libreria non decisa. Non assimilare a items |
| Entità: istanze, stato | C | possibile oggetto non collocato in Luogo; se padre stabile obbligatorio D da valutare; stesso scope modello/POI |
| Entità: interazioni, componenti, tentativi, sequenze | D | da istanza/operazione canonica; se coda autonoma o sequenza senza istanza obbligatoria C |
| Entità: link conseguenze e grants documenti | D | sorgente, destinazione e documento stesso scope; ACL ARCHIVE non sostituita; durata/replay locali |
| crafting_recipes | C | recipe_key+version per campagna, revisione immutabile e ingredienti/output risolti nello scope |
| crafting_station_types | G* | tipi/livelli tecnici generali; se seed collega item custom locale, configurazione/associazione per campagna (C) da separare; non lasciare puntatori globali a item locali |
| location_crafting_stations | D | padre fisico POI/Entità canonico e location coerenti; nessun duplicato stato |
| foraging_profiles | C | key+version per campagna; profili e distribuzione modificabili localmente; libreria comune eventuale via copia |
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
Oggi items è la definizione; trainer_inventory è lo stock con slot/quantità/unità, warehouse_items e mensa_items sono stock/offerte, location_loot è raccolta fissa. Non introdurre item_instances per ogni pozione. Modello ufficiale globale leggibile; modello custom della campagna in items con proprietà diretta. Proposta di tre scope futuri: official_global, library_global (eventuale, Admin), campaign. Un modello di libreria si copia con nuovo ID quando viene personalizzato; nessuna propagazione implicita. Nella prima fase bastano official_global e campaign. Non identificare ufficiali/custom da slug o nome.
- In MariaDB UNIQUE(campaign_id,slug) con NULL non impedisce duplicati globali. Usare discriminante non nullo e chiave namespace univoca, oppure separate tabelle/overlay se il costo lo giustifica. Non imporre DDL ora.
- Conservare ID globalmente univoci e tutti i riferimenti esistenti. Rifiutare collisioni nel namespace; se stesso slug globale e locale, evitare precedenza silenziosa e risolvere ID esplicito, import con namespace. Audit seed, item_name fallback, slug lookup, profili JSON e held.
- Oggetto univoco che passa tra borsa/luogo/magazzino: se necessario futuro record con id e campaign_id, model_id, stato, posizione/proprietario XOR, storico trasferimenti e transazione canonica. Non aggiungerlo oggi senza casi reali; stack e units_json restano il sistema ufficiale d'inventario. Nessuna seconda Borsa.
- Stessa campagna per tutti i trasferimenti ordinari. Eventuale copia modello fra campagne non copia stock, receipt, ACL, cronologia o ID di istanze.

## 7. Account, Admin, Master, giocatore
Struttura candidata:
- app_users: id, email/google_sub unici, stato account globale (active/pending/disabled/revoked), flag/ruolo piattaforma admin o standard. Conservare profilo. NON aggiungere soltanto admin all'enum legacy. Non associare qui un singolo trainer globale nel target.
- campaign_memberships: campaign_id (FK), user_id (FK), campaign_role master/trainer, stato membership pending/active/revoked (eventuale disabled), trainer_id nullable, invited_by_user_id e audit. UNIQUE(campaign_id,user_id) per una membership; Master può avere trainer_id opzionale se autorizzato; giocatore attivo con PG assegnato secondo policy, membership pending senza PG ammessa. Non imporre unicità del PG tra account prima di chiarire co-gestione: oggi app_users.trainer_id non UNIQUE. Se in futuro più PG per utente, aggiungere grants espliciti, non duplicare account.
- Admin: account e revoca globale, creazione/archiviazione campagne, nomina/revoca Master, cataloghi ufficiali, configurazione tecnica; non legge automaticamente segreti, note, documenti o schede delle campagne. Può ottenere membership Master esplicita e auditata. Admin può disabilitare account, Master soltanto membership della sua campagna. Non dare al Master facoltà di concedere Admin globale. Proposta: nomina del Master e gestione ultimo Admin/ultimo Master con protezione e transazione; nessuna auto-promozione silenziosa.
- Master: gestione personaggi, inventario, modelli locali, Luoghi/Entità, ARCHIVE, Moduli/DEX, tempo, battaglia, attività, inviti giocatori, assegnazioni nella propria campagna. Non cambia catalogo ufficiale o account globale; eventuale copia personalizzata. Giocatore: solo proprio PG e dati autorizzati. Un Admin può essere giocatore in altra campagna. Nessun privilege inheritance implicito.
- Separare autenticazione (account), autorizzazione (membership attiva e capability), scope (campagna selezionata validata dal server) e ACL (oggetto/visibilità). Se il contesto è mancante/ambiguo, fail closed; inizialmente selezione automatica soltanto della singola campagna accessibile. Master/PG restano UI separate secondo AGENTS e Silph.
- API legacy /admin/* è Console Master, NON richiede admin globale. Mappare route una per una: dashboard locale, trainers, Pokemon, luoghi, battaglie, archive, tempo restano Master; utenti/inviti dividere global account e membership; cataloghi ufficiali diventano Admin; cataloghi locali Master; schema readiness/manutenzione globale Admin, deploy resta fuori UI. Futuro namespace /platform/* proposto. Non cambiare indiscriminatamente require_master in require_admin.
- MASTER_EMAILS oggi promuove e riattiva account. Separare bootstrap iniziale admin affidabile da ruoli runtime; non elevare/riattivare automaticamente membership revocate a ogni richiesta. Prima migrazione deve preservare almeno un Admin esplicitamente scelto e tutti i Master/PG legittimi. Non dedurre chi è Admin da email pubblicate nel repo; nessun dato reale qui.
- Frontend: sessione restituisce role piattaforma e membership effettiva, capability e campaign ID; compatibilità transitoria del campo role per il contesto corrente. Nessun redesign. Cambio contesto futuro invalida cache, abort request, token snapshot/receipts e polling, ricarica bundle; server rivalida membership e richieste stale. Non accettare campaign_id arbitrario dal body senza membership. Cache/asset private per account+campagna, no fallback a cache dell'altra. Grant, revoca e cambio ruolo con invalidazione e audit.

## 8. Vincoli e strategia di migrazione (proposta non eseguibile)
- Campagna unica iniziale: preservare id 'master' della config nella soluzione minima e tutti gli ID record attuali. Campo nuovo nullable temporaneo, backfill documentato e verificato; target NOT NULL sulle radici. Una sola fonte di verità e un solo clock. Non trasformare 'master' automaticamente in nome del ruolo.
- Usare FK campaign_id della stessa tipologia, indici con scope iniziale per scansioni, unique locali dove serve. Per relazioni di due radici validare same campaign nella transazione e preferire FK composta (campaign_id,id) se necessaria; colonna ridondante solo se vincolo/indici motivati. Derivazione non autorizza automaticamente un join per ID; query tenant-scoped sempre. Rifiutare cross-link anche fra record visibili al medesimo account.
- Backfill: radici live mappate alla campagna unica verificata; account migrati in membership; ruoli Admin espliciti; account globalmente pending non automaticamente attivi; cataloghi e media classificati da provenienza verificata, non nome; operation_logs globali/locali da azione e riferimenti, ambigui da isolare e segnalare, non assegnare d'ufficio. Conservare valori, idempotenza e riferimenti storici. Controlli prima di convertire vincoli. Non eliminare legacy_role/trainer_id o leggere doppia fonte dopo cutover.
- Migrazioni fresh/upgrade/schema_migrator/full_install/generatori e import devono convergere; MariaDB DDL commit implicito, quindi backup, maintenance gate, rollback per restore testato, non promettere rollback atomico DDL. Nessun DDL/SQL eseguito. Nessun truncate, reset dei clock/HP/TP/quantità, nessuna duplicazione seed o ruoli. Test DB isolato solo dopo autorizzazione.
- Tempo: lock campagna prima delle risorse secondo R00 lock order da confermare, batch fame/batteria/effetti, gate battaglie attive e revision nel solo scope. Clock, UT e log temporali non condivisi. Transazioni corte e stesso ordine tra writer, non tenere lock durante decisione Master. Ricevute e chiavi request non attraversano campagna; operazioni in corso rivalidate.
- Media: scope al momento creazione, servizio autorizzato lato server, asset riservati fuori percorso statico, revoca e cache; R00-C non viene sostituita dal nuovo campo. ARCHIVE, MAP, CAMERA e DEX mantengono le loro ACL distinte.

## 9. Alternative e roadmap
A (solo confini logici): minimo rischio immediato, rischio retrofit alto su nuove radici. B (fondazione single-campaign con campagna esplicita e membership): direzione funzionale approvata CAM-Q01, costo medio/alto su autenticazione e query condivise; nessuna UI multi, compatibilità e test obbligatori. C (multi operativa): dipendenza da B, costi e superficie di sicurezza maggiori; non autorizzata. Evitare approccio ibrido che fa apparire supporto multi con scope incompleto.
- R00: continuare correzioni legacy e mappa lock, non includere refactor non autorizzato. Registrare CAM-SCOPE e potenziali conflict con writer/ACL. R01: mantenere Combat Rework e gate; definire ownership battle e context prima di migrare, non riscrivere resolver.
- Proposta per la regia: gate CAM-01–05 dopo R00/R01 o in fondazione separata al punto meno invasivo, prima dei nuovi schemi R03–R05; non cambiare ordine unilateralmente. R02 raccorda separazione Console Master / Admin e skill. R03 ownership Luoghi, R04 modelli/istanze e dispositivi, R05 ricette/profili/ledger; R06 sinergie restano rinviate.
- E18, AS01–AS15, ENT-Q01–Q12, COM, MOD, MC e UI Silph invariati. Nessun nuovo motore, nuovo clock, nuovo inventario, copia non autorizzata di media/permessi. Nessun aggiornamento autonomo a dossier tematici.

## 10. Casi di accettazione proposti (non eseguiti)
| ID | Scenario | Atteso |
|---|---|---|
| CAM-T01 | Upgrade single-campaign | ID/FK/quantità/slot/units/held/HP/TP/clock invariati; nessun reset |
| CAM-T02 | Seconda esecuzione migrazione | Nessuna duplicazione, scope o promozione modificata |
| CAM-T03 | Fresh install vs upgrade | schema, default e readiness coerenti |
| CAM-T04 | Account Master A, giocatore B | stesso login, capability diversa; negato Master B |
| CAM-T05 | Admin senza membership | gestisce piattaforma, nessuna lettura segreta gioco |
| CAM-T06 | Master invita e gestisce giocatori | solo membership locale; non concede Admin né ruolo in B; nomina Master non compresa nell'approvazione |
| CAM-T07 | Revoca membership e account | revoca locale non tocca B; globale blocca tutte; allowlist non riattiva |
| CAM-T08 | Ultimo Admin/Master e concorrenza | protezione policy e audit |
| CAM-T09 | ID trainer/PKMN di B in A, anche bulk/sync | nessuna mutazione né fuga |
| CAM-T10 | Selvatico/PKMN senza owner | scope persistente e cattura same campagna |
| CAM-T11 | Slug locale duplicato tra A/B e globale | consentito se namespace differente; duplicate nel medesimo scope rifiutato, nessun fallback ambiguo |
| CAM-T12 | Item custom B assegnato/held/crafting in A | negato; item ufficiale ammesso |
| CAM-T13 | Magazzino/mensa/loot/transfer | stock locali, E18 e receipt preservati |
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
| CAM-T26 | Snapshot catalogo/duplicazione modello | nuova definizione indipendente; no copia stock/grant/receipt |
| CAM-T27 | UI attuale single campagna | nessun restyling o regressione dei percorsi legittimi |
| CAM-T28 | Schema incompleto/record ambiguo | fail closed, diagnosi e nessuna distruzione |
T01–T28 sono specifiche, non risultati. La prova A/B può usare fixture sintetiche anche se UI single-campaign; non rendere operativa una seconda campagna prima del gate.

## 11. Decisioni chiuse e dettagli ancora aperti
CAM-Q01–Q06 chiuse come da sezione 1; non riproporre le stesse domande. Il coordinatore può recepire la baseline funzionale nelle specifiche trasversali, mantenendo distinti i gate tecnici. I seguenti punti non erano inclusi nel questionario approvato:
- CAM-OPEN01: riuso di campaign_config come radice o tabella campaigns separata, tipo PK e strategia di compatibilità.
- CAM-OPEN02: una membership per account/campagna e un PG principale iniziale, co-gestione PG e eventuali PG multipli; preservare assegnazioni legacy.
- CAM-OPEN03: bootstrap/nomina/revoca Admin e Master, protezione ultimo amministratore, eventuale accesso narrativo esplicito, portata della gestione account globale; il Master gestisce giocatori locali, non altri ruoli per implicazione.
- CAM-OPEN04: chi può autorizzare la copia indipendente fra campagne e come verificare accesso alla sorgente e alla destinazione, dipendenze, conflitti, dati esclusi; libreria custom globale eventuale. Nessuna propagazione tra copie.
- CAM-OPEN05: archiviazione/riapertura/eliminazione campagne, eventuale duplicazione di campagne e ambiente test. Creazione riservata all'Admin già approvata.
- CAM-OPEN06: necessità di un record di oggetto univoco fuori borsa per casi concreti, senza duplicare inventario o sistema Entità.
- CAM-OPEN07: sequenza di implementazione, migrazione e collaudo con la regia; nessuna modifica unilaterale a R00–R06.

Non sono nuove domande da risolvere tutte subito: i dettagli tecnici possono essere sviluppati nel dossier prima di richiedere approvazioni mirate. Nessun cambio al runtime da questa conferma.

## 12. Verifica e limiti
Audit statico GitHub, lettura schemi/DDL strutturali, codice campagna, autenticazione, asset, e dossier collegati. 46 definizioni distinte censite, 28 scenari proposti. Non verificati DB installato, tutti i consumer/seed, tutte le query frontend/backend o esecuzione dei test; nessun test runtime o migrazione. Non dichiarare multicampagna funzionante. Nessun dato riservato, codice applicativo, branch runtime, SQL, merge o deploy. La regia mantiene il controllo delle decisioni trasversali e dei prompt operativi.
