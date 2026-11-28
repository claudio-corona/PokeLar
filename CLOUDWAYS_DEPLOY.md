# Aggiornamento PokéLar su Cloudways

PokéLar usa PHP e MariaDB per i dati di gioco. Google OAuth usa gli scope `openid`, `email` e `profile` per l’accesso.

## Database esistente in HeidiSQL

1. Esporta un backup del database MariaDB e seleziona il database PokéLar esistente. Mantieni attivi i controlli delle chiavi esterne.
2. Apri ed esegui `database/01_upgrade_database.sql` nella sessione HeidiSQL. Il file aggiorna colonne, indici e tabelle per cataloghi, allenatori, inventari, moduli, media e Console Master.
3. Apri ed esegui `database/02_import_encyclopedias.sql` con codifica UTF‑8. Interrompi al primo errore e usa `ROLLBACK;` nella stessa sessione se l’importazione è ancora in transazione. L’importazione mantiene gli ID, le scorte già registrate e le voci locali prive di corrispondenza.
4. Per una nuova installazione, esegui `database/full_install.sql` sul database vuoto e poi `database/02_import_encyclopedias.sql`.

Prima di pubblicare il codice che collega Specie, Pokémon, DEX, Magazzino e Mensa, esegui anche
`database/migrations/2026_11_28_link_catalog_records.sql` sul database esistente. Mantiene le voci esistenti e abilita i collegamenti nuovi.
Lo schema per una nuova installazione include già questi campi.

## Directory persistente

Crea una directory privata adiacente a `public_html`, per esempio `/home/<app>/pokelar-media`, scrivibile dall’utente PHP della tua applicazione. In `public_html/pokelar-config.php` imposta `UPLOADS_DIR` al percorso assoluto. Conserva nella directory privata il contenuto dell’eventuale directory upload precedente, con gli stessi percorsi relativi. Lascia la webroot su `public_html/dist` e la directory media fuori dal checkout usato per Git.

Carica i documenti tramite **Console Master → ARCHIVE**. Seleziona la cartella, la visibilità e gli allenatori assegnati. Usa cartelle con nome `PC` o prefisso `PC/` per i file destinati al terminale Rocket. Scarica, sostituisci o elimina i documenti dalla stessa schermata. La sostituzione e l’eliminazione del record conservano i file precedenti sul disco, così le copie ARCHIVE che li referenziano possono continuare a funzionare.

## Pubblicazione

1. Dopo le verifiche sul branch dedicato, integra le modifiche nel branch principale. Il workflow GitHub Actions pubblica la build sul branch `deploy`.
2. Esegui il pull di `deploy` da Cloudways dopo che il workflow è completato. Mantieni la configurazione privata e la directory media.
3. Controlla `/api/health` e verifica i valori `dbConnected: true` e `schemaReady: true`. Verifica una sessione Master e una sessione giocatore con un documento assegnato. Le origini JavaScript del client OAuth devono includere il dominio già configurato per questa applicazione.
