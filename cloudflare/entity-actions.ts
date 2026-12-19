import type {Member} from './auth.ts';
import type {Module} from './devices.ts';
import {profileColumns,profileJoins,trainerTest,type RollProfile} from './entity-rolls.ts';

export const poweredDeviceSql=`SELECT r.revision,r.state->'modules' modules,${profileColumns} FROM roster r
  JOIN trainers t ON t.campaign=r.campaign AND t.id=r.trainer
  ${profileJoins}
  WHERE r.campaign=? AND r.trainer=? AND t.powered=1`;

export function poweredDevice(db:D1Database,member:Member){
  return db.prepare(poweredDeviceSql).bind(member.campaignId,member.trainerId).first<RollProfile & {revision:number;modules:string}>();
}

type ActionBase={type:'ACCESS'|'SCAN'|'TRACE'|'REPAIR';label:string;subject:'trainer';quantity:0;limit:number|null;level:number};
type Action=ActionBase&({mode:'simple'}|{mode:'test';pool:number;difficulty:number;formula?:string});
export function trainerActions(category:string,config:{interactions?:unknown[]},modules:Module[],
  device:RollProfile,trainerId:string):Action[]{
  return (config.interactions??[]).flatMap<Action>(entry=>{
    if(!entry||typeof entry!=='object')return [];
    const a=entry as Record<string,unknown>;
    const type=a.type;
    if(type!=='ACCESS'&&type!=='SCAN'&&type!=='TRACE'&&type!=='REPAIR'||(a.mode!=='simple'&&a.mode!=='test')||a.subject!=='trainer'||
      a.itemId!=null||a.quantity!==0||typeof a.label!=='string'||!a.label.trim()||
      typeof a.level!=='number'||![1,2,3].includes(a.level))return [];
    if(category==='terminal'||category==='machine'&&a.mode==='simple'&&(type==='ACCESS'||type==='REPAIR')||
      type==='SCAN'&&category!=='other'||type==='REPAIR'&&category!=='machine')return [];
    const limit=a.limit==null?null:a.limit;
    if(limit!==null&&(typeof limit!=='number'||!Number.isInteger(limit)||limit<1||limit>1000))return [];
    const mod=modules.find(m=>m.moduleId===type&&m.enabled&&
      (type==='ACCESS'?m.equippedSlot===null:m.equippedSlot!==null&&[1,2,3].includes(m.equippedSlot)));
    if(!mod||![1,2,3].includes(mod.level)||mod.level<a.level)return [];
    const base:ActionBase={type,label:a.label,subject:'trainer',quantity:0,limit,level:a.level};
    if(a.mode==='simple')return [{...base,mode:'simple'}];
    const difficulty=a.difficulty;
    if(typeof difficulty!=='number'||!Number.isInteger(difficulty)||difficulty<1||difficulty>50)return [];
    const test=type==='ACCESS'?{pool:Number(a.pool)}:trainerTest(device,trainerId,a.skill??(type==='REPAIR'?'crafts':'alert'));
    return test&&Number.isInteger(test.pool)&&test.pool>=1&&test.pool<=50?[{...base,...test,mode:'test',difficulty}]:[];
  });
}
