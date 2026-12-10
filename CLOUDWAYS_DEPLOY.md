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

Per l’aggiornamento della Console Master, applica anche `database/migrations/2026_11_29_training_points.sql`
e `database/migrations/2026_11_29_move_property_notes.sql` prima del pull di `deploy`. I cataloghi già importati restano disponibili.

## Dati DEX e Nature

Sul database esistente esegui `database/migrations/2026_11_29_dex_catalog.sql` prima del pull di `deploy`. La migrazione aggiunge i metadati biologici e inserisce le 25 Nature. Una nuova installazione include già queste modifiche.

Da un terminale con Python 3, Git, il client MariaDB e accesso al database, avvia l’aggiornamento da PokeAPI. Indica un file di opzioni del client MariaDB con i parametri di connessione.

```text
python3 scripts/update_pokemon_biology.py --defaults-file /percorso/client.cnf --database NOME_DATABASE
```

Aggiungi `--sql-output pokedex_biologia.sql` per generare il file da eseguire in HeidiSQL. Lo script riempie i campi mancanti dei record esistenti, conserva ID e schede Pokérole, esclude le forme personalizzate e segnala le forme senza corrispondenza PokeAPI. I giocatori consultano i dati da MariaDB.

## Battle Organizer

Dopo aver applicato la migrazione della progressione, esegui in HeidiSQL `database/migrations/2026_11_29_battle_organizer.sql` sullo stesso schema MariaDB. Il file è incrementale, mantiene gli identificativi dei Pokémon individuali e non reimporta i cataloghi. Aggiorna il pull di `deploy` dopo la pubblicazione della build.

Apri **Console Master → Combattimenti**, prepara l’incontro e avvialo. I PG coinvolti ricevono la schermata tattica al successivo aggiornamento del PokéLar. In **Pokémon Selvatici** puoi registrare una cattura al tavolo trasferendo lo stesso esemplare.

L’efficacia dei tipi si applica ai successi effettivi del danno. Il Master conferma limiti e risoluzioni dipendenti dalla situazione, compresi penalità, modificatori delle riserve, STAB e critici, dadi effetto, confronto delle reazioni, cattura e TP. Il registro distingue i lanci digitali, le facce dei dadi fisici e i successi inseriti direttamente.

## Messaggi COM

Prima di aggiornare `deploy`, esegui `database/migrations/2026_11_29_com_direct_messages.sql` in HeidiSQL. La migrazione conserva i messaggi radio esistenti e abilita l’invio privato a Campo Base.

## Progressione Pokérole

Esegui `database/migrations/2026_11_29_progression.sql` in HeidiSQL prima di aggiornare `deploy`. La migrazione riutilizza il saldo TP, conserva le schede esistenti e aggiunge registri di progressione, storico e provenienza delle mosse.

Il Master imposta le difese della campagna e le compatibilità MT/TR verificate in **Console Master → Regole**. Per i personaggi già creati può registrare la provenienza dei punti dalla scheda originale e i limiti degli attributi dell’allenatore. I valori già sulla scheda restano disponibili. I punti privi di attribuzione sono trattati come base protetta durante il Re-Training.

Il catalogo verificato contiene gruppi di mosse con rango per tutte le 1.396 schede. Su 218 schede manca un testo evolutivo. Gli stadi e i collegamenti ambigui richiedono le relative schede Pokédex del manuale prima di applicare costi o condizioni. Un’eventuale struttura esplicita `evolution.stage` consente di registrare lo stadio ufficiale mediante la scheda Specie.

Restano da verificare la variante PS per la modalità Separata (p. 27), risoluzione e disponibilità delle reazioni di Evasione e Contrasto (p. 70), effetti di Battle Bond (p. 598) e tabelle di penalità del dolore, condizioni, Volontà in combattimento, dadi effetto, STAB, critici, Chance Dice, azioni multiple, modificatori temporanei, danno letale e TP da combattimento. Le difese riducono la riserva di danno inserita, le prove di reazione confrontano le riserve e la risoluzione del turno rimane al tavolo. Le condizioni e i WP hanno già controlli di scheda, e il Master può registrare direttamente ricompense TP. Un 6 nel simulatore generico conta come successo, mentre il numero di 6 da solo non determina un colpo critico.

## Directory persistente

Crea una directory privata adiacente a `public_html`, per esempio `/home/<app>/pokelar-media`, scrivibile dall’utente PHP della tua applicazione. In `public_html/pokelar-config.php` imposta `UPLOADS_DIR` al percorso assoluto. Conserva nella directory privata il contenuto dell’eventuale directory upload precedente, con gli stessi percorsi relativi. Lascia la webroot su `public_html/dist` e la directory media fuori dal checkout usato per Git.

Carica i documenti tramite **Console Master → ARCHIVE**. Seleziona gli allenatori assegnati al documento e, se serve, la cartella. Per mostrare il nome della cartella agli stessi allenatori, assegnali anche alla cartella.
Per Rocket, crea una cartella `PC-nomePNG` e selezionala in **PC scansionabile da Rocket**. L’acquisizione assegna il singolo documento al giocatore.
Quando cambi il PC attivo, i documenti già acquisiti restano assegnati. Scarica, sostituisci o elimina i documenti dalla stessa schermata. Condividi il documento per aggiungere un destinatario al record originale. La sostituzione del file aggiorna il documento per gli allenatori assegnati.

## Aggiornamento DB del candidato 3.0 con la shell attuale

Usa un checkout sorgente della stessa revisione della build da pubblicare. Il ramo `deploy` contiene la build e non include lo script e i due file SQL.

```bash
bash scripts/upgrade_db_3_0_legacy.sh /percorso/privato/pokelar-config.php NOME_DATABASE
```

Il controllo è in sola lettura. Richiede MariaDB e i prerequisiti della build precedente. Applica le due migrazioni additive per le note e i tiri privati Master e il campo Poké Ball soltanto dopo aver provato il ripristino di database, configurazione e media su una copia isolata e aver sospeso gli scrittori.

```bash
bash scripts/upgrade_db_3_0_legacy.sh /percorso/privato/pokelar-config.php NOME_DATABASE --apply --backup-verified
```

MariaDB conferma ogni DDL separatamente. Se lo script si ferma dopo la prima modifica, mantieni la manutenzione attiva e controlla lo schema prima di riprendere o ripristinare il backup. Lo script copre la modalità legacy. Il backfill CAM e l'attivazione dei nuovi workspace richiedono il cutover coordinato, la classificazione dei dati e la verifica degli accessi.

## Prova completa del database CAM su una copia

Chiudi gli incontri e le scene attive prima di creare il backup. Ripristina il database in un’istanza MariaDB isolata, avviata senza rete, e conserva insieme al dump anche configurazione e media. Usa un file PHP privato per la connessione alla copia con `DB_HOST` uguale a `localhost`, `DB_NAME`, `DB_USER`, `DB_PASS`, `DB_SOCKET` e `CAM_MIGRATION_MANIFEST` con il percorso privato del manifesto.

Genera il manifesto in sola lettura. Usa il DB della copia e conserva il file fuori dalla webroot.

```bash
umask 077
bash scripts/upgrade_db_3_0.sh --manifest-template /percorso/privato/copia.php NOME_COPIA > /percorso/privato/cam-manifest.json
```

Il manifesto contiene ID, impronte e i campi `scope` da verificare. Le enciclopedie (compresi gli strumenti personalizzati) sono universali: `items` non compare nel manifesto, non riceve colonne CAM e mantiene ID, slug e flag `is_custom`. Classifica solo media e registri tra `global` e `campaign`, in base alla proprietà e alla visibilità effettive. Assegna `global` soltanto ai record realmente condivisi. Imposta `CAM_MIGRATION_MANIFEST` al file verificato. Esegui le migrazioni con un unico comando.

```bash
bash scripts/upgrade_db_3_0.sh --apply-to-copy /percorso/privato/copia.php NOME_COPIA
```

Lo script applica le migrazioni additive, CAM, Luoghi, Entità, Distribuzione e Attività. Verifica prima e dopo i contenuti originali di enciclopedie, PG, PNG, Pokémon, inventario e Archive, oltre ai riferimenti CAM. La prova conserva percorsi e file associati. Usa la copia dei media per verificare i download. Il manifesto protegge dalla classificazione di righe cambiate e lo script rifiuta una copia già convertita. Dopo un errore durante il DDL riparti dal backup originale.

### Diagnostica su staging Cloudways (anche dopo un errore)

Usa un account limitato allo staging e una configurazione privata con
`CAM_STAGING_DATABASE` e `CAM_PRODUCTION_DATABASE` distinti. La diagnostica
non esegue DDL, backfill, aggiornamenti né scrive il manifesto:

```bash
bash scripts/upgrade_db_3_0.sh --diagnose-staging /percorso/privato/copia.php NOME_STAGING
```

Il report contiene solo conteggi aggregati dei riferimenti legacy incompatibili,
delle tabelle CAM presenti, delle righe assegnate e del marker di backfill.
Non include dati personali o credenziali. Il preflight di applicazione verifica
gli stessi riferimenti prima del DDL. Gli errori riportano tipo, file e riga;
per PDO riportano SQLSTATE e codice MariaDB, senza il messaggio SQL grezzo.
Non correggere automaticamente account o riferimenti: riconciliali con il
Master sulla copia. Se lo schema è già modificato, conserva la copia fallita
per analisi e riparti da un backup integro prima di ripetere l'applicazione.

Il catalogo strumenti condiviso consente la lettura a tutti i membri autorizzati. Un Master può creare un modello personalizzato; la modifica dei modelli esistenti è riservata alla Console Admin. I file privati restano protetti per campagna. Le vecchie copie già migrate con colonne di scope su `items` non sono utilizzabili con questa revisione: riparti da una copia integra.

La build pubblica usa ancora la modalità legacy. La migrazione CAM richiede la conversione coordinata delle schermate e degli accessi prima del passaggio a Cloudways.

## Pubblicazione

1. Dopo le verifiche sul branch dedicato, integra le modifiche nel branch principale. Il workflow GitHub Actions pubblica la build sul branch `deploy`.
2. Esegui il pull di `deploy` da Cloudways dopo che il workflow è completato. Mantieni la configurazione privata e la directory media.
3. Controlla `/api/health` e verifica i valori `dbConnected: true` e `schemaReady: true`. Verifica una sessione Master e una sessione giocatore con un documento assegnato. Le origini JavaScript del client OAuth devono includere il dominio già configurato per questa applicazione.
