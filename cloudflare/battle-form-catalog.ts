// The empty key identifies the base form. A missing key is never a base form.
export async function resolveBattleForm(db:D1Database,sourceId:number,form:string){
  const {results}=await db.prepare(`SELECT dst.id, f.form_key, t.template
    FROM species src JOIN species dst ON dst.dex=src.dex
    JOIN battle_form_keys f ON f.species=dst.id
    LEFT JOIN pokemon_templates t ON t.species=dst.id
    WHERE src.id=? AND src.dex<>'' AND f.form_key=? LIMIT 2`)
    .bind(sourceId,form).all<{id:number;form_key:string;template:string|null}>();
  if(results.length!==1||!results[0].template)return null;
  const row=results[0];
  return {speciesId:row.id,slug:row.form_key,template:JSON.parse(results[0].template) as Record<string,unknown>};
}

type Stats=Record<string,number>;
type Template={stats?:Stats;attrLimits?:Stats;hpBase?:number|string};

// Always compare with the original sheet, even when changing stance repeatedly.
export function formOffsets(sheet:Stats,base:Template,target:Template,tabletop:boolean){
  const delta:Stats={};
  for(const key of ['str','dex','vit','spe','ins']){
    const from=Number(base.stats?.[key]),to=Number(target.stats?.[key]),current=Number(sheet[key]);
    const limit=Number(target.attrLimits?.[key+'Max']??target.attrLimits?.[key]??Infinity);
    if(![from,to,current].every(Number.isFinite)||Number.isNaN(limit))return null;
    delta[key]=Math.min(limit,to+Math.max(0,current-from))-current;
  }
  delta.defense=delta.vit;
  delta.specialDefense=tabletop?delta.vit:delta.ins;
  const hp=Number(target.hpBase)-Number(base.hpBase)+delta.vit;
  return Number.isInteger(hp)?{delta,hp}:null;
}

// Rome is ahead of UTC. Read the offset at the destination midnight so
// crossing a daylight-saving boundary does not assume a 24-hour day.
export function nextRomeMidnight(now:number){
  const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Rome',hourCycle:'h23',
    year:'numeric',month:'numeric',day:'numeric',hour:'numeric'});
  const parts=(ms:number)=>Object.fromEntries(fmt.formatToParts(ms).map(p=>[p.type,Number(p.value)]));
  const local=parts(now*1000);
  const next=Date.UTC(local.year,local.month-1,local.day+1);
  return next/1000-parts(next).hour*3600;
}
