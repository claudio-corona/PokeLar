// Pure TypeScript port of pure constants & helpers from public/api/battle_moves_v6.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

import {listMoveMechanics,type MoveMechanicsRules} from './battle-move-mechanics.ts';

export const V6_EVOLUTION_MOVES=[
  'bouncy-bubble',
  'zippy-zap',
  'sappy-seed',
  'glitzy-glow',
  'baddy-bad',
  'buzzy-buzz',
  'pika-papow',
  'veevee-volley',
  'sizzly-slide',
  'floaty-fall',
  'freezy-frost',
  'sparkly-swirl',
  'splishy-splash',
] as const;

export const V6_ENVIRONMENTS:Readonly<Record<string,readonly [string,string]>>={
  city:['electric','Paralisi'],
  'city-steel':['steel','Paralisi'],
  plain:['grass','Sonno'],
  forest:['bug','Avvelenamento'],
  'forest-poison':['poison','Avvelenamento'],
  water:['water','str'],
  mountain:['fighting','Tentennamento'],
  'mountain-rock':['rock','Tentennamento'],
  desert:['fire','burn-choice'],
  'desert-ground':['ground','burn-choice'],
  snow:['ice','Congelamento'],
  electric:['electric','Paralisi'],
  grass:['grass','Sonno'],
  fairy:['fairy','attraction'],
  psychic:['psychic','Confusione'],
};

export const V6_TERRAINS=['electric','grass','fairy','psychic'] as const;

export function v6NaturalIds(ids:readonly unknown[]):string[]{
  const terrains=new Set<string>(V6_TERRAINS);
  const selected=new Set(ids);
  return Object.keys(V6_ENVIRONMENTS).filter(id=>selected.has(id)&&!terrains.has(id));
}

export function v6EnvironmentView(
  state:{
    environment?:{v6?:readonly unknown[];v6Night?:boolean;legacyTerrainV6?:readonly string[]};
    effects?:Readonly<Record<string,{kind?:string;secret?:boolean}>>;
  },
  activeTerrain:string|null,
  master:boolean
):Record<string,unknown>{
  const configured=state.environment?.v6??[];
  const natural=v6NaturalIds(configured);
  let terrain=activeTerrain;
  if(terrain!==null&&!master){
    const effects=Object.values(state.effects??{}).reverse();
    for(const effect of effects){
      if(effect.kind!=='Terreno'&&effect.kind!=='terrain') continue;
      if(effect.secret) terrain=null;
      break;
    }
  }
  const allowed=terrain!==null?[...natural,terrain]:[...natural];
  const result:Record<string,unknown>={
    v6:natural,
    v6Night:Boolean(state.environment?.v6Night),
    allowedV6:allowed,
    activeTerrainV6:terrain,
    variantsV6:V6_ENVIRONMENTS,
  };
  if(master){
    const terrainSet=new Set<string>(V6_TERRAINS);
    const legacy=configured.filter((id):id is string=>typeof id==='string'&&terrainSet.has(id));
    result.legacyTerrainV6=[...new Set([...(state.environment?.legacyTerrainV6??[]),...legacy])];
  }
  return result;
}

export function v6MoveSlug(rules:MoveMechanicsRules&{slug?:string}):string{
  const configured=listMoveMechanics(rules,'phaseSix')[0]?.move;
  return typeof configured==='string'&&configured===rules.slug?configured:'';
}

export function v6ChoiceTarget(
  participants:Readonly<Record<string,{key:string;team:string;pokemonId?:number|null;active?:boolean}>>,
  source:{team:string},
  targetKey:unknown,
  ally:boolean,
  requireActive=true
):{ok:true;target:{key:string;team:string;pokemonId?:number|null;active?:boolean}}|{ok:false;reason:string}{
  const target=typeof targetKey==='string'?participants[targetKey]:undefined;
  if(!target||!target.pokemonId||(requireActive&&!target.active)||(target.team===source.team)!==ally){
    return {ok:false,reason:'Scegli un destinatario valido per l’effetto.'};
  }
  return {ok:true,target};
}

export function v6MarkAction(
  v6Actions:Readonly<Record<string,boolean>>|undefined,
  action:string
):{alreadyMarked:boolean;next:Record<string,boolean>}{
  if(v6Actions?.[action]) return {alreadyMarked:true,next:{...v6Actions}};
  return {alreadyMarked:false,next:{...(v6Actions??{}),[action]:true}};
}

export function v6BlockEffect(
  id:string,
  target:{key:string;team:string},
  name:string,
  rounds:number|null,
  kind='Blocco'
):Record<string,unknown>{
  return {
    key:id,
    kind,
    name,
    protectedKey:target.key,
    team:target.team,
    secret:false,
    rounds,
    owner:target.key,
    v6Temporary:true,
  };
}

export function v6InheritWish(
  wishes:Readonly<Record<string,{slot?:boolean;target:string;[key:string]:unknown}>>|undefined,
  from:string,
  to:string
):Record<string,{slot?:boolean;target:string;[key:string]:unknown}>{
  const next:Record<string,{slot?:boolean;target:string;[key:string]:unknown}>={};
  for(const [id,wish] of Object.entries(wishes??{})){
    next[id]=wish.slot&&wish.target===from?{...wish,target:to}:{...wish};
  }
  return next;
}
