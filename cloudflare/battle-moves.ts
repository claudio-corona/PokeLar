import {fail} from './auth.ts';

export const SUPPORTED_MOVE_HOOKS=new Set([
  'drain',
  'recoil',
  'heal-percent',
  'wish',
  'healing-wish',
  'lunar-dance',
  'aqua-ring',
  'ingrain',
  'heal-block',
  'psychic-noise',
  'purify',
  'stat-stage',
  'apply-condition',
  'clear-condition',
  'set-weather',
  'set-terrain',
  'set-screen',
  'trick-room',
  'protect',
  'substitute',
  'pursuit',
  'forced-switch',
  'lucky-chant',
  'stockpile',
  'spit-up',
  'swallow',
  'pain-split'
]);

export type MoveHook={
  kind:string;
  target?:'self'|'target'|'team';
  value?:number;
  ratio?:number;
  stat?:string;
  condition?:string;
  presetId?:string;
  rounds?:number;
  name?:string;
  label?:string;
};

export function assertMoveHooksSupported(raw:unknown):MoveHook[]{
  if(raw===undefined||raw===null)return [];
  if(!Array.isArray(raw)||raw.length>12)fail(400,'INVALID_MOVE_HOOKS','Hook mossa non validi.');
  const parsed:MoveHook[]=[];
  for(const item of raw){
    if(!item||typeof item!=='object'||Array.isArray(item))fail(400,'INVALID_MOVE_HOOKS','Hook mossa non valido.');
    const rec=item as Record<string,unknown>;
    const kind=typeof rec.kind==='string'?rec.kind.trim():'';
    if(!kind||!SUPPORTED_MOVE_HOOKS.has(kind)){
      fail(501,'MOVE_HOOK_NOT_MIGRATED',`Hook mossa '${kind||'sconosciuto'}' non ancora supportato dal Worker.`);
    }
    const hook:MoveHook={kind};
    if(rec.target==='self'||rec.target==='target'||rec.target==='team')hook.target=rec.target;
    if(typeof rec.value==='number'&&Number.isFinite(rec.value)&&Math.abs(rec.value)<=100)hook.value=Math.trunc(rec.value);
    if(typeof rec.ratio==='number'&&Number.isFinite(rec.ratio)&&rec.ratio>=0&&rec.ratio<=2)hook.ratio=rec.ratio;
    if(typeof rec.stat==='string')hook.stat=rec.stat.trim().slice(0,24).toLowerCase();
    if(typeof rec.condition==='string')hook.condition=rec.condition.trim().slice(0,32);
    if(typeof rec.presetId==='string')hook.presetId=rec.presetId.trim().slice(0,48);
    if(typeof rec.rounds==='number'&&Number.isInteger(rec.rounds)&&rec.rounds>=0&&rec.rounds<=20)hook.rounds=rec.rounds;
    if(typeof rec.name==='string')hook.name=rec.name.trim().slice(0,80);
    if(typeof rec.label==='string')hook.label=rec.label.trim().slice(0,120);
    parsed.push(hook);
  }
  return parsed;
}

export function clampStatStage(val:number):number{
  return Math.max(-6,Math.min(6,Math.trunc(val)));
}

export function statStageBonus(stage:number):number{
  if(stage===0)return 0;
  return Math.trunc(stage/2)+(stage>0&&stage===1?1:stage<0&&stage===-1?-1:0);
}
