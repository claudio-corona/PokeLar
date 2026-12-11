import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BattleAbilitySelection} from '../src/components/battle/BattleAbilitySelection';
import type {Battle,BattleAbilitySelectionRow} from '../src/components/battle/battleModel';
const player:BattleAbilitySelectionRow={pokemonId:11,name:'Alpha',required:true,canSelect:true,locked:false,selectedId:null,selectedName:null,options:[{id:101,name:'Levitazione'},{id:102,name:'Fuocardore'}]};
function Fixture(){
 const [row,setRow]=useState(player),[status,setStatus]=useState('active');
 const [request,setRequest]=useState('');
 const battle={status,state:{abilitySelection:[row,{...player,pokemonId:22,name:'PG altrui',canSelect:false,options:[]},{...player,pokemonId:33,name:'Senza dati',options:[]}],abilitySelectionReady:Boolean(row.selectedId)}} as unknown as Battle;
 return <><BattleAbilitySelection battle={battle} busy={false} execute={async(action,body)=>{setRequest(JSON.stringify({action,...body}));setRow({...row,selectedId:Number(body.abilityId),selectedName:row.options.find(a=>a.id===body.abilityId)?.name ?? '',locked:status!=='draft'});}}/>
 <output>{request}</output><button onClick={()=>{setStatus('draft');setRow({...row,locked:false});}}>Preparazione</button></>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
