// Pure TypeScript port of public/api/pokemon_skill_cleanup.php (MC02).
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

function slugText(raw:string):string{
  return raw
    .replace(/\s*\([^)]*\)\s*$/u,'')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g,'-')
    .replace(/^-+|-+$/g,'');
}

export function canonicalRemovedPokemonSkill(key:string):'empathy'|'medicine'|null{
  const slug=slugText(key);
  if(slug==='empathy'||slug==='empatia') return 'empathy';
  if(slug==='medicine'||slug==='medicina') return 'medicine';
  return null;
}

export function isRemovedPokemonSkill(key:string):boolean{
  return canonicalRemovedPokemonSkill(key)!==null;
}

export function filterRemovedPokemonSkills<T>(skills:Readonly<Record<string,T>>):Record<string,T>{
  const out:Record<string,T>={};
  for(const [k,v] of Object.entries(skills)){
    if(!isRemovedPokemonSkill(k)) out[k]=v;
  }
  return out;
}

export function assertPokemonSkillInput(
  skills:unknown
):{ok:true;skills:Record<string,unknown>}|{ok:false;reason:string}{
  if(!skills||typeof skills!=='object'||Array.isArray(skills)){
    return {ok:false,reason:'Competenze Pokémon non valide.'};
  }
  const obj=skills as Record<string,unknown>;
  for(const key of Object.keys(obj)){
    if(isRemovedPokemonSkill(key)){
      return {ok:false,reason:'Empatia e Medicina sono competenze degli Allenatori, non dei Pokémon.'};
    }
  }
  return {ok:true,skills:{...obj}};
}

export function parseSkillCleanupUint(value:unknown):number|null{
  if(typeof value==='number'){
    return Number.isInteger(value)&&value>=0&&Number.isSafeInteger(value)?value:null;
  }
  if(typeof value!=='string'||!/^(0|[1-9][0-9]*)$/.test(value)) return null;
  const parsed=Number(value);
  return Number.isSafeInteger(parsed)&&parsed>=0?parsed:null;
}

export type SkillCleanupRemovedEntry={
  stored:Record<string,unknown>;
  allocated:Record<string,unknown>;
  refund:number;
};

export type SkillCleanupPlan={
  skills:Record<string,unknown>;
  state:Record<string,unknown>;
  refund:number;
  removed:Record<string,SkillCleanupRemovedEntry>;
  warnings:string[];
};

function isPlainObject(v:unknown):v is Record<string,unknown>{
  return Boolean(v)&&typeof v==='object'&&!Array.isArray(v);
}

/** Pure planner. Any ambiguity makes the entire plan a no-op, never a partial removal. */
export function planPokemonSkillCleanup(
  rawSkills:Readonly<Record<string,unknown>>,
  rawState:Readonly<Record<string,unknown>>
):SkillCleanupPlan{
  const originalSkills:Record<string,unknown>={...rawSkills};
  const originalState:Record<string,unknown>=structuredClone(rawState) as Record<string,unknown>;
  const fail=(errors:string[]):SkillCleanupPlan=>({
    skills:originalSkills,
    state:originalState,
    refund:0,
    removed:{},
    warnings:errors,
  });

  const skills:Record<string,unknown>={...rawSkills};
  const state:Record<string,unknown>=structuredClone(rawState) as Record<string,unknown>;

  for(const bucket of ['allocated','pending','baseBreakdown']){
    if(Object.prototype.hasOwnProperty.call(state,bucket)&&!isPlainObject(state[bucket])){
      return fail([`Struttura progressione non valida: ${bucket}`]);
    }
  }
  for(const bucket of ['allocated','baseBreakdown']){
    const obj=state[bucket] as Record<string,unknown>|undefined;
    if(obj&&Object.prototype.hasOwnProperty.call(obj,'skills')&&!isPlainObject(obj.skills)){
      return fail([`Struttura competenze non valida: ${bucket}`]);
    }
  }

  const pendingObj=state.pending as Record<string,unknown>|undefined;
  const pending=parseSkillCleanupUint(pendingObj?.skills??0);
  if(pending===null||(pendingObj&&Object.prototype.hasOwnProperty.call(pendingObj,'skills')&&pendingObj.skills===null)){
    return fail(['Riserva punti competenze non valida.']);
  }

  let refund=0;
  const removed:Record<string,SkillCleanupRemovedEntry>={};
  const warnings:string[]=[];

  for(const id of ['empathy','medicine'] as const){
    const matches:Record<string,unknown>={};
    const alloc:Record<string,unknown>={};
    const origins:Record<string,unknown>={};
    for(const [k,v] of Object.entries(skills)){
      if(canonicalRemovedPokemonSkill(k)===id) matches[k]=v;
    }
    const allocSkills=(state.allocated as Record<string,unknown>|undefined)?.skills as Record<string,unknown>|undefined;
    for(const [k,v] of Object.entries(allocSkills??{})){
      if(canonicalRemovedPokemonSkill(k)===id) alloc[k]=v;
    }
    const originSkills=(state.baseBreakdown as Record<string,unknown>|undefined)?.skills as Record<string,unknown>|undefined;
    for(const [k,v] of Object.entries(originSkills??{})){
      if(canonicalRemovedPokemonSkill(k)===id) origins[k]=v;
    }
    if(!Object.keys(matches).length&&!Object.keys(alloc).length&&!Object.keys(origins).length) continue;

    const values=Object.values(matches).map(parseSkillCleanupUint);
    const allocValues=Object.values(alloc).map(parseSkillCleanupUint);
    const raw=values.length?values[0]:null;
    const allocated=allocValues.length?allocValues[0]:0;
    const distinctValues=new Set(values);
    const distinctAlloc=new Set(allocValues);

    if(
      values.includes(null)||
      allocValues.includes(null)||
      distinctValues.size>1||
      distinctAlloc.size>1||
      (raw===null&&((allocated??0)>0||Object.keys(origins).length>0))||
      (allocated??0)>(raw??0)
    ){
      warnings.push(`Valori discordanti per ${id}: verifica manuale.`);
      continue;
    }

    let originBlocked=false;
    for(const origin of Object.values(origins)){
      if(!isPlainObject(origin)){
        originBlocked=true;
        break;
      }
      const hasExtra=Object.keys(origin).some((k)=>k!=='age'&&k!=='master');
      const hasNonZero=Object.values(origin).some((v)=>parseSkillCleanupUint(v)!==0);
      if(hasExtra||hasNonZero){
        originBlocked=true;
        break;
      }
    }
    if(originBlocked){
      warnings.push(`Origine dei punti da riconciliare per ${id}.`);
      continue;
    }

    const add=raw??0;
    if(add>Number.MAX_SAFE_INTEGER-refund||pending>Number.MAX_SAFE_INTEGER-refund-add){
      return fail(['Riserva punti fuori limite.']);
    }
    refund+=add;
    removed[id]={stored:matches,allocated:alloc,refund:add};
    for(const k of Object.keys(matches)) delete skills[k];
    if(allocSkills){
      for(const k of Object.keys(alloc)) delete allocSkills[k];
    }
    if(originSkills){
      for(const k of Object.keys(origins)) delete originSkills[k];
    }
  }

  if(warnings.length) return fail(warnings);

  if(state.megaProfiles!==undefined&&!isPlainObject(state.megaProfiles)){
    return fail(['Profili Mega non leggibili.']);
  }
  if(state.training!==undefined&&!isPlainObject(state.training)){
    return fail(['Allenamento non leggibile.']);
  }
  const megaProfiles=(state.megaProfiles as Record<string,unknown>|undefined)??{};
  for(const profile of Object.values(megaProfiles)){
    if(!isPlainObject(profile)) return fail(['Profilo Mega non leggibile.']);
    const alloc=profile.allocation;
    if(alloc!==undefined&&!isPlainObject(alloc)) return fail(['Profilo Mega non leggibile.']);
    const formSkills=(alloc as Record<string,unknown>|undefined)?.skills;
    if(formSkills!==undefined&&!isPlainObject(formSkills)) return fail(['Profilo Mega non leggibile.']);
    if(isPlainObject(formSkills)&&Object.keys(formSkills).some(isRemovedPokemonSkill)){
      warnings.push('Profilo Mega da riconciliare prima della bonifica.');
    }
  }
  const training=state.training as Record<string,unknown>|undefined;
  const test=training?.pokemonTest;
  if(
    (training?.phase==='pokemon'||training?.phase==='trainer')&&
    Array.isArray(test)&&
    typeof test[1]==='string'&&
    isRemovedPokemonSkill(test[1])
  ){
    warnings.push('Allenamento Pokémon da riconciliare.');
  }
  if(warnings.length) return fail([...new Set(warnings)]);

  if(refund>0){
    const prevPending=isPlainObject(state.pending)?state.pending:{};
    state.pending={
      attributes:0,
      social:0,
      skills:0,
      ...prevPending,
    };
    (state.pending as Record<string,unknown>).skills=pending+refund;
  }

  return {skills,state,refund,removed,warnings:[]};
}

function shallowSortedEqual(a:Record<string,unknown>,b:Record<string,unknown>):boolean{
  const ak=Object.keys(a).sort();
  const bk=Object.keys(b).sort();
  if(ak.length!==bk.length) return false;
  return ak.every((k,i)=>k===bk[i]&&a[k]===b[k]);
}

export function mergeVisiblePokemonSkills(
  stored:Readonly<Record<string,unknown>>,
  expected:unknown,
  input:unknown
):{ok:true;merged:Record<string,unknown>}|{ok:false;code:400|409;reason:string}{
  const validated=assertPokemonSkillInput(input);
  if(!validated.ok) return {ok:false,code:400,reason:validated.reason};
  if(!isPlainObject(expected)){
    return {ok:false,code:409,reason:'Le skill sono cambiate o non sono leggibili. Riapri la scheda prima di salvare.'};
  }
  const visible=filterRemovedPokemonSkills(stored);
  if(!shallowSortedEqual(visible,expected)){
    return {ok:false,code:409,reason:'Le skill sono cambiate o non sono leggibili. Riapri la scheda prima di salvare.'};
  }
  const historical:Record<string,unknown>={};
  for(const [k,v] of Object.entries(stored)){
    if(isRemovedPokemonSkill(k)) historical[k]=v;
  }
  return {ok:true,merged:{...validated.skills,...historical}};
}
