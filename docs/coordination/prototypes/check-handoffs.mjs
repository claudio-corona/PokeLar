// Static coordination checks. No application, database, network or production data.
import {readFileSync} from "node:fs";
function checkHandoff(actions,targets,combatTests,luoghi,entities,modules,consoleContract,consoleTests,synergies){
 const results=[];const check=(id,ok,detail)=>results.push({id,ok:Boolean(ok),detail});const unique=(a)=>new Set(a).size===a.length;const ids=a=>a.map(x=>x.id);const equalSets=(a,b)=>a.length===b.length&&a.every(x=>b.includes(x));
 check("COM-01",actions.actions.length===31&&unique(ids(actions.actions)),"31 unique action IDs");
 check("COM-02",unique(ids(targets.actions))&&equalSets(ids(actions.actions),ids(targets.actions)),"same action IDs in target matrix");
 const mismatch=actions.actions.flatMap(a=>{const t=targets.actions.find(x=>x.id===a.id);return !t||a.targetMode!==t.mode||a.minManualTargets!==t.minManualTargets||a.maxManualTargets!==t.maxManualTargets?[a.id]:[]});
 check("COM-03",!mismatch.length,{targetContractMismatches:mismatch});
 const modes=Array.isArray(targets.modes)?targets.modes:Object.keys(targets.modes);
 check("COM-04",actions.actions.every(a=>a.description&&a.label&&modes.includes(a.targetMode)&&Array.isArray(a.sourcePages)),"action description, mode and source metadata");
 check("COM-05",combatTests.cases.length===70&&unique(ids(combatTests.cases))&&combatTests.cases.every(x=>x.status==="not_run"),"70 distinct planned acceptance cases, not run");
 const decisions=[...luoghi.matchAll(/^\|\s*([A-F]\d+)\s*\|\s*([^|]+)\|/gm)].map(m=>({id:m[1],status:m[2].trim()}));const expected=["A1","A2","A3","A4","A5","B6","B7","B8","B9","C10","C11","C12","D13","D14","D15","E16","E17","E18","F19","F20"];
 check("LOC-01",equalSets(decisions.map(x=>x.id),expected)&&decisions.every(x=>/approvat/i.test(x.status)),{decisions:decisions.length});
 check("LOC-02",/\|\s*E18\s*\|[^\n]*autorizzazione esplicita/i.test(luoghi)&&/\|\s*F19\s*\|[^\n]*MAP/i.test(luoghi),"E18 and F19 wording");
 check("ENT-01",equalSets(entities.categories,["Terminale","Macchinario","Porta","Contenitore","Altro"])&&equalSets(entities.interactionTypes,["ACCESS","REPAIR","SCAN","TRACE","NERO"]),"canonical category/module list");
 check("ENT-02",unique(ids([...entities.models,...entities.instances]))&&entities.instances.every(x=>entities.models.some(m=>m.id===x.modelId)&&x.locationRef),"unique fixture identities and model references");
 check("ENT-03",entities.models.every(m=>!Object.hasOwn(m,"locationRef")&&!Object.hasOwn(m,"state")&&m.interactions.every(x=>entities.interactionTypes.includes(x))),"model not physical instance");
 check("MOD-01",modules.cases.length===31&&unique(ids(modules.cases))&&modules.status==="proposed_not_executed","31 unique planned module tests");
 check("MC-01",consoleTests.cases.length===34&&unique(ids(consoleTests.cases))&&consoleTests.cases.every(x=>x.status==="planned"),"34 distinct planned console tests");
 check("MC-02",unique(consoleContract.menu.flatMap(x=>x.labels)),"unique menu labels");
 check("MC-03",consoleContract.roll.private===true&&consoleContract.roll.mutatesBattle===false,{private:consoleContract.roll.private,mutatesBattle:consoleContract.roll.mutatesBattle});
 const ops=synergies.pairs.filter(x=>x.baselineState==="operational").map(x=>x.id);const canonical=x=>x.split("+").sort().join("+");
 check("SYN-01",synergies.pairs.length===39&&unique(ids(synergies.pairs)),"39 unique entries");
 check("SYN-02",equalSets(ops.map(canonical),["DEX+RADAR","DEX+MED","REPAIR+SCAN","CAMERA+TRACE"].map(canonical)),{operational:ops});
 const map=synergies.pairs.filter(x=>x.modules.includes("MAP"));
 check("SYN-03",map.length===8&&map.every(x=>!x.tiers?.length),{mapDeferred:map.length});
 const withTiers=synergies.pairs.filter(x=>x.tiers?.length);
 check("SYN-04",withTiers.length===30&&withTiers.every(x=>x.tiers.length===5&&equalSets(x.tiers.map(t=>t.successes),["0","1","2","3","4+"])),{withTiers:withTiers.length});
 return {passed:results.filter(x=>x.ok).length,failed:results.filter(x=>!x.ok).length,results,scope:"Static handoff consistency only. Acceptance scenarios, security, PHP, MariaDB and frontend integration not executed."};
}
const paths=["combat-rework/04_AZIONI.json","combat-rework/05_BERSAGLI.json","combat-rework/07_TEST.json","luoghi/DECISIONI.md","entities/fixtures/entities.example.json","modules/TESTS.json","master-console/04_CONTRATTI.json","master-console/05_TEST.json","synergies/catalogo-risposte.json"];
const data=paths.map(path=>{const c=readFileSync(new URL("../../"+path,import.meta.url),"utf8");return path.endsWith(".json")?JSON.parse(c):c});
const result=checkHandoff(...data);
console.log(JSON.stringify(result,null,2));
if(result.failed)process.exitCode=1;
