export interface PokemonSpeciesData {
  dexNumber: string;
  name: string;
  category: string;
  types: string[];
  height: string;
  weight: string;
  abilities: string[];
  description: string;
  weaknesses: string[];
  resistances: string[];
  signatureMoves: string[];
  habitat: string;
}

export const KNOWN_SPECIES_DATABASE: Record<string, PokemonSpeciesData> = {
  '#001': {
    dexNumber: '#001',
    name: 'Bulbasaur',
    category: 'Pokémon Seme',
    types: ['Erba', 'Veleno'],
    height: '0.7 m',
    weight: '6.9 kg',
    abilities: ['Erbaiuto', 'Clorofilla'],
    description: 'Porta sulla schiena un seme dalla nascita, che cresce lentamente assorbendo la luce solare.',
    weaknesses: ['Fuoco', 'Psico', 'Volante', 'Ghiaccio'],
    resistances: ['Acqua', 'Elettro', 'Erba', 'Lotta', 'Folletto'],
    signatureMoves: ['Frustata', 'Parassiseme', 'Fogliamagica', 'Sonnifero'],
    habitat: 'Foreste e pianure temperate'
  },
  '#004': {
    dexNumber: '#004',
    name: 'Charmander',
    category: 'Pokémon Lucertola',
    types: ['Fuoco'],
    height: '0.6 m',
    weight: '8.5 kg',
    abilities: ['Aiutofuoco', 'Solarpotere'],
    description: 'La fiamma sulla punta della coda indica il suo vigore fisico e brucia intensamente se è in salute.',
    weaknesses: ['Acqua', 'Terra', 'Roccia'],
    resistances: ['Fuoco', 'Erba', 'Ghiaccio', 'Coleottero', 'Acciaio', 'Folletto'],
    signatureMoves: ['Braciere', 'Graffio', 'Turbofuoco', 'Lacerazione'],
    habitat: 'Aree montuose e vulcaniche'
  },
  '#007': {
    dexNumber: '#007',
    name: 'Squirtle',
    category: 'Pokémon Tartaghina',
    types: ['Acqua'],
    height: '0.5 m',
    weight: '9.0 kg',
    abilities: ['Acquaiuto', 'Copripioggia'],
    description: 'Il guscio rotondo riduce la resistenza all\'acqua, permettendogli di nuotare a velocità elevate.',
    weaknesses: ['Elettro', 'Erba'],
    resistances: ['Fuoco', 'Acqua', 'Ghiaccio', 'Acciaio'],
    signatureMoves: ['Pistolacqua', 'Ritirata', 'Bolla', 'Idropompa'],
    habitat: 'Laghi e fiumi costieri'
  },
  '#016': {
    dexNumber: '#016',
    name: 'Pidgey',
    category: 'Pokémon Uccellino',
    types: ['Normale', 'Volante'],
    height: '0.3 m',
    weight: '1.8 kg',
    abilities: ['Sguardofermo', 'Intricopiedi'],
    description: 'Di indole docile, se minacciato solleva nubi di polvere per accecare l\'avversario prima di fuggire.',
    weaknesses: ['Elettro', 'Ghiaccio', 'Roccia'],
    resistances: ['Erba', 'Coleottero'],
    signatureMoves: ['Raffica', 'Attacco Rapido', 'Turbosabbia', 'Tornado'],
    habitat: 'Praterie e boschi aperti'
  },
  '#019': {
    dexNumber: '#019',
    name: 'Rattata',
    category: 'Pokémon Topo',
    types: ['Normale'],
    height: '0.3 m',
    weight: '3.5 kg',
    abilities: ['Fugafacile', 'Dentistretti'],
    description: 'Le sue zanne crescono continuamente. Si adatta a qualsiasi ambiente grazie ai suoi sensi affilati.',
    weaknesses: ['Lotta'],
    resistances: ['Spettro (Immune)'],
    signatureMoves: ['Iperzanna', 'Attacco Rapido', 'Morso', 'Colpo-Coda'],
    habitat: 'Ovunque, habitat urbani e campestri'
  },
  '#025': {
    dexNumber: '#025',
    name: 'Pikachu',
    category: 'Pokémon Topo',
    types: ['Elettro'],
    height: '0.4 m',
    weight: '6.0 kg',
    abilities: ['Statico', 'Parafulmine'],
    description: 'Accumula elettricità nelle sacche delle guance. Quando scarica scintille, emette un bagliore crepitante.',
    weaknesses: ['Terra'],
    resistances: ['Elettro', 'Volante', 'Acciaio'],
    signatureMoves: ['Fulmine', 'Attacco Rapido', 'Tuonoshock', 'Codacciaio'],
    habitat: 'Foreste ricche di vegetazione'
  },
  '#092': {
    dexNumber: '#092',
    name: 'Gastly',
    category: 'Pokémon Gas',
    types: ['Spettro', 'Veleno'],
    height: '1.3 m',
    weight: '0.1 kg',
    abilities: ['Levitazione'],
    description: 'Composto al 95% da gas velenoso gassoso, si insinua attraverso fessure sottilissime per avvolgere la preda.',
    weaknesses: ['Psico', 'Spettro', 'Buio', 'Terra'],
    resistances: ['Erba', 'Folletto', 'Veleno', 'Coleottero', 'Lotta (Immune)', 'Normale (Immune)'],
    signatureMoves: ['Leccata', 'Ipnosi', 'Ombra Notturna', 'Stordiraggio'],
    habitat: 'Vecchie magioni e cimiteri'
  },
  '#093': {
    dexNumber: '#093',
    name: 'Haunter',
    category: 'Pokémon Gas',
    types: ['Spettro', 'Veleno'],
    height: '1.6 m',
    weight: '0.1 kg',
    abilities: ['Levitazione'],
    description: 'Se toccato dalla sua lingua spettrale ghiacciata, la vittima inizia a tremare fino a cadere addormentata.',
    weaknesses: ['Psico', 'Spettro', 'Buio', 'Terra'],
    resistances: ['Erba', 'Folletto', 'Veleno', 'Coleottero', 'Lotta (Immune)', 'Normale (Immune)'],
    signatureMoves: ['Palla Ombra', 'Mangiasogni', 'Ipnosi', 'Maledizione'],
    habitat: 'Luoghi oscuri privi di luce solare'
  },
  '#094': {
    dexNumber: '#094',
    name: 'Gengar',
    category: 'Pokémon Ombra',
    types: ['Spettro', 'Veleno'],
    height: '1.5 m',
    weight: '40.5 kg',
    abilities: ['Corpofunesto'],
    description: 'Si nasconde nelle ombre altrui. Quando la temperatura di una stanza cala all\'improvviso di 5°C, è nei paraggi.',
    weaknesses: ['Psico', 'Spettro', 'Buio', 'Terra'],
    resistances: ['Erba', 'Folletto', 'Veleno', 'Coleottero', 'Lotta (Immune)', 'Normale (Immune)'],
    signatureMoves: ['Palla Ombra', 'Fangobomba', 'Destinobbligato', 'Sbigoattacco'],
    habitat: 'Ombre notturne delle città'
  },
  '#123': {
    dexNumber: '#123',
    name: 'Scyther',
    category: 'Pokémon Mantide',
    types: ['Coleottero', 'Volante'],
    height: '1.5 m',
    weight: '56.0 kg',
    abilities: ['Aiutoinsetto', 'Tecnico'],
    description: 'Taglia tronchi d\'albero con un solo fendente delle sue falci affilate. I suoi scatti sono invisibili a occhio nudo.',
    weaknesses: ['Roccia (4x)', 'Fuoco', 'Volante', 'Elettro', 'Ghiaccio'],
    resistances: ['Erba', 'Lotta', 'Terra (Immune)'],
    signatureMoves: ['Attacco Rapido', 'Focalenergia', 'Onda Vuoto', 'Lacerazione'],
    habitat: 'Fitte praterie montane e boschi'
  },
  '#131': {
    dexNumber: '#131',
    name: 'Lapras',
    category: 'Pokémon Trasporto',
    types: ['Acqua', 'Ghiaccio'],
    height: '2.5 m',
    weight: '220.0 kg',
    abilities: ['Assorbacqua', 'Guscioscudo'],
    description: 'Di indole gentile ed empatica, comprende il linguaggio umano e trasporta i viaggiatori sul suo dorso.',
    weaknesses: ['Elettro', 'Erba', 'Lotta', 'Roccia'],
    resistances: ['Acqua', 'Ghiaccio'],
    signatureMoves: ['Geloscheggia', 'Idropompa', 'Raggio Gelido', 'Canto'],
    habitat: 'Mari e laghi profondi'
  },
  '#133': {
    dexNumber: '#133',
    name: 'Eevee',
    category: 'Pokémon Evoluzione',
    types: ['Normale'],
    height: '0.3 m',
    weight: '6.5 kg',
    abilities: ['Fugafacile', 'Adattabilità'],
    description: 'Il suo patrimonio genetico irregolare gli permette di evolversi e adattarsi a qualsiasi ambiente circostante.',
    weaknesses: ['Lotta'],
    resistances: ['Spettro (Immune)'],
    signatureMoves: ['Azione', 'Comandante', 'Attacco Rapido', 'Morso'],
    habitat: 'Insediamenti umani e radure'
  },
  '#143': {
    dexNumber: '#143',
    name: 'Snorlax',
    category: 'Pokémon Sonno',
    types: ['Normale'],
    height: '2.1 m',
    weight: '460.0 kg',
    abilities: ['Immunità', 'Grassospesso'],
    description: 'Mangia oltre 400 kg di cibo ogni giorno per poi cadere in un sonno profondo. Il suo stomaco digerisce qualsiasi tossina.',
    weaknesses: ['Lotta'],
    resistances: ['Spettro (Immune)'],
    signatureMoves: ['Corposcontro', 'Riposo', 'Russare', 'Terremoto'],
    habitat: 'Pianure e percorsi montani bloccati'
  },
  '#212': {
    dexNumber: '#212',
    name: 'Scizor',
    category: 'Pokémon Chele',
    types: ['Coleottero', 'Acciaio'],
    height: '1.8 m',
    weight: '118.0 kg',
    abilities: ['Aiutoinsetto', 'Tecnico'],
    description: 'Ha un corpo robusto come l\'acciaio rinforzato. Le sue chele con occhi disegnati intimidiscono i rivali.',
    weaknesses: ['Fuoco (4x)'],
    resistances: ['Normale', 'Erba', 'Ghiaccio', 'Psico', 'Coleottero', 'Drago', 'Acciaio', 'Folletto', 'Veleno (Immune)'],
    signatureMoves: ['Pugnoscarica', 'Forbice X', 'Danzaspada', 'Ferrartigli'],
    habitat: 'Zone rocciose e canyon'
  },
  '#240': {
    dexNumber: '#240',
    name: 'Magby',
    category: 'Pokémon Carbonella',
    types: ['Fuoco'],
    height: '0.7 m',
    weight: '21.4 kg',
    abilities: ['Corpodifuoco'],
    description: 'Il suo sangue scorre bollente come magma a 600°C. Quando è agitato sputa scintille dal naso.',
    weaknesses: ['Acqua', 'Terra', 'Roccia'],
    resistances: ['Fuoco', 'Erba', 'Ghiaccio', 'Coleottero', 'Acciaio', 'Folletto'],
    signatureMoves: ['Braciere', 'Fumo', 'Turbofuoco', 'Pugnodifuoco'],
    habitat: 'Crateri di vulcani attivi'
  },
  '#448': {
    dexNumber: '#448',
    name: 'Lucario',
    category: 'Pokémon Aura',
    types: ['Lotta', 'Acciaio'],
    height: '1.2 m',
    weight: '54.0 kg',
    abilities: ['Cuordileone', 'Forza Interiore'],
    description: 'Percepisce le onde dell\'Aura emesse da tutti gli esseri viventi, leggendone i pensieri e prevedendone i movimenti.',
    weaknesses: ['Fuoco', 'Lotta', 'Terra'],
    resistances: ['Normale', 'Erba', 'Ghiaccio', 'Coleottero', 'Roccia', 'Drago', 'Acciaio', 'Buio', 'Veleno (Immune)'],
    signatureMoves: ['Forzasfera', 'Zuffa', 'Pugnoscarica', 'Ossoraffica'],
    habitat: 'Picchi rocciosi e santuari'
  },
  '#467': {
    dexNumber: '#467',
    name: 'Magmortar',
    category: 'Pokémon Esplosione',
    types: ['Fuoco'],
    height: '1.6 m',
    weight: '68.0 kg',
    abilities: ['Corpodifuoco', 'Spirito Vitale'],
    description: 'Spara palle di fuoco a oltre 2000°C dalle canne sulle braccia, avvolgendo i nemici in un\'ondata termica devastante.',
    weaknesses: ['Acqua', 'Terra', 'Roccia'],
    resistances: ['Fuoco', 'Erba', 'Ghiaccio', 'Coleottero', 'Acciaio', 'Folletto'],
    signatureMoves: ['Lanciafiamme', 'Fuocobomba', 'Pugnodifuoco', 'Focolare'],
    habitat: 'Crateri vulcanici'
  }
};

export function getSpeciesData(query: string): PokemonSpeciesData | null {
  if (!query) return null;
  const clean = query.trim().toUpperCase();

  // Match by dex number
  for (const key of Object.keys(KNOWN_SPECIES_DATABASE)) {
    if (key.toUpperCase() === clean || key.replace('#', '') === clean.replace('#', '')) {
      return KNOWN_SPECIES_DATABASE[key];
    }
  }

  // Match by name
  for (const sp of Object.values(KNOWN_SPECIES_DATABASE)) {
    if (sp.name.toUpperCase() === clean || clean.includes(sp.name.toUpperCase())) {
      return sp;
    }
  }

  return null;
}
