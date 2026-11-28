import { extractSpreadsheetId, ensureSheetExists, SheetItemCatalogEntry } from './googleDrivePokemon';
import { getAccessToken, getCachedAccessToken, getBackendSessionToken } from './googleAuth';
import {
  checkCloudDbHealth,
  adjustWarehouseStockInCloudDb,
  invalidateCloudMasterCache
} from './cloudDbClient';
import { parseRankAndNatureFromText } from './pokeroleEngine';
import {
  ITALIAN_MOVES_DATABASE,
  ITALIAN_ABILITIES_DATABASE,
  POKEMON_TYPE_CONFIG,
  ItalianItemEntry,
  ItalianMoveEntry,
  ItalianAbilityEntry,
  translatePokemonTypeToItalian,
  translateMoveCategoryToItalian,
  translatePokeroleFormulaToItalian
} from '../data/encyclopediaData';
import {
  buildUnifiedEncyclopediaItems,
  buildMagazzinoSilphItems,
  MagazzinoSilphItem,
  translateItemNameToItalian,
  findPokeroleItemReference,
  isPlaceholderDescription,
  areSameItemNames
} from '../data/pokeroleItemsDatabase';
import { normalizeItemKey, resolveMergedItemImageUrl, normalizeExternalItemImageUrl } from './pokeApiItemService';

export interface ModuleResponseTier {
  successes: number; // 0, 1, 2, 3, 4 (where 4 represents 4+)
  successLabel: string;
  title: string;
  description: string;
  telemetry?: string;
  notes?: string;
}

export interface MasterModuleSheetDef {
  id: string; // 'SCAN' | 'TRACE' | 'MAP' | 'RADAR' | 'SONAR' | 'MED' | 'REPAIR' | 'CAMERA' | 'SPETTROSONDA'
  name: string;
  tabName: string;
  defaultTiers: Record<number, ModuleResponseTier>;
}

export const MASTER_MODULE_DEFINITIONS: Record<string, MasterModuleSheetDef> = {
  SCAN: {
    id: 'SCAN',
    name: 'Scansione Ambientale & Spettrometria',
    tabName: 'SCAN',
    defaultTiers: {
      0: {
        successes: 0,
        successLabel: '0 Successi (Fallimento)',
        title: 'Segnale Disturbato o Riflesso',
        description: 'La scansione spettrale rimbalza su densità minerale anomala o schermatura ostile. Nessuna variazione termica isolata.',
        telemetry: 'Radiazioni: 0.08 μSv/h · Temp: N/D · Composizione: Interferenza',
        notes: 'Ripetere la scansione variando la frequenza di campionamento.'
      },
      1: {
        successes: 1,
        successLabel: '1 Successo (Minimo)',
        title: 'Anomalia Termica Superficiale',
        description: 'Rilevata una debole alterazione della temperatura (+2.1°C) a circa 80 metri. Lieve traccia di calore disperso nell\'aria.',
        telemetry: 'Temp: 21.5°C · Radiazioni: 0.10 μSv/h · Gas: O₂ 20.9%, N₂ 78%',
        notes: 'Possibile passaggio recente di entità vivente o fonte termica artificiale.'
      },
      2: {
        successes: 2,
        successLabel: '2 Successi (Nominale)',
        title: 'Firma Energetica Confermata',
        description: 'Rilevamento ambientale chiaro: atmosfera respirabile stabile, radiazioni nella norma e traccia energetica continua proveniente dal settore adiacente.',
        telemetry: 'Temp: 19.4°C · Radiazioni: 0.12 μSv/h · O₂: 20.8% · Tracce ioniche: 1.06%',
        notes: 'Settore operativo sicuro. Presenza di 1 reattore o generatore ausiliario Silph.'
      },
      3: {
        successes: 3,
        successLabel: '3 Successi (Approfondito)',
        title: 'Varchi Occultati & Variazioni Ionizzanti',
        description: 'La sonda individua varchi strutturali non visibili ad occhio nudo sigillati a -12 metri di profondità. Flusso ionizzante attivo sotto la superficie.',
        telemetry: 'Conduttività terreno: +42% · Varchi: 3 porte (2 marcate Silph Co.) · Tracce bio: Positive',
        notes: 'Accesso secondario individuabile rimuovendo detriti superficiali.'
      },
      4: {
        successes: 4,
        successLabel: '4+ Successi (Critico Silph)',
        title: 'Analisi Molecolare Completa & Rivelazione Totale',
        description: 'Rapporto spettrografico integrale ad altissima risoluzione: identificata capsula Silph Co. con schermatura al piombo integra, firma biologica Pokémon compatibile e assenza totale di tossine letali.',
        telemetry: 'Stato Strutturale: Integro al 94% · Isolamento: Ermetico · Livello Minaccia: Neutro',
        notes: 'Tutti i parametri ambientali sono stati acquisiti con precisione millimetrica.'
      }
    }
  },
  TRACE: {
    id: 'TRACE',
    name: 'Analisi Forense & Ricostruzione Tracce',
    tabName: 'TRACE',
    defaultTiers: {
      0: {
        successes: 0,
        successLabel: '0 Successi (Fallimento)',
        title: 'Pista Cancellata o Indecifrabile',
        description: 'Il terreno calpestato e le condizioni atmosferiche hanno disperso ogni impronta utile. Impossibile determinare una traiettoria affidabile.',
        telemetry: 'Affidabilità Forense: 12% · Segni distintivi: Nulli',
        notes: 'Cercare punti riparati dalla pioggia o vegetazione intatta.'
      },
      1: {
        successes: 1,
        successLabel: '1 Successo (Minimo)',
        title: 'Lieve Impronta Parziale',
        description: 'Identificato un segno di pressione parziale nel terriccio umido. Il peso del soggetto suggerisce taglia media, ma la direzione è ambigua.',
        telemetry: 'Affidabilità Forense: 45% · Pressione terreno: ~35 kg/cm²',
        notes: 'La traccia sembra dirigersi a ridosso del torrente.'
      },
      2: {
        successes: 2,
        successLabel: '2 Successi (Nominale)',
        title: 'Pista Biologica Nitida',
        description: 'Identificate squame con leggera carica elettrostatica residua. Il passaggio risale a circa 40 minuti fa, con andatura svelta ma regolare verso Nord-Ovest.',
        telemetry: 'Affidabilità: 88% · Stima temporale: 35-45 min fa · Vettore: NNW',
        notes: 'Nessun segno di colluttazione o ferite aperte.'
      },
      3: {
        successes: 3,
        successLabel: '3 Successi (Approfondito)',
        title: 'Traiettoria di Fuga & Marcatori Olfattivi',
        description: 'Il modulo ricostruisce l\'esatta sequenza di salti del Pokémon: calpestio asimmetrico causato da un arto indolenzito. Rilevato aroma di Bacche selvatiche trasportate.',
        telemetry: 'Affidabilità: 96% · Velocità stimata: 12 km/h · Residui: Resina di pino & ozono',
        notes: 'Il bersaglio ha cercato riparo all\'interno del canalone roccioso.'
      },
      4: {
        successes: 4,
        successLabel: '4+ Successi (Critico Silph)',
        title: 'Ricostruzione Forense Integrale',
        description: 'Mappa cinetica totale dei movimenti: identificata con certezza la specie, lo stadio evolutivo e l\'esatta tana di sosta provvisoria situata a soli 320 metri di distanza.',
        telemetry: 'Affidabilità: 99.8% · Coordinate esatte agganciate · Condizione: Esausto',
        notes: 'Il soggetto è fermo nel rifugio identificato in attesa di riposo.'
      }
    }
  },
  MAP: {
    id: 'MAP',
    name: 'Cartografia Topografica & Mappa Terreno',
    tabName: 'MAP',
    defaultTiers: {
      0: {
        successes: 0,
        successLabel: '0 Successi (Fallimento)',
        title: 'Zona Bianca Non Mappata',
        description: 'Ostruzione da rilievi o fitta coltre di nubi. Il terminale riceve solo coordinate corrotte senza contorni orografici definiti.',
        telemetry: 'Copertura Satellitare: 8% · Accuratezza GPS: ±250m',
        notes: 'Raggiungere una posizione elevata per agganciare il ripetitore Silph.'
      },
      1: {
        successes: 1,
        successLabel: '1 Successo (Minimo)',
        title: 'Orografia di Base',
        description: 'Mappati i rilievi montuosi principali a nord e la linea di pendenza del declivio (dislivello stimato di circa 45 metri).',
        telemetry: 'Dislivello: +45m · Terreno: Misto roccia/argilla',
        notes: 'Sentieri non ancora tracciati con precisione.'
      },
      2: {
        successes: 2,
        successLabel: '2 Successi (Nominale)',
        title: 'Mappa del Settore Generata',
        description: 'Visualizzati chiaramente i sentieri battuti, i corsi d\'acqua secondari e la posizione del Campo Base Silph rispetto alla posizione attuale.',
        telemetry: 'Copertura Satellitare: 78% · Sentieri sicuri: 2 · Pendenza media: 14°',
        notes: 'Percorso raccomandato verso il guado a valle.'
      },
      3: {
        successes: 3,
        successLabel: '3 Successi (Approfondito)',
        title: 'Grotte Naturali & Punti Panoramici',
        description: 'La scansione orografica rivela l\'apertura di 2 cavità naturali riparate dal vento e un punto panoramico strategico a quota 380 metri ideale per ponti radio.',
        telemetry: 'Rifugi naturali: 2 · Visibilità orizzonte: 14 km · Punti acqua potabile: Rilevati',
        notes: 'Ottima postazione per stabilire un accampamento notturno.'
      },
      4: {
        successes: 4,
        successLabel: '4+ Successi (Critico Silph)',
        title: 'Modello 3D Satellitare ad Altissima Definizione',
        description: 'Mappatura tridimensionale completa con reticolo topografico a curve di livello da 1 metro: svelata una galleria mineraria segreta Silph Co. che collega i due versanti della montagna.',
        telemetry: 'Accuratezza: ±0.1m · Galleria interna: Accessibile e ventilata · Tempo risparmiato: 3 ore',
        notes: 'La scorciatoia sotterranea è priva di frane recenti e praticabile con cautela.'
      }
    }
  },
  RADAR: {
    id: 'RADAR',
    name: 'Radar Attivo & Rilevamento Bersagli',
    tabName: 'RADAR',
    defaultTiers: {
      0: {
        successes: 0,
        successLabel: '0 Successi (Fallimento)',
        title: 'Eco Indistinto & Rumore di Fondo',
        description: 'Lo sweep radar circolare mostra solo disturbi statici da riflessione rocciosa. Nessun contatto distinto sul display.',
        telemetry: 'Rapporto Segnale/Rumore: -8 dB · Portata efficace: Ridotta a 50m',
        notes: 'Aumentare il guadagno dell\'antenna o spostarsi da pareti metalliche.'
      },
      1: {
        successes: 1,
        successLabel: '1 Successo (Minimo)',
        title: 'Eco Intermittente Isolato',
        description: 'Un segnale debole e intermittente appare a ore 2 sul quadrante, a circa 450 metri. Bersaglio apparentemente stazionario.',
        telemetry: 'Azimut: 058° · Distanza: ~450m · Velocità relativa: ~0 km/h',
        notes: 'Potrebbe trattarsi di una sagoma metallica o un Pokémon immobile.'
      },
      2: {
        successes: 2,
        successLabel: '2 Successi (Nominale)',
        title: 'Contatto Radar Confermato',
        description: 'Bersaglio singolo tracciato con precisione a ore 1, distanza 320 metri. Si sposta con andatura costante di circa 10 km/h in direzione Nord.',
        telemetry: 'Azimut: 025° · Distanza: 320m · Velocità: 10.4 km/h · Heading: 350°',
        notes: 'Tracciamento stabile senza perdita di segnale.'
      },
      3: {
        successes: 3,
        successLabel: '3 Successi (Approfondito)',
        title: 'Tracciamento Multi-Bersaglio & Taglia',
        description: 'Il radar aggancia due contorni distinti: un Pokémon di taglia grande accompagnato da un esemplare più piccolo in avvicinamento rapido.',
        telemetry: 'Bersaglio A (Grande): 280m · Bersaglio B (Piccolo): 310m · Chiusura: 15 km/h',
        notes: 'I soggetti mantengono la formazione; possibile coppia o guardia selvatica.'
      },
      4: {
        successes: 4,
        successLabel: '4+ Successi (Critico Silph)',
        title: 'Lock-On Radar Tattico Silph Co.',
        description: 'Aggancio radar completo con previsione di traiettoria cinetica, altitudine, frequenza cardiaca stimata e calcolo del punto di incontro a 4 minuti da adesso.',
        telemetry: 'Lock-On: ATTIVO [100%] · Punto di intercettazione calcolato · Quota: Livello suolo',
        notes: 'Il terminale PokéLar emette segnale acustico guidato di avvicinamento.'
      }
    }
  },
  SONAR: {
    id: 'SONAR',
    name: 'Ecoscandaglio & Risonanza Subacquea/Sotterranea',
    tabName: 'SONAR',
    defaultTiers: {
      0: {
        successes: 0,
        successLabel: '0 Successi (Fallimento)',
        title: 'Riverbero Assorbito',
        description: 'L\'impulso acustico sottomarino viene smorzato dal fango denso e dalle alghe. Nessun ritorno decifrabile sul display.',
        telemetry: 'Frequenza impulso: 24 kHz · Eco di ritorno: Assente',
        notes: 'Posizionare la sonda in acque più limpide o su roccia compatta.'
      },
      1: {
        successes: 1,
        successLabel: '1 Successo (Minimo)',
        title: 'Risonanza di Bassa Frequenza',
        description: 'Percepita una vibrazione sorda di ritorno: la massa d\'acqua o la roccia prosegue in profondità per almeno 15 metri.',
        telemetry: 'Profondità minima: >15m · Temperatura acqua: 11.2°C',
        notes: 'Presenza di fondale roccioso irregolare.'
      },
      2: {
        successes: 2,
        successLabel: '2 Successi (Nominale)',
        title: 'Profilo Batimetrico Rilevato',
        description: 'Profondità del bacino registrata a 18 metri. Individuata una corrente sottomarina continua diretta verso Est attraverso una fessura naturale.',
        telemetry: 'Profondità: 18.2m · Corrente: 1.8 nodi · Densità: Normale',
        notes: 'Il flusso d\'acqua indica una via di sfogo verso una falda più grande.'
      },
      3: {
        successes: 3,
        successLabel: '3 Successi (Approfondito)',
        title: 'Cavità Sommersa con Presenza Viva',
        description: 'L\'eco sonoro delinea un\'ampia camera subacquea con tasca d\'aria sovrastante. Rilevato il battito d\'elica/pinne di una grossa creatura acquatica.',
        telemetry: 'Volume cavità: ~850 m³ · Spazio aereo: 2.4m sopra il pelo d\'acqua · Bersaglio: Vivo',
        notes: 'Possibile Pokémon acquatico in letargo o a guardia della tana.'
      },
      4: {
        successes: 4,
        successLabel: '4+ Successi (Critico Silph)',
        title: 'Scansione Acustica 3D a Risonanza Silph',
        description: 'Mappa volumetrica completa della struttura sommersa: individuata una vecchia camera di pompaggio Silph Co. con portello stagno ancora accessibile a -9 metri.',
        telemetry: 'Pressione: 1.9 bar · Tenuta stagna: Confermata · Accesso: Immediato',
        notes: 'Il portello stagno può essere forzato senza allagare il compartimento principale.'
      }
    }
  },
  MED: {
    id: 'MED',
    name: 'Triage Clinico & Parametri Vitali Avanzati',
    tabName: 'MED',
    defaultTiers: {
      0: {
        successes: 0,
        successLabel: '0 Successi (Fallimento)',
        title: 'Lettura Biometrica Instabile',
        description: 'Frequenza di polso disturbata o contatti cutanei sporchi. Il sistema non riesce a calcolare i dosaggi clinici.',
        telemetry: 'Sensori: Fuori calibrazione · Vitals: Incompleti',
        notes: 'Pulire i sensori dermici e ripetere la misurazione a riposo.'
      },
      1: {
        successes: 1,
        successLabel: '1 Successo (Minimo)',
        title: 'Triage di Base: Stress Elevato',
        description: 'Frequenza cardiaca accelerata (98 bpm). Stato di disidratazione moderata o affaticamento muscolare accumulato nelle ultime ore.',
        telemetry: 'FC: 98 bpm · SpO₂: 96% · Pressione: 125/85 mmHg',
        notes: 'Somministrare acqua o riposo breve prima di un nuovo scontro.'
      },
      2: {
        successes: 2,
        successLabel: '2 Successi (Nominale)',
        title: 'Parametri Vitali Stabili & Nessuna Tossina',
        description: 'Il monitoraggio esclude avvelenamenti acuti, paralisi sistemiche o ipotermia. Micro-traumi superficiali facilmente trattabili con medicazioni da campo.',
        telemetry: 'FC: 74 bpm (Regolare) · SpO₂: 99% · Temperatura corporea: 36.8°C',
        notes: 'Stato di forma generale idoneo all\'esplorazione attiva.'
      },
      3: {
        successes: 3,
        successLabel: '3 Successi (Approfondito)',
        title: 'Tossina Latente Rilevata nei Tessuti',
        description: 'Il modulo identifica tracce di veleno acido a lenta diffusione nei tessuti periferici. Se non trattato entro 40 minuti, provocherà perdita continua di PS.',
        telemetry: 'Tossina: Acido di Spinarak/Arbok · Tempo critico: 38 min · Risposta immunitaria: -18%',
        notes: 'Applicare Baccapecha o Antidoto Silph Co. standard per neutralizzazione immediata.'
      },
      4: {
        successes: 4,
        successLabel: '4+ Successi (Critico Silph)',
        title: 'Stabilizzazione Medica Totale Silph Co.',
        description: 'Analisi biochimica completa con piano terapeutico ottimizzato al milligrammo: somministrazione guidata di pozioni con efficacia raddoppiata e azzeramento dei tempi di recupero.',
        telemetry: 'Efficacia cure: +100% · Guarigione traumi: Accelerata · Immunità temporanea: Attiva',
        notes: 'Il soggetto trattato riacquista la massima efficienza fisica senza postumi.'
      }
    }
  },
  REPAIR: {
    id: 'REPAIR',
    name: 'Diagnostica Hardware & Circuiti',
    tabName: 'REPAIR',
    defaultTiers: {
      0: {
        successes: 0,
        successLabel: '0 Successi (Fallimento)',
        title: 'Guasto Non Localizzato & Rischio Corto',
        description: 'La scheda circuitale presenta troppe interruzioni a cascata. Un tentativo di riaccensione forzata potrebbe bruciare il processore ausiliario.',
        telemetry: 'Corto circuito: Attivo · Resistenza interna: <0.1 Ohm (Pericolo)',
        notes: 'Disconnettere la batteria primaria prima di toccare le linee di bus.'
      },
      1: {
        successes: 1,
        successLabel: '1 Successo (Minimo)',
        title: 'Fusibile Bruciato & Linea Isolata',
        description: 'Localizzata l\'interruzione sul fusibile della linea ausiliaria da 12V. La linea principale è intatta ma non eroga corrente alle porte.',
        telemetry: 'Tensione rilevata: 3.2V (Invece di 12V) · Assorbimento: 0.0A',
        notes: 'Sostituire o ponticellare temporaneamente il fusibile con rame sottile.'
      },
      2: {
        successes: 2,
        successLabel: '2 Successi (Nominale)',
        title: 'Guasto Circoscritto & Bypass Possibile',
        description: 'Individuato il condensatore danneggiato sul circuito di alimentazione secondaria. È possibile eseguire un bypass diretto ripristinando l\'80% della potenza.',
        telemetry: 'Tolleranza circuito: Ripristinabile · Efficienza prevista: 82%',
        notes: 'Eseguire il ponticello con saldatore o filo conduttore in 5 minuti.'
      },
      3: {
        successes: 3,
        successLabel: '3 Successi (Approfondito)',
        title: 'Schema Elettrico Silph Ricostruito',
        description: 'Il terminale carica lo schema schematico proprietario del modulo: individuate le linee di riserva dormienti predisposte dalla Silph per operare sul campo.',
        telemetry: 'Linee secondarie: 2 disponibili · Stabilità bus dati: 94%',
        notes: 'Commutare gli switch fisici 3 e 5 per ripristinare il 100% dell\'operatività.'
      },
      4: {
        successes: 4,
        successLabel: '4+ Successi (Critico Silph)',
        title: 'Overclock Hardware & Efficienza Raddoppiata',
        description: 'Riparazione impeccabile con ottimizzazione del flusso di corrente: non solo il componente è riparato, ma il dissipatore termico permette un clock del +25% sui test D6.',
        telemetry: 'Efficienza: 125% · Temperatura operativa: -6°C rispetto allo standard · Boost: ATTIVO',
        notes: 'Tutti i moduli collegati beneficiano della stabilizzazione di tensione.'
      }
    }
  },
  CAMERA: {
    id: 'CAMERA',
    name: 'Ottica 4K & Acquisizione Visiva',
    tabName: 'CAMERA',
    defaultTiers: {
      0: {
        successes: 0,
        successLabel: '0 Successi (Fallimento)',
        title: 'Visuale Accecata o Sfocata',
        description: 'Forte rifrazione luminosa o polvere densa sull\'ottica macro. L\'autofocus non riesce ad agganciare il contrasto del soggetto.',
        telemetry: 'Sensore: Sovraesposto · Messa a fuoco: Fuori scala · Frame RAW: Inutilizzabile',
        notes: 'Pulire la lente frontale e calibrare l\'esposizione manuale.'
      },
      1: {
        successes: 1,
        successLabel: '1 Successo (Minimo)',
        title: 'Scatto in Penombra Parziale',
        description: 'Frame a bassa risoluzione acquisito: si intravede una sagoma distinta tra gli arbusti a 40 metri di distanza, ma i dettagli del piumaggio restano sfocati.',
        telemetry: 'ISO: 3200 (Rumore elevato) · Tempo otturatore: 1/60s · Nitidezza: 42%',
        notes: 'Soggetto fermo ma in ombra scura.'
      },
      2: {
        successes: 2,
        successLabel: '2 Successi (Nominale)',
        title: 'Frame RAW 4K Nitido',
        description: 'Acquisizione fotografica chiara e perfettamente a fuoco: la lente Silph evidenzia i lineamenti del Pokémon, le proporzioni corporee e l\'assenza di collari di cattura.',
        telemetry: 'Risoluzione: 3840x2160 RAW · Ottica: 50mm f/1.8 · Messa a fuoco: Eseguita',
        notes: 'Fotogramma archiviato con successo nel registro del PokéLar.'
      },
      3: {
        successes: 3,
        successLabel: '3 Successi (Approfondito)',
        title: 'Teleobiettivo Macro ad Alta Definizione',
        description: 'Zoom ottico 14x spinto al massimo: visibili i dettagli micro-morfologici, particelle di polline aggrappate alle ali e un piccolo oggetto lucido tenuto tra le zampe.',
        telemetry: 'Zoom: 14x Macro · Nitidezza: 94% · Riconoscimento pattern: Positivo',
        notes: 'Il Pokémon custodisce una Pietra Evolutiva o strumento selvatico.'
      },
      4: {
        successes: 4,
        successLabel: '4+ Successi (Critico Silph)',
        title: 'Acquisizione Ottica Spettrale Integrale',
        description: 'Fotografia ad altissimo dettaglio con spettrometria ottica su pixel: marcati tutti i punti deboli anatomici, pattern di movimento muscolare e registrazione video a 240 fps.',
        telemetry: 'Sensore 4K HDR: 100% · Dati biometrici: Archiviati nel Pokédex · Fedeltà cromatica: Totale',
        notes: 'Materiale fotografico di valore scientifico inestimabile per la Silph Corporation.'
      }
    }
  },
  SPETTROSONDA: {
    id: 'SPETTROSONDA',
    name: 'Sonda Paranormale & Frequenze Spettrali',
    tabName: 'SPETTROSONDA',
    defaultTiers: {
      0: {
        successes: 0,
        successLabel: '0 Successi (Fallimento)',
        title: 'Frequenza Spettrale Silenziosa',
        description: 'Nessuna fluttuazione nei micro-Ectoplasmi (0.01 μE/m³). L\'oscilloscopio registra solo una linea piatta priva di risonanze paranormali.',
        telemetry: 'Densità Ectoplasmatica: 0.01 μE/m³ · Temperatura locale: Invariata',
        notes: 'Nessun fantasma nelle vicinanze o entità completamente dormiente.'
      },
      1: {
        successes: 1,
        successLabel: '1 Successo (Minimo)',
        title: 'Brivido Termico & Oscillazione Anomala',
        description: 'La temperatura scende bruscamente di 4°C in un raggio di 5 metri. L\'ago dell\'indicatore vibra attorno a una frequenza spettrale di 8.4 Hz.',
        telemetry: 'Densità: 12.4 μE/m³ · Temp: -4.2°C locale · Frequenza: 8.4 Hz',
        notes: 'Possibile scia lasciata da un passaggio paranormale recente.'
      },
      2: {
        successes: 2,
        successLabel: '2 Successi (Nominale)',
        title: 'Presenza Ectoplasmatica Attiva',
        description: 'Segnale confermato: densità ectoplasmatica a 34 μE/m³. Una presenza intangibile invisibile ad occhio nudo sta osservando il gruppo da dietro la parete.',
        telemetry: 'Densità: 34.0 μE/m³ · Distanza stimata: 6 metri · Canale: Spettro Puro',
        notes: 'Mantenere il PokéLar orientato verso l\'angolo nord della stanza.'
      },
      3: {
        successes: 3,
        successLabel: '3 Successi (Approfondito)',
        title: 'Materializzazione Spettrale Imminente',
        description: 'L\'oscilloscopio traccia la sagoma definita di un Pokémon Spettro: l\'entità sta assorbendo calore dall\'ambiente per addensarsi nel piano fisico. Allarme acustico Silph.',
        telemetry: 'Densità: 88.5 μE/m³ · Fase di materializzazione: 65% · Pericolo: Moderato',
        notes: 'Consigliata mossa o strumento di tipo Buio o Spettro per interagire.'
      },
      4: {
        successes: 4,
        successLabel: '4+ Successi (Critico Silph)',
        title: 'Rivelazione Spettrale Totale & Risonanza Silph Scope',
        description: 'La Spettrosonda emette la frequenza ottica brevettata Silph Scope: l\'ombra spettrale viene proiettata a colori fluorescenti sul display touch, svelando identità, mosse e natura del fantasma.',
        telemetry: 'Risonanza: 100% · Visibilità spettrale: ASSOLUTA · Schermatura psionica: Attiva',
        notes: 'L\'entità perde ogni vantaggio di invisibilità o furtività spettrale.'
      }
    }
  },
  DEX: {
    id: 'DEX',
    name: 'Scanner Identificazione Bersaglio (DEX)',
    tabName: 'DEX',
    defaultTiers: {
      0: {
        successes: 0,
        successLabel: 'Bersaglio Master DEX',
        title: 'Specie Attiva sul Campo',
        description: 'Pokémon davanti all\'esploratore configurato dal Master nella scheda DEX.',
        telemetry: 'Specie: Scyther (#123) · Tipo: Coleottero/Volante',
        notes: 'Identificazione diretta senza lancio dadi. Dati scaricati online.'
      }
    }
  }
};

export const DEFAULT_MASTER_SPREADSHEET_ID = '1yUmW8j0vMVstC5U0iWUMa2pxiKNUj7HHVfthT9lbCxw';
export const DEFAULT_MASTER_SPREADSHEET_URL = 'https://docs.google.com/spreadsheets/d/1yUmW8j0vMVstC5U0iWUMa2pxiKNUj7HHVfthT9lbCxw';

const MASTER_SPREADSHEET_KEY = 'pokelar_master_spreadsheet_id';

export type MasterDataSource = 'google_sheets' | 'cloudways_db' | 'campaign_default';

/**
 * Returns the configured Master/Admin spreadsheet ID.
 * Defaults always to the Progetto Argento Master Sheet:
 * https://docs.google.com/spreadsheets/d/1yUmW8j0vMVstC5U0iWUMa2pxiKNUj7HHVfthT9lbCxw
 */
export function getMasterSpreadsheetId(): string {
  try {
    const saved = localStorage.getItem(MASTER_SPREADSHEET_KEY);
    if (saved && saved.trim()) {
      const clean = extractSpreadsheetId(saved.trim());
      if (clean) return clean;
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_MASTER_SPREADSHEET_ID;
}

/**
 * Sets the configured Master/Admin spreadsheet ID locally (and syncs to Firestore if Master).
 */
export function setMasterSpreadsheetId(id: string | null): void {
  try {
    if (id && id.trim()) {
      const clean = extractSpreadsheetId(id.trim());
      if (clean) {
        localStorage.setItem(MASTER_SPREADSHEET_KEY, clean);
        return;
      }
    }
    localStorage.removeItem(MASTER_SPREADSHEET_KEY);
  } catch {
    // ignore storage errors
  }
}

/**
 * Resets the master spreadsheet ID back to the default Progetto Argento sheet
 */
export function resetMasterSpreadsheetIdToDefault(): string {
  try {
    localStorage.removeItem(MASTER_SPREADSHEET_KEY);
  } catch {
    // ignore
  }
  return DEFAULT_MASTER_SPREADSHEET_ID;
}

const MODULE_TAB_ALIASES: Record<string, string[]> = {
  SCAN: ['SCAN', 'SCANSIONE'],
  TRACE: ['TRACE', 'TRACCE'],
  MAP: ['MAP', 'MAPPA', 'CARTOGRAFIA'],
  RADAR: ['RADAR'],
  SONAR: ['SONAR', 'ECOSCANDAGLIO'],
  MED: ['MED', 'MEDICO', 'MEDICINA', 'TRIAGE'],
  REPAIR: ['REPAIR', 'RIPARAZIONE', 'TECNICO'],
  CAMERA: ['CAMERA', 'FOTO', 'FOTOCAMERA', 'OTTICA'],
  SPETTROSONDA: ['SPETTROSONDA', 'SPETTRO', 'SONDA'],
  DEX: ['DEX', 'POKEDEX', 'POKÉDEX']
};

const sheetTabsCache = new Map<string, { titles: string[]; fetchedAt: number }>();

async function getSpreadsheetTabTitles(token: string, cleanSpreadsheetId: string): Promise<string[]> {
  const cached = sheetTabsCache.get(cleanSpreadsheetId);
  if (cached && Date.now() - cached.fetchedAt < 60_000) {
    return cached.titles;
  }

  const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanSpreadsheetId)}?fields=properties.title,sheets.properties.title`;
  const res = await fetch(metaUrl, {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!res.ok) {
    const err: any = new Error(`Google Sheets HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }

  const data = await res.json();
  const titles: string[] = (data.sheets || [])
    .map((s: any) => String(s?.properties?.title || ''))
    .filter((t: string) => t.length > 0);

  sheetTabsCache.set(cleanSpreadsheetId, { titles, fetchedAt: Date.now() });
  return titles;
}

function resolveMatchingTabName(moduleId: string, availableTitles: string[]): string | null {
  const normId = moduleId.trim().toUpperCase();
  const aliases = MODULE_TAB_ALIASES[normId] || [normId];

  // 1. Exact case-insensitive trimmed match
  for (const alias of aliases) {
    const exact = availableTitles.find((t) => t.trim().toUpperCase() === alias);
    if (exact) return exact;
  }

  // 2. Prefix or substring match
  for (const alias of aliases) {
    const partial = availableTitles.find((t) => t.trim().toUpperCase().includes(alias));
    if (partial) return partial;
  }

  return null;
}

function buildSuccessLabel(succNum: number): string {
  if (succNum === 0) return '0 Successi';
  if (succNum === 1) return '1 Successo';
  if (succNum >= 4) return '4+ Successi (Critico)';
  return `${succNum} Successi`;
}

function parseTierNumbersFromCell(rawSuccStr: string, fallbackIndex?: number): number[] {
  const text = (rawSuccStr || '').trim().toLowerCase();
  if (!text) {
    return fallbackIndex !== undefined && fallbackIndex >= 0 && fallbackIndex <= 4
      ? [fallbackIndex]
      : [];
  }

  // Range syntax e.g. "1-2", "2 - 3", "1/2", "0–1"
  const rangeMatch = text.match(/(\d+)\s*[-/–]\s*(\d+)/);
  if (rangeMatch) {
    const start = Math.min(4, Math.max(0, parseInt(rangeMatch[1], 10)));
    const end = Math.min(4, Math.max(0, parseInt(rangeMatch[2], 10)));
    const out: number[] = [];
    for (let i = Math.min(start, end); i <= Math.max(start, end); i++) {
      out.push(i);
    }
    return out;
  }

  // First standalone number in text (avoids matching '0' inside '10')
  const numMatch = text.match(/\d+/);
  if (numMatch) {
    const n = parseInt(numMatch[0], 10);
    if (!isNaN(n)) {
      return [n >= 4 ? 4 : Math.max(0, n)];
    }
  }

  if (text.includes('nessun') || text.includes('falliment') || text.includes('zero')) {
    return [0];
  }
  if (text.includes('critic') || text.includes('massim') || text.includes('+')) {
    return [4];
  }

  return fallbackIndex !== undefined && fallbackIndex >= 0 && fallbackIndex <= 4
    ? [fallbackIndex]
    : [];
}

/**
 * Ensures all 0..4 success slots are populated using ONLY the Master's own rows
 * (cascading higher rolls down to the highest defined Master tier <= s, never mixing fake story defaults).
 */
export function completeMasterTiers(
  parsed: Record<number, ModuleResponseTier>
): Record<number, ModuleResponseTier> {
  const keys = Object.keys(parsed)
    .map((k) => Number(k))
    .filter((n) => !isNaN(n))
    .sort((a, b) => a - b);

  if (keys.length === 0) return {};

  const completed: Record<number, ModuleResponseTier> = {};
  for (let s = 0; s <= 4; s++) {
    if (parsed[s]) {
      completed[s] = parsed[s];
      continue;
    }

    // Find highest Master tier <= s
    const lowerOrEqual = keys.filter((k) => k <= s);
    if (lowerOrEqual.length > 0) {
      const bestKey = lowerOrEqual[lowerOrEqual.length - 1];
      const base = parsed[bestKey];
      completed[s] = {
        ...base,
        successes: s,
        successLabel: buildSuccessLabel(s)
      };
    } else {
      // s === 0 (or below minimum defined tier) when Master didn't write a 0-success row
      completed[s] = {
        successes: s,
        successLabel: buildSuccessLabel(s),
        title: s === 0 ? 'Nessun Risultato Rilevato' : 'Risultato Parziale',
        description:
          s === 0
            ? 'La prova non ha prodotto abbastanza successi per rilevare informazioni utili.'
            : 'Successi insufficienti per sbloccare i dettagli superiori impostati dal Master.'
      };
    }
  }

  return completed;
}

/**
 * Parses rows from a module sheet tab in the Master Spreadsheet.
 * Supports 1, 2, 3, 4, or 5+ columns, with or without header rows,
 * and NEVER contaminates Master answers with hardcoded default story text.
 */
export function parseModuleTiersFromRows(
  moduleId: string,
  rows: string[][]
): Record<number, ModuleResponseTier> {
  const nonEmptyRows = (rows || []).filter(
    (r) => Array.isArray(r) && r.some((cell) => String(cell ?? '').trim().length > 0)
  );

  if (nonEmptyRows.length === 0) {
    const def = MASTER_MODULE_DEFINITIONS[moduleId.toUpperCase()];
    return def ? { ...def.defaultTiers } : {};
  }

  const firstRow = nonEmptyRows[0].map((c) => String(c ?? '').trim());
  const firstCell = firstRow[0] || '';
  const firstCellLooksLikeDataTier = /^\s*(?:[0-6](?:\+|\s*[-/–]\s*[0-6])?(?:\b|\s|$))/i.test(firstCell);
  const HEADER_KEYWORDS = [
    'SUCCES',
    'TIRO',
    'DADO',
    'DADI',
    'TITOL',
    'STATO',
    'ESITO',
    'RISPOST',
    'DESCRIZ',
    'TESTO',
    'AMBIENT',
    'TELEMETR',
    'DETTAGL',
    'PARAMETR',
    'NOTE',
    'CONSIGL',
    'RISULTAT',
    'EFFETT'
  ];

  const hasHeader =
    !firstCellLooksLikeDataTier &&
    firstRow.some((cell) => {
      const up = cell.toUpperCase();
      return HEADER_KEYWORDS.some((kw) => up.includes(kw));
    });

  const dataRows = hasHeader ? nonEmptyRows.slice(1) : nonEmptyRows;
  if (dataRows.length === 0) {
    return {};
  }

  const maxCols = Math.max(
    ...dataRows.map((r) => {
      let lastNonEmpty = 0;
      r.forEach((c, idx) => {
        if (String(c ?? '').trim().length > 0) lastNonEmpty = idx + 1;
      });
      return lastNonEmpty;
    })
  );

  let succCol = 0;
  let titleCol = -1;
  let descCol = -1;
  let telemCol = -1;
  let notesCol = -1;

  if (maxCols <= 1) {
    succCol = 0;
    descCol = 0;
  } else if (maxCols === 2) {
    // 2-column sheet (e.g., Col A = Successi, Col B = Risposta Master)
    succCol = 0;
    descCol = 1;
  } else if (hasHeader) {
    const headerUp = firstRow.map((c) => c.toUpperCase());
    const findCol = (keywords: string[], exclude: number[]) =>
      headerUp.findIndex(
        (cell, idx) => !exclude.includes(idx) && keywords.some((kw) => cell.includes(kw))
      );

    succCol = findCol(['SUCCES', 'TIRO', 'DAD', 'GRADO', 'LIV'], []);
    if (succCol === -1) succCol = 0;

    descCol = findCol(
      ['RISPOST', 'DESCRIZ', 'TESTO', 'AMBIENT', 'EFFETT', 'DETTAGLIO RISPOSTA'],
      [succCol]
    );
    titleCol = findCol(['TITOL', 'STATO', 'ESITO', 'RISULTAT'], [succCol, descCol]);
    telemCol = findCol(['TELEMETR', 'PARAMETR', 'DATI', 'DETTAGL'], [succCol, descCol, titleCol]);
    notesCol = findCol(['NOTE', 'SILPH', 'CONSIGL', 'EXTRA'], [succCol, descCol, titleCol, telemCol]);

    // If header only matched titleCol (e.g. "Successi | Esito | Note") and no descCol, check if col 2 has body text or use titleCol as main description
    if (descCol === -1 && titleCol !== -1) {
      const unusedTextCol = [1, 2].find(
        (idx) => idx < maxCols && idx !== succCol && idx !== titleCol && idx !== telemCol && idx !== notesCol
      );
      if (unusedTextCol !== undefined) {
        descCol = unusedTextCol;
      } else {
        descCol = titleCol;
        titleCol = -1;
      }
    } else if (descCol === -1 && titleCol === -1) {
      titleCol = 1;
      descCol = 2;
      if (telemCol === -1 && maxCols >= 4) telemCol = 3;
      if (notesCol === -1 && maxCols >= 5) notesCol = 4;
    }
  } else {
    // 3+ columns without header row
    succCol = 0;
    titleCol = 1;
    descCol = 2;
    if (maxCols >= 4) telemCol = 3;
    if (maxCols >= 5) notesCol = 4;
  }

  const parsed: Record<number, ModuleResponseTier> = {};

  dataRows.forEach((row, idx) => {
    const rawSuccStr = String(row[succCol] ?? '').trim();
    const tierNums = parseTierNumbersFromCell(rawSuccStr, idx <= 4 ? idx : undefined);
    if (tierNums.length === 0) return;

    let rawTitle = titleCol >= 0 ? String(row[titleCol] ?? '').trim() : '';
    let rawDesc = descCol >= 0 ? String(row[descCol] ?? '').trim() : '';
    const rawTelem = telemCol >= 0 ? String(row[telemCol] ?? '').trim() : '';
    const rawNotes = notesCol >= 0 ? String(row[notesCol] ?? '').trim() : '';

    if (maxCols <= 1 && rawDesc) {
      // Strip leading "0:", "1 Successo -", etc. when everything was written in column A
      rawDesc = rawDesc.replace(/^\s*\d+\+?\s*(?:success[oi])?\s*[:\-–.]\s*/i, '').trim() || rawDesc;
    }

    // If description cell is empty, check any other unmapped non-empty text column or promote rawTitle
    if (!rawDesc) {
      for (let c = 0; c < row.length; c++) {
        if (c === succCol || c === titleCol || c === telemCol || c === notesCol) continue;
        const candidate = String(row[c] ?? '').trim();
        if (candidate) {
          rawDesc = candidate;
          break;
        }
      }
    }

    if (!rawDesc && rawTitle) {
      rawDesc = rawTitle;
      rawTitle = '';
    }

    if (!rawDesc && !rawTitle) return;

    for (const succNum of tierNums) {
      if (succNum < 0 || succNum > 4) continue;
      parsed[succNum] = {
        successes: succNum,
        successLabel: buildSuccessLabel(succNum),
        title: rawTitle || 'Risposta Master',
        description: rawDesc,
        telemetry: rawTelem || undefined,
        notes: rawNotes || undefined
      };
    }
  });

  if (Object.keys(parsed).length === 0) {
    return {};
  }

  return completeMasterTiers(parsed);
}

function extractSheetNumber(raw: string): number | undefined {
  const s = (raw || '').trim();
  if (!s) return undefined;
  const dotCount = (s.match(/[●⚫◉★]/g) || []).length;
  if (dotCount > 0) return dotCount;
  const m = s.match(/[-+]?\d+(?:[.,]\d+)?/);
  if (!m) return undefined;
  const num = parseFloat(m[0].replace(',', '.'));
  return Number.isNaN(num) ? undefined : num;
}

function classifyDexStat(label: string): { key: string; category: 'combat' | 'social' | 'other' } {
  const up = label.trim().toUpperCase();
  // Social stats
  if (up.includes('TOUGH') || up.includes('GRINTA') || up === 'TOU' || up.includes('DUREZZ')) {
    return { key: 'tough', category: 'social' };
  }
  if (up.includes('COOL') || up.includes('CLASSE') || up === 'COO' || up.includes('CARISM')) {
    return { key: 'cool', category: 'social' };
  }
  if (up.includes('BEAUTY') || up.includes('BELLEZZ') || up === 'BEA') {
    return { key: 'beauty', category: 'social' };
  }
  if (up.includes('CUTE') || up.includes('GRAZIA') || up === 'CUT' || up.includes('TENEREZZ')) {
    return { key: 'cute', category: 'social' };
  }
  if (up.includes('CLEVER') || up.includes('ACUME') || up === 'CLE' || up.includes('ASTUZ')) {
    return { key: 'clever', category: 'social' };
  }

  // Combat & core stats
  if (up.includes('FORZA') || up.includes('STRENGTH') || up === 'STR' || up === 'FOR') {
    return { key: 'strength', category: 'combat' };
  }
  if (up.includes('DESTREZZ') || up.includes('DEXTERITY') || up === 'DEX' || up === 'DES') {
    return { key: 'dexterity', category: 'combat' };
  }
  if (up.includes('VITALIT') || up.includes('VITALITY') || up === 'VIT') {
    return { key: 'vitality', category: 'combat' };
  }
  if ((up.includes('DIF') && up.includes('SPEC')) || up.includes('SP.DEF') || up.includes('SPDEF') || up.includes('SPD')) {
    return { key: 'spDef', category: 'combat' };
  }
  if (up.includes('DIFESA') || up.includes('DEFENSE') || up === 'DEF') {
    return { key: 'def', category: 'combat' };
  }
  if (up.includes('SPECIAL') || up === 'SPEC' || up === 'SPE' || up === 'SPC') {
    return { key: 'special', category: 'combat' };
  }
  if (up.includes('INTUIZ') || up.includes('INSIGHT') || up === 'INS' || up === 'INT') {
    return { key: 'insight', category: 'combat' };
  }
  if (up.includes('INIZIAT') || up.includes('INITIATIVE') || up === 'INIT') {
    return { key: 'initiative', category: 'combat' };
  }
  if (up.includes('VOLONT') || up.includes('WILLPOWER') || up === 'WILL') {
    return { key: 'will', category: 'combat' };
  }

  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'stat';
  return { key: slug, category: 'other' };
}

function normalizeDexSkillKey(label: string): string {
  const up = label.trim().toUpperCase();
  if (up.includes('BRAWL') || up.includes('RISSA') || up.includes('LOTTA')) return 'brawl';
  if (up.includes('CHANNEL') || up.includes('CANAL')) return 'channel';
  if (up.includes('CLASH') || up.includes('SCONTR')) return 'clash';
  if (up.includes('EVASION') || up.includes('SCHIV') || up.includes('DODGE')) return 'evasion';
  if (up.includes('ALERT') || up.includes('ALLERT') || up.includes('RIFLESS')) return 'alert';
  if (up.includes('ATHLET') || up.includes('ATLET')) return 'athletic';
  if (up.includes('NATUR') || up.includes('SOPRAVV') || up.includes('SURVIV')) return 'nature';
  if (up.includes('STEALTH') || up.includes('FURTIV')) return 'stealth';
  if (up.includes('CHARM') || up.includes('FASCIN') || up.includes('PERSUAS')) return 'charm';
  if (up.includes('ETIQUET') || up.includes('ETICHETT') || up.includes('GALATEO')) return 'etiquette';
  if (up.includes('INTIMID')) return 'intimidate';
  if (up.includes('PERFORM') || up.includes('ESIBIZ') || up.includes('INTRATT')) return 'perform';
  return (
    label
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'skill'
  );
}

/**
 * Parses rows from the "DEX" tab in the Master Spreadsheet:
 * - A1:F2: Target Pokemon identity, notes, rank/nature, scanner level
 * - A3:B13: Level 2 effective stats (combat + social)
 * - A15:C18: Level 2/MED HP (Base, Massimi, Attuali)
 * - D3:E14: Level 3 skills
 * - G1:L12: Level 3 Pokemon moves
 */
function parseDexTargetFromRows(rows: string[][], nowStr: string): MasterDexTarget | null {
  if (!rows || rows.length === 0) return null;

  const row0HeaderSlice = (rows[0] || []).slice(0, 6);
  const row1TargetSlice = (rows[1] || []).slice(0, 6);
  const row0HasData = row0HeaderSlice.some((c) => String(c ?? '').trim().length > 0);
  const row1HasData = row1TargetSlice.some((c) => String(c ?? '').trim().length > 0);

  let targetRow: string[] = [];
  if (row0HasData && row1HasData) {
    const row0String = row0HeaderSlice.join(' ').toUpperCase();
    const isHeader = [
      'NOME',
      'SPECIE',
      'POKEMON',
      'POKÉMON',
      'ID',
      'DEX',
      'LIVELLO',
      'RANK',
      'NATURA',
      'FORMA',
      'VARIANTE',
      'NOTE'
    ].some((kw) => row0String.includes(kw));
    targetRow = isHeader ? row1TargetSlice : row0HeaderSlice;
  } else if (row0HasData) {
    targetRow = row0HeaderSlice;
  } else if (row1HasData) {
    targetRow = row1TargetSlice;
  } else {
    const firstNonEmpty = rows.find((r) => Array.isArray(r) && r.slice(0, 6).some((c) => String(c ?? '').trim().length > 0));
    targetRow = firstNonEmpty ? firstNonEmpty.slice(0, 6) : [];
  }

  let pokemonName = String(targetRow[0] || '').trim();
  let dexNumber = String(targetRow[1] || '').trim();
  const variant = String(targetRow[2] || '').trim() || 'Standard';
  const contextNotes = String(targetRow[3] || '').trim();
  const rawRankNature = String(targetRow[4] || '').trim();
  const rawDexLevel = String(targetRow[5] || '').trim();

  if (!pokemonName && dexNumber) {
    pokemonName = dexNumber;
    dexNumber = '';
  }

  if (!pokemonName) return null;

  const parsedRN = parseRankAndNatureFromText(rawRankNature || 'Standard / Decisa');
  const rankName = parsedRN.matchedRank.name;
  const natureName = parsedRN.matchedNature.italianName;
  const rankNatureFormatted = rawRankNature || `${rankName} / ${natureName}`;

  let dexLevel: 1 | 2 | 3 | undefined = undefined;
  if (rawDexLevel) {
    const numMatch = rawDexLevel.match(/[123]/);
    if (numMatch) {
      dexLevel = parseInt(numMatch[0], 10) as 1 | 2 | 3;
    }
  }

  // 1. Level 2 Effective Stats from A3:B13 (0-indexed rows 2..12, cols 0..1)
  const sheetStats: MasterDexStatEntry[] = [];
  for (let r = 2; r <= 12; r++) {
    const row = rows[r] || [];
    const label = String(row[0] ?? '').trim();
    const val = String(row[1] ?? '').trim();
    if (!label && !val) continue;

    const num = extractSheetNumber(val);
    const labelUp = label.toUpperCase();
    const valUp = val.toUpperCase();
    const looksLikeStatHeader =
      num === undefined &&
      (!val ||
        ['VALORE', 'PUNTI', 'DOTS', 'STAT', 'LIVELLO', 'VAL'].some((kw) => valUp.includes(kw)) ||
        ['STATISTIC', 'ATTRIBUT', 'SOCIAL', 'COMBATT'].some((kw) => labelUp.includes(kw)));
    if (looksLikeStatHeader) continue;

    const normalizedStatLabel = labelUp.replace(/[^A-Z]/g, '');
    if (['ACC', 'ACCURACY', 'ACCURATEZZA', 'PRECISION', 'PRECISIONE'].includes(normalizedStatLabel)) {
      continue;
    }

    if (label && (val !== '' || num !== undefined)) {
      const { key, category } = classifyDexStat(label);
      sheetStats.push({
        key,
        label,
        value: val || String(num ?? ''),
        numericValue: num,
        category
      });
    }
  }

  // 2. Level 2 / MED HP from A15:C18 (0-indexed rows 14..17, cols 0..2)
  const sheetHp: MasterDexHpInfo = {};
  const hpSlice = [14, 15, 16, 17].map((r) => [
    String(rows[r]?.[0] ?? '').trim(),
    String(rows[r]?.[1] ?? '').trim(),
    String(rows[r]?.[2] ?? '').trim()
  ]);

  // First detect horizontal header row in A15:C18 (e.g. HP Base | HP Massimi | HP Attuali)
  for (let i = 0; i < hpSlice.length - 1; i++) {
    const hdr = hpSlice[i];
    const next = hpSlice[i + 1];
    const matchedCols = hdr.map((cell) => {
      const up = cell.toUpperCase();
      if (up.includes('BASE')) return 'base';
      if (up.includes('MASSIM') || up.includes('MAX')) return 'max';
      if (up.includes('ATTUAL') || up.includes('CURRENT') || up.includes('CORRENT') || up.includes('RIMAN')) return 'current';
      return null;
    });
    const matchedCount = matchedCols.filter(Boolean).length;
    if (matchedCount >= 2 && next.some((c) => extractSheetNumber(c) !== undefined || c.length > 0)) {
      matchedCols.forEach((kind, colIdx) => {
        const cellVal = next[colIdx];
        if (!cellVal) return;
        if (kind === 'base' && !sheetHp.baseHp) sheetHp.baseHp = cellVal;
        if (kind === 'max' && !sheetHp.maxHp) sheetHp.maxHp = cellVal;
        if (kind === 'current' && !sheetHp.currentHp) sheetHp.currentHp = cellVal;
      });
    }
  }

  // Scan rows vertically for label -> value pairs (e.g. A16="HP Base", B16="4")
  for (const row of hpSlice) {
    const c0Up = row[0].toUpperCase();
    const c1Up = row[1].toUpperCase();
    const rowText = `${c0Up} ${c1Up}`;

    // Skip horizontal header row if it had no numeric value on this row
    const hasNumInRow = row.some((c) => extractSheetNumber(c) !== undefined);
    if (!hasNumInRow && (rowText.includes('BASE') && (rowText.includes('MAX') || rowText.includes('MASSIM')))) {
      continue;
    }

    const pickRightmostOrNextValue = (labelIdx: number): string => {
      for (let c = labelIdx + 1; c <= 2; c++) {
        if (row[c] && (extractSheetNumber(row[c]) !== undefined || !['BASE', 'MAX', 'MASSIMI', 'ATTUALI'].includes(row[c].toUpperCase()))) {
          return row[c];
        }
      }
      return '';
    };

    if ((c0Up.includes('BASE') || c1Up.includes('BASE')) && !sheetHp.baseHp) {
      const val = pickRightmostOrNextValue(c1Up.includes('BASE') ? 1 : 0);
      if (val) sheetHp.baseHp = val;
    } else if (
      (c0Up.includes('MASSIM') || c0Up.includes('MAX') || c1Up.includes('MASSIM') || c1Up.includes('MAX')) &&
      !sheetHp.maxHp
    ) {
      const idx = c1Up.includes('MASSIM') || c1Up.includes('MAX') ? 1 : 0;
      const val = pickRightmostOrNextValue(idx);
      if (val) sheetHp.maxHp = val;
    } else if (
      (c0Up.includes('ATTUAL') ||
        c0Up.includes('CURRENT') ||
        c0Up.includes('CORRENT') ||
        c0Up.includes('RIMAN') ||
        c1Up.includes('ATTUAL') ||
        c1Up.includes('CURRENT') ||
        c1Up.includes('CORRENT')) &&
      !sheetHp.currentHp
    ) {
      const idx =
        c1Up.includes('ATTUAL') || c1Up.includes('CURRENT') || c1Up.includes('CORRENT') ? 1 : 0;
      const val = pickRightmostOrNextValue(idx);
      if (val) sheetHp.currentHp = val;
    }
  }

  // Fallback if numbers were placed without explicit Base/Max/Attuali labels
  if (!sheetHp.baseHp && !sheetHp.maxHp && !sheetHp.currentHp) {
    const numericVals: string[] = [];
    for (const row of hpSlice) {
      for (const cell of row) {
        if (extractSheetNumber(cell) !== undefined) {
          numericVals.push(cell);
        }
      }
    }
    if (numericVals[0]) sheetHp.baseHp = numericVals[0];
    if (numericVals[1]) sheetHp.maxHp = numericVals[1];
    if (numericVals[2]) sheetHp.currentHp = numericVals[2];
  }

  // 3. Level 3 Skills from D3:E14 (0-indexed rows 2..13, cols 3..4)
  const sheetSkills: MasterDexSkillEntry[] = [];
  for (let r = 2; r <= 13; r++) {
    const row = rows[r] || [];
    const label = String(row[3] ?? '').trim();
    const val = String(row[4] ?? '').trim();
    if (!label && !val) continue;

    const num = extractSheetNumber(val);
    const labelUp = label.toUpperCase();
    const valUp = val.toUpperCase();
    const looksLikeSkillHeader =
      num === undefined &&
      (!val ||
        ['VALORE', 'PUNTI', 'DOTS', 'LIVELLO', 'VAL'].some((kw) => valUp.includes(kw)) ||
        labelUp === 'SKILL' ||
        labelUp === 'SKILLS' ||
        labelUp.includes('ABILIT'));
    if (looksLikeSkillHeader) continue;

    if (label && (val !== '' || num !== undefined)) {
      sheetSkills.push({
        key: normalizeDexSkillKey(label),
        label,
        value: val || String(num ?? '0'),
        numericValue: num
      });
    }
  }

  // 4. Level 3 Moves from G1:L12 (0-indexed rows 0..11, cols 6..11)
  const rawMoveRows = Array.from({ length: 12 }, (_, r) =>
    Array.from({ length: 6 }, (__, offset) => String(rows[r]?.[6 + offset] ?? '').trim())
  ).filter((r) => r.some((cell) => cell.length > 0));

  const sheetMoves: MasterDexMoveEntry[] = [];
  if (rawMoveRows.length > 0) {
    let startIdx = 0;
    let cName = 0;
    let cType = 1;
    let cCat = 2;
    let cAcc = 3;
    let cDmg = 4;
    let cEff = 5;

    // Skip a single-cell section banner row if present (e.g. "MOSSE DEL POKÉMON")
    const firstNonEmptyCells = rawMoveRows[0].filter(Boolean);
    if (
      firstNonEmptyCells.length === 1 &&
      ['MOSSE', 'MOVES', 'ATTACCHI'].some((kw) => firstNonEmptyCells[0].toUpperCase().includes(kw))
    ) {
      startIdx = 1;
    }

    if (rawMoveRows[startIdx]) {
      const hdrRow = rawMoveRows[startIdx].map((c) => c.toUpperCase());
      const headerMatches = hdrRow.filter((cell) =>
        ['MOSS', 'MOVE', 'NOME', 'NAME', 'TIPO', 'TYPE', 'CAT', 'ACC', 'PREC', 'POOL', 'DANN', 'DMG', 'POT', 'POW', 'EFF', 'NOTE', 'DESC', 'BERSAGL', 'TARGET'].some((kw) =>
          cell.includes(kw)
        )
      ).length;

      if (headerMatches >= 2) {
        const findMoveCol = (kws: string[], fallback: number) => {
          const found = hdrRow.findIndex((c) => kws.some((kw) => c.includes(kw)));
          return found !== -1 ? found : fallback;
        };
        cName = findMoveCol(['MOSS', 'MOVE', 'NOME', 'NAME'], 0);
        cType = findMoveCol(['TIPO', 'TYPE'], 1);
        cCat = findMoveCol(['CAT'], 2);
        cAcc = findMoveCol(['ACC', 'PREC', 'POOL', 'DADI'], 3);
        cDmg = findMoveCol(['DANN', 'DMG', 'POT', 'POW'], 4);
        cEff = findMoveCol(['EFF', 'NOTE', 'DESC', 'BERSAGL', 'TARGET'], 5);
        startIdx += 1;
      }
    }

    for (let i = startIdx; i < rawMoveRows.length; i++) {
      const mRow = rawMoveRows[i];
      const moveName = (mRow[cName] || '').trim();
      if (!moveName) continue;
      const moveNameUp = moveName.toUpperCase();
      if (['NOME', 'NAME', 'MOSSA', 'MOSSE', 'MOVES'].includes(moveNameUp)) continue;

      sheetMoves.push({
        name: moveName,
        type: (mRow[cType] || '').trim() || undefined,
        category: (mRow[cCat] || '').trim() || undefined,
        accuracy: (mRow[cAcc] || '').trim() || undefined,
        damage: (mRow[cDmg] || '').trim() || undefined,
        effect: (mRow[cEff] || '').trim() || undefined
      });
    }
  }

  return {
    pokemonName,
    dexNumber: dexNumber || (pokemonName.startsWith('#') ? pokemonName : ''),
    variant,
    contextNotes,
    rankNature: rankNatureFormatted,
    rank: rankName,
    nature: natureName,
    dexLevel,
    levelStatus: rankNatureFormatted,
    sheetStats: sheetStats.length > 0 ? sheetStats : undefined,
    sheetHp:
      sheetHp.baseHp || sheetHp.maxHp || sheetHp.currentHp ? sheetHp : undefined,
    sheetSkills: sheetSkills.length > 0 ? sheetSkills : undefined,
    sheetMoves: sheetMoves.length > 0 ? sheetMoves : undefined,
    source: 'google_sheets',
    lastUpdated: nowStr
  };
}

/**
 * Fetches the master responses for a given module.
 * Priority:
 * 1. Direct Google Sheets read (if user has Drive/Sheets access to the Master Sheet; if user is Master, auto-syncs to Firestore)
 * 2. Firestore Cloud Master mirror (automatic for all other Google accounts even when the Master Sheet is private!)
 * 3. Sheet-specific local cache
 * 4. Campaign default fallback
 */
export async function fetchMasterModuleTiers(
  accessToken: string | null | undefined,
  spreadsheetId: string | null | undefined,
  moduleId: string
): Promise<{
  tiers: Record<number, ModuleResponseTier>;
  source: MasterDataSource;
  lastUpdated: string;
  errorReason?: string;
}> {
  const normId = moduleId.trim().toUpperCase();
  const def = MASTER_MODULE_DEFINITIONS[normId];
  const nowStr = `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}:${String(new Date().getSeconds()).padStart(2, '0')}`;

  const effectiveId = spreadsheetId || getMasterSpreadsheetId();
  const cleanId = extractSpreadsheetId(effectiveId);

  let token = accessToken;
  if (!token) {
    token = await getAccessToken();
  }

  let sheetErrorReason: string | undefined;

  // 1. Try reading directly from Google Sheets if OAuth token is present
  if (cleanId && token) {
    try {
      let targetTab = def?.tabName || normId;
      try {
        const titles = await getSpreadsheetTabTitles(token, cleanId);
        const resolved = resolveMatchingTabName(normId, titles);
        if (resolved) targetTab = resolved;
      } catch (metaErr: any) {
        if (metaErr?.status === 401) {
          const { invalidateAccessToken } = await import('./googleAuth');
          invalidateAccessToken();
          sheetErrorReason = 'token_expired';
        } else if (metaErr?.status === 403 || metaErr?.status === 404) {
          sheetErrorReason = 'permission_denied';
        }
      }

      if (!sheetErrorReason) {
        const escTab = targetTab.replace(/'/g, "''");
        const range = encodeURIComponent(`'${escTab}'!A1:G30`);
        const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${range}`;

        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` }
        });

        if (res.ok) {
          const data = await res.json();
          const rows: string[][] = data.values || [];
          if (rows.length > 0) {
            const tiers = parseModuleTiersFromRows(normId, rows);
            if (Object.keys(tiers).length > 0) {
              const payload = {
                tiers,
                source: 'google_sheets' as const,
                lastUpdated: nowStr
              };

              try {
                localStorage.setItem(
                  `pokelar_cache_master_${cleanId}_${normId}`,
                  JSON.stringify(payload)
                );
              } catch {
                // ignore
              }

              return payload;
            }
          }
        } else {
          if (res.status === 401) {
            const { invalidateAccessToken } = await import('./googleAuth');
            invalidateAccessToken();
            sheetErrorReason = 'token_expired';
          } else if (res.status === 403 || res.status === 404) {
            sheetErrorReason = 'permission_denied';
          } else {
            sheetErrorReason = `http_${res.status}`;
          }
        }
      }
    } catch (err) {
      console.warn(`Direct Master sheet fetch notice for ${normId}:`, err);
    }
  }

  // 2. Cloudways MySQL DB Master fallback (works for EVERY authenticated player account!)
  try {
    const { fetchMasterModuleFromCloudDb } = await import('./cloudDbClient');
    const cloudData = await fetchMasterModuleFromCloudDb(normId);
    if (cloudData?.tiers && Object.keys(cloudData.tiers).length > 0) {
      const completed = completeMasterTiers(cloudData.tiers);
      return {
        tiers: completed,
        source: 'cloudways_db',
        lastUpdated: cloudData.lastUpdated || nowStr
      };
    }
  } catch (cloudErr) {
    console.warn(`Cloudways DB Master fallback notice for ${normId}:`, cloudErr);
  }

  // 3. Sheet-keyed local cache
  if (cleanId) {
    try {
      const cached = localStorage.getItem(`pokelar_cache_master_${cleanId}_${normId}`);
      if (cached) {
        return JSON.parse(cached);
      }
    } catch {
      // ignore
    }
  }

  // 4. Final default fallback
  return {
    tiers: def ? def.defaultTiers : {},
    source: 'campaign_default',
    lastUpdated: nowStr,
    errorReason: sheetErrorReason
  };
}

export interface MasterDexStatEntry {
  key: string;
  label: string;
  value: string;
  numericValue?: number;
  category: 'combat' | 'social' | 'other';
}

export interface MasterDexHpInfo {
  baseHp?: string;
  maxHp?: string;
  currentHp?: string;
}

export interface MasterDexSkillEntry {
  key: string;
  label: string;
  value: string;
  numericValue?: number;
}

export interface MasterDexMoveEntry {
  name: string;
  type?: string;
  category?: string;
  accuracy?: string;
  damage?: string;
  effect?: string;
}

export interface MasterDexTarget {
  pokemonName: string;
  dexNumber: string;
  variant?: string;
  contextNotes?: string;
  rankNature?: string;
  rank?: string;
  nature?: string;
  dexLevel?: 1 | 2 | 3;
  levelStatus?: string;
  sheetStats?: MasterDexStatEntry[];
  sheetHp?: MasterDexHpInfo;
  sheetSkills?: MasterDexSkillEntry[];
  sheetMoves?: MasterDexMoveEntry[];
  source: MasterDataSource;
  lastUpdated: string;
}

/**
 * Fetches the active Pokémon target set by the Master in the Master Google Sheet "DEX" tab,
 * with automatic Firestore Cloud Master fallback for all player accounts.
 */
export async function fetchMasterDexTarget(
  accessToken: string | null | undefined,
  spreadsheetId: string | null | undefined
): Promise<MasterDexTarget> {
  const effectiveId = spreadsheetId || getMasterSpreadsheetId();
  const cleanId = extractSpreadsheetId(effectiveId);
  const nowStr = `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}:${String(new Date().getSeconds()).padStart(2, '0')}`;
  let token = accessToken;
  if (!token) {
    token = await getAccessToken();
  }

  const defaultFallback: MasterDexTarget = {
    pokemonName: 'Scyther',
    dexNumber: '#123',
    variant: 'Forma Selvatica Kanto',
    contextNotes: 'Esemplare maschio territoriale appostato tra la vegetazione fitta con lame affilate.',
    rankNature: 'Standard / Decisa',
    rank: 'Standard',
    nature: 'Decisa',
    dexLevel: 1,
    levelStatus: 'Standard / Decisa',
    source: 'campaign_default',
    lastUpdated: nowStr
  };

  // 1. Direct Google Sheets read
  if (cleanId && token) {
    try {
      let targetTab = 'DEX';
      try {
        const titles = await getSpreadsheetTabTitles(token, cleanId);
        const resolved = resolveMatchingTabName('DEX', titles);
        if (resolved) targetTab = resolved;
      } catch (metaErr: any) {
        if (metaErr?.status === 401) {
          const { invalidateAccessToken } = await import('./googleAuth');
          invalidateAccessToken();
        }
      }

      const escTab = targetTab.replace(/'/g, "''");
      const range = encodeURIComponent(`'${escTab}'!A1:M25`);
      const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${range}`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (res.ok) {
        const data = await res.json();
        const parsedTarget = parseDexTargetFromRows(data.values || [], nowStr);
        if (parsedTarget) {
          try {
            localStorage.setItem(
              `pokelar_cache_master_${cleanId}_DEX_TARGET`,
              JSON.stringify(parsedTarget)
            );
          } catch {
            // ignore
          }

          return parsedTarget;
        }
      } else if (res.status === 401) {
        const { invalidateAccessToken } = await import('./googleAuth');
        invalidateAccessToken();
      }
    } catch (e) {
      console.warn('Direct Master DEX target fetch notice:', e);
    }
  }

  // 2. Cloudways MySQL DB Master fallback
  try {
    const { fetchMasterModuleFromCloudDb } = await import('./cloudDbClient');
    const cloudData = await fetchMasterModuleFromCloudDb('DEX');
    if (cloudData?.dexTarget) {
      return {
        ...cloudData.dexTarget,
        source: 'cloudways_db',
        lastUpdated: cloudData.lastUpdated || nowStr
      };
    }
  } catch (cloudErr) {
    console.warn('Cloudways DB Master DEX fallback notice:', cloudErr);
  }

  // 3. Sheet-specific local cache
  if (cleanId) {
    try {
      const cached = localStorage.getItem(`pokelar_cache_master_${cleanId}_DEX_TARGET`);
      if (cached) return JSON.parse(cached);
    } catch {
      // ignore
    }
  }

  return defaultFallback;
}

/**
 * Batch-reads all 10 Master tabs + 5 Encyclopedias from the Google Sheet in a minimal batch
 * and saves everything atomically to Cloudways MySQL via /api/master/sync.
 */
export async function syncAllMasterModulesToFirestore(
  accessToken: string,
  spreadsheetId: string
): Promise<{
  syncedModules: string[];
  sheetReadable: boolean;
  errorStatus?: number;
  encyclopedias?: MasterEncyclopediasData;
  dbSynced?: boolean;
  dbError?: string;
}> {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId || !accessToken) {
    return { syncedModules: [], sheetReadable: false };
  }

  let availableTitles: string[] = [];
  try {
    sheetTabsCache.delete(cleanId);
    availableTitles = await getSpreadsheetTabTitles(accessToken, cleanId);
  } catch (err: any) {
    return {
      syncedModules: [],
      sheetReadable: false,
      errorStatus: err?.status
    };
  }

  const { isCurrentUserMaster } = await import('./googleAuth');
  const { syncMasterToCloudDb } = await import('./cloudDbClient');

  const moduleKeys = Object.keys(MASTER_MODULE_DEFINITIONS);
  const matchedTabs: { moduleId: string; tabTitle: string }[] = [];

  for (const modId of moduleKeys) {
    const resolved = resolveMatchingTabName(modId, availableTitles);
    if (resolved) {
      matchedTabs.push({ moduleId: modId, tabTitle: resolved });
    }
  }

  const nowStr = `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}:${String(new Date().getSeconds()).padStart(2, '0')}`;
  const syncedModules: string[] = [];
  const moduleResponsesToPush: Record<string, Record<number, ModuleResponseTier>> = {};
  let dexTargetToPush: MasterDexTarget | undefined;

  if (matchedTabs.length > 0) {
    const rangesParams = matchedTabs
      .map(({ moduleId, tabTitle }) => {
        const esc = tabTitle.replace(/'/g, "''");
        const cellRange = moduleId === 'DEX' ? 'A1:M25' : 'A1:G30';
        return `ranges=${encodeURIComponent(`'${esc}'!${cellRange}`)}`;
      })
      .join('&');

    const batchUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values:batchGet?${rangesParams}`;
    const batchRes = await fetch(batchUrl, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });

    if (!batchRes.ok) {
      return {
        syncedModules: [],
        sheetReadable: false,
        errorStatus: batchRes.status
      };
    }

    const batchData = await batchRes.json();
    const valueRanges: any[] = batchData.valueRanges || [];

    for (let i = 0; i < matchedTabs.length; i++) {
      const { moduleId } = matchedTabs[i];
      const rows: string[][] = valueRanges[i]?.values || [];
      if (rows.length === 0) continue;

      if (moduleId === 'DEX') {
        const dexTarget = parseDexTargetFromRows(rows, nowStr);
        if (dexTarget) {
          try {
            localStorage.setItem(
              `pokelar_cache_master_${cleanId}_DEX_TARGET`,
              JSON.stringify(dexTarget)
            );
          } catch {}
          dexTargetToPush = dexTarget;
          syncedModules.push('DEX');
        }
      } else {
        const tiers = parseModuleTiersFromRows(moduleId, rows);
        if (Object.keys(tiers).length > 0) {
          try {
            localStorage.setItem(
              `pokelar_cache_master_${cleanId}_${moduleId}`,
              JSON.stringify({
                tiers,
                source: 'google_sheets',
                lastUpdated: nowStr
              })
            );
          } catch {}
          moduleResponsesToPush[moduleId] = tiers;
          syncedModules.push(moduleId);
        }
      }
    }
  }

  let encData: MasterEncyclopediasData | undefined;
  try {
    encData = await fetchMasterEncyclopediasFromSheet(accessToken, cleanId, {
      forceRefresh: true,
      skipFirestoreFallback: true
    });
    if (encData.tabsConnected.items && encData.items && encData.items.length > 0) {
      syncedModules.push('Enciclopedia Strumenti');
    }
    if (encData.tabsConnected.warehouse && encData.warehouse && encData.warehouse.length > 0) {
      syncedModules.push('Magazzino Silph');
    }
    if (encData.tabsConnected.mensa && encData.mensa && encData.mensa.length > 0) {
      syncedModules.push('Mensa');
    }
    if (encData.tabsConnected.moves && encData.moves && encData.moves.length > 0) {
      syncedModules.push('Enciclopedia Mosse');
    }
    if (encData.tabsConnected.abilities && encData.abilities && encData.abilities.length > 0) {
      syncedModules.push('Enciclopedia Abilità');
    }
  } catch {
    // Non-blocking if encyclopedia tabs don't exist yet
  }

  let dbSynced = false;
  let dbError: string | undefined;
  if (isCurrentUserMaster()) {
    const pushRes = await syncMasterToCloudDb({
      masterSpreadsheetId: cleanId,
      moduleResponses: moduleResponsesToPush,
      dexTarget: dexTargetToPush,
      encyclopedias: encData
        ? {
            items: encData.items,
            warehouse: encData.warehouse,
            mensa: encData.mensa,
            moves: encData.moves,
            movePropertyNotes: encData.movePropertyNotes,
            abilities: encData.abilities
          }
        : undefined
    });
    dbSynced = pushRes.ok;
    dbError = pushRes.error;
  }

  return { syncedModules, sheetReadable: true, encyclopedias: encData, dbSynced, dbError };
}

/**
 * Initializes or verifies all module tabs (including DEX) in the Master Admin Google Sheet.
 * If tabs already exist, leaves their existing rows untouched.
 * If tabs do not exist, creates them and seeds with default response tables.
 */
export async function initializeAllMasterModuleSheets(
  accessToken: string,
  spreadsheetId: string
): Promise<{ created: string[]; existing: string[] }> {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  const created: string[] = [];
  const existing: string[] = [];

  if (!cleanId || !accessToken) {
    throw new Error('ID Foglio o token di autenticazione non valido.');
  }

  const moduleKeys = Object.keys(MASTER_MODULE_DEFINITIONS);
  const standardHeaders = [
    'Successi',
    'Titolo / Esito',
    'Risposta Ambientale (Descrizione Master)',
    'Telemetria & Parametri',
    'Note Operative Silph'
  ];
  const dexHeaders = [
    'Specie / Nome Pokémon',
    'ID Dex (#)',
    'Forma / Variante',
    'Note Master / Contesto Incontro',
    'Rank / Natura',
    'Livello Scanner DEX (1-3)'
  ];

  for (const modKey of moduleKeys) {
    const def = MASTER_MODULE_DEFINITIONS[modKey];
    let headers = standardHeaders;
    let initialRows: string[][] = [];

    if (modKey === 'DEX') {
      headers = dexHeaders;
      initialRows = [
        [
          'Scyther',
          '#123',
          'Forma Selvatica Kanto',
          'Esemplare maschio territoriale appostato tra la vegetazione fitta con lame affilate.',
          'Standard / Decisa',
          'Livello 1'
        ]
      ];
    } else {
      for (let s = 0; s <= 4; s++) {
        const tier = def.defaultTiers[s];
        if (tier) {
          initialRows.push([
            tier.successLabel,
            tier.title,
            tier.description,
            tier.telemetry || '',
            tier.notes || ''
          ]);
        }
      }
    }

    const res = await ensureSheetExists(accessToken, cleanId, def.tabName, headers, initialRows);
    if (res) {
      created.push(def.tabName);
    } else {
      existing.push(def.tabName);
    }
  }

  // Immediately publish initialized/existing tabs to Firestore if Master
  await syncAllMasterModulesToFirestore(accessToken, cleanId);

  return { created, existing };
}

// ============================================================================
// MASTER ENCYCLOPEDIAS & MAGAZZINO SILPH (Google Sheets <-> PokéLar)
// ============================================================================

export type MasterEncyclopediaId = 'ITEMS' | 'WAREHOUSE' | 'MENSA' | 'MOVES' | 'ABILITIES';

export interface MensaItemEntry extends ItalianItemEntry {
  scorta?: number;
}

export interface MasterEncyclopediaDef {
  id: MasterEncyclopediaId;
  tabName: string;
  label: string;
  aliases: string[];
  headers: string[];
}

export const MASTER_ENCYCLOPEDIA_DEFINITIONS: Record<MasterEncyclopediaId, MasterEncyclopediaDef> = {
  ITEMS: {
    id: 'ITEMS',
    tabName: 'Enciclopedia Strumenti',
    label: 'Enciclopedia Strumenti',
    aliases: ['ENCICLOPEDIA STRUMENTI', 'STRUMENTI ENCICLOPEDIA', 'ENCICLOPEDIA OGGETTI'],
    headers: ['Nome', 'Categoria', 'Costo', 'Descrizione', 'Effetto & Meccanica GDR', 'URL Immagine']
  },
  WAREHOUSE: {
    id: 'WAREHOUSE',
    tabName: 'Magazzino Silph',
    label: 'Magazzino Silph',
    aliases: ['MAGAZZINO SILPH', 'MAGAZZINO'],
    headers: [
      'Nome',
      'Reparto',
      'Scorta Iniziale',
      'Impiego Silph',
      'Descrizione',
      'Effetto & Meccanica GDR',
      'URL Immagine'
    ]
  },
  MENSA: {
    id: 'MENSA',
    tabName: 'Mensa',
    label: 'Mensa',
    aliases: ['MENSA', 'MENSA SILPH', 'CIBO', 'RISTORO'],
    headers: ['Nome', 'Categoria', 'Costo', 'Scorta', 'Descrizione', 'Effetto & Meccanica GDR', 'URL Immagine']
  },
  MOVES: {
    id: 'MOVES',
    tabName: 'Enciclopedia Mosse',
    label: 'Enciclopedia Mosse',
    aliases: ['ENCICLOPEDIA MOSSE', 'MOSSE'],
    headers: [
      'Nome',
      'Nome EN',
      'Tipo',
      'Categoria',
      'Potenza',
      'Stat Danno',
      'Riserva di danno',
      'Precisione',
      'Stat Accuracy',
      'Abilità Accuracy',
      'Formula Accuracy',
      'PP',
      'Priorità',
      'Bersaglio',
      'Descrizione',
      'Effetto',
      'Proprietà',
      'Commenti'
    ]
  },
  ABILITIES: {
    id: 'ABILITIES',
    tabName: 'Enciclopedia Abilità',
    label: 'Enciclopedia Abilità',
    aliases: ['ENCICLOPEDIA ABILITA', 'ENCICLOPEDIA ABILITÀ', 'ABILITA', 'ABILITÀ'],
    headers: ['Nome', 'Nome EN', 'Tipo', 'Innesco / Trigger', 'Descrizione']
  }
};

export interface MovePropertyNoteEntry {
  label: string;
  comment: string;
}

export interface MasterEncyclopediasData {
  items?: ItalianItemEntry[];
  warehouse?: MagazzinoSilphItem[];
  mensa?: MensaItemEntry[];
  moves?: ItalianMoveEntry[];
  movePropertyNotes?: MovePropertyNoteEntry[];
  abilities?: ItalianAbilityEntry[];
  source: MasterDataSource;
  lastUpdated: string;
  tabsConnected: {
    items: boolean;
    warehouse: boolean;
    mensa: boolean;
    moves: boolean;
    abilities: boolean;
  };
}

function normalizeTabLabelForMatch(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
}

function resolveEncyclopediaTabName(
  encId: MasterEncyclopediaId,
  availableTitles: string[]
): string | null {
  const def = MASTER_ENCYCLOPEDIA_DEFINITIONS[encId];
  const normAliases = def.aliases.map(normalizeTabLabelForMatch);

  // 1. Exact accent-insensitive match
  for (const alias of normAliases) {
    const exact = availableTitles.find((t) => normalizeTabLabelForMatch(t) === alias);
    if (exact) return exact;
  }

  // 2. Partial match
  for (const alias of normAliases) {
    const partial = availableTitles.find((t) => normalizeTabLabelForMatch(t).includes(alias));
    if (partial) return partial;
  }

  return null;
}

export function getDeduplicatedMovesDatabase(): ItalianMoveEntry[] {
  const seen = new Set<string>();
  const out: ItalianMoveEntry[] = [];
  for (const m of ITALIAN_MOVES_DATABASE) {
    const key = (m.id || m.name).trim().toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(m);
    }
  }
  return out;
}

export function getDeduplicatedAbilitiesDatabase(): ItalianAbilityEntry[] {
  const seen = new Set<string>();
  const out: ItalianAbilityEntry[] = [];
  for (const a of ITALIAN_ABILITIES_DATABASE) {
    const key = (a.id || a.nameEn || a.name).trim().toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(a);
    }
  }
  return out;
}

function findHeaderCol(headerNorm: string[], keywords: string[], exclude: number[] = []): number {
  return headerNorm.findIndex(
    (cell, idx) => !exclude.includes(idx) && keywords.some((kw) => cell.includes(kw))
  );
}

function parseMasterItemsFromRows(rows: string[][], formulaRows?: string[][]): ItalianItemEntry[] {
  const indexedNonEmpty = (rows || [])
    .map((r, originalIdx) => ({ r, originalIdx }))
    .filter(({ r }) => Array.isArray(r) && r.some((c) => String(c ?? '').trim().length > 0));
  if (indexedNonEmpty.length === 0) return [];

  let headerIdxInNonEmpty = -1;
  let headerNorm: string[] = [];
  for (let i = 0; i < Math.min(indexedNonEmpty.length, 4); i++) {
    const norm = indexedNonEmpty[i].r.map((c) => normalizeTabLabelForMatch(String(c ?? '')));
    const looksLikeHeader = norm.some((c) =>
      ['NOME', 'STRUMENTO', 'OGGETTO', 'CATEGORIA', 'DESCRIZ', 'DESCR', 'EFFETT', 'IMMAGIN', 'URL'].some((kw) =>
        c.includes(kw)
      )
    );
    if (looksLikeHeader) {
      headerIdxInNonEmpty = i;
      headerNorm = norm;
      break;
    }
  }

  const hasHeader = headerIdxInNonEmpty >= 0;
  const dataEntries = hasHeader
    ? indexedNonEmpty.slice(headerIdxInNonEmpty + 1)
    : indexedNonEmpty;
  if (dataEntries.length === 0) return [];

  let nameCol = 0;
  let catCol = 1;
  let costCol = 2;
  let descCol = 3;
  let effCol = 4;
  let imgCol = 5;

  if (hasHeader) {
    const nCol = findHeaderCol(headerNorm, ['NOME', 'STRUMENTO', 'OGGETTO', 'ITEM', 'ARTICOLO']);
    if (nCol >= 0) nameCol = nCol;

    const cCol = findHeaderCol(headerNorm, ['CATEGORIA', 'TIPO', 'REPARTO', 'CLASSE', 'GRUPPO'], [nameCol]);
    catCol = cCol;

    const pCol = findHeaderCol(headerNorm, ['COSTO', 'PREZZO', 'VALORE', 'PUNTI'], [nameCol, catCol]);
    costCol = pCol;

    const dCol = findHeaderCol(
      headerNorm,
      ['DESCRIZ', 'DESCR', 'DESC', 'INFO', 'TESTO', 'FLAVOR', 'DETTAGL', 'SPIEGAZ'],
      [nameCol, catCol, costCol]
    );
    descCol = dCol;

    const eCol = findHeaderCol(
      headerNorm,
      ['EFFETT', 'MECCANIC', 'GDR', 'RPG', 'REGOL', 'USO', 'FUNZIONE'],
      [nameCol, catCol, costCol, descCol]
    );
    effCol = eCol;

    const iCol = findHeaderCol(
      headerNorm,
      ['URL', 'IMMAGIN', 'ICONA', 'SPRITE', 'IMAGE', 'IMG', 'FOTO', 'LINK'],
      [nameCol, catCol, costCol, descCol, effCol]
    );
    imgCol = iCol;
  }

  const seenKeys = new Set<string>();
  const out: ItalianItemEntry[] = [];

  dataEntries.forEach(({ r: row, originalIdx }, idx) => {
    const rawName = String(row[nameCol] ?? '').trim();
    if (!rawName) return;

    const name = translateItemNameToItalian(rawName);
    const ref = findPokeroleItemReference(rawName) || findPokeroleItemReference(name);

    const rawCat = catCol >= 0 ? String(row[catCol] ?? '').trim() : '';
    const rawCost = costCol >= 0 ? String(row[costCol] ?? '').trim() : '';
    const rawDesc = descCol >= 0 ? String(row[descCol] ?? '').trim() : '';
    const rawEff = effCol >= 0 ? String(row[effCol] ?? '').trim() : '';
    let rawImg = imgCol >= 0 ? String(row[imgCol] ?? '').trim() : '';

    if (!rawImg && imgCol >= 0 && formulaRows && formulaRows[originalIdx]) {
      const formulaCell = String(formulaRows[originalIdx][imgCol] ?? '').trim();
      if (formulaCell) {
        rawImg = normalizeExternalItemImageUrl(formulaCell);
      }
    }

    const category = rawCat || ref?.category || 'Equipaggiamento';
    const cost = rawCost || ref?.cost || undefined;
    const sheetHasEff = Boolean(rawEff && rawEff !== '-' && rawEff !== '—');
    const sheetHasDesc = !isPlaceholderDescription(rawDesc);
    const description = sheetHasDesc ? rawDesc : sheetHasEff ? '' : ref?.description || '';
    const effect = sheetHasEff ? rawEff : sheetHasDesc ? '' : ref?.effect || '';
    const imageUrl =
      resolveMergedItemImageUrl(name, rawImg || undefined) ||
      resolveMergedItemImageUrl(rawName, rawImg || undefined);

    const dedupeKey = normalizeItemKey(name) || `row-${idx}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);

    out.push({
      id: `master-item-${idx}-${dedupeKey}`,
      name,
      category,
      cost,
      description,
      effect,
      imageUrl,
      isFromSheet: true
    });
  });

  return out;
}

function parseMasterMensaFromRows(rows: string[][], formulaRows?: string[][]): MensaItemEntry[] {
  const indexedNonEmpty = (rows || [])
    .map((r, originalIdx) => ({ r, originalIdx }))
    .filter(({ r }) => Array.isArray(r) && r.some((c) => String(c ?? '').trim().length > 0));
  if (indexedNonEmpty.length === 0) return [];

  let headerIdxInNonEmpty = -1;
  let headerNorm: string[] = [];
  for (let i = 0; i < Math.min(indexedNonEmpty.length, 4); i++) {
    const norm = indexedNonEmpty[i].r.map((c) => normalizeTabLabelForMatch(String(c ?? '')));
    const looksLikeHeader = norm.some((c) =>
      [
        'NOME',
        'PIATTO',
        'CIBO',
        'BEVANDA',
        'ALIMENTO',
        'PRODOTTO',
        'ARTICOLO',
        'STRUMENTO',
        'OGGETTO',
        'CATEGORIA',
        'PORTATA',
        'COSTO',
        'PREZZO',
        'SCORTA',
        'DESCRIZ',
        'DESCR',
        'EFFETT',
        'BONUS',
        'IMMAGIN',
        'URL'
      ].some((kw) => c.includes(kw))
    );
    if (looksLikeHeader) {
      headerIdxInNonEmpty = i;
      headerNorm = norm;
      break;
    }
  }

  const hasHeader = headerIdxInNonEmpty >= 0;
  const dataEntries = hasHeader
    ? indexedNonEmpty.slice(headerIdxInNonEmpty + 1)
    : indexedNonEmpty;
  if (dataEntries.length === 0) return [];

  let nameCol = 0;
  let catCol = 1;
  let costCol = 2;
  let qtyCol = -1;
  let descCol = 3;
  let effCol = 4;
  let imgCol = 5;

  if (hasHeader) {
    const nCol = findHeaderCol(headerNorm, [
      'NOME',
      'PIATTO',
      'CIBO',
      'BEVANDA',
      'ALIMENTO',
      'PRODOTTO',
      'ARTICOLO',
      'STRUMENTO',
      'OGGETTO',
      'VOCE',
      'ITEM'
    ]);
    if (nCol >= 0) nameCol = nCol;

    catCol = findHeaderCol(
      headerNorm,
      ['CATEGORIA', 'PORTATA', 'TIPO', 'REPARTO', 'CLASSE', 'GRUPPO', 'MENU'],
      [nameCol]
    );
    costCol = findHeaderCol(
      headerNorm,
      ['COSTO', 'PREZZO', 'VALORE', 'PUNTI', 'CREDITI', 'POKE'],
      [nameCol, catCol]
    );
    qtyCol = findHeaderCol(
      headerNorm,
      ['SCORTA', 'QUANTIT', 'QTA', 'DISPONIB'],
      [nameCol, catCol, costCol]
    );
    descCol = findHeaderCol(
      headerNorm,
      ['DESCRIZ', 'DESCR', 'DESC', 'INGREDIENT', 'INFO', 'TESTO', 'FLAVOR', 'DETTAGL', 'NOTE'],
      [nameCol, catCol, costCol, qtyCol]
    );
    effCol = findHeaderCol(
      headerNorm,
      ['EFFETT', 'MECCANIC', 'GDR', 'RPG', 'BONUS', 'BENEFIC', 'REGOL', 'USO', 'FUNZIONE'],
      [nameCol, catCol, costCol, qtyCol, descCol]
    );
    imgCol = findHeaderCol(
      headerNorm,
      ['URL', 'IMMAGIN', 'ICONA', 'SPRITE', 'IMAGE', 'IMG', 'FOTO', 'LINK'],
      [nameCol, catCol, costCol, qtyCol, descCol, effCol]
    );
  }

  const seenKeys = new Set<string>();
  const out: MensaItemEntry[] = [];

  dataEntries.forEach(({ r: row, originalIdx }, idx) => {
    const rawName = String(row[nameCol] ?? '').trim();
    if (!rawName) return;

    const name = translateItemNameToItalian(rawName);
    const ref = findPokeroleItemReference(rawName) || findPokeroleItemReference(name);

    const rawCat = catCol >= 0 ? String(row[catCol] ?? '').trim() : '';
    const rawCost = costCol >= 0 ? String(row[costCol] ?? '').trim() : '';
    const rawQty = qtyCol >= 0 ? String(row[qtyCol] ?? '').trim() : '';
    const rawDesc = descCol >= 0 ? String(row[descCol] ?? '').trim() : '';
    const rawEff = effCol >= 0 ? String(row[effCol] ?? '').trim() : '';
    let rawImg = imgCol >= 0 ? String(row[imgCol] ?? '').trim() : '';

    if (rawImg && rawImg.startsWith('=')) {
      rawImg = normalizeExternalItemImageUrl(rawImg);
    }
    if (!rawImg && imgCol >= 0 && formulaRows && formulaRows[originalIdx]) {
      const formulaCell = String(formulaRows[originalIdx][imgCol] ?? '').trim();
      if (formulaCell) {
        rawImg = normalizeExternalItemImageUrl(formulaCell);
      }
    }
    if (!rawImg && formulaRows && formulaRows[originalIdx]) {
      for (let c = 0; c < formulaRows[originalIdx].length; c++) {
        const cellVal = String(formulaRows[originalIdx][c] ?? '').trim();
        if (/^=\s*IMAGE\s*\(/i.test(cellVal) || /^https?:\/\//i.test(cellVal)) {
          rawImg = normalizeExternalItemImageUrl(cellVal);
          if (rawImg) break;
        }
      }
    }

    let scorta: number | undefined;
    if (qtyCol >= 0 && rawQty) {
      const parsedQty = parseInt(rawQty.replace(/\D/g, ''), 10);
      if (!Number.isNaN(parsedQty) && parsedQty >= 0) {
        scorta = parsedQty;
      }
    }

    const category = rawCat || ref?.category || 'Mensa';
    const cost = rawCost || ref?.cost || undefined;
    const sheetHasEff = Boolean(rawEff && rawEff !== '-' && rawEff !== '—');
    const sheetHasDesc = !isPlaceholderDescription(rawDesc);
    const description = sheetHasDesc ? rawDesc : sheetHasEff ? '' : ref?.description || '';
    const effect = sheetHasEff ? rawEff : sheetHasDesc ? '' : ref?.effect || '';
    const imageUrl =
      resolveMergedItemImageUrl(name, rawImg || undefined) ||
      resolveMergedItemImageUrl(rawName, rawImg || undefined);

    const dedupeKey = normalizeItemKey(name) || `mensa-${idx}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);

    out.push({
      id: `master-mensa-${idx}-${dedupeKey}`,
      name,
      category,
      cost,
      scorta,
      description,
      effect,
      imageUrl,
      isFromSheet: true
    });
  });

  return out;
}

export function enrichWarehouseItemsWithEncyclopedia(
  warehouseItems: MagazzinoSilphItem[],
  encyclopediaItems: ItalianItemEntry[]
): MagazzinoSilphItem[] {
  const encMap = new Map<string, ItalianItemEntry>();
  for (const entry of encyclopediaItems) {
    const keys = [normalizeItemKey(entry.name)];
    const ref = findPokeroleItemReference(entry.name);
    if (ref) {
      keys.push(normalizeItemKey(ref.name));
      if (ref.italianName) keys.push(normalizeItemKey(ref.italianName));
      ref.aliases?.forEach((a) => keys.push(normalizeItemKey(a)));
    }
    keys.forEach((k) => {
      if (k && !encMap.has(k)) encMap.set(k, entry);
    });
  }

  return warehouseItems.map((wh) => {
    const searchKeys = [normalizeItemKey(wh.name)];
    const ref = findPokeroleItemReference(wh.name);
    if (ref) {
      searchKeys.push(normalizeItemKey(ref.name));
      if (ref.italianName) searchKeys.push(normalizeItemKey(ref.italianName));
      ref.aliases?.forEach((a) => searchKeys.push(normalizeItemKey(a)));
    }

    let matched: ItalianItemEntry | undefined;
    for (const k of searchKeys) {
      if (k && encMap.has(k)) {
        matched = encMap.get(k);
        break;
      }
    }

    return {
      ...wh,
      imageUrl:
        wh.imageUrl ||
        matched?.imageUrl ||
        resolveMergedItemImageUrl(wh.name),
      description:
        wh.description && !isPlaceholderDescription(wh.description)
          ? wh.description
          : matched?.description || ref?.description || wh.impiego || '',
      effect:
        wh.effect && wh.effect.trim()
          ? wh.effect
          : matched?.effect || ref?.effect || '',
      matchedFromEncyclopedia: Boolean(matched) || wh.matchedFromEncyclopedia
    };
  });
}

function parseMasterWarehouseFromRows(
  rows: string[][],
  encyclopediaItems: ItalianItemEntry[]
): MagazzinoSilphItem[] {
  const nonEmpty = (rows || []).filter(
    (r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim().length > 0)
  );
  if (nonEmpty.length === 0) return [];

  const firstRowNorm = nonEmpty[0].map((c) => normalizeTabLabelForMatch(String(c ?? '')));
  const hasHeader = firstRowNorm.some((c) =>
    ['NOME', 'ARTICOLO', 'REPARTO', 'SCORTA', 'IMPIEGO', 'DESCRIZ'].some((kw) => c.includes(kw))
  );

  const dataRows = hasHeader ? nonEmpty.slice(1) : nonEmpty;
  if (dataRows.length === 0) return [];

  let nameCol = 0;
  let repCol = 1;
  let qtyCol = 2;
  let impCol = 3;
  let descCol = 4;
  let effCol = 5;
  let imgCol = 6;

  if (hasHeader) {
    const nCol = findHeaderCol(firstRowNorm, ['NOME', 'ARTICOLO', 'STRUMENTO', 'OGGETTO']);
    if (nCol >= 0) nameCol = nCol;
    repCol = findHeaderCol(firstRowNorm, ['REPARTO', 'CATEGORIA'], [nameCol]);
    qtyCol = findHeaderCol(firstRowNorm, ['SCORTA', 'QUANTIT', 'QTA'], [nameCol, repCol]);
    impCol = findHeaderCol(firstRowNorm, ['IMPIEGO', 'USO', 'NOTE'], [nameCol, repCol, qtyCol]);
    descCol = findHeaderCol(firstRowNorm, ['DESCRIZ'], [nameCol, repCol, qtyCol, impCol]);
    effCol = findHeaderCol(firstRowNorm, ['EFFETT', 'MECCANIC', 'GDR'], [nameCol, repCol, qtyCol, impCol, descCol]);
    imgCol = findHeaderCol(
      firstRowNorm,
      ['URL', 'IMMAGINE', 'ICONA', 'SPRITE', 'IMAGE'],
      [nameCol, repCol, qtyCol, impCol, descCol, effCol]
    );
  }

  const parsed: MagazzinoSilphItem[] = [];
  dataRows.forEach((row, idx) => {
    const rawName = String(row[nameCol] ?? '').trim();
    if (!rawName) return;

    const name = translateItemNameToItalian(rawName);
    const reparto = (repCol >= 0 ? String(row[repCol] ?? '').trim() : '') || 'Attrezzatura di reparto';
    const rawQty = qtyCol >= 0 ? String(row[qtyCol] ?? '').trim() : '';
    const parsedQty = parseInt(rawQty.replace(/\D/g, ''), 10);
    const scortaIniziale = !Number.isNaN(parsedQty) && parsedQty >= 0 ? parsedQty : 1;
    const impiego = impCol >= 0 ? String(row[impCol] ?? '').trim() : '';
    const description = descCol >= 0 ? String(row[descCol] ?? '').trim() : '';
    const effect = effCol >= 0 ? String(row[effCol] ?? '').trim() : '';
    const rawImg = imgCol >= 0 ? String(row[imgCol] ?? '').trim() : '';

    parsed.push({
      id: `master-warehouse-${idx}-${normalizeItemKey(name)}`,
      name,
      category: reparto,
      reparto,
      scortaIniziale,
      impiego,
      description,
      effect,
      imageUrl: rawImg ? resolveMergedItemImageUrl(name, rawImg) : undefined,
      cost: `Scorta: ${scortaIniziale}`,
      isFromSheet: true
    });
  });

  return enrichWarehouseItemsWithEncyclopedia(parsed, encyclopediaItems);
}

const VALID_MOVE_TYPES = Object.keys(POKEMON_TYPE_CONFIG) as ItalianMoveEntry['type'][];

function normalizeItalianMoveType(raw: string): ItalianMoveEntry['type'] {
  const translated = translatePokemonTypeToItalian(raw);
  const norm = normalizeTabLabelForMatch(translated || raw);
  const found = VALID_MOVE_TYPES.find((t) => normalizeTabLabelForMatch(t) === norm);
  return found || 'Normale';
}

function normalizeItalianMoveCategory(raw: string): ItalianMoveEntry['category'] {
  return translateMoveCategoryToItalian(raw);
}

function parsePropertyCommentLines(
  rawText: string,
  defaultLabel: string,
  out: MovePropertyNoteEntry[],
  seen: Set<string>
) {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return;

  const lines = trimmed
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  // If multi-line and lines follow "Proprietà: spiegazione" or "Proprietà - spiegazione", extract each entry
  const structuredLines: MovePropertyNoteEntry[] = [];
  if (lines.length > 1) {
    for (const line of lines) {
      const m = line.match(/^[•*-]?\s*([^:—–-]{2,42})\s*[:—–-]\s+(.+)$/);
      if (m) {
        structuredLines.push({ label: m[1].trim(), comment: m[2].trim() });
      }
    }
  }

  if (structuredLines.length >= 2) {
    for (const item of structuredLines) {
      const key = `${item.label.toLowerCase()}::${item.comment.toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(item);
      }
    }
    return;
  }

  const key = `${defaultLabel.toLowerCase()}::${trimmed.toLowerCase()}`;
  if (!seen.has(key)) {
    seen.add(key);
    out.push({ label: defaultLabel, comment: trimmed });
  }
}

interface ParsedMovesWithNotesResult {
  moves: ItalianMoveEntry[];
  propertyNotes: MovePropertyNoteEntry[];
}

function parseMasterMovesFromRows(
  rows: string[][],
  notesGrid?: string[][],
  driveComments?: Array<{ quote?: string; content: string }>
): ParsedMovesWithNotesResult {
  const indexedRows = (rows || [])
    .map((row, origIdx) => ({ row: Array.isArray(row) ? row : [], origIdx }))
    .filter(({ row }) => row.some((c) => String(c ?? '').trim().length > 0));

  const propertyNotes: MovePropertyNoteEntry[] = [];
  const seenNoteKeys = new Set<string>();

  if (driveComments && driveComments.length > 0) {
    for (const dc of driveComments) {
      const content = String(dc.content || '').trim();
      if (!content) continue;
      const quote = String(dc.quote || '').trim();
      parsePropertyCommentLines(
        content,
        quote || 'Commento Foglio Mosse',
        propertyNotes,
        seenNoteKeys
      );
    }
  }

  if (indexedRows.length === 0) {
    return { moves: [], propertyNotes };
  }

  const MOVE_HEADER_KEYWORDS = [
    'NOME',
    'MOSSA',
    'MOVE',
    'TIPO',
    'CATEGORIA',
    'CLASSE',
    'POTENZ',
    'DANNO',
    'DMG',
    'PRECISION',
    'ACCURACY',
    'STAT',
    'ABILIT',
    'SKILL',
    'FORMULA',
    'LANCIO',
    'RISERVA',
    'PP',
    'PRIORIT',
    'BERSAGL',
    'TARGET',
    'DESCRIZ',
    'EFFETT',
    'PROPRIET',
    'COMMENT',
    'NOTE'
  ];

  // Scan up to the first 10 non-empty rows to locate the true header row
  let headerIdxInIndexed = -1;
  for (let i = 0; i < Math.min(10, indexedRows.length); i++) {
    const rowNorm = indexedRows[i].row.map((c) => normalizeTabLabelForMatch(String(c ?? '')));
    const matchedCols = rowNorm.filter((cell) =>
      MOVE_HEADER_KEYWORDS.some((kw) => cell.includes(kw))
    ).length;
    if (matchedCols >= 3) {
      headerIdxInIndexed = i;
      break;
    }
  }
  if (headerIdxInIndexed < 0) {
    for (let i = 0; i < Math.min(5, indexedRows.length); i++) {
      const rowNorm = indexedRows[i].row.map((c) => normalizeTabLabelForMatch(String(c ?? '')));
      if (rowNorm.some((c) => ['NOME', 'MOSSA', 'TIPO', 'POTENZA', 'PRECISIONE', 'EFFETT'].some((kw) => c.includes(kw)))) {
        headerIdxInIndexed = i;
        break;
      }
    }
  }

  const hasHeader = headerIdxInIndexed >= 0;
  const headerEntry = hasHeader ? indexedRows[headerIdxInIndexed] : null;
  const headerRaw = headerEntry ? headerEntry.row.map((c) => String(c ?? '').trim()) : [];
  const headerNorm = headerRaw.map((c) => normalizeTabLabelForMatch(c));
  const dataEntries = hasHeader ? indexedRows.slice(headerIdxInIndexed + 1) : indexedRows;

  // Capture any legend/banner lines before the header row
  if (hasHeader && headerIdxInIndexed > 0) {
    for (let i = 0; i < headerIdxInIndexed; i++) {
      const cells = indexedRows[i].row.map((c) => String(c ?? '').trim()).filter(Boolean);
      if (cells.length >= 2) {
        parsePropertyCommentLines(cells.slice(1).join(' — '), cells[0], propertyNotes, seenNoteKeys);
      } else if (cells.length === 1) {
        parsePropertyCommentLines(cells[0], 'Nota Foglio Mosse', propertyNotes, seenNoteKeys);
      }
    }
  }

  // Extract Google Sheets cell notes on the header row (very common for "Proprietà" legend explanations!)
  if (headerEntry && notesGrid && notesGrid[headerEntry.origIdx]) {
    const headerNotes = notesGrid[headerEntry.origIdx];
    headerNotes.forEach((noteText, cIdx) => {
      const cleanNote = String(noteText || '').trim();
      if (!cleanNote) return;
      const colLabel = headerRaw[cIdx] || `Colonna ${cIdx + 1}`;
      parsePropertyCommentLines(cleanNote, colLabel, propertyNotes, seenNoteKeys);
    });
  }

  if (dataEntries.length === 0) {
    return { moves: [], propertyNotes };
  }

  let nameCol = 0;
  let nameEnCol = 1;
  let typeCol = 2;
  let catCol = 3;
  let powCol = 4;
  let dmgStatCol = -1;
  let dmgFormulaCol = -1;
  let accCol = 5;
  let accStatCol = -1;
  let accSkillCol = -1;
  let accFormulaCol = -1;
  let ppCol = 6;
  let prioCol = 7;
  let targetCol = -1;
  let descCol = -1;
  let effCol = 8;
  let propCol = -1;
  let commentCol = -1;
  let legendPropCol = -1;
  let legendDescCol = -1;

  const usedCols: number[] = [];
  const markCol = (c: number) => {
    if (c >= 0 && !usedCols.includes(c)) usedCols.push(c);
    return c;
  };
  const findCol = (predicate: (cell: string, idx: number) => boolean): number => {
    const found = headerNorm.findIndex(
      (cell, idx) => !usedCols.includes(idx) && cell.length > 0 && predicate(cell, idx)
    );
    return markCol(found);
  };

  if (hasHeader) {
    // 1. Italian Move Name (prefer non-EN name column)
    let foundNameCol = findCol(
      (c) =>
        (c.includes('NOME') || c.includes('MOSSA') || c.includes('NAME') || c.includes('MOVE')) &&
        !c.includes('NOME EN') &&
        !c.includes('NAME EN') &&
        !c.includes('INGLES') &&
        !c.includes('ENGLISH') &&
        c !== 'EN'
    );
    if (foundNameCol < 0) {
      foundNameCol = findCol((c) => c.includes('NOME') || c.includes('MOSSA'));
    }
    if (foundNameCol >= 0) nameCol = foundNameCol;

    // 2. English Name
    nameEnCol = findCol(
      (c) => c.includes('NOME EN') || c.includes('NAME EN') || c.includes('INGLES') || c.includes('ENGLISH') || c === 'EN'
    );

    // 3. Type & Category
    typeCol = findCol((c) => c.includes('TIPO') || c.includes('TYPE') || c.includes('ELEMENT'));
    catCol = findCol((c) => c.includes('CATEGORIA') || c.includes('CATEGORY') || c.includes('CLASSE'));

    // 4. Accuracy Roll Columns (Formula / Riserva / Stat / Skill / Base Accuracy)
    accFormulaCol = findCol(
      (c) =>
        (c.includes('ACC') || c.includes('PRECIS')) &&
        (c.includes('FORMUL') || c.includes('LANCIO') || c.includes('RISERVA') || c.includes('TIRO') || c.includes('DADI') || c.includes('POOL') || c.includes('ROLL') || c.includes('CHECK'))
    );
    accStatCol = findCol(
      (c) =>
        (c.includes('ACC') || c.includes('PRECIS')) &&
        (c.includes('STAT') || c.includes('ATTR') || c.includes('CARATT'))
    );
    accSkillCol = findCol(
      (c) =>
        (c.includes('ACC') || c.includes('PRECIS')) &&
        (c.includes('ABILIT') || c.includes('SKILL') || c.includes('COMPET'))
    );
    accCol = findCol((c) => c.includes('PRECISION') || c.includes('ACCURACY') || c === 'ACC' || c.startsWith('ACC '));

    // 5. Damage Roll Columns ("Riserva di danno" / Formula / Stat / Base Power)
    dmgFormulaCol = findCol(
      (c) =>
        ((c.includes('DANNO') || c.includes('DANNI') || c.includes('DMG') || c.includes('POTENZ') || c.includes('POWER')) &&
          (c.includes('RISERVA') || c.includes('FORMUL') || c.includes('LANCIO') || c.includes('TIRO') || c.includes('DADI') || c.includes('POOL') || c.includes('ROLL'))) ||
        c === 'RISERVA' ||
        c.includes('RISERVA DI DANNO') ||
        c.includes('RISERVA DANNO')
    );
    dmgStatCol = findCol(
      (c) =>
        (c.includes('DANNO') || c.includes('DANNI') || c.includes('DMG') || c.includes('POTENZ') || c.includes('POWER')) &&
        (c.includes('STAT') || c.includes('ATTR') || c.includes('CARATT') || c.includes('SCAL'))
    );
    powCol = findCol(
      (c) =>
        c.includes('POTENZ') ||
        c.includes('POWER') ||
        c.includes('DANNO BASE') ||
        c.includes('BASE DMG') ||
        c.includes('BASE POWER') ||
        c === 'DANNO' ||
        c === 'DANNI' ||
        c === 'DMG' ||
        c.includes('DANNO') ||
        c.includes('DMG')
    );

    // Fallback: generic Stat / Skill columns (e.g. "Attributo" + "Abilità" without "Acc" in label)
    if (accStatCol < 0) {
      accStatCol = findCol(
        (c) =>
          (c.includes('STAT ACC') || c === 'ATTRIBUTO' || c === 'STATISTICA' || c === 'STAT') &&
          !c.includes('DANNO') &&
          !c.includes('DMG')
      );
    }
    if (accSkillCol < 0) {
      accSkillCol = findCol(
        (c) => c === 'ABILITA' || c === 'SKILL' || c === 'COMPETENZA' || c.includes('ABILITA LANCIO')
      );
    }

    // 6. PP, Priority, Target
    ppCol = findCol((c) => c === 'PP' || c.startsWith('PP ') || c.includes('PP MAX'));
    prioCol = findCol((c) => c.includes('PRIORIT'));
    targetCol = findCol((c) => c.includes('BERSAGL') || c.includes('TARGET') || c.includes('RAGGIO'));

    // 7. Properties, Comments, Description, Effects
    propCol = findCol(
      (c) =>
        (c.includes('PROPRIET') || c.includes('PROPERT') || c.includes('TAG') || c.includes('CARATTERIST')) &&
        !c.includes('SIGNIFIC') &&
        !c.includes('SPIEGAZ') &&
        !c.includes('LEGENDA')
    );
    commentCol = findCol(
      (c) =>
        c.includes('COMMENT') ||
        c.includes('NOTE') ||
        c.includes('SIGNIFIC') ||
        c.includes('GLOSSAR')
    );
    descCol = findCol((c) => c.includes('DESCRIZ') || c.includes('STORIA') || c.includes('FLAVOR'));
    effCol = findCol((c) => c.includes('EFFETT') || c.includes('MECCANIC') || c.includes('AGGIUNTIV') || c.includes('EFFECT'));

    // 8. Optional right-hand legend table columns in the same sheet (e.g. "Legenda Proprietà" + "Significato")
    legendPropCol = findCol((c) => c.includes('LEGENDA') || c.includes('PROPRIETA') || c.includes('VOCE PROPRIETA'));
    if (legendPropCol >= 0) {
      legendDescCol = findCol(
        (c, idx) => idx > legendPropCol && (c.includes('SIGNIFIC') || c.includes('DESCRIZ') || c.includes('SPIEGAZ') || c.includes('COMMENT') || c.includes('EFFETT'))
      );
      if (legendDescCol < 0 && legendPropCol + 1 < headerNorm.length && !usedCols.includes(legendPropCol + 1)) {
        legendDescCol = markCol(legendPropCol + 1);
      }
    }
  }

  const out: ItalianMoveEntry[] = [];

  dataEntries.forEach(({ row, origIdx }, idx) => {
    // Capture right-side legend column rows if present
    if (legendPropCol >= 0) {
      const lp = String(row[legendPropCol] ?? '').trim();
      const ld = legendDescCol >= 0 ? String(row[legendDescCol] ?? '').trim() : '';
      if (lp && ld) {
        parsePropertyCommentLines(ld, lp, propertyNotes, seenNoteKeys);
      }
    }

    const rawName = String(row[nameCol] ?? '').trim();
    const rawNameEn = nameEnCol >= 0 ? String(row[nameEnCol] ?? '').trim() : '';

    // Check if this row is actually a trailing legend/property explanation row (no move name/type/category, or property+comment only)
    const rawType = typeCol >= 0 ? String(row[typeCol] ?? '').trim() : '';
    const rawCat = catCol >= 0 ? String(row[catCol] ?? '').trim() : '';
    const rawProp = propCol >= 0 ? String(row[propCol] ?? '').trim() : '';
    const rawComment = commentCol >= 0 ? String(row[commentCol] ?? '').trim() : '';

    if (!rawName && !rawNameEn) {
      if (rawProp && rawComment) {
        parsePropertyCommentLines(rawComment, rawProp, propertyNotes, seenNoteKeys);
      }
      return;
    }

    const name = rawName || rawNameEn;
    // Detect section/legend separator rows like "LEGENDA PROPRIETÀ"
    const upperName = normalizeTabLabelForMatch(name);
    if (
      (upperName.includes('LEGENDA') || upperName.includes('SIGNIFICATO PROPRIET') || upperName.includes('COMMENTI PROPRIET')) &&
      !rawType &&
      !rawCat
    ) {
      return;
    }

    const nameEn =
      rawName && rawNameEn && rawNameEn.toLowerCase() !== rawName.toLowerCase() ? rawNameEn : '';
    const type = normalizeItalianMoveType(rawType);
    const category = normalizeItalianMoveCategory(rawCat);

    const rawPow = powCol >= 0 ? String(row[powCol] ?? '').trim() : '--';
    const powIsFormula = /[a-zA-Z]/.test(rawPow) && rawPow.includes('+');
    const powNum = /^\d+$/.test(rawPow) ? parseInt(rawPow, 10) : rawPow || '--';

    const rawAccClean = accCol >= 0 ? String(row[accCol] ?? '').trim() : '';
    const rawAccNoPct = rawAccClean.replace('%', '').trim();
    const accIsFormula = /[a-zA-Z]/.test(rawAccClean) && rawAccClean.includes('+');
    const accNum = /^\d+$/.test(rawAccNoPct)
      ? parseInt(rawAccNoPct, 10)
      : rawAccNoPct || '--';

    const rawAccStat = accStatCol >= 0 ? String(row[accStatCol] ?? '').trim() : '';
    const rawAccSkill = accSkillCol >= 0 ? String(row[accSkillCol] ?? '').trim() : '';
    const rawAccFormulaCol = accFormulaCol >= 0 ? String(row[accFormulaCol] ?? '').trim() : '';

    const cleanDash = (s: string) => (s === '-' || s === '—' ? '' : s);
    const accuracyStat = translatePokeroleFormulaToItalian(cleanDash(rawAccStat));
    const accuracySkill = translatePokeroleFormulaToItalian(cleanDash(rawAccSkill));

    let accuracyFormula = translatePokeroleFormulaToItalian(cleanDash(rawAccFormulaCol));
    if (!accuracyFormula) {
      const parts = [accuracyStat, accuracySkill].filter(Boolean);
      if (parts.length > 0) {
        accuracyFormula = parts.join(' + ');
      } else if (accIsFormula) {
        accuracyFormula = translatePokeroleFormulaToItalian(rawAccClean);
      }
    }

    const rawDmgStat = dmgStatCol >= 0 ? String(row[dmgStatCol] ?? '').trim() : '';
    const rawDmgFormulaCol = dmgFormulaCol >= 0 ? String(row[dmgFormulaCol] ?? '').trim() : '';
    const damageStat = translatePokeroleFormulaToItalian(cleanDash(rawDmgStat));

    let damageFormula = translatePokeroleFormulaToItalian(cleanDash(rawDmgFormulaCol));
    if (!damageFormula) {
      if (powIsFormula) {
        damageFormula = translatePokeroleFormulaToItalian(rawPow);
      } else if (damageStat && category !== 'Stato') {
        const powPart =
          typeof powNum === 'number' && powNum > 0
            ? String(powNum)
            : rawPow && rawPow !== '--' && rawPow !== '-'
            ? rawPow
            : '';
        damageFormula = powPart ? `${powPart} + ${damageStat}` : damageStat;
      }
    }

    const rawPp = ppCol >= 0 ? String(row[ppCol] ?? '').trim() : '';
    const ppNum = parseInt(rawPp.replace(/\D/g, ''), 10);

    const rawPrio = prioCol >= 0 ? String(row[prioCol] ?? '').trim() : '';
    const prioNum = /^-?\+?\d+$/.test(rawPrio) ? parseInt(rawPrio, 10) : 0;

    const target = targetCol >= 0 ? cleanDash(String(row[targetCol] ?? '').trim()) : '';
    const description = descCol >= 0 ? cleanDash(String(row[descCol] ?? '').trim()) : '';
    const rawEffect = effCol >= 0 ? cleanDash(String(row[effCol] ?? '').trim()) : '';
    const properties = cleanDash(rawProp);

    // Collect cell notes from Google Sheets on this row (e.g. notes attached to properties or effect cells)
    const rowCellNotes: string[] = [];
    if (notesGrid && notesGrid[origIdx]) {
      notesGrid[origIdx].forEach((nText, cIdx) => {
        const cleanN = String(nText || '').trim();
        if (!cleanN) return;
        const colLbl = headerRaw[cIdx] || '';
        const prefix =
          cIdx === propCol && properties
            ? properties
            : colLbl && cIdx !== nameCol
            ? colLbl
            : '';
        rowCellNotes.push(prefix ? `${prefix}: ${cleanN}` : cleanN);
        if (cIdx === propCol || cIdx === commentCol) {
          parsePropertyCommentLines(cleanN, properties || colLbl || name, propertyNotes, seenNoteKeys);
        }
      });
    }

    const commentsParts: string[] = [];
    if (cleanDash(rawComment)) commentsParts.push(cleanDash(rawComment));
    for (const rn of rowCellNotes) {
      if (!commentsParts.some((p) => p.toLowerCase() === rn.toLowerCase())) {
        commentsParts.push(rn);
      }
    }
    const comments = commentsParts.join('\n');

    const effect = rawEffect || description || '';

    out.push({
      id: `master-move-${idx}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      name,
      nameEn: nameEn || undefined,
      type,
      category,
      power: powNum,
      accuracy: accNum,
      pp: !Number.isNaN(ppNum) && ppNum > 0 ? ppNum : 15,
      priority: prioNum !== 0 ? prioNum : undefined,
      effect,
      target: target || undefined,
      description: description && description !== effect ? description : undefined,
      accuracyStat: accuracyStat || undefined,
      accuracySkill: accuracySkill || undefined,
      accuracyFormula: accuracyFormula || undefined,
      damageStat: damageStat || undefined,
      damageFormula: damageFormula || undefined,
      properties: properties || undefined,
      comments: comments || undefined
    });
  });

  return { moves: out, propertyNotes };
}

function normalizeItalianAbilityType(raw: string): ItalianAbilityEntry['type'] {
  const norm = normalizeTabLabelForMatch(raw);
  if (norm.includes('REAZ') || norm.includes('REACT')) return 'Reazione';
  if (norm.includes('ATTIV') || norm.includes('ACTIV') || norm.includes('AZIONE')) return 'Attiva';
  return 'Passiva';
}

function parseMasterAbilitiesFromRows(rows: string[][]): ItalianAbilityEntry[] {
  const nonEmpty = (rows || []).filter(
    (r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim().length > 0)
  );
  if (nonEmpty.length === 0) return [];

  const ABILITY_HEADER_KEYWORDS = [
    'NOME',
    'ABILIT',
    'ABILITY',
    'NAME',
    'INGLESE',
    'ENGLISH',
    'TIPO',
    'TIPOLOGIA',
    'CATEGORIA',
    'INNESCO',
    'TRIGGER',
    'ATTIVAZ',
    'CONDIZION',
    'DESCRIZ',
    'EFFETT',
    'MECCANIC',
    'SPIEGAZ'
  ];

  // Scan up to the first 5 non-empty rows to locate the true header row (skipping optional banner rows)
  let headerRowIdx = -1;
  for (let i = 0; i < Math.min(5, nonEmpty.length); i++) {
    const rowNorm = nonEmpty[i].map((c) => normalizeTabLabelForMatch(String(c ?? '')));
    const matchedCols = rowNorm.filter((cell) =>
      ABILITY_HEADER_KEYWORDS.some((kw) => cell.includes(kw))
    ).length;
    if (matchedCols >= 2 || (matchedCols >= 1 && rowNorm.filter(Boolean).length <= 2)) {
      headerRowIdx = i;
      break;
    }
  }

  const hasHeader = headerRowIdx >= 0;
  const headerNorm = hasHeader
    ? nonEmpty[headerRowIdx].map((c) => normalizeTabLabelForMatch(String(c ?? '')))
    : [];
  const dataRows = hasHeader ? nonEmpty.slice(headerRowIdx + 1) : nonEmpty;
  if (dataRows.length === 0) return [];

  let nameCol = 0;
  let nameEnCol = 1;
  let typeCol = 2;
  let trigCol = 3;
  let descCol = 4;
  let effCol = -1;

  if (hasHeader) {
    // Prefer Italian name column, avoiding "NOME EN" / "INGLESE" / "ENGLISH"
    const italianNameCol = headerNorm.findIndex(
      (cell) =>
        (cell.includes('NOME') || cell.includes('ABILIT') || cell.includes('NAME') || cell.includes('ABILITY')) &&
        !cell.includes('NOME EN') &&
        !cell.includes('NAME EN') &&
        !cell.includes('INGLES') &&
        !cell.includes('ENGLISH') &&
        cell !== 'EN'
    );
    const anyNameCol =
      italianNameCol >= 0
        ? italianNameCol
        : findHeaderCol(headerNorm, ['NOME', 'ABILIT', 'ABILITY', 'NAME']);
    if (anyNameCol >= 0) nameCol = anyNameCol;

    nameEnCol = findHeaderCol(
      headerNorm,
      ['NOME EN', 'NAME EN', 'INGLESE', 'ENGLISH', 'EN'],
      [nameCol]
    );
    typeCol = findHeaderCol(
      headerNorm,
      ['TIPO', 'TIPOLOGIA', 'CATEGORIA', 'CLASSE', 'TYPE'],
      [nameCol, nameEnCol]
    );
    trigCol = findHeaderCol(
      headerNorm,
      ['INNESCO', 'TRIGGER', 'ATTIVAZ', 'CONDIZ', 'QUANDO'],
      [nameCol, nameEnCol, typeCol]
    );
    descCol = findHeaderCol(
      headerNorm,
      ['DESCRIZ', 'SPIEGAZ', 'TESTO', 'DESCRIPTION'],
      [nameCol, nameEnCol, typeCol, trigCol]
    );
    if (descCol < 0) {
      descCol = findHeaderCol(
        headerNorm,
        ['EFFETT', 'MECCANIC', 'EFFECT', 'NOTE'],
        [nameCol, nameEnCol, typeCol, trigCol]
      );
    } else {
      effCol = findHeaderCol(
        headerNorm,
        ['EFFETT', 'MECCANIC', 'EFFECT'],
        [nameCol, nameEnCol, typeCol, trigCol, descCol]
      );
    }
  }

  const out: ItalianAbilityEntry[] = [];
  dataRows.forEach((row, idx) => {
    const rawName = String(row[nameCol] ?? '').trim();
    const rawNameEn = nameEnCol >= 0 ? String(row[nameEnCol] ?? '').trim() : '';
    const name = rawName || rawNameEn;
    if (!name) return;

    const nameEn = rawName && rawNameEn && rawNameEn.toLowerCase() !== rawName.toLowerCase() ? rawNameEn : '';
    const type = normalizeItalianAbilityType(typeCol >= 0 ? String(row[typeCol] ?? '') : '');
    const rawTrig = trigCol >= 0 ? String(row[trigCol] ?? '').trim() : '';
    const trigger = rawTrig === '-' || rawTrig === '—' ? '' : rawTrig;
    const rawDesc = descCol >= 0 ? String(row[descCol] ?? '').trim() : '';
    const rawEff = effCol >= 0 ? String(row[effCol] ?? '').trim() : '';

    let description = rawDesc;
    if (rawEff && rawEff !== '-' && rawEff !== '—' && rawEff.toLowerCase() !== rawDesc.toLowerCase()) {
      description = description ? `${description}\nEffetto: ${rawEff}` : rawEff;
    }

    out.push({
      id: `master-ability-${idx}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      name,
      nameEn: nameEn || undefined,
      type,
      trigger,
      description
    });
  });

  return out;
}

export function getCachedMasterEncyclopedias(
  spreadsheetId?: string | null
): MasterEncyclopediasData | null {
  const cleanId = extractSpreadsheetId(spreadsheetId || getMasterSpreadsheetId());
  if (!cleanId) return null;
  try {
    const raw = localStorage.getItem(`pokelar_cache_master_${cleanId}_ENCYCLOPEDIAS`);
    if (raw) {
      return JSON.parse(raw) as MasterEncyclopediasData;
    }
  } catch {
    // ignore corrupted cache
  }
  return null;
}

/**
 * Fetches Enciclopedia Strumenti, Magazzino Silph, Enciclopedia Mosse, and Enciclopedia Abilità
 * directly from the Master Google Sheet (with Firestore Cloud Master + localStorage fallback).
 */
export async function fetchMasterEncyclopediasFromSheet(
  accessToken: string | null | undefined,
  spreadsheetId: string | null | undefined,
  options?: { forceRefresh?: boolean; skipFirestoreFallback?: boolean; mirrorToFirestore?: boolean }
): Promise<MasterEncyclopediasData> {
  const effectiveId = spreadsheetId || getMasterSpreadsheetId();
  const cleanId = extractSpreadsheetId(effectiveId);
  const nowStr = `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}:${String(new Date().getSeconds()).padStart(2, '0')}`;

  let token = accessToken || null;
  if (!token) {
    token = await getAccessToken();
  }

  // 1. Direct Google Sheets read
  if (cleanId && token) {
    try {
      if (options?.forceRefresh) {
        sheetTabsCache.delete(cleanId);
      }
      const availableTitles = await getSpreadsheetTabTitles(token, cleanId);
      const encIds: MasterEncyclopediaId[] = ['ITEMS', 'WAREHOUSE', 'MENSA', 'MOVES', 'ABILITIES'];
      const matched: { encId: MasterEncyclopediaId; tabTitle: string }[] = [];

      for (const encId of encIds) {
        const resolved = resolveEncyclopediaTabName(encId, availableTitles);
        if (resolved) {
          matched.push({ encId, tabTitle: resolved });
        }
      }

      if (matched.length > 0) {
        const rangesParams = matched
          .map(({ tabTitle }) => {
            const esc = tabTitle.replace(/'/g, "''");
            return `ranges=${encodeURIComponent(`'${esc}'!A1:AZ5000`)}`;
          })
          .join('&');

        const itemsMatch = matched.find((m) => m.encId === 'ITEMS');
        const mensaMatch = matched.find((m) => m.encId === 'MENSA');
        const movesMatch = matched.find((m) => m.encId === 'MOVES');
        const batchUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values:batchGet?${rangesParams}`;

        // Fetch formula values for Enciclopedia Strumenti so =IMAGE("url") cells are also captured
        const itemsFormulaPromise: Promise<string[][] | undefined> = itemsMatch
          ? (async () => {
              try {
                const esc = itemsMatch.tabTitle.replace(/'/g, "''");
                const fUrl =
                  `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/` +
                  `${encodeURIComponent(`'${esc}'!A1:AZ2000`)}?valueRenderOption=FORMULA`;
                const fRes = await fetch(fUrl, {
                  headers: { Authorization: `Bearer ${token}` }
                });
                if (!fRes.ok) return undefined;
                const fJson = await fRes.json();
                return Array.isArray(fJson?.values) ? (fJson.values as string[][]) : undefined;
              } catch {
                return undefined;
              }
            })()
          : Promise.resolve(undefined);

        // Fetch formula values for Mensa so =IMAGE("url") cells are also captured
        const mensaFormulaPromise: Promise<string[][] | undefined> = mensaMatch
          ? (async () => {
              try {
                const esc = mensaMatch.tabTitle.replace(/'/g, "''");
                const fUrl =
                  `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/` +
                  `${encodeURIComponent(`'${esc}'!A1:AZ2000`)}?valueRenderOption=FORMULA`;
                const fRes = await fetch(fUrl, {
                  headers: { Authorization: `Bearer ${token}` }
                });
                if (!fRes.ok) return undefined;
                const fJson = await fRes.json();
                return Array.isArray(fJson?.values) ? (fJson.values as string[][]) : undefined;
              } catch {
                return undefined;
              }
            })()
          : Promise.resolve(undefined);

        // Fetch cell notes for Enciclopedia Mosse (and Drive comments if accessible) in parallel
        const notesPromise: Promise<string[][] | undefined> = movesMatch
          ? (async () => {
              try {
                const esc = movesMatch.tabTitle.replace(/'/g, "''");
                const gridUrl =
                  `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}` +
                  `?ranges=${encodeURIComponent(`'${esc}'!A1:AZ2500`)}` +
                  `&includeGridData=true&fields=${encodeURIComponent('sheets(data(rowData(values(note))))')}`;
                const gridRes = await fetch(gridUrl, {
                  headers: { Authorization: `Bearer ${token}` }
                });
                if (!gridRes.ok) return undefined;
                const gridJson = await gridRes.json();
                const rowData: Array<{ values?: Array<{ note?: string }> }> =
                  gridJson?.sheets?.[0]?.data?.[0]?.rowData || [];
                return rowData.map((r) => (r.values || []).map((v) => String(v?.note || '')));
              } catch {
                return undefined;
              }
            })()
          : Promise.resolve(undefined);

        const driveCommentsPromise: Promise<Array<{ quote?: string; content: string }> | undefined> =
          movesMatch
            ? (async () => {
                try {
                  const commUrl =
                    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cleanId)}/comments` +
                    `?pageSize=100&fields=${encodeURIComponent('comments(content,resolved,quotedFileContent/value)')}`;
                  const commRes = await fetch(commUrl, {
                    headers: { Authorization: `Bearer ${token}` }
                  });
                  if (!commRes.ok) return undefined;
                  const commJson = await commRes.json();
                  const list: any[] = commJson?.comments || [];
                  return list
                    .filter((c) => !c.resolved && c.content)
                    .map((c) => ({
                      quote: c.quotedFileContent?.value ? String(c.quotedFileContent.value) : undefined,
                      content: String(c.content)
                    }));
                } catch {
                  return undefined;
                }
              })()
            : Promise.resolve(undefined);

        const [batchRes, itemsFormulaRows, mensaFormulaRows, movesNotesGrid, driveComments] = await Promise.all([
          fetch(batchUrl, { headers: { Authorization: `Bearer ${token}` } }),
          itemsFormulaPromise,
          mensaFormulaPromise,
          notesPromise,
          driveCommentsPromise
        ]);

        if (batchRes.ok) {
          const batchData = await batchRes.json();
          const valueRanges: any[] = batchData.valueRanges || [];

          let parsedItems: ItalianItemEntry[] | undefined;
          let rawWarehouseRows: string[][] | undefined;
          let parsedMensa: MensaItemEntry[] | undefined;
          let parsedMoves: ItalianMoveEntry[] | undefined;
          let parsedMovePropertyNotes: MovePropertyNoteEntry[] | undefined;
          let parsedAbilities: ItalianAbilityEntry[] | undefined;

          matched.forEach((m, i) => {
            const rows: string[][] = valueRanges[i]?.values || [];
            if (m.encId === 'ITEMS') {
              const items = parseMasterItemsFromRows(rows, itemsFormulaRows);
              if (items.length > 0) parsedItems = items;
            } else if (m.encId === 'WAREHOUSE') {
              rawWarehouseRows = rows;
            } else if (m.encId === 'MENSA') {
              const mensa = parseMasterMensaFromRows(rows, mensaFormulaRows);
              if (mensa.length > 0) parsedMensa = mensa;
            } else if (m.encId === 'MOVES') {
              const parsed = parseMasterMovesFromRows(rows, movesNotesGrid, driveComments);
              if (parsed.moves.length > 0) parsedMoves = parsed.moves;
              if (parsed.propertyNotes.length > 0) parsedMovePropertyNotes = parsed.propertyNotes;
            } else if (m.encId === 'ABILITIES') {
              const abilities = parseMasterAbilitiesFromRows(rows);
              if (abilities.length > 0) parsedAbilities = abilities;
            }
          });

          const encRefItems =
            parsedItems && parsedItems.length > 0
              ? parsedItems
              : buildUnifiedEncyclopediaItems([]);
          const parsedWarehouse =
            rawWarehouseRows && rawWarehouseRows.length > 0
              ? parseMasterWarehouseFromRows(rawWarehouseRows, encRefItems)
              : undefined;

          const dataObj: MasterEncyclopediasData = {
            items: parsedItems,
            warehouse: parsedWarehouse && parsedWarehouse.length > 0 ? parsedWarehouse : undefined,
            mensa: parsedMensa,
            moves: parsedMoves,
            movePropertyNotes: parsedMovePropertyNotes,
            abilities: parsedAbilities,
            source: 'google_sheets',
            lastUpdated: nowStr,
            tabsConnected: {
              items: Boolean(parsedItems && parsedItems.length > 0),
              warehouse: Boolean(parsedWarehouse && parsedWarehouse.length > 0),
              mensa: Boolean(parsedMensa && parsedMensa.length > 0),
              moves: Boolean(parsedMoves && parsedMoves.length > 0),
              abilities: Boolean(parsedAbilities && parsedAbilities.length > 0)
            }
          };

          if (
            dataObj.tabsConnected.items ||
            dataObj.tabsConnected.warehouse ||
            dataObj.tabsConnected.mensa ||
            dataObj.tabsConnected.moves ||
            dataObj.tabsConnected.abilities
          ) {
            try {
              localStorage.setItem(
                `pokelar_cache_master_${cleanId}_ENCYCLOPEDIAS`,
                JSON.stringify(dataObj)
              );
            } catch {
              // ignore storage quota errors
            }

            return dataObj;
          }
        } else if (batchRes.status === 401) {
          const { invalidateAccessToken } = await import('./googleAuth');
          invalidateAccessToken();
        }
      }
    } catch (err: any) {
      if (err?.status === 401) {
        const { invalidateAccessToken } = await import('./googleAuth');
        invalidateAccessToken();
      }
      console.warn('Direct Master Encyclopedias fetch notice:', err);
    }
  }

  // 2. Cloudways MySQL DB Master fallback
  if (!options?.skipFirestoreFallback) {
    try {
      const { fetchMasterBootstrapFromCloudDb } = await import('./cloudDbClient');
      const bootstrap = await fetchMasterBootstrapFromCloudDb();
      const cloud = bootstrap?.encyclopedias;
      if (
        cloud &&
        ((cloud.items && cloud.items.length > 0) ||
          (cloud.warehouse && cloud.warehouse.length > 0) ||
          (cloud.mensa && cloud.mensa.length > 0) ||
          (cloud.moves && cloud.moves.length > 0) ||
          (cloud.abilities && cloud.abilities.length > 0))
      ) {
        const encRefItems =
          cloud.items && cloud.items.length > 0
            ? cloud.items
            : buildUnifiedEncyclopediaItems([]);
        const enrichedWarehouse =
          cloud.warehouse && cloud.warehouse.length > 0
            ? enrichWarehouseItemsWithEncyclopedia(cloud.warehouse, encRefItems)
            : undefined;

        return {
          items: cloud.items,
          warehouse: enrichedWarehouse,
          mensa: cloud.mensa,
          moves: cloud.moves,
          movePropertyNotes: cloud.movePropertyNotes,
          abilities: cloud.abilities,
          source: 'cloudways_db',
          lastUpdated: cloud.lastUpdated || nowStr,
          tabsConnected: {
            items: Boolean(cloud.items && cloud.items.length > 0),
            warehouse: Boolean(enrichedWarehouse && enrichedWarehouse.length > 0),
            mensa: Boolean(cloud.mensa && cloud.mensa.length > 0),
            moves: Boolean(cloud.moves && cloud.moves.length > 0),
            abilities: Boolean(cloud.abilities && cloud.abilities.length > 0)
          }
        };
      }
    } catch (cloudErr) {
      console.warn('Cloudways DB Master Encyclopedias fallback notice:', cloudErr);
    }
  }

  // 3. Cached Master Encyclopedias fallback
  if (cleanId) {
    const cached = getCachedMasterEncyclopedias(cleanId);
    if (cached) {
      return cached;
    }
  }

  return {
    source: 'campaign_default',
    lastUpdated: nowStr,
    tabsConnected: {
      items: false,
      warehouse: false,
      mensa: false,
      moves: false,
      abilities: false
    }
  };
}

/**
 * Exports the 4 in-app encyclopedia databases into the Master Google Sheet tabs:
 * - Enciclopedia Strumenti
 * - Magazzino Silph
 * - Enciclopedia Mosse
 * - Enciclopedia Abilità
 */
export async function exportEncyclopediasToMasterSheet(
  accessToken: string,
  spreadsheetId: string,
  options?: {
    itemCatalog?: SheetItemCatalogEntry[];
    overwriteExisting?: boolean;
  }
): Promise<{
  exported: Array<{ tabName: string; count: number; created: boolean }>;
  skipped: string[];
}> {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId || !accessToken) {
    throw new Error('ID Foglio o token di autenticazione Google non valido.');
  }

  sheetTabsCache.delete(cleanId);
  const availableTitles = await getSpreadsheetTabTitles(accessToken, cleanId);

  const unifiedItems = buildUnifiedEncyclopediaItems(options?.itemCatalog || []);
  const warehouseItems = buildMagazzinoSilphItems(unifiedItems);
  const moves = getDeduplicatedMovesDatabase();
  const abilities = getDeduplicatedAbilitiesDatabase();

  const payloadByEncId: Record<MasterEncyclopediaId, string[][]> = {
    ITEMS: unifiedItems.map((it) => [
      it.name,
      it.category || 'Equipaggiamento',
      it.cost || '',
      it.description || '',
      it.effect || '',
      it.imageUrl || ''
    ]),
    WAREHOUSE: warehouseItems.map((wh) => [
      wh.name,
      wh.reparto || 'Attrezzatura di reparto',
      String(wh.scortaIniziale ?? 1),
      wh.impiego || '',
      wh.description || '',
      wh.effect || '',
      wh.imageUrl || ''
    ]),
    MENSA: [],
    MOVES: moves.map((m) => [
      m.name,
      m.nameEn || '',
      m.type,
      m.category,
      String(m.power ?? '--'),
      m.damageStat || '',
      m.damageFormula || '',
      String(m.accuracy ?? '--'),
      m.accuracyStat || '',
      m.accuracySkill || '',
      m.accuracyFormula || '',
      String(m.pp ?? 15),
      String(m.priority ?? 0),
      m.target || '',
      m.description || '',
      m.effect || '',
      m.properties || '',
      m.comments || ''
    ]),
    ABILITIES: abilities.map((a) => [
      a.name,
      a.nameEn || '',
      a.type,
      a.trigger || '',
      a.description || ''
    ])
  };

  const encIds: MasterEncyclopediaId[] = ['ITEMS', 'WAREHOUSE', 'MOVES', 'ABILITIES'];
  const existingMatches: { encId: MasterEncyclopediaId; tabTitle: string }[] = [];
  const missingEncIds: MasterEncyclopediaId[] = [];

  for (const encId of encIds) {
    const match = resolveEncyclopediaTabName(encId, availableTitles);
    if (match) {
      existingMatches.push({ encId, tabTitle: match });
    } else {
      missingEncIds.push(encId);
    }
  }

  // Inspect existing tabs in one batchGet call to see if they already contain rows
  const rowStateByEncId = new Map<MasterEncyclopediaId, string[][]>();
  if (existingMatches.length > 0) {
    const checkRanges = existingMatches
      .map(({ tabTitle }) => {
        const esc = tabTitle.replace(/'/g, "''");
        return `ranges=${encodeURIComponent(`'${esc}'!A1:D5`)}`;
      })
      .join('&');

    const checkRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values:batchGet?${checkRanges}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!checkRes.ok) {
      throw new Error(`Impossibile leggere le schede del Foglio Master (HTTP ${checkRes.status}).`);
    }
    const checkData = await checkRes.json();
    const vr: any[] = checkData.valueRanges || [];
    existingMatches.forEach(({ encId }, i) => {
      const vals: string[][] = (vr[i]?.values || []).filter(
        (r: string[]) => Array.isArray(r) && r.some((c) => String(c ?? '').trim().length > 0)
      );
      rowStateByEncId.set(encId, vals);
    });
  }

  const exported: Array<{ tabName: string; count: number; created: boolean }> = [];
  const skipped: string[] = [];
  const tabsToClear: string[] = [];
  const valueUpdates: Array<{ range: string; values: string[][] }> = [];

  for (const encId of encIds) {
    const def = MASTER_ENCYCLOPEDIA_DEFINITIONS[encId];
    const rows = payloadByEncId[encId];
    const existingMatch = existingMatches.find((m) => m.encId === encId);

    if (!existingMatch) {
      const ok = await ensureSheetExists(accessToken, cleanId, def.tabName, def.headers, rows);
      if (!ok) {
        throw new Error(`Impossibile creare la scheda "${def.tabName}" nel Foglio Master.`);
      }
      exported.push({ tabName: def.tabName, count: rows.length, created: true });
      continue;
    }

    const existingRows = rowStateByEncId.get(encId) || [];
    const firstRowText = (existingRows[0] || []).join(' ').toUpperCase();
    const firstRowLooksLikeHeader =
      existingRows.length === 1 &&
      ['NOME', 'CATEGORIA', 'REPARTO', 'TIPO', 'DESCRIZ', 'EFFETT', 'SCORTA'].some((kw) =>
        firstRowText.includes(kw)
      );
    const isEmptyOrHeaderOnly =
      existingRows.length === 0 || (existingRows.length === 1 && firstRowLooksLikeHeader);

    if (!isEmptyOrHeaderOnly && !options?.overwriteExisting) {
      skipped.push(existingMatch.tabTitle);
      continue;
    }

    const esc = existingMatch.tabTitle.replace(/'/g, "''");
    tabsToClear.push(`'${esc}'!A1:Z2000`);
    valueUpdates.push({
      range: `'${esc}'!A1`,
      values: [def.headers, ...rows]
    });
    exported.push({ tabName: existingMatch.tabTitle, count: rows.length, created: false });
  }

  if (tabsToClear.length > 0) {
    const clearRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values:batchClear`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ ranges: tabsToClear })
      }
    );
    if (!clearRes.ok) {
      throw new Error(`Errore pulizia schede esistenti sul Foglio Master (HTTP ${clearRes.status}).`);
    }
  }

  if (valueUpdates.length > 0) {
    const updateRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: valueUpdates
        })
      }
    );
    if (!updateRes.ok) {
      throw new Error(`Errore scrittura DB sul Foglio Master (HTTP ${updateRes.status}).`);
    }
  }

  sheetTabsCache.delete(cleanId);

  // Immediately re-fetch to refresh localStorage cache and mirror to Firestore Cloud Master
  await fetchMasterEncyclopediasFromSheet(accessToken, cleanId, {
    forceRefresh: true,
    skipFirestoreFallback: true
  }).catch(() => {});

  return { exported, skipped };
}

function colIdxToA1Letter(idx: number): string {
  let n = Math.max(0, idx);
  let res = '';
  while (n >= 0) {
    res = String.fromCharCode((n % 26) + 65) + res;
    n = Math.floor(n / 26) - 1;
  }
  return res;
}

export interface AdjustMasterWarehouseStockParams {
  accessToken?: string | null;
  masterSpreadsheetId?: string | null;
  itemName: string;
  delta: number;
  itemDefaults?: {
    reparto?: string;
    impiego?: string;
    description?: string;
    effect?: string;
    imageUrl?: string;
  };
}

export interface AdjustMasterWarehouseStockResult {
  success: boolean;
  newStock?: number;
  previousStock?: number;
  createdNewRow?: boolean;
  message: string;
}

/**
 * Aggiorna la colonna "Scorta" nella scheda "Magazzino Silph" del Foglio Master Google Sheets.
 * - delta < 0: scala la Scorta quando un giocatore preleva un oggetto in BORSA (clamped >= 0).
 * - delta > 0: incrementa la Scorta (o aggiunge una nuova riga se l'oggetto non è presente) quando si deposita da BORSA.
 */
export async function adjustMasterWarehouseStock(
  params: AdjustMasterWarehouseStockParams
): Promise<AdjustMasterWarehouseStockResult> {
  const cleanName = String(params.itemName || '').trim();
  const delta = Math.trunc(Number(params.delta) || 0);

  if (!cleanName || delta === 0) {
    return {
      success: false,
      message: 'Nome articolo o variazione quantità non validi.'
    };
  }

  // Se l'app è in modalità DB-Only su Cloudways, aggiorna direttamente MySQL
  if (getBackendSessionToken()) {
    const health = await checkCloudDbHealth();
    if (health.available && health.dbConnected && health.dataMode === 'db_only') {
      const dbRes = await adjustWarehouseStockInCloudDb(cleanName, delta);
      if (dbRes.ok) {
        invalidateCloudMasterCache();
        return {
          success: true,
          newStock: dbRes.stockQty,
          message:
            delta < 0
              ? `Scorta Magazzino Silph (DB) aggiornata: ${cleanName} (${dbRes.stockQty ?? 0}).`
              : `Depositato ${cleanName} x${delta} nel Magazzino Silph DB (Scorta: ${dbRes.stockQty ?? delta}).`
        };
      }
      return {
        success: false,
        message: dbRes.error || 'Errore aggiornamento Magazzino Silph su DB Cloudways.'
      };
    }
  }

  let token = params.accessToken || getCachedAccessToken();
  if (!token) {
    token = await getAccessToken();
  }
  if (!token) {
    return {
      success: false,
      message: 'Accesso Google richiesto per aggiornare la scorta su Magazzino Silph.'
    };
  }

  const cleanId = extractSpreadsheetId(params.masterSpreadsheetId || getMasterSpreadsheetId());
  if (!cleanId) {
    return {
      success: false,
      message: 'ID Foglio Master non configurato.'
    };
  }

  try {
    sheetTabsCache.delete(cleanId);
    const availableTitles = await getSpreadsheetTabTitles(token, cleanId);
    let warehouseTabTitle = resolveEncyclopediaTabName('WAREHOUSE', availableTitles);

    if (!warehouseTabTitle) {
      if (delta > 0) {
        const def = MASTER_ENCYCLOPEDIA_DEFINITIONS.WAREHOUSE;
        const created = await ensureSheetExists(token, cleanId, def.tabName, def.headers, []);
        if (!created) {
          return {
            success: false,
            message: 'Scheda "Magazzino Silph" non trovata e impossibile crearla sul Foglio Master.'
          };
        }
        sheetTabsCache.delete(cleanId);
        warehouseTabTitle = def.tabName;
      } else {
        return {
          success: false,
          message: 'Scheda "Magazzino Silph" non trovata nel Foglio Master.'
        };
      }
    }

    const escTab = warehouseTabTitle.replace(/'/g, "''");
    const readRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${encodeURIComponent(`'${escTab}'!A1:Z2000`)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );

    if (!readRes.ok) {
      if (readRes.status === 401) {
        const { invalidateAccessToken } = await import('./googleAuth');
        invalidateAccessToken();
      }
      return {
        success: false,
        message: `Impossibile leggere "${warehouseTabTitle}" dal Foglio Master (HTTP ${readRes.status}).`
      };
    }

    const readJson = await readRes.json();
    const rawRows: string[][] = Array.isArray(readJson?.values) ? readJson.values : [];

    // Locate header row (first non-empty row looking like column headers)
    let headerRowIndex = -1;
    let nameCol = 0;
    let repCol = 1;
    let qtyCol = 2;
    let impCol = 3;
    let descCol = 4;
    let effCol = 5;
    let imgCol = 6;

    for (let r = 0; r < Math.min(rawRows.length, 10); r++) {
      const row = rawRows[r] || [];
      if (!row.some((c) => String(c ?? '').trim().length > 0)) continue;
      const rowNorm = row.map((c) => normalizeTabLabelForMatch(String(c ?? '')));
      const looksHeader = rowNorm.some((c) =>
        ['NOME', 'ARTICOLO', 'REPARTO', 'SCORTA', 'IMPIEGO', 'DESCRIZ'].some((kw) => c.includes(kw))
      );
      if (looksHeader) {
        headerRowIndex = r;
        const nCol = findHeaderCol(rowNorm, ['NOME', 'ARTICOLO', 'STRUMENTO', 'OGGETTO']);
        if (nCol >= 0) nameCol = nCol;
        const rCol = findHeaderCol(rowNorm, ['REPARTO', 'CATEGORIA'], [nameCol]);
        if (rCol >= 0) repCol = rCol;
        const qCol = findHeaderCol(rowNorm, ['SCORTA', 'QUANTIT', 'QTA'], [nameCol, repCol]);
        if (qCol >= 0) qtyCol = qCol;
        const iCol = findHeaderCol(rowNorm, ['IMPIEGO', 'USO', 'NOTE'], [nameCol, repCol, qtyCol]);
        if (iCol >= 0) impCol = iCol;
        const dCol = findHeaderCol(rowNorm, ['DESCRIZ'], [nameCol, repCol, qtyCol, impCol]);
        if (dCol >= 0) descCol = dCol;
        const eCol = findHeaderCol(rowNorm, ['EFFETT', 'MECCANIC', 'GDR'], [nameCol, repCol, qtyCol, impCol, descCol]);
        if (eCol >= 0) effCol = eCol;
        const imCol = findHeaderCol(rowNorm, ['URL', 'IMMAGINE', 'ICONA', 'SPRITE', 'IMAGE'], [nameCol, repCol, qtyCol, impCol, descCol, effCol]);
        if (imCol >= 0) imgCol = imCol;
      }
      break;
    }

    const startRow = headerRowIndex >= 0 ? headerRowIndex + 1 : 0;
    const normTarget = normalizeItemKey(cleanName);
    const translatedTarget = translateItemNameToItalian(cleanName);

    let matchedRowIdx = -1;
    let currentStock = 0;

    for (let r = startRow; r < rawRows.length; r++) {
      const row = rawRows[r] || [];
      const rawCellName = String(row[nameCol] ?? '').trim();
      if (!rawCellName) continue;
      const cellTranslated = translateItemNameToItalian(rawCellName);
      if (
        normalizeItemKey(rawCellName) === normTarget ||
        normalizeItemKey(cellTranslated) === normTarget ||
        areSameItemNames(rawCellName, cleanName) ||
        areSameItemNames(cellTranslated, translatedTarget)
      ) {
        matchedRowIdx = r;
        const rawQtyStr = String(row[qtyCol] ?? '').trim();
        const parsedQty = parseInt(rawQtyStr.replace(/\D/g, ''), 10);
        currentStock = !Number.isNaN(parsedQty) && parsedQty >= 0 ? parsedQty : 0;
        break;
      }
    }

    if (matchedRowIdx >= 0) {
      if (delta < 0) {
        const needed = Math.abs(delta);
        if (currentStock <= 0) {
          return {
            success: false,
            previousStock: currentStock,
            message: `Scorta esaurita nel Magazzino Silph per "${cleanName}".`
          };
        }
        if (currentStock < needed) {
          return {
            success: false,
            previousStock: currentStock,
            message: `Scorta insufficiente nel Magazzino Silph per "${cleanName}" (disponibili: ${currentStock}).`
          };
        }
      }

      const nextStock = Math.max(0, currentStock + delta);
      const sheetRowNum = matchedRowIdx + 1;
      const cellRef = `'${escTab}'!${colIdxToA1Letter(qtyCol)}${sheetRowNum}`;

      const putRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${encodeURIComponent(cellRef)}?valueInputOption=USER_ENTERED`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            range: cellRef,
            majorDimension: 'ROWS',
            values: [[String(nextStock)]]
          })
        }
      );

      if (!putRes.ok) {
        if (putRes.status === 403) {
          return {
            success: false,
            message: `Permessi di modifica mancanti sul Foglio Master per aggiornare la scorta in "${warehouseTabTitle}".`
          };
        }
        if (putRes.status === 401) {
          const { invalidateAccessToken } = await import('./googleAuth');
          invalidateAccessToken();
        }
        return {
          success: false,
          message: `Errore aggiornamento Scorta su "${warehouseTabTitle}" (HTTP ${putRes.status}).`
        };
      }

      if (getBackendSessionToken()) {
        await adjustWarehouseStockInCloudDb(cleanName, delta).catch(() => {});
        invalidateCloudMasterCache();
      }

      await fetchMasterEncyclopediasFromSheet(token, cleanId, {
        forceRefresh: true,
        skipFirestoreFallback: true
      }).catch(() => {});

      return {
        success: true,
        previousStock: currentStock,
        newStock: nextStock,
        createdNewRow: false,
        message:
          delta < 0
            ? `Scorta Magazzino Silph aggiornata: ${cleanName} (${currentStock} → ${nextStock}).`
            : `Depositato ${cleanName} x${delta} nel Magazzino Silph (Scorta: ${currentStock} → ${nextStock}).`
      };
    }

    // Item not found in Magazzino Silph
    if (delta < 0) {
      return {
        success: false,
        message: `Articolo "${cleanName}" non trovato nella scheda "${warehouseTabTitle}" del Foglio Master.`
      };
    }

    // Append a new row for deposited item
    const refItem = findPokeroleItemReference(cleanName);
    const maxCol = Math.max(nameCol, repCol, qtyCol, impCol, descCol, effCol, imgCol, 6);
    const newRow = new Array<string>(maxCol + 1).fill('');
    newRow[nameCol] = translatedTarget || cleanName;
    if (repCol >= 0) newRow[repCol] = params.itemDefaults?.reparto || refItem?.category || 'Deposito Allenatori';
    if (qtyCol >= 0) newRow[qtyCol] = String(delta);
    if (impCol >= 0) newRow[impCol] = params.itemDefaults?.impiego || 'Depositato da Borsa TRNR';
    if (descCol >= 0) newRow[descCol] = params.itemDefaults?.description || refItem?.description || '';
    if (effCol >= 0) newRow[effCol] = params.itemDefaults?.effect || refItem?.effect || '';
    if (imgCol >= 0) newRow[imgCol] = params.itemDefaults?.imageUrl || '';

    const appendRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${encodeURIComponent(`'${escTab}'!A1`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          majorDimension: 'ROWS',
          values: [newRow]
        })
      }
    );

    if (!appendRes.ok) {
      if (appendRes.status === 403) {
        return {
          success: false,
          message: `Permessi di modifica mancanti sul Foglio Master per aggiungere "${cleanName}" a "${warehouseTabTitle}".`
        };
      }
      if (appendRes.status === 401) {
        const { invalidateAccessToken } = await import('./googleAuth');
        invalidateAccessToken();
      }
      return {
        success: false,
        message: `Errore aggiunta riga in "${warehouseTabTitle}" (HTTP ${appendRes.status}).`
      };
    }

    if (getBackendSessionToken()) {
      await adjustWarehouseStockInCloudDb(cleanName, delta).catch(() => {});
      invalidateCloudMasterCache();
    }

    await fetchMasterEncyclopediasFromSheet(token, cleanId, {
      forceRefresh: true,
      skipFirestoreFallback: true
    }).catch(() => {});

    return {
      success: true,
      previousStock: 0,
      newStock: delta,
      createdNewRow: true,
      message: `Nuovo articolo registrato nel Magazzino Silph: ${newRow[nameCol]} (Scorta: ${delta}).`
    };
  } catch (err: any) {
    return {
      success: false,
      message: err?.message || 'Errore di rete durante aggiornamento Magazzino Silph.'
    };
  }
}
