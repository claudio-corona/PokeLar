import {progressionRankIndex} from './battle-progression-helpers.ts';
import {fail} from './auth.ts';

export type TypeEntry={name:string;weak:readonly string[];resist:readonly string[];immune:readonly string[]};

export const TYPE_CHART:Record<string,TypeEntry>={
  normal:{name:'Normale',weak:['fighting'],resist:[],immune:['ghost']},
  fire:{name:'Fuoco',weak:['water','ground','rock'],resist:['fire','grass','ice','bug','steel','fairy'],immune:[]},
  water:{name:'Acqua',weak:['electric','grass'],resist:['fire','water','ice','steel'],immune:[]},
  electric:{name:'Elettro',weak:['ground'],resist:['electric','flying','steel'],immune:[]},
  grass:{name:'Erba',weak:['fire','ice','poison','flying','bug'],resist:['water','electric','grass','ground'],immune:[]},
  ice:{name:'Ghiaccio',weak:['fire','fighting','rock','steel'],resist:['ice'],immune:[]},
  fighting:{name:'Lotta',weak:['flying','psychic','fairy'],resist:['bug','rock','dark'],immune:[]},
  poison:{name:'Veleno',weak:['ground','psychic'],resist:['grass','fighting','poison','bug','fairy'],immune:[]},
  ground:{name:'Terra',weak:['water','grass','ice'],resist:['poison','rock'],immune:['electric']},
  flying:{name:'Volante',weak:['electric','ice','rock'],resist:['grass','fighting','bug'],immune:['ground']},
  psychic:{name:'Psico',weak:['bug','ghost','dark'],resist:['fighting','psychic'],immune:[]},
  bug:{name:'Coleottero',weak:['fire','flying','rock'],resist:['grass','fighting','ground'],immune:[]},
  rock:{name:'Roccia',weak:['water','grass','fighting','ground','steel'],resist:['normal','fire','poison','flying'],immune:[]},
  ghost:{name:'Spettro',weak:['ghost','dark'],resist:['poison','bug'],immune:['normal','fighting']},
  dragon:{name:'Drago',weak:['ice','dragon','fairy'],resist:['fire','water','electric','grass'],immune:[]},
  dark:{name:'Buio',weak:['fighting','bug','fairy'],resist:['ghost','dark'],immune:['psychic']},
  steel:{name:'Acciaio',weak:['fire','fighting','ground'],resist:['normal','grass','ice','bug','rock','dragon','steel','fairy','flying','psychic'],immune:['poison']},
  fairy:{name:'Folletto',weak:['poison','steel'],resist:['fighting','bug','dark'],immune:['dragon']}
};

export function typeKey(raw:string):string|null{
  const label=raw.trim().toLowerCase();
  if(!label)return null;
  for(const [key,data] of Object.entries(TYPE_CHART)){
    if(key===label||data.name.toLowerCase()===label)return key;
  }
  return null;
}

/** Null denotes immunity. Unknown/typeless/non-damaging attacks return 0 (neutral). */
export function typeModifier(
  attack:string,
  defense:string,
  overrides:Record<string,number|'immune'>={},
  damaging=true,
  ignoreChartImmunities=false
):number|null{
  if(!damaging)return 0;
  const atk=typeKey(attack);
  if(!atk)return 0;
  if(Object.hasOwn(overrides,atk)){
    const ov=overrides[atk];
    if(ov==='immune')return null;
    if(typeof ov==='number'&&Number.isInteger(ov)&&ov>=-2&&ov<=2)return ov;
  }
  const uniqueTypes=[...new Set(
    defense.split(/[\s/,;|]+/).map(typeKey).filter((t):t is string=>t!==null)
  )];
  let total=0;
  for(const def of uniqueTypes){
    const entry=TYPE_CHART[def];
    if(entry.immune.includes(atk)){
      if(!ignoreChartImmunities)return null;
      continue;
    }
    if(entry.weak.includes(atk))total+=1;
    if(entry.resist.includes(atk))total-=1;
  }
  return total;
}

/** Pokérole 3.0 additive type effectiveness. */
export function damageAfterType(successes:number,modifier:number|null):number{
  if(successes<=0||modifier===null)return 0;
  return Math.max(0,successes+modifier);
}

export function typeMatchups(types:string,overrides:Record<string,number|'immune'>={}){
  const output={veryWeak:[] as string[],weak:[] as string[],resist:[] as string[],veryResisted:[] as string[],immune:[] as string[]};
  for(const [type,data] of Object.entries(TYPE_CHART)){
    const mod=typeModifier(type,types,overrides);
    if(mod===2)output.veryWeak.push(data.name);
    else if(mod===1)output.weak.push(data.name);
    else if(mod===-1)output.resist.push(data.name);
    else if(mod===-2)output.veryResisted.push(data.name);
    else if(mod===null)output.immune.push(data.name);
  }
  return output;
}

export type ConditionSpec={id:string;label:string;category:'fissa'|'aggravante'|'volatile';grade:number;damage:number;growth:number;recovery:number};

export const BATTLE_CONDITIONS:Record<string,ConditionSpec>={
  burn:{id:'burn',label:'Scottatura I',category:'fissa',grade:1,damage:1,growth:0,recovery:4},
  majorBurn:{id:'majorBurn',label:'Scottatura II',category:'fissa',grade:2,damage:2,growth:0,recovery:6},
  severeBurn:{id:'severeBurn',label:'Scottatura III',category:'aggravante',grade:3,damage:3,growth:2,recovery:8},
  freeze:{id:'freeze',label:'Congelamento',category:'fissa',grade:1,damage:0,growth:0,recovery:0},
  paralysis:{id:'paralysis',label:'Paralisi',category:'fissa',grade:1,damage:0,growth:0,recovery:0},
  poison:{id:'poison',label:'Avvelenamento',category:'fissa',grade:1,damage:2,growth:0,recovery:0},
  toxic:{id:'toxic',label:'Avvelenamento grave',category:'aggravante',grade:2,damage:2,growth:2,recovery:0},
  sleep:{id:'sleep',label:'Sonno',category:'fissa',grade:1,damage:0,growth:0,recovery:5},
  confusion:{id:'confusion',label:'Confusione',category:'volatile',grade:1,damage:0,growth:0,recovery:2},
  flinch:{id:'flinch',label:'Tentennamento',category:'volatile',grade:1,damage:0,growth:0,recovery:0},
  attraction:{id:'attraction',label:'Innamoramento',category:'volatile',grade:1,damage:0,growth:0,recovery:3},
  disable:{id:'disable',label:'Inibizione',category:'volatile',grade:1,damage:0,growth:0,recovery:0}
};

export const CONDITION_CATALOG:Record<string,string>=Object.fromEntries(
  Object.values(BATTLE_CONDITIONS).map(c=>[c.id,c.label])
);

export type FieldPresetMeta={
  id:string;category:string;label:string;scopes:('global'|'team'|'participant')[];
  adapter:string;description:string;baselineSupport:'partial'|'manual';
};

export const CORE_FIELD_PRESETS:readonly FieldPresetMeta[]=[
  {id:'sole-cocente',category:'Meteo',label:'Sole cocente',scopes:['global'],adapter:'weather',description:'Fuoco +1 dado danno; Acqua −1 danno totale; impedisce nuovi congelamenti.',baselineSupport:'partial'},
  {id:'pioggia',category:'Meteo',label:'Pioggia',scopes:['global'],adapter:'weather',description:'Acqua +1 dado danno; Fuoco −1 danno totale; impedisce nuove scottature II/III.',baselineSupport:'partial'},
  {id:'neve',category:'Meteo',label:'Neve',scopes:['global'],adapter:'weather',description:'Ghiaccio +1 dado danno; Pokémon Ghiaccio +1 Difesa.',baselineSupport:'partial'},
  {id:'grandine',category:'Meteo',label:'Grandine',scopes:['global'],adapter:'weather',description:'1 danno senza tipo a fine round ai Pokémon non Ghiaccio.',baselineSupport:'partial'},
  {id:'tempesta-di-sabbia',category:'Meteo',label:'Tempesta di sabbia',scopes:['global'],adapter:'weather',description:'1 danno senza tipo a fine round ai Pokémon non Roccia/Terra/Acciaio.',baselineSupport:'partial'},
  {id:'desertico',category:'Meteo',label:'Desertico',scopes:['global'],adapter:'weather',description:'Fuoco +2 dadi danno; mosse Acqua falliscono; blocca Congelamento.',baselineSupport:'partial'},
  {id:'temporale',category:'Meteo',label:'Temporale',scopes:['global'],adapter:'weather',description:'Acqua +2 dadi danno; mosse Fuoco falliscono; blocca scottature.',baselineSupport:'partial'},
  {id:'vento-misterioso',category:'Meteo',label:'Vento misterioso',scopes:['global'],adapter:'weather',description:'Volante +2 dadi danno; annulla danni extra superefficaci sui Volante.',baselineSupport:'partial'},
  {id:'terrain-electric',category:'Terreno',label:'Campo Elettrico',scopes:['global'],adapter:'terrain',description:'Mosse Elettro +1 dado danno.',baselineSupport:'partial'},
  {id:'terrain-grass',category:'Terreno',label:'Campo Erboso',scopes:['global'],adapter:'terrain',description:'Mosse Erba +1 dado danno; cura 1 PS a fine round al lato beneficiario.',baselineSupport:'partial'},
  {id:'terrain-fairy',category:'Terreno',label:'Campo Nebbioso',scopes:['global'],adapter:'terrain',description:'Impedisce nuove condizioni; mosse Drago hanno Potenza 0.',baselineSupport:'partial'},
  {id:'terrain-psychic',category:'Terreno',label:'Campo Psichico',scopes:['global'],adapter:'terrain',description:'Mosse Psico +1 dado danno; blocca mosse Reazione ai soggetti non immuni a Terra.',baselineSupport:'partial'},
  {id:'reflect',category:'Barriera',label:'Riflesso',scopes:['team'],adapter:'screen',description:'−1 danno fisico ricevuto dal lato protetto.',baselineSupport:'partial'},
  {id:'light-screen',category:'Barriera',label:'Schermoluce',scopes:['team'],adapter:'screen',description:'−1 danno speciale ricevuto dal lato protetto.',baselineSupport:'partial'},
  {id:'cover-quarter',category:'Copertura',label:'Copertura 1/4',scopes:['participant'],adapter:'cover',description:'Copre 1/4 del corpo: +1 Difesa e Difesa Speciale.',baselineSupport:'manual'},
  {id:'cover-half',category:'Copertura',label:'Copertura 1/2',scopes:['participant'],adapter:'cover',description:'Copre 1/2 del corpo: +2 Difesa e Difesa Speciale.',baselineSupport:'manual'},
  {id:'cover-three-quarter',category:'Copertura',label:'Copertura 3/4',scopes:['participant'],adapter:'cover',description:'Copre 3/4 del corpo: +3 Difesa e Difesa Speciale.',baselineSupport:'manual'},
  {id:'cover-full',category:'Copertura',label:'Copertura integrale',scopes:['participant'],adapter:'cover',description:'Riparo integrale: protegge dai danni finché resiste.',baselineSupport:'partial'},
  {id:'fog',category:'Visibilità',label:'Nebbia',scopes:['global','team'],adapter:'visibility',description:'Visibilità ridotta: penalità configurabile ai tiri non di danno.',baselineSupport:'partial'},
  {id:'darkness',category:'Visibilità',label:'Buio',scopes:['global','team'],adapter:'visibility',description:'Visibilità ridotta: penalità configurabile ai tiri non di danno.',baselineSupport:'partial'},
  {id:'trick-room',category:'Altro',label:'Distortozona',scopes:['global'],adapter:'trick-room',description:'Inverte l’ordine di iniziativa per la durata impostata.',baselineSupport:'partial'},
  {id:'annotation',category:'Altro',label:'Annotazione personalizzata',scopes:['global','team','participant'],adapter:'annotation',description:'Nota narrativa senza modificatori automatici.',baselineSupport:'manual'}
];

export type BattleRoll={
  mode:'digital'|'physical'|'successes';
  pool:number;difficulty:number;automatic:number;faces:number[];
  successes:number;passed:boolean;formula:string;
  willReroll?:{from:number;to:number};willFate?:boolean;chanceDie?:boolean;painPenalty?:number;conditionPenalty?:number;accuracyPenalty?:number;
  accuracyModifier?:number;effectiveSuccesses?:number;
};

export function rollBattlePool(raw:Record<string,unknown>,useWillFate=false):BattleRoll{
  const mode=typeof raw.mode==='string'?raw.mode:'successes';
  if(!['digital','physical','successes'].includes(mode))fail(400,'INVALID_ROLL_MODE','Modalità di lancio non valida.');
  const intIn=(v:unknown,min:number,max:number,fallback=0)=>{
    const n=v===undefined?fallback:v;
    if(typeof n!=='number'||!Number.isInteger(n)||n<min||n>max)fail(400,'INVALID_ROLL_VALUE','Valore numerico fuori intervallo.');
    return n;
  };
  const pool=intIn(raw.pool,0,100,0);
  const difficulty=intIn(raw.difficulty,0,100,1);
  const automatic=intIn(raw.automatic,0,100,0)+(useWillFate?1:0);
  let faces:number[]=[];
  if(mode==='digital'&&pool>0){
    const samples=new Uint8Array(pool*2);
    while(faces.length<pool){
      crypto.getRandomValues(samples);
      for(const byte of samples){
        if(byte>=252)continue;
        faces.push(byte%6+1);
        if(faces.length===pool)break;
      }
    }
  }else if(mode==='physical'){
    if(!Array.isArray(raw.faces)||raw.faces.length!==pool)fail(400,'INVALID_FACES','Inserisci un risultato per ogni dado.');
    faces=raw.faces.map(f=>intIn(f,1,6));
  }
  const successes=mode==='successes'?intIn(raw.successes,0,100,0):faces.filter(f=>f>=4).length;
  const formula=typeof raw.formula==='string'?raw.formula.trim().slice(0,200):'';
  const effective=successes+automatic;
  return {
    mode:mode as BattleRoll['mode'],
    pool,difficulty,automatic,faces,successes,
    effectiveSuccesses:effective,
    passed:effective>=difficulty,
    formula,
    ...(useWillFate?{willFate:true}:{}),
    ...(raw.chanceDie===true?{chanceDie:true}:{})
  };
}

// Only new dice are submitted. Combine raw faces before applying pain and conditions once.
export function progressiveDamageRoll(input:Record<string,unknown>,fullPool:number,prior?:BattleRoll){
  const mode=input.mode??prior?.mode??'digital';
  if(prior&&prior.mode!==mode)fail(409,'DAMAGE_MODE_CHANGED','Usa lo stesso metodo di tiro per tutti i bersagli.');
  const independent=prior?.mode==='successes'&&fullPool<prior.pool;
  const reused=prior&&!independent?Math.min(fullPool,prior.pool):0;
  const additionalDice=fullPool-reused;
  if(mode==='successes'&&additionalDice>0&&(input.successes===undefined||independent&&input.pool===0))
    fail(400,'DAMAGE_SUCCESSES_REQUIRED','Registra i successi della riserva di danno richiesta.');
  const roll=rollBattlePool({...input,mode,pool:additionalDice,difficulty:0,automatic:0,chanceDie:false,
    ...(additionalDice===0?{faces:[],successes:0}:{})});
  if(roll.successes>additionalDice)fail(400,'INVALID_DAMAGE_SUCCESSES','I successi superano i dadi da tirare.');
  if(prior&&reused){
    const faces=prior.faces.slice(0,reused);
    roll.pool=fullPool;
    roll.faces=[...faces,...roll.faces];
    roll.successes+=prior.mode==='successes'?prior.successes:faces.filter(face=>face>=4).length;
    roll.effectiveSuccesses=roll.successes;
  }
  return {roll,additionalDice,...(independent?{independentTargetRoll:true}:{})};
}

export function effectiveBattleSuccesses(roll:BattleRoll):number{
  if(roll.effectiveSuccesses!=null)return roll.effectiveSuccesses;
  const protectedSuccess=roll.willFate?1:0;
  return Math.max(
    0,
    (roll.successes??0)+roll.automatic+(roll.accuracyModifier??0)-protectedSuccess
      -(roll.painPenalty??0)-(roll.accuracyPenalty??0)-(roll.conditionPenalty??0)
  )+protectedSuccess;
}

export function conditionBlockedByField(
  kind:string,
  weather:string|null,
  terrain:string|null
):boolean{
  if(!Object.hasOwn(BATTLE_CONDITIONS,kind))return true;
  if(terrain==='terrain-fairy')return true;
  if(weather==='temporale'&&(kind==='burn'||kind==='majorBurn'||kind==='severeBurn'))return true;
  if(weather==='desertico'&&kind==='freeze')return true;
  if(weather==='sole-cocente'&&kind==='freeze')return true;
  if(weather==='pioggia'&&(kind==='majorBurn'||kind==='severeBurn'))return true;
  return false;
}

export function damageAbsorption(opts:{attackType:string;defenderAbilities?:string[];attackerAbilities?:string[];hostile?:boolean}){
  if(opts.hostile&&opts.attackerAbilities?.some(a=>['mold-breaker','rompiforma','teravolt','turboblaze','piroturbina'].includes(a)))return undefined;
  const rules:Record<string,[string[],string][]>= {
    electric:[[['volt-absorb','assorbivolt'],'Assorbivolt']],
    water:[[['water-absorb','assorbacqua'],'Assorbacqua'],[['dry-skin','pellearsa'],'Pellearsa']],
    ground:[[['earth-eater','mangiaterra'],'Mangiaterra']]
  };
  return rules[typeKey(opts.attackType)??'']?.find(([aliases])=>opts.defenderAbilities?.some(a=>aliases.includes(a)))?.[1];
}

export function adjustAbilityDamage(damage:number,opts:{heldSuperEffective?:number;attackType:string;category?:'physical'|'special'|'support';typeMod:number|null;
  defenderAbilities?:string[];attackerAbilities?:string[];hostile?:boolean;defenderHpCurrent?:number;defenderHpMax?:number}){
  const changes:Record<string,number>={},abilities=opts.defenderAbilities??[],type=typeKey(opts.attackType);
  if(opts.typeMod===null||opts.category==='support')return {damage:0,changes};
  const has=(...names:string[])=>abilities.some(a=>names.includes(a));
  if(opts.hostile&&opts.typeMod>0&&has('filter','filtro'))changes.Filtro=-1;
  if(opts.typeMod>0&&has('solid-rock','solidroccia'))changes.Solidroccia=-1;
  if(opts.typeMod>0&&has('prism-armor','scudoprisma'))changes.Scudoprisma=-2;
  if(opts.category==='physical'&&has('fur-coat','foltopelo'))changes.Foltopelo=-2;
  if(opts.category==='special'&&has('ice-scales','geloscaglie'))changes.Geloscaglie=-2;
  if(['fire','ice'].includes(type??'')&&has('thick-fat','grassospesso'))changes.Grassospesso=-1;
  if(has('fluffy','morbidone'))changes.Morbidone=(opts.category==='physical'?-2:0)+(type==='fire'?2:0);
  if(type==='fire'&&has('water-bubble','bolladacqua'))changes.Bolladacqua=-1;
  if(type==='ghost'&&has('purifying-salt','sale-purificante'))changes['Sale Purificante']=-3;
  if(type==='fire'&&has('heatproof','antifuoco'))changes.Antifuoco=-2;
  if(type==='fire'&&has('dry-skin','pellearsa'))changes.Pellearsa=1;
  if(opts.category&&(opts.defenderHpMax??0)>0&&opts.defenderHpCurrent===opts.defenderHpMax){
    if(has('multiscale','multisquame'))changes.Multisquame=-1;
    if(has('shadow-shield','spettroguardia'))changes.Spettroguardia=-2;
  }
  if(opts.heldSuperEffective&&opts.typeMod>0)changes['Strumento tenuto']=opts.heldSuperEffective;
  let result=Math.max(0,damage+Object.values(changes).reduce((sum,n)=>sum+n,0));
  const breaker=opts.hostile&&opts.attackerAbilities?.some(a=>['mold-breaker','rompiforma','teravolt','turboblaze','piroturbina'].includes(a));
  if(breaker&&damage>0&&result===0)result=damage;
  return {damage:result,changes};
}

export function damageEnvironment(opts:{attackWeather:string|null;defenseWeather:string|null;attackType:string;defenderTypes:string;
  category:'physical'|'special'|'support';terrain:string|null}){
  const type=typeKey(opts.attackType),types=opts.defenderTypes.split(/[\s/,;|]+/).map(typeKey);
  const extreme:Record<string,string>={temporale:'water',desertico:'fire','vento-misterioso':'flying'};
  const weatherDice=extreme[opts.attackWeather??'']===type?2:
    (opts.attackWeather==='pioggia'&&type==='water'||opts.attackWeather==='sole-cocente'&&type==='fire'||opts.attackWeather==='neve'&&type==='ice'?1:0);
  const terrainDice=type&&type!=='fairy'&&opts.terrain===`terrain-${type}`?1:0;
  const defense=opts.category==='physical'&&opts.defenseWeather==='neve'&&types.includes('ice')||
    opts.category==='special'&&opts.defenseWeather==='tempesta-di-sabbia'&&types.includes('rock')?1:0;
  return {weatherDice,terrainDice,defense};
}

export function computeDamageWithWeather(opts:{
  rawSuccesses:number;
  attackType:string;
  defenderTypes:string;
  damaging:boolean;
  defense:number;
  weather:string|null;
  terrain:string|null;
  category?:'physical'|'special'|'support';
  hasReflect?:boolean;
  hasLightScreen?:boolean;shieldReduction?:number;
  effectiveness?:{modifier:number|null;immunity:string|null};
  heldImmunity?:boolean;heldSuperEffective?:number;ignoreChartImmunities?:boolean;minimumOnHit?:boolean;poolAdjustedEnvironment?:boolean;
  attackerAbilities?:string[];defenderAbilities?:string[];hostile?:boolean;allied?:boolean;defenderHpCurrent?:number;defenderHpMax?:number;
}):{damage:number;typeMod:number|null;beforeDefense:number;weatherMod:number;screenMod:number;abilityImmunity?:string;abilityDamageAdjustments?:Record<string,number>}{
  const atk=typeKey(opts.attackType);
  const attacker=opts.attackerAbilities??[],defender=opts.defenderAbilities??[];
  const bypass=opts.hostile===true&&attacker.some(a=>['mold-breaker','rompiforma','teravolt','turboblaze','piroturbina'].includes(a));
  if(opts.damaging&&opts.heldImmunity)return {damage:0,typeMod:null,beforeDefense:0,weatherMod:0,screenMod:0};
  const rawMod=!opts.damaging?0:opts.effectiveness?opts.effectiveness.modifier:
    typeModifier(opts.attackType,opts.defenderTypes,{},true,opts.ignoreChartImmunities||bypass);
  // Vento misterioso removes extra super-effective damage against Flying targets
  const defTypes=opts.defenderTypes.split(/[\s/,;|]+/).map(typeKey).filter((t):t is string=>t!==null);
  const typeMod=opts.weather==='vento-misterioso'&&defTypes.includes('flying')&&rawMod!==null&&rawMod>0?0:rawMod;
  const absorption=!opts.damaging?undefined:opts.effectiveness?opts.effectiveness.immunity:damageAbsorption(opts);
  if(absorption)return {damage:0,typeMod:null,beforeDefense:0,weatherMod:0,screenMod:0,abilityImmunity:absorption};
  const immune=opts.damaging&&(!opts.effectiveness&&!bypass&&(
    atk==='ground'&&defender.some(a=>['levitate','levitazione'].includes(a))||
    typeMod!==null&&typeMod<=0&&defender.some(a=>['wonder-guard','magidifesa'].includes(a)))||
    opts.allied===true&&defender.some(a=>['telepathy','telepatia'].includes(a)));
  if(immune)return {damage:0,typeMod:null,beforeDefense:0,weatherMod:0,screenMod:0};
  if(!opts.damaging||typeMod===null)return {damage:0,typeMod,beforeDefense:0,weatherMod:0,screenMod:0};
  if(opts.weather==='desertico'&&atk==='water')return {damage:0,typeMod,beforeDefense:0,weatherMod:-opts.rawSuccesses,screenMod:0};
  if(opts.weather==='temporale'&&atk==='fire')return {damage:0,typeMod,beforeDefense:0,weatherMod:-opts.rawSuccesses,screenMod:0};
  const beforeDefense=Math.max(0,opts.rawSuccesses);
  const afterDef=Math.max(0,beforeDefense-Math.max(0,opts.defense));
  let weatherMod=0;
  if(opts.weather==='sole-cocente'){
    if(atk==='fire')weatherMod=1;
    if(atk==='water')weatherMod=-1;
  }else if(opts.weather==='pioggia'){
    if(atk==='water')weatherMod=1;
    if(atk==='fire')weatherMod=-1;
  }else if(opts.weather==='neve'&&atk==='ice'){
    weatherMod=1;
  }else if(opts.weather==='desertico'&&atk==='fire'){
    weatherMod=2;
  }else if(opts.weather==='temporale'&&atk==='water'){
    weatherMod=2;
  }else if(opts.weather==='vento-misterioso'&&atk==='flying'){
    weatherMod=2;
  }
  let terrainMod=0;
  if(opts.terrain==='terrain-electric'&&atk==='electric')terrainMod=1;
  else if(opts.terrain==='terrain-grass'&&atk==='grass')terrainMod=1;
  else if(opts.terrain==='terrain-psychic'&&atk==='psychic')terrainMod=1;
  // Misty Terrain already removed Dragon Power before the roll. Attribute successes still apply.
  let screenMod=0;
  if(opts.category==='physical'&&opts.hasReflect)screenMod=-1;
  if(opts.category==='special'&&opts.hasLightScreen)screenMod=-1;
  const typed=opts.minimumOnHit&&afterDef===0?Math.max(0,1+Math.min(0,typeMod)):damageAfterType(afterDef,typeMod);
  if(opts.poolAdjustedEnvironment){weatherMod=Math.min(0,weatherMod);terrainMod=0;}
  const unadjusted=opts.minimumOnHit||opts.poolAdjustedEnvironment
    ?Math.max(0,(typed>0?Math.max(1,typed+weatherMod+terrainMod):0)+screenMod)
    :afterDef<=0?0:Math.max(0,typed+weatherMod+terrainMod+screenMod);
  const adjusted=adjustAbilityDamage(Math.max(0,unadjusted-(opts.shieldReduction??0)),{...opts,typeMod});
  return {damage:adjusted.damage,typeMod,beforeDefense,weatherMod:weatherMod+terrainMod,screenMod,
    ...(Object.keys(adjusted.changes).length?{abilityDamageAdjustments:adjusted.changes}:{})};
}

export function battlePainPenalty(hpCurrent:number,hpMax:number):number{
  if(hpMax<=0)return 0;
  return hpCurrent<=1?3:(2*hpCurrent<=hpMax?1:0);
}

export function statusSlug(raw:string):string{
  return raw.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
}

export function statusKeyFromLabel(label:string):string{
  const s=statusSlug(label);
  if(['avvelenato','avvelenata','avvelenamento','poisoned','poison'].includes(s))return 'poison';
  if(['intossicato','intossicata','intossicazione','badly-poisoned','toxic','avvelenamento-grave','iperavvelenamento'].includes(s))return 'toxic';
  if(['paralisi','paralizzato','paralizzata','paralysis'].includes(s))return 'paralysis';
  if(['sonno','addormentato','addormentata','sleep'].includes(s))return 'sleep';
  if(['congelato','congelata','congelamento','freeze','frozen'].includes(s))return 'freeze';
  if(['bruciatura-di-1-grado','bruciatura-di-primo-grado','ustione','ustionato','ustionata','bruciatura','bruciato','bruciata','burn','scottatura-i','scottatura-di-primo-grado'].includes(s))return 'burn';
  if(['bruciatura-di-2-grado','bruciatura-di-secondo-grado','second-degree-burn','majorburn','scottatura-ii','scottatura-di-secondo-grado'].includes(s))return 'majorBurn';
  if(['bruciatura-di-3-grado','bruciatura-di-terzo-grado','third-degree-burn','severeburn','scottatura-iii','scottatura-di-terzo-grado'].includes(s))return 'severeBurn';
  if(['confusione','confuso','confusa','confusion'].includes(s))return 'confusion';
  if(['tentennamento','flinch'].includes(s))return 'flinch';
  if(['innamoramento','infatuazione','attraction'].includes(s))return 'attraction';
  if(['inibizione','disable'].includes(s))return 'disable';
  return Object.hasOwn(BATTLE_CONDITIONS,label)?label:'';
}

export function escalateCondition(existing:string[],incoming:string):{final:string;remove:string[]}{
  const families=[['burn','majorBurn','severeBurn'],['poison','toxic']];
  for(const fam of families){
    const inIdx=fam.indexOf(incoming);
    if(inIdx===-1)continue;
    let maxExisting=-1;
    for(const e of existing){
      const idx=fam.indexOf(e);
      if(idx>maxExisting)maxExisting=idx;
    }
    if(maxExisting>=0){
      const nextIdx=Math.max(inIdx,Math.min(fam.length-1,maxExisting+1));
      return {final:fam[nextIdx],remove:fam.filter((_,i)=>i!==nextIdx)};
    }
  }
  return {final:incoming,remove:[]};
}

export function captureSealPool(itemName:string):number|null{
  const s=statusSlug(itemName);
  if(s==='poke-ball'||s==='pokeball')return 4;
  if(s==='mega-ball'||s==='megaball'||s==='great-ball')return 6;
  if(s==='ultra-ball'||s==='ultraball')return 8;
  return null;
}

const RANK_ORDER=['starter','principiante','beginner','dilettante','amateur','esperto','ace','professionista','pro','maestro','master','campione','champion'];

export function capturePreview(opts:{rank?:string;hpCurrent:number;hpMax:number;conditions:string[]}){
  const rank=progressionRankIndex(opts.rank);
  const difficulty=rank===null?null:([3,4,6,8,9,10][rank]??null);
  const hp=Math.max(0,opts.hpCurrent);
  const knockedOut=hp===0;
  const healthBonus=knockedOut?0:(hp===1?2:(opts.hpMax>0&&2*hp<=opts.hpMax?1:0));
  const uniqueConds=new Set(opts.conditions.map(statusKeyFromLabel).filter(Boolean));
  const bonus=knockedOut?0:healthBonus+uniqueConds.size;
  return {difficulty,bonus,knockedOut};
}

export function confusionPenaltyByRank(rank?:string):number{
  const idx=RANK_ORDER.indexOf(statusSlug(rank??''));
  return idx>=10?3:(idx>=5?2:1);
}

export function coverDefenseBonus(presetId?:string):{bonus:number;fullBlock:boolean}{
  if(presetId==='cover-quarter')return {bonus:1,fullBlock:false};
  if(presetId==='cover-half')return {bonus:2,fullBlock:false};
  if(presetId==='cover-three-quarter')return {bonus:3,fullBlock:false};
  if(presetId==='cover-full')return {bonus:0,fullBlock:true};
  return {bonus:0,fullBlock:false};
}

export function roundEndHazardDamage(weather:string|null,types:string):number{
  const list=types.split(/[\s/,;|]+/).map(typeKey).filter((t):t is string=>t!==null);
  if(['grandine','bufera'].includes(weather??'')&&!list.includes('ice'))return 1;
  if(weather==='tempesta-di-sabbia'&&!list.some(t=>t==='rock'||t==='ground'||t==='steel'))return 1;
  return 0;
}

export type TurnParticipant={
  key:string;active:boolean;isPokemon?:boolean;pokemonId?:number|null;inArena?:boolean;
  coverTurnDeferred?:boolean;initiative:number|null;turnOrder?:number;abilityInitiative?:number;initiativeBase?:number;
};

export function hasOrdinaryTurn(p:TurnParticipant):boolean{
  return p.active&&Boolean(p.isPokemon||p.pokemonId||(p.inArena&&!p.coverTurnDeferred));
}

export function orderedTurnKeys(participants:TurnParticipant[],trickRoom=false):string[]{
  const eligible=participants.filter(hasOrdinaryTurn);
  eligible.sort((a,b)=>{
    return (a.turnOrder??Infinity)-(b.turnOrder??Infinity)||
      (b.abilityInitiative??0)-(a.abilityInitiative??0)||
      Number(b.initiative!==null)-Number(a.initiative!==null)||
      (trickRoom?-1:1)*((b.initiative??-100)-(a.initiative??-100))||
      (b.initiativeBase??-100)-(a.initiativeBase??-100);
  });
  return eligible.map(p=>p.key);
}

/** Ported from pokelar_battle_damage_bonuses() in public/api/battle_rules.php */
export function computeDamageBonuses(opts:{
  attackType:string;
  attackerTypes:string;
  damaging:boolean;
  accuracy?:BattleRoll;
  highCritical?:boolean;
  declineCritical?:boolean;
  attackerAbilities?:string[];
  defenderAbilities?:string[];
  luckyChantActive?:boolean;
  infatuated?:boolean;
}):{stab:number;critical:number}{
  if(!opts.damaging)return {stab:0,critical:0};
  const atk=typeKey(opts.attackType);
  const attackerList=opts.attackerTypes.split(/[\s/,;|]+/).map(typeKey).filter((t):t is string=>t!==null);
  const stab=atk!==null&&attackerList.includes(atk)?1:0;
  if(!opts.accuracy||opts.declineCritical||opts.luckyChantActive||opts.infatuated){
    return {stab,critical:0};
  }
  const defAbs=opts.defenderAbilities??[];
  if(defAbs.includes('battle-armor')||defAbs.includes('lottascudo')||defAbs.includes('shell-armor')||defAbs.includes('guscioscudo')){
    return {stab,critical:0};
  }
  const atkAbs=opts.attackerAbilities??[];
  const superLuck=atkAbs.includes('super-luck')||atkAbs.includes('supersorte');
  const sniper=atkAbs.includes('sniper')||atkAbs.includes('cecchino');
  const margin=(opts.highCritical?2:3)-(superLuck?1:0);
  const eff=effectiveBattleSuccesses(opts.accuracy);
  const critical=eff>=(opts.accuracy.difficulty??1)+margin?(sniper?3:2):0;
  return {stab,critical};
}

export type ReactionRule={timing:'early'|'late';number:number};

/** Ported from pokelar_battle_reaction_rule() in public/api/battle_rules.php */
export function parseReactionRule(label:string|undefined|null):ReactionRule|null{
  if(!label)return null;
  const s=statusSlug(label);
  const m=s.match(/^(?:reazione|reaction)(?:-(tardiva|late))?-(\d+)$/);
  if(m)return {timing:m[1]?'late':'early',number:Number(m[2])};
  const late=s.match(/^late-reaction-(\d+)$/);
  if(late)return {timing:'late',number:Number(late[1])};
  return null;
}

export function checkReactionRule(rule:ReactionRule,parent:ReactionRule|null):void{
  if(!parent)return;
  if(rule.timing==='early'&&parent.timing==='late'){
    fail(409,'INVALID_REACTION_TIMING','Una Reazione normale non può rispondere a una Reazione tardiva.');
  }
  if(rule.timing===parent.timing&&rule.number<=parent.number){
    fail(409,'INVALID_REACTION_ORDER','Per controreagire nella stessa fase serve un numero di Reazione più alto.');
  }
}
