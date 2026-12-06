# Audit preliminare — recupero selettivo Terminale-Silph
6 dicembre 2026 · analisi statica, non esecuzione. Riferimenti a codice, non copie. Non è l'audit della nuova versione che l'utente sta preparando.

## PokéLar — baseline main 3d1639b76ff0a2d1e677357e7620b6295a6f3456
- AGENTS.md e SILPH_UI_GUIDELINES.md: preservare layout approvati, identità Silph, separazione Console/giocatori/Battle Organizer, controlli specifici, verifica desktop/mobile.
- database/schema.sql: locations e location_loot (circa 495–524), trainer_inventory, trainer_modules, archive_documents, archive_document_assignments, operation_logs, com_messages; riusare i domini, non replicarli.
- src/types/pokelar.ts: LocationEntry e LocationLootEntry (672–700); nella baseline non esiste il contratto POI/Entità definitivo.
- src/components/MasterAdminModal.tsx: gestione Luoghi, pubblicazione, immagini e loot (317–326, 539–559). Non fare un secondo editor Luoghi.
- src/components/touchscreen/MapRadarTouchScreen.tsx: consumo Luoghi pubblicati e raccolta loot; MAP non è la futura schermata autonoma Luoghi.
- src/services/cloudDbClient.ts: fetchPublishedLocationsFromDb, collectLocationLootInDb, funzioni admin location; estendere client esistente.
- public/api/index.php 929–978: GET published usa SELECT * e filtra pubblicato/non segreto; POST collect autentica, blocca trainer poi loot, verifica non raccolto e inserisce BORSA. Non verifica presenza; non riusare indiscriminatamente SELECT * e inserimento diretto. Correzione coordinata Luoghi/Inventario.
- public/api/admin_routes.php 2249–2329: CRUD Luoghi e loot; ruolo Master nel router; mantenere percorsi esistenti.
- REPAIR e ROCKET: RepairTouchScreen.tsx presenta diagnostica/step e MasterResponseCard; RocketTouchScreen.tsx ha scansione/copia archivio e bypass; modulesData.ts e PokelarChassis.tsx gestiscono modulo segreto ed effettiva installazione. Verificare anche sul server, non affidarsi alla UI.
- ARCHIVE: ArchiveTouchScreen.tsx e API esistenti con assegnazioni, copie e permessi; accesso al terminale non concede automaticamente accesso ai documenti.
- docs/module-synergies.md e migrazione 2026_12_05_module_synergies.sql: sistema preesistente, prove/risposte/operazioni; nessuna nuova sinergia in questa fase.
- Migrazione 2026_12_02_campaign_time.sql: tempo narrativo distinto dal timer reale.

## Terminale-Silph — audit storico f3e77af22d77d30cd5c8909eb35e67cadd574f58
Nel sorgente storico: React/TypeScript/Vite, backend Express/WebSocket, JSON persistente. Il PokéLar ha stack frontend affine ma backend PHP/MariaDB. I dettagli sotto sono riferimenti all'analisi precedente, non una conferma dello stato attuale del repository.

| Gruppo | Valutazione preliminare |
|---|---|
| src/components/puzzles/*, PuzzleHost.tsx | recuperare selettivamente grafica e logica React dopo audit |
| src/utils/circuitEngine.ts | isolare motore puro, verificare determinismo e correttezza |
| server/puzzleValidator.ts | portare solo logica verificata lato PHP; non fidarsi di dati client |
| MachineryEditor.tsx, MachineryView.tsx | riusare controlli utili, evitare editor generico sovradimensionato |
| TerminalEditor.tsx, AccessGate.tsx, DocumentViewerModal.tsx | adattare accessi e visualizzazione; permessi ARCHIVE |
| PuzzleSequenceEditor.tsx | valutare solo sequenze necessarie, non importare automaticamente |
| LiveDirectorPanel.tsx | integrare controlli utili nella Console Master |
| DeviceArchive.tsx | riferimento per catalogo modelli/istanze |
| src/types/silph.ts, server/sanitizer.ts | riferimento concettuale e separazione dati riservati |
| src/utils/soundEngine.ts | riuso se compatibile con audio esistente |
| server.ts | riferimento alle funzioni; non importare backend Express |
| server/storage.ts, server/auth.ts, InventoryManager.tsx, App.tsx | non importare: JSON, account, inventario e app paralleli |
| server/seedData.ts, server/driveProxy.ts | non importare dati o token; integrare tramite sistemi autorizzati |

Inventario storico dei 13 tipi di puzzle: node_connection, rotating_circuits, memory_sequence, cipher_decode, mastermind, data_reconstruction, frequency_sync, energy_stabilization, timing_precision, system_repair, flow_balancing, genetic_recomposition, energy_circuit (quest'ultimo riusa il componente dei circuiti rotanti). Decisione successiva del 6 dicembre: mantenere tutti tranne node_connection (A. Connessione dei nodi). I 12 tipi ammessi sono rotating_circuits, memory_sequence, cipher_decode, mastermind, data_reconstruction, frequency_sync, energy_stabilization, timing_precision, system_repair, flow_balancing, genetic_recomposition, energy_circuit. L'utente riferisce di aver sistemato gli editor dei macchinari e circuiti; verifica tecnica ancora da eseguire sul nuovo push.

### Rischi storici da ricontrollare dopo il push
| Priorità | Evidenza storica | Verifica richiesta |
|---|---|---|
| alta | server.ts solve-puzzle (749–782): reward processing anche su puzzle già risolto, reset activePuzzleId dopo gli effetti | autorizzazione, idempotenza, transizione al prossimo puzzle |
| alta | circuit-update (857–876): insertedItemId accettato dal client; validatore usa catalogo globale | proprietà effettiva, quantità, slot, consumo e transazione |
| alta | accesso a sessione tramite codice; guardie non uniformi | autenticazione/ruolo/partecipante/presenza per tutte le operazioni |
| alta | validatori di timing/hold basati su contatori client | verificare protocollo e limiti; nessuna ricompensa su dichiarazione non verificata |
| media | sequenceSteps inizializzato ma avanzamento non pienamente verificato | sequenze solo se richieste, test progressione/ripresa |
| media | timer e broadcast con ordine persistenza/lettura potenzialmente incoerente | scadenza server, revisioni, ricarica e reconnect |
| alta | visualizzazione documenti e upload: proiezioni/ACL da verificare | niente soluzioni, note Master o URL privati nei payload giocatore |

Queste sono criticità dell'audit storico, da riprodurre o scartare sul nuovo commit, non accuse sul codice aggiornato. Nessun test runtime o build dei repository eseguito in questo dossier. Non pubblicare sorgenti privati, seed, file/media o contenuti di campagna.

## Audit incrementale — main 859f63e797f38d76a50d822fafdb5b042fc638cd
Commit del 6 dicembre 2026 18:23:50 UTC: implementazione dipendenze elementi dei macchinari. Verificato staticamente il tree e le sezioni seguenti. La dichiarazione dell'utente di aver sistemato gli editor è riscontrata nella presenza delle funzionalità, non prova del loro funzionamento runtime.

| Fonte | Evidenza | Raccordo |
|---|---|---|
| src/types/silph.ts 1–156 | 8 temi, 9 modalità accesso, 8 tipi documento, 7 reveal mode, configurazione tentativi e reward | mantenere editor e modalità se approvate; niente archivio/inventario parallelo |
| src/types/silph.ts 264–351 | 8 controlli macchina, linkedKnobId, requiresElementIds, requiredForStart; sequenze | recupero visuale e logica interna, non nuovo framework universale |
| MachineryEditor.tsx 73–80, 114–115, 320–391, 553 ss. | griglia con valutazione, link indicatori/manopole, prerequisiti e leve | riusare editor; testare riferimenti e duplicazione |
| MachineryView.tsx 39–60, 160–161, 371 ss. | valutazione circuito e link/precondizioni nella UI | separare stato sessione da stato canonico |
| server.ts 970–1084 | controllo prerequisiti leva, slot, range, leve obbligatorie, primo circuito, attivazione automatica | verificare server e inviare risultato al Master; non attivare mondo automaticamente |
| src/utils/circuitEngine.ts 107 ss. | evaluateCircuitGrid, energia e override | isolare funzione pura, validare input e ownership |
| PuzzleHost.tsx 5–16 | import dei 12 componenti storici (13 tipi) | rimuovere NodeConnectionGame e tipo/registrazione nel porting; conservare gli altri |
| TerminalEditor.tsx 278 ss., 362–370, 595–634 | editor accessi/bypass e modalità reveal | adattare a moduli, inventario, ARCHIVE |
| LiveDirectorPanel.tsx 53–79, 176 ss. | controlli timer, esito, allarme, blackout, audio | integrare Console Master, non importare dashboard |

### Criticità riconfermate sul nuovo commit (analisi statica)
- server.ts 837–870: solve-puzzle accetta sessione per codice, non verifica in questo handler accessGranted o puzzle attivo; applica reward anche dopo soluzione già registrata e azzera activePuzzleId. Incompatibile con Q06. Risultato e conseguenza devono essere distinti; eventuale sblocco autorizzato dal Master, idempotente.
- server.ts 946–968: circuit-update accetta insertedItemId e coordinate/chiavi client senza validazione di proprietà nel percorso mostrato; usa catalogo db.items. Verifica slot, item reale, partecipante, tipo/limiti del controllo. 970–1084: aggiornamento machineryControlValues non rifiuta esplicitamente ID ignoto nel percorso mostrato; start_sequence valuta il primo circuito. Testare più griglie e prerequisiti invalidi/ciclici, valori numerici e confini. Non introdurre rete fisica globale.
- server/puzzleValidator.ts 89–99, 199–225, 228–237: validatore usa catalogo per circuiti/riparazione; heldSeconds/hits dichiarati dal client. Non usare il client come autorità sulle conseguenze. Validazione verificabile e Master obbligatorio.
- server/sanitizer.ts 10–66: cartelle via spread, titoli/ID/requiredPuzzleId dei documenti bloccati, contenuti e URL per documenti ritenuti accessibili; sblocco derivato da solvedPuzzleIds. Non importare tale derivazione automatica: Q06, proiezione autorizzata per campi e documento, titoli nascosti quando non rivelabili. Non inviare raw config.
- DocumentViewerModal.tsx 12–59: timer locale inizializzato al mount, download Drive al mount. server.ts 1097–1141: verifica accessGranted/cartella/documento, non finestra di reveal in handler. Applicare scadenza/replay e autorizzazioni server, senza promettere DRM o cancellazione di dati già ricevuti.
- server.ts 292: route upload da verificare insieme alla policy media. Non importare token Drive in memoria, sessionCode come autenticazione, seed o media privati. Usare account e storage protetto PokéLar.
- PokéLar public/api/index.php 815–928 (letto al commit documentale 1df6506b3a5b5bd98f6eb0ded6862798b3884edc): ARCHIVE /my e /copy con assegnazioni e can_share; /rocket/terminal usa cartella selezionata globalmente e nel POST usa $accessSql (verificare definizione nel contesto). Raccordo con audit Moduli MOD-06. Non modificare la route legacy in questa fase; convergere su target reale e permessi individuali.
- Sequenze e timer/broadcast storici restano da verificare; nessun esito runtime, test di build o test funzionale eseguito.

Nessun file sorgente privato copiato. Il nuovo audit non approva automaticamente il porting, il formato dati o tutte le opzioni grafiche.
