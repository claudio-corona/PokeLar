import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ItemEffectEditor,HeldEffectEditor,type ItemProfile} from '../src/components/ItemEffects';
import {CampaignTimePanel} from '../src/components/CampaignTime';
import '../src/index.css';
const original:ItemProfile={target:'pokemon',effects:[{type:'campaignTrait',stat:'str',amount:1,delayHours:8,durationHours:24,respectAttributeLimit:true},{type:'healing',amount:3,normalDamageOnly:true,outsideBattleOnly:true,requireConscious:true,maxLethalDamageHealed:1}]};
const heldOriginal:any={version:1,trigger:'held',effects:[{kind:'damageDice',moveType:'fire',amount:1,moveCategories:['physical','special'],speciesDex:[649],evolutionStages:[3],requiresMultiAction:true},{kind:'ignoreWeatherEffects',weathers:['sunny','rain','hail']},{kind:'consumeHeld',event:'damage_received',minDamage:1}]};
function Fixture(){
  const [active,setActive]=useState<ItemProfile|null>(original),[held,setHeld]=useState(heldOriginal);
  const [saved,setSaved]=useState(''),[refreshes,setRefreshes]=useState(0);
  return <main className="mx-auto max-w-6xl space-y-5 bg-slate-900 p-4 text-slate-100"><CampaignTimePanel onChanged={()=>setRefreshes(n=>n+1)} /><p aria-label="Aggiornamenti schede">{refreshes}</p>
    <form className="space-y-5" onSubmit={async event=>{event.preventDefault();const response=await fetch('/api/admin/items',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Profilo editor mirato',id:'profilo-editor-mirato',useProfile:active,effectDefinitions:held})});setSaved(JSON.stringify(await response.json()));}}>
      <ItemEffectEditor value={active} change={setActive} /><HeldEffectEditor value={held} change={setHeld} />
      <button className="rounded-lg bg-cyan-400 px-4 py-2 font-bold text-slate-950" type="submit">Salva profili</button>
      <output aria-label="Salvataggio">{saved}</output>
    </form>
  </main>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
