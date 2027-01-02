import {isTeachAllowed,parseItemTriggerProfile} from './battle-item-triggers.ts';
import {POKELAR_RANKS,TRAINER_AGE_BONUSES} from './battle-progression-helpers.ts';
import {fail,type Member} from './auth.ts';

type Rule={speciesId:number;itemId:number;moveId:number;type:string};
type Settings={defenseMode:string;technicalMoves:Rule[];combatRules:{damageMode:string;actionLimit:number;autoRoll:boolean;autoPass:boolean};ranks?:unknown[];trainerAgeBonuses?:Record<string,{attributes:number;social:number}>};
const defaultCombatRules=()=>({damageMode:'standard',actionLimit:5,autoRoll:false,autoPass:false});
const defaultRanks=()=>POKELAR_RANKS.map(({name,attributes,social,skills,skillCap})=>({name,attributes,social,skills,skillCap}));
const defaultAgeBonuses=()=>Object.fromEntries(Object.entries(TRAINER_AGE_BONUSES).map(([k,v])=>[k,{...v}]));
export const defaultCampaignRules=():Settings=>({defenseMode:'tabletop',technicalMoves:[],combatRules:defaultCombatRules(),ranks:defaultRanks(),trainerAgeBonuses:defaultAgeBonuses()});
async function validate(db:D1Database,rules:Rule[]){
  if(!Array.isArray(rules)||rules.length>1000)fail(400,'INVALID_MOVES');
  const keys=new Set<string>();
  for(const entry of rules){
    if(!entry||!['MT','TR'].includes(entry.type)||![entry.itemId,entry.speciesId,entry.moveId].every(Number.isSafeInteger))
      fail(400,'INVALID_MOVES');
    const key=[entry.speciesId,entry.itemId,entry.moveId].join(':');
    if(keys.has(key))fail(400,'DUPLICATE_MOVE');
    keys.add(key);
  }
  if(!rules.length)return;
  const rows=await db.prepare(`SELECT i.profile,m.category,m.power,r.value->>'type' medium FROM json_each(?) r
    JOIN species s ON s.id=r.value->>'speciesId'
    JOIN teaching_items i ON i.id=r.value->>'itemId'
    JOIN teaching_moves m ON m.id=r.value->>'moveId'`).bind(JSON.stringify(rules))
    .all<{profile:string|null;category:string|null;power:string|null;medium:string}>();
  if(rows.results.length!==rules.length)fail(400,'UNKNOWN_MODEL');
  for(const row of rows.results){
    if(!row.profile)continue;
    const result=parseItemTriggerProfile(row.profile,'teach');
    if(result.status!=='ok'||!isTeachAllowed(result.profile,{category:row.category??undefined,power:row.power},row.medium))
      fail(400,'INCOMPATIBLE_MOVE','Mossa incompatibile con il profilo MT/TR.');
  }
}
export async function rules(db:D1Database,m:Member,account:string,req:Request){
  const row=await db.prepare('SELECT settings FROM rules WHERE campaign=?').bind(m.campaignId).first<{settings:string}>();
  const base=defaultCampaignRules();
  const raw:Partial<Settings>=row?JSON.parse(row.settings):{};
  const data:Settings={
    ...base,
    ...raw,
    defenseMode:typeof raw.defenseMode==='string'&&raw.defenseMode?raw.defenseMode:base.defenseMode,
    combatRules:{...base.combatRules,...(raw.combatRules&&typeof raw.combatRules==='object'?raw.combatRules:{})},
    technicalMoves:Array.isArray(raw.technicalMoves)?raw.technicalMoves:[],
    ranks:Array.isArray(raw.ranks)&&raw.ranks.length?raw.ranks:base.ranks,
    trainerAgeBonuses:raw.trainerAgeBonuses&&typeof raw.trainerAgeBonuses==='object'&&Object.keys(raw.trainerAgeBonuses).length?raw.trainerAgeBonuses:base.trainerAgeBonuses,
  };
  if(req.method==='GET'){
    if(m.role!=='master')data.technicalMoves=[];
    return data;
  }
  if(m.role!=='master')fail(403,'MASTER_REQUIRED');
  if(req.method!=='PUT')fail(405,'METHOD');
  const body=await req.json<Settings>(),r=body?.combatRules;
  if(!r||!['standard','average','maximum','lucky'].includes(r.damageMode)||![1,2,3,4,5].includes(r.actionLimit)||
    typeof r.autoRoll!=='boolean'||typeof r.autoPass!=='boolean'||Object.keys(r).length!==4||
    !['tabletop','separate','separate_hp_limit'].includes(body.defenseMode))fail(400,'INVALID_RULES');
  if(body.technicalMoves!=null){
    await validate(db,body.technicalMoves);
    data.technicalMoves=body.technicalMoves.map(({type,speciesId,itemId,moveId})=>({type,speciesId,itemId,moveId}));
  }
  data.defenseMode=body.defenseMode;
  data.combatRules=r;
  const write=row
    ?db.prepare('UPDATE rules SET settings=? WHERE campaign=? AND settings=?').bind(JSON.stringify(data),m.campaignId,row.settings)
    :db.prepare('INSERT INTO rules(campaign,settings) VALUES(?,?) ON CONFLICT(campaign) DO NOTHING').bind(m.campaignId,JSON.stringify(data));
  const [saved]=await db.batch([
    write,
    db.prepare("INSERT INTO audit(campaign,account,action) SELECT ?,?,'/progression/rules' WHERE changes()>0").bind(m.campaignId,account)
  ]);
  if(!saved.meta.changes)fail(409,'RULES_CHANGED');
  return {};
}
