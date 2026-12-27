// Pure TypeScript port of pokelar_puzzle_types and pokelar_puzzle_evaluate
// from public/api/entity_puzzles.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

import {evaluateMachineCircuit,type MachineCellOverride,type MachineGrid} from './battle-machine-circuit.ts';

export const PUZZLE_TYPES=[
  'rotating_circuits',
  'memory_sequence',
  'cipher_decode',
  'mastermind',
  'data_reconstruction',
  'frequency_sync',
  'energy_stabilization',
  'timing_precision',
  'system_repair',
  'flow_balancing',
  'genetic_recomposition',
  'energy_circuit',
] as const;

export type PuzzleType=(typeof PUZZLE_TYPES)[number];

export type PuzzleEvaluationResult=
  |{ok:false;code:400;reason:string}
  |{
    ok:true;
    solved:boolean;
    review:boolean;
    message:string;
    feedback:Record<string,unknown>;
  };

function expectedFields(type:string):string[]{
  switch(type){
    case 'rotating_circuits':
    case 'energy_circuit': return ['overrides'];
    case 'memory_sequence':
    case 'genetic_recomposition': return ['sequence'];
    case 'cipher_decode': return ['decodedText'];
    case 'mastermind': return ['guess'];
    case 'data_reconstruction': return ['order'];
    case 'frequency_sync': return ['frequency','amplitude','phase'];
    case 'energy_stabilization': return ['values','heldSeconds'];
    case 'timing_precision': return ['hits'];
    case 'system_repair': return ['installed'];
    case 'flow_balancing': return ['allocations'];
    default: return [];
  }
}

function arrayEqual(a:unknown,b:unknown):boolean{
  if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length) return false;
  return a.every((v,i)=>v===b[i]);
}

export function evaluatePuzzleAnswer(opts:{
  type:string;
  params:Readonly<Record<string,unknown>>;
  secret:Readonly<Record<string,unknown>>;
  submission:Readonly<Record<string,unknown>>;
  round:number;
  stock:number|null;
  quantity:number;
}):PuzzleEvaluationResult{
  const {type,params,secret,submission,round,stock,quantity}=opts;
  const fields=expectedFields(type);
  const keys=Object.keys(submission);
  if(
    keys.length!==fields.length||
    fields.some((f)=>!Object.prototype.hasOwnProperty.call(submission,f))
  ){
    return {ok:false,code:400,reason:'Risposta non valida.'};
  }

  let ok=false;
  let review=false;
  let feedback:Record<string,unknown>={};

  switch(type){
    case 'rotating_circuits':
    case 'energy_circuit':{
      const ov=submission.overrides;
      if(!ov||typeof ov!=='object'||Array.isArray(ov)){
        return {ok:false,code:400,reason:'Circuito non valido.'};
      }
      const res=evaluateMachineCircuit(
        params.circuitGrid as MachineGrid,
        ov as Readonly<Record<string,MachineCellOverride>>
      );
      if(!res.ok) return {ok:false,code:400,reason:res.reason};
      ok=res.success;
      feedback={total:res.total,satisfied:res.satisfied,success:res.success};
      break;
    }
    case 'memory_sequence':{
      const totalLen=Number(params.sequenceLength??0);
      const rounds=Number(params.sequenceRounds??1);
      const len=Math.min(totalLen,Math.max(3,Math.ceil((totalLen*round)/rounds)));
      const seq=(secret.sequence as readonly unknown[]|undefined)??[];
      ok=arrayEqual(submission.sequence,seq.slice(0,len));
      break;
    }
    case 'genetic_recomposition':
      ok=arrayEqual(submission.sequence,secret.sequence);
      break;
    case 'cipher_decode':
      ok=
        typeof submission.decodedText==='string'&&
        submission.decodedText.length<=120&&
        submission.decodedText.trim().toUpperCase()===secret.phrase;
      break;
    case 'mastermind':{
      const guess=submission.guess;
      const solution=(secret.solution as readonly unknown[]|undefined)??[];
      const symbols=(params.mastermindSymbols as readonly unknown[]|undefined)??[];
      if(
        !Array.isArray(guess)||
        guess.length!==solution.length||
        guess.some((v)=>!symbols.includes(v))
      ){
        return {ok:false,code:400,reason:'Combinazione non valida.'};
      }
      let exact=0;
      let partial=0;
      const rest:unknown[]=[];
      const other:unknown[]=[];
      for(let i=0;i<solution.length;i++){
        if(guess[i]===solution[i]) exact++;
        else{
          rest.push(solution[i]);
          other.push(guess[i]);
        }
      }
      for(const v of other){
        const idx=rest.indexOf(v);
        if(idx>=0){
          partial++;
          rest.splice(idx,1);
        }
      }
      ok=exact===solution.length;
      feedback={exact,partial,guess:[...guess]};
      break;
    }
    case 'data_reconstruction':
      ok=arrayEqual(submission.order,secret.order);
      break;
    case 'frequency_sync':{
      ok=true;
      const tolerance=Number(secret.tolerance??0);
      for(const k of ['frequency','amplitude','phase']){
        const v=submission[k];
        const maxVal=k==='phase'?180:100;
        if(
          typeof v!=='number'||!Number.isInteger(v)||
          v<0||v>maxVal||
          Math.abs(v-Number(secret[k]??0))>tolerance
        ){
          ok=false;
        }
      }
      break;
    }
    case 'energy_stabilization':{
      const specs=(params.stabilizationParams as readonly {id:string;safeMin:number;safeMax:number}[]|undefined)??[];
      const vals=submission.values;
      const held=submission.heldSeconds;
      ok=
        Boolean(vals)&&typeof vals==='object'&&!Array.isArray(vals)&&
        Object.keys(vals as Record<string,unknown>).length===specs.length&&
        typeof held==='number'&&Number.isFinite(held)&&
        held>=Number(params.stabilizationHoldSeconds??0)&&held<=3600;
      if(ok){
        const valObj=vals as Record<string,unknown>;
        for(const spec of specs){
          const n=valObj[spec.id];
          if(typeof n!=='number'||!Number.isFinite(n)||n<spec.safeMin||n>spec.safeMax){
            ok=false;
          }
        }
      }
      review=ok;
      break;
    }
    case 'timing_precision':
      ok=typeof submission.hits==='number'&&Number.isInteger(submission.hits)&&submission.hits===params.timingRequiredHits;
      review=ok;
      break;
    case 'system_repair':{
      const inst=submission.installed;
      ok=
        stock!==null&&quantity===2&&
        Boolean(inst)&&typeof inst==='object'&&!Array.isArray(inst)&&
        Object.keys(inst as Record<string,unknown>).length===2;
      if(ok){
        const instObj=inst as Record<string,unknown>;
        for(const slot of ['slot-fusibile','slot-scheda']){
          if(instObj[slot]!==String(stock)) ok=false;
        }
      }
      break;
    }
    case 'flow_balancing':{
      const circuits=(params.flowCircuits as readonly {id:string;minPower:number;maxPower:number}[]|undefined)??[];
      const alloc=submission.allocations;
      let sum=0;
      ok=
        Boolean(alloc)&&typeof alloc==='object'&&!Array.isArray(alloc)&&
        Object.keys(alloc as Record<string,unknown>).length===circuits.length;
      if(ok){
        const allocObj=alloc as Record<string,unknown>;
        for(const c of circuits){
          const v=allocObj[c.id];
          if(typeof v!=='number'||!Number.isInteger(v)||v<c.minPower||v>c.maxPower){
            ok=false;
          }else{
            sum+=v;
          }
        }
      }
      ok=ok&&sum<=Number(params.flowTotalPower??0);
      break;
    }
    default:
      ok=false;
  }

  return {
    ok:true,
    solved:ok&&!review,
    review,
    message:review
      ?'Evidenza temporale ricevuta: verifica Master.'
      :(ok?'Prova completata.':'Verifica non riuscita.'),
    feedback,
  };
}
