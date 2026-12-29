import {fail} from './auth.ts';
import {doseMedicineFromProfile,itemActionCategory,itemMedicine,slugText} from './battle-medicine-rules.ts';

const limits={name:150,category:64,description:60000,effect:60000,cost:64,specialProperties:60000};
const flags={isHealingItem:false,isConsumable:true,isStackable:true};
const capacities=['defaultMaxUses','healingUnits'];
export const editableItemFields=[...Object.keys(limits),...Object.keys(flags),...capacities];

export function platformItem(body:Record<string,unknown>,dbId:number,previous:string|null,inventory:string|null){
  const old=previous?JSON.parse(previous):null;
  if(old&&(typeof body.expectedModelRevision!=='string'||body.expectedModelRevision!==old.modelRevision))
    fail(409,'ITEM_MODEL_STALE','Strumento modificato. Aggiorna il catalogo.');
  if('isCustom' in body&&body.isCustom!==(old?.isCustom??false))fail(403,'ITEM_TYPE_INVALID');
  const item=old??{dbId,isCustom:false,imageUrl:null,useProfile:null,effectDefinitions:null,category:'Strumento Base'};
  for(const [key,limit] of Object.entries(limits)){
    const value=Object.hasOwn(body,key)?body[key]:item[key]??null;
    const required=key==='name'||key==='category';
    if(value===null&&!required){item[key]=null;continue;}
    if(typeof value!=='string'||new TextEncoder().encode(value).length>limit||(required&&!value.trim()))
      fail(422,'ITEM_TEXT_INVALID','Campo non valido: '+key);
    item[key]=value.trim();
  }
  for(const [key,fallback] of Object.entries(flags)){
    const value=Object.hasOwn(body,key)?body[key]:item[key]??fallback;
    if(typeof value!=='boolean')fail(422,'ITEM_FLAG_INVALID');
    item[key]=value;
  }
  for(const key of capacities){
    const value=Object.hasOwn(body,key)?body[key]:item[key]??null;
    if(value===null||value===''){item[key]=null;continue;}
    const amount=typeof value==='string'&&/^\d+$/.test(value)?Number(value):value;
    if(typeof amount!=='number'||!Number.isInteger(amount)||amount<1||amount>2147483647)
      fail(422,'ITEM_CAPACITY_INVALID','Capacità non valida.');
    item[key]=amount;
  }
  if(!old)item.id=slugText(item.name).slice(0,120)||'item-0';
  item.modelRevision=crypto.randomUUID();
  const action=itemActionCategory(item.category);
  const medicine=itemMedicine(item.name);
  if(item.useProfile&&medicine&&medicine.kind!=='drink')fail(422,'ITEM_MEDICINE_PROFILE_CONFLICT');
  const useProfile=item.useProfile??(action?{target:'pokemon',effects:[
    {type:'manual',note:item.effect||'Effetto da risolvere con il Master.'}
  ]}:null);
  const model={...JSON.parse(inventory??'{}'),isStackable:item.isStackable,consumable:item.isConsumable,
    maxUses:item.defaultMaxUses??item.healingUnits,useProfile,medicine:doseMedicineFromProfile(useProfile)??medicine,
    useAction:action??'Usa'};
  return {item,model};
}
