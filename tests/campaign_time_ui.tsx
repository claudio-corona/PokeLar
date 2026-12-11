import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {CampaignTimePanel,CampaignEffects} from '../src/components/CampaignTime';
import {ItemEffectEditor,type ItemProfile} from '../src/components/ItemEffects';
function Fixture(){
  const [profile,setProfile]=useState<ItemProfile|null>({target:'either',effects:[{type:'campaignTrait',stat:'str',amount:1,delayHours:0,durationHours:24}]});
  return <><CampaignTimePanel/><ItemEffectEditor value={profile} change={setProfile}/>
    <output>{JSON.stringify(profile)}</output>
    <CampaignEffects hunger={67} effects={[{id:1,item:'Giratina',expires:80,effect:{type:'campaignTrait',stat:'str',amount:1}}]}/></>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
