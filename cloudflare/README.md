# PokéLar Cloudflare • staging

Il Worker TypeScript serve la PWA e le API sulla stessa origine. Non inoltra richieste a Cloudways.
Il ramo è sperimentale. Le rotte non migrate rispondono con 501. Evitare di sostituire la produzione.

- D1 gestisce account Google già attivi, appartenenze, revisioni, sessioni, destinatari, COM, NOTE, parametri vitali, regolazione manuale e tasso di scarica delle batterie, lettura orologio ed effetti iniziali, Centro Pokémon per i PG senza ripristino della Volontà, Pasto collettivo e avanzamento orologio con fame e scarica batterie (gli effetti programmati diversi dalla sazietà richiedono ancora la migrazione), assegnazione, trasferimento e risposte dei moduli, regole di campagna, Borsa, Pokédex, registro dadi, gestione e scansioni del bersaglio DEX per campagna e permessi ARCHIVE.
- CampaignRoom usa WebSocket in ibernazione e ticket monouso. Le notifiche COM invalidano la lettura del destinatario, del mittente e del Master. ARCHIVE aggiorna gli elenchi dei destinatari interessati, comprese le revoche. Il payload non contiene messaggi. Se manca la connessione, COM torna al controllo periodico.
- R2 privato contiene i file e le viste iniziali prodotte per account, campagna e revisione. Il bootstrap legge definizioni e risposte dei moduli da D1. I cataloghi restano fotografie di sola lettura. ARCHIVE gestisce documenti, allegati privati, cartelle e condivisione su D1 e R2. Le schede combinano una base privata con i campi aggiornabili in D1. Il permesso viene ricontrollato su D1 prima di leggere ogni oggetto. Una variazione di revisione invalida la vista. La Regia Audio memorizza le tracce su R2 e il mixer su D1. I giocatori possono leggere solo le tracce attualmente indirizzate a loro. Luoghi e incontri di origine restano quelli della copia iniziale.
- Restano da migrare i dati operativi e le azioni degli altri moduli, tra cui amministrazione, inviti, consumo degli strumenti, progressione, combattimenti, Luoghi e visibilità, caricamenti diversi dagli allegati ARCHIVE, scansioni DEX contestuali e integrazione del registro dadi con gli incontri. Le modifiche successive sulla vecchia installazione non vengono replicate.

## Verifica locale

Usare Node 24, ImageMagick e Wrangler 4. Eseguire dalla radice.

```sh
npm ci
npm ci --prefix cloudflare
npm run lint
npx tsc -p cloudflare
node cloudflare/smoke.mjs
npm run build:cloudflare
npx wrangler@4 deploy --dry-run
```

## Dati di prova

Usare solo una copia privata con il codice del branch, un utente MariaDB di sola lettura e UPLOADS_DIR esterno alla webroot. L'adattatore PHP è esclusivamente uno strumento offline per leggere lo schema di partenza. Configurare le variabili DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASS come nel bootstrap esistente. Evitare file di configurazione della produzione che avrebbero precedenza. Usare una directory nuova fuori dal repository e da ogni radice web.

```sh
php -d memory_limit=512M cloudflare/export.php /percorso/privato/pokelar
node cloudflare/import.mjs /percorso/privato/pokelar --check
```

Se mancano i file, aggiungere --check-without-files all'esportazione. Il risultato è escluso dall'importazione remota.
Conservare il backup completo separatamente. Questo estratto è parziale e contiene dati personali.

## Pubblicazione su GitHub Actions

Il workflow Pokelar Cloudflare staging si attiva su push a `cloudflare`. Senza credenziali verifica la compilazione e la conversione in una copia MariaDB temporanea isolata. La sorgente è fissata all'hash del dump verificato. Il file SQL resta fuori dal branch e dal bundle.

1. Verificare che il bucket `pokelar` sia privato e che il D1 indicato in wrangler.jsonc sia quello di staging. Il Worker usa il prefisso `pokelar/v1/`.
2. In GitHub Actions aggiungere la variabile di repository `POKELAR_CF_INITIAL_IMPORT` con valore `yes` solo per il primo caricamento su D1 vuoto ed eseguire il workflow manualmente. Rimuoverla subito dopo. I push ignorano questa variabile. Attivare il sottodominio workers.dev in Workers & Pages prima della pubblicazione. I push compilano e preparano D1. Per pubblicare il Worker di staging, avviare il workflow manualmente con `publish_worker` attivo. Con questa opzione disattivata è possibile preparare D1 anche prima di attivare il sottodominio.
3. Impostare il secret di repository `CLOUDFLARE_API_TOKEN`. Servono i permessi di modifica Workers Scripts, D1 e Workers R2 Storage sul solo account di destinazione. Il token è disponibile unicamente nel passo di pubblicazione.
4. Registrare l'origine HTTPS di pokelar-staging su workers.dev tra le origini JavaScript autorizzate nel client OAuth Google. Verificare prima le viste con un account di test. Non modificare il DNS di produzione.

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

## Aggiornamento degli ambienti già inizializzati

La migrazione 0009 aggiunge le definizioni dei moduli e le risposte globali e individuali. La migrazione 0008 separa i profili dei Pokémon dalle schede degli allenatori. Il trasferimento aggiorna proprietario, squadre e strumenti in una transazione. La migrazione 0007 aggiunge i profili degli strumenti tenuti, i blocchi di equipaggiamento e le quantità riservate nella copia iniziale. La migrazione 0006 aggiunge le borse, le regole e i riferimenti per la compatibilità MT/TR. Al primo deploy su una copia già attiva, il runner confronta gli identificativi degli allenatori e carica soltanto le nuove tabelle dalla copia originale. Conserva le righe già presenti e registra il completamento in imports. I push successivi saltano la conversione. Le modifiche alle regole saranno utilizzate dagli incontri quando il motore sarà portato su Workers.

Il Worker aggiorna le due borse di un trasferimento nella stessa istruzione SQL, verificando le versioni di entrambe. Il canale inventory invia solo un avviso. Il client recupera la propria borsa in una richiesta mirata.
