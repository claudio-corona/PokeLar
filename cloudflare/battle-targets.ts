import {fail} from './auth.ts';

export function targetMode(target:unknown,slug:unknown){
  if(slug==='transform')return 'single';
  if(slug==='lunar-blessing')return 'singleEnemy';
  if(slug==='healing-wish'||slug==='lunar-dance')return 'self';
  if(['dark-pulse','uproar','thrash','raging-fury','outrage','petal-dance'].includes(String(slug)))return 'randomEnemy';
  const label=String(target??'').normalize('NFD').toLowerCase().replace(/[\u0300-\u036f]/g,'').trim().replace(/[^a-z0-9]+/g,'-');
  if(label==='area')return 'area';
  if(label==='chi-la-usa'||label.startsWith('chi-la-usa-in-forma'))return 'self';
  if(label==='un-alleato')return 'ally';
  if(label==='alleati-a-portata')return 'allies';
  if(label==='chi-la-usa-o-un-alleato')return 'selfOrAlly';
  if(label.startsWith('chi-la-usa-e-gli-alleati'))return 'selfAndAllies';
  if(label==='lato-alleato-del-campo')return 'alliedSide';
  if(label==='lato-avversario-del-campo')return 'enemySide';
  if(['intero-campo','campo-di-battaglia','battlefield'].includes(label))return 'field';
  if(label.startsWith('un-nemico-casuale'))return 'randomEnemy';
  if(label.startsWith('tutti-i-nemici'))return 'enemies';
  if(label==='un-nemico-o-un-alleato')return 'single';
  if(label.startsWith('un-nemico'))return 'singleEnemy';
  if(label.startsWith('un-')||label==='single-target')return 'single';
  return '';
}
export type TargetMode=ReturnType<typeof targetMode>;
type Member={visible:boolean;key:string;team:string;active:boolean;isPokemon:boolean;trainerId:number|null;inArena?:boolean;
  hpCurrent?:number;manualOutOfRange?:boolean;outOfRange?:string[]};
type Field={participants:Record<string,Member>;official:boolean};

// The caller supplies the same visibility predicate for previews and submissions.
export function targetCandidates(state:Field,source:Member,mode:TargetMode,visible:(p:Member)=>boolean,grant?:string|true){
  return Object.values(state.participants).filter(p=>{
    if(!p.active||!visible(p))return false;
    const self=p.key===source.key,ally=p.team===source.team;
    if(!self&&(source.outOfRange?.includes(p.key)||p.manualOutOfRange&&grant!==true&&p.key!==grant))return false;
    if(!p.isPokemon&&(state.official||!p.inArena||!['single','singleEnemy','randomEnemy','area','enemies'].includes(mode)))return false;
    if((!p.isPokemon||['area','enemies','randomEnemy'].includes(mode))&&(p.hpCurrent??0)<=0)return false;
    switch(mode){
      case 'self':case 'field':return self;
      case 'ally':case 'allies':return ally&&!self;
      case 'singleEnemy':case 'randomEnemy':case 'enemies':case 'enemySide':return !ally;
      case 'selfOrAlly':case 'selfAndAllies':case 'alliedSide':return ally;
      case 'single':case 'area':return !self;
      default:return true;
    }
  }).map(p=>p.key);
}

export function targetLimit(values:{rank?:string;derived?:Record<string,number>}){
  const limit=values.derived?.targetLimit;
  if(limit&&Number.isSafeInteger(limit)&&limit>0)return Math.min(64,limit);
  const index=['starter','rookie','standard','advanced','expert','ace','master','champion'].indexOf(values.rank?.toLowerCase()??'');
  return [1,2,3,4,5,6,8,10][index]??1;
}

export function selectTargets(state:Field,source:Member,mode:TargetMode,candidates:string[],limit:number,selected:string[]){
  if(!selected.length&&['self','field','alliedSide'].includes(mode))selected=[source.key];
  if(mode==='selfAndAllies'&&!selected.includes(source.key))selected=[source.key,...selected];
  if(mode==='area'){
    const enemy=(key:string)=>state.participants[key].team!==source.team;
    const enemies=candidates.filter(enemy);
    const required=[...enemies,...candidates.filter(k=>!enemy(k))].slice(0,limit);
    if(!selected.length)selected=required;
    if(selected.length!==required.length||selected.filter(enemy).length!==Math.min(limit,enemies.length))
      fail(409,'AREA_TARGETS_REQUIRED','Completa i bersagli dell’Area dando precedenza ai nemici a portata.');
  }
  if((mode&&!selected.length)||selected.some(key=>!candidates.includes(key)))
    fail(409,'INVALID_MOVE_TARGET','Scegli un bersaglio valido a portata.');
  if(selected.length>limit||selected.length>1&&mode&&!['area','enemies','allies','selfAndAllies'].includes(mode))
    fail(409,'MOVE_TARGET_LIMIT','Numero di bersagli non valido per la mossa e il rango.');
  return selected;
}

export function drawTarget(keys:string[]){
  if(!keys.length)fail(409,'INVALID_MOVE_TARGET','Nessun bersaglio a portata.');
  return keys[drawIndex(keys.length)];
}

export function drawIndex(length:number){
  if(!Number.isSafeInteger(length)||length<1||length>2**32)throw new RangeError("Invalid sample size");
  const sample=new Uint32Array(1);
  const range=2**32,cutoff=range-range%length;
  do{crypto.getRandomValues(sample);}while(sample[0]>=cutoff);
  return sample[0]%length;
}
