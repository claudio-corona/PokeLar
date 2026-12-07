import {need,cp,canon,key,clearLegacySessions,makeState,changeDay,transact} from './as-training-cutover.mjs';
function runChecks(){
  let checks=0;const ck=(b,m)=>{need(b,m);checks++};
  const eq=(a,b,m)=>ck(JSON.stringify(canon(a))===JSON.stringify(canon(b)),m);
  const rejects=(f,m)=>{let b=false;try{f()}catch{b=true}ck(b,m)};
  const legacy={cutoverApplied:false,trainers:[{id:1,will_current:3,progression_json:{lastTrainingRecoveryDay:25,allocations:{a:2},requests:["x"],rank:"r"}},{id:2,progression_json:null}],pokemon:[{id:1,training_points:19,will_current:2,progression_json:{training:{phase:"trainer",gameDay:9},freeMoveRank:2,limits:{hp:9},lastMutation:"old"}},{id:2,training_points:5,progression_json:{training:{phase:"complete",gameDay:4},learned:["m"]}},{id:3,progression_json:null}],history:[{action:"train_start",request_id:"old"},{action:"train_roll",points_delta:5},{action:"award",points_delta:3},{action:"rank_up"}]};
  const before=cp(legacy),clean=clearLegacySessions(legacy);
  eq(legacy,before,"input unchanged");ck(clean.cutoverApplied,"migration marker");
  ck(!Object.hasOwn(clean.trainers[0].progression_json,"lastTrainingRecoveryDay"),"daily marker clear");
  ck(clean.pokemon.every(p=>!p.progression_json||!Object.hasOwn(p.progression_json,"training")),"all old phases cleared");
  eq(clean.history,legacy.history,"immutable audit");
  eq(clean.trainers[0].progression_json,{allocations:{a:2},requests:["x"],rank:"r"},"preserve trainer progression");
  eq(clean.pokemon[0].progression_json,{freeMoveRank:2,limits:{hp:9},lastMutation:"old"},"preserve pokemon progression");
  ck(clean.pokemon[0].training_points===19&&clean.pokemon[0].will_current===2&&clean.trainers[0].will_current===3,"no implicit TP or Will edits");
  ck(clean.pokemon[2].progression_json===null&&clean.trainers[1].progression_json===null,"null preserved");
  clean.pokemon[0].progression_json.training={phase:"pokemon",gameDay:0};
  ck(clearLegacySessions(clean)===clean&&clean.pokemon[0].progression_json.training.gameDay===0,"rerun cannot erase new session");
  const bad=cp(legacy);bad.pokemon[1].progression_json="invalid";
  rejects(()=>clearLegacySessions(bad),"invalid state fails closed");ck(Object.hasOwn(bad.pokemon[0].progression_json,"training"),"malformed no partial clear");

  let s=makeState(),seq=0;
  const command=(pokemonId,action,extra={})=>({actor:s.pokemon[pokemonId].owner,pokemonId,action,day:s.day,requestId:"req"+(++seq),expectedRevision:s.revision,present:true,available:true,...extra});
  const apply=c=>{const r=transact(s,c);s=r.state;return r.receipt};
  const start=(id,extra={})=>command(id,"start",{approved:true,difficulty:3,obedience:"none",...extra});
  const roll=(id,phase,attempt,successes,extra={})=>command(id,"roll",{phase,attempt,successes,pool:6,...extra});
  const fail=(c,m)=>{const prev=cp(s);rejects(()=>transact(s,c),m);eq(s,prev,m+" no mutation")};
  fail(start("P1",{approved:false}),"no approval");
  fail(start("P1",{obedience:"high"}),"refusal");
  fail(start("P1",{present:false}),"not present");
  fail(start("P1",{actor:"B"}),"wrong owner");
  fail(start("P1",{simulateFailure:true}),"atomic start rollback");
  const c1=start("P1");ck(apply(c1).ut===2&&s.trainers.A.spent===2,"atomic start at day0");
  const rep=transact(s,c1);ck(rep.replay&&rep.state===s,"same start replay stale revision");
  fail({...c1,difficulty:4},"same request different semantic payload");
  fail(start("P1"),"second ID cannot double debit same pokemon/day");
  const competing=start("P2");
  apply(roll("P1","pokemon",0,2));fail(competing,"stale start revision");
  apply(roll("P1","pokemon",1,1));
  ck(s.sessions[key("P1",0)].phase==="failed"&&s.trainers.A.will===1&&s.pokemon.P1.tp===0,"failed no daily recovery");
  fail(roll("P1","pokemon",2,3),"no third roll");
  const c2=start("P2");apply(c2);apply(roll("P2","pokemon",0,3));
  const fin2=roll("P2","trainer",1,4);
  fail({...fin2,simulateFailure:true},"atomic finish rollback");
  let receipt=apply(fin2);ck(receipt.tp===7&&receipt.trainerWill===2&&receipt.pokemonWill===2&&s.trainers.A.lastRecoveryDay===0,"day0 first success");
  ck(transact(s,fin2).replay&&s.pokemon.P2.tp===7,"final replay once");
  fail(roll("P2","trainer",1,4),"new request cannot repeat completion");
  apply(start("P3",{obedience:"low"}));apply(roll("P3","pokemon",0,5));
  receipt=apply(roll("P3","trainer",1,4));ck(receipt.tp===3&&receipt.trainerWill===0&&receipt.pokemonWill===2,"second success low TP no extra trainer Will");
  s.trainers.A.will=0; // synthetic spending after first recovery, not an AS action
  apply(start("P4"));apply(roll("P4","pokemon",0,3));
  receipt=apply(roll("P4","trainer",1,0));ck(receipt.tp===3&&receipt.trainerWill===0&&receipt.pokemonWill===1&&s.trainers.A.spent===8,"third success cap and zero trainer successes");
  // Owner transfer does not change the daily unique key.
  s.pokemon.P1.owner="B";fail(start("P1"),"transfer not new daily session");
  // Identical request ID is scoped to the authenticated actor, not globally.
  apply(start("P5",{requestId:c1.requestId}));apply(roll("P5","pokemon",0,3));
  receipt=apply(roll("P5","trainer",1,1));ck(receipt.trainerWill===2&&s.trainers.B.spent===2,"independent trainer recovery and scoped replay");
  s=changeDay(s,1);ck(s.trainers.A.spent===0&&s.trainers.A.lastRecoveryDay===0&&!s.open,"new day historical marker");
  ck(transact(s,c1).replay,"historical start replay no debit");
  fail(start("P2"),"new day closed");
  s.open=true;s.trainers.A.enabled=true;s.trainers.A.will=s.trainers.A.maxWill;
  apply(start("P2"));apply(roll("P2","pokemon",0,3));receipt=apply(roll("P2","trainer",1,2));
  ck(receipt.trainerWill===0&&s.trainers.A.lastRecoveryDay===1,"at cap consumes daily opportunity");
  s.trainers.A.will=1;
  apply(start("P3"));apply(roll("P3","pokemon",0,3));receipt=apply(roll("P3","trainer",1,2));
  ck(receipt.trainerWill===0&&s.trainers.A.will===1,"no banked recovery after cap");
  s=changeDay(s,2);s.open=true;s.trainers.A.enabled=true;
  apply(start("P2"));apply(roll("P2","pokemon",0,3));receipt=apply(roll("P2","trainer",1,2));
  ck(receipt.trainerWill===2&&s.trainers.A.lastRecoveryDay===2,"next day restores opportunity");
  // Exhaustive patterns: up to four sessions, success/failure, all starting Will values.
  let patterns=0;
  for(let initial=0;initial<=5;initial++)for(let mask=0;mask<16;mask++){
    s=makeState();s.trainers.A.will=initial;
    let recovered=0,successful=0;
    for(const [i,id] of ["P1","P2","P3","P4"].entries()){
      apply(start(id));const ok=!!(mask&(1<<i));
      if(ok){successful++;apply(roll(id,"pokemon",0,3));const r=apply(roll(id,"trainer",1,2));recovered+=r.trainerWill;ck(r.tp===5,"official TP")}
      else{apply(roll(id,"pokemon",0,0));apply(roll(id,"pokemon",1,0));ck(s.pokemon[id].tp===0,"failed no TP")}
    }
    ck(s.trainers.A.spent===8,"four sessions cost eight");
    ck(recovered===(successful?Math.min(2,5-initial):0),"daily cap across any pattern");
    ck(s.trainers.A.lastRecoveryDay===(successful?0:null),"daily marker zero vs absent");
    patterns++;
  }
  return {checks,patterns,limitations:"Synthetic atomic state transitions; no DB, actual locks, PHP, actual migration or runtime. Trusted normalized input only; global revision is deliberately conservative; production must use coordinated per-row revisions and server-calculated pools/approval/hash."};
}
console.log(JSON.stringify(runChecks(),null,2));
