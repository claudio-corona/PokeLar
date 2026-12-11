import { canonicalSkill, skillLabel, skillValue } from './pokeroleSkills';
/**
 * Silph Corporation - Official Italian Pokémon Encyclopedia Data
 * Provides comprehensive Italian databases for:
 * 1. Strumenti (Items) with PokeAPI sprites and gameplay descriptions
 * 2. Mosse (Moves) with Type, Category, Power, Accuracy, PP, and effects
 * 3. Abilità (Abilities) with Type, Triggers, and RPG mechanics
 */

import { POKEROLE_FALLBACK_ENCYCLOPEDIA_ITEMS } from './pokeroleItemsDatabase';

export interface ItalianItemEntry {
  isPokeball?: boolean;
  dbId?: number;
  id: string;
  name: string;
  category: 'Poké Ball' | 'Medicinale' | 'Cura Status' | 'Bacche' | 'Strumento Lotta' | 'Evoluzione' | 'Strumento Base' | 'Potenziamento' | string;
  description: string;
  effect: string;
  imageUrl?: string;
  cost?: string;
  isFromCatalog?: boolean;
}

export type MoveEffectGroup = {
  id: string;
  recipient: 'user' | 'resolved_target';
  chanceDice: number;
  rollScope: 'per_action' | 'per_recipient';
  effects: {kind: string; stat?: string; condition?: string; amount?: number}[];
};
export type MoveMechanic = {kind: string} & Record<string, unknown>;

export interface ItalianMoveEntry {
  id: string;
  name: string;
  nameEn?: string;
  type: 'Normale' | 'Fuoco' | 'Acqua' | 'Erba' | 'Elettro' | 'Ghiaccio' | 'Lotta' | 'Veleno' | 'Terra' | 'Volante' | 'Psico' | 'Coleottero' | 'Roccia' | 'Spettro' | 'Drago' | 'Acciaio' | 'Buio' | 'Folletto' | 'Senza tipo';
  category: 'Fisico' | 'Speciale' | 'Stato' | 'Fisica' | 'Supporto' | 'Come la mossa di base' | 'Fisica o speciale' | 'Speciale o fisica';
  power: number | string;
  accuracy: number | string;
  pp: number;
  priority?: number;
  effect: string;
  target?: string;
  description?: string;
  accuracyStat?: string;
  accuracySkill?: string;
  accuracyFormula?: string;
  accuracyPenalty?: string | null;
  reaction?: string | null;
  moveGroup?: string | null;
  sourcePage?: string | null;
  effectsJson?: {version: number; groups: MoveEffectGroup[]} | null;
  mechanicsJson?: {version: number; mechanics: MoveMechanic[]} | null;
  fixedDamage?: number | null;
  damageStat?: string;
  damageFormula?: string;
  properties?: string;
  comments?: string;
}

export interface ItalianAbilityEntry {
  id: string;
  dbId?: number;
  name: string;
  nameEn?: string;
  type: 'Passiva' | 'Attiva' | 'Reazione' | 'Comune' | 'Unica';
  trigger: string;
  description: string;
  mechanicalEffects?: string | null;
  sourcePage?: string | null;
  effectsJson?: {version: number; groups: MoveEffectGroup[]} | null;
  mechanicsJson?: {version: number; mechanics: MoveMechanic[]} | null;
  fixedDamage?: number | null;
}

// ---------------------------------------------------------------------------
// 1. ENCICLOPEDIA STRUMENTI IN ITALIANO (Pokérole GDR - fallback del catalogo)
// ---------------------------------------------------------------------------
export const ITALIAN_ITEMS_DATABASE: ItalianItemEntry[] = POKEROLE_FALLBACK_ENCYCLOPEDIA_ITEMS;

// ---------------------------------------------------------------------------
// 2. ENCICLOPEDIA MOSSE IN ITALIANO
// ---------------------------------------------------------------------------
export const ITALIAN_MOVES_DATABASE: ItalianMoveEntry[] = [
  // --- FUOCO ---
  {
    id: 'flamethrower',
    name: 'Lanciafiamme',
    nameEn: 'Flamethrower',
    type: 'Fuoco',
    category: 'Speciale',
    power: 90,
    accuracy: 100,
    pp: 15,
    effect: 'Emette un getto continuo di fiamme incandescenti. Ha il 10% di probabilità di infliggere Scottatura al bersaglio.'
  },
  {
    id: 'fire-blast',
    name: 'Fuocobomba',
    nameEn: 'Fire Blast',
    type: 'Fuoco',
    category: 'Speciale',
    power: 110,
    accuracy: 85,
    pp: 5,
    effect: 'Scatena una deflagrazione devastante a forma di kanji infuocato. Ha il 10% di probabilità di scottare il bersaglio.'
  },
  {
    id: 'flare-blitz',
    name: 'Fuococarica',
    nameEn: 'Flare Blitz',
    type: 'Fuoco',
    category: 'Fisico',
    power: 120,
    accuracy: 100,
    pp: 15,
    effect: 'Una carica devastante avvolti dal fuoco. Infligge il 33% di danno da contraccolpo a chi la usa e può scottare il bersaglio.'
  },
  {
    id: 'ember',
    name: 'Braciere',
    nameEn: 'Ember',
    type: 'Fuoco',
    category: 'Speciale',
    power: 40,
    accuracy: 100,
    pp: 25,
    effect: 'Lancia una raffica di piccole fiamme ardenti contro il nemico. Può scottare il bersaglio (10%).'
  },
  {
    id: 'fire-punch',
    name: 'Fuocopugno',
    nameEn: 'Fire Punch',
    type: 'Fuoco',
    category: 'Fisico',
    power: 75,
    accuracy: 100,
    pp: 15,
    effect: 'Colpisce il bersaglio con un pugno infuocato. Ha il 10% di probabilità di infliggere Scottatura.'
  },
  {
    id: 'will-o-wisp',
    name: 'Fuocofatuo',
    nameEn: 'Will-O-Wisp',
    type: 'Fuoco',
    category: 'Stato',
    power: '--',
    accuracy: 85,
    pp: 15,
    effect: 'Evoca fiammelle sinistre danzanti che avvolgono il bersaglio, infliggendogli infallibilmente lo stato di Scottatura.'
  },

  // --- ACQUA ---
  {
    id: 'surf',
    name: 'Surf',
    nameEn: 'Surf',
    type: 'Acqua',
    category: 'Speciale',
    power: 90,
    accuracy: 100,
    pp: 15,
    effect: 'Scatena un\'onda mastodontica che sommerge tutti i Pokémon adiacenti. Fuori dal combattimento permette di viaggiare sull\'acqua.'
  },
  {
    id: 'hydro-pump',
    name: 'Idropompa',
    nameEn: 'Hydro Pump',
    type: 'Acqua',
    category: 'Speciale',
    power: 110,
    accuracy: 80,
    pp: 5,
    effect: 'Spara un potente getto d\'acqua ad altissima pressione contro il bersaglio.'
  },
  {
    id: 'water-gun',
    name: 'Pistolacqua',
    nameEn: 'Water Gun',
    type: 'Acqua',
    category: 'Speciale',
    power: 40,
    accuracy: 100,
    pp: 25,
    effect: 'Spruzza un getto d\'acqua mirato contro il bersaglio.'
  },
  {
    id: 'scald',
    name: 'Idrovampata',
    nameEn: 'Scald',
    type: 'Acqua',
    category: 'Speciale',
    power: 80,
    accuracy: 100,
    pp: 15,
    effect: 'Lancia un getto di acqua bollente ad altissima temperatura. Ha un elevato 30% di probabilità di scottare il bersaglio.'
  },
  {
    id: 'aqua-jet',
    name: 'Acquagetto',
    nameEn: 'Aqua Jet',
    type: 'Acqua',
    category: 'Fisico',
    power: 40,
    accuracy: 100,
    pp: 20,
    priority: 1,
    effect: 'Il Pokémon si lancia in avanti a velocità fulminea avvolto dall\'acqua. Colpisce sempre per primo (Priorità +1).'
  },
  {
    id: 'waterfall',
    name: 'Cascata',
    nameEn: 'Waterfall',
    type: 'Acqua',
    category: 'Fisico',
    power: 80,
    accuracy: 100,
    pp: 15,
    effect: 'Carica fisica impetuosa degna di una cascata in piena. Ha il 20% di probabilità di far tentennare il nemico.'
  },

  // --- ERBA ---
  {
    id: 'energy-ball',
    name: 'Energipalla',
    nameEn: 'Energy Ball',
    type: 'Erba',
    category: 'Speciale',
    power: 90,
    accuracy: 100,
    pp: 10,
    effect: 'Attinge energia dalla natura circostante e la scarica in una sfera verde. Ha il 10% di probabilità di ridurre la Difesa Speciale del nemico.'
  },
  {
    id: 'solar-beam',
    name: 'Solarraggio',
    nameEn: 'Solar Beam',
    type: 'Erba',
    category: 'Speciale',
    power: 120,
    accuracy: 100,
    pp: 10,
    effect: 'Assorbe la luce solare al primo turno e rilascia un raggio devastante al secondo. Sotto la luce intensa del sole attacca istantaneamente.'
  },
  {
    id: 'vine-whip',
    name: 'Frustata',
    nameEn: 'Vine Whip',
    type: 'Erba',
    category: 'Fisico',
    power: 45,
    accuracy: 100,
    pp: 25,
    effect: 'Frusta il bersaglio con liane sottili e flessibili ad alta velocità.'
  },
  {
    id: 'giga-drain',
    name: 'Gigassorbimento',
    nameEn: 'Giga Drain',
    type: 'Erba',
    category: 'Speciale',
    power: 75,
    accuracy: 100,
    pp: 10,
    effect: 'Attacco drenante che assorbe la linfa vitale del nemico. Chi la usa recupera il 50% dei danni inflitti sotto forma di PS.'
  },
  {
    id: 'leech-seed',
    name: 'Parassiseme',
    nameEn: 'Leech Seed',
    type: 'Erba',
    category: 'Stato',
    power: '--',
    accuracy: 90,
    pp: 10,
    effect: 'Pianta un seme parassita sull\'avversario che gli sottrae 1/8 dei PS massimi a ogni turno, curando chi è in campo.'
  },
  {
    id: 'sleep-powder',
    name: 'Sonnifero',
    nameEn: 'Sleep Powder',
    type: 'Erba',
    category: 'Stato',
    power: '--',
    accuracy: 75,
    pp: 15,
    effect: 'Disperde una polvere profumata soporifera che addormenta all\'istante il bersaglio per 1-3 turni.'
  },

  // --- ELETTRO ---
  {
    id: 'thunderbolt',
    name: 'Fulmine',
    nameEn: 'Thunderbolt',
    type: 'Elettro',
    category: 'Speciale',
    power: 90,
    accuracy: 100,
    pp: 15,
    effect: 'Una potente scarica elettrica da centomila volt. Ha il 10% di probabilità di paralizzare il bersaglio.'
  },
  {
    id: 'thunder',
    name: 'Tuono',
    nameEn: 'Thunder',
    type: 'Elettro',
    category: 'Speciale',
    power: 110,
    accuracy: 70,
    pp: 10,
    effect: 'Un fulmine tempestoso scagliato dalle nubi. Ha il 30% di probabilità di paralizzare. Sotto la pioggia non fallisce mai (100% precisione).'
  },
  {
    id: 'thunder-wave',
    name: 'Tuononda',
    nameEn: 'Thunder Wave',
    type: 'Elettro',
    category: 'Stato',
    power: '--',
    accuracy: 90,
    pp: 20,
    effect: 'Rilascia un impulso elettrico a debole voltaggio ma continuo che paralizza il bersaglio, dimezzandone la velocità.'
  },
  {
    id: 'volt-switch',
    name: 'Invertivolt',
    nameEn: 'Volt Switch',
    type: 'Elettro',
    category: 'Speciale',
    power: 70,
    accuracy: 100,
    pp: 20,
    effect: 'Colpisce il bersaglio con un lampo elettrico e permette di ritirare istantaneamente il Pokémon per mandarne un altro in campo.'
  },
  {
    id: 'wild-charge',
    name: 'Sprizzalampo',
    nameEn: 'Wild Charge',
    type: 'Elettro',
    category: 'Fisico',
    power: 90,
    accuracy: 100,
    pp: 15,
    effect: 'Carica frontale scossa da archi elettrici violenti. Infligge a chi la usa 1/4 del danno inferto come contraccolpo.'
  },

  // --- NORMALE ---
  {
    id: 'tackle',
    name: 'Azione',
    nameEn: 'Tackle',
    type: 'Normale',
    category: 'Fisico',
    power: 40,
    accuracy: 100,
    pp: 35,
    effect: 'Carica a tutto corpo semplice e diretta contro il bersaglio.'
  },
  {
    id: 'quick-attack',
    name: 'Attacco Rapido',
    nameEn: 'Quick Attack',
    type: 'Normale',
    category: 'Fisico',
    power: 40,
    accuracy: 100,
    pp: 30,
    priority: 1,
    effect: 'Il Pokémon si muove a velocità impercettibile e colpisce prima che il nemico possa agire (Priorità +1).'
  },
  {
    id: 'slash',
    name: 'Lacerazione',
    nameEn: 'Slash',
    type: 'Normale',
    category: 'Fisico',
    power: 70,
    accuracy: 100,
    pp: 20,
    effect: 'Fendente inferto con unghie o lame acuminate. Ha un\'elevata probabilità di mandare a segno un Colpo Critico (+1 Crit).'
  },
  {
    id: 'swords-dance',
    name: 'Danzaspada',
    nameEn: 'Swords Dance',
    type: 'Normale',
    category: 'Stato',
    power: '--',
    accuracy: '--',
    pp: 20,
    effect: 'Danza di guerra rituale che moltiplica la determinazione combattiva. Aumenta l\'Attacco fisico di due stadi (+2 Atk).'
  },
  {
    id: 'body-slam',
    name: 'Corposcontro',
    nameEn: 'Body Slam',
    type: 'Normale',
    category: 'Fisico',
    power: 85,
    accuracy: 100,
    pp: 15,
    effect: 'Il Pokémon si lascia cadere con tutto il proprio peso sopra l\'avversario. Ha un ottimo 30% di probabilità di paralizzare.'
  },
  {
    id: 'hyper-beam',
    name: 'Iper Raggio',
    nameEn: 'Hyper Beam',
    type: 'Normale',
    category: 'Speciale',
    power: 150,
    accuracy: 90,
    pp: 5,
    effect: 'Colossale fascio di energia distruttiva concentrata. Se va a segno, il Pokémon deve riposare nel turno successivo per ricaricarsi.'
  },

  // --- GHIACCIO ---
  {
    id: 'ice-beam',
    name: 'Geloraggio',
    nameEn: 'Ice Beam',
    type: 'Ghiaccio',
    category: 'Speciale',
    power: 90,
    accuracy: 100,
    pp: 10,
    effect: 'Emette un raggio congelante azzurro a bassissima temperatura. Ha il 10% di probabilità di congelare completamente il bersaglio.'
  },
  {
    id: 'blizzard',
    name: 'Bora',
    nameEn: 'Blizzard',
    type: 'Ghiaccio',
    category: 'Speciale',
    power: 110,
    accuracy: 70,
    pp: 5,
    effect: 'Evoca una tempesta di vento gelido e grandine su tutti i nemici. 10% di congelare; precisione al 100% sotto la grandine o neve.'
  },
  {
    id: 'ice-shard',
    name: 'Geloscheggia',
    nameEn: 'Ice Shard',
    type: 'Ghiaccio',
    category: 'Fisico',
    power: 40,
    accuracy: 100,
    pp: 30,
    priority: 1,
    effect: 'Crea e scaglia istantaneamente schegge di ghiaccio affilate prima che il nemico reagisca (Priorità +1).'
  },

  // --- LOTTA ---
  {
    id: 'close-combat',
    name: 'Zuffa',
    nameEn: 'Close Combat',
    type: 'Lotta',
    category: 'Fisico',
    power: 120,
    accuracy: 100,
    pp: 5,
    effect: 'Raffica di colpi corpo a corpo a corta distanza senza badare alla guardia. Riduce la Difesa e la Difesa Speciale di chi la usa di un grado.'
  },
  {
    id: 'aura-sphere',
    name: 'Forzasfera',
    nameEn: 'Aura Sphere',
    type: 'Lotta',
    category: 'Speciale',
    power: 80,
    accuracy: '--',
    pp: 20,
    effect: 'Canalizza l\'energia spirituale interiore dell\'Aura in un proiettile infallibile. Non fallisce mai il bersaglio.'
  },
  {
    id: 'drain-punch',
    name: 'Assorbipugno',
    nameEn: 'Drain Punch',
    type: 'Lotta',
    category: 'Fisico',
    power: 75,
    accuracy: 100,
    pp: 10,
    effect: 'Pugno marziale che sottrae energia vitale. Chi la usa recupera una quantità di PS pari al 50% del danno inflitto.'
  },
  {
    id: 'bulk-up',
    name: 'Granfisico',
    nameEn: 'Bulk Up',
    type: 'Lotta',
    category: 'Stato',
    power: '--',
    accuracy: '--',
    pp: 20,
    effect: 'Gonfia e contrae i muscoli con grande concentrazione. Aumenta di un grado sia l\'Attacco che la Difesa fisica (+1 Atk, +1 Def).'
  },

  // --- TERRA ---
  {
    id: 'earthquake',
    name: 'Terremoto',
    nameEn: 'Earthquake',
    type: 'Terra',
    category: 'Fisico',
    power: 100,
    accuracy: 100,
    pp: 10,
    effect: 'Provoca un violento sisma che scuote il terreno e colpisce tutti i Pokémon sul campo. Raddoppia i danni se il nemico è sottoterra con Fossa.'
  },
  {
    id: 'earth-power',
    name: 'Geoforza',
    nameEn: 'Earth Power',
    type: 'Terra',
    category: 'Speciale',
    power: 90,
    accuracy: 100,
    pp: 10,
    effect: 'Fa eruttare il terreno sotto i piedi del bersaglio. Ha il 10% di probabilità di abbassare la Difesa Speciale nemica.'
  },

  // --- VOLANTE ---
  {
    id: 'brave-bird',
    name: 'Baldeali',
    nameEn: 'Brave Bird',
    type: 'Volante',
    category: 'Fisico',
    power: 120,
    accuracy: 100,
    pp: 15,
    effect: 'Picchiata eroica a velocità ultrasonica con ali spiegate. Infligge a chi la usa 1/3 dei danni inferti come contraccolpo.'
  },
  {
    id: 'roost',
    name: 'Trespolo',
    nameEn: 'Roost',
    type: 'Volante',
    category: 'Stato',
    power: '--',
    accuracy: '--',
    pp: 10,
    effect: 'Il Pokémon atterra per riposare le ali, recuperando il 50% dei suoi PS massimi e perdendo il tipo Volante fino alla fine del turno.'
  },

  // --- PSICO ---
  {
    id: 'psychic',
    name: 'Psichico',
    nameEn: 'Psychic',
    type: 'Psico',
    category: 'Speciale',
    power: 90,
    accuracy: 100,
    pp: 10,
    effect: 'Onda telecinetica concentrata scagliata contro la mente nemica. Ha il 10% di probabilità di abbassarne la Difesa Speciale.'
  },
  {
    id: 'calm-mind',
    name: 'Calmacente',
    nameEn: 'Calm Mind',
    type: 'Psico',
    category: 'Stato',
    power: '--',
    accuracy: '--',
    pp: 20,
    effect: 'Placa la mente e concentra i poteri extrasensoriali. Aumenta di un grado sia l\'Attacco Speciale sia la Difesa Speciale (+1 SpA, +1 SpD).'
  },

  // --- SPETTRO ---
  {
    id: 'shadow-ball',
    name: 'Palla Ombra',
    nameEn: 'Shadow Ball',
    type: 'Spettro',
    category: 'Speciale',
    power: 80,
    accuracy: 100,
    pp: 15,
    effect: 'Proietta una sfera condensata di oscurità ectoplasmatica. Ha il 20% di probabilità di ridurre la Difesa Speciale del nemico.'
  },
  {
    id: 'shadow-sneak',
    name: 'Ombrabattito',
    nameEn: 'Shadow Sneak',
    type: 'Spettro',
    category: 'Fisico',
    power: 40,
    accuracy: 100,
    pp: 30,
    priority: 1,
    effect: 'Estende la propria ombra dietro all\'avversario per colpirlo all\'improvviso alle spalle (Priorità +1).'
  },

  // --- DRAGO ---
  {
    id: 'dragon-claw',
    name: 'Dragartigli',
    nameEn: 'Dragon Claw',
    type: 'Drago',
    category: 'Fisico',
    power: 80,
    accuracy: 100,
    pp: 15,
    effect: 'Lacerazione brutale inferta con enormi artigli intrisi di pura energia draconica.'
  },
  {
    id: 'draco-meteor',
    name: 'Dragobolide',
    nameEn: 'Draco Meteor',
    type: 'Drago',
    category: 'Speciale',
    power: 130,
    accuracy: 90,
    pp: 5,
    effect: 'Evoca comete incandescenti dallo spazio che precipitano sul campo. Riduce drasticamente di due gradi l\'Attacco Speciale di chi la usa.'
  },
  {
    id: 'dragon-dance',
    name: 'Dragodanza',
    nameEn: 'Dragon Dance',
    type: 'Drago',
    category: 'Stato',
    power: '--',
    accuracy: '--',
    pp: 20,
    effect: 'Danza mistica rituale dei draghi che accelera il battito cardiaco. Incrementa sia l\'Attacco fisico che la Velocità di un grado (+1 Atk, +1 Spe).'
  },

  // --- BUIO ---
  {
    id: 'crunch',
    name: 'Sgranocchio',
    nameEn: 'Crunch',
    type: 'Buio',
    category: 'Fisico',
    power: 80,
    accuracy: 100,
    pp: 15,
    effect: 'Morso brutale con zanne affilate e minacciose. Ha il 20% di probabilità di abbassare la Difesa fisica del bersaglio.'
  },
  {
    id: 'dark-pulse',
    name: 'Neropulsar',
    nameEn: 'Dark Pulse',
    type: 'Buio',
    category: 'Speciale',
    power: 80,
    accuracy: 100,
    pp: 15,
    effect: 'Sprigiona un\'aura malevola intrisa di cattivi pensieri. Ha il 20% di probabilità di far tentennare il nemico.'
  },
  {
    id: 'sucker-punch',
    name: 'Sbigottimento',
    nameEn: 'Sucker Punch',
    type: 'Buio',
    category: 'Fisico',
    power: 70,
    accuracy: 100,
    pp: 5,
    priority: 1,
    effect: 'Colpisce il nemico prima che sferri il proprio attacco (Priorità +1). Fallisce se il nemico ha scelto una mossa di stato.'
  },

  // --- ACCIAIO ---
  {
    id: 'flash-cannon',
    name: 'Cannonflash',
    nameEn: 'Flash Cannon',
    type: 'Acciaio',
    category: 'Speciale',
    power: 80,
    accuracy: 100,
    pp: 10,
    effect: 'Raccoglie tutta l\'energia luminosa del proprio corpo metallico e la scarica in un lampo. Ha il 10% di ridurre la Difesa Speciale nemica.'
  },
  {
    id: 'iron-head',
    name: 'Metaltestata',
    nameEn: 'Iron Head',
    type: 'Acciaio',
    category: 'Fisico',
    power: 80,
    accuracy: 100,
    pp: 15,
    effect: 'Testata violentissima inferta con una fronte dura come il ferro battuto. Ha il 30% di probabilità di far tentennare il bersaglio.'
  },
  {
    id: 'iron-defense',
    name: 'Ferroscudo',
    nameEn: 'Iron Defense',
    type: 'Acciaio',
    category: 'Stato',
    power: '--',
    accuracy: '--',
    pp: 15,
    effect: 'Indurisce il corpo fino a renderlo resistente come l\'acciaio temperato. Aumenta la Difesa fisica di 2 stadi (+2 Def).'
  },

  // --- FOLLETTO ---
  {
    id: 'moonblast',
    name: 'Forzalunare',
    nameEn: 'Moonblast',
    type: 'Folletto',
    category: 'Speciale',
    power: 95,
    accuracy: 100,
    pp: 15,
    effect: 'Attinge al potere benefico della luna scagliandolo in una deflagrazione magica. Ha il 30% di probabilità di ridurre l\'Attacco Speciale del nemico.'
  },
  {
    id: 'dazzling-gleam',
    name: 'Magibrillio',
    nameEn: 'Dazzling Gleam',
    type: 'Folletto',
    category: 'Speciale',
    power: 80,
    accuracy: 100,
    pp: 10,
    effect: 'Emana un lampo abbagliante e fatato che colpisce tutti gli avversari adiacenti sul campo.'
  },
  {
    id: 'play-rough',
    name: 'Carineria',
    nameEn: 'Play Rough',
    type: 'Folletto',
    category: 'Fisico',
    power: 90,
    accuracy: 90,
    pp: 10,
    effect: 'Attacca l\'avversario giocando con finta innocenza prima di colpirlo con vigore. Ha il 10% di probabilità di ridurne l\'Attacco fisico.'
  },

  // --- COLEOTTERO ---
  {
    id: 'x-scissor',
    name: 'Forbice X',
    nameEn: 'X-Scissor',
    type: 'Coleottero',
    category: 'Fisico',
    power: 80,
    accuracy: 100,
    pp: 15,
    effect: 'Incrocia falci, artigli o chele per sferrare un devastante fendente a forma di X sul bersaglio.'
  },
  {
    id: 'bug-buzz',
    name: 'Ronzio',
    nameEn: 'Bug Buzz',
    type: 'Coleottero',
    category: 'Speciale',
    power: 90,
    accuracy: 100,
    pp: 10,
    effect: 'Genera un\'onda sonica vibrazionale ad altissima frequenza. Ha il 10% di probabilità di abbassare la Difesa Speciale del nemico. Supera i Sostituti.'
  },
  {
    id: 'u-turn',
    name: 'Retromarcia',
    nameEn: 'U-turn',
    type: 'Coleottero',
    category: 'Fisico',
    power: 70,
    accuracy: 100,
    pp: 20,
    effect: 'Sferra un rapido attacco di disturbo e ritorna immediatamente nella sfera, consentendo all\'allenatore di scambiare il Pokémon nello stesso turno.'
  },
  {
    id: 'quiver-dance',
    name: 'Eledanza',
    nameEn: 'Quiver Dance',
    type: 'Coleottero',
    category: 'Stato',
    power: '--',
    accuracy: '--',
    pp: 20,
    effect: 'Danza mistica e aggraziata che amplifica tutti i sensi: aumenta contemporaneamente di 1 stadio Attacco Speciale, Difesa Speciale e Velocità.'
  },

  // --- ROCCIA ---
  {
    id: 'stone-edge',
    name: 'Pietrataglio',
    nameEn: 'Stone Edge',
    type: 'Roccia',
    category: 'Fisico',
    power: 100,
    accuracy: 80,
    pp: 5,
    effect: 'Conficca rocce acuminate nel corpo dell\'avversario dal basso. Elevata probabilità di infliggere un brutto colpo (colpo critico).'
  },
  {
    id: 'rock-slide',
    name: 'Frana',
    nameEn: 'Rock Slide',
    type: 'Roccia',
    category: 'Fisico',
    power: 75,
    accuracy: 90,
    pp: 10,
    effect: 'Scaraventa enormi massi contro tutti i Pokémon nemici adiacenti. Ha il 30% di probabilità di far tentennare i bersagli colpiti.'
  },
  {
    id: 'stealth-rock',
    name: 'Levitoroccia',
    nameEn: 'Stealth Rock',
    type: 'Roccia',
    category: 'Stato',
    power: '--',
    accuracy: '--',
    pp: 20,
    effect: 'Disperde sul campo nemico frammenti di roccia fluttuanti che infliggono danno fisso scalato alle debolezze ad ogni Pokémon avversario appena scende in campo.'
  },

  // --- VELENO ---
  {
    id: 'sludge-bomb',
    name: 'Fangobomba',
    nameEn: 'Sludge Bomb',
    type: 'Veleno',
    category: 'Speciale',
    power: 90,
    accuracy: 100,
    pp: 10,
    effect: 'Scaglia una bomba di fango tossico acido. Ha un alto 30% di probabilità di infliggere Avvelenamento al bersaglio.'
  },
  {
    id: 'poison-jab',
    name: 'Velenpuntura',
    nameEn: 'Poison Jab',
    type: 'Veleno',
    category: 'Fisico',
    power: 80,
    accuracy: 100,
    pp: 20,
    effect: 'Trafigge il nemico con un pugno o tentacolo intriso di tossina venefica. Ha il 30% di probabilità di avvelenare.'
  },
  {
    id: 'toxic',
    name: 'Tossina',
    nameEn: 'Toxic',
    type: 'Veleno',
    category: 'Stato',
    power: '--',
    accuracy: 90,
    pp: 10,
    effect: 'Inietta una tossina mortale che iperavvelena l\'avversario: il danno da veleno raddoppia progressivamente alla fine di ogni singolo turno di lotta.'
  },
  {
    id: 'venoshock',
    name: 'Velenoshock',
    nameEn: 'Venoshock',
    type: 'Veleno',
    category: 'Speciale',
    power: 65,
    accuracy: 100,
    pp: 10,
    effect: 'Inonda il nemico con una scossa liquida velenosa. La potenza raddoppia a 130 se il bersaglio è già avvelenato o iperavvelenato.'
  },

  // --- TATTICHE E SUPPORTO ---
  {
    id: 'swords-dance',
    name: 'Danzaspada',
    nameEn: 'Swords Dance',
    type: 'Normale',
    category: 'Stato',
    power: '--',
    accuracy: '--',
    pp: 20,
    effect: 'Una danza guerriera frenetica che stimola l\'aggressività: incrementa drasticamente l\'Attacco fisico di 2 stadi (+2 Atk).'
  },
  {
    id: 'substitute',
    name: 'Sostituto',
    nameEn: 'Substitute',
    type: 'Normale',
    category: 'Stato',
    power: '--',
    accuracy: '--',
    pp: 10,
    effect: 'Sacrifica il 25% dei propri PS massimi per creare un fantoccio esca che incassa tutti gli attacchi e protegge dai problemi di stato.'
  },
  {
    id: 'recover',
    name: 'Ripresa',
    nameEn: 'Recover',
    type: 'Normale',
    category: 'Stato',
    power: '--',
    accuracy: '--',
    pp: 10,
    effect: 'Rigenera all\'istante i tessuti cellulari del Pokémon, ripristinando il 50% dei suoi Punti Salute massimi.'
  },
  {
    id: 'calm-mind',
    name: 'Calmacente',
    nameEn: 'Calm Mind',
    type: 'Psico',
    category: 'Stato',
    power: '--',
    accuracy: '--',
    pp: 20,
    effect: 'Purifica la mente e focalizza il respiro: aumenta contemporaneamente l\'Attacco Speciale e la Difesa Speciale di 1 stadio.'
  },
  {
    id: 'dragon-dance',
    name: 'Dragodanza',
    nameEn: 'Dragon Dance',
    type: 'Drago',
    category: 'Stato',
    power: '--',
    accuracy: '--',
    pp: 20,
    effect: 'Danza ritmica sciamanica che accende il sangue draconico: aumenta di 1 stadio sia l\'Attacco fisico sia la Velocità.'
  },
  {
    id: 'earth-power',
    name: 'Geoforza',
    nameEn: 'Earth Power',
    type: 'Terra',
    category: 'Speciale',
    power: 90,
    accuracy: 100,
    pp: 10,
    effect: 'Fa eruttare il terreno sotto l\'avversario con energia tellurica. Ha il 10% di probabilità di abbassare la Difesa Speciale del nemico.'
  },
  {
    id: 'knock-off',
    name: 'Privazione',
    nameEn: 'Knock Off',
    type: 'Buio',
    category: 'Fisico',
    power: 65,
    accuracy: 100,
    pp: 20,
    effect: 'Colpisce l\'avversario con destrezza facendogli cadere e neutralizzando lo strumento tenuto. Infligge il 50% di danni in più se il bersaglio reggeva uno strumento.'
  },
  {
    id: 'taunt',
    name: 'Provocazione',
    nameEn: 'Taunt',
    type: 'Buio',
    category: 'Stato',
    power: '--',
    accuracy: 100,
    pp: 20,
    effect: 'Beffa e irride il nemico fino a farlo infuriare: per i successivi 3 turni, il bersaglio potrà usare esclusivamente mosse d\'attacco che arrecano danno.'
  }
];

// ---------------------------------------------------------------------------
// 3. ENCICLOPEDIA ABILITÀ IN ITALIANO
// ---------------------------------------------------------------------------
export const ITALIAN_ABILITIES_DATABASE: ItalianAbilityEntry[] = [
  {
    id: 'intimidate',
    name: 'Prepotenza',
    nameEn: 'Intimidate',
    type: 'Attiva',
    trigger: 'All\'ingresso in campo del Pokémon',
    description: 'Il Pokémon emette un ringhio o uno sguardo minaccioso appena scende in campo, intimidendo gli avversari e riducendo il loro Attacco fisico di 1 stadio.'
  },
  {
    id: 'levitate',
    name: 'Levitazione',
    nameEn: 'Levitate',
    type: 'Passiva',
    trigger: 'Sempre attiva',
    description: 'Il Pokémon fluttua a mezz\'aria, ottenendo totale immunità da tutte le mosse di tipo Terra, da Punte, Fielepunte, Rete Vischiosa e dall\'abilità Trappoarena.'
  },
  {
    id: 'static',
    name: 'Statico',
    nameEn: 'Static',
    type: 'Reazione',
    trigger: 'Quando subisce un attacco da contatto',
    description: 'Il corpo del Pokémon è carico di elettricità statica. Se subisce un attacco che richiede contatto fisico, ha il 30% di probabilità di paralizzare l\'attaccante.'
  },
  {
    id: 'technician',
    name: 'Tecnico',
    nameEn: 'Technician',
    type: 'Passiva',
    trigger: 'Durante il calcolo dei danni',
    description: 'Il Pokémon sfrutta con perizia eccezionale i colpi basilari. Tutte le mosse con potenza base pari o inferiore a 60 vedono la loro potenza aumentata del 50%.'
  },
  {
    id: 'overgrow',
    name: 'Erbaiuto',
    nameEn: 'Overgrow',
    type: 'Passiva',
    trigger: 'Quando i PS scendono sotto 1/3',
    description: 'In condizioni critiche di salute (PS pari o inferiori a un terzo), il flusso linfatico accelera potenziando del 50% tutte le mosse di tipo Erba.'
  },
  {
    id: 'blaze',
    name: 'Aiutofuoco',
    nameEn: 'Blaze',
    type: 'Passiva',
    trigger: 'Quando i PS scendono sotto 1/3',
    description: 'In situazioni disperate a salute critica (PS ≤ 1/3), il calore corporeo si infiamma potenziando del 50% tutte le mosse di tipo Fuoco.'
  },
  {
    id: 'torrent',
    name: 'Acquaiuto',
    nameEn: 'Torrent',
    type: 'Passiva',
    trigger: 'Quando i PS scendono sotto 1/3',
    description: 'Quando la salute scende sotto un terzo, i getti d\'acqua generati diventano travolgenti, potenziando del 50% le mosse di tipo Acqua.'
  },
  {
    id: 'inner-focus',
    name: 'Fuocodentro',
    nameEn: 'Inner Focus',
    type: 'Passiva',
    trigger: 'Sempre attiva',
    description: 'Grazie a una concentrazione zen incrollabile, il Pokémon non può mai essere fatto tentennare e ignora l\'effetto di Prepotenza.'
  },
  {
    id: 'sturdy',
    name: 'Vigore',
    nameEn: 'Sturdy',
    type: 'Passiva',
    trigger: 'Su colpi potenzialmente letali da pieno di salute',
    description: 'Il Pokémon è solido come la pietra: è immune alle mosse che provocano KO istantaneo (es. Abisso, Ghigliottina) e resiste con 1 PS se colpito da pieno di salute.'
  },
  {
    id: 'chlorophyll',
    name: 'Clorofilla',
    nameEn: 'Chlorophyll',
    type: 'Passiva',
    trigger: 'Sotto la luce intensa del sole',
    description: 'Sotto la luce solare accecante (Giorno di Sole), il metabolismo del Pokémon accelera vertiginosamente, raddoppiandone la Velocità di movimento.'
  },
  {
    id: 'swift-swim',
    name: 'Nuotovelox',
    nameEn: 'Swift Swim',
    type: 'Passiva',
    trigger: 'Durante la pioggia',
    description: 'A contatto con la pioggia battente (Pioggiadanza), il Pokémon fende le gocce d\'acqua con estrema agilità, raddoppiando la propria Velocità.'
  },
  {
    id: 'sand-stream',
    name: 'Sabbiafiume',
    nameEn: 'Sand Stream',
    type: 'Attiva',
    trigger: 'All\'ingresso in campo',
    description: 'Appena entra in lotta, evoca istantaneamente una violenta tempesta di sabbia per 5 turni, che danneggia tutti i non-Roccia/Terra/Acciaio e aumenta la Difesa Speciale dei Pokémon Roccia del 50%.'
  },
  {
    id: 'drizzle',
    name: 'Piovischio',
    nameEn: 'Drizzle',
    type: 'Attiva',
    trigger: 'All\'ingresso in campo',
    description: 'Non appena scende in campo, l\'atmosfera si rannuvola scatenando un temporale torrenziale per 5 turni che potenzia le mosse Acqua e indebolisce quelle Fuoco.'
  },
  {
    id: 'drought',
    name: 'Siccità',
    nameEn: 'Drought',
    type: 'Attiva',
    trigger: 'All\'ingresso in campo',
    description: 'Inonda il campo di una luce solare accecante e caldissima per 5 turni, potenziando le mosse Fuoco del 50% e dimezzando quelle Acqua.'
  },
  {
    id: 'water-absorb',
    name: 'Assorbacqua',
    nameEn: 'Water Absorb',
    type: 'Passiva',
    trigger: 'Quando subisce una mossa Acqua',
    description: 'Il corpo assorbe i liquidi idratando i tessuti: se viene colpito da un attacco di tipo Acqua, non subisce alcun danno e recupera fino a 1/4 dei suoi PS massimi.'
  },
  {
    id: 'volt-absorb',
    name: 'Assorbivolt',
    nameEn: 'Volt Absorb',
    type: 'Passiva',
    trigger: 'Quando subisce una mossa Elettro',
    description: 'Canalizza l\'energia elettrica nemica per rigenerarsi: se colpito da una mossa Elettro, non subisce danni e ricarica 1/4 dei propri PS massimi.'
  },
  {
    id: 'flash-fire',
    name: 'Fuocardore',
    nameEn: 'Flash Fire',
    type: 'Passiva',
    trigger: 'Quando subisce una mossa Fuoco',
    description: 'Il calore infiamma la sua sacca termica: ottiene immunità alle mosse Fuoco e potenzia le proprie mosse di tipo Fuoco del 50% per il resto della lotta.'
  },
  {
    id: 'flame-body',
    name: 'Corpodifuoco',
    nameEn: 'Flame Body',
    type: 'Reazione',
    trigger: 'Su attacchi fisici di contatto subiti',
    description: 'Il corpo emana un calore infernale. Chiunque colpisca il Pokémon con una mossa da contatto ha il 30% di probabilità di finire scottato. Dimezza i passi per schiudere le uova.'
  },
  {
    id: 'poison-point',
    name: 'Velenopunto',
    nameEn: 'Poison Point',
    type: 'Reazione',
    trigger: 'Su attacchi fisici di contatto subiti',
    description: 'La pelle è cosparsa di aculei tossici. Se colpito da mosse di contatto, ha il 30% di probabilità di avvelenare l\'attaccante.'
  },
  {
    id: 'synchronize',
    name: 'Sincronismo',
    nameEn: 'Synchronize',
    type: 'Reazione',
    trigger: 'Quando contrae un\'alterazione di stato',
    description: 'Legame empatico e psicosomatico: se il Pokémon subisce Avvelenamento, Paralisi o Scottatura, trasmette istantaneamente la medesima condizione all\'avversario.'
  },
  {
    id: 'serene-grace',
    name: 'Leggiadro',
    nameEn: 'Serene Grace',
    type: 'Passiva',
    trigger: 'Durante l\'uso di mosse con effetti secondari',
    description: 'Benedizione fatata della fortuna: raddoppia le probabilità che gli effetti secondari delle proprie mosse vadano a segno (es. paralisi, tentennamento, scottature).'
  },
  {
    id: 'prankster',
    name: 'Burla',
    nameEn: 'Prankster',
    type: 'Passiva',
    trigger: 'Quando usa mosse di Stato / Supporto',
    description: 'Lo spirito giocoso e beffardo dona riflessi istantanei: tutte le mosse di Stato/Supporto ottengono priorità aumentata (+1 Priority).'
  },
  {
    id: 'magic-bounce',
    name: 'Magispecchio',
    nameEn: 'Magic Bounce',
    type: 'Reazione',
    trigger: 'Quando bersagliato da mosse di Stato',
    description: 'Uno scudo psichico riflettente devia indietro contro l\'avversario qualsiasi mossa di stato, trappole (Punte, Levitoroccia) e alterazioni di stato.'
  },
  {
    id: 'speed-boost',
    name: 'Acceleratore',
    nameEn: 'Speed Boost',
    type: 'Passiva',
    trigger: 'Al termine di ogni turno di lotta',
    description: 'Il motore biologico del Pokémon accelera continuamente durante la corsa: alla fine di ogni turno, la sua Velocità aumenta di 1 stadio (+1 Spe).'
  },
  {
    id: 'pressure',
    name: 'Pressione',
    nameEn: 'Pressure',
    type: 'Passiva',
    trigger: 'Sempre attiva sui Pokémon avversari',
    description: 'Emana un\'aura imponente e minacciosa che intimorisce i rivali, costringendoli a consumare 2 PP per ogni mossa sferrata contro di lui.'
  },
  {
    id: 'adaptability',
    name: 'Adattabilità',
    nameEn: 'Adaptability',
    type: 'Passiva',
    trigger: 'Quando usa mosse dello stesso tipo del Pokémon',
    description: 'Il legame elementale è armonico: il bonus di attacco dello stesso tipo (STAB) viene incrementato da x1.5 a x2.0.'
  },
  {
    id: 'guts',
    name: 'Dentistretti',
    nameEn: 'Guts',
    type: 'Passiva',
    trigger: 'Quando è affetto da un\'alterazione di stato',
    description: 'Il dolore amplifica la furia combattiva: se il Pokémon è avvelenato, scottato o paralizzato, il suo Attacco fisico aumenta del 50% ed ignora il malus della scottatura.'
  },
  {
    id: 'sheer-force',
    name: 'Forzabruta',
    nameEn: 'Sheer Force',
    type: 'Passiva',
    trigger: 'Su mosse con effetti secondari',
    description: 'Rinuncia a qualsiasi effetto secondario delle mosse (come scottature o tentennamenti) per aumentare del 30% la potenza di tutti i colpi sferrati.'
  },
  {
    id: 'clear-body',
    name: 'Corpochiaro',
    nameEn: 'Clear Body',
    type: 'Passiva',
    trigger: 'Sempre attiva contro cali di statistiche',
    description: 'La superficie corporea pura e riflettente impedisce alle mosse o abilità nemiche (come Prepotenza) di ridurre le statistiche del Pokémon.'
  },
  {
    id: 'regenerator',
    name: 'Rigenera',
    nameEn: 'Regenerator',
    type: 'Reazione',
    trigger: 'Quando viene sostituito o richiamato nella sfera',
    description: 'La biologia riparatrice del Pokémon entra in funzione a riposo: ogni volta che viene richiamato e sostituito durante la lotta, recupera automaticamente 1/3 dei suoi PS massimi.'
  },
  {
    id: 'mold-breaker',
    name: 'Rompiforma',
    nameEn: 'Mold Breaker',
    type: 'Passiva',
    trigger: 'Durante l\'attacco',
    description: 'Le mosse del Pokémon ignorano totalmente qualsiasi abilità difensiva avversaria (come Levitazione, Vigore, Pelledura, Magidifesa, ecc.).'
  },
  {
    id: 'prankster',
    name: 'Burla',
    nameEn: 'Prankster',
    type: 'Passiva',
    trigger: 'Quando usa mosse di Stato',
    description: 'L\'indole beffarda conferisce priorità aumentata (+1 Priorità) a tutte le mosse di Stato e di supporto (es. Fuocofatuo, Provocazione, Tuononda).'
  },
  {
    id: 'rough-skin',
    name: 'Cartavetro',
    nameEn: 'Rough Skin',
    type: 'Reazione',
    trigger: 'Quando subisce un attacco da contatto',
    description: 'La pelle ruvida e scagliosa ferisce chiunque osi toccarla: chi sferra un colpo fisico da contatto subisce un contraccolpo pari a 1/8 dei suoi PS massimi.'
  },
  {
    id: 'iron-barbs',
    name: 'Spineferrate',
    nameEn: 'Iron Barbs',
    type: 'Reazione',
    trigger: 'Quando subisce un colpo da contatto',
    description: 'Le spine metalliche perforano l\'avversario che entra in contatto fisico, infliggendogli un danno da contraccolpo pari a 1/8 dei suoi PS massimi.'
  },
  {
    id: 'huge-power',
    name: 'Macroforza',
    nameEn: 'Huge Power',
    type: 'Passiva',
    trigger: 'Sempre attiva sulle mosse fisiche',
    description: 'Una muscolatura prodigiosa raddoppia (+100%) il valore totale dell\'Attacco fisico del Pokémon durante il combattimento.'
  },
  {
    id: 'lightning-rod',
    name: 'Parafulmine',
    nameEn: 'Lightning Rod',
    type: 'Reazione',
    trigger: 'Quando è presente una mossa di tipo Elettro',
    description: 'Attira e assorbe tutti gli attacchi di tipo Elettro sul campo: annulla il danno subito e aumenta di 1 stadio il proprio Attacco Speciale.'
  },
  {
    id: 'volt-absorb',
    name: 'Assorbivolt',
    nameEn: 'Volt Absorb',
    type: 'Reazione',
    trigger: 'Quando colpito da mosse di tipo Elettro',
    description: 'Invece di subire danni da attacchi di tipo Elettro, ne assorbe la corrente ripristinando il 25% dei propri PS massimi.'
  },
  {
    id: 'flash-fire',
    name: 'Fuocardore',
    nameEn: 'Flash Fire',
    type: 'Reazione',
    trigger: 'Quando colpito da attacchi di tipo Fuoco',
    description: 'Diventa totalmente immune alle fiamme: assorbendo un attacco di tipo Fuoco potenzia del 50% le proprie mosse di tipo Fuoco successive.'
  },
  {
    id: 'dry-skin',
    name: 'Pellearsa',
    nameEn: 'Dry Skin',
    type: 'Passiva',
    trigger: 'Con acqua, pioggia o fuoco',
    description: 'Assorbe le mosse Acqua e recupera PS sotto la pioggia battente, ma subisce il 25% di danni in più da attacchi di Fuoco o sotto sole intenso.'
  },
  {
    id: 'poison-heal',
    name: 'Velencura',
    nameEn: 'Poison Heal',
    type: 'Passiva',
    trigger: 'Se affetto da Avvelenamento',
    description: 'Invece di subire danni dall\'avvelenamento o iperavvelenamento, il Pokémon converte la tossina recuperando 1/8 dei propri PS massimi ogni turno.'
  },
  {
    id: 'serene-grace',
    name: 'Serenograzia',
    nameEn: 'Serene Grace',
    type: 'Passiva',
    trigger: 'Su probabilità di effetti secondari',
    description: 'La grazia divina raddoppia la probabilità percentuale di attivazione di tutti gli effetti secondari delle proprie mosse (es. congelamento da 10% a 20%).'
  },
  {
    id: 'synchronize',
    name: 'Sincronismo',
    nameEn: 'Synchronize',
    type: 'Reazione',
    trigger: 'Quando subisce un\'alterazione di stato',
    description: 'Se il Pokémon viene avvelenato, paralizzato o scottato da un avversario, trasmette istantaneamente la medesima alterazione di stato anche al nemico.'
  },
  {
    id: 'multiscale',
    name: 'Multisquame',
    nameEn: 'Multiscale',
    type: 'Passiva',
    trigger: 'Quando i PS sono al 100%',
    description: 'Finché il Pokémon mantiene i suoi Punti Salute al massimo (100%), tutti i danni subiti da qualsiasi attacco nemico vengono dimezzati (-50%).'
  },
  {
    id: 'wonder-guard',
    name: 'Magidifesa',
    nameEn: 'Wonder Guard',
    type: 'Passiva',
    trigger: 'Contro tutti gli attacchi diretti',
    description: 'Scudo mistico impenetrabile: il Pokémon può essere danneggiato solo ed esclusivamente da mosse offensive che risultano superefficaci contro il suo tipo.'
  },
  {
    id: 'swarm',
    name: 'Aiutinsetto',
    nameEn: 'Swarm',
    type: 'Passiva',
    trigger: 'Quando i PS scendono sotto la metà (≤ 1/2)',
    description: 'Le penalità da dolore non riducono i successi di precisione o danno delle mosse di tipo Coleottero. A PS ≤ 50%, le mosse Coleottero ottengono +2 dadi extra al danno.'
  },
  {
    id: 'vital-spirit',
    name: 'Spiritovivo',
    nameEn: 'Vital Spirit',
    type: 'Passiva',
    trigger: 'Sempre attiva contro il Sonno',
    description: 'La vitalità inesauribile rende il Pokémon completamente immune allo stato Sonno. Anche mosse o strumenti che inducono sonno su sé stessi falliscono.'
  },
  {
    id: 'trace',
    name: 'Traccia',
    nameEn: 'Trace',
    type: 'Attiva',
    trigger: 'All\'ingresso in campo',
    description: 'Scansiona e copia automaticamente l\'abilità di un Pokémon avversario presente sul campo fino alla sostituzione o al termine della scena.'
  },
  {
    id: 'download',
    name: 'Download',
    nameEn: 'Download',
    type: 'Attiva',
    trigger: 'All\'ingresso in campo',
    description: 'Analizza le difese del bersaglio: aumenta di 1 grado l\'Attacco fisico se la Difesa nemica è inferiore alla Difesa Speciale, altrimenti aumenta l\'Attacco Speciale.'
  },
  {
    id: 'analytic',
    name: 'Ponderazione',
    nameEn: 'Analytic',
    type: 'Passiva',
    trigger: 'Quando agisce per ultimo nel turno',
    description: 'Se il Pokémon esegue la propria mossa dopo che il bersaglio ha già agito nel turno corrente, la potenza dell\'attacco aumenta del 30%.'
  },
  {
    id: 'run-away',
    name: 'Fugafacile',
    nameEn: 'Run Away',
    type: 'Passiva',
    trigger: 'Durante i tentativi di fuga',
    description: 'Garantisce la riuscita automatica della fuga dagli incontri con Pokémon selvatici e ignora effetti di intrappolamento fuori dalla lotta.'
  },
  {
    id: 'keen-eye',
    name: 'Sguardofermo',
    nameEn: 'Keen Eye',
    type: 'Passiva',
    trigger: 'Sempre attiva sulla Precisione',
    description: 'La vista acuta impedisce agli avversari di ridurre la Precisione del Pokémon e ignora i bonus di Evasione nemici.'
  },
  {
    id: 'rock-head',
    name: 'Testadura',
    nameEn: 'Rock Head',
    type: 'Passiva',
    trigger: 'Su mosse con contraccolpo',
    description: 'Il cranio corazzato assorbe l\'impatto: annulla completamente i danni da contraccolpo delle proprie mosse (es. Sdobba, Zuccata, Baldeali).'
  },
  {
    id: 'shed-skin',
    name: 'Muta',
    nameEn: 'Shed Skin',
    type: 'Reazione',
    trigger: 'Al termine di ogni turno',
    description: 'Cambiando pelle periodicamente, il Pokémon ha il 30% di probabilità alla fine di ogni turno di guarire spontaneamente da qualsiasi alterazione di stato.'
  },
  {
    id: 'sap-sipper',
    name: 'Mangiaerba',
    nameEn: 'Sap Sipper',
    type: 'Reazione',
    trigger: 'Quando colpito da mosse di tipo Erba',
    description: 'Annulla completamente il danno di qualsiasi mossa di tipo Erba subita e aumenta invece di 1 stadio il proprio Attacco fisico.'
  },
  {
    id: 'super-luck',
    name: 'Supersorte',
    nameEn: 'Super Luck',
    type: 'Passiva',
    trigger: 'Durante gli attacchi diretti',
    description: 'La fortuna innata aumenta di 1 grado la probabilità di mettere a segno un Brutto Colpo con tutte le proprie mosse offensive.'
  },
  {
    id: 'hustle',
    name: 'Tuttafretta',
    nameEn: 'Hustle',
    type: 'Passiva',
    trigger: 'Sulle mosse fisiche',
    description: 'Aumenta del 50% la potenza delle mosse fisiche (+1 dado / bonus attacco), ma riduce leggermente la precisione dei colpi.'
  },
  {
    id: 'insomnia',
    name: 'Insonnia',
    nameEn: 'Insomnia',
    type: 'Passiva',
    trigger: 'Sempre attiva contro il Sonno',
    description: 'Il Pokémon non può addormentarsi in nessun caso ed è immune a qualsiasi effetto, mossa o condizione di Sonno.'
  },
  {
    id: 'oblivious',
    name: 'Indifferenza',
    nameEn: 'Oblivious',
    type: 'Passiva',
    trigger: 'Sempre attiva contro Infatuazione e Provocazione',
    description: 'Rende il Pokémon immune a Infatuazione, Provocazione e agli effetti di Prepotenza.'
  },
  {
    id: 'overcoat',
    name: 'Copricapo',
    nameEn: 'Overcoat',
    type: 'Passiva',
    trigger: 'Durante meteo avverso o mosse polvere',
    description: 'Protegge completamente il Pokémon dai danni della Tempesta di Sabbia, della Grandine/Neve e dalle mosse basate su polveri o spore.'
  }
];

export function normalizeAbilityLookupKey(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/\[.*?\]/g, ' ')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Finds an ability in the Italian Encyclopedia (preferring campaign catalog entries)
 * matching either the Italian name (`name`) or the English name (`nameEn`).
 */
export function findMatchingAbilityInEncyclopedia(
  rawAbilityName: string,
  abilitiesCatalog: ItalianAbilityEntry[]
): ItalianAbilityEntry | undefined {
  const key = normalizeAbilityLookupKey(rawAbilityName);
  if (!key || !abilitiesCatalog || abilitiesCatalog.length === 0) return undefined;

  // 1. Exact Italian or English normalized match
  const exact = abilitiesCatalog.find((entry) => {
    const itKey = normalizeAbilityLookupKey(entry.name);
    const enKey = normalizeAbilityLookupKey(entry.nameEn || '');
    return itKey === key || (enKey !== '' && enKey === key);
  });
  if (exact) return exact;

  // 2. Bilingual slash/dash formats like "Tecnico / Technician"
  const parts = rawAbilityName
    .split(/[/|–—-]/)
    .map((p) => normalizeAbilityLookupKey(p))
    .filter((p) => p.length >= 3);
  for (const partKey of parts) {
    const partMatch = abilitiesCatalog.find((entry) => {
      const itKey = normalizeAbilityLookupKey(entry.name);
      const enKey = normalizeAbilityLookupKey(entry.nameEn || '');
      return itKey === partKey || (enKey !== '' && enKey === partKey);
    });
    if (partMatch) return partMatch;
  }

  return undefined;
}

const EN_TO_IT_POKEMON_TYPES: Record<string, string> = {
  NORMAL: 'Normale',
  FIRE: 'Fuoco',
  WATER: 'Acqua',
  GRASS: 'Erba',
  ELECTRIC: 'Elettro',
  ICE: 'Ghiaccio',
  FIGHTING: 'Lotta',
  POISON: 'Veleno',
  GROUND: 'Terra',
  FLYING: 'Volante',
  PSYCHIC: 'Psico',
  BUG: 'Coleottero',
  ROCK: 'Roccia',
  GHOST: 'Spettro',
  DRAGON: 'Drago',
  DARK: 'Buio',
  STEEL: 'Acciaio',
  FAIRY: 'Folletto'
};

export function translatePokemonTypeToItalian(rawType: string): string {
  const trimmed = (rawType || '').trim();
  if (!trimmed) return trimmed;
  // Preserve suffix like "(4x)" or "(2x)"
  const match = trimmed.match(/^([a-zA-ZÀ-ÿ]+)(.*)$/);
  if (!match) return trimmed;
  const word = match[1].toUpperCase();
  const rest = match[2] || '';
  const translated = EN_TO_IT_POKEMON_TYPES[word];
  return translated ? `${translated}${rest}` : trimmed;
}

export function translateTypeListToItalian(types?: string[]): string[] {
  if (!types || types.length === 0) return [];
  return types.map((t) => translatePokemonTypeToItalian(t)).filter(Boolean);
}

/**
 * Visual styling configuration for Pokémon types in the Italian encyclopedia
 */
export const POKEMON_TYPE_CONFIG: Record<
  string,
  { label: string; bg: string; text: string; border: string; glow: string }
> = {
  Normale: { label: 'Normale', bg: 'bg-stone-500/20', text: 'text-stone-300', border: 'border-stone-500/40', glow: 'shadow-[0_0_8px_rgba(168,162,158,0.2)]' },
  Fuoco: { label: 'Fuoco', bg: 'bg-orange-500/20', text: 'text-orange-400', border: 'border-orange-500/50', glow: 'shadow-[0_0_10px_rgba(249,115,22,0.3)]' },
  Acqua: { label: 'Acqua', bg: 'bg-sky-500/20', text: 'text-sky-400', border: 'border-sky-500/50', glow: 'shadow-[0_0_10px_rgba(14,165,233,0.3)]' },
  Erba: { label: 'Erba', bg: 'bg-emerald-500/20', text: 'text-emerald-400', border: 'border-emerald-500/50', glow: 'shadow-[0_0_10px_rgba(16,185,129,0.3)]' },
  Elettro: { label: 'Elettro', bg: 'bg-amber-500/20', text: 'text-amber-300', border: 'border-amber-500/50', glow: 'shadow-[0_0_10px_rgba(245,158,11,0.3)]' },
  Ghiaccio: { label: 'Ghiaccio', bg: 'bg-cyan-500/20', text: 'text-cyan-300', border: 'border-cyan-400/50', glow: 'shadow-[0_0_10px_rgba(6,182,212,0.3)]' },
  Lotta: { label: 'Lotta', bg: 'bg-rose-700/20', text: 'text-rose-400', border: 'border-rose-600/50', glow: 'shadow-[0_0_10px_rgba(225,29,72,0.3)]' },
  Veleno: { label: 'Veleno', bg: 'bg-purple-600/20', text: 'text-purple-300', border: 'border-purple-500/50', glow: 'shadow-[0_0_10px_rgba(168,85,247,0.3)]' },
  Terra: { label: 'Terra', bg: 'bg-amber-700/20', text: 'text-amber-400', border: 'border-amber-600/50', glow: 'shadow-[0_0_8px_rgba(217,119,6,0.25)]' },
  Volante: { label: 'Volante', bg: 'bg-indigo-500/20', text: 'text-indigo-300', border: 'border-indigo-400/50', glow: 'shadow-[0_0_10px_rgba(99,102,241,0.3)]' },
  Psico: { label: 'Psico', bg: 'bg-pink-500/20', text: 'text-pink-300', border: 'border-pink-500/50', glow: 'shadow-[0_0_10px_rgba(236,72,153,0.3)]' },
  Coleottero: { label: 'Coleottero', bg: 'bg-lime-600/20', text: 'text-lime-300', border: 'border-lime-500/50', glow: 'shadow-[0_0_10px_rgba(132,204,22,0.3)]' },
  Roccia: { label: 'Roccia', bg: 'bg-yellow-700/20', text: 'text-yellow-400', border: 'border-yellow-600/50', glow: 'shadow-[0_0_8px_rgba(202,138,4,0.25)]' },
  Spettro: { label: 'Spettro', bg: 'bg-violet-600/20', text: 'text-violet-300', border: 'border-violet-500/50', glow: 'shadow-[0_0_10px_rgba(139,92,246,0.3)]' },
  Drago: { label: 'Drago', bg: 'bg-blue-700/20', text: 'text-blue-300', border: 'border-blue-500/50', glow: 'shadow-[0_0_10px_rgba(59,130,246,0.3)]' },
  Buio: { label: 'Buio', bg: 'bg-slate-700/30', text: 'text-slate-300', border: 'border-slate-500/50', glow: 'shadow-[0_0_8px_rgba(100,116,139,0.2)]' },
  Acciaio: { label: 'Acciaio', bg: 'bg-zinc-500/20', text: 'text-zinc-300', border: 'border-zinc-400/50', glow: 'shadow-[0_0_8px_rgba(161,161,170,0.25)]' },
  Folletto: { label: 'Folletto', bg: 'bg-fuchsia-500/20', text: 'text-fuchsia-300', border: 'border-fuchsia-400/50', glow: 'shadow-[0_0_10px_rgba(217,70,239,0.3)]' }
};

export const POKEROLE_MOVE_PROPERTY_GLOSSARY: Record<string, string> = {
  "A distanza": "Mossa eseguita a distanza. Si applicano le interazioni previste per le mosse a distanza.",
  "Azione doppia": "Può essere ripetuta fino a due volte nello stesso turno contro lo stesso bersaglio, spendendo le azioni richieste.",
  "Azione tripla": "Può essere ripetuta fino a tre volte. Consulta la singola mossa per modifiche ai tiri dei colpi successivi.",
  "Azioni successive": "Può essere ripetuta fino a cinque volte nello stesso turno contro lo stesso bersaglio, spendendo le azioni richieste.",
  "Blocco": "Limita la possibilità del bersaglio di sottrarsi alla lotta o alla mossa. Si applicano durata e condizioni della scheda.",
  "Cambio del nemico": "Provoca il cambio del bersaglio. Contro un Pokémon selvatico la lotta può terminare se previsto dalla mossa.",
  "Cambio di chi la usa": "Chi usa la mossa lascia il campo secondo le condizioni indicate nella scheda.",
  "Campo di forza": "Crea una protezione temporanea. Durata, bersagli ed effetti si leggono nella singola scheda.",
  "Carica": "Richiede la preparazione indicata nella scheda prima di eseguire la mossa.",
  "Contraccolpo": "Chi usa la mossa subisce contraccolpo. La scheda specifica come calcolarlo.",
  "Copia": "Riproduce una mossa selezionata secondo le condizioni della scheda. Le mosse Uniche sono escluse quando indicato.",
  "Critico facilitato": "Sono sufficienti due successi di precisione oltre quelli richiesti per il critico.",
  "Cura base": "Permette di recuperare PS usando le condizioni e il costo descritti nella mossa.",
  "Cura completa": "Ripristina completamente i PS se si soddisfano i requisiti indicati nella scheda.",
  "Da taglio": "Mossa tagliente. Può interagire con abilità come Affilama.",
  "Danno continuato": "Infligge danno ripetuto secondo tempi, durata e valori della scheda.",
  "Danno non letale": "Il danno della mossa è non letale.",
  "Fuori portata durante la carica": "Durante la carica il Pokémon è fuori portata. La scheda elenca le mosse che lo possono comunque raggiungere.",
  "Furia": "Consente azioni consecutive. Si applicano limite e conseguenze indicate nella scheda.",
  "Ignora le difese": "Il danno indicato non è ridotto dalle difese. Consulta la mossa per eventuali condizioni.",
  "Infallibile": "Nell'enciclopedia 3.0 il bersaglio non può schivare. Il tiro di precisione resta previsto salvo istruzioni della singola mossa.",
  "Letale": "La mossa infligge danno letale secondo le regole della campagna.",
  "Morso": "Mossa di morso. Può interagire con abilità come Ferromascella.",
  "Non contrastabile": "Il bersaglio non può contrastare la mossa.",
  "Non schivabile": "Il bersaglio non può schivare la mossa.",
  "Polvere": "Mossa basata su polvere o spore. Si applicano le immunità previste.",
  "Proiettile": "Mossa basata su proiettili. Può essere bloccata da Antiproiettile.",
  "Pugno": "Mossa di pugno. Può interagire con abilità come Ferropugno.",
  "Ricarica": "Dopo il colpo è necessario ricaricarsi secondo i tempi indicati nella scheda.",
  "Scudo": "Protegge secondo bersagli, riduzioni e condizioni riportati nella scheda.",
  "Sonora": "Mossa basata sul suono. Può essere bloccata da Antisuono.",
  "Trappola d’ingresso": "Applica gli effetti della scheda quando un Pokémon entra in campo.",
  "Unica": "Le mosse che copiano altre mosse possono escluderla. Verifica i requisiti della singola mossa.",
  "Vento": "La mossa appartiene alla categoria Vento. Consultare le interazioni della singola mossa o abilità.",
  'Contatto': 'La mossa richiede un contatto fisico diretto con il bersaglio e attiva abilità/effetti da contatto.',
  'Distanza': 'Attacco eseguito a distanza: non attiva effetti da contatto fisico.',
  'Suono': 'Mossa sonora che attraversa i Sostituti e può essere bloccata da Antisuono.',
  'Critico Alto': 'La soglia di Brutto Colpo è ridotta: ottiene un colpo critico con maggiore facilità.',
  'Alta Probabilità Critico': 'La soglia di Brutto Colpo è ridotta: ottiene un colpo critico con maggiore facilità.',
  'Priorità': 'Modifica l\'ordine di iniziativa nel turno (+1 o superiore agisce prima, negativo agisce dopo).',
  'Caricamento': 'Richiede un turno di preparazione prima che la mossa vada a segno al turno successivo.',
  'Drenaggio': 'Chi attacca recupera PS pari a parte dei danni inflitti al bersaglio.',
  'Doppio Colpo': 'Colpisce 2 volte nello stesso turno (lanciando l\'accuratezza/danno secondo regola GDR).',
  'Colpi Multipli': 'Colpisce da 2 a 5 volte nello stesso turno (successo multiplo o tiro dedicato).',
  'Sempre a Segno': 'La mossa non può mancare il bersaglio e ignora i modificatori di Precisione/Evasione.',
  'Area': 'Colpisce più Pokémon contemporaneamente sul campo.',
  'Tutti i Nemici': 'Colpisce tutti gli avversari presenti sul terreno di lotta.',
  'Pugni': 'Mossa di pugno; potenziata dall\'abilità Ferropugno.',
  'Lama': 'Mossa tagliente/affilata; potenziata dall\'abilità Affilama.',
  'Onda': 'Mossa a impulsi/aura; potenziata dall\'abilità Megalancio.',
  'Danza': 'Mossa di danza; può interagire con l\'abilità Sincrodanza.',
  'Cambio Forzato': 'Costringe il bersaglio o chi usa la mossa a rientrare/cambiare Pokémon.'
};

export function normalizeMoveLookupKey(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/\[.*?\]/g, ' ')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function findMatchingMoveInEncyclopedia(
  rawMoveName: string,
  movesCatalog: ItalianMoveEntry[]
): ItalianMoveEntry | undefined {
  const key = normalizeMoveLookupKey(rawMoveName);
  if (!key || !movesCatalog || movesCatalog.length === 0) return undefined;

  const exact = movesCatalog.find((entry) => {
    const itKey = normalizeMoveLookupKey(entry.name);
    const enKey = normalizeMoveLookupKey(entry.nameEn || '');
    return itKey === key || (enKey !== '' && enKey === key);
  });
  if (exact) return exact;

  const parts = rawMoveName
    .split(/[/|–—-]/)
    .map((p) => normalizeMoveLookupKey(p))
    .filter((p) => p.length >= 3);
  for (const partKey of parts) {
    const partMatch = movesCatalog.find((entry) => {
      const itKey = normalizeMoveLookupKey(entry.name);
      const enKey = normalizeMoveLookupKey(entry.nameEn || '');
      return itKey === partKey || (enKey !== '' && enKey === partKey);
    });
    if (partMatch) return partMatch;
  }

  return undefined;
}

export function translateMoveCategoryToItalian(rawCategory?: string): 'Fisico' | 'Speciale' | 'Stato' {
  const norm = (rawCategory || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  if (norm.includes('SPEC')) return 'Speciale';
  if (norm.includes('STAT') || norm.includes('SUPP') || norm.includes('OTHER')) return 'Stato';
  return 'Fisico';
}

const EN_TO_IT_POKEROLE_TOKENS: Array<[RegExp, string]> = [
  [/\bSTR\b/gi, 'Forza'],
  [/\bDEX\b/gi, 'Destrezza'],
  [/\bVIT\b/gi, 'Vitalità'],
  [/\bSPE\b/gi, 'Speciale'],
  [/\bINS\b/gi, 'Intuito'],
  [/\bTOU\b/gi, 'Grinta'],
  [/\bCOO\b/gi, 'Classe'],
  [/\bBEA\b/gi, 'Bellezza'],
  [/\bCUT\b/gi, 'Grazia'],
  [/\bCLE\b/gi, 'Acume'],
  [/\bBRAWL\b/gi, 'Rissa'],
  [/\bCHANNEL\b/gi, 'Canalizzazione'],
  [/\bCLASH\b/gi, 'Contrasto'],
  [/\bEVASION\b/gi, 'Schivata'],
  [/\bALERT\b/gi, 'Allerta'],
  [/\bATHLETIC(?:S)?\b/gi, 'Atletica'],
  [/\bNATURE\b/gi, 'Natura'],
  [/\bSTEALTH\b/gi, 'Furtività'],
  [/\bALLURE\b/gi, 'Fascino'],
  [/\bCHARM\b/gi, 'Fascino'],
  [/\bETIQUETTE\b/gi, 'Etichetta'],
  [/\bINTIMIDATE\b/gi, 'Intimidire'],
  [/\bPERFORM\b/gi, 'Esibizione']
];

export function translatePokeroleFormulaToItalian(raw?: string): string {
  if (!raw) return '';
  let out = raw.trim();
  for (const [pattern, replacement] of EN_TO_IT_POKEROLE_TOKENS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

export function splitMoveProperties(rawProperties?: string): string[] {
  if (!rawProperties) return [];
  const tags: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < rawProperties.length; index++) {
    const character = rawProperties[index];
    if (character === '(') depth++;
    if (character === ')') depth = Math.max(0, depth - 1);
    if (!depth && /[,;|•\n]/.test(character)) {
      tags.push(rawProperties.slice(start, index));
      start = index + 1;
    } else if (!depth && character === '/' && !(/\d/.test(rawProperties[index - 1] ?? '') && /\d/.test(rawProperties[index + 1] ?? ''))) {
      tags.push(rawProperties.slice(start, index));
      start = index + 1;
    }
  }
  tags.push(rawProperties.slice(start));
  return tags.map((tag) => tag.trim()).filter((tag) => tag && tag !== '-' && tag !== '—');
}

export const normalizeMoveProperty = (label: string) => label.normalize('NFD').replace(/\p{M}/gu, '')
  .toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

const movePropertyAliases = new Map([
  ["Distanza", "A distanza"],
  ["Ranged", "A distanza"],
  ["Doppio Colpo", "Azione doppia"],
  ["Double Action", "Azione doppia"],
  ["Triple Action", "Azione tripla"],
  ["Colpi Multipli", "Azioni successive"],
  ["Successive Actions", "Azioni successive"],
  ["Block", "Blocco"],
  ["Trap", "Blocco"],
  ["Switch Foe", "Cambio del nemico"],
  ["Forced Switch", "Cambio del nemico"],
  ["Switch User", "Cambio di chi la usa"],
  ["Force Field", "Campo di forza"],
  ["Caricamento", "Carica"],
  ["Charge", "Carica"],
  ["Recoil", "Contraccolpo"],
  ["Copy", "Copia"],
  ["Critico Alto", "Critico facilitato"],
  ["Alta Probabilità Critico", "Critico facilitato"],
  ["High Critical", "Critico facilitato"],
  ["High Critical Hit", "Critico facilitato"],
  ["Basic Heal", "Cura base"],
  ["Basic Healing", "Cura base"],
  ["Full Heal", "Cura completa"],
  ["Complete Healing", "Cura completa"],
  ["Lama", "Da taglio"],
  ["Slicing", "Da taglio"],
  ["Slashing", "Da taglio"],
  ["Ongoing Damage", "Danno continuato"],
  ["Continuous Damage", "Danno continuato"],
  ["Non-Lethal Damage", "Danno non letale"],
  ["Out of Reach while Charging", "Fuori portata durante la carica"],
  ["Rampage", "Furia"],
  ["Ignore Defenses", "Ignora le difese"],
  ["Ignores Defenses", "Ignora le difese"],
  ["Sempre a Segno", "Infallibile"],
  ["Sure Hit", "Infallibile"],
  ["Never Miss", "Infallibile"],
  ["Lethal", "Letale"],
  ["Bite", "Morso"],
  ["Biting", "Morso"],
  ["Cannot Be Clashed", "Non contrastabile"],
  ["Unclashable", "Non contrastabile"],
  ["Cannot Be Evaded", "Non schivabile"],
  ["Unevadable", "Non schivabile"],
  ["Powder", "Polvere"],
  ["Projectile", "Proiettile"],
  ["Bullet", "Proiettile"],
  ["Pugni", "Pugno"],
  ["Punch", "Pugno"],
  ["Punching", "Pugno"],
  ["Recharge", "Ricarica"],
  ["Shield", "Scudo"],
  ["Suono", "Sonora"],
  ["Sound", "Sonora"],
  ["Sound Based", "Sonora"],
  ["Entry Hazard", "Trappola d’ingresso"],
  ["Hazard", "Trappola d’ingresso"],
  ["Unique", "Unica"],
  ["Wind", "Vento"],
].map(([alias, canonical]) => [normalizeMoveProperty(alias), normalizeMoveProperty(canonical)]));

export function canonicalMoveProperty(label: string): string {
  const key = normalizeMoveProperty(label);
  return movePropertyAliases.get(key) ?? key;
}

export function movePropertyMeaning(label: string, definitions: Map<string, string>): string {
  const key = normalizeMoveProperty(label);
  const find = (name: string) => definitions.get(movePropertyAliases.get(name) ?? name) || definitions.get(name);
  const exact = find(key);
  if (exact) return exact;
  const candidates = [...definitions.keys(), ...movePropertyAliases.keys()].sort((a, b) => b.length - a.length);
  const afterNumber = key.replace(/^\d+ /, '');
  return candidates.map((name) => {
    return afterNumber.startsWith(name + ' ') || afterNumber === name ? find(name) : undefined;
  }).find(Boolean) || 'Definizione da verificare nel regolamento Pokérole 3.0.';
}

export interface MoveStatBlockLike {
  str?: number;
  dex?: number;
  vit?: number;
  spe?: number;
  ins?: number;
  acc?: number;
  will?: number;
  happiness?: number;
  loyalty?: number;
  tou?: number;
  coo?: number;
  bea?: number;
  cut?: number;
  cle?: number;
}

export interface MoveSkillBlockLike {
  brawl?: number;
  channel?: number;
  clash?: number;
  evasion?: number;
  alert?: number;
  athletic?: number;
  nature?: number;
  stealth?: number;
  charm?: number;
  etiquette?: number;
  intimidate?: number;
  perform?: number;
}

function lookupPokeroleTokenValue(
  rawToken: string,
  stats?: MoveStatBlockLike,
  skills?: MoveSkillBlockLike
): number | null {
  const norm = rawToken
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (!norm) return null;

  if (/^\d+$/.test(rawToken)) return Number(rawToken);

  // Attributes (IT + EN)
  if (norm === 'str' || norm === 'strength' || norm === 'forza' || norm === 'for' || norm === 'attacco' || norm === 'atk') {
    return stats?.str ?? null;
  }
  if (norm === 'dex' || norm === 'dexterity' || norm === 'destrezza' || norm === 'des' || norm === 'velocita' || norm === 'vel') {
    return stats?.dex ?? null;
  }
  if (norm === 'vit' || norm === 'vitality' || norm === 'vitalita') {
    return stats?.vit ?? null;
  }
  if (norm === 'spe' || norm === 'speciale' || norm === 'special' || norm === 'spatk' || norm === 'attaccospeciale') {
    return stats?.spe ?? null;
  }
  if (norm === 'ins' || norm === 'intuito' || norm === 'percezione' || norm === 'insight' || norm === 'int') {
    return stats?.ins ?? null;
  }
  if (norm === 'acc' || norm === 'precisione' || norm === 'accuracy') return stats?.acc ?? null;
  if (norm === 'tou' || (norm === 'robustezza' || norm === 'grinta') || norm === 'tough') {
    return stats?.tou ?? null;
  }
  if (norm === 'coo' || norm === 'classe' || norm === 'cool') {
    return stats?.coo ?? null;
  }
  if (norm === 'bea' || norm === 'bellezza' || norm === 'beauty') {
    return stats?.bea ?? null;
  }
  if (norm === 'cut' || norm === 'tenerezza' || norm === 'cute' || norm === 'grazia') {
    return stats?.cut ?? null;
  }
  if (norm === 'cle' || norm === 'acume' || norm === 'clever') {
    return stats?.cle ?? null;
  }

  if (['volonta', 'will', 'willpower'].includes(norm)) return stats?.will ?? null;
  if (['felicita', 'happiness'].includes(norm)) return stats?.happiness ?? null;
  if (['lealta', 'loyalty'].includes(norm)) return stats?.loyalty ?? null;
  const key = canonicalSkill(norm);
  if (key) return skillValue({ ...skills }, key);

  return null;
}

interface DicePoolResult {
  total: number;
  choices: string[];
}

export function explainPokeroleMoveDicePool(params: {
  formula?: string;
  statHint?: string;
  skillHint?: string;
  powerHint?: number | string;
  stats?: MoveStatBlockLike;
  skills?: MoveSkillBlockLike;
}): DicePoolResult | null {
  const { formula, statHint, skillHint, powerHint, stats, skills } = params;
  const power = String(powerHint ?? '').trim();
  const hints = [statHint, skillHint || power].filter((value) => value && !/^[-—]+$/.test(value.trim()));
  const source = formula?.trim() || hints.join(' + ');
  if (!source) return null;
  const tokens = source.split(/(\b(?:o|or|oppure)\b|[()\/+−–-])/iu).map((part) => part.trim()).filter(Boolean);
  let cursor = 0;

  type Term = DicePoolResult & { label: string };
  function atom(): Term | null {
    const token = tokens[cursor++];
    if (token === '(') {
      const group = expression();
      return tokens[cursor++] === ')' ? group : null;
    }
    if (!token || !/^[\p{L}\p{M}\d ]+$/u.test(token)) return null;
    const value = /^(?:potenza(?: base)?|power|danno(?: base)?)$/i.test(token)
      ? (/^\d+$/.test(power) ? Number(power) : null)
      : lookupPokeroleTokenValue(token, stats, skills);
    if (value === null || !Number.isFinite(value)) return null;
    const skill = canonicalSkill(token);
    return { total: value, choices: [], label: skill ? skillLabel(skill) : translatePokeroleFormulaToItalian(token) };
  }

  function alternative(): Term | null {
    let best = atom();
    if (!best) return null;
    let hasChoice = false;
    while (/^(o|or|\/)$/i.test(tokens[cursor] ?? '')) {
      cursor++;
      const next = atom();
      if (!next) return null;
      if (next.total > best.total) best = next;
      hasChoice = true;
    }
    return hasChoice ? { ...best, choices: [...best.choices, `${best.label} (${best.total})`] } : best;
  }

  function sum(): Term | null {
    const negative = /^[-−–]$/.test(tokens[cursor] ?? '');
    if (negative || tokens[cursor] === '+') cursor++;
    const first = alternative();
    if (!first) return null;
    const result = { ...first, total: negative ? -first.total : first.total };
    while (/^[+−–-]$/.test(tokens[cursor] ?? '')) {
      const op = tokens[cursor++];
      const next = alternative();
      if (!next) return null;
      result.total += op === '+' ? next.total : -next.total;
      result.choices = [...result.choices, ...next.choices];
      result.label += ` ${op} ${next.label}`;
    }
    return result;
  }

  function expression(): Term | null {
    let best = sum();
    if (!best) return null;
    let hasChoice = false;
    while (/^oppure$/i.test(tokens[cursor] ?? '')) {
      cursor++;
      const next = sum();
      if (!next) return null;
      if (next.total > best.total) best = next;
      hasChoice = true;
    }
    return hasChoice ? { ...best, choices: [...best.choices, `${best.label} (${best.total})`] } : best;
  }

  const result = expression();
  return result && cursor === tokens.length ? { total: Math.max(0, result.total), choices: result.choices } : null;
}

export function resolvePokeroleMoveDicePool(params: Parameters<typeof explainPokeroleMoveDicePool>[0]): number | null {
  return explainPokeroleMoveDicePool(params)?.total ?? null;
}
