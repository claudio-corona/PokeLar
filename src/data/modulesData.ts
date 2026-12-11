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

export { SYNERGY_MATRIX, type SynergyPair } from './synergies';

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
      'Consultare la Borsa e gli oggetti tenuti dal giocatore',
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

  // Spettrometria specializzata
  {
    id: 'SPETTROSONDA',
    name: 'Spettrosonda',
    shortCode: 'SPT',
    category: 'Investigazione',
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
    testPrompt: 'Sintonizza la sonda sulle frequenze spettrali per intercettare entità incorporee o brividi eterici.'
  }
];

// Matrice delle Sinergie Combinate tra coppie di moduli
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
    'Scansionare il terminale PC assegnato dal Master e acquisire i documenti in ARCHIVE',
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

