import {canonicalSkill,skillValue} from '../src/data/pokeroleSkills.ts';

const aliases:Record<string,string>={
  str:'str forza strength for attacco atk',dex:'dex des destrezza dexterity velocita vel',
  vit:'vit vitalita vitality',spe:'spe speciale special spatk attacco-speciale',
  ins:'ins int intuito percezione insight',acc:'acc precisione accuracy',
  tou:'tou grinta robustezza tough',coo:'coo classe cool',bea:'bea bellezza beauty',
  cut:'cut tenerezza grazia cute',cle:'cle acume clever',will:'will willpower volonta',
  happiness:'felicita happiness',loyalty:'lealta loyalty'
};
const social:Record<string,string>={tou:'tough',coo:'cool',bea:'beauty',cut:'cute',cle:'clever'};
const normalize=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-');

// Port of pokelar_battle_formula_pool: no evaluation of executable expressions.
export function battleFormulaPool(formula:unknown,pokemon:Record<string,unknown>,power?:unknown):number|null{
  if(typeof formula!=='string'||!formula.trim()||formula.length>512)return null;
  const tokens=formula.split(/(\b(?:o|or|oppure)\b|[()\/+−–-])/iu).map(s=>s.trim()).filter(Boolean);
  if(tokens.length>128)return null;
  let cursor=0,depth=0;
  function atom():number|null{
    const token=tokens[cursor++];
    if(token==='('){
      if(++depth>16)return null;
      const value=expression();depth--;
      return tokens[cursor++]===')'?value:null;
    }
    if(!token||! /^[\p{L}\p{M}\d ]+$/u.test(token))return null;
    if(/^\d+$/.test(token))return Number(token);
    const key=normalize(token);
    if(['potenza','power','potenza-base','danno-base','danno'].includes(key))
      return /^\d+$/.test(String(power))?Number(power):null;
    for(const [stat,names] of Object.entries(aliases)){
      if(!names.split(' ').includes(key))continue;
      const stats=pokemon.stats as Record<string,unknown>|undefined;
      const value=stats?.[stat]??(pokemon.socialStats as Record<string,unknown>|undefined)?.[social[stat]]??(stat==='will'?pokemon.willCurrent:['happiness','loyalty'].includes(stat)?pokemon[stat]:undefined);
      return typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:null;
    }
    const skill=canonicalSkill(token);
    if(!skill)return null;
    const value=skillValue((pokemon.skills??{}) as Record<string,unknown>,skill);
    return Number.isSafeInteger(value)&&value>=0?value:null;
  }
  function alternative():number|null{
    let value=atom();
    while(value!==null&&['o','or','/'].includes((tokens[cursor]??'').toLowerCase())){
      cursor++;const next=atom();value=next===null?null:Math.max(value,next);
    }
    return value;
  }
  function sum():number|null{
    let op=['+','-','−','–'].includes(tokens[cursor]??'')?tokens[cursor++]:'+';
    let total=0;
    while(true){
      const value=alternative();if(value===null)return null;
      total+=op==='+'?value:-value;
      op=tokens[cursor]??'';
      if(!['+','-','−','–'].includes(op))return total;
      cursor++;
    }
  }
  function expression():number|null{
    let value=sum();
    while(value!==null&&(tokens[cursor]??'').toLowerCase()==='oppure'){
      cursor++;const next=sum();value=next===null?null:Math.max(value,next);
    }
    return value;
  }
  const value=expression();
  return value!==null&&Number.isSafeInteger(value)&&cursor===tokens.length?Math.max(0,value):null;
}
