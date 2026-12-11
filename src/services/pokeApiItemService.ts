/**
 * Merged Item Icon Resolver Service
 * Unifies:
 * 1. Official PokeAPI item sprites (2,258 verified slugs)
 * 2. Official Pokerole-Data ItemSprites (339 verified slugs, including Tents, Bikes, Pokédex, Z-Crystals, etc.)
 * 3. Bilingual Italian / English / Pokérole RPG item name aliases
 */

import {
  POKEAPI_ITEM_SPRITE_BASE,
  POKEROLE_ITEM_SPRITE_BASE,
  POKEAPI_VERIFIED_SLUGS,
  POKEROLE_VERIFIED_SLUGS
} from '../data/itemSpriteIndex';

export { POKEAPI_ITEM_SPRITE_BASE, POKEROLE_ITEM_SPRITE_BASE };

/**
 * Normalizes an item name for dictionary lookup:
 * lowercase, removes diacritics, strips punctuation & whitespace.
 */
export function normalizeItemKey(raw: string): string {
  if (!raw) return '';
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

/**
 * Strips parenthetical info and quantity suffixes like "(x2)", "x3", "2x".
 */
function stripItemDecorators(raw: string): string {
  return raw
    .replace(/\(.*?\)/g, ' ')
    .replace(/\[.*?\]/g, ' ')
    .replace(/\b\d+\s*x\b/gi, ' ')
    .replace(/\bx\s*\d+\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Converts raw name to kebab-case candidate slug (keeps hyphens).
 */
function toKebabSlug(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Bilingual Italian / English / Pokérole aliases mapped to verified sprite slugs.
 * Every slug here resolves either in POKEAPI_VERIFIED_SLUGS or POKEROLE_VERIFIED_SLUGS.
 */
export const ITEM_NAME_TO_POKEAPI_SLUG: Record<string, string> = {
  // --- CRAFTING / FORAGING: illustrative sprites for generic materials ---
  componentielettronici: 'up-grade',
  componentimeccanici: 'machine-part',
  fibrevegetali: 'bellsprout-vine',
  ingredientealimentare: 'salad-mix',
  ingredientegourmet: 'spice-mix',
  legno: 'phantump-twig',
  materialesintetico: 'stretchy-spring',
  metallo: 'metal-alloy',
  nucleodicatturaavanzato: 'blue-orb',
  nucleodicatturastandard: 'red-orb',
  nucleodicatturasuperiore: 'jade-orb',
  pietra: 'common-stone',
  reagentichimici: 'powder-jar',
  resina: 'old-amber',
  tessuto: 'grubby-hanky',

  // --- POKÉ BALLS ---
  pokeball: 'poke-ball',
  pokeballx: 'poke-ball',
  oldpokeball: 'strange-ball',
  ancientpokeball: 'strange-ball',
  vecchiapokeball: 'strange-ball',
  greatball: 'great-ball',
  megaball: 'great-ball',
  ultraball: 'ultra-ball',
  masterball: 'master-ball',
  safariball: 'safari-ball',
  subball: 'dive-ball',
  diveball: 'dive-ball',
  reteball: 'net-ball',
  netball: 'net-ball',
  minorball: 'nest-ball',
  nestball: 'nest-ball',
  bisball: 'repeat-ball',
  repeatball: 'repeat-ball',
  timerball: 'timer-ball',
  curaball: 'heal-ball',
  healball: 'heal-ball',
  quickball: 'quick-ball',
  veloceball: 'quick-ball',
  scuroball: 'dusk-ball',
  duskball: 'dusk-ball',
  pregioball: 'cherish-ball',
  cherishball: 'cherish-ball',
  parcoball: 'park-ball',
  parkball: 'park-ball',
  premierball: 'premier-ball',
  escaball: 'lure-ball',
  lureball: 'lure-ball',
  pesoball: 'heavy-ball',
  heavyball: 'heavy-ball',
  livelloball: 'level-ball',
  levelball: 'level-ball',
  loveball: 'love-ball',
  lunaball: 'moon-ball',
  moonball: 'moon-ball',
  rapidball: 'fast-ball',
  fastball: 'fast-ball',
  amicoball: 'friend-ball',
  friendball: 'friend-ball',
  chicball: 'luxury-ball',
  luxuryball: 'luxury-ball',
  garaball: 'sport-ball',
  sportball: 'sport-ball',
  teruball: 'beast-ball',
  beastball: 'beast-ball',
  dreamball: 'dream-ball',

  // --- POTIONS, MEDICINALS & FOOD ---
  pozione: 'potion',
  potion: 'potion',
  superpozione: 'super-potion',
  superpotion: 'super-potion',
  iperpozione: 'hyper-potion',
  hyperpotion: 'hyper-potion',
  pozionemax: 'max-potion',
  maxpotion: 'max-potion',
  ricaricatotale: 'full-restore',
  fullrestore: 'full-restore',
  curatotale: 'full-heal',
  fullheal: 'full-heal',
  revitalizzante: 'revive',
  revive: 'revive',
  revitalizzantemax: 'max-revive',
  maxrevive: 'max-revive',
  etere: 'ether',
  ether: 'ether',
  eteremax: 'max-ether',
  maxether: 'max-ether',
  elisir: 'elixir',
  elixir: 'elixir',
  elisirmax: 'max-elixir',
  maxelixir: 'max-elixir',
  lattemomu: 'moomoo-milk',
  moomoomilk: 'moomoo-milk',
  acquafresca: 'fresh-water',
  freshwater: 'fresh-water',
  gassosa: 'soda-pop',
  sodapop: 'soda-pop',
  lemonsoda: 'lemonade',
  lemonade: 'lemonade',
  polvenergia: 'energy-powder',
  energypowder: 'energy-powder',
  radicenergia: 'energy-root',
  energyroot: 'energy-root',
  polvocura: 'heal-powder',
  healpowder: 'heal-powder',
  remedy: 'heal-powder',
  rimedio: 'heal-powder',
  vitalerba: 'revival-herb',
  revivalherb: 'revival-herb',
  succodibacca: 'berry-juice',
  berryjuice: 'berry-juice',
  miele: 'honey',
  honey: 'honey',
  mieledoro: 'max-honey',
  maxhoney: 'max-honey',
  dolcedipietra: 'casteliacone',
  conogelato: 'casteliacone',
  icecream: 'casteliacone',
  gelato: 'casteliacone',
  lavottino: 'lava-cookie',
  lavacookie: 'lava-cookie',
  dolcegoccia: 'sweet-heart',
  cioccolato: 'sweet-heart',
  chocolate: 'sweet-heart',
  bakedgoods: 'big-malasada',
  prodottidaforno: 'big-malasada',
  energydrink: 'soda-pop',
  energydrinks: 'energy-drinks',
  bevandaenergetica: 'energy-drinks',

  // --- STATUS AILMENT HEALERS ---
  antidoto: 'antidote',
  antidote: 'antidote',
  antiparalisi: 'paralyze-heal',
  paralyzeheal: 'paralyze-heal',
  antiscottatura: 'burn-heal',
  burnheal: 'burn-heal',
  antigelo: 'ice-heal',
  iceheal: 'ice-heal',
  sveglia: 'awakening',
  awakening: 'awakening',

  // --- BERRIES (BACCHE) ---
  bacca: 'oran-berry',
  baccaarancia: 'oran-berry',
  baccarancia: 'oran-berry',
  arancia: 'oran-berry',
  oranberry: 'oran-berry',
  baccasitrus: 'sitrus-berry',
  sitrus: 'sitrus-berry',
  baccacedro: 'sitrus-berry',
  cedro: 'sitrus-berry',
  sitrusberry: 'sitrus-berry',
  baccapesca: 'pecha-berry',
  pesca: 'pecha-berry',
  pechaberry: 'pecha-berry',
  baccaciliegia: 'cheri-berry',
  baccaliegia: 'cheri-berry',
  ciliegia: 'cheri-berry',
  cheriberry: 'cheri-berry',
  baccafrangia: 'chesto-berry',
  baccacastagna: 'chesto-berry',
  frangia: 'chesto-berry',
  chestoberry: 'chesto-berry',
  baccamela: 'leppa-berry',
  mela: 'leppa-berry',
  leppaberry: 'leppa-berry',
  baccapera: 'rawst-berry',
  pera: 'rawst-berry',
  rawstberry: 'rawst-berry',
  baccaaspramara: 'aspear-berry',
  aspramara: 'aspear-berry',
  aspearberry: 'aspear-berry',
  baccalum: 'lum-berry',
  lum: 'lum-berry',
  lumberry: 'lum-berry',
  baccakaki: 'persim-berry',
  baccaki: 'persim-berry',
  persimberry: 'persim-berry',
  baccafico: 'figy-berry',
  fico: 'figy-berry',
  figyberry: 'figy-berry',
  baccaguaran: 'iapapa-berry',
  guaran: 'iapapa-berry',
  iapapaberry: 'iapapa-berry',
  baccakiwi: 'wiki-berry',
  kiwi: 'wiki-berry',
  wikiberry: 'wiki-berry',
  baccamirtillo: 'mago-berry',
  mirtillo: 'mago-berry',
  magoberry: 'mago-berry',
  baccaprugna: 'aguav-berry',
  prugna: 'aguav-berry',
  aguavberry: 'aguav-berry',
  baccalampon: 'razz-berry',
  lampon: 'razz-berry',
  razzberry: 'razz-berry',
  baccamorango: 'bluk-berry',
  morango: 'bluk-berry',
  blukberry: 'bluk-berry',
  baccananab: 'nanab-berry',
  nanab: 'nanab-berry',
  nanabberry: 'nanab-berry',
  baccaspecora: 'wepear-berry',
  wepearberry: 'wepear-berry',
  baccananas: 'pinap-berry',
  ananas: 'pinap-berry',
  pinapberry: 'pinap-berry',

  // --- HELD ITEMS & COMPETITIVE BATTLE ITEMS ---
  avanzi: 'leftovers',
  leftovers: 'leftovers',
  focalnastro: 'focus-sash',
  focussash: 'focus-sash',
  bandana: 'focus-band',
  bandanariflesso: 'focus-band',
  focusband: 'focus-band',
  mirino: 'scope-lens',
  scopelens: 'scope-lens',
  grandelente: 'wide-lens',
  widelens: 'wide-lens',
  zoomlente: 'zoom-lens',
  zoomlens: 'zoom-lens',
  lentiscelta: 'choice-specs',
  choicespecs: 'choice-specs',
  bendascelta: 'choice-band',
  choiceband: 'choice-band',
  stolascelta: 'choice-scarf',
  choicescarf: 'choice-scarf',
  muscolbanda: 'muscle-band',
  muscleband: 'muscle-band',
  saviocchiali: 'wise-glasses',
  wiseglasses: 'wise-glasses',
  assorbisfera: 'life-orb',
  lifeorb: 'life-orb',
  rocciadire: 'kings-rock',
  rocciadirex: 'kings-rock',
  kingsrock: 'kings-rock',
  metalcoperta: 'metal-coat',
  metalcoat: 'metal-coat',
  vigorerba: 'power-herb',
  powerherb: 'power-herb',
  erbachiara: 'white-herb',
  whiteherb: 'white-herb',
  whiteherbs: 'white-herb',
  erbamesta: 'mental-herb',
  mentalherb: 'mental-herb',
  cretaluce: 'light-clay',
  lightclay: 'light-clay',
  fiammasfera: 'flame-orb',
  flameorb: 'flame-orb',
  tossicsfera: 'toxic-orb',
  toxicorb: 'toxic-orb',
  pallafumo: 'smoke-ball',
  fumopalla: 'smoke-ball',
  fumoball: 'smoke-ball',
  smokeball: 'smoke-ball',
  bombaafumo: 'smoke-bomb',
  smokebomb: 'smoke-bomb',
  rapidartigli: 'quick-claw',
  quickclaw: 'quick-claw',
  affilartigli: 'razor-claw',
  razorclaw: 'razor-claw',
  affilodente: 'razor-fang',
  razorfang: 'razor-fang',
  monetamuleto: 'amulet-coin',
  amuletcoin: 'amulet-coin',
  fortunuovo: 'lucky-egg',
  luckyegg: 'lucky-egg',
  fortupugno: 'lucky-punch',
  luckypunch: 'lucky-punch',
  condividiesp: 'exp-share',
  condividiexp: 'exp-share',
  expshare: 'exp-share',
  conchiglia: 'shell-bell',
  conchinella: 'shell-bell',
  shellbell: 'shell-bell',
  calmanella: 'soothe-bell',
  soothebell: 'soothe-bell',
  corpettoassalto: 'assault-vest',
  assaultvest: 'assault-vest',
  palloncino: 'air-balloon',
  airballoon: 'air-balloon',
  cascoduro: 'rocky-helmet',
  rockyhelmet: 'rocky-helmet',
  vulneropolvere: 'weakness-policy',
  weaknesspolicy: 'weakness-policy',
  evolcondensa: 'eviolite',
  eviolite: 'eviolite',
  stivalipesanti: 'heavy-duty-boots',
  scarponiresistenti: 'heavy-duty-boots',
  heavydutyboots: 'heavy-duty-boots',
  cinturaesperta: 'expert-belt',
  expertbelt: 'expert-belt',
  polverelucente: 'bright-powder',
  brightpowder: 'bright-powder',
  destincomune: 'destiny-knot',
  destinyknot: 'destiny-knot',
  pulsantefuga: 'eject-button',
  ejectbutton: 'eject-button',
  cartellinorosso: 'red-card',
  redcard: 'red-card',
  ferropalla: 'iron-ball',
  ironball: 'iron-ball',
  elettropalla: 'light-ball',
  lightball: 'light-ball',
  dadi: 'loaded-dice',
  daditruccati: 'loaded-dice',
  loadeddice: 'loaded-dice',
  metronomo: 'metronome',
  metronome: 'metronome',
  imbottitura: 'protective-pads',
  protezioni: 'protective-pads',
  protectivepads: 'protective-pads',
  bersaglio: 'ring-target',
  ringtarget: 'ring-target',
  occhialiprotettivi: 'safety-goggles',
  safetygoggles: 'safety-goggles',
  pallaappiccicosa: 'sticky-barb',
  viscospina: 'sticky-barb',
  stickybarb: 'sticky-barb',
  ossospesso: 'thick-club',
  thickclub: 'thick-club',
  golaspray: 'throat-spray',
  throatspray: 'throat-spray',
  ombrello: 'utility-umbrella',
  ombrellopratiko: 'utility-umbrella',
  umbrella: 'utility-umbrella',
  utilityumbrella: 'utility-umbrella',
  amuletochiaro: 'clear-amulet',
  clearamulet: 'clear-amulet',
  gambo: 'stick',
  stick: 'stick',
  porro: 'leek',
  leek: 'leek',
  palledineve: 'snowball',
  snowball: 'snowball',
  focalroccia: 'damp-rock',
  rocciacalda: 'heat-rock',
  heatrock: 'heat-rock',
  rocciaumida: 'damp-rock',
  damprock: 'damp-rock',
  roccialeggera: 'smooth-rock',
  smoothrock: 'smooth-rock',
  rocciagelo: 'icy-rock',
  icyrock: 'icy-rock',
  fune: 'escape-rope',
  cordadifuga: 'escape-rope',
  cordafuga: 'escape-rope',
  escaperope: 'escape-rope',
  powerincreasers: 'power-bracer',
  pesiallenamento: 'power-bracer',

  // --- TYPE-BOOSTING HELD ITEMS ---
  cinturanera: 'black-belt',
  blackbelt: 'black-belt',
  occhialineri: 'black-glasses',
  blackglasses: 'black-glasses',
  carbonella: 'charcoal',
  charcoal: 'charcoal',
  dentedidrago: 'dragon-fang',
  dragonfang: 'dragon-fang',
  aliFatate: 'fairy-feather',
  alifatate: 'fairy-feather',
  fairywings: 'fairy-feather',
  fairyfeather: 'fairy-feather',
  pietradura: 'hard-stone',
  hardstone: 'hard-stone',
  calamita: 'magnet',
  magnet: 'magnet',
  miracolseme: 'miracle-seed',
  miracleseed: 'miracle-seed',
  acquemagica: 'mystic-water',
  acquamagica: 'mystic-water',
  mysticwater: 'mystic-water',
  gelomai: 'never-melt-ice',
  nevermeltice: 'never-melt-ice',
  beccoaffilato: 'sharp-beak',
  sharpbeak: 'sharp-beak',
  sciarpaseta: 'silk-scarf',
  silkscarf: 'silk-scarf',
  polverargento: 'silver-powder',
  silverpowder: 'silver-powder',
  sabbiasoffice: 'soft-sand',
  softsand: 'soft-sand',
  spettrotarga: 'spell-tag',
  spelltag: 'spell-tag',
  cucchiaiotorto: 'twisted-spoon',
  twistedspoon: 'twisted-spoon',
  velenospina: 'poison-barb',
  poisonbarb: 'poison-barb',

  // --- EVOLUTION ITEMS & STONES ---
  pietrafocaia: 'fire-stone',
  firestone: 'fire-stone',
  pietraidrica: 'water-stone',
  waterstone: 'water-stone',
  pietratuono: 'thunder-stone',
  thunderstone: 'thunder-stone',
  pietrafoglia: 'leaf-stone',
  leafstone: 'leaf-stone',
  pietralunare: 'moon-stone',
  moonstone: 'moon-stone',
  pietrasolare: 'sun-stone',
  sunstone: 'sun-stone',
  pietrabrillo: 'shiny-stone',
  shinystone: 'shiny-stone',
  pietranera: 'dusk-stone',
  duskstone: 'dusk-stone',
  pietralbore: 'dawn-stone',
  dawnstone: 'dawn-stone',
  pietragelo: 'ice-stone',
  icestone: 'ice-stone',
  pietraovale: 'oval-stone',
  ovalstone: 'oval-stone',
  pietrastante: 'everstone',
  everstone: 'everstone',
  upgrade: 'up-grade',
  discodubbio: 'dubious-disc',
  dubiousdisc: 'dubious-disc',
  elettrotore: 'electirizer',
  electirizer: 'electirizer',
  magmatore: 'magmarizer',
  magmarizer: 'magmarizer',
  squamadrago: 'dragon-scale',
  dragonscale: 'dragon-scale',
  denteabissi: 'deep-sea-tooth',
  deepseatooth: 'deep-sea-tooth',
  squamaabissi: 'deep-sea-scale',
  deepseascale: 'deep-sea-scale',
  copertura: 'protector',
  protector: 'protector',
  terrorpanno: 'reaper-cloth',
  reapercloth: 'reaper-cloth',
  squamabella: 'prism-scale',
  prismscale: 'prism-scale',
  dolcespuma: 'whipped-dream',
  whippeddream: 'whipped-dream',
  bustinaaromi: 'sachet',
  sachet: 'sachet',

  // --- BATTLE ENHANCERS ---
  attaccox: 'x-attack',
  difesax: 'x-defense',
  velocitax: 'x-speed',
  specialx: 'x-sp-atk',
  attaccospx: 'x-sp-atk',
  difesaspx: 'x-sp-def',
  precisionex: 'x-accuracy',
  superguardia: 'guard-spec',
  supercolpo: 'dire-hit',

  // --- VITAMINS & PERMANENT BOOSTS ---
  caramellarara: 'rare-candy',
  caramella: 'rare-candy',
  rarecandy: 'rare-candy',
  pssu: 'hp-up',
  hpup: 'hp-up',
  proteina: 'protein',
  protein: 'protein',
  ferro: 'iron',
  iron: 'iron',
  carburante: 'carbos',
  carbos: 'carbos',
  calcio: 'calcium',
  calcium: 'calcium',
  zinco: 'zinc',
  zinc: 'zinc',
  ppsu: 'pp-up',
  ppup: 'pp-up',
  ppmax: 'pp-max',
  ppmaxitem: 'pp-max',

  // --- TRAINER & CAMPING / EXPLORATION GEAR (Pokérole RPG + Silph) ---
  bicicletta: 'bicycle',
  bici: 'bicycle',
  bicycle: 'bicycle',
  mountainbike: 'mountain-bike',
  bicituttoilterreno: 'mountain-bike',
  mappacitta: 'town-map',
  mapparegionale: 'regional-map',
  regionalmap: 'regional-map',
  mappa: 'regional-map',
  townmap: 'town-map',
  bussola: 'explorer-kit',
  compass: 'explorer-kit',
  repellente: 'repel',
  repel: 'repel',
  pokemonrepel: 'repel',
  superrepellente: 'super-repel',
  superrepel: 'super-repel',
  repellentemax: 'max-repel',
  maxrepel: 'max-repel',
  pepperspray: 'repel',
  pepperspraycan: 'repel',
  sprayalpeperoncino: 'repel',
  vecchiacanna: 'old-rod',
  buonacanna: 'good-rod',
  supercanna: 'super-rod',
  canna: 'old-rod',
  cannadapesca: 'good-rod',
  fishingrod: 'good-rod',
  pokeflauto: 'poke-flute',
  pokeflute: 'poke-flute',
  silphscope: 'silph-scope',
  scope: 'silph-scope',
  pokedex: 'pokedex',
  pokedexupgrade: 'up-grade',
  aggiornamentopokedex: 'up-grade',
  pokelar: 'regional-map',
  detector: 'dowsing-machine',
  cercasfide: 'vs-seeker',
  scarpetadascrsa: 'running-shoes',
  pattiniline: 'roller-skates',
  bambola: 'poke-doll',
  pokedoll: 'poke-doll',
  pokedolls: 'pokedolls',
  codadiskitty: 'fluffy-tail',
  tendagrande: 'big-camping-tent',
  bigcampingtent: 'big-camping-tent',
  tendapiccola: 'small-camping-tent',
  smallcampingtent: 'small-camping-tent',
  saccoaPelo: 'camping-gear',
  saccoapelo: 'camping-gear',
  sleepingbag: 'camping-gear',
  fornellodacampeggio: 'picnic-set',
  campingstove: 'picnic-set',
  campingstovecookware: 'picnic-set',
  razionicibo: 'tin-of-beans',
  mealrations: 'tin-of-beans',
  cannedmeal: 'packaged-curry',
  ciboinscatola: 'packaged-curry',
  dryfood: 'bachs-food-tin',
  pokemondryfoodpack: 'bachs-food-tin',
  cibosecco: 'bachs-food-tin',
  gourmetfood: 'fancy-apple',
  gourmetfoodcan: 'bobs-food-tin',
  cibogourmet: 'fancy-apple',
  highperformancefood: 'bobs-food-tin',
  highperformancefoodsack: 'bobs-food-tin',
  kittoliettaggio: 'soothe-bell',
  groomingkit: 'soothe-bell',
  deltaplano: 'air-balloon',
  hangglider: 'air-balloon',
  gommone: 'devon-scuba-gear',
  inflatableboat: 'devon-scuba-gear',
  sella: 'bicycle',
  saddle: 'bicycle',
  slitta: 'snowball',
  sled: 'snowball',
  costumepokemon: 'fashion-case',
  pokemoncostume: 'fashion-case',
  accessorio: 'fashion-case',
  pieceofaccessory: 'fashion-case',

  // --- MAGAZZINO SILPH / ATTREZZATURA DI REPARTO ---
  borsadatracciamento: 'forage-bag',
  valigettaelettrica: 'colress-machine',
  kitdirecupero: 'escape-rope',
  barellapieghevole: 'camping-gear',
  esplorokit: 'explorer-kit',
  explorerkit: 'explorer-kit',
  celladienergia: 'cell-battery',
  cellbattery: 'cell-battery',

  // --- TECHNICAL MACHINES (TM / TR / MT) & CUSTOM RELICS ---
  globoantico: 'griseous-orb',
  ancientglobe: 'griseous-orb',
  mtvuota: 'tm-steel',
  tmvuota: 'tm-steel',
  emptytm: 'tm-steel',
  blanktm: 'tm-steel',
  tmbasic: 'tm-normal',
  mtbase: 'tm-normal',
  tmhighpower: 'tm-fire',
  mtpotente: 'tm-fire',
  tmsupport: 'tm-psychic',
  mtsupporto: 'tm-psychic',
  trbasic: 'data-card',
  trhighpower: 'tm-dragon',
  trsupport: 'tm-grass'
};

/**
 * Custom campaign artwork stored locally in /public/assets/aistudio/
 * Takes precedence over PokeAPI / Pokérole icon resolution.
 */
export const LOCAL_CUSTOM_ITEM_IMAGES: Record<string, string> = {
  pandistaryu: '/assets/aistudio/Confezione_di_biscotti_stellati_Pan_di_Staryu_7045473e.png',
  dittofrutti: '/assets/aistudio/Confezione_Dittofrutti__gummies_colorate_anni__90_206a4b91.png',
  esamiele: '/assets/aistudio/Confezione_Miltka_Esamiele_tra_montagne_e_miele_4e092c70.png',
  gusciotti: '/assets/aistudio/Confezione_Miltka_Gusciotti_invernale_fd553d05.png',
  ovettiklinker: '/assets/aistudio/Confezione_Ovetti_Klinker_al_Cioccolato_de1d4985.png',
  giratina: '/assets/aistudio/Confezione_retr__Giratina_Pokl__6c498cc7.png',
  merendinagiratina: '/assets/aistudio/Confezione_retr__Giratina_Pokl__6c498cc7.png',
  snackgiratina: '/assets/aistudio/Confezione_retr__Giratina_Pokl__6c498cc7.png',
  hooh: '/assets/aistudio/Confezione_Pokl__Ho-Oh_al_cioccolato_31a5c09e.png',
  merendinahooh: '/assets/aistudio/Confezione_Pokl__Ho-Oh_al_cioccolato_31a5c09e.png',
  snackhooh: '/assets/aistudio/Confezione_Pokl__Ho-Oh_al_cioccolato_31a5c09e.png',
  quadratiniporygon: '/assets/aistudio/QuadratiniPorygon-Pokle_69326246.png',
  globoantico: '/assets/aistudio/Globo_antico_in_bronzo_e_argento__1__6ded116f.png',
  ancientglobe: '/assets/aistudio/Globo_antico_in_bronzo_e_argento__1__6ded116f.png',
  collanadigem: '/assets/aistudio/Collana_del_Globo_Antico_in_metallo_patinato__1__9569fb76.png',
  collanadigemma: '/assets/aistudio/Collana_del_Globo_Antico_in_metallo_patinato__1__9569fb76.png',
  collanadigemme: '/assets/aistudio/Collana_del_Globo_Antico_in_metallo_patinato__1__9569fb76.png',
  collanadelgloboantico: '/assets/aistudio/Collana_del_Globo_Antico_in_metallo_patinato__1__9569fb76.png',
  gemnecklace: '/assets/aistudio/Collana_del_Globo_Antico_in_metallo_patinato__1__9569fb76.png'
};

/**
 * Resolves a verified sprite URL for a candidate slug across PokeAPI (preferred official icon)
 * or Pokerole-Data ItemSprites (RPG / missing PokeAPI icons).
 */
function resolveSlugUrl(slug: string): string | null {
  if (!slug) return null;

  // 1. Official PokeAPI item sprite (crisp canonical icon)
  if (POKEAPI_VERIFIED_SLUGS.has(slug)) {
    return `${POKEAPI_ITEM_SPRITE_BASE}/${slug}.png`;
  }

  // 2. PokeAPI Z-crystal held/bag variant (e.g. firium-z -> firium-z--held)
  if (POKEAPI_VERIFIED_SLUGS.has(`${slug}--held`)) {
    return `${POKEAPI_ITEM_SPRITE_BASE}/${slug}--held.png`;
  }

  // 3. Pokerole-Data official ItemSprites (tents, mountain-bike, pokedex, Z-crystals, etc.)
  if (POKEROLE_VERIFIED_SLUGS.has(slug)) {
    return `${POKEROLE_ITEM_SPRITE_BASE}/${slug}.png`;
  }

  // 4. Compact slug check in Pokerole (e.g. pokeball, greatball, ultraball, masterball, sodapop)
  const compact = slug.replace(/-/g, '');
  if (POKEROLE_VERIFIED_SLUGS.has(compact)) {
    return `${POKEROLE_ITEM_SPRITE_BASE}/${compact}.png`;
  }

  // 5. Singular / plural variants across both sets
  const variants: string[] = [];
  if (slug.endsWith('s') && slug.length > 3) {
    variants.push(slug.slice(0, -1));
  } else {
    variants.push(`${slug}s`);
  }
  if (slug.includes('pokeball')) {
    variants.push(slug.replace(/pokeball/g, 'poke-ball'));
  }
  if (slug.includes('ball') && !slug.includes('-ball')) {
    variants.push(slug.replace(/ball$/, '-ball'));
  }

  for (const v of variants) {
    if (POKEAPI_VERIFIED_SLUGS.has(v)) {
      return `${POKEAPI_ITEM_SPRITE_BASE}/${v}.png`;
    }
    if (POKEROLE_VERIFIED_SLUGS.has(v)) {
      return `${POKEROLE_ITEM_SPRITE_BASE}/${v}.png`;
    }
  }

  return null;
}

/**
 * Returns a verified merged sprite URL (from PokeAPI or Pokerole-Data ItemSprites)
 * for any Italian or English Pokémon RPG item name, or null if unrecognized.
 */
export function getPokeApiItemSpriteUrl(rawName: string): string | null {
  if (!rawName) return null;

  const trimmed = rawName.trim();
  const stripped = stripItemDecorators(trimmed);

  // 1. Direct normalized dictionary match
  const key = normalizeItemKey(trimmed);
  const strippedKey = normalizeItemKey(stripped);

  const localCustom =
    LOCAL_CUSTOM_ITEM_IMAGES[key] ||
    (strippedKey ? LOCAL_CUSTOM_ITEM_IMAGES[strippedKey] : undefined);
  if (localCustom) {
    return localCustom;
  }

  const dictSlug =
    ITEM_NAME_TO_POKEAPI_SLUG[key] ||
    (strippedKey ? ITEM_NAME_TO_POKEAPI_SLUG[strippedKey] : undefined);

  if (dictSlug) {
    const resolved = resolveSlugUrl(dictSlug);
    if (resolved) return resolved;
  }

  // 2. Direct kebab-case slug lookup against verified PokeAPI + Pokerole sprite indexes
  const kebab = toKebabSlug(trimmed);
  const strippedKebab = toKebabSlug(stripped);

  const directResolved =
    resolveSlugUrl(kebab) ||
    (strippedKebab && strippedKebab !== kebab ? resolveSlugUrl(strippedKebab) : null);

  if (directResolved) return directResolved;

  // 3. Handle "King's Rock" / apostrophe forms & Z-crystals written with/without spaces
  if (kebab.endsWith('-z') || strippedKebab.endsWith('-z')) {
    const zSlug = kebab.endsWith('-z') ? kebab : strippedKebab;
    const zResolved = resolveSlugUrl(zSlug);
    if (zResolved) return zResolved;
  }

  // 4. TM / TR / MT pattern matching (e.g. "TM 01", "MT24 Fulmine", "TR - Support")
  if (/^(tm|mt|tr)\b/i.test(stripped)) {
    const typeHintMap: Array<[RegExp, string]> = [
      [/fire|fuoco/i, 'tm-fire'],
      [/water|acqua/i, 'tm-water'],
      [/grass|erba/i, 'tm-grass'],
      [/electric|elettro/i, 'tm-electric'],
      [/ice|ghiaccio/i, 'tm-ice'],
      [/fight|lotta/i, 'tm-fighting'],
      [/poison|veleno/i, 'tm-poison'],
      [/ground|terra/i, 'tm-ground'],
      [/flying|volante/i, 'tm-flying'],
      [/psychic|psico/i, 'tm-psychic'],
      [/bug|coleottero/i, 'tm-bug'],
      [/rock|roccia/i, 'tm-rock'],
      [/ghost|spettro/i, 'tm-ghost'],
      [/dragon|drago/i, 'tm-dragon'],
      [/dark|buio/i, 'tm-dark'],
      [/steel|acciaio/i, 'tm-steel'],
      [/fairy|folletto/i, 'tm-fairy']
    ];
    for (const [rx, slug] of typeHintMap) {
      if (rx.test(stripped)) {
        const res = resolveSlugUrl(slug);
        if (res) return res;
      }
    }
    if (/^tr\b/i.test(stripped)) {
      return resolveSlugUrl('data-card') || resolveSlugUrl('tm-normal');
    }
    return resolveSlugUrl('tm-normal');
  }

  // 5. Partial substring matching only on long dictionary keys (>= 5 chars)
  if (key.length >= 5) {
    let bestKey = '';
    let bestSlug = '';
    for (const [k, s] of Object.entries(ITEM_NAME_TO_POKEAPI_SLUG)) {
      if (k.length >= 5 && (key.includes(k) || k.includes(key))) {
        if (k.length > bestKey.length) {
          bestKey = k;
          bestSlug = s;
        }
      }
    }
    if (bestSlug) {
      const resolved = resolveSlugUrl(bestSlug);
      if (resolved) return resolved;
    }
  }

  // 6. Safe generic category fallbacks so Mega Stones / Berries / Balls never stay blank
  if (/ite(\s+[xy])?$/i.test(stripped) || /\bmegapietra\b/i.test(stripped)) {
    return resolveSlugUrl(kebab) || resolveSlugUrl('mega-bracelet');
  }
  if (/\bz$/i.test(stripped) || /\bcristallo z\b/i.test(stripped)) {
    return resolveSlugUrl('z-ring') || resolveSlugUrl('normalium-z');
  }
  if (/(\bberry\b|\bbacca\b|^bacca)/i.test(stripped)) {
    return resolveSlugUrl('oran-berry');
  }
  if (/\bpotion\b|\bpozione\b/i.test(stripped)) {
    return resolveSlugUrl('potion');
  }
  if (/\bball\b/i.test(stripped)) {
    return resolveSlugUrl('poke-ball');
  }

  return null;
}

/**
 * Keeps historical image links from imported catalogs displayable.
 */
export function normalizeExternalItemImageUrl(rawUrl?: string | null): string {
  let trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';

  // Unwrap imported =IMAGE("...") formulas.
  const formulaMatch = trimmed.match(/^=\s*IMAGE\s*\(\s*["']([^"']+)["']/i);
  if (formulaMatch && formulaMatch[1]) {
    trimmed = formulaMatch[1].trim();
  }

  // Convert Google Drive sharing links to direct lh3 image endpoints
  const driveFileMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (driveFileMatch && driveFileMatch[1]) {
    return `https://lh3.googleusercontent.com/d/${driveFileMatch[1]}`;
  }
  const driveIdMatch = trimmed.match(/drive\.google\.com\/(?:open|uc|thumbnail)\?[^#]*\bid=([a-zA-Z0-9_-]+)/i);
  if (driveIdMatch && driveIdMatch[1]) {
    return `https://lh3.googleusercontent.com/d/${driveIdMatch[1]}`;
  }

  return trimmed;
}

/**
 * Resolves an item image using its saved URL and the available icons:
 * - Preserves explicit custom image URLs first
 * - Falls back to custom local campaign artwork in /assets/aistudio/
 * - Upgrades empty or auto-generated PokeAPI/Pokerole URLs using the latest merged verified resolver
 */
export function resolveMergedItemImageUrl(
  rawName: string,
  existingUrl?: string | null
): string | undefined {
  const trimmedUrl = normalizeExternalItemImageUrl(existingUrl);
  const isCustomExternal =
    trimmedUrl.length > 0 &&
    !trimmedUrl.startsWith(POKEAPI_ITEM_SPRITE_BASE) &&
    !trimmedUrl.startsWith(POKEROLE_ITEM_SPRITE_BASE) &&
    !trimmedUrl.startsWith('/assets/aistudio/');

  if (isCustomExternal) {
    return trimmedUrl;
  }

  const trimmed = (rawName || '').trim();
  const stripped = stripItemDecorators(trimmed);
  const key = normalizeItemKey(trimmed);
  const strippedKey = normalizeItemKey(stripped);
  const localArtwork =
    LOCAL_CUSTOM_ITEM_IMAGES[key] ||
    (strippedKey ? LOCAL_CUSTOM_ITEM_IMAGES[strippedKey] : undefined);
  if (localArtwork) {
    return localArtwork;
  }

  if (trimmedUrl.startsWith('/assets/aistudio/')) {
    return trimmedUrl;
  }

  return getPokeApiItemSpriteUrl(rawName) || (trimmedUrl || undefined);
}

/**
 * Online resolver: queries PokeAPI for an item slug if not resolved locally,
 * with localStorage caching.
 */
export async function resolvePokeApiItemImageOnline(rawName: string): Promise<string | null> {
  const localSprite = getPokeApiItemSpriteUrl(rawName);
  if (localSprite) return localSprite;

  const cleanKey = normalizeItemKey(rawName);
  if (!cleanKey) return null;

  const cacheKey = `pokelar_item_sprite_v2_${cleanKey}`;
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) return cached;
  } catch {
    // ignore storage errors
  }

  const candidateSlug = toKebabSlug(stripItemDecorators(rawName));
  if (!candidateSlug) return null;

  try {
    const res = await fetch(`https://pokeapi.co/api/v2/item/${encodeURIComponent(candidateSlug)}`);
    if (res.ok) {
      const data = await res.json();
      const sprite = data.sprites?.default || null;
      if (sprite) {
        try {
          localStorage.setItem(cacheKey, sprite);
        } catch {
          // ignore quota errors
        }
        return sprite;
      }
    }
  } catch {
    // ignore network errors
  }

  return null;
}
