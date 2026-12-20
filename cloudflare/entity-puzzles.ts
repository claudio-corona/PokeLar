import {fail} from './auth.ts';
import type {VirtualItem} from '../src/components/entities/circuitTypes.ts';
import {circuitGrid,standardCircuit,checkCircuit} from './circuit-puzzles.ts';
import type {CircuitGridConfig} from '../src/components/entities/circuitTypes.ts';

const difficulties=['molto_facile','facile','normale','difficile','estremo'];
const puzzleTypes=['cipher_decode','memory_sequence','mastermind','data_reconstruction','frequency_sync',
  'genetic_recomposition','flow_balancing','energy_stabilization','timing_precision','rotating_circuits','energy_circuit','system_repair'] as const;
type PuzzleType=typeof puzzleTypes[number];
type Spec={type:PuzzleType;difficulty:string;timeLimitSeconds:number;maxErrors:number;
  hints:string[];accessibleMode:boolean;phrase?:string;fragments?:string[];circuitGrid?:CircuitGridConfig};
type Slider={frequency:number;amplitude:number;phase:number};
type FlowCircuit={id:string;name:string;minPower:number;maxPower:number};
type Stabilizer={id:string;name:string;unit:string;min:number;max:number;safeMin:number;safeMax:number;driftRate:number};
type DiagnosticSlot={slotId:string;componentName:string;diagnosticLog:string;damaged:boolean};
type Step={config:Spec;params:Record<string,string|number|string[]|number[]|string[][]|FlowCircuit[]|Stabilizer[]|CircuitGridConfig|DiagnosticSlot[]>;
  phrase?:string;shift?:number;sequence?:string[];order?:number[];sliders?:Slider;tolerance?:number};
type Evaluation={solved:boolean;message:string;review?:boolean;feedback?:{exact:number;partial:number;guess:string[]}|ReturnType<typeof checkCircuit>};
export type PuzzleRun={steps:Step[];step:number;round:number;issued:boolean;errors:number;generation:number;version:number;
  deadline:number|null;message:string;hintCount:number;receipt?:{key:string;hash:string;evaluation:Evaluation};
  directorReceipt?:{key:string;hash:string};component?:VirtualItem};
export type PuzzleResult={outcome:'success'|'failure'|'review';completedSteps:number;reason?:string;forced?:boolean;requiresMasterReview?:boolean;evidence?:Record<string,unknown>};

export function puzzleSequence(input:unknown,document=false):Spec[]|null{
  if(!Array.isArray(input)||input.length<1||input.length>8)return null;
  const steps:Spec[]=[];
  for(const [index,entry] of input.entries()){
    if(!entry||typeof entry!=='object')return null;
    const {type,difficulty,timeLimitSeconds=0,maxErrors=3,hints=[],accessibleMode=false,phrase,fragments,circuitGrid:rawGrid}=entry;
    if(!puzzleTypes.includes(type)||!difficulties.includes(difficulty)||
      !Number.isInteger(timeLimitSeconds)||timeLimitSeconds<0||timeLimitSeconds>86400||
      !Number.isInteger(maxErrors)||maxErrors<0||maxErrors>100||typeof accessibleMode!=='boolean'||
      !Array.isArray(hints)||hints.length>20||hints.some(hint=>typeof hint!=='string'||[...hint].length>500)||
      phrase!=null&&(type!=='cipher_decode'||typeof phrase!=='string'||!/^[A-Za-z0-9 ,.!?-]{1,120}$/.test(phrase)||!phrase.trim())||
      fragments!=null&&(type!=='data_reconstruction'||!Array.isArray(fragments)||fragments.length<3||fragments.length>16||
        fragments.some(fragment=>typeof fragment!=='string'||!fragment.trim()||[...fragment].length>1500)))
      return null;
    const isTimed=type==='timing_precision'||type==='energy_stabilization';
    if(isTimed&&(document||index!==input.length-1)||document&&type==='system_repair')return null;
    const grid=rawGrid==null?null:circuitGrid(rawGrid);
    if(rawGrid!=null&&(!grid||type!=='rotating_circuits'&&type!=='energy_circuit'))return null;
    steps.push({type,difficulty,timeLimitSeconds,maxErrors,hints,accessibleMode,...(phrase?{phrase}:{}),
      ...(fragments?{fragments}:{}),...(grid?{circuitGrid:grid}:{})});
  }
  return steps;
}

function pick<T>(values:readonly T[]){
  const sample=new Uint8Array(1),limit=256-256%values.length;
  do crypto.getRandomValues(sample);while(sample[0]>=limit);
  return values[sample[0]%values.length];
}

function shuffled<T>(values:readonly T[]){
  const result=[...values];
  for(let i=result.length-1;i>0;i--){
    const j=pick(Array.from({length:i+1},(_,index)=>index));
    [result[i],result[j]]=[result[j],result[i]];
  }
  return result;
}

const dnaTokens=['α-Ciano','β-Ambra','γ-Smeraldo','δ-Argento'];
const flowCircuits=[
  {id:'c1',name:'Contenimento Criogenico',minPower:40,maxPower:55},
  {id:'c2',name:'Sensori Biometrici',minPower:25,maxPower:40},
  {id:'c3',name:'Rete Crittografica',minPower:30,maxPower:45}
];

function generate(config:Spec,previousShift?:number):Step{
  const d=difficulties.indexOf(config.difficulty)+1;
  if(config.type==='cipher_decode'){
    const phrase=(config.phrase??['ARCHIVIO LOCALE','CONTROLLO ACCESSI','SISTEMA OPERATIVO','MODULO ENERGETICO','SEQUENZA PROTETTA'][d-1]).trim().toUpperCase();
    const shift=pick(Array.from({length:25},(_,i)=>i+1).filter(value=>value!==previousShift));
    const cipherEncryptedText=phrase.replace(/[A-Z]/g,letter=>String.fromCharCode(65+(letter.charCodeAt(0)-65+shift)%26));
    return {config,params:{cipherEncryptedText},phrase,shift};
  }
  if(config.type==='mastermind'){
    const mastermindLength=d>=4?5:4;
    const mastermindSymbols=['A','B','C','D','E','F'].slice(0,4+Math.min(2,Math.floor(d/2)));
    return {config,params:{mastermindLength,mastermindSymbols},
      sequence:Array.from({length:mastermindLength},()=>pick(mastermindSymbols))};
  }
  if(config.type==='data_reconstruction'){
    const gridSize=d>=4?4:3;
    const fragments=config.fragments??Array.from({length:gridSize**2},(_,i)=>
      'Registro '+String(i+1).padStart(2,'0')+' · pacchetto dati');
    const indices=fragments.map((_,i)=>i);
    const mixed=shuffled(indices);
    if(mixed.every((value,index)=>value===index))mixed.reverse();
    return {config,params:{gridSize,reconstructionFragments:mixed.map(i=>fragments[i]),reconstructionShuffledOrder:indices},
      order:indices.map(i=>mixed.indexOf(i))};
  }
  if(config.type==='frequency_sync'){
    const sliders={frequency:35+d*11,amplitude:40+d*9,phase:d*35%180};
    const targetWavePoints=Array.from({length:64},(_,i)=>sliders.amplitude/100*Math.sin(
      i/63*Math.PI*4*(0.5+sliders.frequency/100*2.5)+sliders.phase*Math.PI/180
    ));
    return {config,params:{targetWavePoints},sliders,tolerance:Math.max(3,10-d)};
  }
  if(config.type==='genetic_recomposition'){
    const sequence=Array.from({length:4+Math.min(4,d)},()=>pick(dnaTokens));
    const fragments=Array.from({length:Math.ceil(sequence.length/2)},(_,i)=>sequence.slice(i*2,i*2+2));
    fragments.push(['δ-Argento','α-Ciano']);
    return {config,params:{geneticLength:sequence.length,geneticAvailableFragments:shuffled(fragments),
      geneticPromptPattern:sequence.map((value,i)=>i%2===0?value:'???')},sequence};
  }
  if(config.type==='rotating_circuits'||config.type==='energy_circuit'){
    const grid=config.circuitGrid??standardCircuit;
    return {config,params:{gridSize:grid.rows,circuitGrid:grid}};
  }
  if(config.type==='timing_precision'){
    return {config,params:{timingSpeed:1+d*0.4,timingZoneWidth:Math.max(10,28-d*3),timingRequiredHits:2+Math.floor(d/2)}};
  }
  if(config.type==='energy_stabilization'){
    const stabilizationParams=[
      {id:'temp',name:'Temperatura Nucleo',unit:'°C',min:0,max:100,safeMin:35,safeMax:65,driftRate:1+d*0.5},
      {id:'press',name:'Pressione Camera',unit:'kPa',min:0,max:100,safeMin:40,safeMax:70,driftRate:1.2+d*0.4},
      {id:'stab',name:'Stabilità Cellulare',unit:'%',min:0,max:100,safeMin:55,safeMax:85,driftRate:0.9+d*0.5}
    ];
    return {config,params:{stabilizationHoldSeconds:3+d,stabilizationParams}};
  }
  if(config.type==='system_repair')return {config,params:{repairDiagnostics:[
    {slotId:'slot-fusibile',componentName:'Relè Primario A1',diagnosticLog:'Sovratensione: sostituire il componente.',damaged:true},
    {slotId:'slot-scheda',componentName:'Controller Bus Dati',diagnosticLog:'Errore CRC: sostituire il componente.',damaged:true},
    {slotId:'slot-conduttore',componentName:'Ponte Termico B2',diagnosticLog:'Stato nominale.',damaged:false}
  ]}};
  if(config.type==='flow_balancing')return {config,params:{flowTotalPower:120,flowCircuits}};
  const sequenceLength=3+d,sequenceRounds=d>=4?3:2,sequenceSpeedMs=Math.max(350,900-d*110);
  const sequence=Array.from({length:sequenceLength},()=>pick(['CYAN','AMBER','EMERALD','CRIMSON']));
  return {config,params:{sequenceLength,sequenceRounds,sequenceSpeedMs},sequence};
}

const deadline=(step:Step,now:number)=>step.config.timeLimitSeconds?now+step.config.timeLimitSeconds:null;
export const puzzleNow=()=>Math.floor(Date.now()/1000);
export function createPuzzle(specs:Spec[],previous?:PuzzleRun,component?:VirtualItem){
  const steps=specs.map((spec,index)=>generate(spec,previous?.steps[index]?.shift));
  return {steps,step:0,round:1,issued:false,errors:0,generation:0,version:0,
    deadline:deadline(steps[0],puzzleNow()),message:'',hintCount:0,...(component?{component}:{})} satisfies PuzzleRun;
}

export function puzzleChallenge(id:number,title:string,run:PuzzleRun){
  const {step,version,generation,round,errors,deadline:ends,message,hintCount}=run;
  const {config,params}=run.steps[step];
  return {operationId:id,step,total:run.steps.length,version,generation,round,errors,deadline:ends,serverNow:puzzleNow(),
    message,hints:config.hints.slice(0,hintCount),items:config.type==='system_repair'&&run.component?[run.component]:[],puzzle:{id:`${id}-${step}-${generation}`,title,type:config.type,
      difficulty:config.difficulty,description:'',timeLimitSeconds:config.timeLimitSeconds,maxErrors:config.maxErrors,
      accessibleMode:config.accessibleMode,failureConsequence:'retry',unlockDocumentIds:[],params}};
}

export function memorySequence(run:PuzzleRun){
  const {config,params,sequence}=run.steps[run.step];
  if(config.type!=='memory_sequence'||!sequence)fail(409,'MEMORY_NOT_AVAILABLE');
  const length=Math.min(sequence.length,Math.max(3,Math.ceil(sequence.length*run.round/Number(params.sequenceRounds))));
  return sequence.slice(0,length);
}

function matchesFields(submission:Record<string,unknown>,fields:string[]){
  return Object.keys(submission).length===fields.length&&fields.every(field=>Object.hasOwn(submission,field));
}
const ordered=(expected:readonly unknown[],submitted:unknown)=>Array.isArray(submitted)&&
  expected.length===submitted.length&&expected.every((value,index)=>value===submitted[index]);

function evaluate(run:PuzzleRun,submission:Record<string,unknown>):Evaluation{
  const {config,params,phrase,sequence,order,sliders,tolerance}=run.steps[run.step];
  let solved:boolean;
  let feedback:Evaluation['feedback'];
  let timed=false;
  switch(config.type){
    case 'cipher_decode': {
      if(!matchesFields(submission,['decodedText'])||typeof submission.decodedText!=='string'||submission.decodedText.length>120)
        fail(400,'INVALID_PUZZLE_SUBMISSION');
      solved=submission.decodedText.trim().toUpperCase()===phrase;
      break;
    }
    case 'memory_sequence': {
      if(!run.issued)fail(409,'MEMORY_NOT_ISSUED');
      if(!matchesFields(submission,['sequence'])||!Array.isArray(submission.sequence)||submission.sequence.length>8)
        fail(400,'INVALID_PUZZLE_SUBMISSION');
      solved=ordered(memorySequence(run),submission.sequence);
      break;
    }
    case 'mastermind': {
      const expected=sequence!,allowed=params.mastermindSymbols as string[],guess=submission.guess;
      if(!matchesFields(submission,['guess'])||!Array.isArray(guess)||guess.length!==expected.length||
        guess.some(value=>!allowed.includes(value)))fail(400,'INVALID_PUZZLE_SUBMISSION');
      const remaining=expected.filter((value,index)=>value!==guess[index]);
      let exact=0,partial=0;
      for(const [index,value] of guess.entries()){
        if(value===expected[index]){exact++;continue;}
        const match=remaining.indexOf(value);
        if(match>=0){partial++;remaining.splice(match,1);}
      }
      solved=exact===expected.length;
      feedback={exact,partial,guess};
      break;
    }
    case 'data_reconstruction': {
      if(!matchesFields(submission,['order'])||!Array.isArray(submission.order)||submission.order.length>16)
        fail(400,'INVALID_PUZZLE_SUBMISSION');
      solved=ordered(order!,submission.order);
      break;
    }
    case 'frequency_sync': {
      const fields=['frequency','amplitude','phase'] as const;
      if(!matchesFields(submission,[...fields]))fail(400,'INVALID_PUZZLE_SUBMISSION');
      solved=fields.every(field=>{
        const value=submission[field];
        return typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<=(field==='phase'?180:100)&&
          Math.abs(value-sliders![field])<=tolerance!;
      });
      break;
    }
    case 'genetic_recomposition': {
      if(!matchesFields(submission,['sequence'])||!Array.isArray(submission.sequence)||submission.sequence.length>8)
        fail(400,'INVALID_PUZZLE_SUBMISSION');
      solved=ordered(sequence!,submission.sequence);
      break;
    }
    case 'rotating_circuits':
    case 'energy_circuit': {
      if(!matchesFields(submission,['overrides']))fail(400,'INVALID_CIRCUIT_CONTROLS');
      const result=checkCircuit(params.circuitGrid as CircuitGridConfig,submission.overrides);
      solved=result.success;
      feedback=result;
      break;
    }
    case 'timing_precision': {
      if(!matchesFields(submission,['hits']))fail(400,'INVALID_PUZZLE_SUBMISSION');
      solved=submission.hits===params.timingRequiredHits;
      timed=true;
      break;
    }
    case 'energy_stabilization': {
      const {values,heldSeconds}=submission;
      if(!matchesFields(submission,['values','heldSeconds'])||!values||typeof values!=='object'||Array.isArray(values))
        fail(400,'INVALID_PUZZLE_SUBMISSION');
      const sliders=values as Record<string,unknown>;
      const specs=params.stabilizationParams as Stabilizer[];
      solved=typeof heldSeconds==='number'&&Number.isFinite(heldSeconds)&&heldSeconds>=Number(params.stabilizationHoldSeconds)&&
        heldSeconds<=3600&&matchesFields(sliders,specs.map(spec=>spec.id))&&specs.every(spec=>{
          const value=sliders[spec.id];
          return typeof value==='number'&&Number.isFinite(value)&&value>=spec.safeMin&&value<=spec.safeMax;
        });
      timed=true;
      break;
    }
    case 'system_repair': {
      const installed=submission.installed;
      if(!matchesFields(submission,['installed'])||!installed||typeof installed!=='object'||Array.isArray(installed))
        fail(400,'INVALID_PUZZLE_SUBMISSION');
      const placements=installed as Record<string,unknown>;
      const damaged=(params.repairDiagnostics as DiagnosticSlot[]).filter(slot=>slot.damaged).map(slot=>slot.slotId);
      solved=!!run.component&&run.component.quantity===damaged.length&&matchesFields(placements,damaged)&&
        damaged.every(slot=>placements[slot]===run.component!.id);
      break;
    }
    case 'flow_balancing': {
      const raw=submission.allocations;
      if(!matchesFields(submission,['allocations'])||!raw||typeof raw!=='object'||Array.isArray(raw))
        fail(400,'INVALID_PUZZLE_SUBMISSION');
      const allocations=raw as Record<string,unknown>;
      let total=0;
      solved=matchesFields(allocations,flowCircuits.map(circuit=>circuit.id))&&flowCircuits.every(circuit=>{
        const value=allocations[circuit.id];
        if(typeof value!=='number'||!Number.isInteger(value)||value<circuit.minPower||value>circuit.maxPower)return false;
        total+=value;
        return true;
      })&&total<=Number(params.flowTotalPower);
      break;
    }
  }
  if(solved&&timed)return {solved:false,review:true,message:'Evidenza temporale ricevuta: verifica Master.'};
  return {solved,message:solved?'Prova completata.':'Verifica non riuscita.',...(feedback?{feedback}:{})};
}

export function checkPuzzle(run:PuzzleRun,submission:Record<string,unknown>,now:number){
  const {config,params}=run.steps[run.step];
  const evaluation=evaluate(run,submission);
  const {solved}=evaluation;
  let result:PuzzleResult|null=null;
  run.version++;
  if(evaluation.review){
    result={outcome:'review',completedSteps:run.step,requiresMasterReview:true,evidence:submission};
  }else if(!solved){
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
