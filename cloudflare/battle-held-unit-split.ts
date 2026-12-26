// Pure TypeScript port of held card normalization & scoped held unit splitting from public/api/battle_held_abilities.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

export type HeldItemRef={
  heldItemName:string|null;
  heldItemId:number|null;
  heldInventoryId:number|null;
  inventoryOwner:number|null;
  originalHolder:number|null;
};

export type ScopedHeldUnit={
  unitIndex:number;
  maxUses:number;
  usedCount:number;
  [key:string]:unknown;
};

export type ScopedHeldEntry={
  quantity:number;
  used_count:number;
  max_uses:number|null;
  units_json:string|null;
};

export type ScopedHeldSplitResult=
  |{ok:true;unit:ScopedHeldUnit[]|null;remaining:ScopedHeldUnit[];movedUsed:number;remainingUsed:number}
  |{ok:false;code:409|503;reason:string};

export function heldItemFromCard(pokemon:{
  heldItemName?:string|null;
  heldItemId?:number|null;
  heldInventoryId?:number|null;
  inventoryOwner?:number|null;
  trainerId?:number|null;
  originalHolder?:number|null;
  dbId?:number|null;
}):HeldItemRef|null{
  if(!pokemon.heldItemName&&!pokemon.heldItemId) return null;
  return {
    heldItemName:pokemon.heldItemName??null,
    heldItemId:pokemon.heldItemId??null,
    heldInventoryId:pokemon.heldInventoryId??null,
    inventoryOwner:pokemon.inventoryOwner??pokemon.trainerId??null,
    originalHolder:pokemon.originalHolder??pokemon.dbId??null,
  };
}

export function splitScopedHeldUnit(entry:ScopedHeldEntry):ScopedHeldSplitResult{
  const quantity=Math.trunc(entry.quantity);
  const used=Math.trunc(entry.used_count);
  if(quantity<1||used<0){
    return {ok:false,code:409,reason:'Contatore strumento non valido.'};
  }
  const rawUnits=entry.units_json;
  const isEmptyJson=rawUnits===null||rawUnits===''||rawUnits==='[]';
  let parsedUnits:unknown=null;
  if(!isEmptyJson){
    try{
      parsedUnits=JSON.parse(rawUnits);
    }catch{
      return {ok:false,code:503,reason:'CAM_ROUTE_NOT_READY'};
    }
  }
  if(!Array.isArray(parsedUnits)||parsedUnits.length===0){
    if(!isEmptyJson||(quantity>1&&used>0)||(entry.max_uses!==null&&used>entry.max_uses)){
      return {ok:false,code:503,reason:'CAM_ROUTE_NOT_READY'};
    }
    return {ok:true,unit:null,remaining:[],movedUsed:used,remainingUsed:0};
  }
  if(parsedUnits.length!==quantity){
    return {ok:false,code:503,reason:'CAM_ROUTE_NOT_READY'};
  }
  const seen=new Set<number>();
  let totalUsed=0;
  const units:ScopedHeldUnit[]=[];
  for(const raw of parsedUnits){
    if(!raw||typeof raw!=='object'||Array.isArray(raw)){
      return {ok:false,code:503,reason:'CAM_ROUTE_NOT_READY'};
    }
    const u=raw as Record<string,unknown>;
    if(
      typeof u.unitIndex!=='number'||!Number.isInteger(u.unitIndex)||u.unitIndex<1||seen.has(u.unitIndex)||
      typeof u.maxUses!=='number'||!Number.isInteger(u.maxUses)||u.maxUses<1||
      typeof u.usedCount!=='number'||!Number.isInteger(u.usedCount)||u.usedCount<0||u.usedCount>u.maxUses
    ){
      return {ok:false,code:503,reason:'CAM_ROUTE_NOT_READY'};
    }
    seen.add(u.unitIndex);
    totalUsed+=u.usedCount;
    units.push({...u} as ScopedHeldUnit);
  }
  if(totalUsed!==used){
    return {ok:false,code:503,reason:'CAM_ROUTE_NOT_READY'};
  }
  const [first,...remaining]=units;
  const remainingUsed=remaining.reduce((acc,u)=>acc+u.usedCount,0);
  return {
    ok:true,
    unit:[first],
    remaining,
    movedUsed:first.usedCount,
    remainingUsed,
  };
}
