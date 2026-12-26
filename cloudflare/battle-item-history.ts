// Pure TypeScript port of the pure core of public/api/battle_item_history.php.
// Pure functions only: zero D1/PDO/network/filesystem/RNG access and zero input mutation.

export type ItemHistoryEvent={
  id:number|string;
  round:number;
  team:string;
  user:number|null;
  recipient:number|null;
  name:string;
  outcome:string;
  quantity:number;
  belch?:boolean;
  recycled?:boolean;
  berryRule?:Record<string,unknown>;
  potionUnits?:number;
  medicineRule?:Record<string,unknown>;
  useProfile?:Record<string,unknown>;
  [key:string]:unknown;
};

export type ItemHistoryParticipant={
  key:string;
  team:string;
  pokemonId?:number|null;
  trainerId?:number|null;
  active?:boolean;
};

export type ItemHistoryState={
  round:number;
  itemHistory?:readonly ItemHistoryEvent[];
  itemEmbargo?:{
    pokemon?:Readonly<Record<string,boolean>>;
    trainer?:Readonly<Record<string,boolean>>;
  };
  fieldHasItemRestriction?:boolean;
  recycleUses?:Readonly<Record<string,number>>;
  teaActions?:Readonly<Record<string,{
    targets?:Readonly<Record<string,boolean>>;
    owners?:Readonly<Record<string,boolean>>;
  }>>;
};

export type TeaHeldItem={
  heldItemName:string;
  heldInventoryId?:number|null;
  [key:string]:unknown;
};

export type TeaBagRow={
  id:number|string;
  trainerId:number;
  itemName:string;
  quantity:number;
  [key:string]:unknown;
};

export type TeaPreview={
  held:Record<string,TeaHeldItem>;
  bag:Record<string,TeaBagRow>;
};

export type TeaUsePlan=
  |{ok:false;reason:string}
  |{
    ok:true;
    discardedHeld:Array<{memberKey:string;item:TeaHeldItem}>;
    discardedBag:Array<{row:TeaBagRow;quantity:number}>;
    markTarget:string;
    markOwner:number|null;
  };

export function createItemHistoryEvent(
  state:Pick<ItemHistoryState,'round'|'itemHistory'>,
  user:Pick<ItemHistoryParticipant,'team'|'pokemonId'>,
  recipient:Pick<ItemHistoryParticipant,'pokemonId'>,
  name:string,
  outcome:string,
  quantity=1,
  extra:Record<string,unknown>={}
):ItemHistoryEvent{
  const history=state.itemHistory??[];
  return {
    id:history.length,
    round:state.round,
    team:user.team,
    user:user.pokemonId??null,
    recipient:recipient.pokemonId??null,
    name,
    outcome,
    quantity,
    ...extra,
  };
}

export function appendItemHistoryEvent(
  state:ItemHistoryState,
  user:Pick<ItemHistoryParticipant,'team'|'pokemonId'>,
  recipient:Pick<ItemHistoryParticipant,'pokemonId'>,
  name:string,
  outcome:string,
  quantity=1,
  extra:Record<string,unknown>={}
):ItemHistoryState{
  const event=createItemHistoryEvent(state,user,recipient,name,outcome,quantity,extra);
  return {
    ...state,
    itemHistory:[...(state.itemHistory??[]),event],
  };
}

export function findLastFoodEventIndex(
  state:Pick<ItemHistoryState,'round'|'itemHistory'>,
  source:Pick<ItemHistoryParticipant,'pokemonId'>
):number|null{
  const history=state.itemHistory??[];
  for(let i=history.length-1;i>=0;i--){
    const event=history[i];
    if(
      event.outcome==='eaten'&&
      event.round===state.round&&
      event.recipient===(source.pokemonId??null)&&
      !event.belch
    ){
      return i;
    }
  }
  return null;
}

export function hasBattleItemPresence(
  state:Pick<ItemHistoryState,'itemHistory'>,
  target:Pick<ItemHistoryParticipant,'team'>,
  hasHeldItem:boolean
):boolean{
  if(hasHeldItem) return true;
  const activeOutcomes=new Set(['used','spent','eaten','reused']);
  for(const event of state.itemHistory??[]){
    if(event.team===target.team&&activeOutcomes.has(event.outcome)) return true;
  }
  return false;
}

export function isBattleItemRestricted(
  state:Pick<ItemHistoryState,'fieldHasItemRestriction'|'itemEmbargo'>,
  source:Pick<ItemHistoryParticipant,'pokemonId'|'trainerId'>
):boolean{
  if(state.fieldHasItemRestriction) return true;
  const pokeId=source.pokemonId??0;
  if(state.itemEmbargo?.pokemon?.[String(pokeId)]) return true;
  if(!source.pokemonId){
    const trainerId=source.trainerId??0;
    if(state.itemEmbargo?.trainer?.[String(trainerId)]) return true;
  }
  return false;
}

export function recycleOptions(
  state:ItemHistoryState,
  source:Pick<ItemHistoryParticipant,'pokemonId'|'trainerId'>
):Record<string,string>{
  const pokeId=source.pokemonId;
  if(pokeId===null||pokeId===undefined) return {};
  if((state.recycleUses?.[String(pokeId)]??0)>=3||isBattleItemRestricted(state,source)) return {};
  const options:Record<string,string>={};
  for(const event of state.itemHistory??[]){
    if(
      event.berryRule!==undefined||
      event.potionUnits!==undefined||
      event.medicineRule!==undefined||
      event.useProfile!==undefined
    ){
      const suffix=event.recycled?' · già riutilizzato':'';
      options[String(event.id)]=`${event.name} · round ${event.round}${suffix}`;
    }
  }
  return options;
}

/** Filters equipped berries away from bag counts so each physical item is counted once. */
export function buildTeaPreview(
  heldByMember:Readonly<Record<string,TeaHeldItem>>,
  bagRows:readonly TeaBagRow[],
  equippedInventoryCounts:Readonly<Record<string,number>>
):TeaPreview{
  const held:Record<string,TeaHeldItem>={};
  for(const [memberKey,item] of Object.entries(heldByMember)){
    held[memberKey]={...item};
  }
  const bag:Record<string,TeaBagRow>={};
  for(const row of bagRows){
    const equipped=equippedInventoryCounts[String(row.id)]??0;
    const available=Math.max(0,row.quantity-equipped);
    if(available>0){
      bag[String(row.id)]={...row,quantity:available};
    }
  }
  return {held,bag};
}

/** Deterministic JSON serialization for external SHA-256 hashing without Node crypto imports. */
export function serializeTeaPreview(preview:TeaPreview):string{
  const sortedHeld:Record<string,TeaHeldItem>={};
  for(const key of Object.keys(preview.held).sort()){
    sortedHeld[key]=preview.held[key];
  }
  const sortedBag:Record<string,TeaBagRow>={};
  for(const key of Object.keys(preview.bag).sort()){
    sortedBag[key]=preview.bag[key];
  }
  return JSON.stringify({held:sortedHeld,bag:sortedBag});
}

export function planTeaUse(opts:{
  state:ItemHistoryState;
  actionId:string;
  source:ItemHistoryParticipant;
  victim:ItemHistoryParticipant;
  preview:TeaPreview;
  expectedToken:string;
  providedToken:string;
  quantities:unknown;
}):TeaUsePlan{
  const {state,actionId,source,victim,expectedToken,providedToken,quantities}=opts;
  const actionRecord=state.teaActions?.[actionId];
  if(actionRecord?.targets?.[victim.key]||isBattleItemRestricted(state,source)){
    return {ok:false,reason:'Azione Ora del Tè non applicabile.'};
  }
  const owner=victim.trainerId??null;
  const effectiveBag:Record<string,TeaBagRow>=
    owner!==null&&actionRecord?.owners?.[String(owner)]?{}:opts.preview.bag;
  if(!providedToken||providedToken!==expectedToken){
    return {ok:false,reason:'Anteprima delle Bacche non aggiornata.'};
  }
  if(!quantities||typeof quantities!=='object'||Array.isArray(quantities)){
    return {ok:false,reason:'Quantità delle Bacche non valide.'};
  }
  const qtyRecord=quantities as Record<string,unknown>;
  for(const [inventoryId,qty] of Object.entries(qtyRecord)){
    const available=effectiveBag[inventoryId]?.quantity??0;
    if(typeof qty!=='number'||!Number.isInteger(qty)||qty<0||qty>available){
      return {ok:false,reason:'Le quantità confermate superano le Bacche disponibili.'};
    }
  }
  const discardedHeld=Object.entries(opts.preview.held).map(([memberKey,item])=>({
    memberKey,
    item:{...item},
  }));
  const discardedBag:Array<{row:TeaBagRow;quantity:number}>=[];
  for(const row of Object.values(effectiveBag)){
    const qty=Number(qtyRecord[String(row.id)]??0);
    if(qty>0) discardedBag.push({row:{...row},quantity:qty});
  }
  return {
    ok:true,
    discardedHeld,
    discardedBag,
    markTarget:victim.key,
    markOwner:owner,
  };
}
