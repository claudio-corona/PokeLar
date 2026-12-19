import type {Member} from './auth.ts';
import type {Module} from './devices.ts';

export const poweredDeviceSql=`SELECT r.revision,r.state->'modules' modules FROM roster r
  JOIN trainers t ON t.campaign=r.campaign AND t.id=r.trainer
  WHERE r.campaign=? AND r.trainer=? AND t.powered=1`;

export function poweredDevice(db:D1Database,member:Member){
  return db.prepare(poweredDeviceSql).bind(member.campaignId,member.trainerId).first<{revision:number;modules:string}>();
}

type Action={type:'ACCESS'|'SCAN'|'TRACE';label:string;mode:'simple';subject:'trainer';quantity:0;limit:number|null;level:number};
export function simpleActions(category:string,config:{interactions?:unknown[]},modules:Module[]):Action[]{
  return (config.interactions??[]).flatMap<Action>(entry=>{
    if(!entry||typeof entry!=='object')return [];
    const a=entry as Record<string,unknown>;
    const type=a.type;
    if(type!=='ACCESS'&&type!=='SCAN'&&type!=='TRACE'||a.mode!=='simple'||a.subject!=='trainer'||
      a.itemId!=null||a.quantity!==0||typeof a.label!=='string'||!a.label.trim()||
      typeof a.level!=='number'||![1,2,3].includes(a.level))return [];
    if(category==='terminal'||category==='machine'&&type==='ACCESS'||type==='SCAN'&&category!=='other')return [];
    const limit=a.limit==null?null:a.limit;
    if(limit!==null&&(typeof limit!=='number'||!Number.isInteger(limit)||limit<1||limit>1000))return [];
    const mod=modules.find(m=>m.moduleId===type&&m.enabled&&
      (type==='ACCESS'?m.equippedSlot===null:m.equippedSlot!==null&&[1,2,3].includes(m.equippedSlot)));
    if(!mod||![1,2,3].includes(mod.level)||mod.level<a.level)return [];
    return [{type,label:a.label,mode:'simple',subject:'trainer',quantity:0,limit,level:a.level}];
  });
}
