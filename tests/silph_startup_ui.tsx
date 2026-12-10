import {createRoot} from 'react-dom/client';
import {useState} from 'react';
import {SilphStartupIntro} from '../src/components/SilphStartupIntro';
function Fixture(){
 const [count,setCount]=useState(0);
 return <><main><button type="button" onClick={()=>setCount(n=>n+1)}>Accesso fixture {count}</button></main><SilphStartupIntro/></>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
