import {fail} from './auth.ts';
import {machineryPlan} from './machinery.ts';
import {puzzleSequence} from './entity-puzzles.ts';

export const entityId=(value:unknown):value is number=>
  typeof value==='number'&&Number.isSafeInteger(value)&&value>0;

export function entityRecord(value:unknown):value is Record<string,unknown>{
  return !!value&&typeof value==='object'&&!Array.isArray(value);
}

function integer(value:unknown,min:number,max:number):boolean{
  return typeof value==='number'&&Number.isInteger(value)&&value>=min&&value<=max;
}

function text(value:unknown,max:number,required=false){
  if(typeof value!=='string'||value.length>max||required&&!value.trim())fail(400,'INVALID_ENTITY_TEXT');
  return value.trim();
}

function interactions(value:unknown){
  if(!Array.isArray(value)||value.length>6)fail(400,'INVALID_ENTITY_INTERACTIONS');
  const seen=new Set<string>();
  return value.map(entry=>{
    if(!entityRecord(entry))fail(400,'INVALID_ENTITY_INTERACTION');
    const {type,mode}=entry;
    const level=entry.level??1,limit=entry.limit??null,itemId=entry.itemId??null;
    const quantity=entry.quantity??(itemId===null?0:1),subject=entry.subject??'trainer';
    const pool=entry.pool??null,difficulty=entry.difficulty??null;
    if(typeof type!=='string'||seen.has(type)||!['ACCESS','REPAIR','SCAN','TRACE','NERO','PORYGON'].includes(type)||
      !['simple','test','minigame'].includes(String(mode))||!integer(level,1,3)||type==='PORYGON'&&level!==1||
      limit!==null&&!integer(limit,1,1000)||itemId!==null&&!entityId(itemId)||
      (itemId===null?quantity!==0:!integer(quantity,1,100))||
      subject!=='trainer'&&!(subject==='physical'&&type==='ACCESS')||
      (mode==='test'?(!integer(difficulty,1,50)||type!=='PORYGON'&&!integer(pool,1,50)):pool!==null||difficulty!==null))
      fail(400,'INVALID_ENTITY_INTERACTION');
    seen.add(type);
    const puzzles=entry.puzzles;
    if(puzzles!==undefined&&(!Array.isArray(puzzles)||puzzles.length>0&&(mode!=='minigame'||!puzzleSequence(puzzles))))
      fail(400,'INVALID_ENTITY_PUZZLES');
    for(const field of ['skill','attribute']){
      if(entry[field]!=null)text(entry[field],40,true);
    }
    return {type,mode,label:text(entry.label,160,true),level,limit,itemId,quantity,subject,
      pool:type==='PORYGON'?null:pool,difficulty,...(puzzles!==undefined?{puzzles}:{}),
      ...(entry.skill!=null?{skill:entry.skill}:{}),...(entry.attribute!=null?{attribute:entry.attribute}:{})};
  });
}

export function entityConfig(value:unknown,installed?:Record<string,number>,previous?:Record<string,unknown>){
  if(!entityRecord(value)||Object.keys(value).some(key=>!['name','description','masterNotes','interactions','machinery'].includes(key)))
    fail(400,'INVALID_ENTITY_CONFIG');
  const {machinery}=value;
  if(machinery!==undefined){
    const oldImage=entityRecord(previous?.machinery)?previous.machinery.backgroundImageUrl:null;
    if(!entityRecord(machinery)||!machineryPlan(machinery,installed,null,0)&&
      !(Array.isArray(machinery.elements)&&!machinery.elements.length&&!Object.keys(installed??{}).length))
      fail(400,'INVALID_ENTITY_MACHINERY');
    if(machinery.backgroundImageUrl!=null&&machinery.backgroundImageUrl!==oldImage)
      fail(400,'MACHINE_BACKGROUND_NOT_AVAILABLE');
  }else if(Object.keys(installed??{}).length)fail(409,'MACHINE_COMPONENTS_INSTALLED');
  return {name:text(value.name,160,true),description:text(value.description??'',12000),
    masterNotes:text(value.masterNotes??'',12000),
    ...(machinery!==undefined?{machinery}:{}),
    ...(value.interactions!==undefined?{interactions:interactions(value.interactions)}:{})};
}
