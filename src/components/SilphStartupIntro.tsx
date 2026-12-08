import { useEffect, useState } from 'react';
import { SilphLogo } from './SilphLogo';
import { silphSecondary } from './silphTheme';
import './SilphStartupIntro.css';

const seenKey='pokelar.silph.intro.v1';
function shouldShow(){
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return false;
  try{return sessionStorage.getItem(seenKey)!=='1';}catch{return false;}
}

// Cosmetic only: the application/authentication remains mounted and usable.
export function SilphStartupIntro(){
  const [visible,setVisible]=useState(shouldShow);
  useEffect(()=>{
    if(!visible)return;
    const finish=()=>{try{sessionStorage.setItem(seenKey,'1');}catch{/* optional */}setVisible(false);};
    const media=window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotion=()=>{if(media.matches)finish();};
    const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape'||e.key==='Tab')finish();};
    const onPointer=(e:PointerEvent)=>{if(!(e.target instanceof Element)||!e.target.closest('[data-silph-intro]'))finish();};
    const timer=window.setTimeout(finish,3500);
    media.addEventListener('change',onMotion);
    window.addEventListener('keydown',onKey);
    window.addEventListener('pointerdown',onPointer,true);
    return()=>{window.clearTimeout(timer);media.removeEventListener('change',onMotion);window.removeEventListener('keydown',onKey);window.removeEventListener('pointerdown',onPointer,true);};
  },[visible]);
  const skip=()=>{try{sessionStorage.setItem(seenKey,'1');}catch{/* optional */}setVisible(false);};
  if(!visible)return null;
  return <aside data-silph-intro="" aria-label="Introduzione SILPH" className="silph-startup-intro">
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
        <span className="font-mono text-[10px] tracking-widest uppercase text-cyan-300">PokéLar · Terminale</span>
      </div>
    </div>
    <button type="button" className={silphSecondary+' silph-startup-skip'} onClick={skip}>Salta introduzione</button>
  </aside>;
}
