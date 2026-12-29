/**
 * Pure TypeScript planners for end-of-scene final snapshots, Will KO settlement,
 * and battle DEX identity/grant guards.
 *
 * Ports:
 * - public/api/battle_rules.php:821-847 (pokelar_battle_snapshot_final, pokelar_battle_end_scene_will)
 * - public/api/battle_routes.php:5041-5053 (pokelar_battle_dex_identity, pokelar_battle_dex_granted, pokelar_battle_grant_dex)
 *
 * Purity contract:
 * - No D1, R2, network, filesystem, RNG, or clock access.
 * - Never mutates caller-supplied objects.
 */

export const FINAL_SNAPSHOT_FIELDS=[
  'name',
  'species',
  'spriteUrl',
  'dexNumber',
  'types',
  'rank',
  'hpCurrent',
  'hpMax',
  'willCurrent',
  'willMax',
  'statusCondition',
  'pokeballItemId',
  'pokeballName',
  'pokeballImageUrl',
  'heldItemName',
  'stats',
  'skills',
  'moves',
  'abilities',
  'derived',
  'trainingPoints',
] as const;

export type FinalSnapshotField=(typeof FINAL_SNAPSHOT_FIELDS)[number];

export type CloseoutParticipant={
  key:string;
  name?:string;
  pokemonId?:number|null;
  sourceId?:number|null;
  active?:boolean;
  modifiers?:string[];
  pokemon?:Record<string,unknown>;
  [key:string]:unknown;
};

export type CloseoutState={
  participants:Readonly<Record<string,CloseoutParticipant|undefined>>;
  will?:Readonly<Record<string,{spentLast?:boolean}|undefined>>;
  moduleRules?:Readonly<{DEX?:string}>;
  dexGrants?:Readonly<Record<string,Readonly<Record<string,number|undefined>>|undefined>>;
};

export type EndSceneWillKnockout={
  key:string;
  name:string;
  targetTable:'trainer_pokemon'|'trainers';
  sourceId:number;
};

/**
 * Pure port of pokelar_battle_snapshot_final (public/api/battle_rules.php:821-832).
 * Clears modifiers on all participants and projects the whitelisted Pokémon card fields.
 */
export function planSnapshotFinal(opts:{
  participants:Readonly<Record<string,CloseoutParticipant|undefined>>;
  cardsByPokemonId:Readonly<Record<string,Readonly<Record<string,unknown>>|undefined>>;
}):Record<string,CloseoutParticipant>{
  const next:Record<string,CloseoutParticipant>={};
  for(const [key,member] of Object.entries(opts.participants)){
    if(!member)continue;
    const updated:CloseoutParticipant={...member,modifiers:[]};
    if(member.pokemonId){
      const card=opts.cardsByPokemonId[String(member.pokemonId)];
      if(card){
        const projected:Record<string,unknown>={};
        for(const field of FINAL_SNAPSHOT_FIELDS){
          if(Object.prototype.hasOwnProperty.call(card,field)){
            projected[field]=card[field];
          }
        }
        updated.pokemon=projected;
      }
    }
    next[key]=updated;
  }
  return next;
}

/**
 * Pure port of pokelar_battle_end_scene_will (public/api/battle_rules.php:834-847).
 * Returns participants knocked out because they spent their last Will point and still have HP > 0.
 */
export function planEndSceneWill(opts:{
  state:CloseoutState;
  vitalsByKey:Readonly<Record<string,{hpCurrent:number;willCurrent:number}|null|undefined>>;
}):{
  knockouts:EndSceneWillKnockout[];
  knockedOutNames:string[];
}{
  const knockouts:EndSceneWillKnockout[]=[];
  const knockedOutNames:string[]=[];
  for(const [key,participant] of Object.entries(opts.state.participants)){
    if(!participant)continue;
    if(!opts.state.will?.[key]?.spentLast)continue;
    const vitals=opts.vitalsByKey[key];
    if(!vitals||vitals.hpCurrent<=0||vitals.willCurrent>0)continue;
    if(!participant.sourceId||participant.sourceId<=0)continue;
    const name=String(participant.name??'');
    knockouts.push({
      key,
      name,
      targetTable:participant.pokemonId?'trainer_pokemon':'trainers',
      sourceId:participant.sourceId,
    });
    knockedOutNames.push(name);
  }
  return {knockouts,knockedOutNames};
}

/**
 * Pure port of pokelar_battle_dex_identity (public/api/battle_routes.php:5041-5044).
 */
export function battleDexIdentity(state:Pick<CloseoutState,'participants'>,key:string):number|null{
  const p=state.participants[key];
  if(!p?.active)return null;
  return typeof p.pokemonId==='number'&&Number.isInteger(p.pokemonId)&&p.pokemonId>0?p.pokemonId:null;
}

/**
 * Pure port of pokelar_battle_dex_granted (public/api/battle_routes.php:5045-5048).
 */
export function isBattleDexGranted(state:CloseoutState,trainer:number,key:string):boolean{
  const id=battleDexIdentity(state,key);
  if(id===null)return false;
  if((state.moduleRules?.DEX??'approval')==='blocked')return false;
  return state.dexGrants?.[String(trainer)]?.[key]===id;
}

/**
 * Pure port of pokelar_battle_grant_dex (public/api/battle_routes.php:5049-5053).
 */
export function planGrantDex(opts:{
  state:CloseoutState;
  trainer:number;
  key:string;
  identity:number;
}):
  |{ok:false;status:403;reason:'Bersaglio DEX non disponibile.'}
  |{ok:true;dexGrants:Record<string,Record<string,number>>}{
  const {state,trainer,key,identity}=opts;
  if(
    !Number.isInteger(trainer)
    ||trainer<1
    ||identity!==battleDexIdentity(state,key)
    ||(state.moduleRules?.DEX??'approval')==='blocked'
  ){
    return {ok:false,status:403,reason:'Bersaglio DEX non disponibile.'};
  }
  const dexGrants:Record<string,Record<string,number>>={};
  for(const [trainerKey,entries] of Object.entries(state.dexGrants??{})){
    if(!entries)continue;
    const copied:Record<string,number>={};
    for(const [participantKey,val] of Object.entries(entries)){
      if(typeof val==='number'){
        copied[participantKey]=val;
      }
    }
    dexGrants[trainerKey]=copied;
  }
  const tKey=String(trainer);
  dexGrants[tKey]={...(dexGrants[tKey]??{}),[key]:identity};
  return {ok:true,dexGrants};
}
