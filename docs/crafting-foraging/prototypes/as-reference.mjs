// R05 isolated reference; never use client-controlled identity, hashes, faces for digital rolls, approval, pool or flags as trusted inputs.
// Trusted normalized synthetic transitions, NOT production code or authorization.
function need(ok,msg){if(!ok)throw new Error(msg)}

function clone(x){return JSON.parse(JSON.stringify(x))}

function ledger(){return {day:null,days:{},receipts:{}}}

function openDay(state,day){need(Number.isInteger(day)&&day>=0,"canonical day");need(state.day===null||day>=state.day,"no backward clock");const s=clone(state);s.day=day;if(!s.days[day])s.days[day]={open:false,trainers:{}};return s}

function configure(state,config){need(state.day!==null,"clock unset");const s=clone(state),d=s.days[s.day];if(Object.hasOwn(config,"open")){need(typeof config.open==="boolean","window");d.open=config.open}for(const [id,p] of Object.entries(config.trainers??{})){const t=d.trainers[id]??{enabled:false,budget:8,spent:0};if(Object.hasOwn(p,"enabled")){need(typeof p.enabled==="boolean","enabled");t.enabled=p.enabled}if(Object.hasOwn(p,"budget")){need(Number.isSafeInteger(p.budget)&&p.budget>=t.spent,"budget below spent");t.budget=p.budget}d.trainers[id]=t}return s}

function spend(state,cmd){const {requestId,hash,day,trainer,helper=null,ut,kind}=cmd;need(typeof requestId==="string"&&requestId&&typeof hash==="string"&&hash,"identity");const prev=state.receipts[requestId];if(prev){need(prev.hash===hash,"replay mismatch");return {state,receipt:prev,replay:true}}need(state.day!==null&&state.day===day,"day changed");const d=state.days[day];need(d.open,"window closed");need(["crafting","foraging","repair","pokemon_training"].includes(kind),"not payable");need(Number.isSafeInteger(ut)&&ut>0&&(kind!=="pokemon_training"||ut===2),"UT");need(helper===null||(helper!==trainer&&cmd.helperConsented===true),"helper");const ids=helper===null?[trainer]:[trainer,helper];for(const id of ids){const t=d.trainers[id];need(t?.enabled&&t.budget-t.spent>=ut,"budget or enable")}const s=clone(state);for(const id of ids)s.days[day].trainers[id].spent+=ut;const receipt={requestId,hash,day,kind,ut,participants:ids};s.receipts[requestId]=receipt;return {state:s,receipt,replay:false}}

function roll({mode,pool,faces,successes}){need(Number.isSafeInteger(pool)&&pool>=0,"pool");if(mode==="manual_successes"){need(faces===undefined&&Number.isInteger(successes)&&successes>=0&&successes<=pool,"successes");return successes}need(["digital","manual_dice"].includes(mode)&&successes===undefined&&Array.isArray(faces)&&faces.length===pool&&faces.every(x=>Number.isInteger(x)&&x>=1&&x<=6),"dice");return faces.filter(x=>x>=4).length}

function startTraining({pokemonId,day,difficulty,obedience,priorDay=null,masterApproved}){need(masterApproved===true,"approval");need(Number.isInteger(day)&&day>=0&&(priorDay===null||day>priorDay),"training day");need(Number.isInteger(difficulty)&&difficulty>=1&&difficulty<=50,"difficulty");need(["none","low"].includes(obedience),"refusal");return {pokemonId,day,difficulty,obedience,phase:"pokemon",attempts:0,earned:0,pokemonWill:0,trainerWill:0}}

function trainingStep(state,{phase,successes,trainerAlreadyRecovered=false}){need(state.phase===phase&&["pokemon","trainer"].includes(phase),"phase");need(Number.isSafeInteger(successes)&&successes>=0,"roll result");const s=clone(state);if(phase==="pokemon"){s.attempts++;if(successes>=s.difficulty)s.phase="trainer";else if(s.attempts===2)s.phase="failed";return s}const total=successes+s.difficulty;s.earned=s.obedience==="low"?Math.floor(total/2):total;s.phase="complete";s.pokemonWill=2;s.trainerWill=trainerAlreadyRecovered?0:2;return s}
export {need,ledger,openDay,configure,spend,roll,startTraining,trainingStep};
