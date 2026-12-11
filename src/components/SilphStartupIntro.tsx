import { useEffect, useState } from 'react';
import { SilphLogo } from './SilphLogo';
import {campaignSession} from '../services/googleAuth';
import { silphSecondary } from './silphTheme';
import './SilphStartupIntro.css';

// Root-mounted: one intro per authenticated session, never per internal route.
export function SilphStartupIntro(){
  const [accountId,setAccountId]=useState(()=>campaignSession.snapshot().session?.account.id??null);
  const [visible,setVisible]=useState(false);
  const [foreground,setForeground]=useState(()=>document.visibilityState==='visible'&&document.hasFocus());
  const [reduced,setReduced]=useState(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [playMotion,setPlayMotion]=useState(false);
  useEffect(()=>{
    const update=()=>setAccountId(campaignSession.snapshot().session?.account.id??null);
    const unsubscribe=campaignSession.subscribe(update);update();return unsubscribe;
  },[]);
  useEffect(()=>{setVisible(accountId!==null);setPlayMotion(false);},[accountId]);
  useEffect(()=>{
    const update=()=>setForeground(document.visibilityState==='visible'&&document.hasFocus());
    const media=window.matchMedia('(prefers-reduced-motion: reduce)');
    const motion=()=>{setReduced(media.matches);setPlayMotion(false);};
    document.addEventListener('visibilitychange',update);window.addEventListener('focus',update);window.addEventListener('blur',update);media.addEventListener('change',motion);
    return()=>{document.removeEventListener('visibilitychange',update);window.removeEventListener('focus',update);window.removeEventListener('blur',update);media.removeEventListener('change',motion);};
  },[]);
  useEffect(()=>{
    if(!visible||!foreground)return;
    const finish=()=>setVisible(false);
    const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape'||e.key==='Tab')finish();};
    // Start after the foreground frame, rather than while Google's popup has focus.
    let timer:number|undefined;
    const frame=window.requestAnimationFrame(()=>{timer=window.setTimeout(finish,3500);});
    window.addEventListener('keydown',onKey);
    return()=>{window.cancelAnimationFrame(frame);window.clearTimeout(timer);window.removeEventListener('keydown',onKey);};
  },[visible,foreground,accountId,reduced,playMotion]);
  const skip=()=>setVisible(false);
  if(!visible||!foreground||accountId===null)return null;
  return <aside key={accountId+':'+String(playMotion)} data-silph-intro="" aria-label="Introduzione SILPH" className={'silph-startup-intro'+(playMotion?' silph-startup-motion':'')}>
    <div className="silph-startup-stage" aria-hidden="true">
      <svg className="silph-startup-symbol" viewBox="0 0 600 500" xmlns="http://www.w3.org/2000/svg">
        <g transform="translate(300 212) scale(.52)" fill="#d5e4ff">
          <g className="silph-intro-upper"><g className="silph-intro-curve">
            <path d="M102 -162 A191 191 0 1 0 -69 178 L-35 79 A86 86 0 1 1 40 -77 Z"/>
          </g></g>
          <g className="silph-intro-lower"><g className="silph-intro-curve">
            <path transform="rotate(180)" d="M102 -162 A191 191 0 1 0 -69 178 L-35 79 A86 86 0 1 1 40 -77 Z"/>
          </g></g>
          <circle className="silph-intro-dot-upper" r="71"/>
          <circle className="silph-intro-dot-lower" r="71"/>
        </g>
      </svg>
      <div className="silph-startup-final">
        <SilphLogo size={144} variant="white" glow/>
        <span className="font-display font-bold tracking-widest text-lg text-slate-100">SILPH CO.</span>
        <span className="font-mono text-[10px] tracking-widest uppercase text-cyan-300">PokéLar 3.0 · Terminale</span>
      </div>
    </div>
    <div className="silph-startup-skip flex flex-wrap justify-end gap-2">
      {reduced&&!playMotion&&<button type="button" className={silphSecondary} onClick={()=>setPlayMotion(true)}>Riproduci animazione</button>}
      <button type="button" className={silphSecondary} onClick={skip}>Salta introduzione</button>
    </div>
  </aside>;
}
