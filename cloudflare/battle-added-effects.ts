import {opportunityPoolSize} from './battle-combat-modifiers.ts';
import {applyHeldAddedGroups,type HeldCarrier,type HeldMoveRef} from './battle-held-passives.ts';
import {fail} from './auth.ts';
import {rollBattlePool,statusKeyFromLabel} from './battle-rules.ts';
import legacyStats from '../public/api/battle-stat-catalog.json' with {type:'json'};
import legacyConditions from '../public/api/battle-status-catalog.json' with {type:'json'};

const attributes=['str','dex','vit','spe','ins'];
const conditions=['burn','majorBurn','severeBurn','paralysis','poison','toxic','freeze','confusion','flinch','sleep'];
export const traitLabels:Record<string,string>={str:'Forza',dex:'Destrezza',vit:'Vitalità',spe:'Speciale',ins:'Intuito',
  defense:'Difesa',specialDefense:'Difesa speciale',accuracyDice:'Dadi precisione',accuracySuccesses:'Successi precisione'};
type Effect={kind:'condition';condition:string}|{kind:'stat';stat:string;amount:number};
export type AddedGroup={id:string;self:boolean;dice:number;effects:Effect[]};
type RecordValue=Record<string,unknown>;
function invalid():never{fail(501,'MOVE_EFFECTS_NOT_MIGRATED','Profilo effetti della mossa non supportato.');}
function record(value:unknown,keys:string[]):RecordValue{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!keys.includes(k)))invalid();
  return value as RecordValue;
}
function list(value:unknown):unknown[]{
  if(!Array.isArray(value)||value.length<1||value.length>16)invalid();
  return value;
}

// Same v1 contract as battle_move_profiles.php. Never use a partial or client-provided profile.
export function addedGroups(raw:unknown,slug='',carrier?:HeldCarrier,move:HeldMoveRef={}):AddedGroup[]{
  const groups=validatedGroups(raw,slug);
  if(!carrier?.heldEffects?.length)return groups;
  // Validate the unmodified profile first. A trusted item can add a group or exceed the catalogue cap.
  return applyHeldAddedGroups(groups.map(g=>({id:g.id,recipient:g.self?'user':'resolved_target',
    rollScope:g.self?'per_action':'per_recipient',chanceDice:g.dice,effects:g.effects})),carrier,move)
    .map(g=>({id:g.id,self:g.recipient==='user',dice:g.chanceDice,effects:g.effects as Effect[]}));
}
function validatedGroups(raw:unknown,slug:string):AddedGroup[]{
  if(raw==null||raw==='')return legacyGroups(slug);
  let parsed=raw;
  try{if(typeof raw==='string')parsed=JSON.parse(raw);}catch{invalid();}
  const profile=record(parsed,['version','groups']);
  if(profile.version!==1)invalid();
  const ids=new Set<string>();
  return list(profile.groups).map(entry=>{
    const g=record(entry,['id','recipient','rollScope','chanceDice','effects']);
    const {id,recipient,chanceDice:dice}=g,self=recipient==='user';
    if(typeof id!=='string'||!/^g[1-9][0-9]*$/.test(id)||ids.has(id)||(!self&&recipient!=='resolved_target')||
      g.rollScope!==(self?'per_action':'per_recipient')||typeof dice!=='number'||!Number.isInteger(dice)||dice<0||dice>5)invalid();
    ids.add(id);
    const seen=new Set<string>();
    const effects=list(g.effects).map((value):Effect=>{
      const effect=record(value,['kind','condition','stat','amount']);
      const {kind,condition,amount}=effect;
      if(kind==='condition'){
        if(Object.keys(effect).length!==2||typeof condition!=='string'||!conditions.includes(condition)||seen.has(condition))invalid();
        seen.add(condition);
        return {kind,condition};
      }
      const stat=kind==='stat'?effect.stat:kind==='accuracy_dice'?'accuracyDice':kind==='accuracy_successes'?'accuracySuccesses':null;
      if(typeof stat!=='string'||seen.has(stat)||Object.keys(effect).length!==(kind==='stat'?3:2)||
        kind==='stat'&&![...attributes,'defense','specialDefense'].includes(stat)||
        typeof amount!=='number'||!Number.isInteger(amount)||!amount||Math.abs(amount)>3)invalid();
      seen.add(stat);
      return {kind:'stat',stat,amount};
    });
    return {id,self,dice,effects};
  });
}

function legacyGroups(slug:string):AddedGroup[]{
  const groups:AddedGroup[]=[];
  const fallback:Record<string,[string,number]>={
    'poison-powder':['poison',0],toxic:['toxic',0],'sleep-powder':['sleep',0],sing:['sleep',0],hypnosis:['sleep',0],
    spore:['sleep',0],rest:['sleep',0],'thunder-wave':['paralysis',0],hurricane:['confusion',3],
    'confuse-ray':['confusion',0],supersonic:['confusion',0],'air-slash':['flinch',3],bite:['flinch',3],
    headbutt:['flinch',3],'will-o-wisp':['burn',0],ember:['burn',1],flamethrower:['majorBurn',1],
    thunder:['paralysis',3],'thunder-shock':['paralysis',1],thundershock:['paralysis',1],blizzard:['freeze',1],'ice-beam':['freeze',1]
  };
  const status=Object.hasOwn(legacyConditions,slug)?legacyConditions[slug as keyof typeof legacyConditions]:
    Object.hasOwn(fallback,slug)?fallback[slug]:undefined;
  if(status){
    const condition=statusKeyFromLabel(String(status[0]));
    if(!condition)invalid();
    groups.push({id:'status',self:false,dice:Number(status[1]),effects:[{kind:'condition',condition}]});
  }
  if(Object.hasOwn(legacyStats,slug)){
    const [stat,amount,self,,dice]=legacyStats[slug as keyof typeof legacyStats];
    groups.push({id:'trait',self:Boolean(self),dice:Number(dice),effects:[{kind:'stat',stat:String(stat),amount:Number(amount)}]});
  }
  return groups;
}

export type TraitEffects=Record<string,{up?:number;down?:number;upSource?:string;stacks?:Record<string,{count:number;amount:number}>}>;
export function traitDelta(effects:TraitEffects|undefined,stat:string){
  return (effects?.[stat]?.up??0)+(effects?.[stat]?.down??0);
}
export function liveValue(value:number,delta:number){
  return delta>0?Math.max(value,Math.min(10,value+delta)):delta<0?Math.max(1,value+delta):value;
}
export function applyTrait(effects:TraitEffects,stat:string,amount:number,external:boolean,abilities:string[],stack?:string){
  const has=(...names:string[])=>abilities.some(a=>names.includes(a));
  const attr=attributes.includes(stat);
  if(external&&amount<0&&(stat==='str'&&has('hyper-cutter','ipertaglio')||attr&&has('full-metal-body','metalprotezione')))return 0;
  if(amount<0&&stat==='defense'&&has('big-pecks','pettinfuori'))return 0;
  if(attr&&external&&(has('clear-body','corpochiaro')||amount<0&&has('white-smoke','fumochiaro')))return 0;
  if(attr&&has('contrary','inversione'))amount=-amount;
  if(attr&&has('simple','disinvoltura'))amount+=Math.sign(amount);
  const direction=amount>0?'up':'down';
  const record=effects[stat]??={};
  if(stack){
    const stacks=record.stacks??={};
    const entry=stacks[direction+':'+stack]??={count:0,amount:0};
    if(entry.count>=3)return 0;
    entry.count++;entry.amount+=amount;amount=entry.amount;
  }
  if(Math.abs(amount)<=Math.abs(record[direction]??0))return 0;
  if(direction==='up')delete record.upSource;
  record[direction]=amount;
  return amount;
}

// Each group shares one opportunity roll. Zero dice means a guaranteed effect
// only when specified by the catalogue, never when reduced to zero by an ability.
export function opportunity(dice:number,attacker:string[],defender:string[],enemy:boolean,gear:import('./battle-held-passives.ts').HeldCarrier={}){
  const pool=opportunityPoolSize({baseDice:dice,source:{...gear,abilities:attacker},target:{abilities:defender},enemy,isMove:true});
  return pool?rollBattlePool({mode:'digital',pool}).faces:[];
}
