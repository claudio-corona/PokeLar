import type { ItalianAbilityEntry, ItalianMoveEntry } from '../data/encyclopediaData';
import type { PokemonSpeciesEntry, PokemonNatureEntry } from '../types/pokelar';
/**
 * Pokérole TTRPG Engine & Pokédex Adapter
 * Grounded in Pokérole Corebook 3.0 mechanics:
 * - Attributes: Strength, Dexterity, Vitality, Special, Insight
 * - Ranks: Starter, Rookie, Standard, Advanced, Super, Master, Champion
 * - 25 Natures with RP temperaments & attribute biases
 * - Derived Vitals: Max HP, Willpower, Physical Def, Special Def, Initiative
 * - Skills: Brawl, Channel, Clash, Alert, Athletics, Stealth, Survival, Intimidate
 * - Moves with Type, Category, Dice Pools, Damage, Targets & RPG Effects
 * - Dex Scanner Levels (1: Specie & Natura, 2: Rank & Biometria, 3: Mosse & Skill)
 */

import {
  POKEROLE_V3_BASE_BY_ID,
  POKEROLE_V3_BASE_BY_SLUG,
  POKEROLE_V3_FORM_BY_SLUG,
  PokeroleBaseTuple
} from '../data/pokeroleV3BaseStats';

export interface PokeroleAttributes {
  strength: number;
  dexterity: number;
  vitality: number;
  special: number;
  insight: number;
}

export type AttributeKey = keyof PokeroleAttributes;

export interface PokeroleRank {
  name: 'Starter' | 'Rookie' | 'Standard' | 'Advanced' | 'Super' | 'Master' | 'Champion';
  italianName: string;
  bonusPoints: number;
  maxMoves: number;
  hpBaseBonus: number;
  description: string;
  badgeColor: string;
}

export interface PokeroleNature {
  name: string;
  italianName: string;
  favoredAttribute?: AttributeKey;
  temperament: string;
  description: string;
}

export interface PokeroleVitals {
  maxHp: number;
  willpower: number;
  physicalDef: number;
  specialDef: number;
  initiative: number;
}

export interface PokeroleSkill {
  key: string;
  name: string;
  italianName: string;
  primaryAttribute: AttributeKey;
  dots: number;
  dicePool: number;
  poolFormula: string;
  description: string;
}

export interface PokeroleMove {
  name: string;
  italianName: string;
  type: string;
  category: string;
  pool: string;
  damage: string;
  target: string;
  effect: string;
}

export interface PokeroleAbility {
  name: string;
  type: string;
  description: string;
}

export interface PokerolePokemonProfile {
  dexNumber: string;
  name: string;
  italianName: string;
  rank: PokeroleRank;
  nature: PokeroleNature;
  baseAttributes: PokeroleAttributes;
  rankBonusAttributes: PokeroleAttributes;
  finalAttributes: PokeroleAttributes;
  vitals: PokeroleVitals;
  abilities: PokeroleAbility[];
  moves: PokeroleMove[];
  skills: PokeroleSkill[];
  dexLevel: 1 | 2 | 3;
}

// -------------------------------------------------------------
// RANKS DEFINITIONS
// -------------------------------------------------------------
export const POKEROLE_RANKS: Record<string, PokeroleRank> = {
  starter: {
    name: 'Starter',
    italianName: 'Iniziale / Neonato',
    bonusPoints: 0,
    maxMoves: 2,
    hpBaseBonus: 3,
    description: 'Pokémon appena schiuso o alle prime armi, possiede solo i tratti istintivi di base.',
    badgeColor: 'bg-emerald-950 text-emerald-300 border-emerald-500/40'
  },
  rookie: {
    name: 'Rookie',
    italianName: 'Recluta / Giovane',
    bonusPoints: 2,
    maxMoves: 3,
    hpBaseBonus: 4,
    description: 'Pokémon selvatico comune o appena catturato, ha sviluppato una minima resistenza.',
    badgeColor: 'bg-cyan-950 text-cyan-300 border-cyan-500/40'
  },
  standard: {
    name: 'Standard',
    italianName: 'Standard / Ordinario',
    bonusPoints: 5,
    maxMoves: 4,
    hpBaseBonus: 5,
    description: 'Pokémon adulto ben formato con buon equilibrio sul campo di battaglia.',
    badgeColor: 'bg-blue-950 text-blue-300 border-blue-500/40'
  },
  advanced: {
    name: 'Advanced',
    italianName: 'Avanzato / Esperto',
    bonusPoints: 8,
    maxMoves: 5,
    hpBaseBonus: 6,
    description: 'Pokémon temprato da numerose sfide, con muscoli e riflessi affinati.',
    badgeColor: 'bg-purple-950 text-purple-300 border-purple-500/40'
  },
  super: {
    name: 'Super',
    italianName: 'Super / Veterano',
    bonusPoints: 11,
    maxMoves: 5,
    hpBaseBonus: 7,
    description: 'Formidabile combattente di élite, capace di fronteggiare squadre intere.',
    badgeColor: 'bg-amber-950 text-amber-300 border-amber-500/40'
  },
  master: {
    name: 'Master',
    italianName: 'Maestro / Apicale',
    bonusPoints: 14,
    maxMoves: 6,
    hpBaseBonus: 8,
    description: 'Pokémon all\'apice del potenziale biologico, re della sua colonia.',
    badgeColor: 'bg-rose-950 text-rose-300 border-rose-500/40'
  },
  champion: {
    name: 'Champion',
    italianName: 'Campione / Leggendario',
    bonusPoints: 17,
    maxMoves: 6,
    hpBaseBonus: 10,
    description: 'Statura leggendaria con poteri sovrannaturali e parametri ineguagliabili.',
    badgeColor: 'bg-fuchsia-950 text-fuchsia-300 border-fuchsia-500/40'
  }
};

// -------------------------------------------------------------
// 25 NATURES DEFINITIONS
// -------------------------------------------------------------
export const POKEROLE_NATURES: Record<string, PokeroleNature> = {
  adamant: {
    name: 'Adamant',
    italianName: 'Decisa',
    favoredAttribute: 'strength',
    temperament: 'Forte, determinata e aggressiva',
    description: 'Predilige l\'attacco fisico diretto; sicura di sé e ostinata nelle prove di forza.'
  },
  jolly: {
    name: 'Jolly',
    italianName: 'Allegra',
    favoredAttribute: 'dexterity',
    temperament: 'Vivace, iperattiva e gioiosa',
    description: 'Costantemente in movimento; scatti rapidi, ottimi riflessi e grande curiosità.'
  },
  bold: {
    name: 'Bold',
    italianName: 'Sicura',
    favoredAttribute: 'vitality',
    temperament: 'Calma, fiera e imperterrita',
    description: 'Incassa i colpi senza arretrare; postura solida e grande sopportazione del dolore.'
  },
  modest: {
    name: 'Modest',
    italianName: 'Modesta',
    favoredAttribute: 'special',
    temperament: 'Riflessiva, riservata e concentrata',
    description: 'Canalizza l\'energia interiore con naturalezza, evitando zuffe corpo a corpo inutili.'
  },
  calm: {
    name: 'Calm',
    italianName: 'Calma',
    favoredAttribute: 'insight',
    temperament: 'Serena, saggia e controllata',
    description: 'Difficile da innervosire o intimidire; legge bene l\'ambiente e le intenzioni altrui.'
  },
  brave: {
    name: 'Brave',
    italianName: 'Audace',
    favoredAttribute: 'strength',
    temperament: 'Impavida, nobile e protettiva',
    description: 'Si lancia in prima linea per difendere compagni e territorio senza esitazione.'
  },
  impish: {
    name: 'Impish',
    italianName: 'Scaltra',
    favoredAttribute: 'vitality',
    temperament: 'Burla, dispettosa e coriacea',
    description: 'Ama spiazzare l\'avversario e sfiancarlo con trucchi e tenacia fisica.'
  },
  timid: {
    name: 'Timid',
    italianName: 'Timida',
    favoredAttribute: 'dexterity',
    temperament: 'Cauta, schiva ed evasiva',
    description: 'Sempre sul chi vive; preferisce tenersi a distanza di sicurezza e scattare al minimo pericolo.'
  },
  quiet: {
    name: 'Quiet',
    italianName: 'Quieta',
    favoredAttribute: 'special',
    temperament: 'Silenziosa, intensa e mistica',
    description: 'Poco incline ai versi rumorosi, accumula potere speciale in silenzio.'
  },
  careful: {
    name: 'Careful',
    italianName: 'Cauta',
    favoredAttribute: 'insight',
    temperament: 'Prudente, guardinga e meticolosa',
    description: 'Valuta ogni passo e odore prima di esporsi; eccellente capacità di allerta.'
  },
  hasty: {
    name: 'Hasty',
    italianName: 'Lesta',
    favoredAttribute: 'dexterity',
    temperament: 'Impaziente, istintiva e fulminea',
    description: 'Agisce prima ancora che l\'avversario formuli un pensiero, ma rischia di scoprirsi.'
  },
  naive: {
    name: 'Naive',
    italianName: 'Ingenua',
    favoredAttribute: 'dexterity',
    temperament: 'Spontanea, fiduciosa ed energica',
    description: 'Esplora tutto con entusiasmo infantile; agile nei salti e molto giocosa.'
  },
  naughty: {
    name: 'Naughty',
    italianName: 'Birbona',
    favoredAttribute: 'strength',
    temperament: 'Ribelle, sfacciata e tenace',
    description: 'Non teme i rimproveri; adora mettersi alla prova con colpi fisici a sorpresa.'
  },
  lonely: {
    name: 'Lonely',
    italianName: 'Schiva',
    favoredAttribute: 'strength',
    temperament: 'Solitaria, indipendente e austera',
    description: 'Fida solo delle proprie forze; si isola dal branco e reagisce con vigore.'
  },
  relaxed: {
    name: 'Relaxed',
    italianName: 'Placida',
    favoredAttribute: 'vitality',
    temperament: 'Tranquilla, paciosa e resistente',
    description: 'Ritmo cardiaco lento e costante; sopporta la stanchezza e i colpi fisici pesanti.'
  },
  lax: {
    name: 'Lax',
    italianName: 'Fiacca',
    favoredAttribute: 'vitality',
    temperament: 'Pigra, sonnolenta e resistente',
    description: 'Si muove poco per risparmiare energie; muscoli compatti e grande grasso corporeo.'
  },
  mild: {
    name: 'Mild',
    italianName: 'Mite',
    favoredAttribute: 'special',
    temperament: 'Docile, sensibile ed espressiva',
    description: 'Reagisce con delicatezza ma possiede un\'emanazione elementale molto pura.'
  },
  rash: {
    name: 'Rash',
    italianName: 'Ardente',
    favoredAttribute: 'special',
    temperament: 'Focosa, impulsiva e spettacolare',
    description: 'Scatena colpi speciali vistosi senza calcolare la difesa personale.'
  },
  sassy: {
    name: 'Sassy',
    italianName: 'Vivace',
    favoredAttribute: 'insight',
    temperament: 'Orgogliosa, provocatoria e sveglia',
    description: 'Fissa l\'avversario con aria di superiorità; sa leggere le debolezze psicologiche.'
  },
  gentle: {
    name: 'Gentle',
    italianName: 'Gentile',
    favoredAttribute: 'insight',
    temperament: 'Premurosa, affettuosa ed empatica',
    description: 'Sensibile alle emozioni dell\'allenatore e dei compagni di squadra.'
  },
  hardy: {
    name: 'Hardy',
    italianName: 'Ardita',
    temperament: 'Robusta, determinata e tenace',
    description: 'Equilibrata sotto ogni aspetto; affronta ogni avversità con spirito incrollabile.'
  },
  docile: {
    name: 'Docile',
    italianName: 'Docile',
    temperament: 'Tranquilla, disciplinata e fiduciosa',
    description: 'Apprende con facilità e risponde immediatamente ai comandi dell\'allenatore.'
  },
  serious: {
    name: 'Serious',
    italianName: 'Seria',
    temperament: 'Metodica, austera e concentrata',
    description: 'Sguardo impassibile; affronta ogni scontro come un dovere da compiere.'
  },
  bashful: {
    name: 'Bashful',
    italianName: 'Ritrosa',
    temperament: 'Timida, riservata ed educata',
    description: 'Tende a nascondersi dietro alle zampe o alla vegetazione quando osservata.'
  },
  quirky: {
    name: 'Quirky',
    italianName: 'Bizzarra',
    temperament: 'Imprevedibile, eccentrica e stravagante',
    description: 'Comportamenti insoliti e strategie inaspettate che disorientano chi la osserva.'
  }
};

// Official Pokérole 3.0 species base attributes live in ../data/pokeroleV3BaseStats.ts

// -------------------------------------------------------------
// POKEROLE MOVES REPOSITORY (with rich RPG stats)
// -------------------------------------------------------------
const POKEROLE_MOVES_LIBRARY: Record<string, PokeroleMove> = {
  // Bug
  fury_cutter: {
    name: 'Fury Cutter',
    italianName: 'Tagliofuria',
    type: 'Coleottero',
    category: 'Fisico',
    pool: 'STR + Brawl',
    damage: '1 Dado (+1 per colpo consecutivo)',
    target: '1 Bersaglio',
    effect: 'Se colpisce, ogni uso successivo nello stesso turno o round infligge +1 Dado di danno aggiuntivo.'
  },
  x_scissor: {
    name: 'X-Scissor',
    italianName: 'Forbice X',
    type: 'Coleottero',
    category: 'Fisico',
    pool: 'STR + Brawl',
    damage: '4 Dadi Danno',
    target: '1 Bersaglio',
    effect: 'Impatto a forbice con lame o chele incrociate; ignora 1 punto di Difesa Fisica.'
  },
  bug_buzz: {
    name: 'Bug Buzz',
    italianName: 'Ronzio',
    type: 'Coleottero',
    category: 'Speciale',
    pool: 'SPEC + Channel',
    damage: '4 Dadi Danno',
    target: 'Area (frontale)',
    effect: 'Vibrazione sonora ad altissima frequenza; può ridurre la Difesa Speciale del bersaglio di 1.'
  },
  // Flying
  wing_attack: {
    name: 'Wing Attack',
    italianName: 'Attacco d\'Ala',
    type: 'Volante',
    category: 'Fisico',
    pool: 'STR + Brawl',
    damage: '3 Dadi Danno',
    target: '1 Bersaglio',
    effect: 'Fendente potente con ampie ali aperte; nessun malus da bersagli in volo.'
  },
  air_slash: {
    name: 'Air Slash',
    italianName: 'Eterelama',
    type: 'Volante',
    category: 'Speciale',
    pool: 'SPEC + Channel',
    damage: '3 Dadi Danno',
    target: '1 Bersaglio',
    effect: 'Lama di vento compresso; con 2+ successi il bersaglio tentenna perdendo il prossimo turno.'
  },
  acrobatics: {
    name: 'Acrobatics',
    italianName: 'Acrobazia',
    type: 'Volante',
    category: 'Fisico',
    pool: 'DEX + Brawl',
    damage: '3 Dadi Danno',
    target: '1 Bersaglio',
    effect: 'Manovra aerea imprevedibile; se il Pokémon non impugna oggetti, infligge 5 Dadi di Danno.'
  },
  // Normal
  quick_attack: {
    name: 'Quick Attack',
    italianName: 'Attacco Rapido',
    type: 'Normale',
    category: 'Fisico',
    pool: 'DEX + Brawl',
    damage: '2 Dadi Danno',
    target: '1 Bersaglio',
    effect: 'Priorità d\'azione (+3 all\'Iniziativa in questo turno). Il Pokémon colpisce fulmineo prima di chiunque altro.'
  },
  slash: {
    name: 'Slash',
    italianName: 'Lacerazione',
    type: 'Normale',
    category: 'Fisico',
    pool: 'STR + Brawl',
    damage: '3 Dadi Danno',
    target: '1 Bersaglio',
    effect: 'Artigli o lame affilate; critico ampliato (raddoppia i danni se si ottengono 3+ successi).'
  },
  swords_dance: {
    name: 'Swords Dance',
    italianName: 'Danzaspada',
    type: 'Normale',
    category: 'Supporto',
    pool: 'INS + Channel',
    damage: 'Nessuno (Buff)',
    target: 'Sé stesso',
    effect: 'Danza rituale marziale; aumenta la Forza di +2 dadi su tutti gli attacchi fisici fino al termine della scena.'
  },
  agility: {
    name: 'Agility',
    italianName: 'Agilità',
    type: 'Normale',
    category: 'Supporto',
    pool: 'DEX + Athletics',
    damage: 'Nessuno (Buff)',
    target: 'Sé stesso',
    effect: 'Rilassa i muscoli e riduce la resistenza dell\'aria; raddoppia la velocità e conferisce +2 all\'Iniziativa.'
  },
  tackle: {
    name: 'Tackle',
    italianName: 'Azione',
    type: 'Normale',
    category: 'Fisico',
    pool: 'STR + Clash',
    damage: '2 Dadi Danno',
    target: '1 Bersaglio',
    effect: 'Carica fisica a corpo intero diretta contro il bersaglio.'
  },
  scratch: {
    name: 'Scratch',
    italianName: 'Graffio',
    type: 'Normale',
    category: 'Fisico',
    pool: 'STR + Brawl',
    damage: '2 Dadi Danno',
    target: '1 Bersaglio',
    effect: 'Graffio violento con unghie o artigli affilati.'
  },
  // Electric
  thunderbolt: {
    name: 'Thunderbolt',
    italianName: 'Fulmine',
    type: 'Elettro',
    category: 'Speciale',
    pool: 'SPEC + Channel',
    damage: '4 Dadi Danno',
    target: '1 Bersaglio',
    effect: 'Scarica elettrica da centomila volt; può infliggere Paralisi (bersaglio dimezza la Destrezza).'
  },
  thunder_wave: {
    name: 'Thunder Wave',
    italianName: 'Tuononda',
    type: 'Elettro',
    category: 'Supporto',
    pool: 'SPEC + Channel',
    damage: 'Nessuno (Status)',
    target: '1 Bersaglio',
    effect: 'Onda di scarica statica debole ma precisa; paralizza il bersaglio al primo successo.'
  },
  // Fire
  flamethrower: {
    name: 'Flamethrower',
    italianName: 'Lanciafiamme',
    type: 'Fuoco',
    category: 'Speciale',
    pool: 'SPEC + Channel',
    damage: '4 Dadi Danno',
    target: '1 Bersaglio / Cono',
    effect: 'Fascio continuo di fiamme ardenti; con 2+ successi infligge Bruciatura (danno continuo).'
  },
  fire_fang: {
    name: 'Fire Fang',
    italianName: 'Rogodenti',
    type: 'Fuoco',
    category: 'Fisico',
    pool: 'STR + Brawl',
    damage: '3 Dadi Danno',
    target: '1 Bersaglio',
    effect: 'Morso infuocato con fauci incandescenti; può scottare o far tentennare la vittima.'
  },
  // Water
  surf: {
    name: 'Surf',
    italianName: 'Surf',
    type: 'Acqua',
    category: 'Speciale',
    pool: 'SPEC + Channel',
    damage: '4 Dadi Danno',
    target: 'Tutti i bersagli adiacenti',
    effect: 'Un\'onda anomala spazza via il campo; travolge gli avversari e spegne incendi.'
  },
  water_gun: {
    name: 'Water Gun',
    italianName: 'Pistolacqua',
    type: 'Acqua',
    category: 'Speciale',
    pool: 'SPEC + Channel',
    damage: '2 Dadi Danno',
    target: '1 Bersaglio',
    effect: 'Getto d\'acqua compresso ad alta pressione sparato dalla bocca.'
  },
  // Grass
  energy_ball: {
    name: 'Energy Ball',
    italianName: 'Energipalla',
    type: 'Erba',
    category: 'Speciale',
    pool: 'SPEC + Channel',
    damage: '4 Dadi Danno',
    target: '1 Bersaglio',
    effect: 'Sfera concentrata di energia naturale della terra; può abbassare la Difesa Speciale.'
  },
  vine_whip: {
    name: 'Vine Whip',
    italianName: 'Frustata',
    type: 'Erba',
    category: 'Fisico',
    pool: 'DEX + Brawl',
    damage: '2 Dadi Danno',
    target: '1 Bersaglio (fino a 3 metri)',
    effect: 'Frustata rapida con liane flessibili; può essere usata per afferrare rami o oggetti.'
  },
  // Psychic
  psychic_move: {
    name: 'Psychic',
    italianName: 'Psichico',
    type: 'Psico',
    category: 'Speciale',
    pool: 'SPEC + Channel',
    damage: '4 Dadi Danno',
    target: '1 Bersaglio',
    effect: 'Onda telecinetica devastante; ignora barriere fisiche e solleva il nemico dal suolo.'
  },
  // Fighting
  close_combat: {
    name: 'Close Combat',
    italianName: 'Zuffa',
    type: 'Lotta',
    category: 'Fisico',
    pool: 'STR + Brawl',
    damage: '5 Dadi Danno',
    target: '1 Bersaglio',
    effect: 'Raffica di pugni e calci brutali a corto raggio; abbassa la Difesa fisica e speciale di 1 per un turno.'
  },
  brick_break: {
    name: 'Brick Break',
    italianName: 'Breccia',
    type: 'Lotta',
    category: 'Fisico',
    pool: 'STR + Clash',
    damage: '3 Dadi Danno',
    target: '1 Bersaglio',
    effect: 'Colpo a fendente con la mano; frantuma barriere difensive come Riflesso e Schermoluce.'
  },
  // Dark
  bite: {
    name: 'Bite',
    italianName: 'Morso',
    type: 'Buio',
    category: 'Fisico',
    pool: 'STR + Brawl',
    damage: '3 Dadi Danno',
    target: '1 Bersaglio',
    effect: 'Morso letale con denti aguzzi; con 2 successi fa tentennare la preda.'
  },
  crunch: {
    name: 'Crunch',
    italianName: 'Sgranocchio',
    type: 'Buio',
    category: 'Fisico',
    pool: 'STR + Brawl',
    damage: '4 Dadi Danno',
    target: '1 Bersaglio',
    effect: 'Schiacciamento tremendo tra le mandibole; può frantumare armature riducendo la Difesa di 1.'
  },
  // Ghost
  shadow_ball: {
    name: 'Shadow Ball',
    italianName: 'Palla Ombra',
    type: 'Spettro',
    category: 'Speciale',
    pool: 'SPEC + Channel',
    damage: '4 Dadi Danno',
    target: '1 Bersaglio',
    effect: 'Proiettile di energia eterea oscura; con 2+ successi riduce la Difesa Speciale del nemico.'
  },
  // Steel
  iron_head: {
    name: 'Iron Head',
    italianName: 'Metaltestata',
    type: 'Acciaio',
    category: 'Fisico',
    pool: 'STR + Clash',
    damage: '4 Dadi Danno',
    target: '1 Bersaglio',
    effect: 'Testata con cranio indurito come il ferro; probabile tentennamento.'
  }
};

// -------------------------------------------------------------
// POKEROLE ABILITIES DESCRIPTIONS (GDR focus)
// -------------------------------------------------------------
const POKEROLE_ABILITY_DESCRIPTIONS: Record<string, { type: 'Passiva' | 'Attiva' | 'Reazione'; description: string }> = {
  technician: {
    type: 'Passiva',
    description: 'Il Pokémon è un maestro tecnico: qualsiasi mossa con danno base pari o inferiore a 3 Dadi riceve +1 Dado di danno extra.'
  },
  swarm: {
    type: 'Passiva',
    description: 'Quando i Punti Salute scendono a un terzo o meno, le mosse di tipo Coleottero infliggono +2 Dadi di danno aggiuntivi.'
  },
  steadfast: {
    type: 'Reazione',
    description: 'Se il Pokémon subisce un effetto di tentennamento, la sua determinazione aumenta la Destrezza e l\'Iniziativa di +1.'
  },
  overgrow: {
    type: 'Passiva',
    description: 'In condizioni critiche (HP bassi), le mosse di tipo Erba attingono linfa vitale pura ottenendo +2 Dadi di potenza.'
  },
  blaze: {
    type: 'Passiva',
    description: 'In situazioni disperate, la fiamma vitale brucia più ardente conferendo +2 Dadi di potenza alle mosse di tipo Fuoco.'
  },
  torrent: {
    type: 'Passiva',
    description: 'A bassa salute, il flusso d\'acqua generato diventa impetuoso, potenziando le mosse Acqua di +2 Dadi.'
  },
  intimidate: {
    type: 'Attiva',
    description: 'All\'inizio del combattimento, l\'aspetto minaccioso del Pokémon costringe tutti gli avversari vicini a ridurre di 1 la Forza nei tiri di attacco fisico.'
  },
  levitate: {
    type: 'Passiva',
    description: 'Il Pokémon fluttua sospeso da terra; è completamente immune a trappole terrene, sabbie mobili e mosse di tipo Terra.'
  },
  static: {
    type: 'Reazione',
    description: 'Il corpo è coperto di cariche elettrostatiche; chiunque colpisca con un attacco fisico rischia di subire Paralisi immediata.'
  },
  inner_focus: {
    type: 'Passiva',
    description: 'Concentrazione mentale incrollabile: il Pokémon non può mai subire l\'effetto di tentennamento.'
  },
  pressure: {
    type: 'Passiva',
    description: 'Presenza opprimente che intimorisce i rivali, costringendoli a spendere il doppio della volontà per mantenere la concentrazione.'
  },
  chlorophyll: {
    type: 'Passiva',
    description: 'Sotto la luce del sole intensa, il metabolismo del Pokémon accelera raddoppiando l\'Iniziativa e la Destrezza.'
  },
  sturdy: {
    type: 'Passiva',
    description: 'Il Pokémon è solido come la roccia: non può essere sconfitto con un singolo colpo da pieno di salute, rimanendo a 1 HP.'
  }
};

// -------------------------------------------------------------
// HELPER: Deterministic Pseudo-Random Generator (Seed-based)
// Ensures the same Pokemon + Rank + Nature yields the exact same dice
// and stats across re-renders without sudden changes.
// -------------------------------------------------------------
function createSeedRng(seedStr: string) {
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash << 5) - hash + seedStr.charCodeAt(i);
    hash |= 0;
  }
  let current = Math.abs(hash) + 1;
  return function nextFloat() {
    current = (current * 9301 + 49297) % 233280;
    return current / 233280;
  };
}

/**
 * Normalizes stat (1-255 in mainline) to Pokérole Attribute Dots (1-5+)
 */
function mainlineStatToPokeroleDots(statVal: number): number {
  if (statVal <= 50) return 1;
  if (statVal <= 85) return 2;
  if (statVal <= 115) return 3;
  if (statVal <= 145) return 4;
  if (statVal <= 175) return 5;
  return 6;
}

function tupleToPokeroleAttributes(tuple: PokeroleBaseTuple): PokeroleAttributes {
  return {
    strength: tuple[0],
    dexterity: tuple[1],
    vitality: tuple[2],
    special: tuple[3],
    insight: tuple[4]
  };
}

/**
 * Parses user-provided raw Rank / Nature string from Google Sheets
 * e.g. "Standard / Decisa", "Rookie · Timida", "Advanced | Adamant", "Liv. 24 · Vigile"
 */
export function parseRankAndNatureFromText(rawText?: string): {
  rankKey: string;
  natureKey: string;
  matchedRank: PokeroleRank;
  matchedNature: PokeroleNature;
} {
  const text = (rawText || '').trim().toLowerCase();

  // 1. Detect Rank
  let detectedRankKey = 'standard';
  for (const [key, rank] of Object.entries(POKEROLE_RANKS)) {
    if (
      text.includes(key) ||
      text.includes(rank.name.toLowerCase()) ||
      text.includes(rank.italianName.toLowerCase().split('/')[0].trim())
    ) {
      detectedRankKey = key;
      break;
    }
  }

  // 2. Detect Nature
  let detectedNatureKey = 'adamant'; // Default for Scyther/offensive
  for (const [key, nature] of Object.entries(POKEROLE_NATURES)) {
    if (
      text.includes(key) ||
      text.includes(nature.name.toLowerCase()) ||
      text.includes(nature.italianName.toLowerCase())
    ) {
      detectedNatureKey = key;
      break;
    }
  }

  return {
    rankKey: detectedRankKey,
    natureKey: detectedNatureKey,
    matchedRank: POKEROLE_RANKS[detectedRankKey] || POKEROLE_RANKS.standard,
    matchedNature: POKEROLE_NATURES[detectedNatureKey] || POKEROLE_NATURES.adamant
  };
}

/**
 * Calculates base attributes for any Pokémon based on PokeAPI stats or curated catalog
 */
export function calculateBaseAttributes(
  pokemonName: string,
  stats: { name: string; value: number }[],
  dexNumber?: string | number
): PokeroleAttributes {
  const normName = pokemonName
    .toLowerCase()
    .replace(/♀/g, 'f')
    .replace(/♂/g, 'm')
    .replace(/[^a-z0-9]/g, '');

  // 1. Check official Pokérole 3.0 alternate/regional/mega form table
  if (normName && POKEROLE_V3_FORM_BY_SLUG[normName]) {
    return tupleToPokeroleAttributes(POKEROLE_V3_FORM_BY_SLUG[normName]);
  }

  // 2. Check official Pokérole 3.0 canonical species name table
  if (normName && POKEROLE_V3_BASE_BY_SLUG[normName]) {
    return tupleToPokeroleAttributes(POKEROLE_V3_BASE_BY_SLUG[normName]);
  }

  // 3. Check official Pokérole 3.0 Pokédex number (#001..#1025)
  if (dexNumber !== undefined && dexNumber !== null) {
    const parsedNum =
      typeof dexNumber === 'number'
        ? dexNumber
        : parseInt(String(dexNumber).replace(/[^0-9]/g, ''), 10);
    if (!Number.isNaN(parsedNum) && POKEROLE_V3_BASE_BY_ID[parsedNum]) {
      return tupleToPokeroleAttributes(POKEROLE_V3_BASE_BY_ID[parsedNum]);
    }
  }

  // Map from PokeAPI stats: hp, attack, defense, special-attack, special-defense, speed
  let hp = 70;
  let attack = 70;
  let defense = 70;
  let spAttack = 70;
  let spDefense = 70;
  let speed = 70;

  for (const s of stats) {
    const n = s.name.toLowerCase();
    const v = s.value;
    if (n.includes('hp') || n.includes('ps')) hp = v;
    else if (n.includes('attacco') && !n.includes('sp')) attack = v;
    else if (n.includes('attack') && !n.includes('sp')) attack = v;
    else if (n.includes('difesa') && !n.includes('sp')) defense = v;
    else if (n.includes('defense') && !n.includes('sp')) defense = v;
    else if (n.includes('att. sp') || n.includes('special-attack')) spAttack = v;
    else if (n.includes('dif. sp') || n.includes('special-defense')) spDefense = v;
    else if (n.includes('velocit') || n.includes('speed')) speed = v;
  }

  const strength = Math.max(1, mainlineStatToPokeroleDots(attack));
  const dexterity = Math.max(1, mainlineStatToPokeroleDots(speed));
  const vitality = Math.max(1, mainlineStatToPokeroleDots(Math.round(defense * 0.6 + hp * 0.4)));
  const special = Math.max(1, mainlineStatToPokeroleDots(spAttack));
  const insight = Math.max(1, mainlineStatToPokeroleDots(Math.round(spDefense * 0.6 + speed * 0.2 + hp * 0.2)));

  return { strength, dexterity, vitality, special, insight };
}

/**
 * Generates the full Pokérole Pokémon Profile
 * Includes Base attributes, Rank bonus distribution, Natures, Vitals, Moves & Skills
 */
export function findPokemonNature(value: string | null | undefined, entries: PokemonNatureEntry[] = []) {
  const key = value?.trim().toLowerCase();
  if (!key) return undefined;
  return entries.find((entry) => entry.nameEn.toLowerCase() === key) ??
    entries.find((entry) => entry.name.toLowerCase() === key);
}

export function readPokeroleBaseAttributes(species?: PokemonSpeciesEntry): Partial<PokeroleAttributes> {
  const base = species?.baseStats;
  const keys = {
    strength: 'str', dexterity: 'dex', vitality: 'vit', special: 'spe', insight: 'ins',
  } as const;
  return Object.fromEntries(Object.entries(keys).flatMap(([attribute, key]) => {
    const value = base?.[key];
    return value != null && value !== '' && Number.isFinite(Number(value)) ? [[attribute, Number(value)]] : [];
  }));
}

export function generatePokeroleProfile(params: {
  dexNumber: string;
  name: string;
  italianName?: string;
  types?: string[];
  height?: string;
  weight?: string;
  rawStats?: { name: string; value: number }[];
  catalogSpecies?: PokemonSpeciesEntry;
  catalogAbilities?: ItalianAbilityEntry[];
  catalogMoves?: ItalianMoveEntry[];
  abilitiesRaw?: string[];
  rawRankNature?: string;
  dexLevel?: 1 | 2 | 3;
}): PokerolePokemonProfile {
  const {
    dexNumber,
    name,
    italianName = name,
    types = ['Normale'],
    rawStats = [],
    catalogSpecies,
    catalogAbilities = [],
    catalogMoves = [],
    abilitiesRaw = [],
    rawRankNature = '',
    dexLevel = 2
  } = params;

  // 1. Resolve Rank & Nature
  const { matchedRank, matchedNature } = parseRankAndNatureFromText(rawRankNature);

  // 2. Compute Species Base Attributes (Official Pokérole 3.0 species base attributes)
  const baseAttributes = catalogSpecies
    ? { strength: 0, dexterity: 0, vitality: 0, special: 0, insight: 0, ...readPokeroleBaseAttributes(catalogSpecies) }
    : calculateBaseAttributes(name, rawStats, dexNumber);

  // 3. Distribute Rank Bonus Attribute Points based on Rank & Nature
  // Seed ensures the same specimen always has the same stats
  const rngSeed = `${dexNumber}_${name}_${matchedRank.name}_${matchedNature.name}`;
  const rng = createSeedRng(rngSeed);

  const bonusPointsToDistribute = matchedRank.bonusPoints;
  const rankBonus: PokeroleAttributes = {
    strength: 0,
    dexterity: 0,
    vitality: 0,
    special: 0,
    insight: 0
  };

  // Weighted attribute preference: Nature's favored stat gets higher chance, plus species strengths
  const attrKeys: AttributeKey[] = ['strength', 'dexterity', 'vitality', 'special', 'insight'];

  for (let pt = 0; pt < bonusPointsToDistribute; pt++) {
    // Determine weights for each attribute
    const weights = attrKeys.map((key) => {
      let weight = baseAttributes[key] * 2;
      if (key === matchedNature.favoredAttribute) {
        weight += 5; // Nature bias
      }
      // Diminishing returns if already boosted heavily
      if (rankBonus[key] >= 3) weight -= 3;
      return Math.max(1, weight);
    });

    const totalWeight = weights.reduce((a, b) => a + b, 0);
    let r = rng() * totalWeight;
    let chosenKey: AttributeKey = 'strength';

    for (let i = 0; i < attrKeys.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        chosenKey = attrKeys[i];
        break;
      }
    }

    rankBonus[chosenKey] += 1;
  }

  // Final attributes (Base + Rank Bonus)
  const finalAttributes: PokeroleAttributes = {
    strength: baseAttributes.strength + rankBonus.strength,
    dexterity: baseAttributes.dexterity + rankBonus.dexterity,
    vitality: baseAttributes.vitality + rankBonus.vitality,
    special: baseAttributes.special + rankBonus.special,
    insight: baseAttributes.insight + rankBonus.insight
  };

  // 4. Derived Combat Vitals (Pokérole Corebook 3.0)
  // HP = Vitality + Base HP from Rank/Size
  const maxHp = catalogSpecies?.baseHp ?? (finalAttributes.vitality + matchedRank.hpBaseBonus);
  // Willpower = Insight + 2
  const willpower = finalAttributes.insight + 2;
  // Physical Def = Vitality
  const physicalDef = finalAttributes.vitality;
  // Special Def = Insight
  const specialDef = finalAttributes.insight;
  // Alert skill rating
  const alertRating = Math.max(1, Math.min(5, Math.round(finalAttributes.insight * 0.7 + (rng() > 0.5 ? 1 : 0))));
  // Initiative = Dexterity + Alert
  const initiative = finalAttributes.dexterity + alertRating;

  const vitals: PokeroleVitals = {
    maxHp,
    willpower,
    physicalDef,
    specialDef,
    initiative
  };

  // 5. Abilities with Rich RPG Descriptions
  const abilities: PokeroleAbility[] = [];
  if (catalogSpecies) {
    for (const name of catalogSpecies.abilities ?? []) {
      const entry = catalogAbilities.find((ability) => [ability.name, ability.nameEn].some((label) => label?.toLowerCase() === name.toLowerCase()));
      abilities.push({ name: entry?.name ?? name, type: entry?.type ?? '', description: entry?.mechanicalEffects ?? entry?.description ?? '' });
    }
  } else if (abilitiesRaw && abilitiesRaw.length > 0) {
    for (const ab of abilitiesRaw) {
      const slug = ab.toLowerCase().replace(/[\s-]/g, '_');
      const foundDesc = POKEROLE_ABILITY_DESCRIPTIONS[slug];
      if (foundDesc) {
        abilities.push({
          name: ab,
          type: foundDesc.type,
          description: foundDesc.description
        });
      } else {
        abilities.push({
          name: ab,
          type: 'Passiva',
          description: `Tratto distintivo della specie: conferisce vantaggi situazionali nelle prove legate a ${ab}.`
        });
      }
    }
  } else {
    abilities.push({
      name: 'Istinto Territoriale',
      type: 'Passiva',
      description: 'Riceve +1 dado nelle prove di Allerta e Sopravvivenza nel proprio habitat naturale.'
    });
  }

  // 6. Moves Learned by Rank (Pokérole Corebook standards)
  const moves: PokeroleMove[] = [];
  const maxMovesAllowed = matchedRank.maxMoves;

  // Tailored moves for Scyther or generic types
  const normName = name.toLowerCase();
  const primaryType = types[0] || 'Normale';

  if (catalogSpecies) {
    const seen = new Set<string>();
    for (const rank of catalogSpecies.learnset ?? []) {
      if (typeof rank === 'string' || !Array.isArray(rank.moves)) continue;
      for (const name of rank.moves) {
        const key = String(name).trim().toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const entry = catalogMoves.find((move) => [move.name, move.nameEn].some((label) => label?.toLowerCase() === key));
        moves.push({
          name: String(name), italianName: entry?.name ?? String(name), type: entry?.type ?? '', category: entry?.category ?? '',
          pool: entry?.accuracyFormula ?? '', damage: entry?.damageFormula ?? '', target: entry?.target ?? '', effect: entry?.effect ?? ''
        });
      }
    }
  } else if (normName.includes('scyther')) {
    const scytherMovePool = [
      POKEROLE_MOVES_LIBRARY.quick_attack,
      POKEROLE_MOVES_LIBRARY.wing_attack,
      POKEROLE_MOVES_LIBRARY.fury_cutter,
      POKEROLE_MOVES_LIBRARY.swords_dance,
      POKEROLE_MOVES_LIBRARY.slash,
      POKEROLE_MOVES_LIBRARY.x_scissor,
      POKEROLE_MOVES_LIBRARY.agility
    ];
    moves.push(...scytherMovePool.slice(0, maxMovesAllowed));
  } else {
    // Generate intelligent moves based on types
    const candidates: PokeroleMove[] = [];

    // Base normal moves
    candidates.push(POKEROLE_MOVES_LIBRARY.quick_attack);
    candidates.push(POKEROLE_MOVES_LIBRARY.tackle);

    // Type moves
    if (types.includes('Coleottero') || types.includes('Bug')) {
      candidates.push(POKEROLE_MOVES_LIBRARY.fury_cutter, POKEROLE_MOVES_LIBRARY.x_scissor, POKEROLE_MOVES_LIBRARY.bug_buzz);
    }
    if (types.includes('Volante') || types.includes('Flying')) {
      candidates.push(POKEROLE_MOVES_LIBRARY.wing_attack, POKEROLE_MOVES_LIBRARY.air_slash, POKEROLE_MOVES_LIBRARY.acrobatics);
    }
    if (types.includes('Fuoco') || types.includes('Fire')) {
      candidates.push(POKEROLE_MOVES_LIBRARY.flamethrower, POKEROLE_MOVES_LIBRARY.fire_fang);
    }
    if (types.includes('Acqua') || types.includes('Water')) {
      candidates.push(POKEROLE_MOVES_LIBRARY.surf, POKEROLE_MOVES_LIBRARY.water_gun);
    }
    if (types.includes('Erba') || types.includes('Grass')) {
      candidates.push(POKEROLE_MOVES_LIBRARY.energy_ball, POKEROLE_MOVES_LIBRARY.vine_whip);
    }
    if (types.includes('Elettro') || types.includes('Electric')) {
      candidates.push(POKEROLE_MOVES_LIBRARY.thunderbolt, POKEROLE_MOVES_LIBRARY.thunder_wave);
    }
    if (types.includes('Psico') || types.includes('Psychic')) {
      candidates.push(POKEROLE_MOVES_LIBRARY.psychic_move);
    }
    if (types.includes('Lotta') || types.includes('Fighting')) {
      candidates.push(POKEROLE_MOVES_LIBRARY.close_combat, POKEROLE_MOVES_LIBRARY.brick_break);
    }
    if (types.includes('Buio') || types.includes('Dark')) {
      candidates.push(POKEROLE_MOVES_LIBRARY.bite, POKEROLE_MOVES_LIBRARY.crunch);
    }
    if (types.includes('Spettro') || types.includes('Ghost')) {
      candidates.push(POKEROLE_MOVES_LIBRARY.shadow_ball);
    }
    if (types.includes('Acciaio') || types.includes('Steel')) {
      candidates.push(POKEROLE_MOVES_LIBRARY.iron_head);
    }

    // Fallback generic moves
    candidates.push(POKEROLE_MOVES_LIBRARY.slash, POKEROLE_MOVES_LIBRARY.agility, POKEROLE_MOVES_LIBRARY.scratch);

    // Pick top moves according to rank limit
    const uniqueCandidates = Array.from(new Set(candidates));
    moves.push(...uniqueCandidates.slice(0, maxMovesAllowed));
  }

  // 7. Skills (Brawl, Channel, Clash, Alert, Athletics, Stealth, Survival, Intimidate)
  const brawlDots = Math.max(1, Math.min(5, Math.round(finalAttributes.strength * 0.6 + finalAttributes.dexterity * 0.3)));
  const channelDots = Math.max(1, Math.min(5, Math.round(finalAttributes.special * 0.7 + finalAttributes.insight * 0.3)));
  const clashDots = Math.max(1, Math.min(5, Math.round(finalAttributes.strength * 0.7 + finalAttributes.vitality * 0.3)));
  const athleticsDots = Math.max(1, Math.min(5, Math.round(finalAttributes.dexterity * 0.6 + finalAttributes.strength * 0.3)));
  const stealthDots = Math.max(1, Math.min(5, Math.round(finalAttributes.dexterity * 0.7 + (rng() > 0.4 ? 1 : 0))));
  const survivalDots = Math.max(1, Math.min(5, Math.round(finalAttributes.vitality * 0.5 + finalAttributes.insight * 0.5)));
  const intimidateDots = Math.max(1, Math.min(5, Math.round(finalAttributes.strength * 0.5 + finalAttributes.insight * 0.3)));

  const skills: PokeroleSkill[] = [
    {
      key: 'brawl',
      name: 'Brawl',
      italianName: 'Rissa / Lotta',
      primaryAttribute: 'strength',
      dots: brawlDots,
      dicePool: finalAttributes.strength + brawlDots,
      poolFormula: `FOR (${finalAttributes.strength}) + Rissa (${brawlDots})`,
      description: 'Precisione e potenza nei colpi a contatto corpo a corpo.'
    },
    {
      key: 'channel',
      name: 'Channel',
      italianName: 'Canalizzazione',
      primaryAttribute: 'special',
      dots: channelDots,
      dicePool: finalAttributes.special + channelDots,
      poolFormula: `SPEC (${finalAttributes.special}) + Canal. (${channelDots})`,
      description: 'Controllo e scatenamento del potere elementale a distanza.'
    },
    {
      key: 'clash',
      name: 'Clash',
      italianName: 'Scontro Fisico',
      primaryAttribute: 'strength',
      dots: clashDots,
      dicePool: finalAttributes.strength + clashDots,
      poolFormula: `FOR (${finalAttributes.strength}) + Scontro (${clashDots})`,
      description: 'Cariche frontali, placcaggi e prove di forza bruta.'
    },
    {
      key: 'alert',
      name: 'Alert',
      italianName: 'Allerta & Riflessi',
      primaryAttribute: 'insight',
      dots: alertRating,
      dicePool: finalAttributes.insight + alertRating,
      poolFormula: `INT (${finalAttributes.insight}) + Allerta (${alertRating})`,
      description: 'Percezione del pericolo e calcolo dell\'Iniziativa nei turni di combattimento.'
    },
    {
      key: 'athletics',
      name: 'Athletics',
      italianName: 'Atletica',
      primaryAttribute: 'dexterity',
      dots: athleticsDots,
      dicePool: finalAttributes.dexterity + athleticsDots,
      poolFormula: `DES (${finalAttributes.dexterity}) + Atletica (${athleticsDots})`,
      description: 'Scatti, salti, acrobazie e arrampicate su terreni impervi.'
    },
    {
      key: 'stealth',
      name: 'Stealth',
      italianName: 'Furtività',
      primaryAttribute: 'dexterity',
      dots: stealthDots,
      dicePool: finalAttributes.dexterity + stealthDots,
      poolFormula: `DES (${finalAttributes.dexterity}) + Furtività (${stealthDots})`,
      description: 'Muoversi silenziosi e mimetizzarsi tra vegetazione o ombre.'
    },
    {
      key: 'survival',
      name: 'Survival',
      italianName: 'Sopravvivenza',
      primaryAttribute: 'vitality',
      dots: survivalDots,
      dicePool: finalAttributes.vitality + survivalDots,
      poolFormula: `VIT (${finalAttributes.vitality}) + Sopravv. (${survivalDots})`,
      description: 'Resistenza al clima avverso, orientamento selvatico e ricerca di bacche.'
    },
    {
      key: 'intimidate',
      name: 'Intimidate',
      italianName: 'Intimidazione',
      primaryAttribute: 'strength',
      dots: intimidateDots,
      dicePool: finalAttributes.strength + intimidateDots,
      poolFormula: `FOR (${finalAttributes.strength}) + Intim. (${intimidateDots})`,
      description: 'Impressionare avversari e far arretrare Pokémon rivali con posture minacciose.'
    }
  ];

  return {
    dexNumber,
    name,
    italianName,
    rank: matchedRank,
    nature: matchedNature,
    baseAttributes,
    rankBonusAttributes: rankBonus,
    finalAttributes,
    vitals,
    abilities,
    moves,
    skills,
    dexLevel
  };
}
