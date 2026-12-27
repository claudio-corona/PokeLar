import {pokemonSkillGroups} from '../src/data/pokeroleSkills.ts';
import {fail} from './auth.ts';
import {itemAttributeKeys,socialKeys,type ItemProgression} from './item-progression.ts';

export type RankBudget={name:string;attributes:number;social:number;skills:number;skillCap:number};

function index(size:number){
  const max=0x100000000-(0x100000000%size);
  let sample:number;
  do sample=crypto.getRandomValues(new Uint32Array(1))[0];while(sample>=max);
  return sample%size;
}

// Draw one point at a time from the traits still below their limit, as in progression.php.
export function generateTraits(progress:ItemProgression,rank:RankBudget){
  if(itemAttributeKeys.some(key=>!(progress.attributes[key]>0)))fail(400,'INCOMPLETE_SPECIES');
  const skills:Record<string,number>=Object.fromEntries(pokemonSkillGroups.flatMap(g=>g.keys).map(key=>[key,0]));
  const groups={attributes:progress.attributes,social:progress.social,skills};
  const limits:Record<keyof typeof groups,Record<string,number>>={
    attributes:progress.limits,social:Object.fromEntries(socialKeys.map(k=>[k,5])),
    skills:Object.fromEntries(Object.keys(skills).map(k=>[k,rank.skillCap]))
  };
  for(const bucket of ['attributes','social','skills'] as const){
    const values=groups[bucket],allocated:Record<string,number>={};
    let remaining=rank[bucket];
    while(remaining>0){
      const available=Object.keys(values).filter(key=>values[key]<limits[bucket][key]);
      if(!available.length)break;
      const key=available[index(available.length)];
      values[key]++;
      allocated[key]=(allocated[key]??0)+1;
      remaining--;
    }
    progress.allocated[bucket]=allocated;
    progress.pending[bucket]=remaining;
  }
  return skills;
}

export function initialMoves(pool:{id:number;rank:number|null;name:string}[],rank:number,limit:number,requested:unknown,automatic:boolean){
  const available=pool.filter(move=>move.rank!==null&&move.rank<=rank);
  const selected=[];
  if(automatic){
    while(available.length&&selected.length<limit)selected.push(available.splice(index(available.length),1)[0]);
  }else{
    if(!Array.isArray(requested)||requested.length>limit)fail(400,'INVALID_START_MOVES','Verifica il limite di mosse iniziali.');
    for(const entry of requested){
      const i=available.findIndex(move=>entry?.moveId!=null?entry.moveId===move.id:
        typeof entry?.name==='string'&&entry.name.trim().toLowerCase()===move.name.toLowerCase());
      if(i<0)fail(400,'INVALID_START_MOVE','Scegli mosse distinte della specie al rango attuale o inferiore.');
      selected.push(available.splice(i,1)[0]);
    }
  }
  return selected.map(({id,...move})=>({...move,moveId:id,isLearned:true,isPrepared:true}));
}
