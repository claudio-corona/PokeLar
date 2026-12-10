import {createRoot} from 'react-dom/client';
import {ProgressionPanel} from '../src/components/ProgressionPanel';
import {TrainingWorkspace} from '../src/components/TrainingWorkspace';
import type {BoundCampaignClient,Membership} from '../src/services/campaignSession';
const client={scoped:async(path:string,method='GET',body?:unknown)=>{
  const response=await fetch(path,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  const data=await response.json();if(!response.ok)throw new Error(data.error);return data;
}} as BoundCampaignClient;
const membership={role:location.search==='?player'?'trainer':'master',status:'active'} as Membership;
createRoot(document.getElementById('root')!).render(location.search==='?card'?<ProgressionPanel client={client} master pokemonId={11} title="Scheda Pokémon"/>:<TrainingWorkspace client={client} membership={membership} onChanged={()=>{}}/>);
