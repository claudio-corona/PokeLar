// Pure TypeScript port of pure rank, disobedience, promotion and derived stat helpers
// from public/api/progression.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

export type RankSpec={
  name:string;
  attributes:number;
  social:number;
  skills:number;
  skillCap:number;
  targets:number;
  rankCost:number|null;
  retrainCost:number;
};

export const POKELAR_RANKS:readonly RankSpec[]=[
  {name:'Starter',  attributes:0,  social:0,  skills:5,  skillCap:1, targets:1,  rankCost:null, retrainCost:1},
  {name:'Rookie',   attributes:2,  social:2,  skills:10, skillCap:2, targets:2,  rankCost:5,    retrainCost:10},
  {name:'Standard', attributes:4,  social:4,  skills:14, skillCap:3, targets:3,  rankCost:15,   retrainCost:20},
  {name:'Advanced', attributes:6,  social:6,  skills:17, skillCap:4, targets:4,  rankCost:25,   retrainCost:25},
  {name:'Expert',   attributes:8,  social:8,  skills:19, skillCap:5, targets:5,  rankCost:30,   retrainCost:30},
  {name:'Ace',      attributes:10, social:10, skills:20, skillCap:5, targets:6,  rankCost:35,   retrainCost:35},
  {name:'Master',   attributes:10, social:10, skills:22, skillCap:5, targets:8,  rankCost:40,   retrainCost:40},
  {name:'Champion', attributes:14, social:14, skills:25, skillCap:5, targets:10, rankCost:50,   retrainCost:45},
];

export const TRAINER_ATTRIBUTE_LIMIT=5;

/** Punto unico di lettura delle skill Pokémon: i valori della scheda vengono
 *  riparati sulla dotazione di rango (tetto per chiave e totale non superiore
 *  alla dotazione cumulativa dei ranghi). I valori oltre la dotazione sono
 *  eredità/importazione non guadagnata: la mappa si azzera senza rimborso;
 *  altrimenti ogni chiave resta entro il skillCap del rango. */
export function healPokemonSkills(
  skills:Readonly<Record<string,number>>,
  rankIndex:number|null
):Record<string,number>{
  const out:Record<string,number>={};
  if(rankIndex===null||rankIndex<0||rankIndex>=POKELAR_RANKS.length){
    for(const [key,value] of Object.entries(skills))out[key]=Math.max(0,value);
    return out;
  }
  let total=0;
  for(const value of Object.values(skills))total+=Math.max(0,value);
  let budget=0;
  for(let index=0;index<=rankIndex;index++)budget+=POKELAR_RANKS[index].skills;
  if(total>budget){
    for(const key of Object.keys(skills))out[key]=0;
    return out;
  }
  const cap=POKELAR_RANKS[rankIndex].skillCap;
  for(const [key,value] of Object.entries(skills))out[key]=Math.min(Math.max(0,value),cap);
  return out;
}

export const TRAINER_AGE_BONUSES:Readonly<Record<string,{attributes:number;social:number}>>={
  Child:{attributes:0,social:0},
  Teen:{attributes:2,social:2},
  Adult:{attributes:4,social:4},
  Senior:{attributes:3,social:6},
};

const RANK_ALIASES:Readonly<Record<string,number>>={
  starter:0,iniziale:0,principiante:0,
  rookie:1,dilettante:1,esordiente:1,debuttante:1,
  standard:2,intermedio:2,
  advanced:3,avanzato:3,
  expert:4,esperto:4,
  ace:5,asso:5,
  master:6,maestro:6,
  champion:7,campione:7,
};

function slugText(raw:string):string{
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g,'-')
    .replace(/^-+|-+$/g,'');
}

export function progressionRankIndex(name:string|null|undefined):number|null{
  if(!name) return null;
  const slug=slugText(name);
  return Object.prototype.hasOwnProperty.call(RANK_ALIASES,slug)?RANK_ALIASES[slug]:null;
}

export function parseRelationshipValue(value:unknown):number|null{
  if(value===null||value===undefined||typeof value==='boolean'||typeof value==='object') return null;
  const text=String(value).trim();
  return /^[0-5]$/.test(text)?Number(text):null;
}

export function disobedienceLevelForRanks(
  pokemonRank:string|null|undefined,
  ownerRank:string|null|undefined
):'none'|'low'|'high'|null{
  const p=progressionRankIndex(pokemonRank);
  const t=progressionRankIndex(ownerRank);
  if(p===null||t===null) return null;
  const diff=Math.max(0,p-t);
  if(diff===0) return 'none';
  if(diff===1) return 'low';
  return 'high';
}

export function promotionPreview(rank:number|null):{
  current:string;
  next:RankSpec;
  gains:{attributes:number;social:number;skills:number};
}|null{
  if(rank===null||rank<0||rank+1>=POKELAR_RANKS.length) return null;
  const current=POKELAR_RANKS[rank];
  const next=POKELAR_RANKS[rank+1];
  return {
    current:current.name,
    next:{...next},
    gains:{
      attributes:next.attributes-current.attributes,
      social:next.social-current.social,
      skills:next.skills-current.skills,
    },
  };
}

export function alphaHpBonus(profile:{alpha?:boolean}|null|undefined):number{
  return profile?.alpha===true?2:0;
}

export function calculateDerivedStats(opts:{
  attributes:Readonly<Record<string,number|undefined>>;
  skills:Readonly<Record<string,number|undefined>>;
  rank:string|null|undefined;
  baseHp:number|null;
  mode:string;
}){
  const {attributes,skills,rank,baseHp,mode}=opts;
  const index=progressionRankIndex(rank);
  const bonus=index!==null&&index>=6?3:0;
  const skillBonus=bonus?2:0;
  const vit=attributes.vit??null;
  const ins=attributes.ins??null;
  const plus=(value:number|null|undefined,amount:number):number|null=>
    value===null||value===undefined?null:value+amount;
  const evasionSkill=skills.evasion??skills.elusione??0;
  const clashSkill=skills.clash??skills.scontro??0;
  const alertSkill=skills.alert??skills.allerta??0;
  return {
    defense:plus(vit,bonus),
    specialDefense:plus(mode!=='tabletop'?ins:vit,bonus),
    evasion:plus(attributes.dex??null,evasionSkill+skillBonus),
    physicalClash:plus(attributes.str??null,clashSkill+skillBonus),
    specialClash:plus(attributes.spe??null,clashSkill+skillBonus),
    initiative:plus(attributes.dex??null,alertSkill+bonus),
    maxWill:plus(ins,3+bonus),
    maxHp:baseHp===null?null:plus(vit,baseHp+bonus),
    moveLimit:plus(ins,3),
    targetLimit:index===null?null:POKELAR_RANKS[index].targets,
    skillBonus,
    defenseMode:mode,
  };
}
