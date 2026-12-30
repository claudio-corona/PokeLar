import type {Member} from './auth.ts';
import type {Module} from './devices.ts';
import {profileColumns,profileJoins,trainerTest,pokemonTest,type HostedPokemon,type RollProfile} from './entity-rolls.ts';

import {puzzleSequence} from './entity-puzzles.ts';
import {machineryPlan} from './machinery.ts';
import type {MachineryConfig} from '../src/components/entities/machinery/types.ts';

export const rocketAvailableSql=`EXISTS(SELECT 1 FROM module_defs WHERE campaign=? AND code='ROCKET'
  AND definition->>'$.isEnabled'=1)`;
const rocketEnabledColumn=`EXISTS(SELECT 1 FROM module_defs def WHERE def.campaign=r.campaign AND def.code='ROCKET'
  AND def.definition->>'$.isEnabled'=1)`;

export const poweredDeviceSql=`SELECT r.revision,r.state->'modules' modules,${rocketEnabledColumn} rocketEnabled,${profileColumns} FROM roster r
  JOIN trainers t ON t.campaign=r.campaign AND t.id=r.trainer
  ${profileJoins}
  WHERE r.campaign=? AND r.trainer=? AND t.powered=1`;

export function poweredDevice(db:D1Database,member:Member){
  return db.prepare(poweredDeviceSql).bind(member.campaignId,member.trainerId).first<RollProfile & {revision:number;modules:string;rocketEnabled:number}>();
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

type ActionBase={type:'ACCESS'|'SCAN'|'TRACE'|'REPAIR'|'PORYGON'|'NERO';label:string;subject:'trainer';quantity:number;itemId:number|null;limit:number|null;level:number};
type Action=ActionBase&({mode:'simple';machinery?:MachineryConfig}|{mode:'minigame';puzzles:NonNullable<ReturnType<typeof puzzleSequence>>}|{mode:'test';pool:number;difficulty:number;formula?:string;pokemonOptions?:NonNullable<ReturnType<typeof pokemonTest>>[]});
export function trainerActions(category:string,config:{interactions?:unknown[];machinery?:unknown},modules:Module[],
  device:RollProfile&{rocketEnabled:number},trainerId:string,hosts:HostedPokemon[],terminal=false,installed?:Record<string,number>):Action[]{
  return (config.interactions??[]).flatMap<Action>(entry=>{
    if(!entry||typeof entry!=='object')return [];
    const a=entry as Record<string,unknown>;
    const type=a.type;
    if(type!=='ACCESS'&&type!=='SCAN'&&type!=='TRACE'&&type!=='REPAIR'&&type!=='PORYGON'&&type!=='NERO'||(a.mode!=='simple'&&a.mode!=='test'&&a.mode!=='minigame')||a.subject!=='trainer'||
      typeof a.label!=='string'||!a.label.trim()||
      typeof a.level!=='number'||![1,2,3].includes(a.level))return [];
    if(category==='terminal'&&(!terminal||!['ACCESS','NERO','PORYGON'].includes(type)||type==='ACCESS'&&a.mode==='test')||
      type==='NERO'&&category!=='door'&&category!=='terminal'||type==='SCAN'&&category!=='other'||type==='REPAIR'&&category!=='machine')return [];
    // Terminal ACCESS takes its component exclusively from the access profile.
    const profileAccess=category==='terminal'&&type==='ACCESS';
    const itemId=profileAccess||a.itemId==null?null:a.itemId;
    if(itemId!==null&&(typeof itemId!=='number'||!Number.isSafeInteger(itemId)||itemId<1))return [];
    const quantity=profileAccess?0:a.quantity;
    if(typeof quantity!=='number'||!Number.isInteger(quantity)||quantity<0||quantity>100||
      (itemId===null?quantity!==0:quantity===0))return [];
    const limit=a.limit==null?null:a.limit;
    if(limit!==null&&(typeof limit!=='number'||!Number.isInteger(limit)||limit<1||limit>1000))return [];
    if(type==='NERO'&&!device.rocketEnabled)return [];
    const mod=modules.find(m=>(type==='NERO'?['ROCKET','NERO'].includes(m.moduleId):m.moduleId===type)&&m.enabled&&
      (type==='ACCESS'?m.equippedSlot===null:m.equippedSlot!==null&&[1,2,3].includes(m.equippedSlot)));
    if(type==='PORYGON'?a.level!==1||hosts.length===0:!mod||![1,2,3].includes(mod.level)||mod.level<a.level)return [];
    const base:ActionBase={type,label:a.label,subject:'trainer',quantity,itemId,limit,level:a.level};
    if(category==='machine'&&a.mode==='simple'&&['ACCESS','REPAIR','PORYGON'].includes(type)&&config.machinery){
      const plan=machineryPlan(config.machinery,installed,itemId,quantity);
      return plan?[{...base,...plan,mode:'simple'}]:[];
    }
    if(a.mode==='simple')return [{...base,mode:'simple'}];
    if(a.mode==='minigame'){
      const puzzles=puzzleSequence(a.puzzles);
      if(!puzzles||puzzles.some(puzzle=>puzzle.type==='system_repair')&&
        (category!=='machine'||type!=='REPAIR'||itemId===null||quantity!==2))return [];
      return [{...base,mode:'minigame',puzzles}];
    }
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
