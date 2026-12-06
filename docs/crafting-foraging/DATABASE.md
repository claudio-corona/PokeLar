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


## Contratto con il dominio Attività Secondarie (AS-03/04)
Non creare qui activity_days, activity_blocks, activity_operations o activity_operation_items come schema proprietario. La regia R05 definisce una sola fondazione condivisa per ledger, finestra, preview, receipt e storico dei cinque tipi; CF è adattatore. Interfaccia minima richiesta: giorno canonico, actor/PG e scope budget, disponibilità e revisione, window identity/revision, cost_ut, operation/request id e hash, tipo, snapshot/versioni di ricetta/profilo, luogo/station ref, output/consumi, risultato/prova e stato. Nomi indicativi, FK e chiavi da stabilire con AS-Q01/06. Non imporre group scope o blocchi/planner; proposta 8 UT a PG. Supportare no_roll senza successi fittizi. Il receipt resta unico e integra atomicamente addebito UT e mutazioni CF; non registrare due addebiti o due ledger.
Loot fisso è di Luoghi, E18 con approvazione individuale Master per raccolta e nessun UT implicito. Non creare FK dal profilo casuale a location_loot né usare lo stock fisso.

Separare accessi e stato da Luoghi/Entità; non copiare coordinate/posizione salvo snapshot storico. Evitare cascade che cancella log: blocco delete/soft-delete coordinato con Luoghi. Pending solo per eventuale autorizzazione Master, senza consumo o riserva persistente; non è lavoro incompleto. Risoluzione immediata, nessun lock durante attesa Master. Revalidare contesto/revisioni al resolve; receipt no_roll con successes null e soglia automatica esplicita.

## Transazioni (CF-INT-03 prevale)
Non fissare oggi un ordine clock → luogo → trainer: invertirebbe il lock legacy trainer → loot. Prima fare inventario di tutti i lock battle/item/transfer/loot/clock/entità. Preservare clock→trainer quando coinvolti e trainer→loot nel percorso legacy fino a migrazione coordinata. Mutex Luoghi solo se coerente in tutti i consumer. Una transazione per receipt, UT, capacità, input e output; rollback completo; replay stessa chiave+hash restituisce stesso risultato, payload differente 409. Nessuno snapshot client stale sovrascrive una modifica server.

## Preflight seed
SHOW CREATE TABLE items/trainer_inventory/locations (soltanto DB isolato o autorizzato); verificare AUTO_INCREMENT, unique slug, collisioni slug/nome, tutti gli item references e relativi ID. IDs diagnostici, lookup runtime per slug; mismatch o assenza blocca ricetta/seed, niente fallback a item_name libero. MATERIALI_SOLO_DOPO_VERIFICA.sql è bozza, non migrazione autorizzata: nessun import se già presente senza verifica; collisioni da riconciliare. Test ripetizione isolato, fresh install/migrator coerenti, rollback non elimina materiali già in inventario. Seed 12 materiali generici + 3 nuclei speciali. Prezzo lasciato vuoto; no costo/vendita runtime. Nessuna tabella per lotti/scadenze, lavori incompleti, fonti produttive, commercio o riposo automatico. UT residua = riposo extra narrativo; Riposo Extra voce esplicita, costo/effetti da definire AS-Q02. Nessuna mutazione clock o nuova progressione. Riparazioni/training delegati, schema non duplicato.
