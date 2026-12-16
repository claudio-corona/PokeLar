# PokéLar Cloudflare • staging

Il Worker TypeScript serve la PWA e le API sulla stessa origine. Non inoltra richieste a Cloudways.
Il ramo è sperimentale. Le rotte non migrate rispondono con 501. Evitare di sostituire la produzione.

- D1 gestisce account Google già attivi, appartenenze, revisioni, sessioni, destinatari, COM e NOTE.
- CampaignRoom usa WebSocket in ibernazione e ticket monouso. Le notifiche COM invalidano la lettura del destinatario, del mittente e del Master. Il payload non contiene messaggi. Se manca la connessione, COM torna al controllo periodico.
- R2 privato contiene i file e le viste iniziali prodotte per account, campagna e revisione. Bootstrap, moduli, Pokédex, regole, scheda allenatore ed elenco ARCHIVE sono fotografie di sola lettura. Il permesso viene ricontrollato su D1 prima di leggere ogni oggetto. Una variazione di revisione invalida la vista. Le tracce audio importate sono disponibili al Master.
- Restano da migrare i dati operativi e le azioni degli altri moduli, tra cui amministrazione, inviti, squadra, inventario, progressione, combattimenti, Luoghi e visibilità, regia audio, caricamenti e modifiche ai documenti. Le modifiche successive sulla vecchia installazione non vengono replicate.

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

## Staging remoto

Predisporre D1 vuoto pokelar-staging e bucket privato pokelar-staging-private senza r2.dev né domini pubblici. Configurare database_id nel binding DB di wrangler.jsonc, verificando l'account. Registrare l'origine HTTPS dello staging nel client OAuth configurato su Worker e frontend. Usare un token limitato allo staging con variabili di ambiente CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID e STAGING_D1_ID uguale al database_id. Non inserire segreti nel bundle o nel repository.

```sh
npx wrangler@4 d1 migrations apply DB --remote
node cloudflare/import.mjs /percorso/privato/pokelar --apply-staging
npx wrangler@4 deploy
```

L'importazione verifica gli hash SHA-256 dei file riletti da R2 e i conteggi D1 prima di abilitare gli account. Se si interrompe, ispezionare lo staging e ripartire su una destinazione vuota. Nessuna cancellazione automatica delle origini. Non modificare il DNS di produzione.
