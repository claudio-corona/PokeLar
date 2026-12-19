import type {Member} from './auth.ts';
import type {Module} from './devices.ts';
import {profileColumns,profileJoins,trainerTest,pokemonTest,type HostedPokemon,type RollProfile} from './entity-rolls.ts';

export const poweredDeviceSql=`SELECT r.revision,r.state->'modules' modules,${profileColumns} FROM roster r
  JOIN trainers t ON t.campaign=r.campaign AND t.id=r.trainer
  ${profileJoins}
  WHERE r.campaign=? AND r.trainer=? AND t.powered=1`;

export function poweredDevice(db:D1Database,member:Member){
  return db.prepare(poweredDeviceSql).bind(member.campaignId,member.trainerId).first<RollProfile & {revision:number;modules:string}>();
}

export async function hostedPokemon(db:D1Database,member:Member,revision:number){
  const {results}=await db.prepare(`SELECT h.pokemon id,CAST(team.key AS INTEGER) AS 'index',p.profile,
    team.value->'$.values' vitals,coalesce(nullif(team.value->'$.values.progression','null'),g.profile) progression,p.rank_index rank
    FROM roster r JOIN holders h ON h.campaign=r.campaign AND h.trainer=r.trainer
    JOIN profiles p ON p.campaign=h.campaign AND p.pokemon=h.pokemon
    JOIN json_each(r.state,'$.pokemon') team ON team.value->>'$.values.dbId'=h.pokemon
    LEFT JOIN item_progression g ON g.campaign=h.campaign AND g.subject=h.pokemon AND g.kind='pokemon'
    WHERE r.campaign=? AND r.trainer=? AND r.revision=? AND p.porygon=1 AND team.value->>'$.porygon'=1
    AND coalesce(team.value->>'$.values.isReserve',0)=0
    AND EXISTS(SELECT 1 FROM json_each(r.state,'$.trainer.porygonInsideIds') hosted
      WHERE hosted.value='db-pkmn-'||h.pokemon)
    ORDER BY h.pokemon`).bind(member.campaignId,member.trainerId,revision).all<HostedPokemon>();
  return results;
}

type ActionBase={type:'ACCESS'|'SCAN'|'TRACE'|'REPAIR'|'PORYGON';label:string;subject:'trainer';quantity:0;limit:number|null;level:number};
type Action=ActionBase&({mode:'simple'}|{mode:'test';pool:number;difficulty:number;formula?:string;pokemonOptions?:NonNullable<ReturnType<typeof pokemonTest>>[]});
export function trainerActions(category:string,config:{interactions?:unknown[]},modules:Module[],
  device:RollProfile,trainerId:string,hosts:HostedPokemon[],terminal=false):Action[]{
  return (config.interactions??[]).flatMap<Action>(entry=>{
    if(!entry||typeof entry!=='object')return [];
    const a=entry as Record<string,unknown>;
    const type=a.type;
    if(type!=='ACCESS'&&type!=='SCAN'&&type!=='TRACE'&&type!=='REPAIR'&&type!=='PORYGON'||(a.mode!=='simple'&&a.mode!=='test')||a.subject!=='trainer'||
      a.itemId!=null||a.quantity!==0||typeof a.label!=='string'||!a.label.trim()||
      typeof a.level!=='number'||![1,2,3].includes(a.level))return [];
    if(category==='terminal'&&(!terminal||type!=='ACCESS'||a.mode!=='simple')||category==='machine'&&a.mode==='simple'&&(type==='ACCESS'||type==='REPAIR'||type==='PORYGON')||
      type==='SCAN'&&category!=='other'||type==='REPAIR'&&category!=='machine')return [];
    const limit=a.limit==null?null:a.limit;
    if(limit!==null&&(typeof limit!=='number'||!Number.isInteger(limit)||limit<1||limit>1000))return [];
    const mod=modules.find(m=>m.moduleId===type&&m.enabled&&
      (type==='ACCESS'?m.equippedSlot===null:m.equippedSlot!==null&&[1,2,3].includes(m.equippedSlot)));
    if(type==='PORYGON'?a.level!==1||hosts.length===0:!mod||![1,2,3].includes(mod.level)||mod.level<a.level)return [];
    const base:ActionBase={type,label:a.label,subject:'trainer',quantity:0,limit,level:a.level};
    if(a.mode==='simple')return [{...base,mode:'simple'}];
    const difficulty=a.difficulty;
    if(typeof difficulty!=='number'||!Number.isInteger(difficulty)||difficulty<1||difficulty>50)return [];
    if(type==='PORYGON'){
      const options=hosts.flatMap(host=>{
        const choice=pokemonTest(host,device,a.attribute??'ins',a.skill??'alert');
        return choice?[choice]:[];
      });
      return options.length?[{...base,mode:'test',difficulty,pool:options[0].pool,formula:options[0].formula,pokemonOptions:options}]:[];
    }
    const test=type==='ACCESS' ?{pool:Number(a.pool)}:trainerTest(device,trainerId,a.skill??(type==='REPAIR'?'crafts':'alert'));
    return test&&Number.isInteger(test.pool)&&test.pool>=1&&test.pool<=50?[{...base,...test,mode:'test',difficulty}]:[];
  });
}
