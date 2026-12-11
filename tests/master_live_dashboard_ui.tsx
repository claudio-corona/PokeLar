import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MasterAdminModal } from '../src/components/MasterAdminModal';
import { googleSignIn } from '../src/services/googleAuth';

function Fixture(){
  const [scope,setScope]=useState('fixture-a');
  const [open,setOpen]=useState(true);
  return <><button type="button" onClick={()=>setOpen(true)}>Apri console fixture</button>
    <button type="button" onClick={()=>setScope('fixture-b')}>Cambia account fixture</button>
    <MasterAdminModal isOpen={open} accountScope={scope} onClose={()=>setOpen(false)} onEncyclopediasUpdated={()=>{}}/>
  </>;
}
void googleSignIn().then(()=>createRoot(document.getElementById('root')!).render(<Fixture/>));
