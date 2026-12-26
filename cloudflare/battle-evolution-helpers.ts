// Pure TypeScript port of pure helpers from public/api/pokemon_evolution.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

export type EvolutionSpeciesRow={
  name?:string|null;
  form_name?:string|null;
  catalog_form_key?:string|null;
  evolution_json?:string|Record<string,unknown>|null;
};

export type EvolutionLink={
  name?:string;
  speciesId?:number;
  conditions:Record<string,unknown>;
  text:string;
};

export type ParsedSpeciesEvolution={
  from:EvolutionLink[];
  to:EvolutionLink[];
  stage:1|2|3|null;
};

export type EvolutionAbilityEntry={
  id?:string|number;
  abilityId?:string|number|null;
  name:string;
  nameEn?:string|null;
  [key:string]:unknown;
};

const EVOLUTION_ITEM_ALIASES:Record<string,string>={
  'fire-stone':'Pietrafocaia',
  'water-stone':'Pietraidrica',
  'thunder-stone':'Pietratuono',
  'leaf-stone':'Pietrafoglia',
  'moon-stone':'Pietralunare',
  'sun-stone':'Pietrasolare',
  'shiny-stone':'Pietrabrillo',
  'dusk-stone':'Pietranera',
  'black-augurite':'Neropietra',
  'dawn-stone':'Pietralbore',
  'ice-stone':'Pietragelo',
  'king-s-rock':'Roccia di Re',
  'kings-rock':'Roccia di Re',
  'metal-coat':'Metalcoperta',
  protector:'Copertura',
  'dragon-scale':'Squamadrago',
  'dragon-fang':'Dentedidrago',
  electirizer:'Elettrotore',
  magmarizer:'Magmatore',
  upgrade:'Upgrade',
  'dubious-disc':'Discodubbio',
  'reaper-cloth':'Terrorpanno',
  sachet:'Bustina aromi',
  'whipped-dream':'Dolcespuma',
  'razor-claw':'Affilartigli',
  'auspicious-armor':'Armatura fausta',
  'malicious-armor':'Armatura infausta',
  'peat-moss':'Peat Moss',
  everstone:'Pietrastante',
  'razor-fang':'Affilodente',
  'oval-stone':'Pietraovale',
  'sweet-apple':'Dolcemela',
  'syrupy-apple':'Melamelassa',
  'tart-apple':'Aspramela',
  'gracidea-flower':'Gracidea',
};

function slugText(raw:string):string{
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g,'-')
    .replace(/^-+|-+$/g,'');
}

function decodeEvolutionObject(raw:string|Record<string,unknown>|null|undefined):Record<string,unknown>{
  if(!raw) return {};
  if(typeof raw==='object'&&!Array.isArray(raw)) return raw;
  if(typeof raw==='string'){
    try{
      const parsed=JSON.parse(raw);
      return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?(parsed as Record<string,unknown>):{};
    }catch{
      return {};
    }
  }
  return {};
}

export function isTemporarySpecies(species:EvolutionSpeciesRow):boolean{
  const data=decodeEvolutionObject(species.evolution_json);
  if(data.temporary===true) return true;
  const combined=[species.name??'',species.form_name??'',species.catalog_form_key??''].join(' ');
  return /(?:^|-)(?:mega|gigantamax|dynamax|terastal|primal|battle-bond)(?:-|$)/.test(slugText(combined));
}

export function parseSpeciesEvolution(row:EvolutionSpeciesRow):ParsedSpeciesEvolution{
  const data=decodeEvolutionObject(row.evolution_json);
  const rawStage=data.stage;
  let stage:1|2|3|null=rawStage===1||rawStage===2||rawStage===3?rawStage:null;
  const links:{from:EvolutionLink[];to:EvolutionLink[]}={from:[],to:[]};

  const desc=typeof data.description==='string'?data.description:'';
  for(const line of desc.split(/\r?\n/)){
    const match=/^(From|To):\s*([^,]+)(?:,\s*(.*))?$/iu.exec(line.trim());
    if(!match) continue;
    const name=match[2].trim();
    if(isTemporarySpecies({name})) continue;
    const conditions:Record<string,unknown>={};
    const rest=match[3]??'';
    if(rest){
      for(const clause of rest.split(/,\s*/)){
        const sep=clause.indexOf(':');
        if(sep>0){
          conditions[clause.slice(0,sep).trim().toLowerCase()]=clause.slice(sep+1).trim();
        }
      }
    }
    const direction=match[1].toLowerCase() as 'from'|'to';
    links[direction].push({name,conditions,text:rest});
  }

  for(const direction of ['from','to'] as const){
    const structured=data[direction];
    if(!Array.isArray(structured)) continue;
    const next:EvolutionLink[]=[];
    for(const raw of structured){
      if(!raw||typeof raw!=='object'||Array.isArray(raw)) continue;
      const entry=raw as Record<string,unknown>;
      if(typeof entry.speciesId!=='number'||!Number.isInteger(entry.speciesId)||entry.speciesId<=0) continue;
      if(entry.temporary===true) continue;
      if(!entry.conditions||typeof entry.conditions!=='object'||Array.isArray(entry.conditions)) continue;
      const conditions:Record<string,unknown>={};
      const textParts:string[]=[];
      for(const [k,v] of Object.entries(entry.conditions as Record<string,unknown>)){
        const lower=k.toLowerCase();
        conditions[lower]=v;
        if(typeof v==='boolean') textParts.push(`${lower}: ${v?'sì':'no'}`);
        else if(typeof v==='string'||typeof v==='number') textParts.push(`${lower}: ${String(v)}`);
      }
      next.push({
        speciesId:entry.speciesId,
        conditions,
        text:typeof entry.text==='string'?entry.text:textParts.join(', '),
      });
    }
    links[direction]=next;
  }

  if(stage===null){
    if((!links.from.length&&!links.to.length)||isTemporarySpecies(row)){
      stage=null;
    }else{
      stage=links.from.length?(links.to.length?2:3):1;
    }
  }

  return {...links,stage};
}

export function evolutionItemNames(name:string):string[]{
  const slug=slugText(name);
  const alias=EVOLUTION_ITEM_ALIASES[slug]??name;
  return [...new Set([name,slug,alias,slugText(alias)])];
}

export function normalizeEvolutionGender(value:string):'female'|'male'|null{
  switch(slugText(value)){
    case 'female':
    case 'f':
    case 'femmina': return 'female';
    case 'male':
    case 'm':
    case 'maschio': return 'male';
    default: return null;
  }
}

export function planEvolutionAbilities(
  current:readonly EvolutionAbilityEntry[],
  next:readonly EvolutionAbilityEntry[]
):{retained:EvolutionAbilityEntry[];added:EvolutionAbilityEntry[];removed:EvolutionAbilityEntry[]}{
  const retainedMap=new Map<string|number,EvolutionAbilityEntry>();
  const added:EvolutionAbilityEntry[]=[];
  for(const ability of next){
    const match=current.find((existing)=>
      (Boolean(ability.abilityId)&&ability.abilityId===existing.abilityId)||
      slugText(ability.name)===slugText(existing.name)||
      (Boolean(existing.nameEn)&&slugText(ability.name)===slugText(existing.nameEn as string))
    );
    if(match){
      const key=match.id??match.name;
      retainedMap.set(key,{...match});
    }else{
      added.push({...ability});
    }
  }
  const removed=current
    .filter((ability)=>!retainedMap.has(ability.id??ability.name))
    .map((ability)=>({...ability}));
  return {retained:[...retainedMap.values()],added,removed};
}
