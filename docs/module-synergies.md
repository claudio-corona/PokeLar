# Sinergie operative dei moduli

Il registro condiviso è in `public/api/module-synergies.json`. L'identificativo ordina alfabeticamente gli ID dei due moduli. Il registro conserva l'ordine di presentazione nel campo `modules`. Operano DEX + RADAR, DEX + MED, SCAN + REPAIR e CAMERA + TRACE. Le otto combinazioni MAP sono rimandate. DEX + REPAIR indica due funzioni separate.

## Migrazione MariaDB

La fase operativa richiede [2026_12_05_module_synergies.sql](../database/migrations/2026_12_05_module_synergies.sql). Applicare lo script separato dopo lo schema applicativo e l'aggiornamento ARCHIVE. Lo script è additivo e idempotente. Il deploy applicativo non lo esegue. Prima della migrazione il catalogo resta consultabile e la Console segnala la configurazione mancante.

- `synergy_settings` salva la descrizione e l'abilitazione per coppia.
- `synergy_responses` conserva le risposte per coppia, allenatore e soglia, indipendentemente da quelle dei moduli.
- `synergy_operations` conserva richiesta, formula, riserva D6, esito e risultato pubblicato. Riga e chiavi univoche identificano l'operazione anche al cambio di dispositivo.
- `synergy_request_replays` conserva le chiavi dei tentativi confluiti in una stessa richiesta aperta. Il replay continua a puntare alla stessa operazione dopo la chiusura.

La migrazione non popola risposte, non altera le tabelle esistenti e non converte eventi simulati in rilevazioni reali.

## Risoluzione

La difficoltà è il numero di successi richiesti. Il Master inserisce la riserva **effettiva** di dadi e può descrivere i modificatori già inclusi. Il tiro digitale usa il D6 esistente con successo da 4 in su. Le risposte configurate sono modelli modificabili. Nei risultati da tiro la Console propone la soglia esatta o, da quattro successi in su, le soglie inferiori compatibili. Il Master pubblica esplicitamente il testo e i campi visibili al giocatore.

Per un referto biologico, il giocatore può indicare una propria scansione DEX o una precedente operazione pubblicata riferita allo stesso soggetto. La Console precompila esclusivamente i dati identificativi già acquisiti. Per CAMERA + TRACE si usano immagini esistenti in ARCHIVE. Un'immagine sorgente riservata può essere pubblicata dal Master come copia assegnata al destinatario, senza trasferire le note o l'accesso al documento sorgente. Il giocatore può archiviare il risultato anche dopo aver rimosso un modulo.

Il PokéLar aggiorna le operazioni quando è in primo piano e lo schermo è acceso. Una rilevazione di tipo «Minaccia rilevata» attiva l'avviso rosso e la sirena, subordinata alle impostazioni audio del dispositivo e alle regole del browser.

## Verifica funzionale

Eseguire `python3 tests/module_synergies.py` con PHP, PDO MySQL e MariaDB disponibili. La suite avvia un database temporaneo su socket privato e applica due volte la migrazione. Si possono indicare il PHP di test con `TEST_PHP` e la directory di MariaDB con `TEST_MARIA_BASE`.
