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
