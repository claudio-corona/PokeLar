# PokéLar

**Il terminale digitale per giocatori e Game Master di Pokérole 3.0.**

PokéLar è una web app amatoriale pensata per accompagnare le sessioni di gioco di ruolo ambientate nell'universo Pokémon. Riunisce in un unico strumento le schede degli Allenatori e dei Pokémon, i combattimenti, la progressione, gli inventari, le enciclopedie e gli strumenti di gestione della campagna.

La sua particolarità è l'interfaccia immersiva: il giocatore utilizza un terminale modulare ispirato alla Silph Corporation, come se fosse un oggetto realmente posseduto dal proprio personaggio. Il Game Master dispone invece di una console dedicata per amministrare il mondo di gioco, controllare le informazioni disponibili e risolvere le azioni del gruppo.

PokéLar nasce per il Progetto Argento, ma l'obiettivo è renderlo utilizzabile anche in altre campagne Pokérole, senza imporre un'ambientazione o una storia prestabilita. Il progetto è in sviluppo attivo: alcune funzioni sono già implementate, altre sono in fase di revisione o progettazione.

App nativa Cloudflare: PWA React 19/TypeScript/Vite/Tailwind e Worker con Hono, D1, R2 e Durable Objects. Il ramo `cloudflare` è il riferimento per lo sviluppo; la migrazione dal vecchio ambiente PHP/MariaDB è chiusa.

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
| Sviluppatore / amministratore | Pubblica la propria istanza su Cloudflare (Worker, D1, R2), configura l'autenticazione e contribuisce allo sviluppo. |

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

Combinando moduli compatibili, il giocatore può richiedere analisi congiunte senza occupare un ulteriore slot. Le coppie disponibili sono configurate nel Worker e abilitate dal Master:

| Coppia | Utilizzo |
| --- | --- |
| DEX + RADAR | Analisi e monitoraggio di presenze o segnali biologici. |
| DEX + MED | Referti e analisi biologiche di un soggetto. |
| SCAN + REPAIR | Diagnosi tecnica combinata. |
| CAMERA + TRACE | Analisi di immagini e tracce a partire da materiale archiviato. |

Il Master definisce la riserva di dadi effettiva, la difficoltà e il risultato da pubblicare. Le risposte possono essere archiviate dal destinatario. Altre combinazioni presenti nel catalogo sono pianificate o rinviate; non vanno confuse con operazioni già attive.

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

**Il Master mantiene il controllo della risoluzione:** non dedurre la completezza del regolamento dalla presenza di una voce nel catalogo. I tiri e i risultati devono essere compatibili con le regole del tavolo.

## Progressione ed evoluzioni

PokéLar include strumenti di progressione basati su Pokérole, con registri e controlli dei punti disponibili, dei limiti e dei requisiti configurati. Sono presenti funzioni per la gestione del rango, dei Training Points (TP), dell'apprendimento delle mosse e del Re-Training.

### Evoluzioni permanenti

Nella sezione Progressione, il giocatore sceglie un ramo evolutivo, consulta l'anteprima e invia una richiesta. Il Master verifica i requisiti e conferma o rifiuta. Il sistema registra il costo in TP e l'eventuale consumo di strumenti. I punti guadagnati e le mosse apprese vengono conservati secondo i controlli previsti.

### Megaevoluzione

La forma Mega viene configurata separatamente nella Progressione. La richiesta durante il combattimento passa al Master, che valuta i requisiti e autorizza l'attivazione. I valori della forma temporanea sono gestiti nell'incontro e il motore ripristina la forma originale secondo le regole implementate alla fine della trasformazione.

Rami evolutivi ambigui, condizioni narrative o cataloghi incompleti richiedono verifica manuale.

## Inventario e strumenti

La Borsa permette di consultare gli strumenti posseduti, utilizzare gli articoli, gestire gli equipaggiamenti e le operazioni di trasferimento previste. Il catalogo centrale conserva le descrizioni e i profili degli effetti.

Gli strumenti possono essere configurati dal Master con uno o più effetti meccanici. Quando un profilo è supportato, l'utilizzo verifica proprietà e disponibilità del bersaglio, applica gli effetti e registra il consumo nella stessa transazione. Una richiesta ripetuta può restituire la ricevuta dell'operazione invece di consumare nuovamente l'articolo.

Il motore distingue, tra gli altri, medicinali, bacche, bevande, alimenti, vitamine, strumenti tenuti e oggetti legati alla lotta o alla progressione. Le condizioni di utilizzo possono variare tra Borsa e combattimento (Tasca). Gli effetti narrativi, alcuni consumabili e le interazioni prive di un profilo verificato restano affidati al Master.

Magazzino e Mensa offrono un livello di gestione delle risorse della campagna con cataloghi e scorte amministrabili. Il collegamento a uno strumento del catalogo permette di riutilizzarne gli effetti quando previsto.

## Tempo della campagna

Il tempo di gioco è controllato dal Master, non dall'orologio reale del dispositivo. Nella pagina Campagna si imposta esplicitamente il giorno e la fase iniziale; il comando di avanzamento procede di otto ore.

Con la migrazione dedicata, il sistema gestisce Fame, Sazietà e modificatori temporanei legati alla durata o al ritardo di un effetto. Le scadenze non alterano arbitrariamente le statistiche base. L'avanzamento è bloccato durante un combattimento attivo o sospeso.

Le attività secondarie estese (crafting, foraging, riposo e collaborazione) costituiscono un successivo pacchetto di sviluppo, non una funzione completa già disponibile.

## Installazione autonoma

Questa sezione descrive una configurazione self-hosted a partire dal repository sorgente su Cloudflare. Non è un'installazione automatica in un unico comando: occorrono un account Cloudflare con Workers, D1 e R2, un client Google OAuth e l'applicazione delle migrazioni D1. Segui la [guida al collaudo](docs/COLLAUDO_CLOUDFLARE.md) e la [procedura di staging autorizzata](cloudflare/README.md).

### Requisiti

| Componente | Requisito |
| --- | --- |
| Git | Per clonare e aggiornare il repository. |
| Node.js e npm | Node 24 (come da workflow); npm dalla radice e in `cloudflare/`. |
| Cloudflare | Account con Workers (pubblicazione Worker), D1 (database) e R2 (media privati). |
| Wrangler | `npx --yes wrangler@4.50.0` dai comandi del repository; configurato in `cloudflare/wrangler.jsonc`. |
| Google OAuth | Client OAuth 2.0 di tipo applicazione web, configurato per il dominio dell'istanza. |
| Storage | Bucket R2 privato per media, audio e planimetrie. |

### 1. Clonare il repository

```bash
git clone https://github.com/claudio-corona/PokeLar.git
cd PokeLar
git checkout cloudflare
npm ci
npm ci --prefix cloudflare
```

Il ramo `cloudflare` è il riferimento per lo sviluppo e per il deploy.

### 2. Configurare Google OAuth

Nella Google Cloud Console crea un client OAuth 2.0 per applicazione web, configura la schermata di consenso e aggiungi l'origine JavaScript esatta dell'istanza (protocollo, host ed eventuale porta), per esempio `https://pokelar.example.workers.dev`. Se l'app OAuth è in modalità test, autorizza gli utenti di prova secondo la configurazione Google.

Gli scope utilizzati dall'applicazione sono `openid`, `email` e `profile`, per autenticare l'identità. I dati di gioco risiedono in D1, non in Google Drive o Google Sheets.

Copia `.env.example` in `.env` e sostituisci i valori di esempio:

```dotenv
APP_URL="https://pokelar.example.workers.dev"
VITE_GOOGLE_OAUTH_CLIENT_ID="IL_TUO_CLIENT_ID.apps.googleusercontent.com"
VITE_API_BASE_URL=""
```

Lascia `VITE_API_BASE_URL` vuoto: frontend e Worker condividono la stessa origine. Le variabili Vite vengono integrate nella build: non inserirvi password, chiavi di sessione o altri segreti.

### 3. Applicare le migrazioni D1

Lo schema autorevole è la sequenza in [`cloudflare/migrations/`](cloudflare/migrations/), collegata al binding `DB` in `wrangler.jsonc`. Applica le migrazioni pendenti con il percorso autorizzato del workflow (`prepare_d1`) oppure, in ambiente autorizzato:

```bash
npx --yes wrangler@4.50.0 d1 migrations apply DB --remote
```

Le migrazioni già applicate non si cancellano né si modificano. Verificare i dati con i controlli indicati in [DATABASE](docs/DATABASE.md) e nella [guida al collaudo](docs/COLLAUDO_CLOUDFLARE.md).

### 4. Compilare e pubblicare

```bash
npm run lint
npx tsc -p cloudflare
node cloudflare/smoke.mjs
npm run build:cloudflare
```

La build produce `dist-cloudflare/`, la PWA servita dai Workers Static Assets. La pubblicazione del Worker su workers.dev avviene con il workflow **Pokelar Cloudflare staging** (opzione `publish_worker`, richiede il secret `CLOUDFLARE_API_TOKEN`) oppure con wrangler in ambiente autorizzato. Per l'uso pubblico configura HTTPS e registra l'origine nel client OAuth Google.

### 5. Verificare l'istanza

Accedi con l'account Master configurato e segui [Preparare la prima sessione](#preparare-la-prima-sessione). Esegui almeno una prova con un giocatore non Master, un documento con autorizzazione limitata, un'operazione di inventario, una sinergia configurata e un incontro di prova, verificando che i dati persistano al successivo accesso.

## Sviluppo e test

### Stack tecnologico

| Livello | Tecnologie |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, Lucide, Motion; PWA con `vite-plugin-pwa`. |
| Backend | Worker Cloudflare con Hono; D1 (database), R2 (media), Durable Objects (real-time). |
| Accesso | Google OAuth e autorizzazioni per campagna e ruolo verificate nel Worker. |
| Test | Smoke Worker su SQLite locale (`node:sqlite`) e client di sessione; verifica TypeScript. |
| Build e distribuzione | npm e GitHub Actions (workflow **Pokelar Cloudflare staging**). |

```mermaid
flowchart LR
    G[PokéLar giocatore] --> W[Worker Cloudflare Hono]
    M[Console Master] --> W
    B[Battle Organizer] --> W
    G -. autenticazione .-> O[Google OAuth]
    M -. autenticazione .-> O
    W --> D[(D1)]
    W --> F[(R2 media privati)]
    W --> S[Durable Objects]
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
├── public/api/              # Cataloghi JSON usati a runtime
├── cloudflare/              # Worker (Hono), wrangler.jsonc
│   ├── migrations/          # Migrazioni D1 autorevoli (NNNN_nome.sql)
│   ├── seeds/               # Seed attività (ricette, foraging, postazioni)
│   └── move-profiles/       # Profili mosse usati dagli smoke
├── tests/                   # Client di sessione (cam_session_client.mjs)
├── .github/workflows/       # Workflow di staging e verifica
├── docs/                    # Architettura, database, regole, collaudo
├── AGENTS.md                # Direttive per lo sviluppo
├── ROADMAP.md               # Attività e priorità
└── STATUS.md                # Lavori in corso e problemi aperti
```

### Frontend in sviluppo

```bash
npm ci
npm ci --prefix cloudflare
npm run dev
```

Vite ascolta sulla porta 3000. Il server Vite da solo **non esegue il Worker**; per utilizzare login e funzioni persistenti serve il backend configurato con origine OAuth autorizzata, oppure l'harness locale degli smoke.

### Verifiche

```bash
npm run lint
npx tsc -p cloudflare
node tests/cam_session_client.mjs
node cloudflare/smoke.mjs
npm run build:cloudflare
npx --yes wrangler@4.50.0 deploy --dry-run
```

`npx tsc -p cloudflare` è l'unico controllo TypeScript valido per il Worker (il tsconfig della radice esclude `cloudflare/`). Gli smoke usano `node:sqlite` sulle migrazioni reali e servono anche ImageMagick. È vietato creare nuovi file di test automatici (vedi [AGENTS.md](AGENTS.md)).

### Contribuire

Prima di proporre modifiche, leggi [AGENTS.md](AGENTS.md): direttive vincolanti su implementazione, test, sicurezza e coordinamento. Preserva l'identità grafica del dispositivo, i componenti condivisi e la distinzione tra giocatore, Master e combattimento. Evita modifiche non correlate alla funzionalità richiesta.

1. Scegli una priorità libera di [ROADMAP.md](ROADMAP.md) e registrala in [STATUS.md](STATUS.md) prima di intervenire.
2. Verifica le regole contro il manuale Pokérole 3.0 ([GAME_RULES.md](docs/GAME_RULES.md)); segnala le interpretazioni dubbie e le regole personalizzate.
3. Conserva ID, relazioni, dati esistenti e compatibilità delle schede; aggiungi solo nuove migrazioni D1 `NNNN_nome.sql` quando necessario.
4. Esegui i controlli esistenti pertinenti e verifica le interfacce desktop e mobile.
5. Aggiorna ROADMAP e STATUS e consegna secondo le autorizzazioni Git ricevute.

Non pubblicare credenziali, dump reali, dati personali, spoiler di campagna, documenti riservati o materiali di terze parti privi di autorizzazione.

### Documentazione tecnica

| Documento | Argomento |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Architettura PWA + Worker e cataloghi. |
| [docs/DATABASE.md](docs/DATABASE.md) | Migrazioni D1, relazioni, backup e ripristino. |
| [docs/GAME_RULES.md](docs/GAME_RULES.md) | Regole approvate, mosse pilota, contenitori. |
| [docs/COLLAUDO_CLOUDFLARE.md](docs/COLLAUDO_CLOUDFLARE.md) | Guida operativa al collaudo in staging. |
| [cloudflare/README.md](cloudflare/README.md) | Procedura di staging autorizzata. |
| [AGENTS.md](AGENTS.md) · [ROADMAP.md](ROADMAP.md) · [STATUS.md](STATUS.md) | Direttive, attività e stato. |

## Risoluzione dei problemi

| Problema | Controllo |
| --- | --- |
| Account in attesa | Il Master deve approvare l'account e associare il TRNR. |
| Account attivo senza TRNR | Collegare una scheda Allenatore dalla Console Master; un Master può comunque accedere alla console. |
| Login Google non riuscito | Verificare origine JavaScript autorizzata, Client ID frontend, configurazione OAuth e account consentito. Ricompilare dopo modifiche al file `.env`. |
| Connessione al server non disponibile | Verificare HTTPS, raggiungibilità del Worker e stato dei deploy su workers.dev. |
| Risposta API non valida / HTML anziché JSON | Verificare che la richiesta raggiunga il Worker (route `/api/*`) e che la build sia pubblicata. |
| Dati non disponibili o funzione assente | Verificare che le migrazioni D1 applicate siano allineate alla versione pubblicata; non cancellare né ricreare il database. |
| Modulo o sinergia non disponibile | Verificare sblocco, configurazione, slot installati, stato del modulo e dati configurati dal Master. |
| Documento o immagine non visibile | Verificare assegnazioni di accesso, presenza dell'oggetto nel bucket R2 e permessi. |
| PWA non aggiornato | Verificare il completamento del deploy, chiudere e riaprire l'app, ricaricare il sito quando necessario. |
| Effetto di mossa o strumento non automatico | Verificare il profilo meccanico, il catalogo, i prerequisiti e le regole; risolvere manualmente con il Master se non supportato. |

Per segnalare un problema apri una [issue](https://github.com/claudio-corona/PokeLar/issues) specificando versione/commit, dispositivo, ruolo, passaggi per riprodurlo e risultato atteso. Allega soltanto screenshot e dati di prova privi di informazioni riservate.

## Stato del progetto e roadmap

Il ramo `cloudflare` è il riferimento attivo. Lo stato dei lavori in corso è in [STATUS.md](STATUS.md); le attività e le priorità in [ROADMAP.md](ROADMAP.md). La migrazione dal vecchio ambiente PHP/MariaDB è chiusa; l'ambiente precedente esiste solo per il ripristino fino a dismissione approvata separatamente.

## Crediti e diritti

- **PokéLar:** progetto amatoriale di Claudio Corona, repository `claudio-corona/PokeLar`.
- **Pokérole 3.0:** sistema di gioco di ruolo del Pokérole Project Team, sviluppato da fan per fan. Il manuale originale resta il riferimento normativo per le regole.
- **Pokémon:** franchise e proprietà intellettuali dei rispettivi titolari. PokéLar non è un prodotto ufficiale Pokémon, Nintendo, Game Freak, Creatures o The Pokémon Company, né implica una loro approvazione.
- **PokeAPI:** fonte utilizzata da strumenti di aggiornamento dei metadati biologici, non fonte sostitutiva per le regole e le statistiche Pokérole.

Al momento non è presente un file `LICENSE` nella radice del repository. La visibilità pubblica non equivale a una licenza open source. Prima di ridistribuire il codice, i dati, le immagini o una versione derivata, verificare i diritti e ottenere le autorizzazioni necessarie. L'eventuale licenza del codice dovrà essere scelta dal titolare del progetto e distinta dai diritti dei contenuti di terze parti.

---

PokéLar nasce per dare ai giocatori uno strumento che appartenga al mondo della loro avventura, e al Master più tempo da dedicare alla storia, alle scelte e alle persone attorno al tavolo.