# PokéLar — Luoghi

> Documento di riferimento funzionale per le chat di progettazione e Codex.
> Versione: **1.2 — baseline aggiornata con 20 decisioni funzionali approvate**
> Data: 6 dicembre 2026
> Stato: progettazione approvata per il perimetro v1.0; integrazioni trasversali documentate; implementazione da verificare sul repository.

## 0. Come utilizzare questo documento

Questo documento stabilisce le regole della sezione **Luoghi** e i suoi confini con Entità (Terminali–Macchinari), Moduli, Sinergie e Console Master. È una specifica funzionale, non un prompt per Codex, uno schema SQL o un ordine di implementazione immediata.

Le prescrizioni contrassegnate come **APPROVATO** derivano dalla baseline Luoghi del 6 dicembre 2026. **INDIRIZZO CONDIVISO** indica una decisione trasversale esplicitata nelle altre chat. **DA DEFINIRE** indica una proposta o un dettaglio non ancora approvato. **RIMANDATO** ed **ESCLUSO** non fanno parte della prima implementazione.

La versione 1.2 incorpora le approvazioni esplicite del 6 dicembre riportate in [DECISIONI.md](DECISIONI.md), comprese le aggiunte D13 ed E17 e le modifiche E18/F19. Non autorizza ulteriori ampliamenti automatici. In caso di conflitto, una decisione esplicita più recente dell'utente prevale sulle precedenti proposte. Non trasformare esempi, possibili estensioni o questioni aperte in requisiti obbligatori.

Prima di implementare:

- verificare sempre il codice attuale del branch `main`, lo schema MariaDB e i componenti già presenti;
- riutilizzare i sistemi esistenti, soprattutto personaggi, Pokémon, inventari, identificazione in combattimento, moduli e Console Master;
- non stravolgere la Console Master e non creare sezioni duplicate;
- concordare eventuali modifiche alla specifica nella chat competente;
- non introdurre regole di gioco nuove rispetto a Pokérole senza esplicita approvazione.

## 1. Obiettivi e principi — APPROVATO

Luoghi rappresenta il mondo fisico della campagna e la posizione delle entità al suo interno. Deve supportare sia la preparazione del Master sia l'esplorazione durante la sessione.

- La funzionalità è accessibile ai giocatori anche senza il modulo MAP.
- L'esplorazione è narrativa: il Master conserva il controllo della scena e delle conseguenze.
- La planimetria è una rappresentazione del luogo, non un requisito per la sua esistenza.
- Il sistema deve essere utilizzabile anche in campagne diverse da Ambientazione demo.
- La preparazione e la gestione live devono essere separate nell'interfaccia, ma utilizzare gli stessi dati.
- Posizioni, stati, scoperte e modifiche devono persistere.
- Non trasformare PokéLar in un videogioco o in un VTT con simulazione fisica.
- Limitare il lavoro di configurazione del Master: il nome è l'unico campo obbligatorio per creare un luogo; gli altri dati possono essere completati successivamente.

### 1.1 Collocazione nell'applicazione

**Giocatore:** Luoghi è una sezione accessibile accanto alle viste Schermo Touch e Retro (3 slot). La denominazione delle voci va adattata all'interfaccia effettiva.

**Master:** l'archivio e l'editor appartengono alla preparazione della campagna. La gestione operativa dei Luoghi appartiene alla sezione dedicata alla **Sessione in corso** della Console Master. Non è un secondo editor.

L'eventuale dashboard live personalizzabile è materia della progettazione generale della Console Master, non un requisito aggiuntivo di Luoghi.

## 2. Modello concettuale — APPROVATO

Le quattro componenti funzionali della baseline sono:

| Componente | Responsabilità |
| --- | --- |
| Luogo | Identità di una posizione del mondo, descrizioni, gerarchia e contenuti. |
| Mappa | Rappresentazione grafica associata a un luogo, con elementi posizionabili. |
| Punto di interesse (POI) | Elemento interattivo o osservabile presente in un luogo. |
| Collegamento | Passaggio tra luoghi o mappe, indipendente dalla gerarchia. |

**Ambiente non è una quinta entità:** una stanza, un corridoio o un'area sono sottoluoghi. Il poligono sulla mappa è una rappresentazione di quel sottoluogo.

Le quattro componenti sono concetti funzionali, non necessariamente quattro nuove tabelle: il modello dati effettivo dovrà rispettare quanto esiste nel repository.

### 2.1 Gerarchia

Ogni luogo può contenere sottoluoghi senza una profondità prestabilita dall'applicazione. Le categorie sono personalizzabili e non impongono livelli gerarchici rigidi.

Esempio puramente illustrativo:

```text
Ambientazione demo
├── Centro operativo
│   ├── Mensa
│   └── Laboratorio B
│       ├── Sala diagnostica
│       └── Sala degenza
├── Stazione Nord
└── Tunnel T-01
```

Un luogo può avere zero, una o più mappe. Un edificio può avere una mappa per piano senza dover creare obbligatoriamente un sottoluogo per ogni piano. Se il Master desidera trattare un piano come un luogo indipendente, può farlo.

La gerarchia descrive il contenimento, non stabilisce automaticamente i percorsi o le autorizzazioni di accesso.

## 3. Preparazione campagna — APPROVATO

### 3.1 Scheda luogo

| Campo | Descrizione |
| --- | --- |
| Nome | Identificativo leggibile; unico campo obbligatorio. |
| Nome pubblico | Eventuale nome differente da mostrare ai giocatori. |
| Categoria | Edificio, regione, grotta, laboratorio, stanza, ecc. |
| Luogo padre | Facoltativo. |
| Immagine | Rappresentazione illustrativa del luogo. |
| Descrizione giocatori | Informazioni narrative pubblicabili. |
| Note Master | Appunti e informazioni riservate. |
| Visibilità iniziale | Impostazione di partenza, modificabile durante la sessione. |
| Mappe | Rappresentazioni grafiche associate. |
| Sottoluoghi | Ambienti e luoghi contenuti. |
| POI | Elementi associati al luogo. |
| Collegamenti | Accessi verso altri luoghi o mappe. |

Non rendere obbligatoria la presenza di mappe, sottoluoghi o POI.

### 3.2 Editor delle mappe

Per la prima versione l'editor serve a importare immagini e sovrapporre elementi funzionali, non a disegnare edifici da zero.

Funzioni approvate:

- caricare planimetrie e altre mappe;
- associare più mappe a un luogo, ad esempio un'immagine per piano;
- navigare e ingrandire la mappa;
- delimitare ambienti con poligoni e associarli a sottoluoghi;
- posizionare POI e collegamenti;
- conservare coordinate relative all'immagine, indipendenti dalla risoluzione e dallo zoom.

Le posizioni dei personaggi e lo stato corrente della scena vengono gestiti dalla Sessione in corso. L'editor non deve modificare accidentalmente la scena live durante il normale utilizzo.

### 3.3 Luoghi senza mappa

Devono funzionare con descrizione narrativa, elenco dei contenuti visibili e accessi disponibili. La posizione di un personaggio può essere rappresentata anche senza coordinate grafiche.

## 4. Entità presenti nei luoghi — APPROVATO / INDIRIZZO CONDIVISO

### 4.1 Principio di integrazione

**PokéLar deve essere un'unica applicazione.** La chat Terminali–Macchinari ha stabilito l'indirizzo di integrare il meglio di Terminale-Silph in PokéLar, con MariaDB per i dati strutturati delle entità e la Console Master come regia. Non creare un'applicazione parallela per i terminali.

Il termine **Entità** è il nome di lavoro della sezione proposta per gli elementi interattivi. La struttura interna di quella sezione non è ancora approvata in questo documento.

Luoghi deve poter ospitare e rappresentare entità già esistenti e future, senza duplicare le relative schede, stati o contenuti.

### 4.2 Elementi del mondo

| Famiglia | Esempi | Responsabilità di Luoghi |
| --- | --- | --- |
| Personaggi | PG, PNG | Posizione, presenza, visibilità, rappresentazione e identificazione. |
| Pokémon | Squadra, Pokémon selvatici o di PNG | Posizione, presenza, visibilità, identificazione e comandi di esplorazione per i Pokémon del PG. |
| Oggetti e documenti | Strumenti, documenti, reperti | Posizionamento e collegamento all'entità o al contenuto esistente. |
| Entità interattive | Terminali, macchinari, circuiti | Posizionamento, visibilità, riferimento allo stato e accesso alle interazioni. |
| Accessi | Porte, ascensori, tunnel | Collegamento tra posizioni; eventuale riferimento a un'entità interattiva che controlla il passaggio. |
| POI generici | Tracce, segnali, anomalie, rumori | Elementi osservabili o interagibili gestiti dal Master. |

La lista rappresenta le famiglie emerse nelle conversazioni, non obbliga a creare nuove tabelle o a implementare subito tutti i tipi di interazione.

### 4.3 Confine tra POI ed Entità

Il POI è il modo in cui un elemento del mondo viene presentato e reso accessibile all'interno di Luoghi. Un POI può essere autonomo oppure riferirsi a un'entità già gestita altrove.

Esempio: un terminale Silph collocato in un laboratorio non deve essere ricreato come un secondo terminale nell'editor delle mappe. Il POI rimanda al terminale effettivo. Il relativo stato, le autorizzazioni e i contenuti devono avere una sola fonte di verità.

Lo stesso vale per un generatore, un circuito, un documento, un oggetto o un Pokémon. Per un'entità collegata, Luoghi non conserva una seconda copia indipendente dello stato funzionale.

**DA DEFINIRE:** l'implementazione precisa del rapporto POI–Entità (riferimento o modello condiviso) va concordata con la chat Entità dopo avere verificato il codice. Questo documento prescrive il comportamento, non la soluzione SQL.

### 4.4 Catalogo delle entità interattive — DA DEFINIRE

Nella chat Terminali–Macchinari sono stati proposti questi tipi: terminale, macchinario, circuito, porta, contenitore, apparecchiatura medica, sistema di comunicazione, reperto, sistema di sicurezza, entità generica.

Sono state proposte anche interazioni semplici, narrative, autenticazione, utilizzo di oggetti, moduli e sinergie, prove, minigiochi, operazioni sui macchinari, autorizzazioni e sequenze. Requisiti alternativi, dipendenze tra entità e conseguenze concatenate sono ulteriori temi di progettazione.

Questi elementi non sono tutti requisiti approvati della prima versione di Luoghi. La chat Entità deve stabilirne perimetro, configurazione, modalità di risoluzione e ordine di sviluppo. Luoghi deve evitare di introdurre un motore concorrente per queste interazioni.

## 5. Punti di interesse — APPROVATO

Ogni POI può avere:

- nome, tipologia e icona;
- descrizione pubblica e note riservate al Master;
- luogo di appartenenza, eventuale mappa e coordinate facoltative;
- visibilità configurabile;
- stato modificabile e persistente, oppure riferimento allo stato dell'entità collegata;
- eventuale collegamento a oggetti, documenti o altre entità esistenti.

Azioni base: **Esamina**, **Interagisci**, **Utilizza modulo compatibile**. La disponibilità dipende dall'elemento e dalle funzionalità già autorizzate. La risoluzione resta al Master o al sistema competente.

Non imporre l'utilizzo di un modulo per ogni interazione narrativa. Non aggiungere una seconda gestione delle risposte dei moduli dentro Luoghi.

Un POI può essere nascosto, rivelato o modificato durante la sessione. Esempio: una cassa svuotata resta vuota; un generatore riparato conserva il nuovo stato. Gli oggetti eventualmente trasferiti devono utilizzare gli inventari esistenti, evitando duplicazioni; qualsiasi raccolta richiede sempre l’autorizzazione specifica del Master (E18).

## 6. Collegamenti e accessi — APPROVATO

Supportare porte, scale, ascensori, tunnel, percorsi e passaggi segreti.

Un collegamento definisce:

- luogo o mappa di partenza e di destinazione;
- posizione di accesso sulla mappa e punto di arrivo, quando applicabili;
- direzione unidirezionale o bidirezionale;
- disponibilità o blocco;
- visibilità (può essere nascosto);
- eventuali requisiti di accesso.

Visibilità e accessibilità sono distinte: un accesso conosciuto può essere bloccato. Un collegamento nascosto non deve rivelare la destinazione al giocatore.

Il giocatore può richiedere un trasferimento usando un accesso visibile. Il Master autorizza il trasferimento quando richiesto e può spostare direttamente i personaggi. Un accesso libero con PG in modalità libera consente il passaggio autonomo; il blocco PG prevale sempre sulle impostazioni dell’accesso (A4). Non dedurre automaticamente che un movimento libero sulla mappa autorizzi l'ingresso in un altro luogo.

Se una porta è anche un'entità interattiva, il suo stato non deve essere mantenuto in due copie indipendenti. La modalità concreta di controllo di porte, circuiti e macchinari sarà definita nella chat Entità.

## 7. Console Master: Sessione in corso — APPROVATO

La gestione live è indispensabile. Deve stare in una sezione apposita della Console Master per la sessione in corso e non nell'editor di preparazione.

Il Master deve poter:

- consultare mappe e luoghi, anche diversi da quello occupato dal party;
- conoscere la posizione di tutti i PG, anche con party diviso;
- spostare uno o più PG e trasferirli tra luoghi o mappe;
- inserire, spostare e rimuovere dalla scena PNG e Pokémon, senza cancellare le loro schede;
- controllare la visibilità dei personaggi e l'identificazione di PNG e Pokémon;
- rivelare o oscurare manualmente ambienti e POI;
- modificare lo stato dei POI tramite le funzionalità competenti;
- approvare esplicitamente ogni raccolta di oggetti;
- avviare un combattimento selezionando PG/PNG/Pokémon già presenti nel luogo, riusando le schede esistenti (D13);
- approvare richieste di movimento e trasferimento;
- intervenire sugli ordini impartiti ai Pokémon;
- visualizzare la mappa dal punto di vista di un singolo giocatore.

Cambiare il luogo che il Master sta osservando non modifica la posizione del party. Analogamente, consultare una mappa non equivale a trasferire un personaggio.

### 7.1 Posizione delle entità

La posizione deve poter essere espressa mediante un luogo o sottoluogo e, quando disponibile, una mappa con coordinate relative. I livelli di precisione grafica sono facoltativi.

La posizione ha una sola fonte di verità. Le viste della mappa, del party e delle schede devono riferirsi allo stesso dato. Le modifiche live devono riflettersi nelle viste autorizzate dei giocatori; l'eventuale tecnologia di sincronizzazione va scelta dopo verifica del codice esistente.

### 7.2 Modalità di movimento

| Modalità | Comportamento |
| --- | --- |
| Libero | Il PG si sposta autonomamente sulla mappa. |
| Su richiesta | Il PG indica la destinazione; il Master approva lo spostamento. |
| Bloccato | Soltanto il Master può spostare il PG. |

L'impostazione è applicabile all'intero party o individualmente. Il Master conserva la possibilità di spostare i personaggi direttamente.

**APPROVATO (A1–A5):** i comandi di gruppo sovrascrivono gli override individuali di movimento; tutti i comandi Pokémon seguono la modalità del PG. Richieste obsolete annullate. Accessi libero/su richiesta/bloccato, con prevalenza del blocco PG. Nessuna collisione o pathfinding.

## 8. Interfaccia giocatore — APPROVATO

La planimetria occupa tutto lo spazio utile. Il menu è inferiore o laterale a seconda del dispositivo. L'interfaccia deve lasciare la mappa come elemento principale.

Azioni disponibili:

| Azione | Risultato |
| --- | --- |
| Click/tap su un punto libero | Movimento del proprio PG, secondo le autorizzazioni del Master. |
| Click/tap dopo il comando «Vai lì!» | Selezione della destinazione del Pokémon. |
| Click/tap su una presenza | Mostra solo le informazioni conosciute/autorizzate. |
| Click/tap su un POI | Mostra descrizione e interazioni disponibili. |
| Click/tap su un accesso | Richiesta di passaggio verso un altro luogo o mappa. |
| Trascinamento | Sposta l'inquadratura, non il personaggio. |
| Pinch/rotella | Zoom. |
| Centra sul personaggio | Riporta la vista alla propria posizione. |

Il giocatore può consultare la squadra e la descrizione del luogo corrente. Luoghi mostra la planimetria del contesto fisico corrente anche senza MAP; le planimetrie precedenti conosciute sono consultabili tramite il modulo MAP, non ARCHIVE (F19). La consultazione MAP non sposta il PG e non mostra presenze live remote. Deve essere evidente quando il movimento è bloccato.

Il giocatore muove il proprio PG, non gli altri membri del party. Il Master può controllare tutti i personaggi. Non implementare collisioni, calcolo dei percorsi, velocità o movimento a turni.

## 9. Squadra Pokémon — APPROVATO

Dal menu della schermata Luoghi il giocatore può visualizzare la propria squadra, utilizzando gli avatar e i dati delle schede già esistenti.

| Comando | Comportamento |
| --- | --- |
| Esci dalla Pokéball! | Il Pokémon compare accanto all'allenatore e lo segue automaticamente (C10). |
| Rientra! | Il Pokémon torna nella Pokéball, se possibile. |
| Seguimi! | Il Pokémon segue automaticamente l'allenatore. |
| Resta qui! | Il Pokémon rimane nella posizione attuale. |
| Vai lì! | Il giocatore seleziona sulla mappa una destinazione; una volta raggiunta, il Pokémon rimane lì fino a un nuovo ordine. |

Un Pokémon nella Pokéball non compare fisicamente sulla mappa. Un Pokémon al seguito si sposta con l'allenatore; uno posizionato autonomamente mantiene la propria posizione. Il Master può intervenire in ogni caso, ad esempio quando un Pokémon non può o non vuole obbedire.

Non introdurre automaticamente prove, distanza massima di richiamo o nuove regole di obbedienza: applicare il regolamento e le decisioni del Master. La gestione della squadra in Luoghi non deve duplicare la scheda Pokémon né il sistema di combattimento.

## 10. Visibilità e identificazione — APPROVATO

Separare la realtà nota al Master da ciò che ciascun PG conosce o può vedere.

Riutilizzare, dove possibile, la logica di identificazione già utilizzata nei combattimenti, verificandone prima l'implementazione.

| Stato | Vista del giocatore |
| --- | --- |
| Nascosto | Nessuna presenza mostrata. |
| Sconosciuto | Presenza visibile, identità non rivelata; rappresentazione anonima. |
| Identificato | Nome e avatar autorizzati visibili. |

Lo stato sconosciuto può essere rappresentato come Pokémon sconosciuto, persona sconosciuta o presenza di natura sconosciuta, secondo le informazioni che il Master ha scelto di rivelare.

- Visibilità e identificazione sono configurabili individualmente; il Master può condividere con tutto il party.
- La stessa entità può essere identificata da un PG e sconosciuta a un altro.
- Il fog of war è manuale: il Master rivela o oscura le aree.
- La visibilità di un ambiente non implica automaticamente che ogni entità in esso sia identificata o visibile.
- Le note riservate, identità non rivelate e informazioni nascoste non devono essere trasmesse al client non autorizzato.

La sicurezza deve essere applicata lato server, non soltanto attraverso CSS, icone anonime o oscuramento visivo. Le immagini delle mappe possono contenere segreti: il meccanismo tecnico di pubblicazione dovrà evitare che il giocatore possa recuperare contenuti non autorizzati dalla mappa originale. Questo è un vincolo di riservatezza, non una richiesta di illuminazione dinamica.

**APPROVATO (B6–B9, C12):** mappa iniziale completa/parziale/nascosta. Una stanza esplorata resta conosciuta salvo nuovo oscuramento del Master. L’ingresso effettivo autorizzato del PG rivela automaticamente la stanza, non i contenuti nascosti. Un’identità già riconosciuta resta nota al singolo PG anche tra luoghi, salvo mascheramento Master. La presenza di un Pokémon in una stanza non concede automaticamente visione al PG. Nessun livello avanzato di conoscenza.

## 11. Integrazione con Moduli e Sinergie — APPROVATO / INDIRIZZO CONDIVISO

La chat dedicata ai Moduli e alle Sinergie deve definire le loro capacità, il rilevamento, l'analisi e le risposte. La chat Luoghi definisce il contesto fisico condiviso. Le informazioni non devono essere reinserite manualmente per ogni modulo o sinergia.

Flusso concettuale:

```text
Luoghi / posizioni / entità / stati
                 │
                 ▼
      Contesto condiviso del mondo
                 │
                 ▼
        Moduli e sinergie esistenti
                 │
                 ▼
 Risultati, informazioni e interazioni autorizzate
```

I POI possono diventare bersagli dei moduli; il modulo consulta il contesto e restituisce soltanto i risultati consentiti. Se un'operazione autorizzata modifica un'entità, la modifica deve riflettersi nella sua fonte di verità e quindi in Luoghi.

Esempi di integrazione, non specifiche approvate delle singole sinergie:

| Modulo | Possibile utilizzo del contesto Luoghi |
| --- | --- |
| MAP | Mappe e informazioni geografiche, distinte dall'esplorazione fisica. |
| RADAR | Presenze rilevabili. |
| SONAR | Informazioni spaziali e cavità. |
| SCAN | Analisi di oggetti o entità. |
| REPAIR | Interazioni di riparazione con macchinari. |
| DEX / MED | Informazioni su Pokémon o soggetti biologici. |
| TRACE / CAMERA | Tracce o immagini associate al contesto. |

Il modulo MAP e le relative otto sinergie non vengono definiti qui. Non creare risposte parallele nella sezione Luoghi e non rendere il modulo MAP obbligatorio per muoversi sulla planimetria.

Nella chat Moduli sono state proposte funzioni riutilizzabili come `worldGetContext`, `moduleGetCapabilities`, `moduleDetectEntities`, `moduleCanAnalyze`, `moduleResolveAnalysis`, `synergyGetAvailable`, `synergyResolveAnalysis`, `moduleSaveDiscovery`, `moduleGetKnownData` e `moduleGetInteractions`. Sono nomi di lavoro, **non API approvate né funzioni verificate nel codice**. La chat competente deve stabilire i contratti effettivi, evitando duplicazioni.

## 12. Responsabilità e confini tra le chat

| Chat / area | Responsabilità primaria | Non deve duplicare |
| --- | --- | --- |
| Codex Luoghi | Luoghi, mappe, ambienti, editor, posizioni, visibilità, rappresentazione POI, accessi e gestione live. | Schede, inventari, logica interna dei terminali e risoluzione dei moduli. |
| Terminali–Macchinari / Entità | Progettazione delle entità interattive, stati funzionali, interazioni, terminali e macchinari. | Posizioni e mappe, motore parallelo dei moduli. |
| Moduli e Sinergie | Capacità, rilevamenti, analisi, risposte, integrazione con entità e contesto. | Archivio dei luoghi o configurazioni ripetute per ogni sinergia. |
| Console Master | Organizzazione complessiva della console e della Sessione in corso. | Un secondo editor dei luoghi o un secondo sistema di gestione delle presenze. |
| Codex: Ordine e Prompt | Roadmap generale, dipendenze, priorità, preparazione dei prompt quando autorizzata. | Decisioni funzionali già approvate nelle chat tematiche. |

Non implementare un sistema Entità incompatibile prima di avere definito il fondamento di Luoghi. Le chat devono poter lavorare sullo stesso modello concettuale; la sequenza finale di sviluppo viene coordinata nella chat Ordine e Prompt.

## 13. Roadmap di Luoghi — proposta di sequenza, da coordinare

Le funzionalità della baseline sono approvate. L'ordine seguente è una proposta di suddivisione tecnica, non un'autorizzazione all'esecuzione o una stima dei tempi.

| Fase | Obiettivo | Dipendenze / esito verificabile |
| --- | --- | --- |
| 0 | Ricognizione del branch `main` | Individuare sistemi già disponibili, schema MariaDB, UI, autorizzazioni e contratti da riutilizzare. |
| 1 | Archivio Luoghi | Creazione, modifica, gerarchia, descrizioni, luoghi senza mappe. |
| 2 | Mappe ed editor essenziale | Importazione, più mappe, zoom, coordinate relative, poligoni, POI e accessi. |
| 3 | Posizione e gestione live | Posizionamento PG/PNG/Pokémon, party diviso, controllo Master, salvataggio. |
| 4 | Vista giocatore e riservatezza | Planimetria a tutto schermo, menu, fog of war, identificazione e autorizzazioni individuali. |
| 5 | Movimento e squadra Pokémon | Click/tap, tre modalità di movimento, cinque comandi Pokémon. |
| 6 | Accessi e interazioni base | Trasferimenti, POI, stati persistenti, interazioni narrative. |
| 7 | Integrazione Entità e Moduli | Riutilizzo dei sistemi esistenti; estensioni solo secondo le specifiche approvate nelle chat competenti. |
| 8 | Verifica complessiva | Test delle funzioni approvate, persistenza, riservatezza e assenza di regressioni. |

Le autorizzazioni lato server devono essere previste sin dalle prime fasi, non aggiunte soltanto dopo la UI. Le fasi possono essere riordinate se il codice già presente lo richiede, senza cambiare unilateralmente il perimetro funzionale.

## 14. Criteri di verifica funzionale

Questi scenari derivano dalle funzionalità approvate e servono a verificare il risultato; non rappresentano nuove feature.

- [ ] Creare un luogo con il solo nome e utilizzarlo senza planimetria.
- [ ] Creare una gerarchia con più livelli e un luogo con più mappe.
- [ ] Caricare una mappa, delimitare una stanza e associare un POI a un sottoluogo.
- [ ] Verificare che gli elementi posizionati mantengano le coordinate durante zoom e cambio risoluzione.
- [ ] Dividere il party tra due luoghi e consultare una mappa come Master senza spostare i PG.
- [ ] Verificare le tre modalità di movimento, anche per un singolo PG.
- [ ] Usare tutti e cinque i comandi Pokémon, verificando posizione e presenza nella Pokéball.
- [ ] Rivelare un PNG o Pokémon anonimo, identificarlo solo per un PG e verificare che gli altri non ricevano la sua identità.
- [ ] Nascondere un ambiente, un POI e un passaggio senza esporre dati riservati.
- [ ] Trasferire un PG tramite un accesso, controllando autorizzazione, direzione e destinazione.
- [ ] Modificare lo stato di un POI o entità collegata e verificare la persistenza dopo ricarica o ritorno nel luogo.
- [ ] Utilizzare un POI con un modulo già compatibile senza ricreare le sue informazioni o le risposte del modulo.
- [ ] Verificare che la funzione Luoghi sia accessibile senza MAP.
- [ ] Verificare che le modifiche non compromettano i sistemi di PokéLar già esistenti.

## 15. Fuori perimetro della prima versione

| Funzionalità | Stato |
| --- | --- |
| Editor di disegno di planimetrie da zero | RIMANDATO |
| Versioni temporali dei luoghi | RIMANDATO |
| Segnalibri personali e condivisi | RIMANDATO |
| Automazioni degli eventi | RIMANDATO |
| Dipendenze automatiche tra macchinari | RIMANDATO per Luoghi; da progettare nella chat Entità se richieste. |
| Ereditarietà delle proprietà ambientali | RIMANDATO |
| Gestione avanzata di risorse e servizi | RIMANDATO |
| Livelli avanzati di conoscenza | RIMANDATO |
| Collisioni con muri e ostacoli | ESCLUSO |
| Calcolo automatico dei percorsi | ESCLUSO |
| Movimento a turni | ESCLUSO |
| Illuminazione dinamica | ESCLUSO |
| Simulazione ambientale | ESCLUSO |

Le proposte più vecchie riguardanti editor completo, livelli ambientali e automazioni non prevalgono sulla successiva approvazione del perimetro ridotto.

## 16. Decisioni ancora aperte

Non sono ostacoli alla definizione concettuale di Luoghi, ma vanno risolte prima di implementare le rispettive parti.

| Questione | Chat competente |
| --- | --- |
| Verifica del modello dati e del codice effettivo | Codex Luoghi / Ordine e Prompt |
| Contratto di collegamento POI–Entità e stato condiviso | Luoghi + Entità |
| Tipi definitivi delle entità e risoluzione delle loro interazioni | Terminali–Macchinari / Entità |
| Contratti riutilizzabili per moduli, bersagli, analisi e sinergie | Moduli e Sinergie + Luoghi |
| Dettaglio delle sinergie MAP | Moduli e Sinergie |
| Contratto tecnico delle autorizzazioni, richieste e raccolta Master (regole funzionali approvate) | Luoghi + Inventari |
| Inserimento preciso della sezione live nella console esistente | Console Master + Luoghi |
| Ordine generale dei lavori e prompt per Codex | Codex: Ordine e Prompt |

## 17. Provenienza delle decisioni e limiti della verifica

- Chat Luoghi del 5–6 dicembre 2026: baseline v1.0 integralmente disponibile nella conversazione corrente e approvata dall'utente il 6 dicembre. Include la riduzione del perimetro, la gestione live separata, l'interfaccia giocatore, i comandi Pokémon e l'identificazione anonima.
- Conversazione PokéLar del 1 dicembre: decisioni recuperate sulla collocazione della vista esplorazione, il movimento controllato dal Master, i trasferimenti, gli avatar Pokémon e la visibilità narrativa.
- Chat Terminali–Macchinari / Entità del 6 dicembre: recuperati l'indirizzo dell'applicazione unica, l'integrazione di Terminale-Silph, MariaDB e le proposte sulle entità interattive. Il nome Entità e il relativo catalogo non sono trattati come specifica definitiva.
- Chat Moduli e Sinergie del 6 dicembre: recuperata la separazione dei compiti tra Luoghi e Moduli, la necessità di riuso dei dati e le proposte di funzioni condivise.
- Chat Console Master e Codex: Ordine e Prompt del 6 dicembre: recuperati il vincolo di verifica del branch `main`, la non duplicazione dei sistemi, la regia delle dipendenze e il divieto di preparare prompt prematuramente.

Le altre conversazioni sono state recuperate tramite estratti pertinenti: non è stato possibile verificarne integralmente ogni messaggio. Per questo gli elementi non esplicitamente confermati sono segnalati come proposte o questioni aperte. L’audit successivo ha verificato staticamente il repository al commit documentato in AUDIT.md, non il database di produzione. Non è stato modificato codice.

## 18. Registro delle revisioni

| Versione | Data | Modifica |
| --- | --- | --- |
| 1.0 | 2026-12-06 | Baseline funzionale Luoghi approvata nella chat dedicata. |
| 1.1 | 2026-12-06 | Consolidamento Markdown: confini con Entità, Moduli e Console Master, roadmap proposta, criteri di verifica e questioni aperte. Nessuna nuova funzionalità approvata automaticamente. |
| 1.2 | 2026-12-06 | Approvazione A1–F20; aggiunte D13/E17, raccolta sempre Master E18 e consultazione precedente MAP F19. |

Per le revisioni successive, registrare ogni decisione come **aggiunta**, **modifica** o **eliminazione** rispetto alla baseline. Aggiornare questo documento dopo l'approvazione dell'utente. Non generare prompt per Codex né avviare l'implementazione fino alla richiesta esplicita.

## 19. Regole aggiuntive approvate nella revisione 1.2

- C11/F20: setup iniziale a cura del Master; un Pokémon lasciato altrove resta lì, richiamo e nuovi ordini a distanza richiedono Master.
- D13–D15: avvio battaglia da presenze; sospensione esplorazione dei partecipanti soltanto; fine battaglia secondo gli esiti elencati in DECISIONI.md.
- E16: accesso PokéLar a terminale a distanza nella stessa stanza; nessuna gittata metrica, restano le autorizzazioni. E17: un Pokémon proprio presente può essere soggetto di un’interazione, risolta dal Master/Entità.
- E18: qualsiasi raccolta di oggetti necessita di approvazione Master specifica prima del trasferimento in Borsa, anche per loot legacy.
- F19: consultazione di planimetrie precedenti tramite MAP, non ARCHIVE.

Registro completo: [DECISIONI.md](DECISIONI.md).
