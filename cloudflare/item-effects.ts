import {fail} from './auth.ts';

export type ItemEffect={
  type:string; amount?:number; flag?:string; durationHours?:number; delayHours?:number; note?:string;
};
type ActiveEffect=Record<string,unknown>;
type Target={willCurrent:number;willMax:number;hungerPercent?:number|null};
type Context={hour:number|null;trainer:number;pokemon:number|null;name:string;item:string};

export function applyItemProfile(
  effects:ItemEffect[], target:Target, records:ActiveEffect[], context:Context
){
  const changes:string[]=[];
  const manual:string[]=[];
  let scheduleChanged=false;
  let nextId=records.reduce((max,record)=>Math.max(max,Number(record.id)||0),0)+1;
  for(const effect of effects){
    const delay=effect.delayHours??0;
    if(effect.type==='satiety'||effect.type==='campaignFlag'){
      const {hour,trainer,pokemon,name,item}=context;
      if(hour===null)fail(409,'CLOCK_REQUIRED','Il Master deve prima impostare il tempo della campagna.');
      const duration=effect.durationHours;
      if(!Number.isSafeInteger(delay)||delay<0||typeof duration!=='number'||!Number.isSafeInteger(duration)||duration<1||
        !Number.isSafeInteger(hour+delay+duration))fail(409,'INVALID_ITEM_EFFECT');
      if(effect.type==='campaignFlag'&&(effect.flag!=='repelWildPokemon'||delay!==0||duration!==8))
        fail(409,'ITEM_USE_UNAVAILABLE');
      const activate=hour+delay, expires=activate+duration;
      const active=effect.type==='satiety'&&delay===0?records.find(record=>
        record.state==='active'&&Number(record.expire_hour)>hour&&
        (pokemon===null?record.pokemon_id==null&&Number(record.trainer_id)===trainer:Number(record.pokemon_id)===pokemon)&&
        JSON.parse(String(record.effect_json)).type==='satiety'
      ):undefined;
      if(active)active.expire_hour=Math.max(Number(active.expire_hour),expires);
      else records.push({
        id:nextId++,trainer_id:trainer,pokemon_id:pokemon,target_name:name,item_name:item,
        state:delay?'pending':'active',activate_hour:activate,expire_hour:expires,processed_hour:delay?null:hour,
        effect_json:JSON.stringify(effect)
      });
      scheduleChanged=true;
      changes.push(effect.type==='campaignFlag'?'Repellente attivo per 8 ore · promemoria del Master':'Effetto registrato: satiety');
      continue;
    }
    if(delay!==0)fail(409,'ITEM_USE_UNAVAILABLE','Gli effetti differiti di questo tipo non sono ancora disponibili.');
    if(effect.type==='manual'&&typeof effect.note==='string'){
      manual.push('Consumo registrato. Risoluzione del Master: '+effect.note);
      continue;
    }
    if(effect.type!=='hunger'&&effect.type!=='will')fail(409,'ITEM_USE_UNAVAILABLE','Il profilo contiene effetti non ancora disponibili.');
    const field=effect.type==='hunger'?'hungerPercent':'willCurrent';
    const max=effect.type==='hunger'?100:target.willMax;
    const label=effect.type==='hunger'?'Sazietà (%)':'Volontà';
    const saved=target[field],amount=effect.amount;
    if(typeof saved!=='number'||!Number.isSafeInteger(saved)||!Number.isSafeInteger(max)||max<0)
      fail(409,'UNSET_ITEM_TARGET',label+' non impostata sulla scheda.');
    if(typeof amount!=='number'||!Number.isSafeInteger(amount))fail(409,'INVALID_ITEM_EFFECT');
    const before=Math.max(0,Math.min(max,saved));
    const after=Math.max(0,Math.min(max,before+amount));
    if(after!==before){
      target[field]=after;
      changes.push(label+': '+before+' → '+after);
    }
  }
  if(!changes.length&&!manual.length)fail(409,'NO_ITEM_EFFECT','Nessun effetto applicabile alla scheda.');
  return {changes:[...changes,...manual],scheduleChanged};
}
