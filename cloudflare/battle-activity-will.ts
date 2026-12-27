// Pure TypeScript port of pure helpers from public/api/activity_will.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

import {effectiveBattleSuccesses} from './battle-rules.ts';

export type ActivityRoll={
  successes:number;
  rawSuccesses?:number;
  automatic?:number;
  willFate?:boolean;
  will?:Record<string,unknown>;
  [key:string]:unknown;
};

export function applyActivityFateRoll(
  roll:ActivityRoll,
  will:Record<string,unknown>|null|undefined
):ActivityRoll{
  if(!will) return {...roll};
  const next:ActivityRoll={
    ...roll,
    rawSuccesses:roll.successes,
    automatic:1,
    willFate:true,
    will:{...will},
  };
  next.successes=effectiveBattleSuccesses({
    mode:'successes',
    faces:[],
    pool:0,
    difficulty:1,
    formula:'',
    successes:roll.successes,
    automatic:1,
    willFate:true,
    passed:true,
  });
  return next;
}

export function summarizeActivityWill(result:unknown):{spent:number;recovered:number}{
  let spent=0;
  let recovered=0;
  const walk=(node:unknown):void=>{
    if(!node||typeof node!=='object') return;
    if(Array.isArray(node)){
      for(const item of node) walk(item);
      return;
    }
    for(const [key,value] of Object.entries(node as Record<string,unknown>)){
      if(key==='spent'&&typeof value==='number'&&Number.isInteger(value)) spent+=value;
      else if(key==='recovered'&&typeof value==='number'&&Number.isInteger(value)) recovered+=value;
      else walk(value);
    }
  };
  walk(result);
  return {spent,recovered};
}
