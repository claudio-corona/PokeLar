import {
  ITALIAN_ABILITIES_DATABASE,
  ITALIAN_MOVES_DATABASE,
  ItalianAbilityEntry,
  ItalianItemEntry,
  ItalianMoveEntry
} from '../data/encyclopediaData';
import {
  findPokeroleItemReference,
  isPlaceholderDescription
} from '../data/pokeroleItemsDatabase';
import { normalizeItemKey, resolveMergedItemImageUrl } from '../services/pokeApiItemService';
import type { MagazzinoSilphItem, ModuleResponseTier } from '../types/pokelar';

export interface MasterModuleDefinition {
  id: string;
  name: string;
  tabName: string;
  defaultTiers: Record<number, ModuleResponseTier>;
}

export const MASTER_MODULE_DEFINITIONS: Record<string, MasterModuleDefinition> = {
  SCAN: {
    id: 'SCAN',
    name: 'Scansione Ambientale & Spettrometria',
    tabName: 'SCAN',
    defaultTiers: {
      0: {
        successes: 0,
        successLabel: '0 Successi (Fallimento)',
        title: 'Segnale Disturbato o Riflesso',
        description:
          'La scansione spettrale rimbalza su densità minerale anomala o schermatura ostile. Nessuna variazione termica isolata.',
        telemetry: 'Radiazioni: 0.08 μSv/h · Temp: N/D · Composizione: Interferenza',
        notes: 'Ripetere la scansione variando la frequenza di campionamento.'
      },
      1: {
        successes: 1,
        successLabel: '1 Successo (Minimo)',
        title: 'Anomalia Termica Superficiale',
        description:
          "Rilevata una debole alterazione della temperatura (+2.1°C) a circa 80 metri. Lieve traccia di calore disperso nell'aria.",
        telemetry: 'Temp: 21.5°C · Radiazioni: 0.10 μSv/h · Gas: O₂ 20.9%, N₂ 78%',
        notes: 'Possibile passaggio recente di entità vivente o fonte termica artificiale.'
      },
      2: {
        successes: 2,
        successLabel: '2 Successi (Nominale)',
        title: 'Firma Energetica Confermata',
        description:
          'Rilevamento ambientale chiaro: atmosfera respirabile stabile, radiazioni nella norma e traccia energetica continua proveniente dal settore adiacente.',
        telemetry: 'Temp: 19.4°C · Radiazioni: 0.12 μSv/h · O₂: 20.8% · Tracce ioniche: 1.06%',
        notes: 'Settore operativo sicuro. Presenza di 1 reattore o generatore ausiliario Silph.'
      },
      3: {
        successes: 3,
        successLabel: '3 Successi (Approfondito)',
        title: 'Varchi Occultati & Variazioni Ionizzanti',
        description:
          'La sonda individua varchi strutturali non visibili ad occhio nudo sigillati a -12 metri di profondità. Flusso ionizzante attivo sotto la superficie.',
        telemetry: 'Conduttività terreno: +42% · Varchi: 3 porte · Tracce bio: Positive',
        notes: 'Accesso secondario individuabile rimuovendo detriti superficiali.'
      },
      4: {
        successes: 4,
        successLabel: '4+ Successi (Critico Silph)',
        title: 'Analisi Molecolare Completa & Rivelazione Totale',
        description:
          'Rapporto spettrografico integrale ad altissima risoluzione: identificata schermatura integra, firma biologica Pokémon compatibile e assenza totale di tossine letali.',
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
        description:
          'Il terreno calpestato e le condizioni atmosferiche hanno disperso ogni impronta utile.',
        telemetry: 'Affidabilità Forense: 12% · Segni distintivi: Nulli'
      },
      1: {
        successes: 1,
        successLabel: '1 Successo (Minimo)',
        title: 'Lieve Impronta Parziale',
        description: 'Identificato un segno di pressione parziale nel terriccio umido.',
        telemetry: 'Affidabilità Forense: 45% · Pressione terreno: ~35 kg/cm²'
      },
      2: {
        successes: 2,
        successLabel: '2 Successi (Nominale)',
        title: 'Pista Biologica Nitida',
        description: 'Il passaggio risale a circa 40 minuti fa con andatura regolare.',
        telemetry: 'Affidabilità: 88% · Stima temporale: 35-45 min fa'
      },
      3: {
        successes: 3,
        successLabel: '3 Successi (Approfondito)',
        title: 'Traiettoria di Fuga & Marcatori Olfattivi',
        description: 'Ricostruita la sequenza esatta dei movimenti del soggetto.',
        telemetry: 'Affidabilità: 96% · Velocità stimata: 12 km/h'
      },
      4: {
        successes: 4,
        successLabel: '4+ Successi (Critico Silph)',
        title: 'Ricostruzione Forense Integrale',
        description: 'Identificata con certezza specie, stadio evolutivo e direzione esatta.',
        telemetry: 'Affidabilità: 99.8% · Coordinate agganciate'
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
        description: 'Ostruzione da rilievi o fitta coltre di nubi.',
        telemetry: 'Copertura Satellitare: 8% · Accuratezza GPS: ±250m'
      },
      1: {
        successes: 1,
        successLabel: '1 Successo (Minimo)',
        title: 'Orografia di Base',
        description: 'Mappati i rilievi principali e la linea di pendenza.',
        telemetry: 'Dislivello: +45m'
      },
      2: {
        successes: 2,
        successLabel: '2 Successi (Nominale)',
        title: 'Mappa del Settore Generata',
        description: "Visualizzati i sentieri battuti e i corsi d'acqua principali.",
        telemetry: 'Copertura Satellitare: 78%'
      },
      3: {
        successes: 3,
        successLabel: '3 Successi (Approfondito)',
        title: 'Grotte Naturali & Punti Panoramici',
        description: 'La scansione rivela cavità naturali e punti strategici.',
        telemetry: 'Rifugi naturali: 2 · Visibilità orizzonte: 14 km'
      },
      4: {
        successes: 4,
        successLabel: '4+ Successi (Critico Silph)',
        title: 'Modello 3D Satellitare ad Altissima Definizione',
        description: 'Mappatura tridimensionale completa con reticolo da 1 metro.',
        telemetry: 'Accuratezza: ±0.1m'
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
        description: 'Lo sweep radar mostra solo disturbi statici.',
        telemetry: 'Rapporto Segnale/Rumore: -8 dB'
      },
      1: {
        successes: 1,
        successLabel: '1 Successo (Minimo)',
        title: 'Eco Intermittente Isolato',
        description: 'Un segnale debole appare a ore 2 sul quadrante.',
        telemetry: 'Azimut: 058° · Distanza: ~450m'
      },
      2: {
        successes: 2,
        successLabel: '2 Successi (Nominale)',
        title: 'Contatto Radar Confermato',
        description: 'Bersaglio singolo tracciato con precisione.',
        telemetry: 'Azimut: 025° · Distanza: 320m'
      },
      3: {
        successes: 3,
        successLabel: '3 Successi (Approfondito)',
        title: 'Tracciamento Multi-Bersaglio & Taglia',
        description: 'Il radar aggancia due contorni distinti.',
        telemetry: 'Bersaglio A: 280m · Bersaglio B: 310m'
      },
      4: {
        successes: 4,
        successLabel: '4+ Successi (Critico Silph)',
        title: 'Lock-On Radar Tattico Silph Co.',
        description: 'Aggancio radar completo con previsione di traiettoria.',
        telemetry: 'Lock-On: ATTIVO [100%]'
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
        description: 'Nessun ritorno decifrabile sul display.',
        telemetry: 'Frequenza impulso: 24 kHz'
      },
      1: {
        successes: 1,
        successLabel: '1 Successo (Minimo)',
        title: 'Risonanza di Bassa Frequenza',
        description: 'Percepita una vibrazione sorda di ritorno.',
        telemetry: 'Profondità minima: >15m'
      },
      2: {
        successes: 2,
        successLabel: '2 Successi (Nominale)',
        title: 'Profilo Batimetrico Rilevato',
        description: 'Profondità registrata e corrente sottomarina mappata.',
        telemetry: 'Profondità: 18.2m · Corrente: 1.8 nodi'
      },
      3: {
        successes: 3,
        successLabel: '3 Successi (Approfondito)',
        title: 'Cavità Sommersa con Presenza Viva',
        description: 'Ampia camera subacquea con movimento biologico rilevato.',
        telemetry: 'Volume cavità: ~850 m³'
      },
      4: {
        successes: 4,
        successLabel: '4+ Successi (Critico Silph)',
        title: 'Scansione Acustica 3D a Risonanza Silph',
        description: 'Mappa volumetrica completa della struttura sommersa.',
        telemetry: 'Pressione: 1.9 bar · Accesso: Immediato'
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
        description: 'Impossibile calcolare i dosaggi clinici.',
        telemetry: 'Sensori: Fuori calibrazione'
      },
      1: {
        successes: 1,
        successLabel: '1 Successo (Minimo)',
        title: 'Triage di Base: Stress Elevato',
        description: 'Frequenza cardiaca accelerata o affaticamento.',
        telemetry: 'FC: 98 bpm · SpO₂: 96%'
      },
      2: {
        successes: 2,
        successLabel: '2 Successi (Nominale)',
        title: 'Parametri Vitali Stabili & Nessuna Tossina',
        description: 'Stato generale idoneo al proseguimento.',
        telemetry: 'FC: 74 bpm · SpO₂: 99%'
      },
      3: {
        successes: 3,
        successLabel: '3 Successi (Approfondito)',
        title: 'Tossina Latente Rilevata nei Tessuti',
        description: 'Tracce di veleno a lenta diffusione identificate.',
        telemetry: 'Tempo critico: 38 min'
      },
      4: {
        successes: 4,
        successLabel: '4+ Successi (Critico Silph)',
        title: 'Stabilizzazione Medica Totale Silph Co.',
        description: 'Piano terapeutico ottimizzato al milligrammo.',
        telemetry: 'Efficacia cure: +100%'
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
        description: 'La scheda presenta troppe interruzioni a cascata.',
        telemetry: 'Corto circuito: Attivo'
      },
      1: {
        successes: 1,
        successLabel: '1 Successo (Minimo)',
        title: 'Fusibile Bruciato & Linea Isolata',
        description: 'Localizzata interruzione sul fusibile ausiliario.',
        telemetry: 'Tensione rilevata: 3.2V'
      },
      2: {
        successes: 2,
        successLabel: '2 Successi (Nominale)',
        title: 'Guasto Circoscritto & Bypass Possibile',
        description: 'Individuato il componente danneggiato.',
        telemetry: 'Efficienza prevista: 82%'
      },
      3: {
        successes: 3,
        successLabel: '3 Successi (Approfondito)',
        title: 'Schema Elettrico Silph Ricostruito',
        description: 'Individuate linee di riserva dormienti.',
        telemetry: 'Stabilità bus dati: 94%'
      },
      4: {
        successes: 4,
        successLabel: '4+ Successi (Critico Silph)',
        title: 'Overclock Hardware & Efficienza Raddoppiata',
        description: 'Riparazione impeccabile con ottimizzazione termica.',
        telemetry: 'Efficienza: 125%'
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
        description: "L'autofocus non aggancia il contrasto.",
        telemetry: 'Frame RAW: Inutilizzabile'
      },
      1: {
        successes: 1,
        successLabel: '1 Successo (Minimo)',
        title: 'Scatto in Penombra Parziale',
        description: 'Frame a bassa risoluzione acquisito.',
        telemetry: 'Nitidezza: 42%'
      },
      2: {
        successes: 2,
        successLabel: '2 Successi (Nominale)',
        title: 'Frame RAW 4K Nitido',
        description: 'Acquisizione fotografica chiara e a fuoco.',
        telemetry: 'Risoluzione: 3840x2160 RAW'
      },
      3: {
        successes: 3,
        successLabel: '3 Successi (Approfondito)',
        title: 'Teleobiettivo Macro ad Alta Definizione',
        description: 'Zoom ottico 14x con dettagli micro-morfologici.',
        telemetry: 'Zoom: 14x Macro · Nitidezza: 94%'
      },
      4: {
        successes: 4,
        successLabel: '4+ Successi (Critico Silph)',
        title: 'Acquisizione Ottica Spettrale Integrale',
        description: 'Spettrometria ottica su pixel e cattura 240 fps.',
        telemetry: 'Sensore 4K HDR: 100%'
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
        description: 'Nessuna fluttuazione ectoplasmatica rilevata.',
        telemetry: 'Densità Ectoplasmatica: 0.01 μE/m³'
      },
      1: {
        successes: 1,
        successLabel: '1 Successo (Minimo)',
        title: 'Brivido Termico & Oscillazione Anomala',
        description: 'Calo termico locale di 4°C attorno a 8.4 Hz.',
        telemetry: 'Densità: 12.4 μE/m³ · Frequenza: 8.4 Hz'
      },
      2: {
        successes: 2,
        successLabel: '2 Successi (Nominale)',
        title: 'Presenza Ectoplasmatica Attiva',
        description: 'Una presenza intangibile sta osservando il gruppo.',
        telemetry: 'Densità: 34.0 μE/m³ · Distanza: ~6m'
      },
      3: {
        successes: 3,
        successLabel: '3 Successi (Approfondito)',
        title: 'Materializzazione Spettrale Imminente',
        description: "L'oscilloscopio traccia la sagoma di un Pokémon Spettro.",
        telemetry: 'Densità: 88.5 μE/m³ · Materializzazione: 65%'
      },
      4: {
        successes: 4,
        successLabel: '4+ Successi (Critico Silph)',
        title: 'Rivelazione Spettrale Totale & Risonanza Silph Scope',
        description: "L'entità viene proiettata nitidamente sul display perdendo ogni invisibilità.",
        telemetry: 'Risonanza: 100% · Visibilità: ASSOLUTA'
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
        description: 'Pokémon configurato dal Master nella sezione Gestione DEX.',
        telemetry: 'Identificazione diretta DB'
      }
    }
  }
};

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
    const lowerOrEqual = keys.filter((k) => k <= s);
    if (lowerOrEqual.length > 0) {
      const bestKey = lowerOrEqual[lowerOrEqual.length - 1];
      completed[s] = {
        ...parsed[bestKey],
        successes: s,
        successLabel: s === 1 ? '1 Successo' : s >= 4 ? '4+ Successi (Critico)' : `${s} Successi`
      };
    } else {
      completed[s] = {
        successes: s,
        successLabel: s === 0 ? '0 Successi' : `${s} Successi`,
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
      imageUrl: wh.imageUrl || matched?.imageUrl || resolveMergedItemImageUrl(wh.name),
      description:
        wh.description && !isPlaceholderDescription(wh.description)
          ? wh.description
          : matched?.description || ref?.description || wh.impiego || '',
      effect: wh.effect && wh.effect.trim() ? wh.effect : matched?.effect || ref?.effect || '',
      matchedFromEncyclopedia: Boolean(matched) || wh.matchedFromEncyclopedia
    };
  });
}
