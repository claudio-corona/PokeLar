import { useState } from 'react';
import type {BoundCampaignClient} from '../src/services/campaignSession';
const client={scoped:async(path:string,method='GET',body?:unknown)=>{const response=await fetch(path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const result=await response.json();if(!response.ok)throw new Error(result.error);return result;}} as BoundCampaignClient;
import { createRoot } from 'react-dom/client';
import { BattlePlayer } from '../src/components/battle/BattlePlayer';
import type { Battle, Combatant } from '../src/components/battle/battleModel';

const member=(key:string,name:string,own:boolean,team:string):Combatant=>({
  key,name,publicName:name,own,team,active:true,initiative:8,isPokemon:false,inArena:true,
  trainerId:own?1:undefined,roundActions:0,hp:own?{current:8,max:8}:undefined
});
function Fixture(){
  const [revision,setRevision]=useState(1);
  const [activeKey,setActiveKey]=useState('alpha');
  const [attacks,setAttacks]=useState(true);
  const [suspended,setSuspended]=useState(false);
  const [withdrawn,setWithdrawn]=useState(false);
  const battle:Battle={id:1,name:'Fixture',status:'active',revision,events:[],state:{
    round:1,participants:[member('alpha','Alpha',true,'A'),{...member('beta','Beta',true,'A'),active:!withdrawn},member('enemy','Avversario',false,'B')],
    effects:[],pending:[],activeKey,allowNormal:false,description:'',location:'',outcome:'',moduleRules:{},
    abilitySelection:[{pokemonId:11,name:'Scelta conclusa',required:true,canSelect:true,locked:true,selectedId:1,selectedName:'Levitazione',options:[]}],
    abilitySelectionReady:true,reactable:attacks?[{id:'one',targetKey:'alpha',label:'Attacco uno',options:['evade']},{id:'two',targetKey:'beta',label:'Attacco due',options:['evade']}]:[]
  }};
  return <><div><button onClick={()=>{setActiveKey('beta');setRevision(n=>n+1);}}>Turno Beta</button>
    <button onClick={()=>{setActiveKey('alpha');setRevision(n=>n+1);}}>Turno Alpha</button>
    <button onClick={()=>{setAttacks(false);setRevision(n=>n+1);}}>Rimuovi reazioni</button>
    <button onClick={()=>setSuspended(true)}>Sospendi fixture</button>
    <button onClick={()=>{setWithdrawn(true);setRevision(n=>n+1);}}>Ritira Beta</button></div>
    <BattlePlayer campaignClient={client} battle={battle} installed={[]} onModule={()=>{}} suspended={suspended}/></>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
