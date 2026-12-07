// R05 v3.1 isolated supplemental reference. Not runtime. Only synthetic/server-normalized inputs.
function need(ok,msg){if(!ok)throw Error(msg)}

function cp(x){return JSON.parse(JSON.stringify(x))}

function canon(x){return x===null||typeof x!=="object"?x:Array.isArray(x)?x.map(canon):Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])]))}

function key(...parts){return JSON.stringify(parts)}

function clearLegacySessions(input){
  need(input&&typeof input==="object","input");
  if(input.cutoverApplied===true)return input;
  const s=cp(input);
  const clear=(rows,field)=>{
    for(const row of rows){
      const p=row.progression_json;
      if(p===null||p===undefined)continue;
      need(typeof p==="object"&&!Array.isArray(p),"malformed progression; stop");
      delete p[field];
    }
  };
  clear(s.pokemon,"training");
  clear(s.trainers,"lastTrainingRecoveryDay");
  s.cutoverApplied=true;
  return s;
}

function makeState(){return {day:0,open:true,revision:0,trainers:{A:{enabled:true,budget:8,spent:0,will:1,maxWill:5,lastRecoveryDay:null},B:{enabled:true,budget:8,spent:0,will:0,maxWill:5,lastRecoveryDay:null}},pokemon:{P1:{owner:"A",will:0,maxWill:4,tp:0},P2:{owner:"A",will:1,maxWill:4,tp:0},P3:{owner:"A",will:2,maxWill:4,tp:0},P4:{owner:"A",will:3,maxWill:4,tp:0},P5:{owner:"B",will:0,maxWill:4,tp:0}},sessions:{},receipts:{}}}

function changeDay(state,day){
  need(Number.isSafeInteger(day)&&day>state.day,"new canonical day");
  const s=cp(state);s.day=day;s.open=false;s.revision++;
  for(const t of Object.values(s.trainers)){t.spent=0;t.enabled=false;t.budget=8}
  return s;
}

function transact(state,cmd){
  // cmd is a server-normalized operation, not a client payload. Hash derived from command
  // (excluding optimistic revision), scoped by authenticated actor and request ID.
  need(typeof cmd.actor==="string"&&Object.hasOwn(state.trainers,cmd.actor),"actor");
  need(typeof cmd.requestId==="string"&&cmd.requestId.length>0,"request id");
  const {expectedRevision,...semantic}=cmd,hash=JSON.stringify(canon(semantic)),rid=key(cmd.actor,cmd.requestId);
  const old=state.receipts[rid];
  if(old){need(old.hash===hash,"replay payload mismatch");return {state,receipt:old,replay:true}}
  need(expectedRevision===state.revision,"stale revision");
  need(cmd.day===state.day&&Number.isSafeInteger(cmd.day)&&cmd.day>=0,"wrong day");
  need(state.open&&state.trainers[cmd.actor].enabled,"closed");
  const p=state.pokemon[cmd.pokemonId],t=state.trainers[cmd.actor];
  need(p&&p.owner===cmd.actor,"ownership");
  const sid=key(cmd.pokemonId,cmd.day);
  const s=cp(state),st=s.trainers[cmd.actor],sp=s.pokemon[cmd.pokemonId];
  let outcome={};
  if(cmd.action==="start"){
    need(cmd.approved===true,"Master approval");
    need(cmd.present===true&&cmd.available===true,"presence/availability");
    need(["none","low"].includes(cmd.obedience),"disobedience");
    need(!Object.hasOwn(state.sessions,sid),"already trained");
    need(Number.isSafeInteger(cmd.difficulty)&&cmd.difficulty>=1&&cmd.difficulty<=50,"difficulty");
    need(t.budget-t.spent>=2,"budget");
    st.spent+=2;
    s.sessions[sid]={owner:cmd.actor,pokemonId:cmd.pokemonId,day:cmd.day,difficulty:cmd.difficulty,obedience:cmd.obedience,phase:"pokemon",attempt:0,earned:0};
    outcome={ut:2,phase:"pokemon"};
  }else if(cmd.action==="roll"){
    const sess=s.sessions[sid];need(sess&&sess.owner===cmd.actor,"authorized session");
    need(cmd.present===true&&cmd.available===true,"presence/availability");
    need(sess.phase===cmd.phase&&["pokemon","trainer"].includes(cmd.phase)&&sess.attempt===cmd.attempt,"phase or attempt");
    need(Number.isSafeInteger(cmd.pool)&&cmd.pool>=0&&Number.isSafeInteger(cmd.successes)&&cmd.successes>=0&&cmd.successes<=cmd.pool,"normalized successes");
    if(cmd.phase==="pokemon"){
      sess.attempt++;
      if(cmd.successes>=sess.difficulty)sess.phase="trainer";
      else if(sess.attempt===2)sess.phase="failed";
      outcome={ut:0,phase:sess.phase,tp:0,trainerWill:0,pokemonWill:0};
    }else{
      const total=cmd.successes+sess.difficulty;
      const tp=sess.obedience==="low"?Math.floor(total/2):total;
      need(sp.tp+tp<=4294967295,"TP overflow");
      sp.tp+=tp;sess.earned=tp;sess.phase="complete";
      const pBefore=sp.will,tBefore=st.will;
      sp.will=Math.min(sp.maxWill,sp.will+2);
      // The first successful training consumes the daily recovery opportunity,
      // including when the trainer is at the maximum. Day zero is distinct from null.
      if(st.lastRecoveryDay===null||cmd.day>st.lastRecoveryDay){
        st.will=Math.min(st.maxWill,st.will+2);
        st.lastRecoveryDay=cmd.day;
      }
      outcome={ut:0,phase:"complete",tp,trainerWill:st.will-tBefore,pokemonWill:sp.will-pBefore};
    }
  }else throw Error("unknown action");
  // An injected storage failure leaves caller's original state untouched.
  if(cmd.simulateFailure===true)throw Error("synthetic rollback");
  s.revision++;
  const receipt={hash,session:sid,...outcome};s.receipts[rid]=receipt;
  return {state:s,receipt,replay:false};
}
export {need,cp,canon,key,clearLegacySessions,makeState,changeDay,transact};
