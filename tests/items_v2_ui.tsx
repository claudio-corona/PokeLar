import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ItemEffectEditor,UseInventoryItem,type ItemProfile} from '../src/components/ItemEffects';
function Fixture(){
  const [profile,setProfile]=useState<ItemProfile|null>({target:'pokemon',effects:[{type:'campaignTrait',stat:'defense',amount:1,durationHours:720,respectAttributeLimit:true}]});
  const [message,setMessage]=useState('');
  return <><ItemEffectEditor value={profile} change={setProfile}/>
    <output>{JSON.stringify(profile)}</output>
    <UseInventoryItem item={{id:'fixture',dbId:1,itemId:72,name:'Caramella Rara',quantity:2,category:'Integratori',description:'',section:'BORSA',slotIndex:1,useProfile:profile,useRevision:'test'}}
      pokemon={[{dbId:11,name:'Pokemon'}]} beforeUse={async()=>{}}
      saved={async()=>setMessage('Salvato')}/>
    <p role="status">{message}</p></>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
