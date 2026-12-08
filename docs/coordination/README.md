# PokéLar — Regia delle implementazioni
Versione 1.2 · 7 dicembre 2026

**Aggiornamento:** leggere [DECISIONS.md](DECISIONS.md) (decisioni approvate e questioni aperte) e [MASTER_ROADMAP.md](MASTER_ROADMAP.md) (revisione incrociata e sequenza proposta). Questi due documenti prevalgono sulle proposte anteriori incompatibili. Snapshot dei pacchetti revisionati e congelati: ddec7d2b8918e47f374749181d0d6bc0e508890a.
Branch di raccolta: docs/implementation-plans, derivato da docs/combat-rework.
Baseline audit: main 3d1639b76ff0a2d1e677357e7620b6295a6f3456.
Questo ramo raccoglie specifiche, fixture sintetiche e prototipi isolati sotto docs/. NON è un ramo di produzione. Non eseguire SQL, non modificare runtime o workflow, non fare merge/deploy. Il repository è pubblico: vietati credenziali, dump reali, dati personali, spoiler di campagna, media riservati e materiale non autorizzato.

## Consegna esecutiva definitiva v1.0
**Punto di ingresso per Codex:** [EXECUTIVE_PLAN.md](EXECUTIVE_PLAN.md), [EXECUTION_CONTRACTS.md](EXECUTION_CONTRACTS.md), [EXECUTIVE_PROMPTS_CODEX.md](EXECUTIVE_PROMPTS_CODEX.md). Ordine adottato R00 → CAM → R01 → R02 → R03 → R04 → R04-D → R05; R06 sospesa. Otto prompt sequenziali, una macrorelease runtime per volta, nessun branch per sottofase. Questi documenti prevalgono su sequenze e proposte tecniche anteriori incompatibili; DECISIONS.md e dossier approvati governano le regole funzionali. Campagne v0.4 e Distribuzione v0.3/v0.4 recepite; 114/114 assert JS CAM rieseguiti dalla regia, Distribuzione 649 asserzioni dichiarate fra versioni (non rieseguite qui). Nessun runtime iniziato, nessun DB/migrazione/deploy. Iniziare solo Prompt 01 su istruzione dell'utente; successivi dopo verifica della regia. Gate tecnici non certificati da questa consegna.

## Preparazione R00 v2
[R00_OFFLINE_V2.md](R00_OFFLINE_V2.md): nuove patch candidate D1 snapshot inventario e C2 ACL location_image; diagnostica E read-only. Sei patch R00 applicabili alla baseline in ordine documentato, 34+21+12 nuovi controlli isolati superati. Archivio cumulativo consegnato in chat. R00 non chiusa: DB, migrazioni, browser e collaudo concorrenza ancora necessari. Moduli R04 aggiornato al commit 4ef4b2c con nucleo PHP/TS e 69 controlli isolati riportati dal dossier. Nessuna pubblicazione runtime.

## Collaudo offline del 7 dicembre
[OFFLINE_VALIDATION_2026-12-07.md](OFFLINE_VALIDATION_2026-12-07.md) contiene i risultati delle suite eseguite sui due ZIP, il registro delle cinque patch candidate locali e i gate residui. Le decisioni approvate aggiornate sono consolidate in DECISIONS.md. Nessun runtime applicato su GitHub. L'archivio delle patch e dei log è consegnato in chat; non è incluso nel repository.

## R00 — preflight in corso
Specifiche e audit statico: [R00_PREFLIGHT.md](R00_PREFLIGHT.md). Handoff operativo: [R00_PROMPT_CODEX.md](R00_PROMPT_CODEX.md). Proposta ramo runtime unico work/r00-r01, creato da Codex se assente. R00 non ancora collaudato: sei patch candidate R00 preparate e riapplicate su copia locale, nessuna patch applicata al runtime GitHub, nessun DB, nessun merge/deploy. Correzione INT-08: training legacy master-only, da preservare; AS v3.0 autorizza submit PG circoscritto alla sessione configurata dal Master.

## Preparazione senza Codex
[PRE_CODEX_WORK.md](PRE_CODEX_WORK.md): verifica del delta v2.3, risultati statici, prototipo puro Crafting/Foraging e runner di consistenza trasversale. Eseguire i runner sotto `docs/coordination/prototypes/` dal checkout. Nessuna prova runtime o autorizzazione di rilascio.

## Perimetro R01 aggiornato
[R01_SCOPE_UPDATE_2026-12-07.md](R01_SCOPE_UPDATE_2026-12-07.md): COM-21–30 approvate, livello 3 e verifica di coerenza dei cataloghi; COM-25 differita a R03, Q1–Q3 vincolanti. Il prompt originale COM-01–20 non è più sufficiente; la regia propone due fasi aggiuntive sul medesimo ramo. Nessun runtime collaudato. MC-07/09 condividono la presentazione giocatore.

## Verifica delle fasi R00–R06
[PHASE_REVIEW_2026-12-07.md](PHASE_REVIEW_2026-12-07.md): 14 comandi locali rieseguiti con esito positivo, 251 nuove asserzioni AS in JS, regola training verificata sul manuale, gate e dipendenze per ogni fase, proposta B3 NERO e DEX per target in R01. Nessun collaudo DB/browser/build, nessun runtime pubblicato. Prevalgono decisioni aggiornate R04/R05 rispetto alle ipotesi storiche.

## Aggiornamento MOD-19/20
[DEVICE_REVIEW_2026-12-07.md](DEVICE_REVIEW_2026-12-07.md): batteria PG con rate configurabile Master nel menu Campagna, ACCESS preinstallato LV1–3 fuori slot; 33 test originali e 70.700 controlli di saturazione rieseguiti localmente. Proposta sottofase R04 dispositivo, gate Tempo/writer/ACL; rapporto storico; 100% iniziale e spegnimento a 0% ora approvati nel delta seguente. Nessuna patch runtime.

## Delta MOD-19 e AS v3.1
[DEVICE_TRAINING_DELTA_2026-12-07.md](DEVICE_TRAINING_DELTA_2026-12-07.md): batteria 100% iniziale, 0% spegne il PokéLar (non l'app), ricarica relativa multi-PG nel menu Campagna; AS14/15 recupero Will e scarto sessioni test senza azzerare altri dati. 974 assert AS verificati in JS, 63 scenari AS e 25 BA/AC pianificati, nessuna migrazione o collaudo runtime. Prevale sui rapporti precedenti incompatibili. Macro-roadmap invariata.

## Consolidamento CAM, Distribuzione e M1–8
[REVIEW_CAM_DISTRIBUTION_M1_M8.md](REVIEW_CAM_DISTRIBUTION_M1_M8.md): 21 CAM, 16 H e 8 M approvate. Fondazione predisposta multicampagna con una sola operativa; proposta fase CAM dopo R00, preferibilmente prima R01, comunque prima nuovi schemi R03–05, da approvare. Distribuzione sesta categoria Entità e servizio R04-Dist; M6 grant DEX per tutta la lotta, M8 risposte attuali preservate. 40 CAM scenari pianificati, 171+77 assert Distribuzione riportati, non rieseguiti in questa revisione. Nessun runtime/SQL/deploy. Prevale sui rapporti anteriori incompatibili.

## Registro dei pacchetti
| Percorso | Stato alla revisione |
|---|---|
| docs/campaigns/ | v0.4, CAM-Q01–21 approvate, 46 definizioni censite, 40 scenari pianificati, 114 assert JS verificati; fondazione e migrazione da collaudare |
| docs/combat-rework/ | presente, livello 3, COM-01–30 (04/11 escluse, 25 differita), test isolati |
| docs/crafting-foraging/ | presente, AS v3.1, 126 ricette attive; AS01–AS15 approvate, 974 assert verificati; cutover training selettivo e raccordi tecnici |
| docs/luoghi/ | presente, v1.2 + G1–G4, 24 decisioni, H1–16 Distribuzione; prototipi v0.4 e Distribuzione v0.2 planner/v0.3 service/v0.4 UI; v0.1 storico |
| docs/entities/ | presente, v0.4, Q01–Q12 approvate + estensione H1 sesta categoria; 67 controlli tecnici isolati superati |
| docs/modules/ | presente, audit individuale, NERO slot, DEX mirato e MOD-19/20 approvati; M1–M8 approvate, 29 BA/AC pianificati, DEX intera lotta, CAMERA ARCHIVE, risposte conservate |
| docs/synergies/ | presente, nuove sinergie rinviate |
| docs/master-console/ | presente, MC01–09 + gate SILPH, MC07/09 presentazione condivisa, MC08 v2 rimozione parametro |

Ogni consegna: un commit coerente sul ramo comune, soltanto nella cartella di competenza, partendo dal suo HEAD aggiornato; usare percorsi espliciti, verificare diff e hash, non force-push. Se i file esistono, confrontare versioni e preservare il lavoro precedente. Segnalare audit baseline, decisioni approvate vs proposte, dipendenze, test effettivamente svolti e lacune. Il coordinatore risolve sovrapposizioni in docs/coordination/; nessuna chat tematica deve cambiare autonomamente i contratti degli altri domini.

## Contratti condivisi — proposta di consolidamento
Le decisioni funzionali approvate prevalgono su studi e prototipi. I nomi di funzioni/tabelle qui non sono obblighi implementativi.

| Dominio proprietario | Responsabilità unica |
|---|---|
| Luoghi | locations.id, POI, posizione/presenza, accesso e proiezioni autorizzate; location_loot conserva la raccolta fissa |
| Entità | Identità dell'oggetto fisico interattivo, alimentazione, danno, operatività, azioni, stato porta; POI e postazione referenziano lo stesso oggetto |
| Inventario | items e trainer_inventory, profili d'uso, dosi, stack, proprietà, riserve, assegnazioni; ogni prodotto o risorsa usa slug canonico e helper esistenti |
| Tempo | campaign_config, campaign_hour e revision; Master controlla clock e confini di otto ore |
| Attività Secondarie | Menu, disponibilità giornaliera UT e coordinamento di Crafting, Foraging, Riparazioni, Riposo Extra e Allenamento Pokémon; ledger distinto dal clock |
| Crafting/Foraging | Ricette/versioni, capacità di produzione/raccolta, livelli, profili casuali; riuso ledger Attività Secondarie e inventario; nessuna seconda mappa, borsa o fonte dello stato macchinario |
| Moduli | Capacità e accesso da slot realmente equipaggiati, risposte e operazioni esistenti; bonus di campagna solo nel contesto autorizzato |
| Combattimento | Stato battaglia, partecipanti, turni, action ledger e consumo; nessuna griglia nuova; presenza narrativa non derivata da inArena |
| Console Master | Navigazione e componenti live condivisi; niente dashboard duplicata |

### CF-INT-01: POI/postazioni e accessi (D04 Luoghi)
Il pacchetto Luoghi propone location_pois e location_positions. Non creare entity_id o FK finché non è noto il contratto Entità. Una postazione fissa ha una sola associazione fisica canonica a POI/entità, da cui si ricavano luogo e operatività; specializzazioni e livelli sono capacità Crafting, non stato operativo duplicato. Una stazione senza entità interattiva può avere abilitazione locale, non un motore guasti parallelo. Le portatili derivano dall'inventario; usare item canonici. Accesso, visibilità, presenza e autorizzazione all'attività sono verificati sul server; la modalità di movimento non equivale automaticamente all'autorizzazione a produrre. Nessuna distanza metrica obbligatoria. Nessuna eredità di capacità per luogo padre. Il loot fisso non viene riutilizzato come stock random. AS-01/02: raccolta esplorativa E18 richiede autorizzazione esplicita Master per ciascun oggetto; Foraging è attività secondaria con UT e policy proprie, non passa dalla coda E18.

### CF-INT-02: UT/clock
Confermata compatibilità tecnica tramite ledger separato: nessuna route attività modifica campaign_hour, fame, sazietà o eventi. Il clock attuale è Master-only, fasi 0/1/2 da 8 ore. Se clock non impostato, non inventare un giorno. Base 8 UT giornaliere documentata in Crafting v2.2; budget individuale e parallelismo approvati (AS v3.0); 8 UT default modificabili, apertura globale e per PG. Ledger di Attività Secondarie, reset logico su giorno canonico, non cancellazione dello storico. Non equiparare UT a ore. Durate 6/8 UT di tre ricette da convalidare (TEC-006, TEC-007, ART-012); attività mirata, quantità e rigenerazione restano scelte di gioco, non risolte dalla regia tecnica.

### CF-INT-03: transazioni e inventario (D07/D09 Luoghi)
Evidenza baseline: index.php 929–978 blocca trainers prima della riga location_loot; inserisce direttamente BORSA senza factory e non verifica presenza; GET published restituisce SELECT *. db_ops.php 897–929 fornisce lock trainer e verifica riserve; campaign_time.php 158–216 blocca clock prima dei trainer. L'ordine Crafting proposto (clock/group/day → luogo/station/entità → trainer → inventory) rischia inversione con legacy loot. Non cristallizzarlo. Prima fase Codex: inventario completo dei lock di battle/item/transfer/loot/clock/entità e piano unico compatibile. Preservare l'ordine clock→trainer quando coinvolti e trainer→loot nel percorso legacy finché tutti i consumer siano migrati insieme; eventuale mutex Luoghi va introdotto coerentemente in tutte le route coinvolte. Non attendere Master sotto lock. Transazione unica per receipt, UT, capacità, input e output. Revalidare versioni, disponibilità e ownership; stessa requestId e hash restituisce receipt, payload differente 409. Correggere insieme la raccolta legacy (accesso, proiezione sicura, factory) in Luoghi e inventario, non nel solo Crafting. Verificare anche la sync asincrona inventario: nessun snapshot obsoleto deve sovrascrivere un'assegnazione server. Mai riscrivere eventi storici, profili di strumenti o ID. Seed SQL solo dopo preflight schema/slug/duplicati e test di ripetizione su DB isolato. Se collisione nome/slug, bloccare e riconciliare esplicitamente.

### CF-INT-04: combattimento (D05 Luoghi)
inArena e copertura appartengono alla battaglia, non sono coordinate o stato di presenza. Per evitare un consumo concorrente, la prima integrazione non esegue attività dei partecipanti durante lotte attive/sospese; eccezioni sono da approvare e integrare nel motore. Non alterare actionCharges, cure, cattura, held, Switcher, iniziativa e manovre. Coordinare apertura/chiusura battaglia e cattura/fuga con posizione prima dell'attivazione.

### CF-INT-05: Moduli
La v2 Crafting distingue MED/REPAIR +2, SCAN +1 opzionale nel ricettario; Foraging prevede SCAN +2 pertinente e MAP/MED +1 indiretto. Sono bonus di campagna specifici, non un cambio globale di Moduli o Sinergie; non cumularli e non aggiungere sinergie nuove. Disponibilità server, slot e policy reali. Confermare i casi con la chat Moduli e con le regole del ricettario, non trasformare un referto in riparazione automatica.

## Gate e sequenza provvisoria storica
La sequenza sottostante resta riferimento storico; applicare la proposta aggiornata di MASTER_ROADMAP.md e le decisioni AS-01–04.
1. Raccogliere pacchetti; audit diff e contratti globali; chiudere D04/D05/D07/D09 e le dipendenze.
2. Combat Rework, sei fasi su un unico ramo feature con commit separati; test integrazione. Esclusi nuovo algoritmo iniziativa e griglia.
3. Console Master: componenti condivisi, non rifacimento dei sistemi.
4. Luoghi baseline 1.0: dati/presenza/privacy/accesso, raccolta legacy compatibile.
5. Entità + Moduli scope ridotto: un'identità fisica e contratti condivisi; sinergie nuove rinviate.
6. Crafting/Foraging: motore puro e validatori, preflight e integrazione con i domini disponibili, UI e test reali. Possibile sviluppo isolato prima, non attivazione.
7. Sinergie ordinarie e MAP solo quando approvate.
Ordine indicativo, da aggiornare a ogni consegna. Per qualsiasi ramo runtime: test PHP/MariaDB isolati, build/lint, verifiche desktop/mobile e regressioni esistenti, diff autorizzato, review prima del merge e deploy esplicito dalla regia. Nessun deploy dal ramo docs.

## Verifica Crafting del 6 dicembre — archivio v2.0
Per i dati v2.2 usare MASTER_ROADMAP.md e docs/crafting-foraging/VERIFICA_DATI.json; tutti i sette pacchetti sono ora presenti.
ZIP: 17 file (16 elencati nel manifest), 16 hash corretti; 126 recipe_id univoci; 144 slug catalogo univoci; nessun riferimento ingredienti diretti/gruppi/output o loot diretto mancante nel catalogo locale; soglie ordinate/univoche, nessun output a zero successi; 13 profili × 6 fasce × 10 slot = 780, quantità output/loot positive; conteggi livelli coincidono. Non è verifica del catalogo reale, SQL o runtime. Le specifiche Luoghi e Sinergie disponibili sono state consultate per le sezioni rilevanti; mancano i pacchetti completi Entità/Moduli/Console. Non dichiarare chiuse le decisioni aperte senza conferma.

## Quesiti residui v1.1
[EXECUTION_RESIDUALS.md](EXECUTION_RESIDUALS.md): primo Admin designato in chat privata, bootstrap una tantum senza PII nel repo; audit import strumenti e mapping is_custom, sorgente minigiochi accessibile alla regia, contratti tecnici lifecycle/Distribuzione/AS, proposte gioco rate batteria, Foraging e vendita integra da confermare. Nessun DB/runtime/deploy; ordine v1.0 invariato.

## Conferme funzionali A–D v1.2
[FINAL_FUNCTIONAL_DECISIONS.md](FINAL_FUNCTIONAL_DECISIONS.md): 4/4 confermate, rate batteria 11%, niente abbandono volontario dopo avvio AS, parametri Foraging approvati, vendita solo integra. Prompt esecutivi aggiornati; precedenti proposte incompatibili superate. Rimangono gate tecnici e playtest. Nessun runtime/migrazione/deploy.

## R00 avviata — esecuzione 01
[Registro R00](R00_EXECUTION_01.md) e [diagramma dipendenze](EXECUTION_DEPENDENCIES.md). Ramo `work/r00-r01`, commit applicativo `1c238453c5c93eecbc575b75fce7315db33bd424`: B1/B2/B3/C1 committati, 34 test NERO; C2/D0/D1 candidato cumulativo verificato localmente, non committato; R00-E e DB/HTTP/browser/lock completi ancora aperti. R00 in implementazione, nessun merge/deploy. Per proseguire usare SHA runtime verificato, non ricreare o resettare ramo e non riapplicare le patch già presenti.

## R00 — esecuzione 02 (stato corrente)
[Registro R00-02](R00_EXECUTION_02.md): D0/D1/C2 committati, E sanitizzazione parziale; runtime `7940abdd2df9e5aaf42606f14c46d4614a7d3650` (6 commit da main). Workflow CI isolato senza deploy in coda, gate R00 ancora aperto. Questo aggiornamento prevale sugli stati storici precedenti. Nessuna autorizzazione a CAM, merge o deploy.

## R00 — esecuzione 03
[Registro R00-03](R00_EXECUTION_03.md): collaudo MariaDB reale e build/lint riusciti, test media e Pozioni adeguati al runtime esistente, diagnostica feature schema e guardie 503 verificate. Runtime `f2e7f8338e9d321dba12ab0634bc479f965cb387`, nuovo CI 47935729414 pending; rimangono isolamento strace, audit npm, lock graph/held, media legacy e browser. R00 non chiusa, nessuna autorizzazione CAM/deploy.

## R00 — esecuzione 04
[Registro R00-04](R00_EXECUTION_04.md): baseline 6/6 CI, dipendenze npm aggiornate (12→4, zero high/critical; CI 6/6), lock closeout parent-first, media legacy e PWA protetti, test Chromium SW desktop/mobile PASS, nuove suite mosse/Mega PASS. Race e fixture Borsa da rivalidare sulla CI estesa `ab50200a`, run 47938339994. R00 ancora in collaudo, nessun merge/deploy.

## R00 — esecuzione 05
[Registro R00-05](R00_EXECUTION_05.md): CI 11 confermata 9/9 PASS. Nuovo test backup/restore e upgrade legacy popolato nel commit `d8d5924`, run 48005558511 (10 job) avviato, esito da verificare. Nessun dato reale o deploy.

## Chiusura sviluppo R00 — 8 dicembre 2026
[R00_CLOSEOUT.md](R00_CLOSEOUT.md): runtime d8d5924cab05b2c13c00c3ec4752de45bd685c57, CI 12 10/10 PASS, 17 commit e 35 file da main. Backup/restore e upgrade legacy sintetico verificati. R00 baseline sviluppo conclusa, G6 deploy bloccato, T01–12 con copertura parziale esplicitata e 4 moderate dev-only residue. Prossimo CAM-A su stesso ramo, audit sola lettura; gate writer/ACL/migrazione prima delle mutazioni dipendenti. Delta COM31–36 approvato secondo dossier type-fix e ui, inserito in R01.4/5/8, nessuna modifica runtime R00. Ordine invariato.

## CAM avviata — 8 dicembre
R00 accettata per sviluppo, CI13 10/10 e ripristino contenuto identico dopo fixture race opzionale. [R00_CLOSEOUT.md](R00_CLOSEOUT.md) aggiornato. [CAM_A_EXECUTION_01.md](CAM_A_EXECUTION_01.md): audit statico e nuovo report metadata nel job esistente, CAM-A in corso. Ramo work/r00-r01, nessun deploy, G6 ancora bloccato.

## CAM — perimetro residuo e riduzione del lavoro transitorio (8 dicembre)
[CAM_SCOPE_REVIEW_2026-12-08.md](CAM_SCOPE_REVIEW_2026-12-08.md): audit delle macrofasi e dei 40 scenari, separazione tra test permanenti CAM e funzioni sostituite R01–R05; Magazzino/Mensa R04-D, niente duplicazione. Gate di sicurezza e rilascio invariati. Evidenza CI riferita a SHA specifici; nessun nuovo runtime o deploy in questa revisione.

## CAM — priorità creazione (8 dicembre)
[Decisione e stato CAM-E8](CAM_CREATION_PRIORITY_2026-12-08.md): copia modelli tra campagne rimossa dal perimetro corrente su richiesta del committente, creazione vuota prioritaria; H14 intra-campagna invariato. Gate di attivazione invariati.

## CAM-D/E — revisione pacchetti e gate
[Revisione chiusura tecnica D/E (8 dicembre)](CAM_DE_CLOSURE_REVIEW_2026-12-08.md): evidenze CI, modello campagna semplice, residui per macro e condizioni per l'avanzamento. Non è autorizzazione al rilascio.

## CAM → R01 — avanzamento autorizzato
[Consegna fondazione CAM e avvio R01](CAM_R01_HANDOFF_2026-12-08.md): CI 48121732915 10/10 SUCCESS, raccordo per macro, primo audit R01.1; client completo e CAM-G restano gate release. Copia stralciata, purge rinviato. Nessun merge/deploy.
