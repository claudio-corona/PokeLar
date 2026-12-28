/**
 * Pure TypeScript port of ability selection planners from
 * public/api/battle_ability_selection.php:
 * - pokelar_battle_selected_abilities (lines 4-8)
 * - pokelar_battle_abilities_ready (lines 17-23)
 * - pokelar_battle_require_ability (lines 25-28)
 * - pokelar_battle_select_ability (lines 30-55)
 * - pokelar_battle_ability_selection_view (lines 57-97)
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 */

export type AbilityOption={
  id:number;
  name:string;
  slug?:string;
  nameEn?:string;
  isActive?:boolean;
  [key:string]:unknown;
};

export type AbilitySelectionEntry={
  ability:AbilityOption;
  selectedBy:number|string;
};

export type AbilitySelectionMember={
  pokemonId?:number|null;
  trainerId?:number|null;
};

export type AbilitySelectionState={
  participants?:Readonly<Record<string,AbilitySelectionMember>>;
  abilitySelections?:Readonly<Record<string,AbilitySelectionEntry>>;
};

export type AbilitySelectionPokemonRow={
  id:number;
  name:string;
  trainer_id:number|null;
  trainer_type:string|null;
  options:readonly AbilityOption[];
};

export type AbilitySelectionViewRow={
  pokemonId:number;
  name:string;
  required:boolean;
  canSelect:boolean;
  locked:boolean;
  selectedId:number|null;
  selectedName:string|null;
  options:Array<{id:number;name:string}>;
};

/** Pure mirror of pokelar_battle_selected_abilities (battle_ability_selection.php:4-8). */
export function getSelectedAbilities(
  state:AbilitySelectionState,
  pokemonId:number
):AbilityOption[]{
  const entry=state.abilitySelections?.[String(pokemonId)]?.ability;
  return entry?[{...entry,isActive:true}]:[];
}

/** Pure mirror of pokelar_battle_abilities_ready (battle_ability_selection.php:17-23). */
export function areBattleAbilitiesReady(state:AbilitySelectionState):boolean{
  for(const member of Object.values(state.participants??{})){
    if(member.pokemonId&&getSelectedAbilities(state,member.pokemonId).length===0){
      return false;
    }
  }
  return true;
}

/** Pure mirror of pokelar_battle_require_ability (battle_ability_selection.php:25-28). */
export function requireBattleAbility(
  state:AbilitySelectionState,
  pokemonId:number
):{ok:true}|{ok:false;reason:string}{
  if(getSelectedAbilities(state,pokemonId).length===0){
    return {ok:false,reason:'Scegli l’abilità del Pokémon per questa lotta prima di farlo entrare in campo.'};
  }
  return {ok:true};
}

/** Pure mirror of pokelar_battle_select_ability (battle_ability_selection.php:30-55). */
export function planSelectAbility(opts:{
  state:AbilitySelectionState;
  actor:{id?:number|string|null;role?:string;trainer_id?:number|null};
  status:string;
  pokemonId:unknown;
  abilityId:unknown;
  pokemon:AbilitySelectionPokemonRow|null|undefined;
}):
  |{status:'error';code:number;reason:string}
  |{
    status:'selected';
    event:{kind:'select_ability';key:null;trainerId:number|null;label:string;public:false};
    nextAbilitySelections:Record<string,AbilitySelectionEntry>;
  }{
  const {state,actor,status,pokemonId,abilityId,pokemon}=opts;
  if(!['draft','active','paused'].includes(status)){
    return {status:'error',code:409,reason:'La selezione delle abilità è conclusa.'};
  }
  if(
    typeof pokemonId!=='number'||!Number.isInteger(pokemonId)||pokemonId<1||
    typeof abilityId!=='number'||!Number.isInteger(abilityId)||abilityId<1
  ){
    return {status:'error',code:400,reason:'Scegli un Pokémon e una sua abilità.'};
  }
  if(!pokemon||pokemon.id!==pokemonId){
    return {status:'error',code:404,reason:'Pokémon non disponibile.'};
  }
  const participants=Object.values(state.participants??{});
  const registered=participants.some((m)=>(m.pokemonId??0)===pokemonId);
  const owner=pokemon.trainer_id??0;
  const isPlayer=pokemon.trainer_type==='PG';
  const represented=participants.some((m)=>(m.trainerId??0)===owner);
  const authorized=isPlayer
    ?actor.role!=='master'&&owner>0&&owner===(actor.trainer_id??0)&&represented
    :actor.role==='master'&&registered;
  if(!authorized){
    return {
      status:'error',
      code:403,
      reason:isPlayer
        ?'L’abilità dei Pokémon di un PG viene scelta dal loro giocatore.'
        :'Il Master sceglie per PNG e Pokémon selvatici.',
    };
  }

  const nextAbilitySelections:Record<string,AbilitySelectionEntry>={};
  for(const [k,v] of Object.entries(state.abilitySelections??{})){
    nextAbilitySelections[k]={ability:{...v.ability},selectedBy:v.selectedBy};
  }
  const previous=nextAbilitySelections[String(pokemonId)]?.ability??null;
  if(previous&&status!=='draft'){
    if(previous.id!==abilityId){
      return {
        status:'error',
        code:409,
        reason:'L’abilità scelta è bloccata per tutta la lotta, anche dopo un ritiro.',
      };
    }
    return {
      status:'selected',
      event:{kind:'select_ability',key:null,trainerId:owner||null,label:'Abilità già selezionata',public:false},
      nextAbilitySelections,
    };
  }

  const chosen=pokemon.options.find((opt)=>opt.id===abilityId&&opt.name.trim()!=='');
  if(!chosen){
    return {status:'error',code:400,reason:'Questa abilità non è posseduta dal Pokémon.'};
  }
  nextAbilitySelections[String(pokemonId)]={
    ability:{...chosen,isActive:true},
    selectedBy:actor.id??0,
  };
  return {
    status:'selected',
    event:{
      kind:'select_ability',
      key:null,
      trainerId:owner||null,
      label:`${pokemon.name} · abilità scelta: ${chosen.name}`,
      public:false,
    },
    nextAbilitySelections,
  };
}

/** Pure mirror of pokelar_battle_ability_selection_view (battle_ability_selection.php:57-97). */
export function buildAbilitySelectionView(opts:{
  state:AbilitySelectionState;
  master:boolean;
  trainerId:number;
  status:string;
  rows:readonly AbilitySelectionPokemonRow[];
  extraIds?:readonly number[];
}):AbilitySelectionViewRow[]{
  const {state,master,trainerId,status,rows}=opts;
  const required=new Set<number>();
  for(const member of Object.values(state.participants??{})){
    if(member.pokemonId)required.add(member.pokemonId);
  }
  const ids=new Set<number>(required);
  if(!master&&trainerId>0){
    for(const id of opts.extraIds??[])ids.add(id);
  }
  const byId=new Map<number,AbilitySelectionPokemonRow>();
  for(const row of rows)byId.set(row.id,row);

  const out:AbilitySelectionViewRow[]=[];
  for(const id of ids){
    const p=byId.get(id);
    if(!p)continue;
    const own=!master&&trainerId>0&&(p.trainer_id??0)===trainerId;
    if(!master&&!own)continue;
    const canSelect=p.trainer_type==='PG'?own:master;
    const selected=state.abilitySelections?.[String(id)]?.ability??null;
    out.push({
      pokemonId:id,
      name:p.name,
      required:required.has(id),
      canSelect,
      locked:status!=='draft'&&selected!==null,
      selectedId:selected?.id??null,
      selectedName:selected?.name??null,
      options:canSelect
        ?p.options.filter((o)=>o.name.trim()!=='').map((o)=>({id:o.id,name:o.name}))
        :[],
    });
  }
  return out;
}
