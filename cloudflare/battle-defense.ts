import {projectDefense,type DefensiveTraits} from './defensive-traits.ts';

// The same read expression is compared again inside the encounter's atomic CAS.
export const battleDefenseSnapshotSQL=`SELECT json_object(
 'settings',(SELECT settings FROM rules WHERE campaign=?),
 'clock',(SELECT json_object('hour',hour,'effects',effects) FROM campaign_clock WHERE campaign=?),
 'bases',json((SELECT coalesce(json_group_array(json_object('mode',mode,'defense',defense,
   'special_defense',special_defense,'defense_limit',defense_limit,'special_defense_limit',special_defense_limit)),'[]')
   FROM (SELECT * FROM defensive_traits WHERE campaign=? AND pokemon=? ORDER BY mode)))
) snapshot`;

export const battleDefenseGuardSQL=battleDefenseSnapshotSQL.replace('pokemon=?','pokemon=CAST(j.key AS INTEGER)');

export async function readBattleDefense(db:D1Database,campaign:string,pokemon:number){
  const snapshot=(await db.prepare(battleDefenseSnapshotSQL).bind(campaign,campaign,campaign,pokemon).first<string>('snapshot'))!;
  return projectSnapshot(snapshot,pokemon);
}

// Fetch all targets in one D1 request, with the same bytes used by the CAS guard.
export async function readBattleDefenses(db:D1Database,campaign:string,ids:number[]){
  const reads=new Map<number,ReturnType<typeof projectSnapshot>>();
  if(!ids.length)return reads;
  const {results}=await db.prepare(`SELECT j.key pokemon, (${battleDefenseGuardSQL}) snapshot FROM json_each(?) j`)
    .bind(campaign,campaign,campaign,JSON.stringify(Object.fromEntries(ids.map(id=>[id,1]))))
    .all<{pokemon:string;snapshot:string}>();
  for(const row of results)reads.set(Number(row.pokemon),projectSnapshot(row.snapshot,Number(row.pokemon)));
  return reads;
}

function projectSnapshot(snapshot:string,pokemon:number){
  const data=JSON.parse(snapshot) as {settings:string|null;clock:string|{hour:number|null;effects:string}|null;bases:(DefensiveTraits&{mode:string})[]};
  const mode=data.settings&&JSON.parse(data.settings).defenseMode==='tabletop'?'tabletop':'separate';
  const base=data.bases.find(b=>b.mode===mode);
  if(!base)return {snapshot,values:{} as Record<string,number>};
  const clock=typeof data.clock==='string'?JSON.parse(data.clock) as {hour:number|null;effects:string}:data.clock;
  const records=clock?JSON.parse(clock.effects) as {pokemon_id:number|null;state:string;expire_hour:number|null;effect_json:string}[]:[];
  const active=records.filter(e=>Number(e.pokemon_id)===pokemon&&e.state==='active'&&
    (clock?.hour===null||clock?.hour===undefined||e.expire_hour===null||e.expire_hour>clock.hour));
  return {snapshot,values:projectDefense(base,active.map(e=>JSON.parse(e.effect_json)))};
}
