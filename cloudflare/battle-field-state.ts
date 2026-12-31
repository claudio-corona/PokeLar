/**
 * Pure TypeScript port of the remaining stateful planners in
 * public/api/battle_field_profiles.php:
 * - pokelar_battle_field_remove (lines 333-353)
 * - pokelar_battle_field_cleanup (lines 355-378)
 * - pokelar_battle_field_tick (lines 391-430)
 * - pokelar_battle_create_substitute (lines 444-456)
 *
 * Reuses attackEffectiveness / isGroundImmune (battle-attack-effectiveness.ts),
 * planV6Heal (battle-v6-healing.ts), planLiquidOoze (battle-followup-abilities.ts),
 * and abilitySlugs (battle-held.ts).
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 */

import {
  attackEffectiveness,
  isGroundImmune,
  type EffectivenessPokemon,
} from './battle-attack-effectiveness.ts';
import {planV6Heal,type V6HealPlan,type V6HealingCard,type V6HealingCombatEffect} from './battle-v6-healing.ts';
import {planLiquidOoze,type LiquidOozeHpChange} from './battle-followup-abilities.ts';
import {abilitySlugs} from './battle-held.ts';

export type FieldStateEffectRecord={
  key?:string;
  kind?:string;
  name?:string;
  team?:string;
  protectedKey?:string;
  linkedTarget?:string;
  targetPokemonId?:number|null;
  sourcePokemonId?:number|null;
  timingBlock?:boolean;
  healingActive?:boolean;
  lastTickRound?:number;
  rounds?:number|null;
  secret?:boolean;
  hp?:number;
  defenses?:Record<string,number>;
  fieldRule?:{
    kind?:string;
    effect?:string;
    terrain?:string;
    damageType?:string;
    damageDice?:number;
    groundImmuneExempt?:boolean;
    [key:string]:unknown;
  };
  [key:string]:unknown;
};

export type FieldStateParticipant={
  key:string;
  team:string;
  pokemonId?:number|null;
  active?:boolean;
  turnOrder?:number;
  fieldPlacement?:{
    position?:string;
    persistOnSwitch?:boolean;
    prior?:number;
  };
  [key:string]:unknown;
};

export type FieldStateCard=V6HealingCard&EffectivenessPokemon&{
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
  types?:string|null;
  derived?:Readonly<Record<string,number>>;
};

export type FieldStateFull={
  round:number;
  sceneEnded?:boolean;
  participants:Readonly<Record<string,FieldStateParticipant>>;
  effects?:Readonly<Record<string,FieldStateEffectRecord>>;
  combatEffects?:Readonly<Record<string,V6HealingCombatEffect&{ongoingDamage?:unknown}>>;
  fieldActions?:Readonly<Record<string,boolean>>;
  healing?:Readonly<Record<string,number>>;
  battleForms?:Readonly<Record<string,{mega?:unknown}>>;
};

function effectTypeOf(record:FieldStateEffectRecord):string{
  if(record.seed||record.fieldRule?.kind==='leechSeed')return 'leechSeed';
  if(typeof record.fieldRule?.effect==='string'&&record.fieldRule.effect!==''){
    return record.fieldRule.effect;
  }
  switch(record.kind){
    case 'screen': case 'Barriera': return 'forceField';
    case 'Pericolo': return 'entryHazard';
    case 'terrain': case 'Terreno': return 'terrain';
    case 'Sostituto': return 'substitute';
    default: return '';
  }
}

function cloneEffects(raw:FieldStateFull['effects']):Record<string,FieldStateEffectRecord>{
  const out:Record<string,FieldStateEffectRecord>={};
  for(const [k,v] of Object.entries(raw??{})){
    out[k]={...v,...(v.fieldRule?{fieldRule:{...v.fieldRule}}:{})};
  }
  return out;
}

function cloneCombatEffects(
  raw:FieldStateFull['combatEffects']
):Record<string,V6HealingCombatEffect&{ongoingDamage?:unknown}>{
  const out:Record<string,V6HealingCombatEffect&{ongoingDamage?:unknown}>={};
  for(const [k,v] of Object.entries(raw??{})){
    out[k]={...v};
  }
  return out;
}

function cloneParticipants(
  raw:FieldStateFull['participants']
):Record<string,FieldStateParticipant>{
  const out:Record<string,FieldStateParticipant>={};
  for(const [k,v] of Object.entries(raw)){
    out[k]={...v,...(v.fieldPlacement?{fieldPlacement:{...v.fieldPlacement}}:{})};
  }
  return out;
}

function resolveSuccesses(roll:number|readonly number[]|{successes?:number;faces?:readonly number[]}):number{
  if(typeof roll==='number')return Math.max(0,Math.trunc(roll));
  if(Array.isArray(roll))return roll.filter((f)=>typeof f==='number'&&f>=4).length;
  const obj=roll as {successes?:number;faces?:readonly number[]};
  if(typeof obj.successes==='number')return Math.max(0,Math.trunc(obj.successes));
  if(Array.isArray(obj.faces))return obj.faces.filter((f)=>typeof f==='number'&&f>=4).length;
  return 0;
}

/** Pure mirror of pokelar_battle_field_remove (battle_field_profiles.php:333-353). */
export function planFieldRemove(opts:{
  state:FieldStateFull;
  rule:{scope:string;remove:readonly string[]};
  source:Pick<FieldStateParticipant,'key'|'team'>;
  target:Pick<FieldStateParticipant,'key'|'team'>;
  choices?:{removeGlobalTerrain?:boolean};
}):
  |{status:'error';needsDecision:'removeGlobalTerrain';reason:string}
  |{
    status:'applied';
    removedKeys:string[];
    nextEffects:Record<string,FieldStateEffectRecord>;
    nextCombatEffects:Record<string,V6HealingCombatEffect&{ongoingDamage?:unknown}>;
  }{
  const {state,rule,source,target,choices={}}=opts;
  const scope=rule.scope;
  const removeSet=new Set(rule.remove);
  const nextEffects=cloneEffects(state.effects);
  const nextCombatEffects=cloneCombatEffects(state.combatEffects);
  const removedKeys:string[]=[];

  for(const [key,record] of Object.entries(nextEffects)){
    const type=effectTypeOf(record);
    if(!removeSet.has(type))continue;
    if(scope==='targetSide'&&(record.team??'')!==target.team)continue;
    if(scope==='userAndUserSide'){
      if(record.protectedKey&&record.protectedKey!==source.key)continue;
      if(type==='terrain'){
        if(choices.removeGlobalTerrain!==true){
          return {
            status:'error',
            needsDecision:'removeGlobalTerrain',
            reason:'Il Master deve confermare la rimozione del terreno globale.',
          };
        }
      }else if((record.team??'')!==source.team){
        continue;
      }
    }
    delete nextEffects[key];
    removedKeys.push(key);
  }

  if(scope==='userAndUserSide'&&removeSet.has('ongoingDamage')){
    if(nextCombatEffects[source.key]){
      delete nextCombatEffects[source.key].ongoingDamage;
    }
    for(const [key,record] of Object.entries(nextEffects)){
      if(record.timingBlock&&record.linkedTarget===source.key){
        delete nextEffects[key];
        removedKeys.push(key);
      }
    }
  }

  return {status:'applied',removedKeys,nextEffects,nextCombatEffects};
}

/** Pure mirror of pokelar_battle_field_cleanup (battle_field_profiles.php:355-378). */
export function planFieldCleanup(opts:{
  state:FieldStateFull;
  cardsByPokemonId:Readonly<Record<string,Pick<FieldStateCard,'hpCurrent'>>>;
}):{
  nextEffects:Record<string,FieldStateEffectRecord>;
  nextParticipants:Record<string,FieldStateParticipant>;
  nextFieldActions:Record<string,boolean>|undefined;
}{
  const {state,cardsByPokemonId}=opts;
  const ended=Boolean(state.sceneEnded);
  const nextEffects=cloneEffects(state.effects);
  const nextParticipants=cloneParticipants(state.participants);
  const nextFieldActions=ended?undefined:{...(state.fieldActions??{})};

  if(ended){
    for(const [key,record] of Object.entries(nextEffects)){
      if(record.fieldRule)delete nextEffects[key];
    }
    for(const member of Object.values(nextParticipants)){
      if(member.fieldPlacement){
        if(member.fieldPlacement.prior!==undefined)member.turnOrder=member.fieldPlacement.prior;
        else delete member.turnOrder;
        delete member.fieldPlacement;
      }
    }
  }

  for(const [key,record] of Object.entries(nextEffects)){
    const target=record.protectedKey;
    if(!target||!record.fieldRule)continue;
    const member=nextParticipants[target];
    const hp=member?.pokemonId?(cardsByPokemonId[String(member.pokemonId)]?.hpCurrent??0):0;
    if(
      !member?.active||
      hp<=0||
      (record.targetPokemonId!==undefined&&record.targetPokemonId!==null&&record.targetPokemonId!==member.pokemonId)
    ){
      delete nextEffects[key];
    }
  }

  for(const member of Object.values(nextParticipants)){
    if(!member.active&&member.fieldPlacement&&!member.fieldPlacement.persistOnSwitch){
      if(member.fieldPlacement.prior!==undefined)member.turnOrder=member.fieldPlacement.prior;
      else delete member.turnOrder;
      delete member.fieldPlacement;
    }
  }

  return {nextEffects,nextParticipants,nextFieldActions};
}

/** Pure mirror of pokelar_battle_create_substitute (battle_field_profiles.php:444-456). */
export function planCreateSubstitute(opts:{
  state:Pick<FieldStateFull,'effects'>;
  payer:Pick<FieldStateParticipant,'key'|'pokemonId'>;
  payerHpCurrent:number;
  recipient:Pick<FieldStateParticipant,'key'|'team'|'pokemonId'>;
  recipientDerived?:Readonly<Record<string,number>>;
  cost?:number;
  hp?:number;
  masterExceptional?:boolean;
}):
  |{status:'error';needsMasterException?:boolean;reason:string}
  |{
    status:'applied';
    effectKey:string;
    hpCost:number;
    nextEffects:Record<string,FieldStateEffectRecord>;
  }{
  const cost=opts.cost??2;
  const hp=opts.hp??2;
  const masterExceptional=Boolean(opts.masterExceptional);
  if(opts.payerHpCurrent<=0){
    return {status:'error',reason:'Sostituto richiede un Pokémon cosciente.'};
  }
  const hasExisting=Object.values(opts.state.effects??{}).some(
    (e)=>e.kind==='Sostituto'&&e.protectedKey===opts.recipient.key
  );
  if((hasExisting||opts.payerHpCurrent<=cost)&&!masterExceptional){
    return {
      status:'error',
      needsMasterException:true,
      reason:'Il Master deve autorizzare il costo che causa KO o la sostituzione dell’esca.',
    };
  }
  const nextEffects=cloneEffects(opts.state.effects);
  const effectKey=`substitute:${opts.recipient.key}`;
  const defenses:Record<string,number>={};
  if(typeof opts.recipientDerived?.defense==='number')defenses.defense=opts.recipientDerived.defense;
  if(typeof opts.recipientDerived?.specialDefense==='number')defenses.specialDefense=opts.recipientDerived.specialDefense;
  nextEffects[effectKey]={
    key:effectKey,
    kind:'Sostituto',
    name:'Sostituto',
    team:opts.recipient.team,
    protectedKey:opts.recipient.key,
    targetPokemonId:opts.recipient.pokemonId??null,
    rounds:null,
    secret:false,
    hp,
    defenses,
    fieldRule:{kind:'substituteDecoy'},
  };
  return {status:'applied',effectKey,hpCost:cost,nextEffects};
}

export type FieldTickRoll=number|readonly number[]|{successes?:number;faces?:readonly number[]};

export type FieldTickEntry=
  |{kind:'terrainHeal';name:string;key:string;healing:V6HealPlan}
  |{
    kind:'periodic';
    effectKey:string;
    name:string;
    key:string;
    damage:number;
    roll:FieldTickRoll;
    healing?:V6HealPlan;
    liquidOoze?:LiquidOozeHpChange;
  };

/** Pure mirror of pokelar_battle_field_tick (battle_field_profiles.php:391-430). */
export function planFieldTick(opts:{
  state:FieldStateFull;
  cardsByPokemonId:Readonly<Record<string,FieldStateCard>>;
  rollsByEffectKey?:Readonly<Record<string,FieldTickRoll>>;
  roller?:(dice:number,effectKey:string)=>FieldTickRoll;
}):{
  results:FieldTickEntry[];
  pendingRolls:Array<{effectKey:string;name:string;dice:number}>;
  nextEffects:Record<string,FieldStateEffectRecord>;
  nextHealing:Record<string,number>;
  nextCardsByPokemonId:Record<string,FieldStateCard>;
}{
  const {state,rollsByEffectKey={},roller}=opts;
  const cleaned=planFieldCleanup({state,cardsByPokemonId:opts.cardsByPokemonId});
  const nextEffects=cloneEffects(cleaned.nextEffects);
  let nextHealing={...(state.healing??{})};
  const nextCardsByPokemonId:Record<string,FieldStateCard>={};
  for(const [k,v] of Object.entries(opts.cardsByPokemonId)){
    nextCardsByPokemonId[k]={...v};
  }
  const results:FieldTickEntry[]=[];
  const pendingRolls:Array<{effectKey:string;name:string;dice:number}>=[];

  for(const [key,record] of Object.entries(nextEffects)){
    const rule=record.fieldRule;
    if(!rule)continue;
    const effect=rule.effect??rule.kind;
    if(
      effect==='terrain'&&
      rule.terrain==='grass'&&
      record.healingActive&&
      record.lastTickRound!==state.round
    ){
      record.lastTickRound=state.round;
      for(const member of Object.values(state.participants)){
        if(!member.active||!member.pokemonId||member.team!==record.team)continue;
        const cKey=String(member.pokemonId);
        const card=nextCardsByPokemonId[cKey];
        const heal=planV6Heal({
          state:{...state,healing:nextHealing},
          member,
          card,
          amount:1,
          complete:false,
          revive:false,
        });
        nextHealing=heal.nextHealing;
        if(card&&heal.delta!==0)nextCardsByPokemonId[cKey]={...card,hpCurrent:heal.after};
        results.push({kind:'terrainHeal',name:record.name??'Campo Erboso',key:member.key,healing:heal});
      }
      continue;
    }

    if((effect!=='periodicDamage'&&effect!=='leechSeed')||record.lastTickRound===state.round){
      continue;
    }
    const dice=Math.max(0,rule.damageDice??0);
    const candidates=Object.values(state.participants).filter((member)=>{
      if(!member.active||!member.pokemonId)return false;
      if(effect==='leechSeed'&&record.targetPokemonId!==member.pokemonId)return false;
      const card=nextCardsByPokemonId[String(member.pokemonId)];
      if(!card||card.hpCurrent<=0)return false;
      if(rule.groundImmuneExempt&&isGroundImmune(card))return false;
      const slugs=abilitySlugs(card.abilities);
      if(slugs.includes('magic-guard')||slugs.includes('magicscudo'))return false;
      return true;
    });
    if(candidates.length===0){
      record.lastTickRound=state.round;
      continue;
    }
    const roll=Object.hasOwn(rollsByEffectKey,key)
      ?rollsByEffectKey[key]
      :(roller?roller(dice,key):undefined);
    if(roll===undefined){
      pendingRolls.push({effectKey:key,name:record.name??key,dice});
      continue;
    }
    record.lastTickRound=state.round;
    const successes=resolveSuccesses(roll);
    for(const member of candidates){
      const cKey=String(member.pokemonId);
      const card=nextCardsByPokemonId[cKey];
      const damageType=rule.damageType??'typeless';
      const modifier=damageType==='typeless'
        ?0
        :attackEffectiveness({
          move:{type:damageType,category:'special'},
          rules:{},
          attacker:{},
          target:card,
        }).modifier;
      if(modifier===null)continue;
      const raw=Math.max(0,successes+modifier);
      const before=card.hpCurrent;
      const after=Math.max(0,before-raw);
      const actual=before-after;
      nextCardsByPokemonId[cKey]={...card,hpCurrent:after};
      const entry:FieldTickEntry={
        kind:'periodic',
        effectKey:key,
        name:record.name??key,
        key:member.key,
        damage:actual,
        roll,
      };
      if(effect==='leechSeed'){
        for(const source of Object.values(state.participants)){
          if(!source.active||source.pokemonId!==record.sourcePokemonId)continue;
          const sKey=String(source.pokemonId);
          const sCard=nextCardsByPokemonId[sKey];
          if(!sCard||sCard.hpCurrent<=0)break;
          const ooze=planLiquidOoze({
            source:{key:source.key,pokemonId:source.pokemonId??null},
            target:{abilities:card.abilities},
            attacker:{abilities:sCard.abilities,hpCurrent:sCard.hpCurrent},
            rules:{mechanicsProfile:{mechanics:[{...rule,kind:rule.kind??''}]}},
            lost:actual,
          });
          if(ooze){
            entry.liquidOoze=ooze;
            nextCardsByPokemonId[sKey]={...sCard,hpCurrent:Math.max(0,sCard.hpCurrent+ooze.delta)};
          }else{
            const heal=planV6Heal({
              state:{...state,healing:nextHealing},
              member:source,
              card:sCard,
              amount:actual,
              complete:false,
              revive:false,
            });
            nextHealing=heal.nextHealing;
            if(heal.delta!==0)nextCardsByPokemonId[sKey]={...sCard,hpCurrent:heal.after};
            entry.healing=heal;
          }
          break;
        }
      }
      results.push(entry);
    }
  }

  const finalCleaned=planFieldCleanup({
    state:{...state,effects:nextEffects},
    cardsByPokemonId:nextCardsByPokemonId,
  });

  return {
    results,
    pendingRolls,
    nextEffects:finalCleaned.nextEffects,
    nextHealing,
    nextCardsByPokemonId,
  };
}
