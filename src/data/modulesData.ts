export interface ModuleInfo {
  id: string;
  name: string;
  shortCode: string;
  category: 'Esplorazione' | 'Investigazione' | 'Supporto' | 'Anomalo';
  color: string;
  accentHex: string;
  iconName: string;
  summary: string;
  description: string;
  canDo: string[];
  cannotDo: string[];
  exampleOutput: string;
  diceActionName: string;
  testPrompt: string;
  isAnomalous?: boolean;
}

export interface BaseModuleInfo {
  id: string;
  name: string;
  description: string;
  canDo: string[];
  cannotDo: string[];
  iconName: string;
}

export interface SynergyPair {
  modA: string;
  modB: string;
  name: string;
  effect: string;
  isSpecial?: boolean;
}

// Moduli interni base preinstallati nel PokéLar
export const BASE_MODULES: BaseModuleInfo[] = [
  {
    id: 'ACCESS',
    name: 'Modulo ACCESS',
    description: 'Gestisce le autorizzazioni del PokéLar.',
    canDo: [
      'Verificare il livello di autorizzazione del dispositivo',
      'Comunicare con porte, terminali e sistemi compatibili',
      'Utilizzare credenziali già riconosciute dal dispositivo',
      'Registrare l\'identità dell\'utilizzatore quando richiesto'
    ],
    cannotDo: [
      'Non permette di hackerare un sistema o superare un\'autorizzazione che non possiede'
    ],
    iconName: 'KeyRound'
  },
  {
    id: 'STATUS',
    name: 'Modulo STATUS',
    description: 'Mostra lo stato del PokéLar, delle sue funzioni e dei Pokémon del proprietario.',
    canDo: [
      'Controllare batteria e alimentazione',
      'Verificare i moduli installati nei 3 slot',
      'Rilevare eventuali malfunzionamenti del PokéLar',
      'Mostrare notifiche e avvisi del sistema',
      'Monitorare lo stato dei Pokémon del proprietario (PS, Fame, Felicità)',
      'Consultare la Borsa e gli oggetti tenuti dal giocatore (Foglio TRNR AY4:BO12)',
      'Visualizzare informazioni di stato già acquisite'
    ],
    cannotDo: [
      'Non è un modulo diagnostico universale: non analizza automaticamente persone o macchinari estranei'
    ],
    iconName: 'Activity'
  },
  {
    id: 'COM',
    name: 'Modulo COM',
    description: 'Gestisce le comunicazioni sul campo Silph.',
    canDo: [
      'Comunicare con altri PokéLar nelle vicinanze',
      'Ricevere e inviare messaggi di testo e dati',
      'Collegarsi ai sistemi di comunicazione compatibili',
      'Ricevere comunicazioni dalla base o dalle stazioni'
    ],
    cannotDo: [
      'Non permette automaticamente di intercettare comunicazioni protette o criptate'
    ],
    iconName: 'Radio'
  },
  {
    id: 'ARCHIVE',
    name: 'Modulo ARCHIVE',
    description: 'Gestisce la memoria interna del PokéLar.',
    canDo: [
      'Salvare dati e record operativi',
      'Conservare scansioni, informazioni e documenti acquisiti',
      'Consultare informazioni già registrate',
      'Organizzare i dati raccolti durante l\'esplorazione'
    ],
    cannotDo: [
      'Non interpreta automaticamente i dati: conserva e permette di consultarli'
    ],
    iconName: 'Database'
  },
  {
    id: 'INTERFACE',
    name: 'Modulo INTERFACE',
    description: 'È il sistema operativo principale del PokéLar Silph.',
    canDo: [
      'Visualizzazione delle informazioni grafiche su display touch',
      'Gestione logica dei 3 moduli installati',
      'Selezione e avvio delle funzioni operative',
      'Memoria e registrazione delle attività di ricognizione',
      'Interazione con terminali e docking station compatibili'
    ],
    cannotDo: [
      'La CAMERA non fa parte dell\'interfaccia: è un modulo hardware separato'
    ],
    iconName: 'Cpu'
  }
];

// Tutti i moduli installabili nei 3 slot
export const INSTALLABLE_MODULES: ModuleInfo[] = [
  // Esplorazione
  {
    id: 'SCAN',
    name: 'Modulo SCAN',
    shortCode: 'SCN',
    category: 'Esplorazione',
    color: 'emerald',
    accentHex: '#10b981',
    iconName: 'ScanLine',
    summary: 'Analizza l\'ambiente, materiali, temperature ed emissioni circostanti.',
    description: 'Analizza l\'ambiente e gli oggetti presenti nelle vicinanze. È il modulo deputato a studiare ciò che è presente.',
    canDo: [
      'Rilevare composizione chimico-fisica',
      'Misurare livelli di energia e fluttuazioni',
      'Registrare temperatura e anomalie termiche',
      'Rilevare radiazioni e alterazioni anomale',
      'Identificare caratteristiche fisiche o ambientali'
    ],
    cannotDo: [
      'Non identifica automaticamente un Pokémon',
      'Non ricostruisce eventi passati',
      'Non ripara ciò che analizza'
    ],
    exampleOutput: 'SCAN AMBIENTALE\\nArea acquisita: 37%\\nPorte: 3 | Terminali: 2\\nFonti energetiche: 1\\nAlterazioni: No | Interferenze: Sì\\nDati parziali acquisiti.',
    diceActionName: 'Scansione Ambientale & Spettrometria',
    testPrompt: 'Effettua una scansione spettrografica dell\'area circostante per individuare fonti energetiche e varchi.'
  },
  {
    id: 'MAP',
    name: 'Modulo MAP',
    shortCode: 'MAP',
    category: 'Esplorazione',
    color: 'cyan',
    accentHex: '#06b6d4',
    iconName: 'Map',
    summary: 'Elabora e rappresenta informazioni spaziali e topografiche.',
    description: 'Elabora e rappresenta informazioni spaziali. La sua funzione è principalmente rappresentare e organizzare informazioni geometriche e geografiche.',
    canDo: [
      'Costruire mappe dell\'ambiente circostante',
      'Rappresentare strutture e rilievi topografici',
      'Organizzare informazioni sulla posizione e coordinate',
      'Creare rappresentazioni tridimensionali quando dispone di dati sufficienti'
    ],
    cannotDo: [
      'Non esplora autonomamente l\'ambiente senza dati',
      'Non genera informazioni che il PokéLar non possiede'
    ],
    exampleOutput: 'MAPPA TOPOGRAFICA\\nCoordinate: Silph-Sector 4B\\nTopografia: Dislivello +12m, caverna carsica\\nWaypoints registrati: 4\\nGenerazione 3D: Attiva (risoluzione 0.5m)',
    diceActionName: 'Mappatura Topografica & Rilievi 3D',
    testPrompt: 'Traccia la topografia dell\'area e genera una rappresentazione 3D dei percorsi percorribili.'
  },
  {
    id: 'RADAR',
    name: 'Modulo RADAR',
    shortCode: 'RDR',
    category: 'Esplorazione',
    color: 'sky',
    accentHex: '#0284c7',
    iconName: 'Radar',
    summary: 'Rileva la presenza e la posizione di entità o segnali ("C\'è qualcosa? Dove?").',
    description: 'Rileva la presenza e la posizione di entità o segnali. Risponde principalmente alla domanda: "C\'è qualcosa? Dove?".',
    canDo: [
      'Individuare presenze biologiche o meccaniche nelle vicinanze',
      'Determinare approssimativamente la posizione e distanza',
      'Rilevare segnali o fonti compatibili con il sistema',
      'Seguire lo spostamento continuo di un bersaglio rilevato'
    ],
    cannotDo: [
      'Non determina automaticamente che cosa sia ciò che ha rilevato (richiede DEX o SCAN)'
    ],
    exampleOutput: 'RADAR INTERCETTATO\\n1 segnale biologico rilevato\\nDistanza: 43 m\\nMovimento: Lento\\nDirezione: Nord-Est (azimut 42°)',
    diceActionName: 'Rilevamento Bersagli & Telemetria Segnale',
    testPrompt: 'Emetti un impulso radar per individuare entità biologiche o segnali in movimento nel raggio di 100m.'
  },
  {
    id: 'SONAR',
    name: 'Modulo SONAR',
    shortCode: 'SNR',
    category: 'Esplorazione',
    color: 'teal',
    accentHex: '#14b8a6',
    iconName: 'Waves',
    summary: 'Percepisce la conformazione dello spazio attraverso impulsi acustici/spaziali.',
    description: 'Percepisce la struttura dello spazio attraverso sistemi non basati sulla normale visione. Indispensabile in oscurità, fumo o ambienti occlusi.',
    canDo: [
      'Percepire ostacoli fisici e spessori murari',
      'Individuare cavità sotterranee, varchi e aperture cieche',
      'Ricostruire la conformazione dello spazio circostante',
      'Percepire elementi invisibili alla normale vista umana'
    ],
    cannotDo: [
      'Non identifica automaticamente la natura biologica o tecnica di ciò che viene percepito'
    ],
    exampleOutput: 'SONAR ECO-SPAZIALE\\nProfondità eco: 18.4 m\\nCavità rilevata dietro paratia rocciosa (spessore 45 cm)\\nVisibilità ottica: Zero | Penetrazione acustica: 94%',
    diceActionName: 'Eco-Risonanza & Riconoscimento Cavità',
    testPrompt: 'Invia un impulso a frequenza ultra-acustica per scandagliare la conformazione dell\'ambiente privo di luce.'
  },

  // Investigazione
  {
    id: 'TRACE',
    name: 'Modulo TRACE',
    shortCode: 'TRC',
    category: 'Investigazione',
    color: 'amber',
    accentHex: '#f59e0b',
    iconName: 'Footprints',
    summary: 'Analizza le tracce lasciate da eventi, movimenti o passaggi passati.',
    description: 'Analizza le tracce lasciate da eventi, movimenti o attività. Ricostruisce sulla base delle evidenze fisiche disponibili.',
    canDo: [
      'Individuare tracce di passaggio, orme e graffiature',
      'Riconoscere residui chimici, pelurie e segni termici',
      'Stabilire che un evento è accaduto in una determinata area',
      'Analizzare l\'origine e la natura probabile delle tracce',
      'Ricostruire la dinamica dell\'evento sulla base delle prove'
    ],
    cannotDo: [
      'Non permette di vedere direttamente eventi visivi passati: opera esclusivamente in presenza di tracce fisiche preservate sul terreno'
    ],
    exampleOutput: 'ANALISI TRACCE\\nResiduo biologico rinvenuto su arbusto\\nTipo traccia: Squame ionizzate (polarità elettrica residua)\\nStima temporale: Passaggio avvenuto circa 40 minuti fa\\nTraiettoria: Verso il torrente a valle',
    diceActionName: 'Ricostruzione Forense & Analisi Tracce',
    testPrompt: 'Ispeziona il terreno per identificare orme, residui energetici e determinare la traiettoria di fuga.'
  },
  {
    id: 'DEX',
    name: 'Modulo DEX',
    shortCode: 'DEX',
    category: 'Investigazione',
    color: 'rose',
    accentHex: '#f43f5e',
    iconName: 'Disc',
    summary: 'Identifica le specie Pokémon e accede all\'enciclopedia Silph.',
    description: 'Identifica i Pokémon. Riconosce la specie, richiama il profilo biologico e confronta i dati con l\'archivio centrale.',
    canDo: [
      'Riconoscere con precisione una specie di Pokémon',
      'Recuperare informazioni conosciute su abilità, tipi e comportamento',
      'Confrontare un Pokémon osservato con i record storici del PokéLar'
    ],
    cannotDo: [
      'Non analizza qualsiasi creatura generica o macchinario: il suo campo esclusivo sono i Pokémon'
    ],
    exampleOutput: 'DATABASE SILPH DEX\\nSpecie identificata: Lucario (#448)\\nTipo: Lotta / Acciaio\\nCategoria: Pokémon Aura\\nStato archivio: Dati completi sincronizzati',
    diceActionName: 'Identificazione Specie Pokémon & Database',
    testPrompt: 'Confronta le caratteristiche biometriche del bersaglio con l\'archivio Silph per identificarne la specie.'
  },
  {
    id: 'CAMERA',
    name: 'Modulo CAMERA',
    shortCode: 'CAM',
    category: 'Investigazione',
    color: 'blue',
    accentHex: '#3b82f6',
    iconName: 'Camera',
    summary: 'Sensore ottico ad alta definizione per fotografie, video e zoom.',
    description: 'Permette di acquisire immagini e video dell\'ambiente attraverso un sistema ottico calibrato Silph. È un modulo hardware reale, non solo parte dello schermo.',
    canDo: [
      'Fotografare e registrare ciò che è visivamente percepibile',
      'Ingrandimento ottico e teleobiettivo ad alta precisione',
      'Conservare registrazioni video e sequenze fotometriche',
      'Fornire una rappresentazione visiva ad altissima risoluzione'
    ],
    cannotDo: [
      'Non analizza autonomamente ciò che riprende: acquisisce solo dati visivi puri'
    ],
    exampleOutput: 'REGISTRAZIONE OTTICA 4K\\nFrame acquisiti: 124 (Zoom ottico 14x)\\nCondizioni luce: Bassa luminosità, compensazione ISO attiva\\nFile memorizzato: CAM_REC_20261005_11.dat',
    diceActionName: 'Ripresa Ottica & Teleobiettivo Macro',
    testPrompt: 'Cattura una sequenza fotografica ingrandita ad alta fedeltà del bersaglio elusivo o dell\'anomalia.'
  },

  // Supporto
  {
    id: 'MED',
    name: 'Modulo MED',
    shortCode: 'MED',
    category: 'Supporto',
    color: 'red',
    accentHex: '#ef4444',
    iconName: 'HeartPulse',
    summary: 'Supporto medico, monitoraggio vitale e diagnosi fisica.',
    description: 'Fornisce supporto medico sia per l\'allenatore sia per i Pokémon. Rileva parametri anomali e assiste nelle procedure di pronto soccorso.',
    canDo: [
      'Rilevare condizioni fisiche anomale e parametri vitali',
      'Effettuare una valutazione medica di base',
      'Fornire indicazioni relative a ferite, avvelenamenti, paralisi',
      'Supportare procedure di stabilizzazione e medicazione'
    ],
    cannotDo: [
      'Non sostituisce un medico né cura istantaneamente in autonomia: fornisce solo guida e supporto operativo'
    ],
    exampleOutput: 'DIAGNOSTICA MEDICA\\nBattito: 112 bpm (tachicardia lieve)\\nCondizione: Avvelenamento lieve rilevato\\nProcedura raccomandata: Applicare Antidoto Silph entro 15 min\\nStato vitale complessivo: Stabile',
    diceActionName: 'Triage Medico & Diagnosi Parametri Vitali',
    testPrompt: 'Esegui un triage d\'urgenza per diagnosticare lo stato di salute, traumi o alterazioni di stato del soggetto.'
  },
  {
    id: 'REPAIR',
    name: 'Modulo REPAIR',
    shortCode: 'REP',
    category: 'Supporto',
    color: 'orange',
    accentHex: '#ea580c',
    iconName: 'Wrench',
    summary: 'Diagnostica tecnica per sistemi tecnologici e supporto riparazione.',
    description: 'Analizza sistemi tecnologici danneggiati e supporta le procedure di riparazione tecnica e ripristino circuiti.',
    canDo: [
      'Individuare guasti meccanici, elettrici e logici',
      'Riconoscere componenti bruciati o fuori tolleranza',
      'Individuare anomalie di alimentazione nei sistemi',
      'Determinare le parti che necessitano di sostituzione o saldatura',
      'Fornire schemi schematici passo-passo per la riparazione'
    ],
    cannotDo: [
      'Non ripara magicamente da solo: il tecnico o allenatore deve eseguire materialmente l\'intervento fisico'
    ],
    exampleOutput: 'DIAGNOSTICA HARDWARE\\nDispositivo analizzato: Terminale porta pressurizzata\\nGuasto: Circuito servomotore interrotto (fusibile 20A fuso)\\nSchema bypass generato: Ponticellare pin 3 con pin 7',
    diceActionName: 'Diagnosi Guasto Tecnologico & Assistenza Riparazione',
    testPrompt: 'Ispeziona i circuiti danneggiati per identificare i componenti fusi e isolare il corto circuito.'
  },

  // Moduli Anomali
  {
    id: 'SPETTROSONDA',
    name: 'Spettrosonda',
    shortCode: 'SPT',
    category: 'Anomalo',
    color: 'purple',
    accentHex: '#a855f7',
    iconName: 'Ghost',
    summary: 'Rileva presenze paranormali e frequenze spettrali.',
    description: 'Rileva presenze e fenomeni di natura spettrale o paranormale. Permette di percepire ciò che sfugge agli strumenti fisici convenzionali.',
    canDo: [
      'Rilevare presenze spettrali e oscillazioni di ectoplasma',
      'Individuare fenomeni paranormali invisibili',
      'Stabilire l\'intensità dell\'attività energetica spettrale',
      'Fornire informazioni sulla natura della presenza paranormale'
    ],
    cannotDo: [
      'Non identifica automaticamente un Pokémon Spettro (necessita di DEX o SCAN)',
      'Non rende automaticamente visibile ad occhio nudo ciò che rileva (necessita di CAMERA per catturare l\'immagine)'
    ],
    exampleOutput: 'SPETTROMETRIA PARANORMALE\\nFluttuazione eterica: 87.3 Hz (classe Gamma)\\nResiduo ectoplasmico: Positivo\\nPresenza non corporea rilevata nel perimetro',
    diceActionName: 'Rilevamento Spettrico & Frequenze Paranormali',
    testPrompt: 'Sintonizza la sonda sulle frequenze spettrali per intercettare entità incorporee o brividi eterici.',
    isAnomalous: true
  }
];

// Matrice delle Sinergie Combinate tra coppie di moduli
export const SYNERGY_MATRIX: SynergyPair[] = [
  // DEX combos
  {
    modA: 'DEX',
    modB: 'MED',
    name: 'Profilo biologico Pokémon',
    effect: 'DEX identifica il Pokémon, MED ne valuta le condizioni fisiche, collegando specie e stato attuale di salute.'
  },
  {
    modA: 'DEX',
    modB: 'CAMERA',
    name: 'Identificazione visiva',
    effect: 'L\'immagine acquisita viene associata in tempo reale ai dati biometrici e alla scheda del Pokémon identificato.'
  },
  {
    modA: 'DEX',
    modB: 'SCAN',
    name: 'Analisi Pokémon approfondita',
    effect: 'L\'identificazione della specie effettuata da DEX viene arricchita dai dati analitici fisici e chimici raccolti da SCAN.'
  },
  {
    modA: 'DEX',
    modB: 'MAP',
    name: 'Mappatura Pokémon',
    effect: 'I Pokémon identificati possono essere registrati e associati direttamente alle informazioni spaziali e cartografiche.'
  },
  {
    modA: 'DEX',
    modB: 'RADAR',
    name: 'Identificazione a distanza',
    effect: 'RADAR individua una presenza in avvicinamento, DEX permette di determinarne l\'identità quando il bersaglio è identificabile.'
  },
  {
    modA: 'DEX',
    modB: 'SONAR',
    name: 'Identificazione tramite profilo spaziale',
    effect: 'DEX confronta la sagoma e il volume rilevati dal SONAR con i dati fisici della specie per riconoscerla al buio.'
  },
  {
    modA: 'DEX',
    modB: 'TRACE',
    name: 'Attribuzione delle tracce',
    effect: 'Le tracce e i residui analizzati sul terreno vengono confrontati con il database Pokémon per determinarne con certezza la specie di origine.'
  },
  {
    modA: 'DEX',
    modB: 'REPAIR',
    name: 'Supporto tecnologico separato',
    effect: 'Nessuna sinergia diretta significativa: i due moduli mantengono le proprie funzioni operative distinte senza interferenze.'
  },

  // MED combos
  {
    modA: 'MED',
    modB: 'CAMERA',
    name: 'Documentazione medica',
    effect: 'Immagini e registrazioni ottiche ad alta risoluzione vengono associate direttamente al referto clinico delle condizioni fisiche.'
  },
  {
    modA: 'MED',
    modB: 'SCAN',
    name: 'Diagnostica approfondita',
    effect: 'SCAN rileva e analizza sostanze ambientali, tossine o materiali, mentre MED ne valuta le conseguenze biologiche sul soggetto.'
  },
  {
    modA: 'MED',
    modB: 'MAP',
    name: 'Mappatura sanitaria',
    effect: 'Permette di registrare sulla mappa topografica la posizione esatta di soggetti feriti o focolai di condizioni critiche.'
  },
  {
    modA: 'MED',
    modB: 'RADAR',
    name: 'Ricerca & Soccorso soggetti',
    effect: 'RADAR localizza rapidamente le presenze biologiche disperse nell\'area, MED prepara subito la valutazione d\'urgenza.'
  },
  {
    modA: 'MED',
    modB: 'SONAR',
    name: 'Valutazione in ambiente non visibile',
    effect: 'SONAR permette di localizzare un soggetto intrappolato sotto macerie o nel buio profondo, MED ne supporta la prima valutazione vitale.'
  },
  {
    modA: 'MED',
    modB: 'TRACE',
    name: 'Analisi forense delle cause',
    effect: 'TRACE ricostruisce la dinamica degli eventi accaduti sul luogo, MED permette di collegarla alle lesioni fisiche osservate.'
  },
  {
    modA: 'MED',
    modB: 'REPAIR',
    name: 'Pronto intervento tecnico-medico',
    effect: 'Consente di distinguere istantaneamente tra problemi fisiologici del soggetto e guasti delle apparecchiature biomedicali o Poké Ball.'
  },

  // CAMERA combos
  {
    modA: 'CAMERA',
    modB: 'SCAN',
    name: 'Visualizzazione analitica HUD',
    effect: 'I dati fisici, termici e spettrografici ottenuti da SCAN vengono sovrapposti come layer HUD aumentato sulle immagini della telecamera.'
  },
  {
    modA: 'CAMERA',
    modB: 'MAP',
    name: 'Mappa documentata & Foto-Rilievo',
    effect: 'Le immagini acquisite sul campo vengono georeferenziate e ancorate alle posizioni corrispondenti della mappa tridimensionale.'
  },
  {
    modA: 'CAMERA',
    modB: 'RADAR',
    name: 'Localizzazione ottica mirata',
    effect: 'RADAR aggancia le coordinate del bersaglio in avvicinamento e orienta la telecamera per documentarlo visivamente non appena a portata.'
  },
  {
    modA: 'CAMERA',
    modB: 'SONAR',
    name: 'Rappresentazione visiva dello spazio percepito',
    effect: 'I dati volumetrici ed ecoici del SONAR vengono renderizzati in wireframe visivo sovrapposto all\'inquadratura ottica.'
  },
  {
    modA: 'CAMERA',
    modB: 'TRACE',
    name: 'Evidenza visiva delle tracce',
    effect: 'Le tracce, impronte e residui microscopici evidenziati da TRACE vengono fotografati con marcatura metrica per l\'archivio.'
  },
  {
    modA: 'CAMERA',
    modB: 'REPAIR',
    name: 'Diagnostica visiva guidata',
    effect: 'La telecamera ingrandisce i circuiti danneggiati e sovrappone le indicazioni visive dei punti esatti su cui intervenire.'
  },

  // SCAN combos
  {
    modA: 'SCAN',
    modB: 'MAP',
    name: 'Mappatura analitica & Densità',
    effect: 'I rilievi chimici, ambientali e termici raccolti da SCAN vengono proiettati come mappe termiche e di densità sul piano cartografico.'
  },
  {
    modA: 'SCAN',
    modB: 'RADAR',
    name: 'Rilevamento analitico combinato',
    effect: 'RADAR indica rapidamente le coordinate dove cercare, SCAN avvia la scansione focalizzata per determinare la composizione del bersaglio.'
  },
  {
    modA: 'SCAN',
    modB: 'SONAR',
    name: 'Analisi dello spazio nascosto',
    effect: 'SONAR rileva la struttura geometrica e le cavità cieche, SCAN esamina la composizione dei materiali e gas presenti all\'interno.'
  },
  {
    modA: 'SCAN',
    modB: 'TRACE',
    name: 'Analisi molecolare delle evidenze',
    effect: 'SCAN analizza la composizione chimico-fisica dei residui, TRACE li collega agli eventi temporali che possono averli prodotti.'
  },
  {
    modA: 'SCAN',
    modB: 'REPAIR',
    name: 'Diagnostica tecnica non invasiva',
    effect: 'SCAN analizza flussi energetici e surriscaldamenti, REPAIR individua immediatamente il componente difettoso che li genera.'
  },

  // MAP combos
  {
    modA: 'MAP',
    modB: 'RADAR',
    name: 'Mappa dinamica delle presenze in tempo reale',
    effect: 'I bersagli rilevati dal RADAR vengono disegnati come marker mobili sulla mappa, tracciando vettori di spostamento e velocità.'
  },
  {
    modA: 'MAP',
    modB: 'SONAR',
    name: 'Mappatura volumetrica ipogea',
    effect: 'I rilievi acustici delle cavità e dei corridoi sotterranei rilevati dal SONAR vengono convertiti in mappe tridimensionali navigabili.'
  },
  {
    modA: 'MAP',
    modB: 'TRACE',
    name: 'Mappa temporale degli eventi',
    effect: 'Le tracce e gli eventi ricostruiti da TRACE vengono collocati lungo una linea cronologica spaziale direttamente sul piano della mappa.'
  },
  {
    modA: 'MAP',
    modB: 'REPAIR',
    name: 'Mappa degli interventi infrastrutturali',
    effect: 'Tutti i punti di una struttura tecnologica che richiedono riparazione vengono geolocalizzati e ordinati per priorità di manutenzione.'
  },

  // RADAR combos
  {
    modA: 'RADAR',
    modB: 'SONAR',
    name: 'Rilevamento strutturale omnidirezionale',
    effect: 'RADAR segnala la presenza del bersaglio all\'aperto o a distanza, SONAR definisce la geometria solida degli ostacoli frapposti.'
  },
  {
    modA: 'RADAR',
    modB: 'TRACE',
    name: 'Ricerca dinamica delle tracce',
    effect: 'RADAR delimita le aree dove sono presenti o sono passate entità, TRACE concentra le indagini sul terreno in quei settori precisi.'
  },
  {
    modA: 'RADAR',
    modB: 'REPAIR',
    name: 'Individuazione apparati attivi o guasti',
    effect: 'RADAR capta emissioni radio o elettromagnetiche anomale di macchinari, REPAIR analizza se si tratta di segnali di malfunzionamento.'
  },

  // SONAR combos
  {
    modA: 'SONAR',
    modB: 'TRACE',
    name: 'Ricostruzione di spazi ed eventi ciechi',
    effect: 'SONAR mappa la morfologia di aree inaccessibili o crollate, TRACE interpreta la dinamica dell\'evento avvenuto al loro interno.'
  },
  {
    modA: 'SONAR',
    modB: 'REPAIR',
    name: 'Diagnostica strutturale non distruttiva',
    effect: 'SONAR scansiona crepe interne, cavitazioni o fratture invisibili nei materiali, REPAIR valuta l\'integrità strutturale complessiva.'
  },

  // TRACE combos
  {
    modA: 'TRACE',
    modB: 'REPAIR',
    name: 'Ricostruzione dinamica del guasto meccanico',
    effect: 'TRACE ricostruisce quale sollecitazione o incidente ha causato il danno, mentre REPAIR calcola le riparazioni necessarie al ripristino.'
  },

  // Anomalous combos
  {
    modA: 'SPETTROSONDA',
    modB: 'CAMERA',
    name: 'Fotografia Spiritica Spettrografica',
    effect: 'Rende visibili e immortala su pellicola ottica digitale le manifestazioni ectoplasmiche rilevate dalla Spettrosonda.',
    isSpecial: true
  },
  {
    modA: 'SPETTROSONDA',
    modB: 'DEX',
    name: 'Censimento Pokémon Spettro Occulti',
    effect: 'Permette di identificare le specie dei Pokémon di tipo Spettro che mantengono forme intangibili o occultate.',
    isSpecial: true
  },
  {
    modA: 'SPETTROSONDA',
    modB: 'SONAR',
    name: 'Eco-Risonanza Eterica',
    effect: 'Usa il sonar per delimitare il perimetro tridimensionale di una cavità spettrale o di una distorsione dimensionale.',
    isSpecial: true
  }
];

// Helper per trovare una sinergia tra due moduli qualunque
export function findSynergy(mod1: string, mod2: string): SynergyPair | null {
  if (!mod1 || !mod2 || mod1 === mod2) return null;
  return (
    SYNERGY_MATRIX.find(
      (s) =>
        (s.modA === mod1 && s.modB === mod2) ||
        (s.modA === mod2 && s.modB === mod1)
    ) || null
  );
}

// Preset loadout consigliati
export interface PresetLoadout {
  name: string;
  subtitle: string;
  iconName: string;
  slot1: string;
  slot2: string;
  slot3: string;
  description: string;
}

export const PRESET_LOADOUTS: PresetLoadout[] = [
  {
    name: 'Ricognizione & Terreno',
    subtitle: 'Assetto Standard Esploratore',
    iconName: 'Compass',
    slot1: 'SCAN',
    slot2: 'MAP',
    slot3: 'RADAR',
    description: 'Il setup perlustrativo più equilibrato: rileva ostacoli, genera mappe 3D e traccia bersagli biologici in avvicinamento.'
  },
  {
    name: 'Investigazione & Dex',
    subtitle: 'Ranger di Ricerca',
    iconName: 'Search',
    slot1: 'DEX',
    slot2: 'CAMERA',
    slot3: 'TRACE',
    description: 'Specializzato nella classificazione delle specie e nel tracciamento forense di orme e passaggi recenti.'
  },
  {
    name: 'Pronto Intervento Medico',
    subtitle: 'Soccorso Tecnico e Sanitario',
    iconName: 'HeartHandshake',
    slot1: 'MED',
    slot2: 'REPAIR',
    slot3: 'SCAN',
    description: 'Supporto completo per diagnosi di salute, stabilizzazione di feriti, ripristino di Poké Ball e apparati energetici.'
  },
  {
    name: 'Esplorazione Sotterranea',
    subtitle: 'Speleologia e Caverne Cieche',
    iconName: 'Layers',
    slot1: 'SONAR',
    slot2: 'MAP',
    slot3: 'SCAN',
    description: 'Permette di navigare nell\'oscurità più totale o nel fumo denso grazie alla mappatura volumetrica ecoica.'
  },
  {
    name: 'Indagine Spettrale',
    subtitle: 'Fenomeni Paranormali & Ectoplasma',
    iconName: 'Ghost',
    slot1: 'SPETTROSONDA',
    slot2: 'CAMERA',
    slot3: 'SONAR',
    description: 'Consente di individuare entità incorporee altrimenti invisibili e di catturarne la sagoma ottico-acustica.'
  }
];

// Modulo segreto non presente in INSTALLABLE_MODULES (invisibile nel Catalogo Moduli e Scheda Tecnica)
export const SECRET_BLACK_MODULE: ModuleInfo = {
  id: 'NERO',
  name: 'Modulo Nero',
  shortCode: 'NERO',
  category: 'Anomalo',
  color: 'rose',
  accentHex: '#ef4444',
  iconName: 'KeyRound',
  summary: 'Cartuccia non catalogata. Una volta inserita nello slot, attiva il Modulo Rocket sul terminale.',
  description:
    'Unità nera priva di seriale Silph Corporation. Inserita in uno dei 3 slot posteriori del PokéLar, abilita il menù Modulo Rocket per accedere ai file dei terminali PC e forzare porte ad accesso negato.',
  canDo: [
    'Collegarsi a un computer (cartella PC su Drive) e copiare i file nel proprio ARCHIVE',
    'Forzare porte e varchi elettronici ad accesso riservato'
  ],
  cannotDo: [
    'Non compare mai nei cataloghi ufficiali Silph Corporation'
  ],
  exampleOutput: '',
  diceActionName: 'Operazione Modulo Rocket',
  testPrompt: '',
  isAnomalous: true
};

export function getModuleByIdWithSecret(id: string | null | undefined): ModuleInfo | undefined {
  if (!id) return undefined;
  if (id === 'NERO') return SECRET_BLACK_MODULE;
  return INSTALLABLE_MODULES.find((m) => m.id === id);
}

