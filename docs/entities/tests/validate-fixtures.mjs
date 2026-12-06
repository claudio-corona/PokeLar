// Validazione statica di esempi sintetici, non test del runtime o schema definitivo.
import { readFileSync } from 'node:fs';
function validate(data){
  const assert=(ok,msg)=>{if(!ok)throw new Error(msg)};
  const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const unique=(arr)=>new Set(arr).size===arr.length;
  assert(data.status==="synthetic-example-not-contract","fixture status");
  assert(eq(data.categories,["Terminale","Macchinario","Porta","Contenitore","Altro"]),"categories");
  assert(eq(data.interactionTypes,["ACCESS","REPAIR","SCAN","TRACE","NERO"]),"interactions");
  const states={power:["on","off"],integrity:["intact","damaged","destroyed"],access:["free","locked"],alarm:["on","off"]};
  const allowed={Terminale:["ACCESS","NERO","TRACE"],Macchinario:["ACCESS","REPAIR","TRACE"],Porta:["ACCESS","NERO","TRACE"],Contenitore:["ACCESS","TRACE"],Altro:["ACCESS","SCAN","TRACE"]};
  const stateOk=s=>Object.keys(s).length>0&&Object.entries(s).every(([k,v])=>states[k]?.includes(v));
  const interactionsOk=(cat,arr)=>unique(arr)&&arr.every(a=>allowed[cat]?.includes(a));
  assert(unique([...data.models,...data.instances].map(x=>x.id)),"unique IDs");
  for(const m of data.models){
    assert(m.id.startsWith("demo-")&&data.categories.includes(m.category)&&m.name,"model identity");
    assert(stateOk(m.initialState)&&interactionsOk(m.category,m.interactions),"model values");
    assert(!("locationRef" in m)&&!("state" in m),"model has no physical state/location");
  }
  for(const i of data.instances){
    const m=data.models.find(m=>m.id===i.modelId);
    assert(m&&i.id.startsWith("demo-")&&i.locationRef.startsWith("demo-")&&i.name,"instance references");
    assert(stateOk(i.state)&&interactionsOk(m.category,i.interactions),"instance values");
  }
  const [a,b]=data.instances.filter(i=>i.modelId==="demo-model-machine");
  assert(a.id!==b.id&&!eq(a.state,b.state),"independent instance examples");
  const box=data.instances.find(i=>i.modelId==="demo-model-box");
  assert(eq(box.interactions,["ACCESS"])&&!("power" in box.state),"simple box");
  return {models:data.models.length,instances:data.instances.length,result:"PASS"};
}
const data = JSON.parse(readFileSync(new URL('../fixtures/entities.example.json', import.meta.url), 'utf8'));
console.log(JSON.stringify(validate(data)));
