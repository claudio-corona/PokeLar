# PokéLar

**Il terminale digitale per giocatori e Game Master di Pokérole 3.0.**

PokéLar è una web app amatoriale pensata per accompagnare le sessioni di gioco di ruolo ambientate nell'universo Pokémon. Riunisce in un unico strumento le schede degli Allenatori e dei Pokémon, i combattimenti, la progressione, gli inventari, le enciclopedie e gli strumenti di gestione della campagna.

La sua particolarità è l'interfaccia immersiva: il giocatore utilizza un terminale modulare ispirato alla Silph Corporation, come se fosse un oggetto realmente posseduto dal proprio personaggio. Il Game Master dispone invece di una console dedicata per amministrare il mondo di gioco, controllare le informazioni disponibili e risolvere le azioni del gruppo.

PokéLar nasce per il Progetto Argento, ma l'obiettivo è renderlo utilizzabile anche in altre campagne Pokérole, senza imporre un'ambientazione o una storia prestabilita. Il progetto è in sviluppo attivo: alcune funzioni sono già implementate, altre sono in fase di revisione o progettazione.

**PokéLar non sostituisce il manuale di Pokérole né il Game Master.** Automatizza le operazioni supportate dal motore, lasciando al tavolo le decisioni narrative, le interpretazioni e le meccaniche non ancora automatizzate.

- [Repository GitHub](https://github.com/claudio-corona/PokeLar)
- [Istanza originale del progetto](https://pokelar.coronaclaudio.com/) (indirizzo configurato nel codice; accesso riservato agli account autorizzati)

## Indice

- [A chi è rivolto](#a-chi-è-rivolto)
- [Come iniziare](#come-iniziare)
- [Il PokéLar del giocatore](#il-pokélar-del-giocatore)
- [Moduli e sinergie](#moduli-e-sinergie)
- [Console Master](#console-master)
- [Battle Organizer](#battle-organizer)
- [Progressione ed evoluzioni](#progressione-ed-evoluzioni)
- [Inventario e strumenti](#inventario-e-strumenti)
- [Tempo della campagna](#tempo-della-campagna)
- [Installazione autonoma](#installazione-autonoma)
- [Sviluppo e test](#sviluppo-e-test)
- [Risoluzione dei problemi](#risoluzione-dei-problemi)
- [Stato del progetto e roadmap](#stato-del-progetto-e-roadmap)
- [Crediti e diritti](#crediti-e-diritti)

## A chi è rivolto

| Ruolo | Utilizzo |
| --- | --- |
| Giocatore / Allenatore | Consulta e gestisce il proprio personaggio, la squadra, gli strumenti, le informazioni scoperte e le azioni in combattimento. |
| Game Master | Prepara la campagna, autorizza gli account, configura i contenuti, gestisce le risposte dei moduli e amministra gli incontri. |
| Gruppo di gioco | Utilizza un'istanza condivisa per conservare i dati della campagna e coordinare le sessioni, anche con dispositivi differenti. |
| Sviluppatore / amministratore | Installa una propria istanza PHP/MariaDB, configura l'autenticazione e contribuisce allo sviluppo. |

## Come iniziare

### Per i giocatori

1. Apri nel browser l'indirizzo PokéLar fornito dal tuo Game Master.
2. Seleziona **Accedi con Google** e utilizza il tuo account.
3. Al primo accesso, se non sei già autorizzato, il sistema registra una richiesta in attesa di approvazione.
4. Il Master deve attivare l'account e associarlo alla tua scheda Allenatore (TRNR).
5. Seleziona **Ricontrolla autorizzazione** o **Aggiorna profilo** quando il Master ha completato la configurazione.
6. Accedi allo Schermo Touch e controlla la scheda, la squadra, la Borsa e i moduli disponibili.

Non serve installare un programma desktop. Puoi utilizzare il browser su computer, tablet o smartphone.

### Installazione sul dispositivo (PWA)

PokéLar è configurato come Progressive Web App: sui browser compatibili può essere aggiunto alla schermata Home e aperto in modalità applicazione.

- **Android / desktop:** utilizza il comando di installazione del browser o il pulsante PWA presente nell'interfaccia, quando disponibile.
- **iPhone / iPad:** apri il sito in Safari e utilizza Condividi → Aggiungi alla schermata Home.

Per l'autenticazione e la sincronizzazione dei dati di gioco è necessaria la connessione al server. L'installazione PWA non rende la campagna utilizzabile completamente offline.

### Per il Master

Se hai già un'istanza configurata, accedi con un account autorizzato al ruolo Master. Il pulsante **Console Master** permette di entrare nell'ambiente amministrativo anche senza un TRNR personale collegato.

Per creare un gruppo di gioco indipendente dall'istanza originale, segui la sezione [Installazione autonoma](#installazione-autonoma).

## Il PokéLar del giocatore

L'interfaccia riproduce un dispositivo Silph dotato di schermo, controlli, moduli e tre slot di espansione. Su mobile è disponibile una navigazione adattata alle dimensioni dello schermo.

| Area | Funzione |
| --- | --- |
| Schermo Touch | Accesso alle applicazioni operative e alle informazioni del personaggio. |
| STATUS | Scheda Allenatore, attributi, Skill, tratti sociali, PS, Volontà, squadra e altri valori di gioco. |
| Borsa | Inventario, strumenti, consumabili, equipaggiamento e operazioni consentite. |
| COM | Comunicazioni della campagna, messaggi radio e messaggi privati verso Campo Base. |
| ARCHIVE | Documenti, immagini e cartelle condivisi o acquisiti durante la storia. |
| DEX | Identificazione dei Pokémon, consultazione dei dati disponibili e registrazione delle scoperte. |
| Retro 3 Slot | Installazione e sostituzione dei moduli posseduti e autorizzati. |
| Catalogo Moduli | Consultazione dei moduli e delle loro funzioni, incluse le sinergie. |
| Catalogo Strumenti | Consultazione delle schede degli oggetti e dei relativi effetti. |
| Scheda Tecnica | Informazioni sul terminale e sulle sue caratteristiche. |
| Dadi D6 | Simulatore di riserve di dadi, con registrazione dei risultati nelle funzioni che lo prevedono. |

Le informazioni di gioco sono sincronizzate con il database. La disponibilità delle funzioni dipende dal ruolo, dal profilo Allenatore, dai moduli assegnati e dalle autorizzazioni impostate dal Master.

### Scheda Allenatore e squadra

La scheda raccoglie i valori di Pokérole: attributi fisici, mentali e sociali, Skill, specializzazioni, rango, natura, PS e Volontà. La squadra comprende i Pokémon individuali con le rispettive statistiche, mosse, abilità, condizioni, Felicità, Lealtà e progressione. Il catalogo delle specie è distinto dagli esemplari effettivamente appartenenti alla campagna.

## Moduli e sinergie

I moduli trasformano il terminale in uno strumento di gioco narrativo e operativo. Non sono sensori fisici dello smartphone: simulano le capacità del dispositivo nell'ambientazione. Il Master configura le informazioni, le prove e i risultati che devono essere restituiti al giocatore.

### Moduli di sistema

| Modulo | Scopo |
| --- | --- |
| ACCESS | Autorizzazioni e accessi del terminale. |
| STATUS | Stato del dispositivo, dell'Allenatore e della squadra. |
| COM | Comunicazioni operative. |
| ARCHIVE | Archivio dei dati e dei documenti. |
| INTERFACE | Interfaccia e sistema operativo del terminale. |

### Moduli installabili

Il terminale dispone di tre slot: scegli l'equipaggiamento in base alla missione e alle risorse disponibili nella campagna.

| Modulo | Ambito | Utilizzo nel mondo di gioco |
| --- | --- | --- |
| SCAN | Esplorazione | Analizza oggetti, materiali e anomalie presenti nell'ambiente. |
| MAP | Esplorazione | Consulta e organizza informazioni spaziali, mappe e luoghi. |
| RADAR | Esplorazione | Individua segnali, presenze e posizioni autorizzate dal Master. |
| SONAR | Esplorazione | Esplora la struttura di ambienti oscuri o con visibilità limitata. |
| TRACE | Investigazione | Analizza tracce, passaggi e indizi lasciati da attività precedenti. |
| DEX | Investigazione | Identifica e studia i Pokémon. |
| CAMERA | Investigazione | Rappresenta l'acquisizione di immagini e informazioni visive dei luoghi. |
| MED | Supporto | Assiste nelle analisi mediche e nelle diagnosi narrative. |
| REPAIR | Supporto | Supporta l'analisi di guasti e le attività di riparazione. |
| SPETTROSONDA | Investigazione | Analizza fenomeni spettrali o anomali. |

Possono esistere ulteriori funzioni riservate, disponibili solo secondo le autorizzazioni della campagna. Le descrizioni rappresentano la funzione narrativa dei moduli: non tutte le interazioni ipotizzabili sono automatizzate.

### Sinergie operative

Combinando moduli compatibili, il giocatore può richiedere analisi congiunte senza occupare un ulteriore slot. Nel codice di riferimento sono implementate quattro coppie, disponibili dopo la relativa migrazione e secondo le impostazioni del Master:

| Coppia | Utilizzo |
| --- | --- |
| DEX + RADAR | Analisi e monitoraggio di presenze o segnali biologici. |
| DEX + MED | Referti e analisi biologiche di un soggetto. |
| SCAN + REPAIR | Diagnosi tecnica combinata. |
| CAMERA + TRACE | Analisi di immagini e tracce a partire da materiale archiviato. |

Il Master definisce la riserva di dadi effettiva, la difficoltà e il risultato da pubblicare. Le risposte possono essere archiviate dal destinatario. Altre combinazioni presenti nel catalogo sono pianificate o rinviate; non vanno confuse con operazioni già attive.

Vedi [Sinergie operative dei moduli](docs/module-synergies.md).

## Console Master

La Console Master è l'ambiente di amministrazione della campagna, separato dal terminale dei giocatori e dalla schermata tattica.

| Sezione | Cosa permette di gestire |
| --- | --- |
| Campagna | Giorno, fase, tempo e impostazioni disponibili. |
| Allenatori | PG e PNG, schede, valori, squadra e profili associati. |
| Pokémon | Esemplari individuali, statistiche, mosse, abilità ed equipaggiamenti. |
| Regole | Impostazioni di progressione, difese e compatibilità documentate. |
| Pokémon Selvatici | Esemplari non assegnati e registrazione delle catture. |
| Combattimenti | Preparazione e conduzione degli incontri nel Battle Organizer. |
| COM | Comunicazioni e messaggi. |
| ARCHIVE | Caricamento, sostituzione, organizzazione e assegnazione dei documenti. |
| DEX | Dati consultabili e bersagli di scansione. |
| Moduli | Definizioni, autorizzazioni, risposte e sinergie. |
| Luoghi | Mappe, immagini, informazioni ambientali e dati associati. |
| Magazzino | Articoli, disponibilità e scorte. |
| Mensa | Alimenti, disponibilità e operazioni della campagna. |
| Account | Ruoli, stato delle autorizzazioni e collegamento ai TRNR. |
| Enciclopedie | Specie, Nature, Mosse, Abilità, Strumenti e legenda delle mosse. |

### Preparare la prima sessione

1. Apri **Campagna** e configura il giorno e la fase iniziale; controlla le regole applicabili.
2. Crea i PG e, se necessario, i PNG nella sezione Allenatori.
3. Approva gli account dei giocatori e collegali ai rispettivi TRNR.
4. Crea o assegna i Pokémon, verifica rango, statistiche, mosse e abilità.
5. Configura gli inventari, gli strumenti, le scorte di Magazzino e Mensa.
6. Assegna i moduli e configura i risultati delle operazioni.
7. Prepara luoghi, mappe, immagini e documenti; assegna l'accesso solo ai destinatari previsti.
8. Verifica con un account giocatore che le informazioni riservate non siano esposte.
9. Prepara eventualmente un incontro in Combattimenti e avvialo quando il party è pronto.

Le enciclopedie e le risposte devono essere adattate alle esigenze della propria campagna. Non usare dati dei videogiochi come sostituti delle regole Pokérole.

## Battle Organizer

Il Battle Organizer è l'ambiente per organizzare e risolvere gli incontri. I partecipanti ricevono la schermata tattica al successivo aggiornamento del terminale.

### Flusso di una battaglia

1. Il Master apre **Console Master → Combattimenti** e prepara l'incontro con i partecipanti.
2. Avvia la battaglia e amministra l'iniziativa, i turni e le dichiarazioni di azione.
3. Il giocatore seleziona le azioni disponibili per i propri Pokémon; il Master gestisce avversari e risoluzioni.
4. Si registrano tiri digitali, facce dei dadi fisici o successi inseriti direttamente, secondo la funzione utilizzata.
5. Si risolvono precisione, danno, effetti, reazioni e condizioni attraverso gli automatismi disponibili e le decisioni del Master.
6. Il Master conclude l'incontro e verifica le variazioni di scheda, la progressione, le catture e gli eventuali TP da assegnare.

Il motore comprende gestori dedicati a efficacia dei tipi, mosse e loro effetti, condizioni, protezioni, Volontà, strumenti, abilità, manovre e Megaevoluzione. La copertura dipende dai profili effettivamente importati e dai dati verificati. Non tutte le mosse, abilità o circostanze dispongono di una risoluzione completamente automatica.

**Il Master mantiene il controllo della risoluzione:** non dedurre la completezza del regolamento dalla presenza di una voce nel catalogo. I tiri e i risultati devono essere compatibili con le regole del tavolo. La revisione estesa del combattimento è in corso nei branch di lavoro e progettazione.

## Progressione ed evoluzioni

PokéLar include strumenti di progressione basati su Pokérole, con registri e controlli dei punti disponibili, dei limiti e dei requisiti configurati. Sono presenti funzioni per la gestione del rango, dei Training Points (TP), dell'apprendimento delle mosse e del Re-Training.

### Evoluzioni permanenti

Nella sezione Progressione, il giocatore sceglie un ramo evolutivo, consulta l'anteprima e invia una richiesta. Il Master verifica i requisiti e conferma o rifiuta. Il sistema registra il costo in TP e l'eventuale consumo di strumenti. I punti guadagnati e le mosse apprese vengono conservati secondo i controlli previsti.

### Megaevoluzione

La forma Mega viene configurata separatamente nella Progressione. La richiesta durante il combattimento passa al Master, che valuta i requisiti e autorizza l'attivazione. I valori della forma temporanea sono gestiti nell'incontro e il motore ripristina la forma originale secondo le regole implementate alla fine della trasformazione.

Rami evolutivi ambigui, condizioni narrative o cataloghi incompleti richiedono verifica manuale. Vedi [Evoluzioni e Megaevoluzioni](docs/pokemon_evolution.md).

## Inventario e strumenti

La Borsa permette di consultare gli strumenti posseduti, utilizzare gli articoli, gestire gli equipaggiamenti e le operazioni di trasferimento previste. Il catalogo centrale conserva le descrizioni e i profili degli effetti.

Gli strumenti possono essere configurati dal Master con uno o più effetti meccanici. Quando un profilo è supportato, l'utilizzo verifica proprietà e disponibilità del bersaglio, applica gli effetti e registra il consumo nella stessa transazione. Una richiesta ripetuta può restituire la ricevuta dell'operazione invece di consumare nuovamente l'articolo.

Il motore distingue, tra gli altri, medicinali, bacche, bevande, alimenti, vitamine, strumenti tenuti e oggetti legati alla lotta o alla progressione. Le condizioni di utilizzo possono variare tra Borsa e combattimento (Tasca). Gli effetti narrativi, alcuni consumabili e le interazioni prive di un profilo verificato restano affidati al Master.

Magazzino e Mensa offrono un livello di gestione delle risorse della campagna con cataloghi e scorte amministrabili. Il collegamento a uno strumento del catalogo permette di riutilizzarne gli effetti quando previsto.

Vedi [Strumenti e consumabili](docs/item_effects_system.md).

## Tempo della campagna

Il tempo di gioco è controllato dal Master, non dall'orologio reale del dispositivo. Nella pagina Campagna si imposta esplicitamente il giorno e la fase iniziale; il comando di avanzamento procede di otto ore.

Con la migrazione dedicata, il sistema gestisce Fame, Sazietà e modificatori temporanei legati alla durata o al ritardo di un effetto. Le scadenze non alterano arbitrariamente le statistiche base. L'avanzamento è bloccato durante un combattimento attivo o sospeso.

Vedi [Tempo della campagna](database/migrations/campaign_time_README.md). Le attività secondarie estese (crafting, foraging, riposo e collaborazione) costituiscono un successivo pacchetto di sviluppo, non una funzione completa già disponibile.

## Installazione autonoma

Questa sezione descrive una configurazione self-hosted a partire dal repository sorgente. Al momento non è un'installazione automatica in un unico comando: occorrono un server PHP, un database MariaDB, un client Google OAuth e le migrazioni coerenti con la versione del codice. Utilizza inizialmente un ambiente di prova, separato da eventuali campagne esistenti.

### Requisiti

| Componente | Requisito |
| --- | --- |
| Git | Per clonare e aggiornare il repository. |
| Node.js e npm | Node `^20.19.0`, `^22.13.0` oppure `>=24.0.0` come da `package.json`. Il workflow usa Node 24. |
| PHP | PHP 8.x moderno con PDO MySQL; consigliato PHP 8.3 o successivo da verificare sulla propria installazione. |
| Estensioni PHP | PDO MySQL; cURL e le estensioni richieste dalle funzioni media e dai test (mbstring, XML, GD). |
| Database | MariaDB, con InnoDB e UTF-8/utf8mb4. Gli script correnti sono orientati a MariaDB: non dare per verificata la compatibilità integrale con MySQL. |
| Web server | Apache con PHP e `mod_rewrite`, oppure configurazione equivalente per SPA e API; HTTPS per l'uso pubblico. |
| Google OAuth | Client OAuth 2.0 di tipo applicazione web, configurato per il dominio dell'istanza. |
| Storage | Directory persistente privata, scrivibile dal processo PHP. |

### 1. Clonare il repository

```bash
git clone https://github.com/claudio-corona/PokeLar.git
cd PokeLar
git checkout main
npm ci
```

La documentazione assume `main`. I branch di lavoro non sono release stabili e possono richiedere configurazioni differenti.

### 2. Configurare il database

Crea un database MariaDB vuoto e un utente dedicato con i permessi necessari sul solo database applicativo. Esempio da una sessione amministrativa MariaDB (sostituisci la password):

```sql
CREATE DATABASE pokelar CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'pokelar'@'localhost' IDENTIFIED BY 'SOSTITUIRE_CON_PASSWORD_FORTE';
GRANT ALL PRIVILEGES ON pokelar.* TO 'pokelar'@'localhost';
```

Il nome dell'host dell'utente deve essere coerente con la connessione effettiva. In un hosting gestito, usa il database e l'utente forniti dal gestore anziché creare un nuovo account amministrativo.

Per la base di una **nuova installazione**, il manuale di deploy indica questa sequenza:

```bash
mariadb -u pokelar -p pokelar < database/full_install.sql
mariadb -u pokelar -p pokelar < database/02_import_encyclopedias.sql
```

In alternativa puoi eseguire i file SQL in HeidiSQL o con un altro client MariaDB, selezionando prima il database corretto.

Il file `full_install.sql` non include tutte le estensioni più recenti. Controlla prima i dati iniziali inclusi negli script e rimuovi o sostituisci eventuali configurazioni specifiche della campagna originale **in una copia di prova**. Non importare dump di produzione o dati privati.

### 3. Applicare le migrazioni necessarie

Per abilitare tutte le funzioni del codice occorre verificare le migrazioni, i loro prerequisiti e i profili di catalogo compatibili. La tabella è un indice di orientamento, non uno script automatico di upgrade.

| Area | Script o istruzioni |
| --- | --- |
| Base già esistente | [`01_upgrade_database.sql`](database/01_upgrade_database.sql), poi [`02_import_encyclopedias.sql`](database/02_import_encyclopedias.sql); vedere le istruzioni Cloudways. |
| Console e collegamenti catalogo | [Migrazioni 28–29 novembre](database/migrations/), comprese quelle per DEX, punti di allenamento e legenda. Alcuni campi sono già nel full install. |
| Progressione e Battle Organizer | [`2026_11_29_progression.sql`](database/migrations/2026_11_29_progression.sql), quindi [`2026_11_29_battle_organizer.sql`](database/migrations/2026_11_29_battle_organizer.sql). |
| COM e ARCHIVE | [`2026_11_29_com_direct_messages.sql`](database/migrations/2026_11_29_com_direct_messages.sql), [`2026_11_30_archive_folder_visibility.sql`](database/migrations/2026_11_30_archive_folder_visibility.sql). |
| Condizioni di combattimento | [`2026_12_01_battle_conditions.sql`](database/migrations/2026_12_01_battle_conditions.sql). |
| Effetti degli strumenti | [Istruzioni strumenti](docs/item_effects_system.md), [`02_item_effects_upgrade.sql`](database/02_item_effects_upgrade.sql) e migrazioni/profili `items_v2`, `items_v3`, `items_v4` secondo i relativi README. |
| Tempo di gioco | [`2026_12_02_campaign_time.sql`](database/migrations/2026_12_02_campaign_time.sql) e [istruzioni](database/migrations/campaign_time_README.md). |
| Dati d'uso strumenti | [`2026_12_02_item_use_data.sql`](database/migrations/2026_12_02_item_use_data.sql), dopo i prerequisiti indicati nella guida strumenti. |
| Effetti e meccaniche delle mosse | [move_effects_v1](database/migrations/move_effects_v1/), [`2026_12_02_move_mechanics_schema.sql`](database/migrations/2026_12_02_move_mechanics_schema.sql) e [pacchetti di profili](packages/mosse-v2-v3/) con le rispettive istruzioni e anteprime. |
| Sinergie | [`2026_12_05_module_synergies.sql`](database/migrations/2026_12_05_module_synergies.sql), dopo lo schema applicativo e l'aggiornamento ARCHIVE. |

Non eseguire indiscriminatamente ogni file SQL in ordine alfabetico: la cartella contiene script di rollback, verifiche, seed condizionati e correzioni facoltative specifiche di campagna. Gli script `SOLO_DOPO_CODEX` e `DOPO_SUPPORTO` richiedono il codice corrispondente e le verifiche indicate nei rispettivi README. Alcuni seed hanno una modalità anteprima e un flag esplicito di applicazione.

Effettua sempre un backup prima di aggiornare un'installazione esistente. Interrompi al primo errore; se una transazione è ancora aperta, esegui il rollback previsto. Il deploy applicativo non sostituisce le migrazioni manuali del database.

Riferimento principale: [CLOUDWAYS_DEPLOY.md](CLOUDWAYS_DEPLOY.md). Per una nuova installazione completa resta necessario verificare la sequenza su MariaDB vuoto; non è disponibile in questo snapshot una procedura consolidata e collaudata end-to-end per tutti i pacchetti.

### 4. Configurare Google OAuth

Nella Google Cloud Console crea un client OAuth 2.0 per applicazione web, configura la schermata di consenso e aggiungi l'origine JavaScript esatta dell'istanza (protocollo, host ed eventuale porta), per esempio `https://pokelar.example.org`. Se l'app OAuth è in modalità test, autorizza gli utenti di prova secondo la configurazione Google.

Gli scope utilizzati dall'applicazione sono `openid`, `email` e `profile`, per autenticare l'identità. I dati di gioco risiedono in MariaDB, non in Google Drive o Google Sheets.

Copia `.env.example` in `.env` e sostituisci i valori di esempio:

```dotenv
APP_URL="https://pokelar.example.org"
VITE_GOOGLE_OAUTH_CLIENT_ID="IL_TUO_CLIENT_ID.apps.googleusercontent.com"
VITE_API_BASE_URL=""
```

Lascia `VITE_API_BASE_URL` vuoto quando frontend e backend condividono la stessa origine. Le variabili Vite vengono integrate nella build: non inserirvi password, chiavi di sessione o altri segreti.

### 5. Configurare PHP

Usa [`public/api/config.example.php`](public/api/config.example.php) come riferimento, sostituendo **tutti** i valori specifici dell'installazione originale, incluso il Client ID e l'indirizzo Master.

Con webroot `dist/`, il backend cerca `pokelar-config.php` nella directory superiore alla webroot o un livello più sopra. Preferisci una posizione privata esterna a `dist/` e al checkout aggiornato automaticamente. Il fallback `api/config.local.php` è previsto dal codice ma la configurazione esterna è preferibile.

Esempio `pokelar-config.php`:

```php
<?php
return [
    'DB_HOST' => '127.0.0.1',
    'DB_PORT' => 3306,
    'DB_NAME' => 'pokelar',
    'DB_USER' => 'pokelar',
    'DB_PASS' => 'SOSTITUIRE_CON_PASSWORD_FORTE',
    'GOOGLE_OAUTH_CLIENT_ID' => 'IL_TUO_CLIENT_ID.apps.googleusercontent.com',
    'SESSION_SECRET' => 'SOSTITUIRE_CON_UN_SEGRETO_CASUALE_LUNGO',
    'MASTER_EMAILS' => 'master@example.org',
    'UPLOADS_DIR' => '/percorso/privato/pokelar-media',
];
```

Genera un segreto di sessione casuale, per esempio con:

```bash
php -r 'echo bin2hex(random_bytes(32)), PHP_EOL;'
```

Il Client ID deve coincidere con quello del frontend. `MASTER_EMAILS` contiene le email Google abilitate come Master, separate da virgola. Impostalo esplicitamente: il codice conserva valori predefiniti relativi all'istanza originale. Non usare tali valori per una nuova istanza. Crea `UPLOADS_DIR` fuori dalla webroot, assegnandola all'utente PHP con permessi minimi adeguati.

### 6. Compilare e pubblicare

```bash
npm run lint
npm run build
```

La build produce `dist/`, che include il frontend e gli asset pubblici, compreso il router PHP `api/index.php` e `.htaccess`.

Configura il DocumentRoot del virtual host sulla directory `dist/`, abilita la gestione PHP e le regole di rewrite (oppure riproduci le stesse regole nel tuo virtual host). Le richieste `/api/*` devono raggiungere il router PHP, mentre le rotte dell'interfaccia React devono utilizzare `index.html`. Gli asset statici devono essere serviti normalmente.

Non esporre la radice del repository, il file di configurazione, i dump SQL o la directory media privata. Usa HTTPS e verifica i controlli di accesso del server e delle risorse media prima di invitare i giocatori.

### 7. Verificare l'istanza

```bash
curl https://pokelar.example.org/api/health
```

Verifica che la risposta sia JSON e riporti `dbConnected: true` e `schemaReady: true`. Questo controllo è preliminare: non garantisce da solo che ogni migrazione o profilo meccanico sia disponibile.

Accedi quindi con l'account Master configurato e segui [Preparare la prima sessione](#preparare-la-prima-sessione). Esegui almeno una prova con un giocatore non Master, un documento con autorizzazione limitata, un'operazione di inventario, una sinergia configurata e un incontro di prova, verificando che i dati persistano al successivo accesso.

### Deploy su Cloudways

Il repository include un workflow GitHub Actions che compila il sorgente, controlla TypeScript e la sintassi PHP e pubblica `dist/` sul branch `deploy` dopo un push su `main`/`master` (o avvio manuale). Cloudways può prelevare il branch `deploy` con webroot `public_html/dist`.

Le migrazioni MariaDB, la configurazione OAuth e lo storage persistente restano responsabilità dell'amministratore. Non salvare i documenti caricati nella directory della build, che può essere sostituita durante un aggiornamento.

Vedi [guida Cloudways](CLOUDWAYS_DEPLOY.md) e [istruzioni di sincronizzazione dei branch](UPDATE_INSTRUCTIONS.md).

## Sviluppo e test

### Stack tecnologico

| Livello | Tecnologie |
| --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS, Lucide, Motion. |
| Backend | API PHP, PDO e MariaDB. |
| Accesso | Google OAuth e token di sessione firmati dal backend. |
| Mobile | PWA tramite `vite-plugin-pwa`. |
| Test | PHP, Python 3, MariaDB temporaneo e test browser Playwright/Chromium. |
| Build e distribuzione | npm e GitHub Actions; branch `deploy` per Cloudways. |

```mermaid
flowchart LR
    G[PokéLar giocatore] --> A[API PHP]
    M[Console Master] --> A
    B[Battle Organizer] --> A
    G -. autenticazione .-> O[Google OAuth]
    M -. autenticazione .-> O
    A --> D[(MariaDB)]
    A --> F[Archivio media privato]
```

### Struttura del repository

```text
PokeLar/
├── src/
│   ├── components/          # Interfacce, schede e terminale
│   │   ├── battle/          # Battle Organizer
│   │   └── touchscreen/     # Applicazioni del terminale
│   ├── data/                # Cataloghi e definizioni frontend
│   ├── hooks/               # Hook React
│   ├── services/            # Accesso alle API, autenticazione, motore e servizi
│   ├── types/               # Tipi TypeScript
│   └── utils/               # Funzioni di supporto
├── public/
│   ├── api/                 # API PHP e motori di gioco
│   └── .htaccess            # Routing Apache
├── database/                # Schema, importazioni e migrazioni
├── packages/mosse-v2-v3/     # Pacchetti meccanici e seed controllati
├── docs/                    # Documentazione tecnica
├── scripts/                 # Script di generazione e aggiornamento dati
├── tests/                   # Test funzionali, unitari e UI
├── .github/workflows/       # Workflow di distribuzione
├── AGENTS.md                # Istruzioni per lo sviluppo assistito
└── SILPH_UI_GUIDELINES.md   # Identità grafica e regole UI
```

### Frontend in sviluppo

```bash
npm ci
npm run dev
```

Vite ascolta sulla porta 3000. Il server Vite da solo **non esegue PHP e non sostituisce MariaDB**; per utilizzare login e funzioni persistenti serve un backend compatibile. Per una verifica integrata usa la build con il virtual host PHP configurato. Una configurazione con frontend e backend su origini differenti richiede routing e CORS appropriati, non forniti automaticamente dal solo comando `npm run dev`.

### Verifiche

```bash
npm run lint
npm run build
find public/api -type f -name '*.php' -exec php -l {} \;
php tests/item_effects_unit_test.php
```

Esempi di suite mirate (Linux con i prerequisiti delle singole suite):

```bash
python3 tests/module_synergies.py
python3 tests/campaign_time.py
python3 tests/pokemon_evolution.py
python3 tests/pokemon_mega.py
python3 tests/moves_v6.py
```

Le suite di integrazione possono richiedere PHP CLI con PDO MySQL, MariaDB server/client, Python 3 e, in alcuni casi, `strace`. Per i test UI servono anche le dipendenze npm e Playwright con Chromium. Leggi i file dei test e le guide di riferimento per i parametri aggiuntivi. Esegui i test in un ambiente isolato, mai contro il database di produzione.

Non è presente uno script npm unico per tutti i test in questo snapshot. La CI funzionale estesa è in lavorazione separatamente dalla pipeline di deploy.

### Contribuire

Prima di proporre modifiche, leggi [AGENTS.md](AGENTS.md) e [SILPH_UI_GUIDELINES.md](SILPH_UI_GUIDELINES.md). Preserva l'identità grafica del dispositivo, i componenti condivisi e la distinzione tra giocatore, Master e combattimento. Evita modifiche non correlate alla funzionalità richiesta.

1. Apri una issue o concorda il perimetro della modifica.
2. Crea un branch dedicato partendo dalla base concordata.
3. Verifica le regole contro il manuale Pokérole 3.0; segnala le interpretazioni dubbie e le regole personalizzate.
4. Conserva ID, relazioni, dati esistenti e compatibilità delle schede; prepara migrazioni verificabili quando necessarie.
5. Esegui i test pertinenti e controlla le interfacce desktop e mobile.
6. Apri una pull request con descrizione, verifiche, eventuali limiti e istruzioni di aggiornamento.

Non pubblicare credenziali, dump reali, dati personali, spoiler di campagna, documenti riservati o materiali di terze parti privi di autorizzazione. Non integrare direttamente bozze o prototipi dai branch documentali senza il relativo collaudo.

### Documentazione tecnica

| Documento | Argomento |
| --- | --- |
| [CLOUDWAYS_DEPLOY.md](CLOUDWAYS_DEPLOY.md) | Installazione, migrazioni, deploy e storage. |
| [UPDATE_INSTRUCTIONS.md](UPDATE_INSTRUCTIONS.md) | Sincronizzazione del ramo di sviluppo. |
| [docs/README.md](docs/README.md) | Riferimenti di lavoro Pokérole e limiti delle fonti. |
| [docs/item_effects_system.md](docs/item_effects_system.md) | Uso degli strumenti e consumabili. |
| [docs/pokemon_evolution.md](docs/pokemon_evolution.md) | Evoluzioni e Mega. |
| [docs/module-synergies.md](docs/module-synergies.md) | Sinergie dei moduli. |
| [database/migrations/campaign_time_README.md](database/migrations/campaign_time_README.md) | Tempo, Fame e modificatori. |
| [packages/mosse-v2-v3/](packages/mosse-v2-v3/) | Profili e istruzioni per le fasi delle mosse. |
| [AGENTS.md](AGENTS.md) e [SILPH_UI_GUIDELINES.md](SILPH_UI_GUIDELINES.md) | Convenzioni di sviluppo e design. |

## Risoluzione dei problemi

| Problema | Controllo |
| --- | --- |
| Account in attesa | Il Master deve approvare l'account e associare il TRNR. |
| Account attivo senza TRNR | Collegare una scheda Allenatore dalla Console Master; un Master può comunque accedere alla console. |
| Login Google non riuscito | Verificare origine JavaScript autorizzata, Client ID frontend/backend, configurazione OAuth e account consentito. Ricompilare dopo modifiche al file `.env`. |
| Connessione al server non disponibile | Verificare HTTPS, raggiungibilità del server, routing `/api/*` e base URL. |
| Risposta API non valida / HTML anziché JSON | Verificare che il web server esegua PHP e che `.htaccess` non indirizzi le richieste API verso la SPA. |
| `dbConnected: false` | Controllare servizio MariaDB, host, porta, credenziali e permessi. |
| `schemaReady: false` o funzione non disponibile | Verificare le migrazioni richieste dalla versione installata; non cancellare e ricreare il database di produzione. |
| Modulo o sinergia non disponibile | Verificare sblocco, configurazione, slot installati, stato del modulo e migrazione corrispondente. |
| Documento o immagine non visibile | Verificare assegnazioni di accesso, `UPLOADS_DIR`, permessi PHP e presenza del file. |
| PWA non aggiornato | Verificare il completamento del deploy, chiudere e riaprire l'app, ricaricare il sito quando necessario. |
| Effetto di mossa o strumento non automatico | Verificare il profilo meccanico, il catalogo, i prerequisiti e le regole; risolvere manualmente con il Master se non supportato. |

Per segnalare un problema apri una [issue](https://github.com/claudio-corona/PokeLar/issues) specificando versione/commit, dispositivo, ruolo, passaggi per riprodurlo e risultato atteso. Allega soltanto screenshot e dati di prova privi di informazioni riservate.

## Stato del progetto e roadmap

**Snapshot documentato:** branch `main`, commit [`3d1639b`](https://github.com/claudio-corona/PokeLar/tree/3d1639b76ff0a2d1e677357e7620b6295a6f3456), consultato l'8 dicembre 2026. La presenza nel codice non certifica l'attivazione nell'istanza online, la completezza delle migrazioni o il superamento dei test end-to-end.

| Area | Stato nello snapshot |
| --- | --- |
| Schede, inventari, enciclopedie, COM e ARCHIVE | Implementati; dipendono da configurazione, autorizzazioni e dati. |
| Moduli del terminale | Implementati con funzioni differenziate e risultati gestiti dal Master. |
| Quattro sinergie operative | Implementate; richiedono migrazione e abilitazione. |
| Battle Organizer, progressione, evoluzioni e Mega | Implementati con copertura parziale delle meccaniche e revisione in corso. |
| Tempo, Fame e modificatori temporanei | Implementati con migrazione dedicata. |
| Campagne multiple isolate, amministrazione per campagna | Progettazione approvata; non presentata come funzione disponibile su `main`. |
| Revisione completa dei combattimenti e UI Master | Dossier e prototipi in branch separati. |
| Entità interattive, evoluzione dei Luoghi e distribuzione delle risorse | In progettazione/integrazione futura. |
| Crafting, cooking, foraging e attività secondarie estese | Dossier di sviluppo, non runtime completo. |
| Ulteriori sinergie | Pianificate o rinviate; nessuna promessa di disponibilità. |

### Branch e lavoro in corso

| Branch | Ruolo |
| --- | --- |
| [`main`](https://github.com/claudio-corona/PokeLar/tree/main) | Codice applicativo di riferimento per il presente README. |
| [`deploy`](https://github.com/claudio-corona/PokeLar/tree/deploy) | Build destinata alla pubblicazione. |
| [`work/r00-r01`](https://github.com/claudio-corona/PokeLar/tree/work/r00-r01) | Lavoro runtime e verifiche preliminari, non ancora integrati nello snapshot `main`. |
| [`docs/implementation-plans`](https://github.com/claudio-corona/PokeLar/tree/docs/implementation-plans) | Dossier coordinati, contratti, roadmap e prototipi isolati. |
| [`docs/combat-rework`](https://github.com/claudio-corona/PokeLar/tree/docs/combat-rework) | Specifiche e codice candidato per la revisione dei combattimenti. |
| [`ci/functional-tests`](https://github.com/claudio-corona/PokeLar/tree/ci/functional-tests) | Pipeline di collaudo funzionale in lavorazione. |

I rami `sviluppo-ai` e `wip-mosse-v2-v3` risultano precedenti a `main` nello snapshot consultato. Non rappresentano release più recenti.

Per lo sviluppo futuro, consultare la [regia delle implementazioni](https://github.com/claudio-corona/PokeLar/blob/docs/implementation-plans/docs/coordination/README.md), il [dossier Campagne](https://github.com/claudio-corona/PokeLar/blob/docs/implementation-plans/docs/campaigns/README.md), la [revisione del combattimento](https://github.com/claudio-corona/PokeLar/blob/docs/combat-rework/docs/combat-rework/00_README.md), [Entità](https://github.com/claudio-corona/PokeLar/blob/docs/implementation-plans/docs/entities/README.md), [Luoghi](https://github.com/claudio-corona/PokeLar/blob/docs/implementation-plans/docs/luoghi/README.md) e [Attività Secondarie](https://github.com/claudio-corona/PokeLar/blob/docs/implementation-plans/docs/crafting-foraging/README.md).

L'ordine delle implementazioni segue la regia del progetto. Le specifiche, i prototipi e i casi di accettazione non sono equivalenti a funzionalità già rilasciate.

## Crediti e diritti

- **PokéLar:** progetto amatoriale di Claudio Corona, repository `claudio-corona/PokeLar`.
- **Pokérole 3.0:** sistema di gioco di ruolo del Pokérole Project Team, sviluppato da fan per fan. Il manuale originale resta il riferimento normativo per le regole.
- **Pokémon:** franchise e proprietà intellettuali dei rispettivi titolari. PokéLar non è un prodotto ufficiale Pokémon, Nintendo, Game Freak, Creatures o The Pokémon Company, né implica una loro approvazione.
- **PokeAPI:** fonte utilizzata da strumenti di aggiornamento dei metadati biologici, non fonte sostitutiva per le regole e le statistiche Pokérole.

Al momento dello snapshot non è presente un file `LICENSE` nella radice di `main`. La visibilità pubblica del repository non equivale a una licenza open source. Prima di ridistribuire il codice, i dati, le immagini o una versione derivata, verificare i diritti e ottenere le autorizzazioni necessarie. L'eventuale licenza del codice dovrà essere scelta dal titolare del progetto e distinta dai diritti dei contenuti di terze parti.

---

PokéLar nasce per dare ai giocatori uno strumento che appartenga al mondo della loro avventura, e al Master più tempo da dedicare alla storia, alle scelte e alle persone attorno al tavolo.