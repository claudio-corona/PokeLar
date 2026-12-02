import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {HeldEffectEditor,ItemEffectEditor} from '../src/components/ItemEffects';
import {CampaignTimePanel} from '../src/components/CampaignTime';
function Fixture(){const [held,setHeld]=useState<any>(null),[active,setActive]=useState<any>({target:'either',effects:[{type:'healing',amount:5}]});return <><HeldEffectEditor value={held} change={setHeld}/><output id="held">{JSON.stringify(held)}</output><ItemEffectEditor value={active} change={setActive}/><output id="active">{JSON.stringify(active)}</output><CampaignTimePanel/></>;}
createRoot(document.getElementById('root')!).render(<Fixture/>);
