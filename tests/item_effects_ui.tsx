import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ItemEffectEditor, UseInventoryItem, type ItemProfile} from '../src/components/ItemEffects';
import type {BorsaItem} from '../src/types/pokelar';

function Fixture() {
  const [profile,setProfile] = useState<ItemProfile|null>(null);
  const [message,setMessage] = useState('');
  const item: BorsaItem = {dbId:1,id:'1',name:'Bevanda di prova',section:'BORSA',category:'Test',description:'',
    quantity:2,slotIndex:1,useProfile:profile,useRevision:'fixture'};
  return <><ItemEffectEditor value={profile} change={setProfile}/>
    <UseInventoryItem item={item} pokemon={[{dbId:11,name:'Alpha'}]} beforeUse={async()=>{}}
      saved={async (_,changes)=>setMessage(changes.join(' · '))}/>
    {(['Mangia','Bevi','Usa'] as const).map((action,i) => <UseInventoryItem key={action}
      item={{...item,dbId:i+10,name:action+' test',useAction:action,useProfile:{target:'pokemon',effects:[{type:'healing',amount:1}]}}}
      pokemon={[{dbId:11,name:'Alpha'}]} beforeUse={async()=>{}}
      saved={async (rows,changes)=>setMessage(action+' '+rows[0]?.quantity+' '+changes.join(' · '))}/>)}
    <output>{message}</output></>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
