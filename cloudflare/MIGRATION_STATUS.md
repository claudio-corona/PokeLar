# Migrazione di PokéLar su Cloudflare

Stato del codice sul branch `cloudflare` dopo il primo blocco di routing Hono. I passaggi per configurare e pubblicare lo staging sono nel [README](README.md).

## Obiettivo

Servire la PWA e le API dalla stessa origine su Cloudflare Workers. TypeScript gestisce le API, D1 conserva lo stato autorevole, Durable Objects distribuisce le notifiche mirate e R2 conserva i file privati. Il PHP rimane nel repository come implementazione di partenza e per l'esportatore offline da MariaDB. Il Worker gira senza PHP e senza delegare richieste a Cloudways.

## Hono e allineamento con main

- Hono gestisce il routing delle API. Il middleware condiviso risolve sessione e campagna, verifica la revisione del contesto e blocca le scritture sulle campagne archiviate. Luoghi, Audio, Archivio Entità e DEX hanno router separati. Gli altri gruppi di API usano ancora la funzione di dispatch esistente dietro lo stesso middleware.
- Da `main` sono stati allineati la navigazione del Pokédex personale, i cataloghi negli slot posteriori, le etichette delle schede, il vincolo di trasferimento di ACCESS e le modifiche a terminali ed entità Porygon. Le logiche PHP di questi ultimi servono da riferimento e vanno ancora portate nelle API del Worker.
- Le cartelle virtuali di Regia Audio (`413fffd`) usano la configurazione revisionata in D1. Il Worker verifica la gerarchia e i riferimenti delle tracce, che conservano gli stessi ID e file R2. I commit relativi al dump MariaDB non sono stati importati.

## Stato per fase

| Fase | Stato | Lavoro disponibile sul branch |
| --- | --- | --- |
| 1 · Borsa, Strumenti ed Effetti | Implementazione consolidata, da collaudare nello staging | Borsa, trasferimenti, strumenti tenuti, consumi con ricevuta, cure, riposi e modificatori immediati e programmati. Supporto per gli effetti su vitali, difese e Felicità, con aggiornamento mirato delle borse. Ultimo blocco consolidato in `2e1d592`. |
| 2 · Luoghi e Moduli | In corso | Lettura dell'Archivio Luoghi e di Regia Luoghi, posizione fisica del PG, immagini protette, storico MAP, movimento e richieste Master, accessi tra luoghi autorizzati, squadra e comandi Pokémon, token visibili, POI e stato pubblico delle entità. |
| 3 · Combattimenti | Motore operativo da migrare | Le regole di campagna sono persistite e l'audio usa i riferimenti agli incontri importati. Restano da portare la risoluzione degli incontri, i tiri, le reazioni, il danno, gli effetti e il registro, con le regole opzionali esistenti. |
| 4 · Amministrazione e passaggio | Da completare | Esistono già sessioni, appartenenze, alcune operazioni Master e la procedura di staging. Restano il completamento delle API amministrative, la verifica dei dati e dei media, il collaudo dei flussi e la preparazione del passaggio dalla produzione attuale. |

Le basi già presenti includono autenticazione Google per account attivi, COM, ARCHIVE e NOTE, alcune funzioni DEX, Regia Audio e configurazione dei moduli. Il Durable Object `CampaignRoom` distribuisce avvisi ai client interessati. Luoghi usa ancora l'aggiornamento periodico delle viste.

## Punto raggiunto in Luoghi e Moduli

- **Mappe e MAP** · Le planimetrie giocatore vengono servite da R2 dopo i controlli di accesso del Worker. Il Worker applica l'oscuramento ai pixel e ricontrolla i permessi anche nello storico MAP.
- **Movimento e Regia** · Il Master può scegliere movimento libero, su richiesta o bloccato per il gruppo o per un singolo PG. Il server ricontrolla posizione e autorizzazioni prima di approvare una richiesta.
- **Accessi e porte** · I passaggi verificano direzione, livello ACCESS e permessi sulla destinazione. Gli accessi controllati da porte usano lo stato dell'entità importata. Un passaggio in attesa viene annullato se la porta risulta chiusa alla conferma.
- **Squadra** · I Pokémon in modalità Segui si spostano insieme al PG. SILPH Explorer legge la squadra e invia gli ordini di rilascio, richiamo, Segui, Resta e Vai attraverso le API del Worker.
- **Visibilità** · La vista giocatore filtra token e punti di interesse e mostra lo stato pubblico delle entità. Il Worker applica i limiti delle aree oscurate e l'anonimato previsto per i token.

**Archivio Entità Master** · I modelli e le istanze si leggono da D1. L'editor esistente salva lo stato corrente e iniziale delle istanze e permette di associare o scollegare una porta da un varco. Le modifiche aggiornano la proiezione Luoghi, verificano la revisione e sono registrate nel log amministrativo. Restano da migrare la creazione, modifica della configurazione, ricollocazione ed eliminazione, oltre alle azioni operative di terminali, macchinari e contenitori.

**DEX in Luoghi** · Il PokéLar può scansionare i Pokémon identificati e visibili nella scena fisica. Il Worker verifica batteria, equipaggiamento e stato della scena prima di registrare la scansione nel Pokédex. I dati restituiti dipendono dal livello DEX e il valore dei PS attuali richiede MED. Finché gli incontri sono importati, in presenza di una lotta attiva o sospesa la scansione blocca anche i bersagli senza un allenatore D1 associato.

**Interazioni semplici** · ACCESS, SCAN e TRACE sono disponibili nelle configurazioni supportate, con soggetto allenatore e senza oggetti richiesti. Il Worker ricontrolla scena, batteria, modulo e revisioni all’invio e alla conferma Master. La coda Master gestisce approvazione, rifiuto, annullamento ed effetti sugli stati delle entità in una sola transazione. Le prove supportate senza componenti usano le skill effettive dell’allenatore per SCAN, TRACE e REPAIR. ACCESS usa il pool configurato. La riserva è condivisa con la logica della scheda e include i modificatori applicabili. Il Worker gestisce tiri digitali, dadi fisici e successi dichiarati, registra il risultato e scala l’eventuale Volontà una sola volta. Le risposte pubbliche dei moduli dipendono dai successi ottenuti e dalla decisione del Master. Restano da migrare i terminali, i comandi dei macchinari, i minigiochi e i componenti riservati.

**PORYGON in Luoghi** · Le azioni semplici supportate e le prove delle entità possono usare un Porygon ospitato nel PokéLar. Le prove mostrano le opzioni della squadra attiva, calcolano attributo, skill e bonus del Pokémon scelto e scalano l’eventuale Volontà dalla sua scheda. Il server ricontrolla proprietà e presenza nel PokéLar all’invio e alla conferma Master. Restano aperte anche la scoperta delle destinazioni, SILPH LIVE e l'integrazione degli aggiornamenti Luoghi con la sincronizzazione centralizzata.

**Profili dei terminali** · L’editor Master legge e salva temi, modalità di accesso, risposte e regole dei documenti ARCHIVE in D1. I salvataggi verificano la revisione e le risposte rimangono in forma di verificatore privato. L’importatore conserva le configurazioni e i verificatori preesistenti. L’accesso base semplice passa dalla coda Master e verifica le risposte configurate, comprese quelle importate. Dopo l’approvazione, i giocatori presenti possono consultare i documenti autorizzati e acquisirli in ARCHIVE senza una seconda approvazione. I file R2 e le rivelazioni a tempo rispettano la revisione del terminale e la presenza del PG. I protocolli NERO e PORYGON semplici o a prova condividono la stessa schermata e la coda Master. Gli accessi ottenuti con quei protocolli richiedono che il modulo NERO resti attivo ed equipaggiato o che PORYGON resti ospitato. L’accesso tramite oggetto riserva un’unità ordinaria in Borsa. Il Master può restituirla o consumarla se lo strumento è consumabile. Restano da migrare i componenti dei macchinari e gli altri minigiochi. Per i documenti si possono configurare i minigiochi già migrati. Le sequenze importate di altro tipo si possono conservare o rimuovere.

**Minigiochi delle entità** · Decodifica cifrata, Sequenza di memoria, Mastermind, Ricostruzione dati, Sincronizzazione frequenze, Ricomposizione genetica e Bilanciamento flussi funzionano nelle interazioni e nei protocolli supportati. Il Worker conserva versione, tentativi e tempo residuo, verifica le risposte e presenta l’esito alla regia. La Decodifica varia lo spostamento tra tentativi consecutivi. I comandi Master supportati comprendono tempo, suggerimenti, messaggi, ripristino ed esito forzato. Il terminale usa gli stessi minigiochi per proteggere singoli documenti. Il successo autorizza lettura e acquisizione secondo la configurazione senza una seconda decisione Master. Il risultato rimane vincolato a documento, giocatore e revisione del terminale. Gli altri minigiochi restano da migrare.

## Verifiche e staging

Le modifiche a Luoghi sono state verificate con compilazione TypeScript e controlli locali Worker/SQLite. Il controllo più recente copre anche la chiusura di una porta tra la richiesta di accesso e l'approvazione Master. L'esportatore aggiornato degli stati delle entità va verificato da una macchina con PHP e una copia MariaDB privata. Il deploy e il collaudo sulla copia reale di staging restano da verificare.

Le migrazioni Luoghi ed Entità vanno da `0024` a `0039`. La migrazione `0032` aggiunge l’archivio Entità, popolato dall’esportatore anche attraverso l’importazione incrementale dello staging. La `0034` importa i profili skill delle prove e aggiunge l’identificativo del tiro alle ricevute. La `0035` aggiunge i profili dei terminali all’importazione incrementale. La `0036` registra le finestre di consultazione. La `0037` collega le richieste dei terminali alle riserve di Borsa. La `0038` registra tentativi e versioni dei minigiochi. La `0039` distingue le richieste di decifratura per documento. I dati delle mappe, dei media e degli stati delle entità dipendono da ciò che è disponibile nell'estratto sorgente. In particolare, lo snapshot deve includere le entità per risolvere gli accessi controllati dalle porte. Un push su `cloudflare` avvia il workflow di staging. La pubblicazione del Worker richiede l'avvio manuale con `publish_worker`.
