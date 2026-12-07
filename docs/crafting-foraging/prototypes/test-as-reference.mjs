import {need,ledger,openDay,configure,spend,roll,startTraining,trainingStep} from './as-reference.mjs';
function runChecks(){
 let checks=0;const ck=(b,m)=>{need(b,m);checks++};const rejects=(fn,m)=>{let b=false;try{fn()}catch{b=true}ck(b,m)};
 let s=ledger();rejects(()=>spend(s,{requestId:"q",hash:"q",day:0,trainer:"A",ut:1,kind:"crafting"}),"unset");
 s=openDay(s,0);s=configure(s,{open:true,trainers:{A:{enabled:true},B:{enabled:true,budget:5},C:{enabled:false}}});ck(s.days[0].trainers.A.budget===8,"default");
 const q={requestId:"q",hash:"q",day:0,trainer:"A",helper:"B",helperConsented:true,ut:2,kind:"foraging"};
 let r=spend(s,q);s=r.state;ck(s.days[0].trainers.A.spent===2&&s.days[0].trainers.B.spent===2,"collaboration");ck(s.days[0].trainers.C.spent===0,"independent");
 ck(spend(s,q).state===s&&spend(s,q).replay,"replay");rejects(()=>spend(s,{...q,hash:"other"}),"mismatch");
 rejects(()=>spend(s,{...q,requestId:"q2",ut:4}),"helper insufficient");ck(s.days[0].trainers.A.spent===2,"no partial");
 rejects(()=>spend(s,{...q,requestId:"q3",helperConsented:false}),"consent");
 rejects(()=>spend(s,{...q,requestId:"q4",helper:"A"}),"self helper");
 rejects(()=>spend(s,{...q,requestId:"q5",helper:"C"}),"disabled");
 rejects(()=>configure(s,{trainers:{A:{budget:1}}}),"below spent");
 s=configure(s,{open:false});rejects(()=>spend(s,{...q,requestId:"new"}),"closed");ck(spend(s,q).replay,"replay closed");
 s=configure(s,{open:true});ck(s.days[0].trainers.A.spent===2,"reopen no reset");
 const tr={requestId:"t",hash:"t",day:0,trainer:"A",ut:2,kind:"pokemon_training"};
 s=spend(s,tr).state;ck(s.days[0].trainers.A.spent===4,"training cost");ck(spend(s,tr).replay,"training debit replay");rejects(()=>spend(s,{...tr,requestId:"t2",ut:1}),"two UT");
 s=openDay(s,1);ck(s.days[0].trainers.A.spent===4&&!s.days[1].open,"new day history");
 ck(spend(s,tr).replay,"historical replay");rejects(()=>spend(s,{...tr,requestId:"t3"}),"stale day");
 s=configure(s,{open:true,trainers:{A:{enabled:true}}});ck(s.days[1].trainers.A.budget===8&&s.days[1].trainers.A.spent===0,"new budget");rejects(()=>openDay(s,0),"no rollback");
 rejects(()=>spend(s,{requestId:"rest",hash:"rest",day:1,trainer:"A",kind:"extra_rest",ut:1}),"rest no debit");
 ck(roll({mode:"digital",pool:4,faces:[1,4,5,6]})===3,"digital");ck(roll({mode:"manual_dice",pool:4,faces:[2,3,4,5]})===2,"manual");ck(roll({mode:"manual_successes",pool:4,successes:0})===0,"zero declared");rejects(()=>roll({mode:"manual_successes",pool:4}),"absent");rejects(()=>roll({mode:"manual_successes",pool:4,successes:5}),"over pool");rejects(()=>roll({mode:"manual_dice",pool:2,faces:[1,7]}),"face");rejects(()=>roll({mode:"digital",pool:2,faces:[6]}),"count");
 const base={pokemonId:"P1",day:0,difficulty:3,obedience:"none",masterApproved:true};
 rejects(()=>startTraining({...base,masterApproved:false}),"unapproved");rejects(()=>startTraining({...base,obedience:"high"}),"refusal");rejects(()=>startTraining({...base,priorDay:0}),"daily");
 let t=startTraining(base);ck(t.phase==="pokemon"&&t.day===0,"day0");rejects(()=>trainingStep(t,{phase:"trainer",successes:3}),"premature trainer");
 t=trainingStep(t,{phase:"pokemon",successes:2});ck(t.phase==="pokemon"&&t.attempts===1,"retry");
 t=trainingStep(t,{phase:"pokemon",successes:2});ck(t.phase==="failed"&&t.earned===0&&t.pokemonWill===0,"two fails");rejects(()=>trainingStep(t,{phase:"pokemon",successes:3}),"no third");
 t=trainingStep(startTraining(base),{phase:"pokemon",successes:5});ck(t.phase==="trainer","success");
 t=trainingStep(t,{phase:"trainer",successes:0});ck(t.earned===3&&t.pokemonWill===2&&t.trainerWill===2,"difficulty bonus even zero");rejects(()=>trainingStep(t,{phase:"trainer",successes:4}),"terminal");
 t=trainingStep(startTraining({...base,obedience:"low"}),{phase:"pokemon",successes:3});t=trainingStep(t,{phase:"trainer",successes:4,trainerAlreadyRecovered:true});ck(t.earned===3&&t.pokemonWill===2&&t.trainerWill===0,"half and legacy daily guard");
 for(let d=1;d<=8;d++)for(let successes=0;successes<=12;successes++)for(const obedience of ["none","low"]){let t=startTraining({...base,difficulty:d,obedience});t=trainingStep(t,{phase:"pokemon",successes:d});t=trainingStep(t,{phase:"trainer",successes});ck(t.earned===(obedience==="low"?Math.floor((d+successes)/2):d+successes),"TP property")}
 return {checks,limitations:"Pure synthetic transitions, trusted normalized inputs only; no auth, RNG, persistence, real locks, inventory, progressione, DB or runtime; trainer recovery daily guard is existing app behavior, not a new official rule."}
}
console.log(JSON.stringify(runChecks(),null,2));
