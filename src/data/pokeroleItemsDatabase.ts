/**
 * Pokérole GDR - Enciclopedia Strumenti & Arricchimento Dati in Italiano
 * Copre tutti gli oggetti ufficiali di Pokérole (Core v2.0 / v3.0) + espansioni comuni da campagna:
 * - Poké Ball (Potenza del Sigillo)
 * - Medicinali & Cura Status (HP / Danni & Alterazioni di Stato Pokérole)
 * - Bacche, Vitamine, Pietre Evolutive, Macchine Tecniche (TM/TR)
 * - Strumenti Tenuti da Lotta, Potenziamento Tipo, Megapietre, Cristalli Z
 * - Equipaggiamento da Esplorazione & Campeggio per Allenatori
 */

import { SheetItemCatalogEntry } from '../services/googleDrivePokemon';
import {
  normalizeItemKey,
  resolveMergedItemImageUrl
} from '../services/pokeApiItemService';
import type { ItalianItemEntry } from './encyclopediaData';

export interface PokeroleItemSpec {
  id: string;
  name: string;
  italianName?: string;
  aliases?: string[];
  category: string;
  description: string;
  effect: string;
  cost?: string;
}

const CORE_RAW_SPECS: Array<Omit<PokeroleItemSpec, 'id'>> = [
  // =========================================================================
  // POKÉ BALL (Pokérole Seal Potency)
  // =========================================================================
  {
    name: 'Pokeball',
    italianName: 'Poké Ball',
    aliases: ['poke ball', 'poké ball', 'pokeball'],
    category: 'Poké Ball',
    description: 'Sfera standard a capsula usata per catturare Pokémon selvatici e trasportare carichi pesanti in formato miniaturizzato.',
    effect: 'Potenza di Sigillo: 4 dadi. Uso singolo alla cattura.',
    cost: '200 ₽'
  },
  {
    name: 'Greatball',
    italianName: 'Mega Ball',
    aliases: ['great ball', 'mega ball', 'megaball'],
    category: 'Poké Ball',
    description: 'Sfera da cattura dotata di una barriera energetica più resistente e di sensori calibrati rispetto al modello base.',
    effect: 'Potenza di Sigillo: 6 dadi. Uso singolo alla cattura.',
    cost: '600 ₽'
  },
  {
    name: 'Ultraball',
    italianName: 'Ultra Ball',
    aliases: ['ultra ball', 'ultraball'],
    category: 'Poké Ball',
    description: 'Il miglior modello commerciale ad alta densità di sigillo per trattenere Pokémon potenti e combattivi.',
    effect: 'Potenza di Sigillo: 8 dadi. Uso singolo alla cattura.',
    cost: '1.200 ₽'
  },
  {
    name: 'Masterball',
    italianName: 'Master Ball',
    aliases: ['master ball', 'masterball'],
    category: 'Poké Ball',
    description: 'Prototipo leggendario dal sigillo ritenuto pressoché infallibile, oggetto di voci e ricerche segrete nei laboratori.',
    effect: 'Cattura automatica senza tiro di sigillo (a discrezione del Master). Estremamente rara.',
    cost: 'Non in vendita'
  },
  {
    name: 'Old Pokeball',
    italianName: 'Antica Poké Ball',
    aliases: ['vecchia pokeball', 'hisuian pokeball', 'ancient pokeball'],
    category: 'Poké Ball',
    description: 'Antico modello artigianale realizzato con legno di Ghicocca e meccanismo a vapore, oggi ambito pezzo da collezione.',
    effect: 'Potenza di Sigillo: 3-4 dadi (oggetto storico/raro da collezione).',
    cost: 'Raro'
  },
  {
    name: 'Fast Ball',
    italianName: 'Rapid Ball',
    aliases: ['rapid ball', 'fast ball'],
    category: 'Poké Ball',
    description: 'Capsula aerodinamica progettata con sensori cinetici per intercettare creature rapide prima che fuggano.',
    effect: 'Potenza di Sigillo pari al punteggio di Destrezza (Dexterity) del bersaglio, fino a un massimo di 9 dadi.',
    cost: 'Non in vendita'
  },
  {
    name: 'Heavy Ball',
    italianName: 'Peso Ball',
    aliases: ['peso ball', 'heavy ball'],
    category: 'Poké Ball',
    description: 'Sfera zavorrata ad alta densità gravitazionale per contenere Pokémon massicci e pesanti.',
    effect: 'Potenza di Sigillo base +1 dado ogni 25 kg (50 lbs) di peso del bersaglio, fino a +5 dadi extra.',
    cost: 'Non in vendita'
  },
  {
    name: 'Dusk Ball',
    italianName: 'Scuro Ball',
    aliases: ['scuro ball', 'dusk ball'],
    category: 'Poké Ball',
    description: 'Sfera fotosensibile oscura il cui campo di contenimento si intensifica al calare delle tenebre.',
    effect: 'Aggiunge +4 dadi alla Potenza di Sigillo dentro una grotta/luogo chiuso e/o +5 dadi di notte.',
    cost: 'Non in vendita'
  },
  {
    name: 'Quick Ball',
    italianName: 'Velox Ball',
    aliases: ['quick ball', 'velox ball', 'veloce ball'],
    category: 'Poké Ball',
    description: 'Dispositivo a scarica istantanea con timer interno che libera tutta la potenza nei primi istanti dello scontro.',
    effect: 'Inizia con Potenza di Sigillo massima di 9 dadi nel 1° Round e perde 2 dadi per ogni Round trascorso.',
    cost: 'Non in vendita'
  },
  {
    name: 'Luxury Ball',
    italianName: 'Chic Ball',
    aliases: ['chic ball', 'luxury ball'],
    category: 'Poké Ball',
    description: 'Sfera di pregio con interni climatizzati e confortevoli pensati per il benessere immediato del Pokémon.',
    effect: 'Molto rara. Qualsiasi Pokémon catturato con questa sfera aumenta immediatamente di +1 il proprio punteggio di Felicità (Happiness).',
    cost: 'Non in vendita'
  },
  {
    name: 'Dive Ball',
    italianName: 'Sub Ball',
    aliases: ['sub ball', 'dive ball'],
    category: 'Poké Ball',
    description: 'Capsula idrodinamica pressurizzata costruita per immersioni profonde e combattimenti acquatici.',
    effect: 'Aggiunge dadi bonus alla Potenza di Sigillo contro Pokémon incontrati sott\'acqua o pescando.',
    cost: '1.000 ₽'
  },
  {
    name: 'Net Ball',
    italianName: 'Rete Ball',
    aliases: ['rete ball', 'net ball'],
    category: 'Poké Ball',
    description: 'Sfera che proietta una rete energetica ottimizzata per specie acquatiche ed esocheletri.',
    effect: 'Potenza di Sigillo aumentata (+3/+4 dadi) contro Pokémon di tipo Acqua o Coleottero.',
    cost: '1.000 ₽'
  },
  {
    name: 'Nest Ball',
    italianName: 'Minor Ball',
    aliases: ['minor ball', 'nest ball'],
    category: 'Poké Ball',
    description: 'Sfera calibrata con campo delicato, ideale per catturare Pokémon giovani o di rango iniziale.',
    effect: 'Potenza di Sigillo potenziata contro Pokémon selvatici di rango Starter/Principiante.',
    cost: '1.000 ₽'
  },
  {
    name: 'Repeat Ball',
    italianName: 'Bis Ball',
    aliases: ['bis ball', 'repeat ball'],
    category: 'Poké Ball',
    description: 'Capsula connessa al database del PokéLar che riconosce specie già analizzate in precedenza.',
    effect: 'Potenza di Sigillo aumentata contro specie già registrate nel proprio Pokédex.',
    cost: '1.000 ₽'
  },
  {
    name: 'Timer Ball',
    italianName: 'Timer Ball',
    aliases: ['timer ball'],
    category: 'Poké Ball',
    description: 'Sfera cronometrica la cui risonanza di cattura cresce man mano che lo scontro si protrae.',
    effect: 'Guadagna dadi bonus di Potenza di Sigillo progressivamente con il passare dei Round di combattimento.',
    cost: '1.000 ₽'
  },
  {
    name: 'Heal Ball',
    italianName: 'Cura Ball',
    aliases: ['cura ball', 'heal ball'],
    category: 'Poké Ball',
    description: 'Capsula medica dotata di nebulizzatore interno lenitivo all\'atto della cattura.',
    effect: 'Ripristina HP e cura eventuali alterazioni di status del Pokémon appena catturato.',
    cost: '300 ₽'
  },
  {
    name: 'Premier Ball',
    italianName: 'Premier Ball',
    aliases: ['premier ball'],
    category: 'Poké Ball',
    description: 'Edizione commemorativa bianca e rossa distribuita come omaggio esclusivo.',
    effect: 'Potenza di Sigillo standard (4 dadi).',
    cost: 'Omaggio'
  },
  {
    name: 'Friend Ball',
    italianName: 'Friend Ball',
    aliases: ['amico ball', 'friend ball'],
    category: 'Poké Ball',
    description: 'Ghicoccaball dal guscio verde decorato per favorire un legame empatico immediato.',
    effect: 'Il Pokémon catturato parte con un legame amichevole e bonus alla Felicità iniziale.',
    cost: 'Non in vendita'
  },
  {
    name: 'Love Ball',
    italianName: 'Love Ball',
    aliases: ['love ball'],
    category: 'Poké Ball',
    description: 'Capsula rosa dotata di sensori feromonali per catturare partner affini al Pokémon in campo.',
    effect: 'Potenza di Sigillo aumentata se il bersaglio appartiene alla stessa specie ma di sesso opposto.',
    cost: 'Non in vendita'
  },
  {
    name: 'Moon Ball',
    italianName: 'Luna Ball',
    aliases: ['luna ball', 'moon ball'],
    category: 'Poké Ball',
    description: 'Sfera intarsiata con un falce lunare che risuona con l\'energia della Pietralunare.',
    effect: 'Potenza di Sigillo potenziata contro Pokémon che evolvono tramite Pietralunare.',
    cost: 'Non in vendita'
  },
  {
    name: 'Level Ball',
    italianName: 'Level Ball',
    aliases: ['livello ball', 'level ball'],
    category: 'Poké Ball',
    description: 'Capsula tarata per valutare il divario di esperienza rispetto al combattente alleato.',
    effect: 'Potenza di Sigillo aumentata se il Pokémon attivo dell\'allenatore ha Rango superiore al bersaglio.',
    cost: 'Non in vendita'
  },
  {
    name: 'Lure Ball',
    italianName: 'Esca Ball',
    aliases: ['esca ball', 'lure ball'],
    category: 'Poké Ball',
    description: 'Sfera impermeabile con galleggiante integrato pensata per la pesca sportiva.',
    effect: 'Potenza di Sigillo aumentata contro Pokémon agganciati con una Canna da Pesca.',
    cost: 'Non in vendita'
  },
  {
    name: 'Safari Ball',
    italianName: 'Safari Ball',
    aliases: ['safari ball'],
    category: 'Poké Ball',
    description: 'Capsula mimetica fornita esclusivamente nelle Riserve Naturali e Zone Safari.',
    effect: 'Potenza di Sigillo standard utilizzabile all\'interno delle aree Safari.',
    cost: 'Zona Safari'
  },
  {
    name: 'Cherish Ball',
    italianName: 'Pregio Ball',
    aliases: ['pregio ball', 'cherish ball'],
    category: 'Poké Ball',
    description: 'Rarissima capsula cremisi creata per celebrare eventi e cerimonie ufficiali della Lega.',
    effect: 'Potenza di Sigillo standard (o migliorata a discrezione del Master). Oggetto da collezione.',
    cost: 'Evento'
  },
  {
    name: 'Dream Ball',
    italianName: 'Dream Ball',
    aliases: ['dream ball'],
    category: 'Poké Ball',
    description: 'Sfera violetta che emette una leggera nebbia soporifera attorno al nucleo.',
    effect: 'Potenza di Sigillo notevolmente potenziata se il Pokémon bersaglio è Addormentato.',
    cost: 'Non in vendita'
  },
  {
    name: 'Beast Ball',
    italianName: 'UC Ball',
    aliases: ['beast ball', 'uc ball', 'teru ball'],
    category: 'Poké Ball',
    description: 'Dispositivo sperimentale progettato per contenere entità extradimensionali e Ultracreature.',
    effect: 'Alta efficacia sulle Ultracreature; efficacia ridotta sulle specie terrestri comuni.',
    cost: 'Speciale'
  },

  // =========================================================================
  // MEDICINALI & CURE (Pokérole HP / HealthRestored)
  // =========================================================================
  {
    name: 'Potion',
    italianName: 'Pozione',
    aliases: ['pozione'],
    category: 'Medicinale',
    description: 'Spray medico tascabile pensato per alleviare rapidamente il dolore e curare lividi e ferite lievi.',
    effect: 'Ripristina 2 HP al bersaglio. Monouso (o frazionabile secondo regolamento campagna).',
    cost: '400 ₽'
  },
  {
    name: 'Super Potion',
    italianName: 'Super Pozione',
    aliases: ['super pozione', 'superpozione'],
    category: 'Medicinale',
    description: 'Bomboletta spray con formula cicatrizzante concentrata, capace di richiudere tagli profondi e assistere lievi fratture.',
    effect: 'Ripristina 4 HP al Pokémon.',
    cost: '700 ₽'
  },
  {
    name: 'Hyper Potion',
    italianName: 'Iper Pozione',
    aliases: ['iper pozione', 'iperpozione'],
    category: 'Medicinale',
    description: 'Flacone medico ad alto rendimento che può essere razionato su più ferite della squadra o applicato interamente su traumi gravi.',
    effect: 'Ripristina fino a 14 HP complessivi (frazionabili tra più utilizzi/alleati).',
    cost: '1.200 ₽'
  },
  {
    name: 'Max Potion',
    italianName: 'Pozione Max',
    aliases: ['pozione max', 'pozionemax'],
    category: 'Medicinale',
    description: 'Capsula medica monouso ad assorbimento immediato che rigenera completamente i tessuti traumatizzati.',
    effect: 'Ripristina tutti gli HP al massimo. Il Pokémon non potrà recuperare altra salute fino al giorno successivo.',
    cost: '1.700 ₽'
  },
  {
    name: 'Full Restore',
    italianName: 'Ricarica Totale',
    aliases: ['ricarica totale', 'ricaricatotale'],
    category: 'Medicinale',
    description: 'Capsula medica deluxe tutto-in-uno di altissima qualità farmaceutica.',
    effect: 'Ripristina tutti gli HP al massimo e cura ogni alterazione di status. Non consente ulteriori cure HP fino al giorno dopo.',
    cost: '2.000 ₽'
  },
  {
    name: 'Revive',
    italianName: 'Revitalizzante',
    aliases: ['revitalizzante'],
    category: 'Medicinale',
    description: 'Piccolo frammento cristallino rianimante capace di riportare coscienza a Umani o Pokémon esausti e stabilizzarne le ferite.',
    effect: 'Rianima un soggetto Esausto (Fainted) riportandolo cosciente con 1 HP.',
    cost: '1.500 ₽'
  },
  {
    name: 'Max Revive',
    italianName: 'Revitalizzante Max',
    aliases: ['revitalizzante max', 'revitalizzantemax'],
    category: 'Medicinale',
    description: 'Grande cristallo grezzo dalle proprietà rianimanti eccezionali, reperibile solo nelle grotte più profonde.',
    effect: 'Rianima un soggetto Esausto ripristinando tutti i suoi HP al massimo.',
    cost: 'Non in vendita'
  },
  {
    name: 'Revival Herb',
    italianName: 'Vitalerba',
    aliases: ['vitalerba'],
    category: 'Medicinale',
    description: 'Erba medicinale rarissima dal sapore tremendo ma dalle proprietà anestetiche e rianimanti straordinarie.',
    effect: 'Rianima un Pokémon Esausto ripristinando completamente gli HP (a costo di un sapore amaro che può ridurre la Felicità).',
    cost: '2.800 ₽'
  },
  {
    name: 'Fresh Water',
    italianName: 'Acqua Fresca',
    aliases: ['acqua fresca', 'acquafresca'],
    category: 'Medicinale',
    description: 'Acqua pura di sorgente con il giusto equilibrio di sali minerali per idratarsi durante il viaggio.',
    effect: 'Ripristina 4 HP. Non può essere usata durante la lotta.',
    cost: '200 ₽'
  },
  {
    name: 'Soda Pop',
    italianName: 'Gassosa',
    aliases: ['gassosa'],
    category: 'Medicinale',
    description: 'Bibita frizzante e zuccherata che regala una rapida sferzata di energia nelle giornate calde.',
    effect: 'Ripristina 5 HP. Non può essere usata durante la lotta.',
    cost: '250 ₽'
  },
  {
    name: 'Lemonade',
    italianName: 'Lemonsoda',
    aliases: ['lemonsoda'],
    category: 'Medicinale',
    description: 'Bevanda agrumata ricca di vitamina C, ideale per recuperare energie dopo un allenamento intenso.',
    effect: 'Ripristina 6 HP. Non può essere usata durante la lotta.',
    cost: '300 ₽'
  },
  {
    name: 'Moomoo Milk',
    italianName: 'Latte Momu',
    aliases: ['latte momu', 'lattemomu'],
    category: 'Medicinale',
    description: 'Latte biologico fresco appena munto da Miltank allevate all\'aperto, nutriente e salutare.',
    effect: 'Ripristina 8 HP. Non può essere usato durante la lotta.',
    cost: '350 ₽'
  },
  {
    name: 'Berry Juice',
    italianName: 'Succo di Bacca',
    aliases: ['succo di bacca', 'succodibacca'],
    category: 'Medicinale',
    description: 'Spremuta naturale ricavata dalla lavorazione di bacche miste, rinfrescante e genuina.',
    effect: 'Ripristina 2 HP. Non può essere usato durante la lotta.',
    cost: '100 ₽'
  },
  {
    name: 'Energy Powder',
    italianName: 'Polvenergia',
    aliases: ['polvenergia'],
    category: 'Medicinale',
    description: 'Polvere d\'erbe amarissima dal retrogusto sgradevole, ma molto efficace nel placare il dolore.',
    effect: 'Ripristina 4 HP (il gusto amaro può infastidire il Pokémon).',
    cost: '450 ₽'
  },
  {
    name: 'Energy Root',
    italianName: 'Radicenergia',
    aliases: ['radicenergia'],
    category: 'Medicinale',
    description: 'Radice officinale dal sapore terribile, consumabile intera o raffinabile in dosi multiple di Rimedio.',
    effect: 'Ripristina 14 HP oppure può essere lavorata in fino a 4 dosi di Remedy (richiede prova di Medicina).',
    cost: '800 ₽'
  },
  {
    name: 'Remedy',
    italianName: 'Rimedio',
    aliases: ['rimedio'],
    category: 'Medicinale',
    description: 'Preparato erboristico in polvere dal sapore orribile che i Pokémon accettano solo quando feriti.',
    effect: 'Ripristina 4 HP.',
    cost: '450 ₽'
  },
  {
    name: 'Honey',
    italianName: 'Miele',
    aliases: ['miele'],
    category: 'Medicinale',
    description: 'Nettare dolce e fragrante apprezzato dai Pokémon, utile per attirare creature o conquistare affetto.',
    effect: 'Ripristina 1 HP e attira Pokémon selvatici fuori dalla lotta. Non usabile in combattimento.',
    cost: '100 ₽'
  },
  {
    name: 'Max Honey',
    italianName: 'Miele Max',
    aliases: ['miele max'],
    category: 'Medicinale',
    description: 'Miele dorato rarissimo prodotto dalle Vespiquen, considerato un elisir di salute e felicità.',
    effect: 'Rianima un Pokémon Esausto e ripristina tutti gli HP. Non utilizzabile in battaglia.',
    cost: 'Non in vendita'
  },
  {
    name: 'Chocolate',
    italianName: 'Cioccolato',
    aliases: ['cioccolato', 'dolcegoccia'],
    category: 'Medicinale',
    description: 'Dolcetto prelibato che si scioglie in bocca, perfetto come premio affettuoso.',
    effect: 'Ripristina 1 HP fuori dalla lotta e favorisce l\'affetto. Non utilizzabile in battaglia.',
    cost: '100 ₽'
  },
  {
    name: 'Ice Cream',
    italianName: 'Cono Gelato',
    aliases: ['conogelato', 'gelato', 'casteliacone', 'dolcedipietra'],
    category: 'Medicinale',
    description: 'Cono alla vaniglia dalla forma simile a un Vanillish, irresistibile nelle giornate di sole.',
    effect: 'Cura la Scottatura (Burn). Non può essere utilizzato in battaglia.',
    cost: '100 ₽'
  },
  {
    name: 'Baked Goods',
    italianName: 'Prodotti da Forno',
    aliases: ['lava cookie', 'lavottino', 'malasada', 'big malasada'],
    category: 'Cura Status',
    description: 'Specialità regionali appena sfornate: Malasada, Lavottini, Pan di Lumi e Muffin.',
    effect: 'Cura Sonno, Veleno, Congelamento e Paralisi. Non può essere usato in battaglia.',
    cost: '100 ₽'
  },

  // =========================================================================
  // CURA STATUS
  // =========================================================================
  {
    name: 'Antidote',
    italianName: 'Antidoto',
    aliases: ['antidoto'],
    category: 'Cura Status',
    description: 'Iniezione rapida che neutralizza le tossine nel sangue, abbassa la febbre e placa il dolore.',
    effect: 'Cura Veleno e Iperavvelenamento (Poison & Badly Poison).',
    cost: '100 ₽'
  },
  {
    name: 'Awakening',
    italianName: 'Sveglia',
    aliases: ['sveglia'],
    category: 'Cura Status',
    description: 'Soluzione nebulizzata rinfrescante progettata per risvegliare di colpo un Pokémon intorpidito.',
    effect: 'Cura lo status Sonno (Sleep).',
    cost: '250 ₽'
  },
  {
    name: 'Burn Heal',
    italianName: 'Antiscottatura',
    aliases: ['antiscottatura'],
    category: 'Cura Status',
    description: 'Polvere lenitiva rinfrescante che spegne il bruciore e rigenera l\'epidermide ustionata.',
    effect: 'Cura tutti i gradi di Scottatura (Burn 1°, 2° e 3° grado).',
    cost: '250 ₽'
  },
  {
    name: 'Ice Heal',
    italianName: 'Antigelo',
    aliases: ['antigelo'],
    category: 'Cura Status',
    description: 'Dispositivo termico portatile che ristabilisce la temperatura corporea sciogliendo ogni lastra di ghiaccio.',
    effect: 'Cura il Congelamento (Frozen Solid).',
    cost: '250 ₽'
  },
  {
    name: 'Paralyze Heal',
    italianName: 'Antiparalisi',
    aliases: ['antiparalisi'],
    category: 'Cura Status',
    description: 'Unguento medicinale a rapido assorbimento che rilassa le fibre muscolari bloccate da scariche o crampi.',
    effect: 'Cura la Paralisi (Paralysis).',
    cost: '200 ₽'
  },
  {
    name: 'Full Heal',
    italianName: 'Cura Totale',
    aliases: ['cura totale', 'curatotale'],
    category: 'Cura Status',
    description: 'Spray medico universale ad azione istantanea contro qualsiasi intossicazione o blocco di stato.',
    effect: 'Cura tutte le alterazioni di status attive.',
    cost: '600 ₽'
  },
  {
    name: 'Heal Powder',
    italianName: 'Polvocura',
    aliases: ['polvocura'],
    category: 'Cura Status',
    description: 'Miscela di erbe amare tritate finemente, tanto sgradevole al palato quanto efficace su ogni malanno.',
    effect: 'Cura tutte le alterazioni di status.',
    cost: '500 ₽'
  },

  // =========================================================================
  // BACCHE (Pokérole Berries)
  // =========================================================================
  {
    name: 'Oran Berry',
    italianName: 'Baccarancia',
    aliases: ['bacca arancia', 'baccaarancia', 'baccarancia'],
    category: 'Bacche',
    description: 'Bacca bluastra dal gusto agrumato e gradevole che attenua il dolore delle ferite lievi.',
    effect: 'Ripristina 1 HP (monouso).',
    cost: 'Non comune'
  },
  {
    name: 'Sitrus Berry',
    italianName: 'Baccacedro',
    aliases: ['bacca cedro', 'bacca sitrus', 'baccacedro', 'baccasitrus'],
    category: 'Bacche',
    description: 'Varietà più grande e pregiata della Baccarancia, molto rara da trovare allo stato brado.',
    effect: 'Ripristina 3 HP e può curare fino a 1 Danno Letale (Lethal Damage). Monouso.',
    cost: 'Raro'
  },
  {
    name: 'Cheri Berry',
    italianName: 'Baccaliegia',
    aliases: ['bacca ciliegia', 'baccaciliegia', 'baccaliegia'],
    category: 'Bacche',
    description: 'Piccola bacca rossa dal sapore piccante che rinvigorisce il sistema nervoso e scioglie i crampi.',
    effect: 'Cura la Paralisi (monouso).',
    cost: 'Non comune'
  },
  {
    name: 'Chesto Berry',
    italianName: 'Baccacastagna',
    aliases: ['bacca frangia', 'bacca castagna', 'baccacastagna', 'baccafrangia'],
    category: 'Bacche',
    description: 'Bacca dalla polpa dura e asciutta il cui gusto deciso scaccia immediatamente la sonnolenza.',
    effect: 'Cura il Sonno (monouso).',
    cost: 'Comune'
  },
  {
    name: 'Pecha Berry',
    italianName: 'Baccapesca',
    aliases: ['bacca pesca', 'baccapesca'],
    category: 'Bacche',
    description: 'Bacca rosata molto dolce dalla polpa spugnosa capace di assorbire le tossine semplici nel sangue.',
    effect: 'Cura il Veleno semplice (monouso).',
    cost: 'Non comune'
  },
  {
    name: 'Rawst Berry',
    italianName: 'Baccapera',
    aliases: ['bacca pera', 'baccapera'],
    category: 'Bacche',
    description: 'Bacca dal succo fresco e amaro che raffredda i tessuti ustionati e placa il dolore.',
    effect: 'Cura Scottature di 1° e 2° grado (monouso).',
    cost: 'Non comune'
  },
  {
    name: 'Aspear Berry',
    italianName: 'Baccafrangia',
    aliases: ['bacca aspramara', 'baccaaspramara', 'baccafrangia', 'bacca frangia'],
    category: 'Bacche',
    description: 'Bacca dal gusto aspro che riscalda dall\'interno il metabolismo del Pokémon fino a sciogliere il ghiaccio.',
    effect: 'Cura il Congelamento (Frozen Solid). Monouso.',
    cost: 'Raro'
  },
  {
    name: 'Persim Berry',
    italianName: 'Baccakaki',
    aliases: ['bacca kaki', 'baccakaki'],
    category: 'Bacche',
    description: 'Bacca multicolore dalle sfumature aromatiche che aiuta a schiarire subito la mente.',
    effect: 'Cura la Confusione (monouso).',
    cost: 'Comune'
  },
  {
    name: 'Lum Berry',
    italianName: 'Baccalum',
    aliases: ['bacca lum', 'baccalum'],
    category: 'Bacche',
    description: 'Bacca pregiata cresciuta in terreni ricchi di luce solare, considerata un vero toccasana naturale.',
    effect: 'Cura tutte le alterazioni di status (monouso). Molto rara.',
    cost: 'Molto rara'
  },
  {
    name: 'Leppa Berry',
    italianName: 'Baccamela',
    aliases: ['bacca mela', 'baccamela'],
    category: 'Bacche',
    description: 'Bacca cremisi ricca di zuccheri naturali che rinfresca la riserva di energia interiore.',
    effect: 'Ripristina 1 punto Volontà (Will) o vigore speso in combattimento (monouso).',
    cost: 'Non comune'
  },

  // =========================================================================
  // VITAMINE (Pokérole Permanent Attribute Boosts)
  // =========================================================================
  {
    name: 'HP Up',
    italianName: 'PS-Su',
    aliases: ['ps su', 'pssu', 'hp up'],
    category: 'Vitamina',
    description: 'Integratore completo di vitamine e minerali per favorire una crescita fisica robusta e vitale.',
    effect: 'Aumenta permanentemente di +1 gli HP Base (Base HP) del Pokémon secondo le regole di avanzamento.',
    cost: '9.800 ₽'
  },
  {
    name: 'Protein',
    italianName: 'Proteina',
    aliases: ['proteina'],
    category: 'Vitamina',
    description: 'Frullato proteico ad alto assorbimento per sviluppare fibre muscolari più forti e reattive.',
    effect: 'Aumenta permanentemente l\'Attributo Forza (Strength).',
    cost: '9.800 ₽'
  },
  {
    name: 'Iron',
    italianName: 'Ferro',
    aliases: ['ferro'],
    category: 'Vitamina',
    description: 'Capsula minerale rinforzante che irrobustisce l\'apparato scheletrico e le difese corporee.',
    effect: 'Aumenta permanentemente l\'Attributo Vitalità / Difesa (Vitality / Defense).',
    cost: '9.800 ₽'
  },
  {
    name: 'Calcium',
    italianName: 'Calcio',
    aliases: ['calcio'],
    category: 'Vitamina',
    description: 'Compresse effervescenti da sciogliere nelle bevande per potenziare la risonanza elementale interna.',
    effect: 'Aumenta permanentemente l\'Attributo Speciale (Special).',
    cost: '9.800 ₽'
  },
  {
    name: 'Zinc',
    italianName: 'Zinco',
    aliases: ['zinco'],
    category: 'Vitamina',
    description: 'Capsule integrative di zinco pensate per sostenere concentrazione mentale e tenuta psichica.',
    effect: 'Aumenta permanentemente l\'Intuito / Difesa Speciale (Insight / Sp. Defense).',
    cost: '9.800 ₽'
  },
  {
    name: 'Carbos',
    italianName: 'Carburante',
    aliases: ['carburante'],
    category: 'Vitamina',
    description: 'Sciroppo energetico concentrato che stimola agilità, scatto e coordinazione motoria.',
    effect: 'Aumenta permanentemente l\'Attributo Destrezza (Dexterity).',
    cost: '9.800 ₽'
  },
  {
    name: 'PP Up',
    italianName: 'PP-Su',
    aliases: ['pp su', 'ppsu'],
    category: 'Vitamina',
    description: 'Mysteriose pastiglie zuccherate la cui reale composizione alimenta da sempre leggende tra allenatori.',
    effect: 'Aumenta la riserva di Volontà (Will) del Pokémon.',
    cost: '9.800 ₽'
  },
  {
    name: 'Rare Candy',
    italianName: 'Caramella Rara',
    aliases: ['caramella rara', 'caramellarara'],
    category: 'Vitamina',
    description: 'Dolcetto rarissimo dalla composizione prodigiosa — "non accettare caramelle dagli sconosciuti... forse solo stavolta".',
    effect: 'Fornisce un avanzamento immediato di esperienza/progresso (come da regole del Master).',
    cost: 'Non in vendita'
  },

  // =========================================================================
  // PIETRE EVOLUTIVE & OGGETTI EVOLUZIONE
  // =========================================================================
  {
    name: 'Fire Stone',
    italianName: 'Pietrafocaia',
    aliases: ['pietrafocaia'],
    category: 'Evoluzione',
    description: 'Pietra dal nucleo incandescente sempre calda al tatto, reperibile vicino alle pendici dei vulcani.',
    effect: 'Innesca l\'evoluzione di specifiche specie (es. Vulpix, Growlithe, Eevee). Monouso.',
    cost: '5.000 ₽'
  },
  {
    name: 'Water Stone',
    italianName: 'Pietraidrica',
    aliases: ['pietraidrica'],
    category: 'Evoluzione',
    description: 'Pietra traslucida che racchiude acqua limpida scintillante, trovata sui fondali di mari e laghi.',
    effect: 'Innesca l\'evoluzione di specifiche specie acquatiche (es. Poliwhirl, Shellder, Eevee). Monouso.',
    cost: '5.000 ₽'
  },
  {
    name: 'Thunder Stone',
    italianName: 'Pietratuono',
    aliases: ['pietratuono'],
    category: 'Evoluzione',
    description: 'Pietra che brilla al buio ed emana carica elettrica residua, formatasi dove cadono i fulmini.',
    effect: 'Innesca l\'evoluzione di specie elettriche (es. Pikachu, Eevee). Monouso.',
    cost: '5.000 ₽'
  },
  {
    name: 'Leaf Stone',
    italianName: 'Pietrafoglia',
    aliases: ['pietrafoglia'],
    category: 'Evoluzione',
    description: 'Pietra verde recante l\'impronta fossile di una foglia antichissima, diffusa in foreste e giungle.',
    effect: 'Innesca l\'evoluzione di specie erbacee (es. Gloom, Weepinbell, Exeggcute). Monouso.',
    cost: 'Non in vendita'
  },
  {
    name: 'Moon Stone',
    italianName: 'Pietralunare',
    aliases: ['pietralunare'],
    category: 'Evoluzione',
    description: 'Frammento roccioso scuro che si illumina di bagliore etereo sotto i raggi della luna.',
    effect: 'Innesca l\'evoluzione di specie lunari (es. Clefairy, Jigglypuff, Nidorina, Nidorino). Monouso.',
    cost: '3.500 ₽'
  },
  {
    name: 'Sun Stone',
    italianName: 'Pietrasolare',
    aliases: ['pietrasolare'],
    category: 'Evoluzione',
    description: 'Pietra cremisi che risplende intensamente alla luce diretta del sole, tipica di deserti e pianure.',
    effect: 'Innesca l\'evoluzione di specie solari (es. Gloom, Sunkern, Cottonee). Monouso.',
    cost: '3.500 ₽'
  },
  {
    name: 'Shiny Stone',
    italianName: 'Pietrabrillo',
    aliases: ['pietrabrillo'],
    category: 'Evoluzione',
    description: 'Gemma dalla superficie levigata in cui sembra danzare una sfera di luce pura; considerata portafortuna.',
    effect: 'Innesca l\'evoluzione di specie specifiche (es. Togetic, Roselia, Minccino). Monouso.',
    cost: '10.000 ₽'
  },
  {
    name: 'Dusk Stone',
    italianName: 'Pietranera',
    aliases: ['pietranera'],
    category: 'Evoluzione',
    description: 'Pietra oscura che sembra assorbire la luce circostante come un piccolo varco d\'ombra.',
    effect: 'Innesca l\'evoluzione di specie ombrose (es. Murkrow, Misdreavus, Lampent). Monouso.',
    cost: '10.000 ₽'
  },
  {
    name: 'Dawn Stone',
    italianName: 'Pietralbore',
    aliases: ['pietralbore'],
    category: 'Evoluzione',
    description: 'Pietra cerulea che sprigiona un bagliore accecante per un breve istante all\'alba.',
    effect: 'Innesca l\'evoluzione di specie specifiche (Kirlia maschio, Snorunt femmina). Monouso.',
    cost: '10.000 ₽'
  },
  {
    name: 'Ice Stone',
    italianName: 'Pietragelo',
    aliases: ['pietragelo'],
    category: 'Evoluzione',
    description: 'Frammento cristallino perennemente gelido che non si scioglie mai, reperibile nelle regioni artiche.',
    effect: 'Innesca l\'evoluzione di specie glaciali (es. Alolan Vulpix, Alolan Sandshrew, Eevee, Darumaka). Monouso.',
    cost: '10.000 ₽'
  },
  {
    name: 'Oval Stone',
    italianName: 'Pietraovale',
    aliases: ['pietraovale'],
    category: 'Evoluzione',
    description: 'Pietra bianca perfettamente levigata a forma di uovo, prediletta da Happiny.',
    effect: 'Permette l\'evoluzione di Happiny in Chansey se tenuta.',
    cost: 'Non in vendita'
  },
  {
    name: 'Everstone',
    italianName: 'Pietrastante',
    aliases: ['pietrastante'],
    category: 'Evoluzione',
    description: 'Pietra opaca che stabilizza i geni evolutivi del Pokémon che la stringe.',
    effect: 'Impedisce l\'evoluzione del portatore finché viene tenuta.',
    cost: 'Non in vendita'
  },
  {
    name: 'Up-Grade',
    italianName: 'Upgrade',
    aliases: ['upgrade', 'up grade'],
    category: 'Evoluzione',
    description: 'Modulo trasparente Silph Co. contenente pacchetti software di aggiornamento digitale.',
    effect: 'Permette l\'evoluzione di Porygon in Porygon2.',
    cost: 'Non in vendita'
  },
  {
    name: 'Dubious Disc',
    italianName: 'Discodubbio',
    aliases: ['discodubbio'],
    category: 'Evoluzione',
    description: 'Supporto ottico non autorizzato contenente codice sperimentale instabile.',
    effect: 'Permette l\'evoluzione di Porygon2 in Porygon-Z.',
    cost: 'Non in vendita'
  },
  {
    name: 'Electirizer',
    italianName: 'Elettrotore',
    aliases: ['elettrotore'],
    category: 'Evoluzione',
    description: 'Accumulatore ad alta tensione carico di energia elettrostatica.',
    effect: 'Permette l\'evoluzione di Electabuzz in Electivire.',
    cost: 'Non in vendita'
  },
  {
    name: 'Magmarizer',
    italianName: 'Magmatore',
    aliases: ['magmatore'],
    category: 'Evoluzione',
    description: 'Contenitore termico sigillato che sprigiona calore magmatico costante.',
    effect: 'Permette l\'evoluzione di Magmar in Magmortar.',
    cost: 'Non in vendita'
  },
  {
    name: 'Dragon Scale',
    italianName: 'Squamadrago',
    aliases: ['squamadrago'],
    category: 'Evoluzione',
    description: 'Scaglia durissima e lucente appartenuta a un Pokémon Drago.',
    effect: 'Permette l\'evoluzione di Seadra in Kingdra.',
    cost: 'Non in vendita'
  },
  {
    name: 'Protector',
    italianName: 'Copertura',
    aliases: ['copertura'],
    category: 'Evoluzione',
    description: 'Corazza protettiva pesante ma molto resistente.',
    effect: 'Permette l\'evoluzione di Rhydon in Rhyperior.',
    cost: 'Non in vendita'
  },
  {
    name: 'Reaper Cloth',
    italianName: 'Terrorpanno',
    aliases: ['terrorpanno'],
    category: 'Evoluzione',
    description: 'Drappo consunto intriso di inquietante energia spettrale.',
    effect: 'Permette l\'evoluzione di Dusclops in Dusknoir.',
    cost: 'Non in vendita'
  },
  {
    name: 'Prism Scale',
    italianName: 'Squamabella',
    aliases: ['squamabella'],
    category: 'Evoluzione',
    description: 'Scaglia iridescente capace di riflettere la luce nei colori dell\'arcobaleno.',
    effect: 'Permette l\'evoluzione di Feebas in Milotic.',
    cost: 'Non in vendita'
  },
  {
    name: 'Deep Sea Tooth',
    italianName: 'Denteabissi',
    aliases: ['denteabissi'],
    category: 'Evoluzione',
    description: 'Zanna aguzza degli abissi che emana un debole bagliore argentino.',
    effect: 'Permette l\'evoluzione di Clamperl in Huntail e potenzia le mosse Speciali di Clamperl.',
    cost: 'Non in vendita'
  },
  {
    name: 'Deep Sea Scale',
    italianName: 'Squamaabissi',
    aliases: ['squamaabissi'],
    category: 'Evoluzione',
    description: 'Scaglia marina rosea proveniente dalle fosse oceaniche.',
    effect: 'Permette l\'evoluzione di Clamperl in Gorebyss e potenzia la Difesa Speciale di Clamperl.',
    cost: 'Non in vendita'
  },
  {
    name: 'Whipped Dream',
    italianName: 'Dolcespuma',
    aliases: ['dolcespuma'],
    category: 'Evoluzione',
    description: 'Dolce nuvola di panna montata dall\'aroma delizioso.',
    effect: 'Permette l\'evoluzione di Swirlix in Slurpuff.',
    cost: 'Non in vendita'
  },
  {
    name: 'Sachet',
    italianName: 'Bustina Aromi',
    aliases: ['bustinaaromi'],
    category: 'Evoluzione',
    description: 'Sacchetto profumato riempito con erbe e fiori rari.',
    effect: 'Permette l\'evoluzione di Spritzee in Aromatisse.',
    cost: 'Non in vendita'
  },

  // =========================================================================
  // STRUMENTI TENUTI DA LOTTA (Pokérole Battle Items)
  // =========================================================================
  {
    name: 'Air Balloon',
    italianName: 'Palloncino',
    aliases: ['palloncino'],
    category: 'Strumento Lotta',
    description: 'Palloncino leggero gonfiato ad elio speciale che mantiene il portatore sollevato da terra.',
    effect: 'Conferisce immunità alle mosse di tipo Terra. È fragile: scoppia non appena il portatore subisce danno.',
    cost: 'Non in vendita'
  },
  {
    name: 'Amulet Coin',
    italianName: 'Monetamuleto',
    aliases: ['monetamuleto'],
    category: 'Strumento Lotta',
    description: 'Antica moneta dorata portafortuna spesso incastonata come talismano.',
    effect: 'Raddoppia il premio in denaro ottenuto vincendo gli scontri.',
    cost: 'Non in vendita'
  },
  {
    name: 'Bright Powder',
    italianName: 'Polverelucente',
    aliases: ['polverelucente'],
    category: 'Strumento Lotta',
    description: 'Polvere scintillante che rifrange la luce accecando lievemente lo sguardo degli avversari.',
    effect: 'Aggiunge "Low Accuracy 1" (penalità di precisione) a tutte le mosse dirette contro il portatore.',
    cost: 'Non in vendita'
  },
  {
    name: 'Choice Band',
    italianName: 'Bendascelta',
    aliases: ['bendascelta'],
    category: 'Strumento Lotta',
    description: 'Fascia disciplinare da combattimento che concentra tutta la potenza su una tecnica fisica prescelta.',
    effect: 'Scegli 1 mossa Fisica: la sua Potenza aumenta di +3. Tutte le altre mosse subiscono -3 alla Potenza.',
    cost: 'Non in vendita'
  },
  {
    name: 'Choice Specs',
    italianName: 'Lentiscelta',
    aliases: ['lentiscelta'],
    category: 'Strumento Lotta',
    description: 'Occhiali da battaglia focalizzanti che amplificano un singolo canale d\'attacco speciale.',
    effect: 'Scegli 1 mossa Speciale: la sua Potenza aumenta di +3. Tutte le altre mosse subiscono -3 alla Potenza.',
    cost: 'Non in vendita'
  },
  {
    name: 'Choice Scarf',
    italianName: 'Stolascelta',
    aliases: ['stolascelta'],
    category: 'Strumento Lotta',
    description: 'Sciarpa leggerissima che accelera i riflessi permettendo reazioni fulminee in battaglia.',
    effect: 'Aumenta l\'Iniziativa di +3. Scegli 1 mossa che ottiene l\'effetto Reaction 5; tutte le altre subiscono -3 alla Potenza.',
    cost: 'Non in vendita'
  },
  {
    name: 'Clear Amulet',
    italianName: 'Amuleto Chiaro',
    aliases: ['amuleto chiaro', 'amuletochiaro'],
    category: 'Strumento Lotta',
    description: 'Ciondolo trasparente incantato che protegge da indebolimenti e maledizioni altrui.',
    effect: 'Gli Attributi e i Tratti del portatore non possono essere ridotti da altri Pokémon.',
    cost: 'Non in vendita'
  },
  {
    name: 'Destiny Knot',
    italianName: 'Destincomune',
    aliases: ['destincomune'],
    category: 'Strumento Lotta',
    description: 'Sottile filo rosso del destino che intreccia indissolubilmente le emozioni di chi lo tocca.',
    effect: 'Se il portatore subisce l\'Infatuazione, anche il Pokémon avversario si infatua a sua volta.',
    cost: 'Non in vendita'
  },
  {
    name: 'Eject Button',
    italianName: 'Pulsantefuga',
    aliases: ['pulsante fuga', 'pulsantefuga'],
    category: 'Strumento Lotta',
    description: 'Un invitante e grande pulsante rosso d\'emergenza — da non premere con leggerezza!',
    effect: 'Dopo aver subito danno, attiva l\'effetto Switcher per il portatore (sostituzione immediata). Massimo 1 volta per Round.',
    cost: 'Non in vendita'
  },
  {
    name: 'Eviolite',
    italianName: 'Evolcondensa',
    aliases: ['evolcondensa'],
    category: 'Strumento Lotta',
    description: 'Minerale misterioso che reagisce al potenziale evolutivo latente di Pokémon ancora giovani.',
    effect: 'Aumenta di +1 Difesa e Difesa Speciale se tenuto da un Pokémon al 1° o 2° stadio in grado di evolversi.',
    cost: 'Non in vendita'
  },
  {
    name: 'Expert Belt',
    italianName: 'Cintura Esperta',
    aliases: ['cintura esperta', 'cinturaesperta'],
    category: 'Strumento Lotta',
    description: 'Cintura da maestro marziale consumata dall\'addestramento, simbolo di precisione letale.',
    effect: 'Le mosse Super-Efficaci usate dal portatore infliggono 1 Danno extra.',
    cost: 'Non in vendita'
  },
  {
    name: 'Flame Orb',
    italianName: 'Fiammasfera',
    aliases: ['fiammasfera'],
    category: 'Strumento Lotta',
    description: 'Sfera magica incandescente che emana piccole lingue di fuoco. Tenere lontano da bambini e Pokémon!',
    effect: 'Appena entra in campo, il portatore subisce una Scottatura di 1° grado (1st degree Burn).',
    cost: 'Non in vendita'
  },
  {
    name: 'Toxic Orb',
    italianName: 'Tossicsfera',
    aliases: ['tossicsfera'],
    category: 'Strumento Lotta',
    description: 'Sfera alchemica che trasuda veleno denso. Avvertenza: maneggiare con estrema cautela!',
    effect: 'Appena entra in campo, il portatore viene Avvelenato (Poisoned).',
    cost: 'Non in vendita'
  },
  {
    name: 'Focus Sash',
    italianName: 'Focalnastro',
    aliases: ['focalnastro'],
    category: 'Strumento Lotta',
    description: 'Fascia da combattimento intessuta con fibre elastiche che sostiene la determinazione estrema.',
    effect: 'La prima volta che il portatore andrebbe Esausto per i danni di una mossa, rimane invece con 1 HP.',
    cost: 'Non in vendita'
  },
  {
    name: 'Focus Band',
    italianName: 'Bandana',
    aliases: ['bandana', 'bandana riflesso'],
    category: 'Strumento Lotta',
    description: 'Fascia marziale da fronte che aiuta a stringere i denti nei momenti critici.',
    effect: 'Offre la possibilità di resistere con 1 HP a un colpo che manderebbe Esausto (a seconda del tiro fortuna/Master).',
    cost: 'Non in vendita'
  },
  {
    name: 'Heavy-Duty Boots',
    italianName: 'Scarponi Robusti',
    aliases: ['scarponi robusti', 'stivali pesanti'],
    category: 'Strumento Lotta',
    description: 'Robustissimi scarponi rinforzati con piastre metalliche adatti a qualsiasi trappola sul terreno.',
    effect: 'Il portatore è immune alle Entry Hazards (trappole sul campo come Punte o Levitoroccia).',
    cost: 'Non in vendita'
  },
  {
    name: 'Iron Ball',
    italianName: 'Ferropalla',
    aliases: ['ferropalla'],
    category: 'Strumento Lotta',
    description: 'Pesante sfera di ferro incatenata che appesantisce e inchioda al suolo chi la trasporta.',
    effect: 'Riduce la Destrezza (Dexterity) del portatore di 1 e rimuove l\'eventuale immunità al tipo Terra.',
    cost: 'Non in vendita'
  },
  {
    name: "King's Rock",
    italianName: 'Roccia di Re',
    aliases: ['roccia di re', 'rocciadire', 'kings rock'],
    category: 'Strumento Lotta',
    description: 'Roccia naturale a forma di corona regale capace di innescare l\'evoluzione di alcune specie.',
    effect: 'Aggiunge 1 Chance Die per far Tentennare (Flinch) su tutte le mosse Speciali. Usata per evolvere Poliwhirl e Slowpoke.',
    cost: 'Non in vendita'
  },
  {
    name: 'Leek',
    italianName: 'Porro',
    aliases: ['porro', 'stick', 'gambo'],
    category: 'Strumento Lotta',
    description: 'Un fresco gambo di porro molto apprezzato e brandito con maestria dai Farfetch\'d.',
    effect: 'Conferisce l\'effetto High Critical a tutte le mosse Fisiche e Speciali di Farfetch\'d.',
    cost: 'Non in vendita'
  },
  {
    name: 'Leftovers',
    italianName: 'Avanzi',
    aliases: ['avanzi'],
    category: 'Strumento Lotta',
    description: 'Avanzi di un pasto saporito da sgranocchiare nei momenti di pausa — non si spreca mai il cibo!',
    effect: 'Cura 1 Danno (HP) alla fine di ogni Round. Si consuma dopo aver curato 3 Danni complessivi.',
    cost: 'Non in vendita'
  },
  {
    name: 'Life Orb',
    italianName: 'Assorbisfera',
    aliases: ['assorbisfera'],
    category: 'Strumento Lotta',
    description: 'Sfera maledetta che promette potenza travolgente in cambio dell\'energia vitale del portatore.',
    effect: 'Aggiunge +2 dadi extra alla riserva Danni di mosse Fisiche e Speciali, ma applica l\'effetto Recoil (contraccolpo).',
    cost: 'Non in vendita'
  },
  {
    name: 'Light Ball',
    italianName: 'Elettropalla',
    aliases: ['elettropalla'],
    category: 'Strumento Lotta',
    description: 'Sfera luminosa pervasa da corrente elettrica purissima, amatissima dai Pikachu.',
    effect: 'Se tenuta da Pikachu, aumenta di +1 gli Attributi Forza (Strength) e Speciale (Special).',
    cost: 'Non in vendita'
  },
  {
    name: 'Loaded Dice',
    italianName: 'Dado Truccato',
    aliases: ['dado truccato', 'dadi truccati'],
    category: 'Strumento Lotta',
    description: 'Dadi bilanciati ad arte per dare una spintarella alla Dea Bendata nei momenti decisivi.',
    effect: 'Le mosse con effetti a probabilità ottengono +2 Chance Dice extra su ciascun effetto.',
    cost: 'Non in vendita'
  },
  {
    name: 'Lucky Egg',
    italianName: 'Fortunuovo',
    aliases: ['fortunuovo'],
    category: 'Strumento Lotta',
    description: 'Uovo delicato e rarissimo portatore di grande fortuna e crescita accelerata.',
    effect: 'Ogni vittoria ottenuta in combattimento dal portatore conta come due vittorie ai fini della progressione.',
    cost: 'Non in vendita'
  },
  {
    name: 'Lucky Punch',
    italianName: 'Fortupugno',
    aliases: ['fortupugno'],
    category: 'Strumento Lotta',
    description: 'Guantoni da boxe imbottiti su misura per i Chansey combattivi.',
    effect: 'Se tenuti da Chansey, aumentano la Forza di +2 e conferiscono High Critical a tutte le mosse Fisiche.',
    cost: 'Non in vendita'
  },
  {
    name: 'Metronome',
    italianName: 'Metronomo',
    aliases: ['metronomo'],
    category: 'Strumento Lotta',
    description: 'Strumento ritmico tascabile per tenere il tempo impeccabile nelle sequenze d\'attacco.',
    effect: 'Aggiunge +1 dado extra alla riserva Danni delle azioni Double, Triple e Successive Actions.',
    cost: 'Non in vendita'
  },
  {
    name: 'Power Herb',
    italianName: 'Vigorerba',
    aliases: ['vigorerba'],
    category: 'Strumento Lotta',
    description: 'Erba infusa di intensa energia scarlatta che carica all\'istante l\'organismo.',
    effect: 'Elimina il turno di carica dalle mosse con Charge Move. Monouso.',
    cost: 'Non in vendita'
  },
  {
    name: 'Power Increasers',
    italianName: 'Pesi Allenamento',
    aliases: ['power bracer', 'pesi allenamento'],
    category: 'Strumento Lotta',
    description: 'Equipaggiamento zavorrato da allenamento intensivo progettato per spingere i propri limiti.',
    effect: 'Riduce la Destrezza (Dexterity) di 1, ma conferisce +2 a un altro Attributo o Tratto a scelta.',
    cost: 'Non in vendita'
  },
  {
    name: 'Protective Pads',
    italianName: 'Smorzacolpi',
    aliases: ['imbottitura', 'smorzacolpi', 'protezioni'],
    category: 'Strumento Lotta',
    description: 'Imbottiture protettive su arti e zampe per evitare il contatto diretto in mischia.',
    effect: 'Mosse e Abilità che si attivano su attacchi Fisici non a distanza (contatto) non si innescano contro il portatore.',
    cost: 'Non in vendita'
  },
  {
    name: 'Quick Claw',
    italianName: 'Rapidartigli',
    aliases: ['rapidartigli'],
    category: 'Strumento Lotta',
    description: 'Artigli affilati e leggerissimi che rendono impazienti di scattare per primi nell\'arena.',
    effect: 'Aumenta di +2 il tiro di Iniziativa del portatore.',
    cost: 'Non in vendita'
  },
  {
    name: 'Razor Claw',
    italianName: 'Affilartigli',
    aliases: ['affilartigli'],
    category: 'Strumento Lotta',
    description: 'Artiglio letale dal taglio netto capace anche di stimolare l\'evoluzione di alcune specie.',
    effect: 'Tutte le mosse Fisiche e Speciali ottengono l\'effetto High Critical. Fa evolvere Sneasel.',
    cost: 'Non in vendita'
  },
  {
    name: 'Razor Fang',
    italianName: 'Affilodente',
    aliases: ['affilodente'],
    category: 'Strumento Lotta',
    description: 'Zanna seghettata affilatissima legata all\'evoluzione di specifiche specie notturne.',
    effect: 'Aggiunge +1 Chance Die per far Tentennare (Flinch) su tutte le mosse Fisiche. Fa evolvere Gligar.',
    cost: 'Non in vendita'
  },
  {
    name: 'Red Card',
    italianName: 'Cartellino Rosso',
    aliases: ['cartellino rosso', 'cartellinorosso'],
    category: 'Strumento Lotta',
    description: 'Cartellino disciplinare pronto a mandare immediatamente in panchina qualsiasi attaccante troppo irruento!',
    effect: 'Dopo aver subito danno, attiva l\'effetto Switcher forzato sull\'avversario (1 volta per Round).',
    cost: 'Non in vendita'
  },
  {
    name: 'Ring Target',
    italianName: 'Facilsaglio',
    aliases: ['facilsaglio', 'bersaglio'],
    category: 'Strumento Lotta',
    description: 'Bersaglio vistoso che rende impossibile evitare qualsiasi tipologia di attacco nemico.',
    effect: 'Rimuove tutte le immunità ai tipi elementali possedute dal portatore.',
    cost: 'Non in vendita'
  },
  {
    name: 'Rocky Helmet',
    italianName: 'Bitorzolelmo',
    aliases: ['casco duro', 'bitorzolelmo', 'cascoduro'],
    category: 'Strumento Lotta',
    description: 'Elmo corazzato irto di punte rocciose perché la miglior difesa spesso è un contrattacco immediato.',
    effect: 'Infligge 1 Danno automatico all\'avversario che colpisce il portatore con una mossa Fisica a contatto.',
    cost: 'Non in vendita'
  },
  {
    name: 'Safety Goggles',
    italianName: 'Visieraprotettiva',
    aliases: ['occhiali protettivi', 'visieraprotettiva'],
    category: 'Strumento Lotta',
    description: 'Occhiali ermetici anti-allergia perfetti contro tempeste di polveri e spore in battaglia.',
    effect: 'Rende il portatore immune agli effetti secondari di mosse contenenti "Spore", "Powder" o "Pollen".',
    cost: 'Non in vendita'
  },
  {
    name: 'Sticky Barb',
    italianName: 'Viscospina',
    aliases: ['viscospina', 'palla appiccicosa'],
    category: 'Strumento Lotta',
    description: 'Spina appiccicosa e pungente che si aggancia tenacemente a chi la sfiora.',
    effect: 'Infligge 1 Danno al portatore alla fine del Round. Se colpito da una mossa Fisica a contatto, si trasferisce all\'attaccante.',
    cost: 'Non in vendita'
  },
  {
    name: 'Thick Club',
    italianName: 'Ossospesso',
    aliases: ['ossospesso'],
    category: 'Strumento Lotta',
    description: 'Robusta clava di osso essiccato prediletta da Cubone e Marowak fin dalla nascita.',
    effect: 'Se tenuto da Cubone o Marowak, aumenta la loro Forza (Strength) di +2.',
    cost: 'Non in vendita'
  },
  {
    name: 'Throat Spray',
    italianName: 'Golaspray',
    aliases: ['golaspray'],
    category: 'Strumento Lotta',
    description: 'Spray lenitivo che rilassa e potenzia le corde vocali prima degli acuti più intensi.',
    effect: 'Aumenta lo Speciale (Special) di +1 dopo aver utilizzato una mossa basata sul suono (Sound-Based).',
    cost: 'Non in vendita'
  },
  {
    name: 'Umbrella',
    italianName: 'Ombrello',
    aliases: ['ombrello', 'utility umbrella'],
    category: 'Strumento Lotta',
    description: 'Comodo ombrello protettivo per affrontare con stile sole cocente, acquazzoni o grandine.',
    effect: 'Il portatore ignora gli effetti meteorologici di Sole (Sunny), Pioggia (Rain) e Grandine (Hail).',
    cost: 'Non in vendita'
  },
  {
    name: 'Weakness Policy',
    italianName: 'Vulneropolizza',
    aliases: ['vulneropolizza'],
    category: 'Strumento Lotta',
    description: 'Speciale polizza compensativa che trasforma un colpo critico alle difese in furia offensiva.',
    effect: 'Aumenta Forza (Strength) e Speciale (Special) di +1 dopo aver subito una mossa Super-Efficace.',
    cost: 'Non in vendita'
  },
  {
    name: 'White Herb',
    italianName: 'Erbachiara',
    aliases: ['erbachiara', 'white herbs'],
    category: 'Strumento Lotta',
    description: 'Erba infusa di pura energia bianca che riporta l\'organismo al suo equilibrio naturale.',
    effect: 'Ripristina istantaneamente qualsiasi Attributo o Tratto abbassato. Monouso.',
    cost: 'Non in vendita'
  },
  {
    name: 'Wide Lens',
    italianName: 'Grandelente',
    aliases: ['grandelente'],
    category: 'Strumento Lotta',
    description: 'Lenti di precisione grandangolari che migliorano la messa a fuoco sui bersagli mobili.',
    effect: 'Aggiunge +2 dadi al tiro di Precisione (Accuracy Roll) di tutte le mosse del portatore.',
    cost: 'Non in vendita'
  },
  {
    name: 'Zoom Lens',
    italianName: 'Zoomlente',
    aliases: ['zoomlente'],
    category: 'Strumento Lotta',
    description: 'Ottica telescopica per dire addio alla miopia durante le manovre d\'attacco più delicate.',
    effect: 'Riduce fino a 2 punti la penalità Low Accuracy delle mosse (es. Low Accuracy 5 diventa 3).',
    cost: 'Non in vendita'
  },
  {
    name: 'Scope Lens',
    italianName: 'Mirino',
    aliases: ['mirino'],
    category: 'Strumento Lotta',
    description: 'Lente ottica tattica che evidenzia i punti vulnerabili nelle difese nemiche.',
    effect: 'Aumenta la probabilità di infliggere Colpi Critici con le proprie mosse.',
    cost: 'Non in vendita'
  },
  {
    name: 'Assault Vest',
    italianName: 'Corpetto Assalto',
    aliases: ['corpetto assalto'],
    category: 'Strumento Lotta',
    description: 'Giubbotto tattico rinforzato che schermi contro gli attacchi energetici.',
    effect: 'Aumenta la Difesa Speciale, ma impedisce l\'utilizzo di mosse di Supporto/Stato.',
    cost: 'Non in vendita'
  },
  {
    name: 'Smoke Ball',
    italianName: 'Pallafumo',
    aliases: ['pallafumo', 'fumopalla'],
    category: 'Strumento Lotta',
    description: 'Capsula fumogena da tenere per svignarsela rapidamente dai Pokémon selvatici.',
    effect: 'Consente di fuggire con successo dagli incontri selvatici senza tiro di Fuga.',
    cost: 'Non in vendita'
  },
  {
    name: 'Mental Herb',
    italianName: 'Erbamesta',
    aliases: ['erbamesta'],
    category: 'Strumento Lotta',
    description: 'Erba aromatica distensiva che libera la mente da provocazioni o blocchi mentali.',
    effect: 'Annulla effetti di blocco mentale come Provocazione, Ripeti o Infatuazione. Monouso.',
    cost: 'Non in vendita'
  },
  {
    name: 'Light Clay',
    italianName: 'Cretaluce',
    aliases: ['cretaluce'],
    category: 'Strumento Lotta',
    description: 'Argilla luminescente che prolunga la durata delle barriere protettive create sul campo.',
    effect: 'Estende la durata delle mosse barriera come Riflesso e Schermoluce.',
    cost: 'Non in vendita'
  },
  {
    name: 'Shell Bell',
    italianName: 'Conchinella',
    aliases: ['conchiglia', 'conchinella'],
    category: 'Strumento Lotta',
    description: 'Campanella ricavata da una conchiglia che suona una nota rinvigorente a ogni colpo riuscito.',
    effect: 'Quando il portatore infligge danni, può recuperare una piccola quota di HP.',
    cost: 'Non in vendita'
  },
  {
    name: 'Soothe Bell',
    italianName: 'Calmanella',
    aliases: ['calmanella'],
    category: 'Strumento Lotta',
    description: 'Campanella dal tintinnio dolce e rilassante che calma e avvicina il Pokémon all\'allenatore.',
    effect: 'Accelera la crescita di Felicità e Affetto (utile anche per evoluzioni per felicità).',
    cost: 'Non in vendita'
  },
  {
    name: 'Exp. Share',
    italianName: 'Condividi Esp.',
    aliases: ['condividi esp', 'condividiesp', 'exp share'],
    category: 'Strumento Lotta',
    description: 'Dispositivo elettronico da tenere nello zaino o addosso al Pokémon per condividere i progressi d\'allenamento.',
    effect: 'Consente ai compagni designati di ottenere esperienza/progresso anche senza scendere direttamente in campo.',
    cost: 'Non in vendita'
  },
  {
    name: 'Heat Rock',
    italianName: 'Rocciacalda',
    aliases: ['rocciacalda'],
    category: 'Strumento Lotta',
    description: 'Roccia vulcanica che irradia calore costante mantenendo il clima torrido.',
    effect: 'Prolunga la durata del meteo Soleggiato (Sunny) evocato dal portatore.',
    cost: 'Non in vendita'
  },
  {
    name: 'Damp Rock',
    italianName: 'Rocciaumida',
    aliases: ['rocciaumida', 'focalroccia'],
    category: 'Strumento Lotta',
    description: 'Roccia porosa costantemente imperlata d\'acqua che alimenta le nubi di pioggia.',
    effect: 'Prolunga la durata del meteo Piovoso (Rain) evocato dal portatore.',
    cost: 'Non in vendita'
  },
  {
    name: 'Smooth Rock',
    italianName: 'Roccialeggera',
    aliases: ['roccialeggera'],
    category: 'Strumento Lotta',
    description: 'Pietra levigata dai venti del deserto che alimenta le correnti sabbiose.',
    effect: 'Prolunga la durata della Tempesta di Sabbia evocata dal portatore.',
    cost: 'Non in vendita'
  },
  {
    name: 'Icy Rock',
    italianName: 'Rocciagelo',
    aliases: ['rocciagelo'],
    category: 'Strumento Lotta',
    description: 'Cristallo di ghiaccio perenne che abbassa la temperatura dell\'area circostante.',
    effect: 'Prolunga la durata di Grandine/Neve (Hail) evocata dal portatore.',
    cost: 'Non in vendita'
  },

  // =========================================================================
  // POTENZIAMENTO TIPO (Pokérole: +1 Extra die to Damage pool of [Type])
  // =========================================================================
  {
    name: 'Silk Scarf',
    italianName: 'Sciarpaseta',
    aliases: ['sciarpaseta'],
    category: 'Strumento Lotta',
    description: 'Sciarpa semplice ma raffinata ed elegante per esaltare le tecniche più classiche.',
    effect: 'Aggiunge +1 dado extra alla riserva Danni delle mosse di tipo Normale.',
    cost: 'Non in vendita'
  },
  {
    name: 'Charcoal',
    italianName: 'Carbonella',
    aliases: ['carbonella'],
    category: 'Strumento Lotta',
    description: 'Carbone vegetale speciale che mantiene viva e potente qualsiasi fiamma.',
    effect: 'Aggiunge +1 dado extra alla riserva Danni delle mosse di tipo Fuoco.',
    cost: 'Non in vendita'
  },
  {
    name: 'Mystic Water',
    italianName: 'Acquamagica',
    aliases: ['acquamagica', 'acquemagica'],
    category: 'Strumento Lotta',
    description: 'Goccia d\'acqua cristallina racchiusa in un amuleto che emana un bagliore misterioso.',
    effect: 'Aggiunge +1 dado extra alla riserva Danni delle mosse di tipo Acqua.',
    cost: 'Non in vendita'
  },
  {
    name: 'Miracle Seed',
    italianName: 'Miracolseme',
    aliases: ['miracolseme'],
    category: 'Strumento Lotta',
    description: 'Seme antico che si dice possa germogliare in un grande Albero della Vita.',
    effect: 'Aggiunge +1 dado extra alla riserva Danni delle mosse di tipo Erba.',
    cost: 'Non in vendita'
  },
  {
    name: 'Magnet',
    italianName: 'Calamita',
    aliases: ['calamita'],
    category: 'Strumento Lotta',
    description: 'Potente magnete naturale carico di campo elettromagnetico — come funzioneranno davvero?',
    effect: 'Aggiunge +1 dado extra alla riserva Danni delle mosse di tipo Elettro.',
    cost: 'Non in vendita'
  },
  {
    name: 'Never-Melt Ice',
    italianName: 'Gelomai',
    aliases: ['gelomai', 'never melt ice'],
    category: 'Strumento Lotta',
    description: 'Frammento incantato di ghiaccio purissimo che non si scioglie a nessuna temperatura.',
    effect: 'Aggiunge +1 dado extra alla riserva Danni delle mosse di tipo Ghiaccio.',
    cost: 'Non in vendita'
  },
  {
    name: 'Black Belt',
    italianName: 'Cinturanera',
    aliases: ['cinturanera'],
    category: 'Strumento Lotta',
    description: 'Emblema di un artista marziale esperto e disciplinato.',
    effect: 'Aggiunge +1 dado extra alla riserva Danni delle mosse di tipo Lotta.',
    cost: 'Non in vendita'
  },
  {
    name: 'Poison Barb',
    italianName: 'Velenospina',
    aliases: ['velenospina'],
    category: 'Strumento Lotta',
    description: 'Aculeo intriso di tossine concentrate per assicurare la massima penetrazione.',
    effect: 'Aggiunge +1 dado extra alla riserva Danni delle mosse di tipo Veleno.',
    cost: 'Non in vendita'
  },
  {
    name: 'Soft Sand',
    italianName: 'Sabbiasoffice',
    aliases: ['sabbiasoffice'],
    category: 'Strumento Lotta',
    description: 'Sabbia finissima e soffice al tatto proveniente da dune antiche.',
    effect: 'Aggiunge +1 dado extra alla riserva Danni delle mosse di tipo Terra.',
    cost: 'Non in vendita'
  },
  {
    name: 'Sharp Beak',
    italianName: 'Beccoaffilato',
    aliases: ['beccoaffilato'],
    category: 'Strumento Lotta',
    description: 'Rivestimento metallico affilato pensato per rinforzare becchi e picchiate aeree.',
    effect: 'Aggiunge +1 dado extra alla riserva Danni delle mosse di tipo Volante.',
    cost: 'Non in vendita'
  },
  {
    name: 'Twisted Spoon',
    italianName: 'Cucchiaiotorto',
    aliases: ['cucchiaiotorto'],
    category: 'Strumento Lotta',
    description: 'Cucchiaino piegato usato come esercizio per focalizzare i poteri mentali.',
    effect: 'Aggiunge +1 dado extra alla riserva Danni delle mosse di tipo Psico.',
    cost: 'Non in vendita'
  },
  {
    name: 'Silver Powder',
    italianName: 'Polverargento',
    aliases: ['polverargento'],
    category: 'Strumento Lotta',
    description: 'Polvere argentea sottile e irritante raccolta dalle squame dei Coleotteri.',
    effect: 'Aggiunge +1 dado extra alla riserva Danni delle mosse di tipo Coleottero.',
    cost: 'Non in vendita'
  },
  {
    name: 'Hard Stone',
    italianName: 'Pietradura',
    aliases: ['pietradura'],
    category: 'Strumento Lotta',
    description: 'Buona vecchia pietra indistruttibile: nulla batte la solidità della roccia!',
    effect: 'Aggiunge +1 dado extra alla riserva Danni delle mosse di tipo Roccia.',
    cost: 'Non in vendita'
  },
  {
    name: 'Spell Tag',
    italianName: 'Spettrotarga',
    aliases: ['spettrotarga'],
    category: 'Strumento Lotta',
    description: 'Antico talismano di carta vergato con sigilli usati un tempo per contenere spiriti inquieti.',
    effect: 'Aggiunge +1 dado extra alla riserva Danni delle mosse di tipo Spettro.',
    cost: 'Non in vendita'
  },
  {
    name: 'Dragon Fang',
    italianName: 'Dentedidrago',
    aliases: ['dentedidrago'],
    category: 'Strumento Lotta',
    description: 'Zanna acuminata di un fiero drago che risveglia l\'energia draconica interiore.',
    effect: 'Aggiunge +1 dado extra alla riserva Danni delle mosse di tipo Drago.',
    cost: 'Non in vendita'
  },
  {
    name: 'Black Glasses',
    italianName: 'Occhialineri',
    aliases: ['occhialineri'],
    category: 'Strumento Lotta',
    description: 'Occhiali scuri dal taglio aggressivo — nessuna canaglia che si rispetti ne farebbe a meno.',
    effect: 'Aggiunge +1 dado extra alla riserva Danni delle mosse di tipo Buio.',
    cost: 'Non in vendita'
  },
  {
    name: 'Metal Coat',
    italianName: 'Metalcoperta',
    aliases: ['metalcoperta', 'metal coat'],
    category: 'Strumento Lotta',
    description: 'Pellicola metallica che riveste ogni superficie in cromo lucente; induce l\'evoluzione di Onix e Scyther.',
    effect: 'Aggiunge +1 dado extra alla riserva Danni delle mosse di tipo Acciaio. Evoluzione per Onix/Scyther.',
    cost: 'Non in vendita'
  },
  {
    name: 'Fairy Wings',
    italianName: 'Ali Fatate',
    aliases: ['ali fatate', 'alifatate', 'fairy feather'],
    category: 'Strumento Lotta',
    description: 'Ornamento leggero di piume incantate che evoca le foreste delle fate.',
    effect: 'Aggiunge +1 dado extra alla riserva Danni delle mosse di tipo Folletto.',
    cost: 'Non in vendita'
  },

  // =========================================================================
  // MACCHINE TECNICHE (TM & TR Pokérole)
  // =========================================================================
  {
    name: 'TM - Basic',
    italianName: 'MT - Base',
    aliases: ['tm basic', 'mt base'],
    category: 'Macchina Tecnica',
    description: 'Macchina Tecnica multi-uso contenente la guida digitale per insegnare una mossa base Fisica o Speciale a più Pokémon.',
    effect: 'Permette di insegnare una mossa Fisica o Speciale di livello Base a più Pokémon compatibili.',
    cost: '20.000 ₽'
  },
  {
    name: 'TM - High Power',
    italianName: 'MT - Alta Potenza',
    aliases: ['tm high power', 'mt alta potenza'],
    category: 'Macchina Tecnica',
    description: 'Macchina Tecnica avanzata con i dati tattici per apprendere una mossa offensiva ad alta potenza.',
    effect: 'Permette di insegnare una mossa Fisica o Speciale ad Alta Potenza a più Pokémon compatibili.',
    cost: '50.000 ₽'
  },
  {
    name: 'TM - Support',
    italianName: 'MT - Supporto',
    aliases: ['tm support', 'mt supporto'],
    category: 'Macchina Tecnica',
    description: 'Macchina Tecnica dedicata alle tecniche tattiche, barriere e manipolazioni di stato.',
    effect: 'Permette di insegnare una mossa di Supporto a più Pokémon compatibili.',
    cost: '15.000 ₽'
  },
  {
    name: 'TR - Basic',
    italianName: 'DT - Base',
    aliases: ['tr basic'],
    category: 'Macchina Tecnica',
    description: 'Disco Tecnico monouso per trasmettere rapidamente una mossa offensiva base a un singolo Pokémon.',
    effect: 'Insegna una mossa Fisica o Speciale di livello Base a un singolo Pokémon (monouso).',
    cost: '10.000 ₽'
  },
  {
    name: 'TR - High Power',
    italianName: 'DT - Alta Potenza',
    aliases: ['tr high power'],
    category: 'Macchina Tecnica',
    description: 'Disco Tecnico monouso contenente una tecnica offensiva devastante per un solo esemplare.',
    effect: 'Insegna una mossa Fisica o Speciale ad Alta Potenza a un singolo Pokémon (monouso).',
    cost: '25.000 ₽'
  },
  {
    name: 'TR - Support',
    italianName: 'DT - Supporto',
    aliases: ['tr support'],
    category: 'Macchina Tecnica',
    description: 'Disco Tecnico monouso progettato per apprendere una mossa di Supporto o di Stato.',
    effect: 'Insegna una mossa di Supporto a un singolo Pokémon (monouso).',
    cost: '5.000 ₽'
  },

  // =========================================================================
  // EQUIPAGGIAMENTO ALLENATORE, CAMPEGGIO & ESPLORAZIONE (Pokérole TrainerItems)
  // =========================================================================
  {
    name: 'Big Camping Tent',
    italianName: 'Tenda da Campeggio Grande',
    aliases: ['tenda grande', 'big camping tent'],
    category: 'Equipaggiamento',
    description: 'Ampia tenda da spedizione ideale per far riposare comodamente un intero gruppo, trattata contro i Pokémon selvatici.',
    effect: 'Riparo da campo per più persone; i materiali repellenti riducono il rischio di incontri notturni selvatici.',
    cost: '10.000 ₽'
  },
  {
    name: 'Small Camping Tent',
    italianName: 'Tenda da Campeggio Piccola',
    aliases: ['tenda piccola', 'small camping tent'],
    category: 'Equipaggiamento',
    description: 'Tenda leggera e confortevole per una o due persone, rivestita in tessuto repellente.',
    effect: 'Riparo da viaggio per 1-2 persone con protezione di base dai Pokémon selvatici durante il riposo.',
    cost: '2.500 ₽'
  },
  {
    name: 'Sleeping Bag',
    italianName: 'Sacco a Pelo',
    aliases: ['sacco a pelo', 'saccoapelo'],
    category: 'Equipaggiamento',
    description: 'Sacco a pelo termico e asciutto per bivacchi rapidi — magari dopo qualche notte farà venire mal di schiena.',
    effect: 'Permette di riposare al caldo e all\'asciutto all\'aperto durante le spedizioni.',
    cost: '1.000 ₽'
  },
  {
    name: 'Camping Stove & Cookware',
    italianName: 'Fornello e Pentole da Campeggio',
    aliases: ['fornello da campeggio', 'camping stove'],
    category: 'Equipaggiamento',
    description: 'Set di lusso con fornello portatile e stoviglie da cucina per preparare veri piatti gourmet ovunque.',
    effect: 'Consente di cucinare pasti completi e preparazioni nutrienti sul campo senza doversi accontentare di razioni secche.',
    cost: '10.000 ₽'
  },
  {
    name: 'Compass',
    italianName: 'Bussola',
    aliases: ['bussola'],
    category: 'Equipaggiamento',
    description: 'Affidabile bussola magnetica da orientamento. Avvertenza: tenere lontano da campi magnetici e Magnemite!',
    effect: 'Agevola l\'orientamento e le prove di Sopravvivenza/Navigazione in aree prive di segnale.',
    cost: '100 ₽'
  },
  {
    name: 'Regional Map',
    italianName: 'Mappa Regionale',
    aliases: ['mappa regionale', 'mappa citta', 'town map'],
    category: 'Equipaggiamento',
    description: 'Mappa dettagliata con percorsi, città, punti di ristoro e Centri Pokémon della regione.',
    effect: 'Permette di pianificare gli spostamenti tra città, percorsi ed edifici regionali.',
    cost: '150 ₽'
  },
  {
    name: 'Pokedex',
    italianName: 'Pokédex',
    aliases: ['pokédex'],
    category: 'Equipaggiamento',
    description: 'Enciclopedia digitale portatile con schede di base sulla fauna locale e spazio per annotare le proprie ricerche.',
    effect: 'Fornisce dati e statistiche sulle specie già registrate e consente di catalogare nuovi incontri.',
    cost: '5.000 ₽'
  },
  {
    name: 'Pokedex Upgrade',
    italianName: 'Aggiornamento Pokédex',
    aliases: ['aggiornamento pokedex'],
    category: 'Equipaggiamento',
    description: 'Modulo espansione per aggiornare l\'archivio del Pokédex alle specie di una nuova regione.',
    effect: 'Sblocca il database regionale aggiuntivo sul proprio Pokédex/PokéLar.',
    cost: '2.500 ₽'
  },
  {
    name: 'Mountain Bike',
    italianName: 'Mountain Bike',
    aliases: ['bicicletta', 'bici', 'bicycle'],
    category: 'Equipaggiamento',
    description: 'Robusta bicicletta fuoristrada adatta a sentieri sterrati e percorsi impervi.',
    effect: 'Permette di viaggiare a velocità raddoppiata anche su terreni sconnessi.',
    cost: '1.500 ₽'
  },
  {
    name: 'Fishing Rod',
    italianName: 'Canna da Pesca',
    aliases: ['canna da pesca', 'vecchia canna', 'buona canna', 'super canna'],
    category: 'Equipaggiamento',
    description: 'Canna da pesca leggera per insidiare Pokémon acquatici (ricordati l\'esca giusta o non abboccheranno!).',
    effect: 'Consente di pescare Pokémon d\'acqua in laghi, fiumi e tratti costieri.',
    cost: '300 ₽'
  },
  {
    name: 'Inflatable Boat',
    italianName: 'Gommone Gonfiabile',
    aliases: ['gommone'],
    category: 'Equipaggiamento',
    description: 'Piccolo gommone biposto utilizzabile a remi o trainato da un Pokémon acquatico.',
    effect: 'Permette a due persone di attraversare specchi d\'acqua e fiumi in sicurezza.',
    cost: '1.000 ₽'
  },
  {
    name: 'Saddle',
    italianName: 'Sella',
    aliases: ['sella'],
    category: 'Equipaggiamento',
    description: 'Comoda sella con cinghie regolabili per cavalcare in sicurezza un Pokémon abbastanza grande da portarti.',
    effect: 'Consente di cavalcare Pokémon idonei migliorando stabilità e controllo in sella.',
    cost: '500 ₽'
  },
  {
    name: 'Sled',
    italianName: 'Slitta',
    aliases: ['slitta'],
    category: 'Equipaggiamento',
    description: 'Slitta robusta da agganciare a un Pokémon grande o a una muta di piccoli compagni su neve, sabbia o superfici lisce.',
    effect: 'Consente il trasporto rapido di persone e carichi su terreni nevosi, sabbiosi o pianeggianti.',
    cost: '400 ₽'
  },
  {
    name: 'Hang Glider',
    italianName: 'Deltaplano',
    aliases: ['deltaplano'],
    category: 'Equipaggiamento',
    description: 'Ala leggera pieghevole per planare dalle alture sfruttando le correnti ascensionali.',
    effect: 'Consente di planare da dirupi o altezze con sicurezza (secondo prove di Destrezza/Atletica).',
    cost: '200 ₽'
  },
  {
    name: 'Pokémon Repel',
    italianName: 'Repellente Pokémon',
    aliases: ['repel', 'repellente', 'superrepellente', 'repellente max'],
    category: 'Equipaggiamento',
    description: 'Spray dall\'odore sgradevole per la fauna selvatica — ora in formula lavabile in lavatrice.',
    effect: 'Tiene lontani la maggior parte dei Pokémon selvatici per circa 8 ore (o fino a un giorno per la versione estesa).',
    cost: '350 ₽'
  },
  {
    name: 'Pepper Spray Can',
    italianName: 'Spray al Peperoncino',
    aliases: ['spray al peperoncino'],
    category: 'Equipaggiamento',
    description: 'Bomboletta urticante per difesa personale: spaventa i Pokémon piccoli ma rischia di far infuriare i più grossi!',
    effect: '5 utilizzi. Allontana Pokémon di piccola taglia, ma può provocare reazioni aggressive in esemplari potenti.',
    cost: '50 ₽'
  },
  {
    name: 'PokeDoll',
    italianName: 'Pokébambola',
    aliases: ['pokedolls', 'pokebambola', 'bambola'],
    category: 'Equipaggiamento',
    description: 'Manichino morbido a grandezza naturale usato come esca diversiva o oggetto da collezione.',
    effect: 'Permette di distrarre i Pokémon selvatici e fuggire istantaneamente da uno scontro.',
    cost: '1.000 ₽'
  },
  {
    name: 'Grooming Kit',
    italianName: 'Kit Toelettatura',
    aliases: ['kit toelettatura'],
    category: 'Equipaggiamento',
    description: 'Spazzole, lime, panni e oli per curare pelo arruffato, foglie secche, squame opache o corazze rocciose.',
    effect: 'Migliora l\'aspetto, il morale e i punteggi di Bellezza/Felicità del Pokémon.',
    cost: '100 ₽'
  },
  {
    name: 'Piece of Accessory',
    italianName: 'Accessorio per Pokémon',
    aliases: ['accessorio', 'fascia', 'fiocco'],
    category: 'Equipaggiamento',
    description: 'Nastri, cappellini, collari e piccoli ornamenti per rendere unico il proprio compagno di viaggio.',
    effect: 'Bonus estetico e narrativo per gare di stile, concorsi o affiatamento.',
    cost: '400 ₽'
  },
  {
    name: 'Pokemon Costume',
    italianName: 'Costume per Pokémon',
    aliases: ['costume pokemon'],
    category: 'Equipaggiamento',
    description: 'Abito sartoriale elegante o tematico su misura per far risplendere il Pokémon nelle occasioni speciali.',
    effect: 'Aumenta il gradimento/Felicità del Pokémon e offre vantaggi scenici in gare ed esibizioni.',
    cost: '3.500 ₽'
  },
  {
    name: 'Meal Rations',
    italianName: 'Razioni da Viaggio',
    aliases: ['canned meal', 'razioni', 'cibo in scatola'],
    category: 'Equipaggiamento',
    description: 'Pasto pratico da spedizione senza troppi fronzoli per non restare mai a stomaco vuoto.',
    effect: 'Una razione copre il fabbisogno alimentare giornaliero durante il viaggio.',
    cost: '75 ₽'
  },
  {
    name: 'Dry Food',
    italianName: 'Cibo Secco Pokémon',
    aliases: ['pokemon dry food pack', 'cibo secco'],
    category: 'Equipaggiamento',
    description: 'Crocchette secche nutrienti e bilanciate per nutrire quotidianamente i Pokémon della squadra.',
    effect: 'Porzione giornaliera standard di nutrimento per un Pokémon.',
    cost: '10 ₽'
  },
  {
    name: 'Gourmet Food',
    italianName: 'Cibo Gourmet',
    aliases: ['gourmet food can', 'cibo gourmet'],
    category: 'Equipaggiamento',
    description: 'Pietanza prelibata preparata con ingredienti di prima scelta, irresistibile per qualsiasi specie.',
    effect: 'Se somministrato regolarmente, accelera sensibilmente l\'aumento della Felicità (Happiness) del Pokémon.',
    cost: '1.500 ₽'
  },
  {
    name: 'High-Performance Food',
    italianName: 'Cibo ad Alte Prestazioni',
    aliases: ['high performance food sack'],
    category: 'Equipaggiamento',
    description: 'Mangime iperproteico studiato appositamente per Pokémon atleti e sessioni intensive.',
    effect: 'Aggiunge +2 dadi (+1 dado per la variante Sack) al prossimo tiro di Allenamento (Training Roll) del Pokémon.',
    cost: '200 ₽'
  },
  {
    name: 'Energy Drinks',
    italianName: 'Bevande Energetiche',
    aliases: ['energy drink', 'bevanda energetica'],
    category: 'Equipaggiamento',
    description: 'Bombolette isotoniche pensate per dare carica e prontezza durante lunghe traversate.',
    effect: 'Aiuta allenatore o Pokémon a combattere la fatica fuori dal combattimento.',
    cost: '300 ₽'
  },
  {
    name: 'Smoke Bomb',
    italianName: 'Bomba Fumogena',
    aliases: ['bomba fumogena'],
    category: 'Equipaggiamento',
    description: 'Ordigno tattico non letale che sprigiona una densa cortina fumogena istantanea.',
    effect: 'Oscura la visuale nell\'area favorendo la fuga o azioni furtive.',
    cost: 'Non in vendita'
  },
  {
    name: 'Escape Rope',
    italianName: 'Corda di Fuga',
    aliases: ['corda di fuga', 'cordadifuga', 'fune'],
    category: 'Equipaggiamento',
    description: 'Robusta fune d\'arrampicata da spedizione per uscire rapidamente da cunicoli e grotte.',
    effect: 'Consente l\'evacuazione sicura verso l\'uscita di una grotta o rovina.',
    cost: '550 ₽'
  }
];

// ===========================================================================
// 47 MEGAPIETRE (Pokérole MegaStone)
// ===========================================================================
const MEGA_STONE_MAP: Array<[string, string, string]> = [
  ['Abomasite', 'Abomasnow', 'MegaAbomasnow'],
  ['Absolite', 'Absol', 'MegaAbsol'],
  ['Aerodactylite', 'Aerodactyl', 'MegaAerodactyl'],
  ['Aggronite', 'Aggron', 'MegaAggron'],
  ['Alakazite', 'Alakazam', 'MegaAlakazam'],
  ['Altarianite', 'Altaria', 'MegaAltaria'],
  ['Ampharosite', 'Ampharos', 'MegaAmpharos'],
  ['Audinite', 'Audino', 'MegaAudino'],
  ['Banettite', 'Banette', 'MegaBanette'],
  ['Beedrillite', 'Beedrill', 'MegaBeedrill'],
  ['Blastoisinite', 'Blastoise', 'MegaBlastoise'],
  ['Blazikenite', 'Blaziken', 'MegaBlaziken'],
  ['Cameruptite', 'Camerupt', 'MegaCamerupt'],
  ['Charizardite X', 'Charizard', 'MegaCharizard X'],
  ['Charizardite Y', 'Charizard', 'MegaCharizard Y'],
  ['Diancite', 'Diancie', 'MegaDiancie'],
  ['Galladite', 'Gallade', 'MegaGallade'],
  ['Garchompite', 'Garchomp', 'MegaGarchomp'],
  ['Gardevoirite', 'Gardevoir', 'MegaGardevoir'],
  ['Gengarite', 'Gengar', 'MegaGengar'],
  ['Glalitite', 'Glalie', 'MegaGlalie'],
  ['Gyaradosite', 'Gyarados', 'MegaGyarados'],
  ['Heracronite', 'Heracross', 'MegaHeracross'],
  ['Houndoominite', 'Houndoom', 'MegaHoundoom'],
  ['Kangaskhanite', 'Kangaskhan', 'MegaKangaskhan'],
  ['Latiasite', 'Latias', 'MegaLatias'],
  ['Latiosite', 'Latios', 'MegaLatios'],
  ['Lopunnite', 'Lopunny', 'MegaLopunny'],
  ['Lucarionite', 'Lucario', 'MegaLucario'],
  ['Manectite', 'Manectric', 'MegaManectric'],
  ['Mawilite', 'Mawile', 'MegaMawile'],
  ['Medichamite', 'Medicham', 'MegaMedicham'],
  ['Metagrossite', 'Metagross', 'MegaMetagross'],
  ['Mewtwonite X', 'Mewtwo', 'MegaMewtwo X'],
  ['Mewtwonite Y', 'Mewtwo', 'MegaMewtwo Y'],
  ['Pidgeotite', 'Pidgeot', 'MegaPidgeot'],
  ['Pinsirite', 'Pinsir', 'MegaPinsir'],
  ['Sablenite', 'Sableye', 'MegaSableye'],
  ['Salamencite', 'Salamence', 'MegaSalamence'],
  ['Sceptilite', 'Sceptile', 'MegaSceptile'],
  ['Scizorite', 'Scizor', 'MegaScizor'],
  ['Sharpedonite', 'Sharpedo', 'MegaSharpedo'],
  ['Slowbronite', 'Slowbro', 'MegaSlowbro'],
  ['Steelixite', 'Steelix', 'MegaSteelix'],
  ['Swampertite', 'Swampert', 'MegaSwampert'],
  ['Tyranitarite', 'Tyranitar', 'MegaTyranitar'],
  ['Venusaurite', 'Venusaur', 'MegaVenusaur']
];

const MEGA_SPECS: Array<Omit<PokeroleItemSpec, 'id'>> = MEGA_STONE_MAP.map(([stone, base, mega]) => ({
  name: stone,
  category: 'Megapietra',
  description: `Pietra preziosa risonante dalle sfumature iridescenti, legata in modo esclusivo al potenziale genetico di ${base}.`,
  effect: `Se tenuta da ${base} in armonia con una Pietrachiave, gli permette di Megaevolversi in ${mega} durante lo scontro.`,
  cost: 'Non in vendita'
}));

// ===========================================================================
// 35 CRISTALLI Z (Pokérole ZCrystal)
// ===========================================================================
const TYPE_Z_CRYSTALS: Array<[string, string, string]> = [
  ['Normalium Z', 'Normium Z', 'Normale'],
  ['Firium Z', 'Pirium Z', 'Fuoco'],
  ['Waterium Z', 'Idrium Z', 'Acqua'],
  ['Grassium Z', 'Herbium Z', 'Erba'],
  ['Electrium Z', 'Electrium Z', 'Elettro'],
  ['Icium Z', 'Glacium Z', 'Ghiaccio'],
  ['Fightinium Z', 'Luctium Z', 'Lotta'],
  ['Poisonium Z', 'Venenium Z', 'Veleno'],
  ['Groundium Z', 'Terrium Z', 'Terra'],
  ['Flyinium Z', 'Volantium Z', 'Volante'],
  ['Psychium Z', 'Psichium Z', 'Psico'],
  ['Buginium Z', 'Insectium Z', 'Coleottero'],
  ['Rockium Z', 'Petrium Z', 'Roccia'],
  ['Ghostium Z', 'Spectrium Z', 'Spettro'],
  ['Dragonium Z', 'Draconium Z', 'Drago'],
  ['Darkinium Z', 'Obscurium Z', 'Buio'],
  ['Steelium Z', 'Metallium Z', 'Acciaio'],
  ['Fairium Z', 'Follettium Z', 'Folletto']
];

const SIGNATURE_Z_CRYSTALS: Array<[string, string, string, string]> = [
  ['Aloraichium Z', 'Aloraichium Z', 'Raichu di Alola', 'Fulmine'],
  ['Decidium Z', 'Deciduium Z', 'Decidueye', 'Cucitura d\'Ombra'],
  ['Eevium Z', 'Eevium Z', 'Eevee', 'Ultimascelta'],
  ['Incinium Z', 'Incinerium Z', 'Incineroar', 'Braccioteso'],
  ['Kommonium Z', 'Kommonium Z', 'Kommo-o', 'Clamorsquame'],
  ['Lunalium Z', 'Lunalium Z', 'Lunala', 'Raggio d\'Ombra'],
  ['Lycanium Z', 'Lycanroc Z', 'Lycanroc', 'Pietrataglio'],
  ['Marshadium Z', 'Marshadium Z', 'Marshadow', 'Ombrafurto'],
  ['Mewnium Z', 'Mewnium Z', 'Mew', 'Psichico'],
  ['Mimikium Z', 'Mimikyum Z', 'Mimikyu', 'Carineria'],
  ['Pikanium Z', 'Pikacium Z', 'Pikachu', 'Locomovolt'],
  ['Pikashunium Z', 'Ashpikacium Z', 'Pikachu con Berretto', 'Fulmine'],
  ['Primarium Z', 'Primarinium Z', 'Primarina', 'Aria Bubble / Canto'],
  ['Snorlium Z', 'Snorlaxium Z', 'Snorlax', 'Gigaimpatto'],
  ['Solganium Z', 'Solgalium Z', 'Solgaleo', 'Astrocarica'],
  ['Tapunium Z', 'Tapunium Z', 'Guardiani Tapu', 'Ira della Natura'],
  ['Ultranecrozium Z', 'Ultranecrozium Z', 'Necrozma', 'Geyser Fotonico']
];

const Z_CRYSTAL_SPECS: Array<Omit<PokeroleItemSpec, 'id'>> = [
  ...TYPE_Z_CRYSTALS.map(([zname, zIt, tipo]) => ({
    name: zname,
    italianName: zIt,
    aliases: [zIt.toLowerCase()],
    category: 'Cristallo Z',
    description: `Cristallo di Potere Z purissimo che risplende della forza elementale di tipo ${tipo}.`,
    effect: `Potenzia una mossa di tipo ${tipo} del portatore trasformandola in una Mossa Z devastante (1 volta per scontro con Cerchio Z).`,
    cost: 'Non in vendita'
  })),
  ...SIGNATURE_Z_CRYSTALS.map(([zname, zIt, mon, move]) => ({
    name: zname,
    italianName: zIt,
    aliases: [zIt.toLowerCase()],
    category: 'Cristallo Z',
    description: `Raro Cristallo Z esclusivo forgiato intorno alla sintonia unica di ${mon}.`,
    effect: `Potenzia la mossa "${move}" di ${mon} trasformandola nella sua Mossa Z peculiare.`,
    cost: 'Non in vendita'
  }))
];

export const CUSTOM_CAMPAIGN_ITEMS: Array<Omit<PokeroleItemSpec, 'id'>> = [
  {
    name: 'Globo Antico',
    aliases: ['globo antico', 'ancient globe'],
    category: 'Oggetto Misterioso',
    description: "Un globo di pietra con venature d'argento.",
    effect: '',
    cost: 'Non in vendita'
  },
  {
    name: 'Collana di Gem',
    aliases: ['collana di gem', 'collana di gemma', 'collana del globo antico', 'gem necklace'],
    category: 'Oggetto Misterioso',
    description: 'Antica collana in metallo patinato con medaglione inciso legato al Globo Antico.',
    effect: '',
    cost: 'Non in vendita'
  },
  {
    name: 'MT Vuota',
    aliases: ['mt vuota', 'tm vuota', 'empty tm', 'blank tm'],
    category: 'Macchina Tecnica',
    description: 'è una TM ma senza nessuna mossa da insegnare. A cosa potrebbe servire?',
    effect: '',
    cost: 'Non in vendita'
  },
  {
    name: 'Pan di Staryu',
    aliases: ['pan di staryu', 'ferreow pan di staryu'],
    category: 'Snack & Merendine',
    description: 'Merendine stellate Ferreow ("Cinque punte di pura dolcezza!") con morbido cuore di crema alla vaniglia e latte.',
    effect: 'Snack dolce da viaggio per ricaricare le energie e migliorare l\'umore di allenatore e Pokémon.'
  },
  {
    name: 'DittoFrutti',
    aliases: ['dittofrutti', 'ditto frutti', 'pokle dittofrutti'],
    category: 'Snack & Merendine',
    description: 'Caramelle gommose Poklè assortite ai gusti fragola, uva, mela e arancia ("Cambia gusto. Non cambiare sorriso!").',
    effect: 'Dolcetti gommosi alla frutta apprezzati da Pokémon e allenatori durante le pause o come piccolo premio.'
  },
  {
    name: 'Esamiele',
    aliases: ['esamiele', 'miltka esamiele'],
    category: 'Snack & Merendine',
    description: 'Tortini esagonali Miltka ("Sei piccoli lati di felicità.") dorati al forno con dolce ripieno al miele e cioccolato.',
    effect: 'Snack energetico al miele ideale per ristorarsi dopo un allenamento o una camminata in montagna.'
  },
  {
    name: 'Gusciotti',
    aliases: ['gusciotti', 'miltka gusciotti'],
    category: 'Snack & Merendine',
    description: 'Morbide merendine Miltka a forma di guscio ("Piccoli gusci, grande bontà!") farcite con crema al cacao e latte alpino.',
    effect: 'Merendina dolce e nutriente perfetta per condividere una pausa calda al campo base.'
  },
  {
    name: 'Ovetti Klinker',
    aliases: ['ovetti klinker', 'ferreow ovetti klinker'],
    category: 'Snack & Merendine',
    description: 'Ovetti di cioccolato al latte Ferreow ("Un piccolo scrigno di bontà!") con cuore cremoso e granella croccante.',
    effect: 'Piccoli cioccolatini tascabili da condividere in viaggio per tirare su il morale della squadra.'
  },
  {
    name: 'Giratina',
    aliases: ['giratina', 'merendina giratina', 'pokle giratina'],
    category: 'Snack & Merendine',
    description: 'Girelle Poklè di pan di Spagna bicolore farcite con crema al cacao ("Un altro giro di bontà").',
    effect: 'Merendina arrotolata al cacao per una pausa golosa tra una tappa e l\'altra.'
  },
  {
    name: 'Ho-Oh',
    aliases: ['ho-oh', 'ho oh', 'merendina ho-oh', 'pokle ho-oh'],
    category: 'Snack & Merendine',
    description: 'Morbide merendine Poklè glassate ("Un volo di bontà!") con cuore cremoso al cacao.',
    effect: 'Merendina dolce al cacao pensata per ricaricare spirito ed energie durante la spedizione.'
  },
  {
    name: 'Quadratini Porygon',
    aliases: ['quadratini porygon', 'pokle quadratini porygon'],
    category: 'Snack & Merendine',
    description: 'Cubetti di wafer croccante Poklé ricoperti di cioccolato al latte ("La bontà ha trovato la sua forma!").',
    effect: 'Snack croccante al cioccolato ideale per spuntini veloci durante le esplorazioni.'
  }
];

export const MAGAZZINO_SILPH_EQUIPMENT_SPECS: Array<Omit<PokeroleItemSpec, 'id'>> = [
  {
    name: 'Borsa da tracciamento',
    aliases: ['borsa da tracciamento', 'tracking bag'],
    category: 'Attrezzatura di reparto',
    description: 'Luci chimiche, gessetti, buste pulite per oggetti e tracce.',
    effect: 'Equipaggiamento da rilievo sul campo per repertare indizi, tracce e campioni senza contaminarli.',
    cost: 'Dotazione Silph'
  },
  {
    name: 'Valigetta elettrica',
    aliases: ['valigetta elettrica', 'electrical toolkit'],
    category: 'Attrezzatura di reparto',
    description: 'Tester, utensili isolati, morsetti, fusibili e nastro.',
    effect: 'Consente diagnosi e riparazioni d\'emergenza su impianti elettrici, pannelli e dispositivi isolati.',
    cost: 'Dotazione Silph'
  },
  {
    name: 'Kit di recupero',
    aliases: ['kit di recupero', 'recovery kit'],
    category: 'Attrezzatura di reparto',
    description: 'Imbraghi, cinghie e moschettoni.',
    effect: 'Attrezzatura di sicurezza per calate, ancoraggi e recupero di persone o Pokémon in cunicoli e pareti.',
    cost: 'Dotazione Silph'
  },
  {
    name: 'Barella pieghevole',
    aliases: ['barella pieghevole', 'folding stretcher'],
    category: 'Attrezzatura di reparto',
    description: 'Con telo e cinghie di trasporto.',
    effect: 'Permette l\'evacuazione rapida e stabile di allenatori o Pokémon feriti o privi di sensi.',
    cost: 'Dotazione Silph'
  },
  {
    name: 'Esplorokit',
    aliases: ['esplorokit', 'explorer kit'],
    category: 'Attrezzatura di reparto',
    description: 'Attrezzi da scavo di Sinnoh con martello e piccozza.',
    effect: 'Set professionale da scavo sotterraneo per aprire varchi, estrarre fossili o frantumare rocce.',
    cost: 'Dotazione Silph'
  },
  {
    name: 'Cella di Energia',
    aliases: ['cella di energia', 'cell battery', 'energy cell'],
    category: 'Attrezzatura di reparto',
    description: 'Scorta per alimentare dispositivi di piccola taglia.',
    effect: 'Batteria ausiliaria ad alta densità per ricaricare torce, sensori, scanner o strumenti portatili.',
    cost: 'Dotazione Silph'
  }
];

export const POKEROLE_ITEMS_DATABASE: PokeroleItemSpec[] = [
  ...CORE_RAW_SPECS,
  ...CUSTOM_CAMPAIGN_ITEMS,
  ...MAGAZZINO_SILPH_EQUIPMENT_SPECS,
  ...MEGA_SPECS,
  ...Z_CRYSTAL_SPECS
].map((spec) => ({
  ...spec,
  id: spec.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}));

// Precompute fast lookup dictionary
const REFERENCE_MAP = new Map<string, PokeroleItemSpec>();
for (const item of POKEROLE_ITEMS_DATABASE) {
  const keys = [item.name, item.italianName, ...(item.aliases || [])].filter(Boolean) as string[];
  for (const k of keys) {
    const norm = normalizeItemKey(k);
    if (norm && !REFERENCE_MAP.has(norm)) {
      REFERENCE_MAP.set(norm, item);
    }
  }
}

/**
 * Finds the matching Pokérole RPG reference entry for an English or Italian item name.
 */
export function findPokeroleItemReference(rawName: string): PokeroleItemSpec | undefined {
  if (!rawName) return undefined;

  const norm = normalizeItemKey(rawName);
  if (REFERENCE_MAP.has(norm)) {
    return REFERENCE_MAP.get(norm);
  }

  const cleaned = rawName
    .replace(/\(.*?\)/g, ' ')
    .replace(/\[.*?\]/g, ' ')
    .replace(/\b\d+\s*x\b/gi, ' ')
    .replace(/\bx\s*\d+\b/gi, ' ')
    .trim();

  const normClean = normalizeItemKey(cleaned);
  if (normClean && REFERENCE_MAP.has(normClean)) {
    return REFERENCE_MAP.get(normClean);
  }

  // Handle plural/singular trailing 's'
  if (normClean.endsWith('s') && normClean.length > 4) {
    const singular = normClean.slice(0, -1);
    if (REFERENCE_MAP.has(singular)) return REFERENCE_MAP.get(singular);
  }

  return undefined;
}

/**
 * Detects old placeholder strings inserted by previous parsers so they never block enrichment.
 */
export function isPlaceholderDescription(text?: string | null): boolean {
  if (!text) return true;
  const t = text.trim();
  if (!t || t === '-' || t === '—' || t === 'N/D') return true;
  const lower = t.toLowerCase();
  return (
    lower.startsWith('strumento ufficiale silph co. (') ||
    lower.startsWith('nessuna descrizione specificata') ||
    lower.startsWith('strumento registrato nel foglio google')
  );
}

/**
 * Generates a natural Italian fallback flavor description when neither the Sheet nor the reference DB has one.
 */
function buildCategoryFallbackDescription(name: string, category?: string): string {
  const cat = (category || '').trim().toLowerCase();
  if (cat.includes('ball')) {
    return `Capsula da cattura "${name}" utilizzabile durante gli scontri con Pokémon selvatici.`;
  }
  if (cat.includes('bacch') || cat.includes('berry')) {
    return `Bacca naturale "${name}" utilizzabile come risorsa curativa o tenuta dal Pokémon.`;
  }
  if (cat.includes('medic') || cat.includes('cura')) {
    return `Preparato medico da campo "${name}" per il pronto soccorso di Pokémon e allenatori.`;
  }
  if (cat.includes('mega')) {
    return `Pietra risonante "${name}" legata al fenomeno della Megaevoluzione.`;
  }
  if (cat.includes('z')) {
    return `Cristallo "${name}" carico di Potere Z per l'esecuzione di tecniche potenziate.`;
  }
  if (cat.includes('tm') || cat.includes('tr') || cat.includes('macchina')) {
    return `Supporto tecnico "${name}" contenente i dati di addestramento per una mossa Pokémon.`;
  }
  if (cat.includes('evol')) {
    return `Strumento evolutivo "${name}" capace di stimolare la trasformazione di specie compatibili.`;
  }
  return `Oggetto registrato nel catalogo della campagna (${category || 'Equipaggiamento'}).`;
}

/**
 * Comprehensive English -> Italian translation dictionary for additional Pokémon & Pokérole RPG items
 * appearing in the campaign's "Foglio Item" spreadsheet beyond CORE_RAW_SPECS.
 */
const EXTRA_EN_TO_IT_ITEM_NAMES: Record<string, string> = {
  // Poké Ball extra
  sportball: 'Gara Ball',
  parkball: 'Parco Ball',
  strangeball: 'Strana Ball',
  featherball: 'Piuma Ball',
  wingball: 'Ala Ball',
  jetball: 'Jet Ball',
  leadenball: 'Piombo Ball',
  gigatonball: 'Gigaton Ball',
  originball: 'Origine Ball',

  // Medicinali, Bevande & Cibo
  elixir: 'Elisir',
  maxelixir: 'Elisir Max',
  ether: 'Etere',
  maxether: 'Etere Max',
  lavacookie: 'Lavottino',
  ragecandybar: 'Iramella',
  oldgateau: 'Gateau Antico',
  casteliacone: 'Conogelato',
  lumiosegalette: 'Pan di Lumi',
  shaloursable: 'Sablé Yantre',
  bigmalasada: 'Malasada Max',
  pewtercrunchies: 'Plumbeorocchini',
  sacredash: 'Ceneremagica',
  sweetheart: 'Dolcegoccia',
  fancyapple: 'Mela Pregiata',
  tinofbeans: 'Fagioli in Scatola',
  packagedcurry: 'Curry Confezionato',

  // Potenziamenti lotta X & Vitamine extra
  xattack: 'Attacco X',
  xdefense: 'Difesa X',
  xspeed: 'Velocità X',
  xspatk: 'Special X',
  xspdef: 'Difesa Sp. X',
  xaccuracy: 'Precisione X',
  guardspec: 'Superguardia',
  direhit: 'Supercolpo',
  ppmax: 'PP-Max',
  abilitycapsule: 'Capsula Abilità',
  abilitypatch: 'Cerotto Abilità',
  bottlecap: "Tappo d'Argento",
  goldbottlecap: "Tappo d'Oro",
  healthwing: 'Piuma Salute',
  musclewing: 'Piuma Forza',
  resistwing: 'Piuma Resistenza',
  geniuswing: 'Piuma Genio',
  cleverwing: 'Piuma Acume',
  swiftwing: 'Piuma Istinto',
  prettywing: 'Piuma Bella',

  // Mente (Nature Mints)
  adamantmint: 'Menta Decisa',
  modestmint: 'Menta Modesta',
  jollymint: 'Menta Allegra',
  timidmint: 'Menta Timida',
  boldmint: 'Menta Sicura',
  calmmint: 'Menta Calma',
  impishmint: 'Menta Scaltra',
  carefulmint: 'Menta Cauta',
  bravemint: 'Menta Audace',
  quietmint: 'Menta Quieta',
  relaxedmint: 'Menta Placida',
  sassymint: 'Menta Vivace',
  lonelymint: 'Menta Schiva',
  naughtymint: 'Menta Birbona',
  mildmint: 'Menta Mite',
  rashmint: 'Menta Ardente',
  hastymint: 'Menta Lesta',
  naivemint: 'Menta Ingenua',
  seriousmint: 'Menta Seria',

  // Bacche extra
  pomegberry: 'Baccagrana',
  kelpsyberry: 'Baccalga',
  qualotberry: 'Baccamelon',
  hondewberry: 'Baccamodoro',
  grepaberry: 'Baccauva',
  tamatoberry: 'Baccamodoro Piccante',
  figyberry: 'Baccafico',
  wikiberry: 'Baccakiwi',
  magoberry: 'Baccamango',
  aguavberry: 'Baccaguava',
  iapapaberry: 'Baccapaia',
  razzberry: 'Baccalampon',
  blukberry: 'Baccamora',
  nanabberry: 'Baccabana',
  wepearberry: 'Baccapera Gialla',
  pinapberry: 'Baccananas',
  occaberry: 'Baccacao',
  passhoberry: 'Baccapasflo',
  wacanberry: 'Baccaparmen',
  rindoberry: 'Baccarindo',
  yacheberry: 'Baccamoya',
  chopleberry: 'Baccaciofo',
  kebiaberry: 'Baccakebia',
  shucaberry: 'Baccanaca',
  cobaberry: 'Baccababa',
  payapaberry: 'Baccapayapa',
  tangaberry: 'Baccaitan',
  chartiberry: 'Baccacio',
  kasibberry: 'Baccacura',
  habanberry: 'Baccahaban',
  colburberry: 'Baccaxan',
  babiriberry: 'Baccababiri',
  chilanberry: 'Baccacinlan',
  roseliberry: 'Baccaroseli',
  liechiberry: 'Baccalici',
  ganlonberry: 'Baccaganlon',
  salacberry: 'Baccasalak',
  petayaberry: 'Baccapitaya',
  apicotberry: 'Baccaicot',
  lansatberry: 'Baccalansat',
  starfberry: 'Baccambola',
  enigmaberry: 'Baccaenigma',
  micleberry: 'Baccaracolo',
  custapberry: 'Baccacrela',
  jabocaberry: 'Baccajaboca',
  rowapberry: 'Baccarowap',
  keeberry: 'Baccakee',
  marangaberry: 'Baccamaranga',
  goldenrazzberry: 'Baccalampon Dorata',
  goldennanabberry: 'Baccabana Dorata',
  goldenpinapberry: 'Baccananas Dorata',
  silverrazzberry: 'Baccalampon Argentata',
  silvernanabberry: 'Baccabana Argentata',
  silverpinapberry: 'Baccananas Argentata',

  // Strumenti tenuti & Lotta extra
  blacksludge: 'Fangopece',
  bindingband: 'Legatutto',
  muscleband: 'Muscolbanda',
  wiseglasses: 'Saviocchiali',
  gripclaw: 'Presartigli',
  laggingtail: 'Rallentocoda',
  floatstone: 'Pietralieve',
  shedshell: 'Disfoguscio',
  bigroot: 'Granradice',
  machobrace: 'Crescicappa',
  powerweight: 'Vigorpeso',
  powerbracer: 'Vigorcerchio',
  powerbelt: 'Vigorcintura',
  powerlens: 'Vigorlente',
  powerband: 'Vigorbanda',
  poweranklet: 'Vigorgliera',
  terrainextender: 'Estensorcampo',
  electricseed: 'Elettroseme',
  grassyseed: 'Erbaseme',
  mistyseed: 'Nebbiaseme',
  psychicseed: 'Psicoseme',
  adrenalineorb: 'Fifasfera',
  absorbbulb: 'Bulbo',
  cellbattery: 'Cella di Energia',
  luminousmoss: 'Muschiolucente',
  snowball: 'Palla di Neve',
  ejectpack: 'Zainofuga',
  blunderpolicy: 'Fiascopolizza',
  roomservice: 'Servizio in Camera',
  utilityumbrella: 'Ombrello Multiuso',
  mirrorherb: 'Erbaforte',
  boosterenergy: 'Capsula Energetica',
  covertcloak: 'Mantello Segreto',
  punchingglove: 'Guantone',
  souldew: 'Cuorugiada',
  metalpowder: 'Metalpolvere',
  quickpowder: 'Velopolvere',
  cleanse: 'Velopuro',
  cleansetag: 'Velopuro',

  // Lastre, Bijou, ROM, Moduli & Sfere
  flameplate: 'Lastra Rogo',
  splashplate: 'Lastra Idro',
  zapplate: 'Lastra Saetta',
  meadowplate: 'Lastra Prato',
  icicleplate: 'Lastra Gelo',
  fistplate: 'Lastra Pugno',
  toxicplate: 'Lastra Fiele',
  earthplate: 'Lastra Gea',
  skyplate: 'Lastra Cielo',
  mindplate: 'Lastra Mente',
  insectplate: 'Lastra Baco',
  stoneplate: 'Lastra Pietra',
  spookyplate: 'Lastra Terrore',
  dracoplate: 'Lastra Drago',
  dreadplate: 'Lastra Tenebre',
  ironplate: 'Lastra Ferro',
  pixieplate: 'Lastra Folletto',
  blankplate: 'Lastra Bianca',
  legendplate: 'Lastra Leggenda',
  normalgem: 'Bijounormale',
  firegem: 'Bijoufuoco',
  watergem: 'Bijouacqua',
  grassgem: 'Bijouerba',
  electricgem: 'Bijouelettro',
  icegem: 'Bijoughiaccio',
  fightinggem: 'Bijoulotta',
  poisongem: 'Bijouveleno',
  groundgem: 'Bijouterra',
  flyinggem: 'Bijouvolante',
  psychicgem: 'Bijoupsico',
  buggem: 'Bijoucoleottero',
  rockgem: 'Bijouroccia',
  ghostgem: 'Bijouspettro',
  dragongem: 'Bijoudrago',
  darkgem: 'Bijoubuio',
  steelgem: 'Bijouacciaio',
  fairygem: 'Bijoufolletto',
  normalmemory: 'ROM Normale',
  firememory: 'ROM Fuoco',
  watermemory: 'ROM Acqua',
  grassmemory: 'ROM Erba',
  electricmemory: 'ROM Elettro',
  icememory: 'ROM Ghiaccio',
  fightingmemory: 'ROM Lotta',
  poisonmemory: 'ROM Veleno',
  groundmemory: 'ROM Terra',
  flyingmemory: 'ROM Volante',
  psychicmemory: 'ROM Psico',
  bugmemory: 'ROM Coleottero',
  rockmemory: 'ROM Roccia',
  ghostmemory: 'ROM Spettro',
  dragonmemory: 'ROM Drago',
  darkmemory: 'ROM Buio',
  steelmemory: 'ROM Acciaio',
  fairytheme: 'ROM Folletto',
  fairymemory: 'ROM Folletto',
  burndrive: 'Piromodulo',
  chilldrive: 'Gelomodulo',
  dousedrive: 'Idromodulo',
  shockdrive: 'Voltmodulo',
  adamantorb: 'Adamasfera',
  adamantcrystal: 'Adamasfera Origine',
  lustrousorb: 'Splendisfera',
  lustrousglobe: 'Splendiglobo',
  griseousorb: 'Grigiosfera',
  griseouscore: 'Grigiocore',
  redorb: 'Sfera Rossa',
  blueorb: 'Sfera Blu',
  jadeorb: 'Sfera Verde',

  // Evoluzione, Aromi & Fossili
  linkingcord: "Filo dell'Unione",
  blackaugurite: 'Neropietra',
  peatblock: 'Torba',
  auspiciousarmor: 'Armatura Fausta',
  maliciousarmor: 'Armatura Infida',
  metalalloy: 'Lega Metallica',
  sweetapple: 'Dolcemela',
  tartapple: 'Aspramela',
  syrupyapple: 'Melamelassa',
  crackedpot: 'Teiera Rotta',
  chippedpot: 'Teiera Sbeccata',
  unremarkableteacup: 'Tazza Dozzinale',
  masterpieceteacup: 'Tazza Pregiata',
  galaricacuff: 'Bracciale Galarnoce',
  galaricawreath: 'Corona Galarnoce',
  leaderscrest: 'Simbolo del Leader',
  scrollofdarkness: 'Rotolo Buio',
  scrollofwaters: 'Rotolo Acqua',
  seaincense: 'Marearoma',
  laxincense: 'Distoraroma',
  roseincense: 'Rosaroma',
  pureincense: 'Puroaroma',
  rockincense: 'Roccioaroma',
  oddincense: 'Bizzarroma',
  luckincense: 'Fortunaroma',
  fullincense: 'Gonfioaroma',
  waveincense: 'Ondaroma',
  helixfossil: 'Helixfossile',
  domefossil: 'Domofossile',
  oldamber: 'Ambra Antica',
  rootfossil: 'Radifossile',
  clawfossil: 'Fossilunghia',
  skullfossil: 'Fossilcranio',
  armorfossil: 'Fossilscudo',
  coverfossil: 'Fossiltappo',
  plumefossil: 'Fossilpiuma',
  jawfossil: 'Fossilmascella',
  sailfossil: 'Fossilpinna',

  // Tesori, Strumenti base, Pokérole extra
  nugget: 'Pepita',
  bignugget: 'Granpepita',
  pearl: 'Perla',
  bigpearl: 'Grande Perla',
  pearlstring: 'Filo di Perle',
  stardust: 'Polvostella',
  starpiece: 'Pezzo Stella',
  cometshard: 'Pezzo Cometa',
  tinymushroom: 'Minifungo',
  bigmushroom: 'Grandefungo',
  balmmushroom: 'Profumofungo',
  heartscale: 'Squama Cuore',
  shoalsalt: 'Sale Ondoso',
  shoalshell: 'Guscio Ondoso',
  rarebone: 'Osso Raro',
  fluffytail: 'Coda di Skitty',
  poketoy: 'Pokégingillo',
  repel: 'Repellente',
  superrepel: 'Superrepellente',
  maxrepel: 'Repellente Max',
  oldrod: 'Vecchia Canna',
  goodrod: 'Buona Canna',
  superrod: 'Super Canna',
  bicycle: 'Bicicletta',
  townmap: 'Mappa Città',
  vsseeker: 'Cercasfide',
  dowsingmachine: 'Detector',
  pokeflute: 'Poké Flauto',
  silphscope: 'Spettroscopio',
  runningshoes: 'Scarpe da Corsa',
  explorerkit: 'Esplorokit',
  keystone: 'Pietrachiave',
  megaring: 'Megacerchio',
  megabracelet: 'Megabracciale',
  zring: 'Cerchio Z',
  zpowerring: 'Supercerchio Z',
  dynamaxband: 'Polsino Dynamax',
  cannedmeal: 'Pasto in Scatola',
  pokemondryfoodpack: 'Confezione Cibo Secco',
  gourmetfoodcan: 'Cibo Gourmet in Scatola',
  highperformancefoodsack: 'Sacco Cibo ad Alte Prestazioni',
  campingstove: 'Fornello da Campeggio',
  energydrink: 'Bevanda Energetica',
  oldpokeball: 'Antica Poké Ball',
  // Seme Pokérole / Sfoglie / Globi Mystery Dungeon usati spesso nel Foglio Item
  blastseed: 'Seme Scoppio',
  healseed: 'Seme Cura',
  reviverseed: 'Seme Risveglio',
  sleepseed: 'Seme Sonno',
  stunseed: 'Seme Paralisi',
  encourageseed: 'Seme Coraggio',
  absorborb: 'Sfera Assorbi',
  allhitorb: 'Sfera Tuttimpatto',
  allprotectorb: 'Sfera Tuttiprotezione',
  escapeorb: 'Sfera Fuga',
  gaseousorb: 'Sfera Gassosa',
  healthorb: 'Sfera Salute',
  luminousorb: 'Sfera Luminosa',
  observerorb: 'Sfera Osserva',
  weatherorb: 'Sfera Clima'
};

/**
 * Translates any English Pokémon / Pokérole RPG item name into its Italian equivalent.
 * Uses:
 * 1. Exact/alias lookup in POKEROLE_ITEMS_DATABASE (`italianName`)
 * 2. Comprehensive EXTRA_EN_TO_IT_ITEM_NAMES dictionary
 * 3. Prefix/suffix rules (TM->MT, TR->DT, HM->MN, Berry->Bacca, Stone->Pietra, Mint->Menta, Candy->Caramella)
 */
export function translateItemNameToItalian(rawName: string): string {
  const trimmed = (rawName || '').trim();
  if (!trimmed) return trimmed;

  const ref = findPokeroleItemReference(trimmed);
  if (ref?.italianName) {
    return ref.italianName;
  }
  if (ref) {
    return ref.name;
  }

  const key = normalizeItemKey(trimmed);
  if (EXTRA_EN_TO_IT_ITEM_NAMES[key]) {
    return EXTRA_EN_TO_IT_ITEM_NAMES[key];
  }

  // Strip trailing parenthetical quantity or tags and retry lookup
  const stripped = trimmed.replace(/\(.*?\)/g, ' ').replace(/\s+/g, ' ').trim();
  const strippedKey = normalizeItemKey(stripped);
  if (strippedKey && EXTRA_EN_TO_IT_ITEM_NAMES[strippedKey]) {
    return EXTRA_EN_TO_IT_ITEM_NAMES[strippedKey];
  }

  // TM / TR / HM prefixes
  if (/^TM(\d+|\s+-\s+|\s+)/i.test(trimmed)) {
    return trimmed
      .replace(/^TM\b/i, 'MT')
      .replace(/\bBasic\b/i, 'Base')
      .replace(/\bHigh Power\b/i, 'Alta Potenza')
      .replace(/\bSupport\b/i, 'Supporto');
  }
  if (/^TR(\d+|\s+-\s+|\s+)/i.test(trimmed)) {
    return trimmed
      .replace(/^TR\b/i, 'DT')
      .replace(/\bBasic\b/i, 'Base')
      .replace(/\bHigh Power\b/i, 'Alta Potenza')
      .replace(/\bSupport\b/i, 'Supporto');
  }
  if (/^HM(\d+|\s+)/i.test(trimmed)) {
    return trimmed.replace(/^HM\b/i, 'MN');
  }

  // Generic suffix patterns for remaining English items
  const berryMatch = trimmed.match(/^(.+?)\s+Berry$/i);
  if (berryMatch) {
    return `Bacca ${berryMatch[1]}`;
  }
  const stoneMatch = trimmed.match(/^(.+?)\s+Stone$/i);
  if (stoneMatch) {
    return `Pietra ${stoneMatch[1]}`;
  }
  const mintMatch = trimmed.match(/^(.+?)\s+Mint$/i);
  if (mintMatch) {
    return `Menta ${mintMatch[1]}`;
  }
  const candyMatch = trimmed.match(/^(.+?)\s+Candy(\s+[A-Z]+)?$/i);
  if (candyMatch) {
    return `Caramella ${candyMatch[1]}${candyMatch[2] || ''}`;
  }

  return trimmed;
}

/**
 * Returns all normalized lookup keys for an item name across Italian, English,
 * and Pokérole aliases so Borsa / Foglio Item / Enciclopedia match seamlessly.
 */
export function getItemLookupKeys(rawName: string): string[] {
  const keys = new Set<string>();
  const trimmed = (rawName || '').trim();
  if (!trimmed) return [];

  const direct = normalizeItemKey(trimmed);
  if (direct) keys.add(direct);

  const cleaned = trimmed
    .replace(/\(.*?\)/g, '')
    .replace(/\b\d+x\b/gi, '')
    .replace(/\bx\d+\b/gi, '')
    .trim();
  const cleanKey = normalizeItemKey(cleaned);
  if (cleanKey) keys.add(cleanKey);

  const italian = translateItemNameToItalian(trimmed);
  const italianKey = normalizeItemKey(italian);
  if (italianKey) keys.add(italianKey);

  const ref = findPokeroleItemReference(trimmed) || (cleaned ? findPokeroleItemReference(cleaned) : undefined);
  if (ref) {
    keys.add(normalizeItemKey(ref.name));
    if (ref.italianName) keys.add(normalizeItemKey(ref.italianName));
    ref.aliases?.forEach((a) => {
      const ak = normalizeItemKey(a);
      if (ak) keys.add(ak);
    });
  }

  return Array.from(keys).filter(Boolean);
}

/**
 * Checks whether two item names refer to the same item (handling Italian <-> English translations and aliases).
 */
export function areSameItemNames(a: string, b: string): boolean {
  const keysA = getItemLookupKeys(a);
  if (keysA.length === 0) return false;
  const setB = new Set(getItemLookupKeys(b));
  return keysA.some((k) => setB.has(k));
}

/**
 * Enriches a Sheet "Foglio Item" entry (or cached entry) into a complete Encyclopedia item:
 * 1. Translates English names into official Italian names
 * 2. Merged official icon (PokeAPI + Pokerole ItemSprites + Sheet custom URL)
 * 3. Preserves Sheet description if non-placeholder, otherwise enriches with Italian flavor description
 * 4. Preserves Sheet GDR effect/mechanic if present, otherwise enriches with Pokérole GDR mechanic
 */
export function enrichSheetItemEntry(
  sheetItem: SheetItemCatalogEntry,
  idx: number
): ItalianItemEntry {
  const ref = findPokeroleItemReference(sheetItem.name);
  const italianDisplayName = translateItemNameToItalian(sheetItem.name);

  const sheetHasRealDesc = !isPlaceholderDescription(sheetItem.description);
  const sheetHasRealEffect = Boolean(sheetItem.effect && sheetItem.effect.trim() && sheetItem.effect.trim() !== '-');

  const resolvedCategory =
    (sheetItem.category && sheetItem.category.trim()) ||
    ref?.category ||
    'Equipaggiamento';

  const resolvedDescription = sheetHasRealDesc
    ? sheetItem.description.trim()
    : ref?.description || buildCategoryFallbackDescription(italianDisplayName, resolvedCategory);

  const resolvedEffect = sheetHasRealEffect
    ? sheetItem.effect!.trim()
    : ref?.effect || '';

  const resolvedCost =
    (sheetItem.cost && sheetItem.cost.trim()) ||
    ref?.cost ||
    undefined;

  const resolvedImageUrl =
    resolveMergedItemImageUrl(sheetItem.name, sheetItem.imageUrl) ||
    resolveMergedItemImageUrl(italianDisplayName, sheetItem.imageUrl);

  return {
    id: `sheet-item-${idx}-${normalizeItemKey(sheetItem.name) || idx}`,
    name: italianDisplayName,
    category: resolvedCategory,
    description: resolvedDescription,
    effect: resolvedEffect,
    imageUrl: resolvedImageUrl,
    cost: resolvedCost,
    isFromSheet: true
  };
}

/**
 * Clean Pokérole RPG fallback list in Italian when the Google Sheet "Item" tab hasn't been synced yet.
 */
export const POKEROLE_FALLBACK_ENCYCLOPEDIA_ITEMS: ItalianItemEntry[] =
  POKEROLE_ITEMS_DATABASE.map((spec) => ({
    id: spec.id,
    name: spec.italianName || translateItemNameToItalian(spec.name),
    category: spec.category,
    description: spec.description,
    effect: spec.effect,
    cost: spec.cost,
    imageUrl: resolveMergedItemImageUrl(spec.name),
    isFromSheet: false
  }));

/**
 * Builds the single unified encyclopedia list:
 * - When Foglio "Item" is synced, shows all Foglio "Item" items translated in Italian & enriched with icons & GDR data,
 *   plus any custom campaign items (Globo Antico, MT Vuota) not already in the sheet.
 * - When not synced yet, returns the Pokérole RPG fallback list in Italian (which also includes custom items).
 */
export function buildUnifiedEncyclopediaItems(
  itemCatalog: SheetItemCatalogEntry[]
): ItalianItemEntry[] {
  if (!itemCatalog || itemCatalog.length === 0) {
    return POKEROLE_FALLBACK_ENCYCLOPEDIA_ITEMS;
  }

  const sheetEntries = itemCatalog.map((sheetItem, idx) =>
    enrichSheetItemEntry(sheetItem, idx)
  );
  const existingKeys = new Set<string>();
  sheetEntries.forEach((entry) => {
    existingKeys.add(normalizeItemKey(entry.name));
    const ref = findPokeroleItemReference(entry.name);
    if (ref) {
      existingKeys.add(normalizeItemKey(ref.name));
      if (ref.italianName) existingKeys.add(normalizeItemKey(ref.italianName));
    }
  });

  const extraCustomEntries: ItalianItemEntry[] = CUSTOM_CAMPAIGN_ITEMS
    .filter((spec) => !existingKeys.has(normalizeItemKey(spec.name)))
    .map((spec) => ({
      id: `custom-${normalizeItemKey(spec.name)}`,
      name: spec.name,
      category: spec.category,
      description: spec.description,
      effect: spec.effect,
      cost: spec.cost,
      imageUrl: resolveMergedItemImageUrl(spec.name),
      isFromSheet: false
    }));

  return [...sheetEntries, ...extraCustomEntries];
}

export interface MagazzinoSilphItem extends ItalianItemEntry {
  reparto: 'Cure e bacche' | 'Strumenti per Pokémon' | 'Attrezzatura di reparto' | string;
  impiego: string;
  scortaIniziale: number;
  matchedFromEncyclopedia?: boolean;
}

const MAGAZZINO_SILPH_RAW_ROWS: Array<{
  name: string;
  reparto: 'Cure e bacche' | 'Strumenti per Pokémon' | 'Attrezzatura di reparto';
  impiego: string;
  scortaIniziale: number;
  englishAliases?: string[];
}> = [
  {
    name: 'Pozione',
    reparto: 'Cure e bacche',
    impiego: 'Spray curativo da due dosi.',
    scortaIniziale: 6,
    englishAliases: ['Potion']
  },
  {
    name: 'Superpozione',
    reparto: 'Cure e bacche',
    impiego: 'Spray curativo da quattro dosi.',
    scortaIniziale: 2,
    englishAliases: ['Super Potion', 'SuperPozione']
  },
  {
    name: 'Antiparalisi',
    reparto: 'Cure e bacche',
    impiego: 'Trattamento monodose per la paralisi.',
    scortaIniziale: 2,
    englishAliases: ['Paralyze Heal']
  },
  {
    name: 'Antiscottatura',
    reparto: 'Cure e bacche',
    impiego: 'Trattamento monodose per le scottature.',
    scortaIniziale: 2,
    englishAliases: ['Burn Heal']
  },
  {
    name: 'Baccarancia',
    reparto: 'Cure e bacche',
    impiego: 'Bacca curativa da mangiare o affidare al Pokémon.',
    scortaIniziale: 4,
    englishAliases: ['Oran Berry', 'Bacca Arancia']
  },
  {
    name: 'Baccacedro',
    reparto: 'Cure e bacche',
    impiego: 'Bacca curativa più potente. Ultima del turno.',
    scortaIniziale: 1,
    englishAliases: ['Sitrus Berry', 'Bacca Cedro', 'Bacca Sitrus']
  },
  {
    name: 'Baccaliegia',
    reparto: 'Cure e bacche',
    impiego: 'Bacca per la paralisi. Si può dare al Pokémon.',
    scortaIniziale: 2,
    englishAliases: ['Cheri Berry', 'Bacca Ciliegia']
  },
  {
    name: 'Calamita',
    reparto: 'Strumenti per Pokémon',
    impiego: 'Potenzia le mosse di tipo Elettro.',
    scortaIniziale: 1,
    englishAliases: ['Magnet']
  },
  {
    name: 'Carbonella',
    reparto: 'Strumenti per Pokémon',
    impiego: 'Potenzia le mosse di tipo Fuoco.',
    scortaIniziale: 1,
    englishAliases: ['Charcoal']
  },
  {
    name: 'Repellente',
    reparto: 'Strumenti per Pokémon',
    impiego: 'Tiene a distanza molti Pokémon selvatici.',
    scortaIniziale: 2,
    englishAliases: ['Repel', 'Pokémon Repel', 'Pokemon Repel']
  },
  {
    name: 'Borsa da tracciamento',
    reparto: 'Attrezzatura di reparto',
    impiego: 'Luci chimiche, gessetti, buste pulite per oggetti e tracce.',
    scortaIniziale: 2
  },
  {
    name: 'Valigetta elettrica',
    reparto: 'Attrezzatura di reparto',
    impiego: 'Tester, utensili isolati, morsetti, fusibili e nastro.',
    scortaIniziale: 2
  },
  {
    name: 'Kit di recupero',
    reparto: 'Attrezzatura di reparto',
    impiego: 'Imbraghi, cinghie e moschettoni.',
    scortaIniziale: 2
  },
  {
    name: 'Barella pieghevole',
    reparto: 'Attrezzatura di reparto',
    impiego: 'Con telo e cinghie di trasporto.',
    scortaIniziale: 1
  },
  {
    name: 'Esplorokit',
    reparto: 'Attrezzatura di reparto',
    impiego: 'Attrezzi da scavo di Sinnoh con martello e piccozza.',
    scortaIniziale: 1,
    englishAliases: ['Explorer Kit']
  },
  {
    name: 'Cella di Energia',
    reparto: 'Attrezzatura di reparto',
    impiego: 'Scorta per alimentare dispositivi di piccola taglia.',
    scortaIniziale: 1,
    englishAliases: ['Cell Battery', 'Energy Cell']
  }
];

/**
 * Builds the "Magazzino Silph" item list (Campo base del Monte Argento - Tunnel BL-04).
 * Matches each item against the unified Encyclopedia (both Italian and English names/aliases):
 * - Preserves the Encyclopedia's verified icon, description, and GDR mechanic when matched
 * - Keeps the item in Italian ("Pozione", "Baccarancia", "Calamita", etc.) so everything aligns
 * - Preserves every warehouse item and includes reparto + scorta iniziale + impiego note
 */
export function buildMagazzinoSilphItems(
  encyclopediaItems: ItalianItemEntry[]
): MagazzinoSilphItem[] {
  // Build multi-key lookup across encyclopedia entries (direct name, stripped name, and Pokérole reference keys)
  const encLookup = new Map<string, ItalianItemEntry>();
  for (const entry of encyclopediaItems) {
    const candidateKeys = new Set<string>();
    candidateKeys.add(normalizeItemKey(entry.name));
    const parenStripped = entry.name.replace(/\(.*?\)/g, '').trim();
    if (parenStripped) candidateKeys.add(normalizeItemKey(parenStripped));

    const ref = findPokeroleItemReference(entry.name);
    if (ref) {
      candidateKeys.add(normalizeItemKey(ref.name));
      if (ref.italianName) candidateKeys.add(normalizeItemKey(ref.italianName));
      ref.aliases?.forEach((a) => candidateKeys.add(normalizeItemKey(a)));
    }

    candidateKeys.forEach((k) => {
      if (k && !encLookup.has(k)) {
        encLookup.set(k, entry);
      }
    });
  }

  return MAGAZZINO_SILPH_RAW_ROWS.map((row, idx) => {
    const searchKeys = [
      normalizeItemKey(row.name),
      ...(row.englishAliases || []).map((a) => normalizeItemKey(a))
    ];

    const ref = findPokeroleItemReference(row.name);
    if (ref) {
      searchKeys.push(normalizeItemKey(ref.name));
      if (ref.italianName) searchKeys.push(normalizeItemKey(ref.italianName));
      ref.aliases?.forEach((a) => searchKeys.push(normalizeItemKey(a)));
    }

    let matched: ItalianItemEntry | undefined;
    for (const sk of searchKeys) {
      if (sk && encLookup.has(sk)) {
        matched = encLookup.get(sk);
        break;
      }
    }

    const resolvedImageUrl =
      matched?.imageUrl ||
      resolveMergedItemImageUrl(row.name) ||
      (row.englishAliases?.[0] ? resolveMergedItemImageUrl(row.englishAliases[0]) : undefined);

    const encDesc = matched?.description && !isPlaceholderDescription(matched.description)
      ? matched.description.trim()
      : '';
    const refDesc = ref?.description || '';
    const resolvedDescription = encDesc || refDesc || row.impiego;

    const resolvedEffect =
      (matched?.effect && matched.effect.trim()) ||
      ref?.effect ||
      '';

    return {
      id: `magazzino-silph-${idx}-${normalizeItemKey(row.name)}`,
      name: row.name,
      category: row.reparto,
      reparto: row.reparto,
      impiego: row.impiego,
      scortaIniziale: row.scortaIniziale,
      description: resolvedDescription,
      effect: resolvedEffect,
      imageUrl: resolvedImageUrl,
      cost: `Scorta: ${row.scortaIniziale}`,
      isFromSheet: matched?.isFromSheet,
      matchedFromEncyclopedia: Boolean(matched)
    };
  });
}
