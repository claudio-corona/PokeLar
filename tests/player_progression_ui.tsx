import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ProgressionPanel } from '../src/components/ProgressionPanel';
function Fixture(){
 const [pokemon,setPokemon]=useState(false);
 const [master,setMaster]=useState(false);
 return <><button type="button" onClick={()=>{setPokemon(p=>!p);}}>Cambia soggetto fixture</button><button type="button" onClick={()=>setMaster(m=>!m)}>Cambia ruolo fixture</button>
 <ProgressionPanel key={String(pokemon)+String(master)} title={pokemon?'Progressione Pokémon':'Progressione Allenatore'} pokemonId={pokemon?11:undefined} master={master}/></>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
