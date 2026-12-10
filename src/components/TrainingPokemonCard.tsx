import {useEffect,useState} from 'react';
import {CheckCircle2,Circle,ChevronRight} from 'lucide-react';
import {getPokemonSpriteUrl} from '../utils/pokemonHelpers';
import {ProtectedImage} from './ProtectedImage';

export type TrainingPokemonSummary={name:string;species?:string|null;dexNumber?:string|null;rank?:string|null;types?:string|null;spriteUrl?:string|null};

export function TrainingPokemonCard({pokemon,checked,disabled,onChange,onOpen,opened=false}:{pokemon:TrainingPokemonSummary;checked:boolean;disabled:boolean;onChange:(checked:boolean)=>void;onOpen?:()=>void;opened?:boolean}){
  const src=getPokemonSpriteUrl(pokemon.dexNumber,pokemon.species??pokemon.name,pokemon.spriteUrl);
  const [failed,setFailed]=useState(false);
  useEffect(()=>setFailed(false),[src]);
  return <div className={'min-w-0 rounded-xl border transition-colors '+(checked?'bg-cyan-950/40 border-cyan-400/80 ring-1 ring-cyan-400/20':'bg-slate-900/90 border-slate-800 hover:border-cyan-500/40')}>
    <label className={'flex items-center gap-2 p-2 rounded-xl min-w-0 cursor-pointer focus-within:ring-2 focus-within:ring-cyan-400 '+(disabled?'opacity-50 cursor-not-allowed':'')}>
      <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-800 bg-slate-950 p-1">
        <ProtectedImage src={failed?'/Silph.PNG':src} alt="" className="size-full object-contain" onError={()=>setFailed(true)}/>
      </span>
      <span className="min-w-0 flex-1 space-y-0.5">
        <strong className="block text-sm break-words text-slate-100">{pokemon.name}</strong>
        {pokemon.species&&pokemon.species!==pokemon.name&&<span className="block text-xs text-slate-400 break-words">{pokemon.species}</span>}
        {pokemon.types&&<span className="block font-mono text-[10px] text-slate-300 break-words">{pokemon.types}</span>}
        {pokemon.rank&&<span className="block font-mono text-[10px] text-amber-300 break-words">{pokemon.rank}</span>}
      </span>
      <span className="relative size-5 shrink-0">
        <input type="checkbox" aria-label={pokemon.name} className="absolute inset-0 size-5 cursor-pointer appearance-none rounded-full focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:cursor-not-allowed" checked={checked} disabled={disabled} onChange={e=>onChange(e.target.checked)}/>
        {checked?<CheckCircle2 aria-hidden="true" className="pointer-events-none absolute inset-0 size-5 text-cyan-300"/>:<Circle aria-hidden="true" className="pointer-events-none absolute inset-0 size-5 text-slate-500"/>}
      </span>
    </label>
    {onOpen&&<button type="button" aria-label={'Scheda allenamento '+pokemon.name} aria-pressed={opened} onClick={onOpen} disabled={disabled} className={'w-full flex items-center justify-between border-t border-slate-800 px-2.5 py-1.5 font-mono text-xs rounded-b-xl '+(opened?'bg-cyan-950/60 text-cyan-200':'text-slate-300 hover:bg-slate-800')}>Scheda allenamento <ChevronRight className="size-3.5"/></button>}
  </div>;
}
