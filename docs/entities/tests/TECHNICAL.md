# Test tecnici isolati e gate R04
Eseguire da checkout: node docs/entities/tests/run-technical.mjs (Node moderno, nessuna dipendenza). [TECHNICAL_RESULTS.json](TECHNICAL_RESULTS.json) registra 67 controlli PASS eseguiti in V8 sulle medesime funzioni e dati JSON, non esecuzione del wrapper Node né del codice privato. [reference.mjs](../prototypes/reference.mjs) è codice originale di riferimento, non porting. Tutti i 12 tipi coperti da almeno un caso; due temporali hanno soltanto test di rifiuto della dichiarazione client, non successo verificato. Circuiti limitati a una sorgente/topologia aciclica; regia/ACL macchine e documenti sono oracoli sintetici, non API sicure. Nessuna chiamata a DB o file campagna. Verifica statica ulteriore: cinque modelli, riferimenti puzzle validi.

## Casi da eseguire sul runtime reale (non eseguiti)
| ID | Area | Atteso |
|---|---|---|
| R04-T01 | Tutti i 12 tipi × 5 livelli, manuale/random | soluzione raggiungibile, parametri completi; node_connection assente; energy_circuit generatore risolto |
| R04-T02 | Timer, ricarica, reconnect, limite tentativi, round, Mastermind | server autorevole, tentativi/replay secondo Q05; niente sblocco automatico |
| R04-T03 | Payload errati/non finiti, chiavi extra, config vuote | rifiuto; errori neutri senza segreti |
| R04-T04 | Tempo/hold con claim client falsi | non riconosciuto come esito verificato; policy Master/evidenza server |
| R04-T05 | Circuito singola/multipla sorgente, conversione, loop, exactMatch, override locked | politica concordata, nessun boost arbitrario/loop non limitato |
| R04-T06 | Slot con ID falso, item scarico/guasto, duplicazione/quantità | rifiuto server; nessuna modifica inventario |
| R04-T07 | Macchinario più griglie, link mancanti/ciclici, valori limite, leva | validazione coerente editor/giocatore/backend |
| R04-T08 | Puzzle risolto, nessuna conferma Master | nessun effetto sul mondo/ARCHIVE/BORSA |
| R04-T09 | Master conferma/rifiuta/reset, replay, crash/rollback | effetto atomico una volta, no reset mondo |
| R04-T10 | Revoca accesso/presenza, cambio revisione, due PG, battaglia | rifiuto/stale gestiti, no deadlock/doppio consumo |
| R04-T11 | Lettura/archiviazione/ACL per documento, URL diretto, titoli nascosti, NERO | nessuna fuga, copia solo autorizzata |
| R04-T12 | Reveal, scadenza, replay, perdita alimentazione | backend blocca nuove letture; nessuna cancellazione non approvata |
| R04-T13 | Modelli/istanze duplicate con note/credenziali | stato iniziale, niente storico/permessi/segreto implicito |
| R04-T14 | POI, porta, postazione, UT, clock, loot E18 | stato unico e autorizzazione, niente doppio tiro/UT/clock |
| R04-T15 | UI desktop/mobile, due dispositivi, touch e tastiera | preservare stili e interazione, regressioni dei moduli e ARCHIVE |
| R04-T16 | PHP syntax, build/lint, DB isolato fresh/upgrade, re-run migrazione | esiti registrati prima di release; nessun deploy implicito |

Q07–Q12 approvate il 7 dicembre 2026; i test runtime restano da eseguire. La conferma non cambia l'esito dei 67 controlli isolati, non rieseguiti in v0.4. Test originali del Terminale-Silph e PokéLar non eseguiti. Per circuiti multi-source, cicli, energia esatta e tempi, completare specifica prima del porting. Per prove statiche e modelli non utilizzare ID fixture come reali. 
