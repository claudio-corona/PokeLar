# Contratto dati proposto (non DDL eseguibile)
MariaDB/InnoDB, migrazioni additive, versionate e idempotenti. Nomi indicativi: adattare allo schema post-Luoghi. Non cambiare locations, location_loot, items, trainer_inventory fuori dai contratti condivisi; niente ID hardcoded per nuovi materiali. Campi JSON validati.

| Entità | Campi essenziali, chiavi e invarianti |
|---|---|
| crafting_recipes | recipe_key + version UNIQUE, category, recipe_json (inclusa roll_policy), enabled, visibility; revisione immutabile per operazione; indice alla versione corrente. |
| crafting_station_types | specialization + level PK, name, capabilities_json, portable item slug risolto a FK items; seed POSTAZIONI. |
| location_crafting_stations | id, unica associazione fisica canonica POI/entità secondo CF-INT-01, specialization, level 1–3, capabilities_json, enabled, revision; location derivata quando possibile. Non creare entity_id/FK prima del contratto Entità. |
| foraging_profiles | key + version UNIQUE, activity, profile_json, enabled; sei fasce validate. |
| location_foraging | location_id PK FK, biome, capacity_ut/remaining_ut NULL (unlimited), state, revision, danger; ripristino manuale tracciato, niente rigenerazione schedulata. |
| location_foraging_activities | location_id+activity PK, profile key/version, enabled, overrides_json; override esclusione/aggiunta opzionale, rare_families opt-in per attività, non stock singoli; special blocklist inviolabile. |


## Fondazione condivisa Attività Secondarie — proposta schema
La cartella ora documenta l'intera R05. Tabelle/nomi indicativi, migrazioni additive da concordare con R00 e domini. Non ripristinare activity_blocks/planner o ledger CF autonomo.
| Entità proposta | Campi essenziali / invarianti |
|---|---|
| as_windows | canonical_day, enabled_global, revision; master actor/timestamp; default nuovo giorno chiuso (proposta) |
| as_trainer_days | trainer_id + canonical_day UNIQUE, enabled_individual, budget_ut default 8, spent_ut, revision; non negativo, budget>=spent; giorno 0 valido |
| as_operations | operation_id, trainer_id, canonical_day, kind, status, context/version snapshots, cost_ut, actor, request_id/hash, receipt, timestamps; UNIQUE actor scope+request_id; nessun costo per pending |
| as_participants | op_id+trainer_id UNIQUE, ruolo principale/aiutante, consent revision e debit_ut; aiuto atomico, al più un aiutante |
| as_training_requests | op/batch ref, descrizione proposta, Master decision/version, stato; figli per Pokémon ID e prova autorizzata; costo 2 per sessione iniziata |
| as_training_links | pokemon_id+canonical_day UNIQUE per sessione iniziata, canonical progression session/history ref, request/phase/attempt/revision, debit receipt; nessuna copia dei TP o della progressione |
| as_entity_links | operation_id, canonical entity interaction attempt ref UNIQUE, origin AS/exploration e costo UT; stato/esito da Entità, niente secondo minigioco o inventario |
Il ledger è condiviso da cinque attività; dati CF rimangono nelle tabelle sopra. Training usa progression_json/pokemon_training_history, stato canonico già esistente, link e autorizzazione non seconda progressione. Eventuale prenotazione logica per partecipazione/componenti non è lock DB persistente; no lavoro incompleto CF. Idempotenza per debit/start/roll/finalizzazione, chiave+hash, revisioni e receipt. Nessuna riga per ogni ora o per ogni Pokémon come budget. Niente cascata che cancella ricevute. Giorno da Tempo; clock nullo blocca nuovi tentativi. AS15: scartare sessioni test pre-cutover (rimozione mirata training e lastTrainingRecoveryDay con marker migrazione una tantum). Nessuna migrazione/mapping legacy; mantenere TP/Will, altre chiavi e history contabile; nessun addebito retroattivo. Giorno 0 nuovo valido, distinto da assente. Riposo residuo derivato da budget-spent, non tabella recupero.
Loot fisso resta Luoghi (E18), nessuna FK stock da Foraging. Lock graph R00 prima di implementare: ordine trainer multipli deterministico, clock→trainer quando coinvolti, evitare inversioni legacy e lock in attesa. Addebito CF atomico con output; training/repair addebito una volta all'avvio (proposta) e fasi seguenti idempotenti senza costo aggiunto. Conflitto revisioni/risorse rollback completo.

Separare accessi e stato da Luoghi/Entità; non copiare coordinate/posizione salvo snapshot storico. Evitare cascade che cancella log: blocco delete/soft-delete coordinato con Luoghi. Pending solo per eventuale autorizzazione Master, senza consumo o riserva persistente; non è lavoro incompleto. Risoluzione immediata, nessun lock durante attesa Master. Revalidare contesto/revisioni al resolve; receipt no_roll con successes null e soglia automatica esplicita.

## Transazioni (CF-INT-03 prevale)
Non fissare oggi un ordine clock → luogo → trainer: invertirebbe il lock legacy trainer → loot. Prima fare inventario di tutti i lock battle/item/transfer/loot/clock/entità. Preservare clock→trainer quando coinvolti e trainer→loot nel percorso legacy fino a migrazione coordinata. Mutex Luoghi solo se coerente in tutti i consumer. Una transazione per receipt, UT, capacità, input e output; rollback completo; replay stessa chiave+hash restituisce stesso risultato, payload differente 409. Nessuno snapshot client stale sovrascrive una modifica server.

## Preflight seed
SHOW CREATE TABLE items/trainer_inventory/locations (soltanto DB isolato o autorizzato); verificare AUTO_INCREMENT, unique slug, collisioni slug/nome, tutti gli item references e relativi ID. IDs diagnostici, lookup runtime per slug; mismatch o assenza blocca ricetta/seed, niente fallback a item_name libero. MATERIALI_SOLO_DOPO_VERIFICA.sql è bozza, non migrazione autorizzata: nessun import se già presente senza verifica; collisioni da riconciliare. Test ripetizione isolato, fresh install/migrator coerenti, rollback non elimina materiali già in inventario. Seed 12 materiali generici + 3 nuclei speciali. Prezzo lasciato vuoto; no costo/vendita runtime. Nessuna tabella per lotti/scadenze, lavori incompleti, fonti produttive, commercio o riposo automatico. UT residua = riposo extra narrativo; Riposo Extra voce esplicita senza costo obbligatorio o effetti automatici. Nessuna mutazione clock o nuova progressione. Riparazioni/training delegati, schema non duplicato.

## Cutover training e recupero giornaliero — AS14/15
Riferimento ALLENAMENTO.md. Baseline: schema.sql:621–637 progression_json su trainers/trainer_pokemon; pokemon_training_history è anche storico progression, non solo training. Non DELETE/TRUNCATE indiscriminati. Rimuovere soltanto chiavi legacy approvate, backup/preflight con JSON validato, applicazione una tantum atomica/marker di migrazione durevole, nessun replay che riapra sessione test; nuova sessione non eliminata su rerun. Start: vincolo unico Pokémon+giorno indipendente da owner, addebito e link progression nella stessa transazione. Fine: TP, +2 Will Pokémon entro cap, trainer +2 una volta al giorno al primo successo entro cap, lastTrainingRecoveryDay e receipt atomici; lock trainer, verificare marker sotto lock, zero non assente. Due completion concorrenti non duplicano recupero. Nessun nuovo ledger Volontà parallelo. DDL e migrazione reale da predisporre e testare in R05, non qui.
