import {trainerSkillEntries,canonicalSkill,pokemonSkillGroups,skillLabel,skillValue,type TrainerSkillProfile} from '../src/data/pokeroleSkills.ts';
import {projectItemTraits,trainerAttributeFields,type ItemProgression} from './item-progression.ts';
import {progressionRankIndex} from './battle-progression-helpers.ts';
import {fail} from './auth.ts';

type Effect=Parameters<typeof projectItemTraits>[1][number];
export type RollProfile={
  profile:string|null;progression:string|null;rank:string|null;vitals:string;
  clockRevision:number|null;effects:string|null;hour:number|null
};
// Il rango dell'allenatore è la colonna autorevole trainers.rank (campo unico, come in
// PHP rank_label); lo specchio team_settings.rank_index non è più letto da questa
// proiezione né da altri lettori regolamentari.
export const profileColumns=`p.profile,coalesce(nullif(r.state->'$.trainer.progression','null'),g.profile) progression,
  tr.rank rank,r.state->'$.trainer' vitals,k.revision clockRevision,k.effects,k.hour`;
export const profileJoins=`LEFT JOIN scene_trainer_roll_profiles p ON p.campaign=r.campaign AND p.trainer=r.trainer
  LEFT JOIN trainers tr ON tr.campaign=r.campaign AND tr.id=r.trainer
  LEFT JOIN item_progression g ON g.campaign=r.campaign AND g.subject=r.trainer AND g.kind='trainer'
  LEFT JOIN campaign_clock k ON k.campaign=r.campaign`;

export function trainerRollSheet(profile:RollProfile,trainerId:string){
  if(!profile.profile)return null;
  const trainer=JSON.parse(profile.profile) as TrainerSkillProfile;
  if(profile.progression){
    const base=JSON.parse(profile.progression) as ItemProgression;
    const records=JSON.parse(profile.effects??'[]') as {state:string;pokemon_id:number|null;trainer_id:number;
      expire_hour:number|null;effect_json:string}[];
    const effects:Effect[]=records.filter(e=>e.state==='active'&&e.pokemon_id==null&&String(e.trainer_id)===trainerId&&
      (profile.hour===null||e.expire_hour===null||e.expire_hour>profile.hour)).map(e=>JSON.parse(e.effect_json));
    trainer.socialStats={...trainer.socialStats,...projectItemTraits(base,effects,'social',false)};
    const attributes=projectItemTraits(base,effects,'attributes',false);
    trainer.stats={...trainer.stats,...Object.fromEntries(Object.entries(attributes).map(([field,value])=>[trainerAttributeFields[field],value]))};
  }
  return trainer;
}

export function trainerTest(profile:RollProfile,trainerId:string,skill:unknown){
  if(typeof skill!=='string')return null;
  const key=canonicalSkill(skill);
  const trainer=key?trainerRollSheet(profile,trainerId):null;
  if(!trainer)return null;
  const stat=trainerSkillEntries(trainer).find(row=>row.key===key);
  if(!stat)return null;
  const ownerRank=progressionRankIndex(profile.rank);
  const bonus=ownerRank!==null&&ownerRank>=6?2:0;
  const pool=stat.baseAttrVal+stat.value+bonus;
  if(!Number.isSafeInteger(pool)||pool<1||pool>50)return null;
  return {pool,formula:`${stat.baseAttrName} ${stat.baseAttrVal} + ${stat.name} ${stat.value}${bonus?' + grado '+bonus:''} = ${pool}d6`};
}

export type HostedPokemon={id:number;index:number;profile:string;vitals:string;progression:string|null;rank:number|null};
const pokemonAttributes:Record<string,string>={str:'Forza',dex:'Destrezza',vit:'Vitalità',spe:'Speciale',ins:'Intuito',
  tough:'Grinta',cool:'Classe',beauty:'Bellezza',cute:'Grazia',clever:'Acume'};

export function pokemonTest(host:HostedPokemon,device:RollProfile,attribute:unknown,skill:unknown){
  if(typeof attribute!=='string'||!Object.hasOwn(pokemonAttributes,attribute)||typeof skill!=='string')return null;
  const key=canonicalSkill(skill);
  if(!key||!pokemonSkillGroups.some(group=>group.keys.includes(key)))return null;
  const profile=JSON.parse(host.profile) as {
    name:string;nickname?:string;stats:Record<string,number>;socialStats:Record<string,number>;skills:Record<string,number>
  };
  let values={...profile.stats,...profile.socialStats};
  if(host.progression){
    const base=JSON.parse(host.progression) as ItemProgression;
    const records=JSON.parse(device.effects??'[]') as {state:string;pokemon_id:number|null;expire_hour:number|null;effect_json:string}[];
    const effects:Effect[]=records.filter(e=>e.state==='active'&&Number(e.pokemon_id)===host.id&&
      (device.hour===null||e.expire_hour===null||e.expire_hour>device.hour)).map(e=>JSON.parse(e.effect_json));
    values={...values,...projectItemTraits(base,effects,'attributes',true),...projectItemTraits(base,effects,'social',true)};
  }
  const value=values[attribute],points=skillValue(profile.skills??{},key);
  const bonus=host.rank!==null&&host.rank>=6?2:0;
  const pool=value+points+bonus;
  if(!Number.isSafeInteger(pool)||pool<1||pool>50)return null;
  return {pokemonId:host.id,pokemonName:profile.nickname||profile.name,attribute,skill:key,pool,
    formula:`${pokemonAttributes[attribute]} ${value} + ${skillLabel(key)} ${points}${bonus?' + grado '+bonus:''} = ${pool}d6`};
}

function faces(pool:number){
  const values:number[]=[];
  const samples=new Uint8Array(pool*2);
  while(values.length<pool){
    crypto.getRandomValues(samples);
    for(const byte of samples){
      if(byte>=252)continue;
      values.push(byte%6+1);
      if(values.length===pool)break;
    }
  }
  return values;
}

export function entityTestRoll(input:unknown,profile:RollProfile,trainerId:string,
  test:{pool:number;difficulty:number;label:string;formula?:string},host?:HostedPokemon){
  const roll=(input??{mode:'digital'}) as {mode?:string;dice?:number[];successes?:number;pushFate?:boolean};
  if(!roll||typeof roll!=='object'||Array.isArray(roll)||typeof roll.mode!=='string'||
    !['digital','physical','successes'].includes(roll.mode)||roll.pushFate!==undefined&&typeof roll.pushFate!=='boolean'||
    Object.keys(roll).some(key=>!['mode','pushFate',...(roll.mode==='physical'?['dice']:roll.mode==='successes'?['successes']:[])].includes(key)))
    fail(400,'INVALID_ENTITY_ROLL');
  const {pool,difficulty,label,formula}=test;
  const dice=roll.mode==='digital'?faces(pool):roll.mode==='physical'?roll.dice:[];
  if(!Array.isArray(dice)||roll.mode==='physical'&&dice.length!==pool||dice.some(n=>!Number.isInteger(n)||n<1||n>6))
    fail(400,'INVALID_ENTITY_DICE');
  const raw=roll.mode==='successes'?roll.successes:dice.filter(n=>n>=4).length;
  if(typeof raw!=='number'||!Number.isInteger(raw)||raw<0||raw>pool)fail(400,'INVALID_ENTITY_SUCCESSES');
  const vitals=JSON.parse(host?.vitals??profile.vitals) as {hpCurrent:number;willCurrent:number};
  const useWill=roll.pushFate===true;
  if(useWill&&(!(vitals.hpCurrent>0)||!(vitals.willCurrent>0)))fail(409,'WILL_UNAVAILABLE','Volontà insufficiente.');
  const successes=raw+(useWill?1:0);
  const critical=successes===0&&roll.mode!=='successes'&&dice.includes(1);
  const outcome=successes>=difficulty?'success':critical?'critical_failure':'failure';
  const will=useWill?{before:vitals.willCurrent,after:vitals.willCurrent-1,spent:1,automatic:1,
    protected:true,trainerId:Number(trainerId),pokemonId:host?.id??null}:null;
  return {pool,difficulty,label,formula,dice,successes,outcome,rollMode:roll.mode,
    ...(roll.mode!=='digital'?{reported:true}:{}),
    ...(will?{will,automatic:1,willFate:true,rawSuccesses:raw}:{})};
}
