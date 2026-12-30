# Dati e migrazioni

## Fonte autorevole

Per il Worker vale la sequenza [cloudflare/migrations](../cloudflare/migrations/) configurata in `wrangler.jsonc` sul binding `DB`. Alla base della Fase 0 sono presenti 74 file, da `0001_core.sql` a `0074_battle_capture_catalog.sql`. L’elenco locale non prova quali siano applicati sul remoto.

Aggiungere un file `NNNN_nome.sql` con il numero successivo libero dopo la sincronizzazione. Conservare le migrazioni applicate. Verificare compatibilità SQLite/D1 e distinguere modifica di schema, riempimento, verifica e ripristino. Le migrazioni del Durable Object in Wrangler hanno una sequenza separata.

| Ambito | Relazioni da preservare |
|---|---|
| Accesso | Account attivo e sessione, appartenenza per campagna e account, ruolo ed eventuale allenatore |
| Schede | Allenatore e roster, `holders` associa il proprietario a `profiles` per campagna e Pokémon. Distinguere selvatici e schede amministrative |
| Inventario | Borse, quantità riservate, assegnazioni, dosi e modificatori temporizzati seguono titolare e orologio della campagna |
| Comunicazioni e media | Messaggi, NOTE e riferimenti agli oggetti R2. La 0061 aggiunge catture CAMERA, operazioni, risposte e ricevute delle sinergie |
| Luoghi e attività | Posizione e mappa, visibilità individuale, entità, scorte e scena condivisa. Giornata, inviti, ricette ed esiti con ricevute |
| Incontri | Dalla 0063, `battle_encounters` conserva stato e revisione. Membri, eventi e ricevute legano accesso e richieste all’incontro. Condizioni e schede possono sopravvivere alla scena |

Filtrare ogni risorsa di campagna sul contesto autenticato. Per le scritture multiple usare i batch D1 e i controlli di revisione del servizio. Una scrittura condizionata che aggiorna zero righe deve impedire anche gli effetti successivi. Verificare doppia richiesta e concorrenza. Tenere separata la gestione degli oggetti R2, esterna alla transazione D1.

## Origine e conversione

`database/` e le 13 note Markdown che accompagnano le migrazioni descrivono MariaDB legacy. I nomi CAM-D1/D2/D3 indicano fasi storiche. Non eseguire quel SQL su D1. La copia Cloudflare non replica le modifiche successive su Cloudways.

[staging.sh](../cloudflare/staging.sh) verifica un blob SQL fissato per hash, carica MariaDB temporanea isolata e usa PHP con PDO MySQL e mbstring. `export.php` e gli adattatori producono estratti per `import.mjs`. Il percorso di verifica usa `--check`. I comandi seguenti sono riferimenti da eseguire dalla radice solo in un ambiente autorizzato.

## Dati di prova

Usare solo una copia privata con il codice del branch, un utente MariaDB di sola lettura e UPLOADS_DIR esterno alla webroot. L'adattatore PHP è esclusivamente uno strumento offline per leggere lo schema di partenza. Configurare le variabili DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASS come nel bootstrap esistente. Evitare file di configurazione della produzione che avrebbero precedenza. Usare una directory nuova fuori dal repository e da ogni radice web.

```sh
php -d memory_limit=512M cloudflare/export.php /percorso/privato/pokelar
node cloudflare/import.mjs /percorso/privato/pokelar --check
```

Se mancano i file, aggiungere --check-without-files all'esportazione. Il risultato è escluso dall'importazione remota.
Conservare il backup completo separatamente. Questo estratto è parziale e contiene dati personali.

Il primo caricamento usa `--defer-media`. L'importatore verifica i file riletti da R2 tramite SHA-256 e i conteggi D1 prima di abilitare gli account. Si ferma se trova dati nelle tabelle interessate. In caso di interruzione, controllare lo staging prima di ripartire su una destinazione vuota. Nessuna cancellazione automatica delle origini.

## File esterni e musiche

Eseguire su una macchina fidata con la copia completa, fuori dalla webroot, con le variabili della sezione Dati di prova e il token Cloudflare. Usare directory diverse per i due estratti. Le tracce si possono estrarre direttamente dal database che contiene sia campaign_audio sia campaign_audio_parts. I file non devono passare da GitHub.

```sh
php -d memory_limit=512M cloudflare/export.php /percorso/privato/audio --audio-only
node cloudflare/import.mjs /percorso/privato/audio --apply-staging
php -d memory_limit=512M cloudflare/export.php /percorso/privato/media
node cloudflare/import.mjs /percorso/privato/media --append-media
```

Per le musiche già configurate l'importatore verifica gli ID delle tracce nel mixer salvato. Importare prima di caricare tracce nuove. La fase media aggiunge solo le risorse autorizzate con percorso /media/ e richiede revisioni e appartenenze corrispondenti all'estratto iniziale.

## Scritture remote e ripristino

Il [workflow di staging](../cloudflare/README.md) usa `npx --yes wrangler@4.50.0 d1 migrations apply DB --remote`. Distingue import iniziale su destinazione vuota, gruppi incrementali `--stock` con marcatori in `imports` e aggiunta media. Prima di procedere verificare campagna, revisioni, destinazione e autorizzazione. Non sostituire le righe vive con un vecchio dump.

Procedura di recupero coordinato D1 e R2, ripetibile con i comandi wrangler 4.50.0 verificati. Eseguirli dalla radice solo in ambiente autorizzato; backup e pacchetti restano privati, fuori dal repository.

1. **Backup.** `npx --yes wrangler@4.50.0 d1 export DB --remote --output=backup.sql` esporta schema e dati. I media restano nel bucket privato `pokelar`: conservare copia privata completa; `uploads.zip` archivia gli upload. Il dump indicato dal proprietario è privo delle musiche: usare la fonte completa e verificarla separatamente.
2. **Import su copia.** Da sorgente: workflow_dispatch `prepare_d1` applica le migrazioni e i dati (primo caricamento con `POKELAR_CF_INITIAL_IMPORT=yes`, poi incrementali `--stock` o `--content` sul baseline salvato). Da backup: `npx --yes wrangler@4.50.0 d1 execute <destinazione> --remote --file=backup.sql` su destinazione verificata vuota secondo la guida di collaudo.
3. **Verifica contenuti.** Conteggi SQL della guida di collaudo (utenti, campagne, membri); `node cloudflare/import.mjs <pacchetto> --check` (righe, foreign key, SHA-256 degli oggetti R2 e conteggi rispetto a `source-counts.json`), già eseguito in CI a ogni push; input `audit_maps` per planimetrie e hash in sola lettura; `/api/health` con `dbConnected` e `schemaReady`.
4. **Ripristino.** Prima un nuovo backup dello stato corrente. `d1 execute DB --remote --file=backup.sql` per D1; input `restore_media` e risincronizzazione dei media dal backup privato per R2. Mai sostituire righe vive con dump vecchi fuori da una finestra gestita.
5. **Ritorno alla versione precedente.** `npx --yes wrangler@4.50.0 deployments list` individua la versione; ripubblicare il commit precedente (`git checkout <SHA>` più deploy con il token, oppure dashboard). In 4.50.0 `deployments` non offre il rollback da CLI. Il rollback del Worker da solo non ripristina D1 o R2: ripetere i passi 1 e 4.
6. Nota ambiente: su Windows `d1 migrations apply --local` può interrompere sulla 0020 (splitter dei trigger `BEGIN...END`); il percorso verificato è quello remoto del workflow.
