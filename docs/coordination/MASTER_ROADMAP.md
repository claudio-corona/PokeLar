# PokéLar — Roadmap coordinata e revisione incrociata
6 dicembre 2026 · proposta tecnica della regia, non prompt autorizzato.
Snapshot dossier: e06b575338ba1465be335ff32fb7364b5083b238 (92 file rispetto a main: 28 combat, 19 crafting, 11 luoghi, 9 entities, 7 modules, 15 master-console, 2 synergies, 1 coordination).
Baseline applicativa: 3d1639b76ff0a2d1e677357e7620b6295a6f3456. Consultare DECISIONS.md, che prevale sulle ipotesi precedenti. Ricognizione delle specifiche, contratti, audit, test, cataloghi e prototipi; nessuna certificazione riga per riga del codice, nessuna esecuzione di suite o DB. Cataloghi CF v2.2 ricontrollati via parsing JSON: 126 ricette/126 ID, 147 slug, 13 profili, 14 ambienti, 780 slot; nessun slug diretto ingrediente/prodotto mancante, nessun output a zero successi. Non equivale a verifica catalogo reale, cicli indiretti o bilanciamento.

## Registro integrazioni
| ID | Rischio / fonti | Raccordo e gate |
|---|---|---|
| INT-01 | E18 vs CF-A04 | Risolto funzionalmente da AS-01/02: loot fisso sempre Master; Foraging solo Attività Secondarie con policy proprie, nessun riuso stock location_loot. |
| INT-02 | CF-A07/P07, API, database e UI; AS-03 | Ledger e menu Attività Secondarie proprietari, Crafting adattatore; budget/parallelismo/finestra AS-Q01 aperti. No clock/ora impliciti. |
| INT-03 | ENT-Q04/Q06, CF-INT-01, AS-03 | Riparazioni UT delegano esito/stato a Entità, consumo a Inventario; REPAIR diagnosi separata, niente doppi tiri/addebiti; AS-Q04 da chiudere. |
| INT-04 | D04 Luoghi, ENT-D07/D09, CF-Q01 | Proposta: istanza Entità referenzia POI fisico canonico (un solo POI primario per istanza), posizione derivata da Luoghi; stazione referenzia istanza, livello/capacità in CF. Porta aperta/chiusa distinta da blocco/sblocco e permesso. FK/cardinalità da confermare; niente stato copiato. |
| INT-05 | CF-INT-03, D09, Battle, Entità | Audit globale dei lock, inventario stale, transazioni e replay prima di scritture cross-domain. Verificare clock→trainer, trainer→loot, trainer multipli in ordine ID, poi ordine di tutti i consumer. Non fissare nuovo ordine completo finché audit incompleto. Nessun lock durante decisione Master. |
| INT-06 | LOC-A01–05 | P0: proiezioni autorizzate, media privati, cache/storage/route legacy MAP/CAMERA, richiesta loot E18 e presenza fisica. Rilascio Luoghi bloccato finché sicurezza e migrazione non verificate. Correzioni legacy isolabili prima della feature, non eliminare accessi legittimi. |
| INT-07 | MOD-04–07 | Baseline index.php:897 usa $accessSql senza definizione in index.php; verificare percorso incluso e correggere con helper canonico, lock e test revoca. NERO possesso vs slot: convalida policy prima di alterare permessi. Terminali target reale, no cartella globale per nuovo flusso. |
| INT-08 | AS-03, progression.php:872–933 | Training esistente (durationHours=2, gameDay client >=1, prove Pokémon/allenatore, TP e recupero Will). Integrare costo UT una volta, giorno canonico, niente bypass legacy, conservare sessioni e disobbedienza; AS-Q03 aperta. |
| INT-09 | MOD-03/07, MC-01, ENT-Q04/Q06 | RNG verificato server per mutazioni; log generico dei dadi non prova autorizzazione, separare tiro libero, prova di dominio e minigioco. Tutti usano meccaniche esistenti, nessuna doppia risoluzione. |
| INT-10 | MC-02 | Prima di usare skill aggiornate in tiri/progressione: allowlist Pokémon only, alias, profili Mega/training, bonifica e rimborso conservativo. Nessuna modifica Trainer/Medicina/cure. Dry run, backup, rollback e test; anomalie richiedono riconciliazione. |
| INT-11 | MC-04/06, Luoghi L2/L4, ENT-D08 | Proposta: area Preparazione campagna con archivio/editor Luoghi, Entità, cataloghi configurazione; Sessione live con dashboard e accesso gestione Luoghi, battaglie, richieste Entità/loot/attività. Widget solo link/dati autorizzati, non nuova coda o motore. UI esatta da confermare. |
| INT-12 | Moduli v0.2 vs Entità v0.3 | Q04–Q06 chiuse; matrice minima da Entità v0.3: REPAIR solo Macchinario, SCAN reperti Altro, NERO Porta/Terminale, TRACE opzionale e ACCESS ordinario configurato. Non importare esempi ampi automaticamente. |
| INT-13 | Entità AUDIT aggiornato 859f63e, TERMINALI_MACCHINARI Q07–12 | Porting selettivo dei 12 minigiochi e controlli, niente backend Express, account, DB JSON, inventario o archivi paralleli. Correggere reward replay, sessionCode non auth, dati client timing/slot, sanitizzazione/ACL e reveal. Le sei nuove decisioni non approvate bloccano integrazioni dipendenti, non Combattimento o Luoghi base. |
| INT-14 | CF v2.2 D10 e rare filter | Specificare sorteggio uniforme sugli slot validi originali e gestione dadi fisici/manuali; niente reroll gratuito o bypass nuclei/rarità. Validare soglie/costi e cicli indiretti, 15 nuovi item solo dopo preflight reale. |
| INT-15 | D05 Luoghi, COM-01–03/06/08, CF-INT-04 | Presenza narrativa separata da inArena e cover; avvio da presenze, sospendere esplorazione e attività dei partecipanti, altri PG continuano. KO/cattura/fuga/richiamo/esito D15; nessuna griglia, nessuna nuova iniziativa. |
| INT-16 | Riposo Extra vs CF-A07/A12 | Voce esplicita, nessun recupero automatico o sistema sonno senza AS-Q02. Conservare fame/sazietà/clock ed effetti medicinali. |

## Sequenza proposta per macrorelease
Non attivare codice o workflow dal ramo documentale. Una macrorelease = ramo runtime per gruppo coerente, commit separati per fasi e test. Nessun branch per singola modifica; una sola macrorelease runtime attiva come default. Base runtime dall'ultima main approvata; integrare documentazione revisionata (solo docs) in checkout con modalità concordata, senza promuovere automaticamente tutto il ramo docs in produzione. Prima di ogni release fissare SHA documenti e aggiornare audit delta; se arriva nuova revisione, integrare consapevolmente e registrare variazioni.

| Fase | Contenuto | Dipendenze / uscita |
|---|---|---|
| R00 | Preflight condiviso e correzioni legacy urgenti | Inventario lock e sync, workflow deploy, schema readiness, suite baseline; difetto NERO MOD-06 e P0 media/loot da circoscrivere. Se manca fondazione Luoghi, non promettere presenza verificata: mitigazione esplicita o rinvio con rischio noto. E18 non deve essere aggirato tramite API legacy al rilascio L6. |
| R01 | Combat Rework V2 | Sei fasi interne COM nell'ordine 09_PROMPT_CODEX; un ramo, sei commit collaudati; hook Luoghi/Entità non attivati prima dei contratti. Gate: 70 scenari e regressioni reali, DB/API/UI, build. Non introdurre COM-04/11. |
| R02 | Console Master e correzione skill | MC-02 prima delle nuove schede/tiri e training UT; poi MC-01/04/05/06 coerenti con Combat Rework. Tiro libero privato, idempotenza, note CAS e privacy; intro MC-03 isolabile. Non aggiungere pagine dei domini non pronti. |
| R03 | Luoghi 1.2 | L0–L6: gerarchia, mappe, POI, posizione, memoria/ACL, live, player, accessi e loot esplicito Master. L3 sicurezza prima dell'attivazione PG. F19 MAP precedente; integrazione battaglie D13–D15 dopo D05. L7 Entità/Moduli solo con contratti disponibili. |
| R04 | Entità e Moduli ordinari, nucleo integrato | Prima identità/modelli/istanze/stato e POI, poi operazioni/configurazione, regia, porting minigiochi approvati, MAC/terminali secondo Q07–Q12; moduli come adattatori alle stesse operazioni. Nessuna espansione sinergie. Possibili sottorilasci coerenti; nessuna pubblicazione di motore parziale con bypass. |
| R05 | Attività Secondarie | Fondazione ledger UT, menu e finestra; Crafting/Cooking, Foraging; integrazione Riparazioni con Entità, Riposo e Allenamento con regole approvate. Possibile motore puro e validatori prima di R03/04, non attivare percorsi incompleti. AS-Q01–06, CF-Q01–08, preflight, test. |
| R06 | Nuove sinergie | Rinviato; conservare quattro esistenti senza estenderle. MAP sinergie dopo Luoghi/Moduli. |
 
## File condivisi / ordine di responsabilità
- public/api/index.php, db_ops.php, schema_migrator.php, database/schema.sql e install/upgrade: refactor minimo, coordinamento migrazioni additive, nessun ID duplicato o drop dati. Non sovrascrivere codice di release precedente.
- public/api/battle_routes.php e battle_rules.php: R01 proprietario; R03 aggiunge hook transazionali presenza D05, non modifica regole; R05 verifica partecipazione.
- public/api/progression.php, src/data/pokeroleSkills.ts e proiezioni: MC-02 precede AS training; non copiare trainer/pokemon progression.
- App.tsx, MasterAdminModal.tsx, cloudDbClient.ts, src/types/pokelar.ts, PokelarChassis.tsx e nav mobile: estensioni sequenziali per release, non rewrite; nuovi route/dialog adapter modulari.
- campaign_time.php e helper inventario: preservare clock, effetti e dosi; AS usa receipt/ledger distinto, non ricostruire log.
- media/asset, ARCHIVE e MAP/CAMERA: autorizzazioni server e cache coerenti per ogni consumer. NERO non concede documento indiscriminato. Segreti mai nelle fixture pubbliche.
- Workflow: deploy-cloudways.yml ha push main/master e workflow_dispatch; branch docs non è deploy. Non fare merge in main prima della decisione di rilascio.

## Gate comune prima di ogni merge
Diff limitato alla fase, audit HEAD, test baseline e nuovi test su DB isolato (fresh install e upgrade ripetuto), build/lint e PHP syntax, test frontend desktop/mobile, due account e due dispositivi, replay/rollback/revisioni, proiezioni/permessi anche con URL indovinato; preservare dati esistenti e compatibilità storica. Verificare sync inventario dopo operazioni server, fail mid-transaction, cambio giorno/finestra, battaglia/attività, copie documenti, revoca accesso. Nessun test unitario isolato spacciato per E2E. Documentare esiti e test non eseguiti. Backup, rollback, migrazioni e release approvati separatamente; non deploy in combattimento in corso. Non usare dati produzione.

## Restano da definire prima dei prompt
AS-Q01–06; D04/D05/D07/D09 Luoghi (principi funzionali approvati, contratto tecnico no); ENT-Q07–12, matrice/validazione porting; NERO slot e policy; MC-02 dati e refund; UI privacy, note e preferenze; CF bilanciamento e compatibilità sfere, no_roll, D10 filtrato. Non bloccare R01 su dettagli minigiochi o Riposo Extra: solo gate pertinenti alla fase. Le decisioni approvate non vengono riaperte.
