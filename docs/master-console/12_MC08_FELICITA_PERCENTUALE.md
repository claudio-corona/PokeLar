# MC-08 v2 — Eliminazione del parametro Felicità percentuale nei Pokémon
Richiesta utente 7 dicembre 2026: «Togliamolo anche come parametro per i pokemon.. è un doppione di felicità, fa solo confusione». APPROVATO: eliminare il parametro duplicato, non soltanto nasconderlo. Questa versione sostituisce integralmente MC-08 v1 (sola visualizzazione). Rimane una sola Felicità, quella esistente in punti 0–5 (happiness); Affiatamento/Lealtà (loyalty) e Sazietà percentuale (hungerPercent) invariati. Nessun nuovo sistema di Felicità. Eliminazione fisica della colonna a fine percorso proposta tecnica, condizionata alla verifica dati, compatibilità e autorizzazione della migrazione; nessun SQL eseguito qui.
Baseline main 3d1639b76ff0a2d1e677357e7620b6295a6f3456. Audit statico via GitHub 7 dicembre; ricerca happinessPercent, happiness_percent, happinessScore ed estratti dei file indicati. Non è inventario certificato di ogni occorrenza (ricerca GitHub può ometterne); ripetere sul checkout completo con rg e audit JSON/SQL.

## Audit dei punti d'intervento
| File | Evidenza | Intervento |
|---|---|---|
| src/components/CampaignTime.tsx 96–111 | TrainerCampaignConditions; fallback percentuale r106, riga percentuale r107 | Lasciare due righe Felicità e Affiatamento. |
| src/components/MasterPokemonFields.tsx 27 | default happinessPercent:100, happiness:null | Eliminare default e campo dagli editor/creazione Pokémon. |
| src/components/MasterRecordFields.tsx | label Felicità (%) e numericKeys | Rimuovere chiave; escludere campo legacy anche da RecordFields generico (non basta rimuovere etichetta). |
| src/types/pokelar.ts | PokemonMember.happinessPercent | Eliminare dal tipo runtime, verificare DTO/import/cache/sync e payload obsoleti. |
| public/api/admin_routes.php 325–328,1189–1221,1342–1371,1426–1435 | GET proiezione, INSERT, UPDATE e copia | Eliminare campo/colonna dai percorsi nuovi e copie; allineare placeholder e parametri. |
| public/api/index.php 510–518 | UPDATE Pokémon include happiness_percent | Eliminare scrittura; preservare altri parametri, ownership e sync. |
| public/api/db_ops.php | proiezione campo su scheda | Eliminare campo da tutte le proiezioni correnti. |
| public/api/item_effects.php 35–37,126–127,188 | tipo effetto happiness = percentuale, happinessScore = punti; cap 5 per punti; non numerico rifiutato | Conservare happinessScore, rimuovere opzione percentuale con strategia legacy sotto; non confondere nome del campo DB con nome effetto. |
| src/components/ItemEffects.tsx 11,28,37,99 | label percentuale, pokemonOnly, selettore Campagna, input Variazione (%) | Togliere possibilità di creare/modificare percentuale; mantenere modifica punti Felicità. |
| database/schema.sql, full_install.sql, 01_upgrade_database.sql, public/api/schema_migrator.php r96, migrations/2026_11_28_additive_console_master.sql | colonna legacy e AFTER happiness_percent per held_item_id | Coordinare fresh/install/upgrade, eliminare dipendenze dalla posizione colonna prima del drop. Non alterare migrazioni storiche già applicate indiscriminatamente. |
| docs/item_effects_system.md | descrive due effetti distinti | Aggiornare documentazione runtime al momento della nuova implementazione. |
| tests/pokemon_evolution.py, tests/item_effects_integration.py | fixture/asserzioni includono campo, test Mine­stra usa tipo happiness | Aggiornare test e aggiungere copertura compatibilità legacy, preservare test di evoluzione/consumo. |

## Patch grafica minima (MC-08 v1 inclusa)
In TrainerCampaignConditions:
```tsx
<p>Felicità · {pokemon.happiness ?? '—'}</p>
<p>Affiatamento · {pokemon.loyalty ?? '—'}</p>
```
Conservare silph-container, silph-titolo-container, Heart, titolo text-xs font-mono font-bold uppercase text-amber-400 flex items-center gap-2 e corpo text-amber-400 font-bold text-xs. Non cambiare pannelli fame, effetti, condizioni, note, Status Allenatore. Nessun nuovo stile. Valore 0 non è null: controllare roundtrip anche in admin_routes.php r1368 dove ($body['happiness'] ?: null) rischia di perderlo; correzione circoscritta a conservazione zero e validazione del campo canonico, non modifica di regole. Valori null restano null/—. Nessun default o conversione dal valore percentuale. Non alterare felicità esistente, affiatamento, sazietà, TP, rango, Battle Bond o requisiti evoluzione.

## Effetti strumenti e dati legacy — dipendenza obbligatoria
Il nome storico dell'effetto JSON "happiness" modifica la percentuale, NON il punteggio. Il nome "happinessScore" modifica il campo happiness e va mantenuto; non rinominarlo in happiness (collisione semantica).
- Rimuovere happiness percentuale dalle opzioni per nuovi profili/effetti, validazioni e rendering. Conservare il resto del profilo.
- Prima della rimozione definitiva, inventario read-only di profili strumenti, copie inventario, JSON salvati, fixture, seed, ricette/foraging e attività secondarie, cache, snapshot e API. Cercare chiavi canoniche e alias. Non pubblicare record reali.
- Non convertire automaticamente +20% in +1 punto, non sommare o sovrascrivere valori. Non usare fallback percentuale per happiness mancante. Per Pokémon con solo valore legacy produrre report privato al Master, valore canonico resta non impostato finché verificato.
- Profili legacy con effect.type=happiness: proposta tecnica da convalidare con dominio Inventario/regia: impedire nuove configurazioni; in preflight individuare e riconciliare esplicitamente ciascun effetto (eventuale effetto manuale o nuovo punteggio solo dopo approvazione). Fino alla riconciliazione bloccare l'applicazione automatica del profilo interessato con messaggio chiaro, senza consumo o modifica parziale; non bloccare gli strumenti senza tale effetto. Nessuna rimozione silenziosa della parte restante, nessuna conversione numerica. Verificare che profili con entrambi i tipi non applichino due volte la Felicità. Storico di ricevute/azioni non riscritto.
- Coordinare R02/MC-02 e R05, non sovrapporre contratti del dominio Inventario; MC-08 deve essere concluso prima dei nuovi profili che usano Felicità. La regia decide ordine effettivo e proprietario della migrazione.

## Migrazione proposta — non eseguire dal branch docs
1. Audit completo e backup privato verificato, incluse colonne legacy, profili e schema; report conteggi e anomalie, senza dump pubblico. Staging isolato. Verificare il tipo effettivo di happiness, mantenere il suo significato 0–5 e le regole/validazioni esistenti.
2. Fase compatibilità: rimuovere campo da UI, tipo e API correnti, eliminare default/scritture/letture/copie, rimuovere effetto percentuale dai nuovi profili. Cliente obsoleto: politica proposta ignorare il solo campo extra non più supportato e non mutare altri dati in modo imprevisto, oppure errore esplicito di versione; scegliere con regia e test. Nessun effetto legacy applicato automaticamente. Conservare temporaneamente colonna solo come archivio di migrazione non usato dal runtime. Verificare client/cache e backend/versioni coordinati.
3. Risolvere profili e verificare ogni consumer SQL, incluse dipendenze AFTER happiness_percent, installazione da zero, upgrade ripetuto e rollback. Non eseguire ALTER durante una sessione attiva; manutenzione e backup. Migrazione finale di rimozione colonna trainer_pokemon.happiness_percent solo dopo preflight senza dipendenze residue e autorizzazione esplicita per ambiente reale. MariaDB DDL può causare commit implicito: non promettere rollback transazionale del DROP; predisporre restore da backup o migrazione compensativa verificata. Non riscrivere storico e non reintrodurre la colonna nell'upgrade successivo. Non toccare altri campi.
4. Eseguire build/lint, PHP syntax, suite integrazione su DB isolato, regressioni Silph e gate 08; riportare evidenze reali. Nessun SQL, runtime o deploy in questa consegna.

## Test di accettazione pianificati
- HPCT01: happiness=3, legacy=80, loyalty=2 -> due righe, Felicità 3 e Affiatamento 2; mai percentuale.
- HPCT02: happiness=null, legacy=80 -> —; happiness=0 -> 0 anche dopo PATCH/refresh/copia. Nessuna conversione automatica.
- HPCT03: editor/Auto/creazione/duplicazione/cattura/sync/import non espongono né scrivono parametro legacy; ricerca nel checkout e payload API.
- HPCT04: happinessScore +1 da 2 -> 3; cap 0–5 e gestione null come regole esistenti; Affiatamento e Sazietà invariati. Verificare test reali non inventare effetti.
- HPCT05: vecchio effect.type=happiness non selezionabile né applicabile automaticamente; profilo misto non consuma né applica effetti parziali prima di riconciliazione autorizzata; retry/idempotenza e ownership invariati.
- HPCT06: evoluzione/Mega/copia mantengono punteggio/affiatamento e altri campi; storico e ricevute intatti.
- HPCT07: fresh install, upgrade ripetuto, schema_migrator e held_item_id senza AFTER legacy; backup/restore testato; assenza campo attivo e drop finale solo dopo gate.
- HPCT08: Condizioni desktop/mobile con classi identiche salvo riga rimossa; fame percentuale, HP/WILL, tiri, Status Allenatore invariati.
Stato: APPROVATO per rimozione parametro; strategia dati e gestione effetti legacy proposte, da verificare. Test non eseguiti. Nessun dato, SQL o codice applicativo modificato.
