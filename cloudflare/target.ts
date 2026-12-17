import {dexDefense} from './defensive-traits.ts';
import {fail,type Member} from './auth.ts';
import type {Module} from './devices.ts';

type Fields=Record<string,unknown>;
type Target=Fields & {speciesId:number|null;pokemonName:string;lastUpdated:string;authorizedDexLevel:number};
const pick=(data:Fields,names:string[])=>Object.fromEntries(names.filter(n=>Object.hasOwn(data,n)).map(n=>[n,data[n]]));

export async function saveTarget(db:D1Database,c:string,req:Request){
  const b=await req.json<Fields>();
  if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'INVALID_TARGET');
  const dexLevel=Number(b.dexLevel??1);
  if(![1,2,3].includes(dexLevel))fail(400,'DEX_LEVEL');
  const target:Fields={dexLevel,lastUpdated:new Date().toISOString()};
  for(const key of ['levelStatus','contextNotes']){
    if(b[key]!=null&&typeof b[key]!=='string')fail(400,'INVALID_TARGET');
    target[key]=b[key]??null;
  }
  if(b.pokemonId){
    const id=Number(b.pokemonId);
    if(!Number.isSafeInteger(id)||!await db.prepare('SELECT 1 FROM dex_members WHERE campaign=? AND pokemon=?').bind(c,id).first())
      fail(404,'POKEMON_NOT_FOUND','Pokémon individuale non disponibile.');
    target.pokemonId=id;
  }else{
    for(const key of ['pokemonName','dexNumber','variant','rank','nature','rankNature']){
      if(b[key]!=null&&typeof b[key]!=='string')fail(400,'INVALID_TARGET');
      target[key]=(b[key] as string|undefined)?.trim()||null;
    }
    const name=String(target.pokemonName??'');
    if(!name)fail(400,'NAME_REQUIRED','Indica il nome del Pokémon.');
    const digits=String(target.dexNumber??'').match(/\d{1,4}/)?.[0];
    const dex=digits?'#'+String(Number(digits)).padStart(3,'0'):null;
    const match=await db.prepare(`SELECT id FROM species WHERE (? IS NULL OR dex=?)
      AND ? COLLATE NOCASE IN (name,catalog,form) ORDER BY id LIMIT 1`).bind(dex,dex,name).first('id');
    target.speciesId=match??(dex?await db.prepare('SELECT id FROM species WHERE dex=? AND base=1 ORDER BY id LIMIT 1').bind(dex).first('id'):null);
    for(const key of ['sheetStats','sheetSkills','sheetMoves','sheetHp']){
      if(b[key]!=null&&(key==='sheetHp'?typeof b[key]!=='object':!Array.isArray(b[key])))fail(400,'INVALID_SHEET');
      target[key]=b[key]??[];
    }
  }
  const json=JSON.stringify(target);
  if(json.length>100000)fail(413,'TARGET_TOO_LARGE');
  await db.prepare('INSERT INTO dex_targets VALUES(?,?) ON CONFLICT(campaign) DO UPDATE SET target=excluded.target').bind(c,json).run();
}

export async function readTarget(db:D1Database,m:Member){
  const c=m.campaignId,master=m.role==='master';
  let revision=0,level=3,med=false;
  if(!master){
    if(!m.trainerId)fail(403,'TRAINER_REQUIRED');
    const row=await db.prepare(`SELECT revision,state->'modules' modules FROM roster r
      JOIN trainers t ON t.id=r.trainer AND t.campaign=r.campaign WHERE r.campaign=? AND r.trainer=? AND t.powered=1`)
      .bind(c,m.trainerId).first<{revision:number;modules:string}>();
    if(!row)fail(403,'DEVICE_OFF');
    revision=row.revision;
    const mods:Module[]=JSON.parse(row.modules);
    const equipped=(id:string)=>mods.find(x=>x.moduleId===id&&x.enabled&&x.equippedSlot)?.level??0;
    level=equipped('DEX');
    med=equipped('MED')>0;
    if(![1,2,3].includes(level))return {dexTarget:null,revision};
  }
  const row=await db.prepare(`SELECT d.target,p.profile,
    (SELECT j.value->'values' FROM holders h JOIN roster r USING(campaign,trainer),json_each(r.state,'$.pokemon') j
      WHERE h.campaign=d.campaign AND h.pokemon=p.pokemon AND j.value->>'$.values.dbId'=p.pokemon LIMIT 1) vitals,
    s.profile species FROM dex_targets d LEFT JOIN dex_members p ON p.campaign=d.campaign AND p.pokemon=d.target->>'$.pokemonId'
    LEFT JOIN dex_species s ON s.species=coalesce(p.profile->>'$.speciesId',d.target->>'$.speciesId')
    WHERE d.campaign=?`).bind(c).first<{target:string;profile:string|null;vitals:string|null;species:string|null}>();
  if(!row)return {dexTarget:null,revision};
  const d:Target=JSON.parse(row.target);
  d.authorizedDexLevel=level;
  if(row.species)d.speciesProfile=JSON.parse(row.species);
  if(d.pokemonId){
    if(!row.profile)return {dexTarget:null,revision};
    const p={...JSON.parse(row.profile),...pick(JSON.parse(row.vitals??'{}'),['hpCurrent','hpMax','willCurrent','willMax','statusCondition','notes'])};
    if(master||level>=2)p.derived={...p.derived,...await dexDefense(db,c,Number(d.pokemonId))};
    Object.assign(d,{pokemonName:p.name,dexNumber:p.dexNumber??'',speciesId:p.speciesId??d.speciesId??null,
      variant:p.formName,rank:p.rank,nature:p.nature,rankNature:[p.rank,p.nature].filter(Boolean).join(' / ')});
    if(master)d.pokemon=p;
    else{
      const keys=['name','nickname','species','speciesId','formName','dexNumber','types','nature','spriteUrl'];
      if(level>=2)keys.push('rank','stats','socialStats','hpMax','abilities');
      if(level>=3)keys.push('skills');
      const visible=pick(p,keys);
      if(level>=2&&p.derived)visible.derived=pick(p.derived,['defense','specialDefense']);
      if(level>=3)visible.moves=(p.moves??[]).filter((move:Fields)=>move.isLearned??true);
      d.pokemon=visible;
      if(med&&typeof p.hpCurrent==='number')d.currentHp=Math.max(0,p.hpCurrent);
    }
  }
  if(!master){
    d.dexLevel=level;
    delete d.pokemonId;delete d.rankNature;delete d.levelStatus;
    const hp=d.sheetHp as Fields|undefined;
    if(med&&d.currentHp==null&&typeof hp?.current==='number')d.currentHp=Math.max(0,hp.current);
    if(hp)d.sheetHp=pick(hp,['max']);
    if(level<3){delete d.sheetMoves;delete d.sheetSkills;}
    if(level<2){delete d.sheetStats;delete d.sheetHp;delete d.rank;}
  }
  return {dexTarget:d,revision};
}
