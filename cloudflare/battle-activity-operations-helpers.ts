// Pure TypeScript port of pure helpers from public/api/campaign_activity_operations.php
// (lines 54-90) and public/api/campaign_cf_config.php (lines 199-207).
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

export type NormalizedActivityValue=
  |null
  |boolean
  |number
  |string
  |NormalizedActivityValue[]
  |{[key:string]:NormalizedActivityValue};

export type NormalizeCommandResult=
  |{ok:true;value:NormalizedActivityValue}
  |{ok:false;reason:string};

/** Mirror of pokelar_as_normalize_command (recursive key sort + strict scalar validation). */
export function normalizeActivityCommand(value:unknown):NormalizeCommandResult{
  if(value===null||typeof value==='boolean'||typeof value==='string'){
    return {ok:true,value};
  }
  if(typeof value==='number'&&Number.isInteger(value)){
    return {ok:true,value};
  }
  if(Array.isArray(value)){
    const list:NormalizedActivityValue[]=[];
    for(const item of value){
      const next=normalizeActivityCommand(item);
      if(!next.ok) return next;
      list.push(next.value);
    }
    return {ok:true,value:list};
  }
  if(typeof value==='object'&&value!==null){
    const sortedKeys=Object.keys(value as Record<string,unknown>).sort((a,b)=>(a<b?-1:a>b?1:0));
    const obj:Record<string,NormalizedActivityValue>={};
    for(const key of sortedKeys){
      const next=normalizeActivityCommand((value as Record<string,unknown>)[key]);
      if(!next.ok) return next;
      Object.defineProperty(obj,key,{value:next.value,enumerable:true,writable:true,configurable:true});
    }
    return {ok:true,value:obj};
  }
  return {ok:false,reason:'Comando attività non normalizzato.'};
}

/** Canonical JSON string fed into pokelar_as_command_hash's SHA-256 digest. */
export function canonicalActivityCommandJson(
  kind:string,
  command:Readonly<Record<string,unknown>>
):{ok:true;payload:string}|{ok:false;reason:string}{
  const normalized=normalizeActivityCommand(command);
  if(!normalized.ok) return normalized;
  return {ok:true,payload:JSON.stringify([kind,normalized.value])};
}

const REQUEST_KEY_PATTERN=/^[A-Za-z0-9_-]{16,80}$/;

/** Mirror of pokelar_as_request_key. */
export function isValidActivityRequestKey(key:unknown):key is string{
  return typeof key==='string'&&REQUEST_KEY_PATTERN.test(key);
}

export type ActivityOperationReceipt={
  ok:true;
  id:string;
  requestKey:string;
  kind:string;
  day:number;
  status:'succeeded'|'failed';
  costUT:number;
  result:unknown;
};

/** Mirror of pokelar_as_public_receipt (returns structured result instead of throwing). */
export function formatActivityReceipt(row:{
  id:string|number;
  request_key:string;
  kind:string;
  canonical_day:number|string;
  status:string;
  cost_ut:number|string;
  result_json:string|null|undefined;
}):{ok:true;receipt:ActivityOperationReceipt}|{ok:false;reason:string}{
  if((row.status!=='succeeded'&&row.status!=='failed')||row.result_json===null||row.result_json===undefined){
    return {ok:false,reason:'Attività non conclusa.'};
  }
  let parsed:unknown;
  try{
    parsed=JSON.parse(row.result_json);
  }catch{
    return {ok:false,reason:'Esito attività non valido.'};
  }
  return {
    ok:true,
    receipt:{
      ok:true,
      id:String(row.id),
      requestKey:row.request_key,
      kind:row.kind,
      day:Number(row.canonical_day),
      status:row.status,
      costUT:Number(row.cost_ut),
      result:parsed,
    },
  };
}

export type ForageProfileMaterial={
  slug:string;
  minSuccess:number;
  maxQuantity:number;
};

/** Mirror of pokelar_cf_profile_materials aggregation over precomputed plan tiers. */
export function collectForageProfileMaterials(
  tiers:Readonly<Record<string,readonly {quantity:number;members:readonly string[]}[]>>
):ForageProfileMaterial[]{
  const materials=new Map<string,ForageProfileMaterial>();
  for(const [tierKey,slots] of Object.entries(tiers)){
    const minSuccess=Number(tierKey);
    for(const slot of slots){
      const qty=Math.trunc(slot.quantity);
      for(const slug of slot.members){
        const existing=materials.get(slug);
        if(!existing){
          materials.set(slug,{slug,minSuccess,maxQuantity:qty});
        }else if(qty>existing.maxQuantity){
          existing.maxQuantity=qty;
        }
      }
    }
  }
  return [...materials.values()].sort((a,b)=>(a.slug<b.slug?-1:a.slug>b.slug?1:0));
}
