# Pokélar – Combat rework, livello 2

Pacchetto di implementazione **candidato**, non patch già applicata. Contiene codice riusabile, test unitari realmente eseguiti e contratti di integrazione. Le cartelle `php/`, `ts/`, `tests/` rimangono sotto `docs/combat-rework/level2/` finché Codex non integra i moduli. Non sostituire i file di produzione con questi frammenti: sono moduli puri, non un motore di combattimento completo.

## Avvio rapido

1. Estrai lo ZIP nella root del checkout (contiene `docs/combat-rework/`, incluso il livello 1).
2. Esegui `bash docs/combat-rework/level2/tests/run.sh` (PHP CLI ≥8.1, Node, tsc disponibili; nessuna rete/database).
3. Dai a Codex `PROMPT_INTEGRAZIONE.md`, poi i sei interventi del livello 1 in `../09_PROMPT_CODEX.md` nell'ordine stabilito.
4. Fai integrare le funzioni con test reali nel repository, non semplicemente copiare i file nella produzione. Il motore attuale resta l'autorità per abilità, mosse e oggetti dinamici.

## Contenuto

| File | Scopo |
|---|---|
| `php/ActionLedger.php` | Cariche per più soggetti, quote lineup, prenotazioni, verifica budget e compatibilità eventi |
| `php/IntegrationBridge.php` | Adattatore per contatori attuali; preserva esclusioni legacy e aggregazione Switcher |
| `php/TrainerPosition.php` | Stato mischia/protetto, transizioni a fine round, ricerca e raggiungimento copertura |
| `php/TargetPolicy.php` | Cardinalità fissa, ragioni di esclusione, richiamo, portata e grant Master |
| `ts/targetSelection.ts` | Selezione singola/multipla, pulizia selezione obsoleta, cambio a due ruoli |
| `ts/actionPreview.ts` | Descrizioni dal catalogo livello 1, traduzione formule, anteprima costi e contatto |
| `ts/CombatActionInfo.tsx` | Due componenti React presentazionali: spiegazione azione e selettore bersagli |
| `examples/API_CONTRACT.json` | 12 esempi di body, quote e stati proposti |
| `tests/php_tests.php`, `tests/ts_tests.ts` | 57 casi PHP e 23 TypeScript, unitari e sintetici |
| `TEST_RESULTS.txt` | Esito effettivo del run isolato |
| `INTEGRAZIONE.md` | Mappa del codice, istruzioni precise, compatibilità, test DB e UI ancora necessari |
| `PROMPT_INTEGRAZIONE.md` | Prompt iniziale per utilizzare il pacchetto senza riscrivere il motore |

## Fonti e limiti

Baseline GitHub `claudio-corona/PokeLar`, branch `main`, blob PHP `bb584a79d88403218c028f5246db56e2c706d31e` (`battle_routes.php`), TS `558340c81ef5093709f7da4567c4739d6d8978e6` (`battleModel.ts`), test `719230b04b689e556ddf2fb910bf2a3b6cf99d48` (`items_v5.php`), `package.json` `068021ffbbace78a5d6fa9e744ab4ab5742ef572`. Altri blob nel livello 1. Verificare HEAD prima di integrare. Regole: Corebook 3.0, pp.56–57,64–66,68–69,72–73,80–83,528–529; vedi `../02_REGOLAMENTO.md`. Non si tratta di una riscrittura delle regole. Il pacchetto non aggiunge ID COM.

I test unitari non costituiscono 80 test end-to-end né equivalgono ai 70 scenari di accettazione: coprono sottoinsiemi e proprietà pure, con alcuni test multipli per uno stesso ID. Non è stato eseguito il database MariaDB, il backend completo, il browser o la build Vite del repository. React è fornito come componente da integrare: controllo sintattico TSX separato, non typecheck contro le dipendenze reali. I contratti nuovi (actionCharges, pendingArena, coverRef, manualOutOfRange, grant per richiesta) sono proposte compatibili con le specifiche già approvate, non campi già esistenti.
