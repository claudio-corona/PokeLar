import {fail} from './auth.ts';

const difficulties=['molto_facile','facile','normale','difficile','estremo'];
type Spec={type:'cipher_decode'|'memory_sequence';difficulty:string;timeLimitSeconds:number;maxErrors:number;
  hints:string[];accessibleMode:boolean;phrase?:string};
type Step={config:Spec;params:Record<string,string|number>;phrase?:string;shift?:number;sequence?:string[]};
type Evaluation={solved:boolean;message:string};
export type PuzzleRun={steps:Step[];step:number;round:number;issued:boolean;errors:number;generation:number;version:number;
  deadline:number|null;message:string;hintCount:number;receipt?:{key:string;hash:string;evaluation:Evaluation};
  directorReceipt?:{key:string;hash:string}};
export type PuzzleResult={outcome:'success'|'failure';completedSteps:number;reason?:string;forced?:boolean};

export function puzzleSequence(input:unknown):Spec[]|null{
  if(!Array.isArray(input)||input.length<1||input.length>8)return null;
  const steps:Spec[]=[];
  for(const entry of input){
    if(!entry||typeof entry!=='object')return null;
    const {type,difficulty,timeLimitSeconds=0,maxErrors=3,hints=[],accessibleMode=false,phrase}=entry;
    if(type!=='cipher_decode'&&type!=='memory_sequence'||!difficulties.includes(difficulty)||
      !Number.isInteger(timeLimitSeconds)||timeLimitSeconds<0||timeLimitSeconds>86400||
      !Number.isInteger(maxErrors)||maxErrors<0||maxErrors>100||typeof accessibleMode!=='boolean'||
      !Array.isArray(hints)||hints.length>20||hints.some(hint=>typeof hint!=='string'||[...hint].length>500)||
      phrase!=null&&(type!=='cipher_decode'||typeof phrase!=='string'||!/^[A-Za-z0-9 ,.!?-]{1,120}$/.test(phrase)||!phrase.trim()))
      return null;
    steps.push({type,difficulty,timeLimitSeconds,maxErrors,hints,accessibleMode,...(phrase?{phrase}:{})});
  }
  return steps;
}

function pick<T>(values:readonly T[]){
  const sample=new Uint8Array(1),limit=256-256%values.length;
  do crypto.getRandomValues(sample);while(sample[0]>=limit);
  return values[sample[0]%values.length];
}

function generate(config:Spec,previousShift?:number):Step{
  const d=difficulties.indexOf(config.difficulty)+1;
  if(config.type==='cipher_decode'){
    const phrase=(config.phrase??['ARCHIVIO LOCALE','CONTROLLO ACCESSI','SISTEMA OPERATIVO','MODULO ENERGETICO','SEQUENZA PROTETTA'][d-1]).trim().toUpperCase();
    const shift=pick(Array.from({length:25},(_,i)=>i+1).filter(value=>value!==previousShift));
    const cipherEncryptedText=phrase.replace(/[A-Z]/g,letter=>String.fromCharCode(65+(letter.charCodeAt(0)-65+shift)%26));
    return {config,params:{cipherEncryptedText},phrase,shift};
  }
  const sequenceLength=3+d,sequenceRounds=d>=4?3:2,sequenceSpeedMs=Math.max(350,900-d*110);
  const sequence=Array.from({length:sequenceLength},()=>pick(['CYAN','AMBER','EMERALD','CRIMSON']));
  return {config,params:{sequenceLength,sequenceRounds,sequenceSpeedMs},sequence};
}

const deadline=(step:Step,now:number)=>step.config.timeLimitSeconds?now+step.config.timeLimitSeconds:null;
export const puzzleNow=()=>Math.floor(Date.now()/1000);
export function createPuzzle(specs:Spec[],previous?:PuzzleRun){
  const steps=specs.map((spec,index)=>generate(spec,previous?.steps[index]?.shift));
  return {steps,step:0,round:1,issued:false,errors:0,generation:0,version:0,
    deadline:deadline(steps[0],puzzleNow()),message:'',hintCount:0} satisfies PuzzleRun;
}

export function puzzleChallenge(id:number,title:string,run:PuzzleRun){
  const {step,version,generation,round,errors,deadline:ends,message,hintCount}=run;
  const {config,params}=run.steps[step];
  return {operationId:id,step,total:run.steps.length,version,generation,round,errors,deadline:ends,serverNow:puzzleNow(),
    message,hints:config.hints.slice(0,hintCount),items:[],puzzle:{id:`${id}-${step}-${generation}`,title,type:config.type,
      difficulty:config.difficulty,description:'',timeLimitSeconds:config.timeLimitSeconds,maxErrors:config.maxErrors,
      accessibleMode:config.accessibleMode,failureConsequence:'retry',unlockDocumentIds:[],params}};
}

export function memorySequence(run:PuzzleRun){
  const {params,sequence}=run.steps[run.step];
  if(!sequence)fail(409,'MEMORY_NOT_AVAILABLE');
  const length=Math.min(sequence.length,Math.max(3,Math.ceil(sequence.length*run.round/Number(params.sequenceRounds))));
  return sequence.slice(0,length);
}

export function checkPuzzle(run:PuzzleRun,submission:Record<string,unknown>,now:number){
  const {config,params,phrase}=run.steps[run.step];
  const fields=Object.keys(submission);
  let solved:boolean;
  if(config.type==='cipher_decode'){
    if(fields.length!==1||typeof submission.decodedText!=='string'||submission.decodedText.length>120)
      fail(400,'INVALID_PUZZLE_SUBMISSION');
    solved=submission.decodedText.trim().toUpperCase()===phrase;
  }else{
    if(!run.issued)fail(409,'MEMORY_NOT_ISSUED');
    if(fields.length!==1||!Array.isArray(submission.sequence)||submission.sequence.length>8)fail(400,'INVALID_PUZZLE_SUBMISSION');
    const expected=memorySequence(run);
    solved=expected.length===submission.sequence.length&&expected.every((symbol,index)=>symbol===(submission.sequence as unknown[])[index]);
  }
  const evaluation={solved,message:solved?'Prova completata.':'Verifica non riuscita.'};
  let result:PuzzleResult|null=null;
  run.version++;
  if(!solved){
    run.errors++;
    run.issued=false;
    if(config.maxErrors>0&&run.errors>=config.maxErrors)result={outcome:'failure',reason:'errors',completedSteps:run.step};
  }else if(config.type==='memory_sequence'&&run.round<Number(params.sequenceRounds)){
    run.round++;
    run.issued=false;
  }else if(run.step+1===run.steps.length){
    result={outcome:'success',completedSteps:run.steps.length};
  }else{
    run.step++;
    run.generation++;
    restartRound(run,now);
  }
  return {evaluation,result};
}

function restartRound(run:PuzzleRun,now:number){
  run.round=1;
  run.issued=false;
  run.errors=0;
  run.hintCount=0;
  run.deadline=deadline(run.steps[run.step],now);
}

export function directPuzzle(run:PuzzleRun,command:unknown,value:unknown,now:number,finished:boolean){
  if(command==='force_success'||command==='force_failure')
    return {outcome:command==='force_success'?'success':'failure',forced:true,completedSteps:run.step} satisfies PuzzleResult;
  if(command==='reset'){
    const current=run.steps[run.step];
    run.steps[run.step]=generate(current.config,current.shift);
    run.generation++;
    run.version++;
    delete run.receipt;
    restartRound(run,now);
    return null;
  }
  if(command==='hint'){
    if(run.hintCount>=run.steps[run.step].config.hints.length)fail(409,'PUZZLE_HINTS_EXHAUSTED');
    run.hintCount++;
  }else if(command==='message'){
    if(typeof value!=='string'||[...value].length>500)fail(400,'INVALID_PUZZLE_MESSAGE');
    run.message=value;
  }else if(command==='time'){
    if(finished||run.deadline===null||typeof value!=='number'||!Number.isInteger(value)||!value||Math.abs(value)>3600)
      fail(409,'PUZZLE_TIMER_UNAVAILABLE');
    run.deadline=Math.max(now,Math.min(now+86400,run.deadline+value));
  }else fail(400,'INVALID_PUZZLE_COMMAND');
  return undefined;
}
