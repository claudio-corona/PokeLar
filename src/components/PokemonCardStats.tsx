import { Award, BookOpen, BrainCircuit, Compass, Shield, Swords, Users, Zap } from 'lucide-react';
import { explainPokeroleMoveDicePool, translatePokeroleFormulaToItalian } from '../data/encyclopediaData';
import { pokemonSkillGroups, skillBaseAttributes, skillLabel, skillValue } from '../data/pokeroleSkills';
import type { PokemonMember, PokemonStats } from '../types/pokelar';

const attributes = [
  ['str', 'Forza', 'strMax'],
  ['dex', 'Destrezza', 'dexMax'],
  ['vit', 'Vitalità', 'vitMax'],
  ['spe', 'Speciale', 'speMax'],
  ['ins', 'Intuizione', 'insMax'],
  ['acc', 'Precisione', null],
] as const;

const socialAttributes = [
  ['tou', 'Tosto', 'tough'],
  ['coo', 'Freddo', 'cool'],
  ['bea', 'Bellezza', 'beauty'],
  ['cut', 'Grazia', 'cute'],
  ['cle', 'Astuzia', 'clever'],
] as const;

const cell = 'p-2.5 rounded-lg bg-slate-900 border border-slate-800/80 transition-all group text-center relative';
const skillRow = 'grid w-full grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded p-1.5 text-left';
const groups = {
  FIGHT: { icon: Swords, border: 'border-rose-500/30', divider: 'border-rose-500/20', text: 'text-rose-400', hover: 'group-hover:text-rose-300', badge: 'bg-rose-950 text-rose-300' },
  SURVIVE: { icon: Compass, border: 'border-emerald-500/30', divider: 'border-emerald-500/20', text: 'text-emerald-400', hover: 'group-hover:text-emerald-300', badge: 'bg-emerald-950 text-emerald-300' },
  SOCIAL: { icon: Users, border: 'border-amber-500/30', divider: 'border-amber-500/20', text: 'text-amber-400', hover: 'group-hover:text-amber-300', badge: 'bg-amber-950 text-amber-300' },
  KNOW: { icon: BookOpen, border: 'border-sky-500/30', divider: 'border-sky-500/20', text: 'text-sky-400', hover: 'group-hover:text-sky-300', badge: 'bg-sky-950 text-sky-300' },
};

function PlayerAttributeCell({code,label,value,limit,social=false,onRoll}:{
  code:string;label:string;value:number|undefined;limit:number;social?:boolean;onRoll?:()=>void;
}){
  const valid=typeof value==='number'&&Number.isFinite(value);
  const count=valid?Math.max(0,Math.floor(value)):0;
  const dots=Array.from({length:Math.max(0,Math.ceil(limit),count)},(_,i)=><span key={i}
    className={'w-1.5 h-1.5 rounded-full '+(valid&&i<count?(social?'bg-amber-400 shadow-[0_0_4px_rgba(251,191,36,0.6)]':'bg-cyan-400 shadow-[0_0_4px_rgba(6,182,212,0.6)]'):'bg-slate-800')}/>);
  const body=<>
    <div className={'text-[10px] text-slate-400 font-bold uppercase '+(social?'group-hover:text-amber-300':'group-hover:text-cyan-300')}>{code}</div>
    <div className="text-lg font-extrabold text-slate-100 mt-0.5">{valid?value:'—'}</div>
    {dots.length>0&&<div aria-hidden="true" className="mt-1.5 flex flex-wrap justify-center gap-0.5">{dots}</div>}
    <div className="text-[9px] text-slate-400 font-mono mt-1 opacity-70 break-words">{label}</div>
  </>;
  const style=cell+' min-w-0 !px-1.5';
  return onRoll&&valid&&count>0?<button type="button" className={style+' cursor-pointer '+(social?'hover:border-amber-500/50':'hover:border-cyan-500/50')}
    title={`Lancia ${value} dadi per ${label}`} onClick={onRoll}>{body}</button>:<div className={style} title={!valid?'Attributo non disponibile':undefined}>{body}</div>;
}

export function PokemonCardStats({ pokemon, currentStats, onLaunchCustomDice, readOnly=false,view='all',playerLayout=false }: {
  pokemon: PokemonMember;
  currentStats: Partial<PokemonStats>;
  onLaunchCustomDice?: (label: string, pool: number, module: string) => void;
  readOnly?:boolean;
  view?:'all'|'stats'|'skills';
  playerLayout?:boolean;
}) {
  const { stats, attrLimits, derived } = pokemon;
  const combat = derived && [
    ['Difesa', derived.defense], ['Difesa speciale', derived.specialDefense],
    ['Evasione', derived.evasion], ['Contrasto fisico', derived.physicalClash],
    ['Contrasto speciale', derived.specialClash], ['Iniziativa base', derived.initiative],
  ] as const;
  const bonus = derived?.skillBonus ?? 0;

  return <div className="space-y-3.5">
    {view!=='skills'&&playerLayout&&<div className="@container">
      <div className="grid min-w-0 grid-cols-1 gap-3.5 @min-[48rem]:grid-cols-2">
        <section className="silph-container @container min-w-0">
          <div className="silph-titolo-container flex-wrap gap-1">
            <h3 className="text-xs font-mono text-cyan-400 uppercase font-semibold flex items-center gap-1.5"><Zap className="w-3.5 h-3.5 text-cyan-400"/> Attributi primari Pokémon</h3>
            {!readOnly&&onLaunchCustomDice&&<span className="text-[10px] font-mono text-slate-400">Tocca per lanciare dadi</span>}
          </div>
          <div className="grid grid-cols-3 @min-[22rem]:grid-cols-5 gap-1.5 font-mono">
            {attributes.filter(([key])=>key!=='acc').map(([key,label,limitKey])=>{
              const value=currentStats[key]??stats?.[key];
              const limit=Math.max(value??0,limitKey?attrLimits?.[limitKey]??0:0);
              return <PlayerAttributeCell key={key} code={key} label={label} value={value} limit={limit}
                onRoll={!readOnly&&onLaunchCustomDice&&value!=null?()=>onLaunchCustomDice(`${pokemon.name} · ${label} (${key.toUpperCase()} ${value})`,value,'DEX'):undefined}/>;
            })}
          </div>
        </section>
        <section className="silph-container @container min-w-0">
          <div className="silph-titolo-container flex-wrap gap-1">
            <h3 className="text-xs font-mono text-amber-400 uppercase font-semibold flex items-center gap-1.5"><Award className="w-3.5 h-3.5 text-amber-400"/> Statistiche sociali (Contest)</h3>
            {!readOnly&&onLaunchCustomDice&&<span className="text-[10px] font-mono text-slate-400">Tocca per lanciare dadi</span>}
          </div>
          <div className="grid grid-cols-3 @min-[22rem]:grid-cols-5 gap-1.5 font-mono">
            {socialAttributes.map(([key,label,socialKey])=>{
              const value=pokemon.socialStats?.[socialKey]??currentStats[key]??stats?.[key];
              return <PlayerAttributeCell key={key} code={key} label={label} value={value} limit={5} social
                onRoll={!readOnly&&onLaunchCustomDice&&value!=null?()=>onLaunchCustomDice(`${pokemon.name} · ${label} (${key.toUpperCase()} ${value})`,value,'DEX'):undefined}/>;
            })}
          </div>
        </section>
      </div>
    </div>}
    {view!=='skills'&&!playerLayout&&stats && <section className="silph-container">
      <div className="silph-titolo-container">
        <h3 className="text-xs font-mono text-cyan-400 uppercase font-semibold flex items-center gap-1.5">
          <Zap className="w-3.5 h-3.5 text-cyan-400" /> Attributi primari Pokémon
        </h3>
      </div>
      <dl className="grid grid-cols-3 gap-2 font-mono">
        {attributes.map(([key, name, limitKey]) => {
          const value = stats[key];
          const limit = Math.max(value ?? 0, (limitKey && attrLimits?.[limitKey]) || 0);
          return <div key={key} className={cell}>
            <dt className="text-[10px] text-slate-400 font-bold uppercase">{key}</dt>
            <dd className="text-lg font-extrabold text-slate-100 mt-0.5">{value}</dd>
            {limit > 0 && <dd aria-hidden="true" className="mt-1.5 flex flex-wrap justify-center gap-0.5">
              {Array.from({ length: limit }, (_, index) => <span key={index}
                className={`w-1.5 h-1.5 rounded-full ${index < (value ?? 0) ? 'bg-cyan-400 shadow-[0_0_4px_rgba(6,182,212,0.6)]' : 'bg-slate-800'}`} />)}
            </dd>}
            <dd className="text-[9px] text-slate-400 font-mono mt-1 opacity-70 truncate">{name}</dd>
          </div>;
        })}
      </dl>
    </section>}

    {view!=='skills'&&combat && <section className="silph-container">
      <div className="silph-titolo-container">
        <h3 className="text-xs font-mono text-cyan-400 uppercase font-semibold flex items-center gap-1.5">
          <Shield className="w-3.5 h-3.5 text-cyan-400" /> Parametri di combattimento
        </h3>
      </div>
      <dl className="grid grid-cols-2 gap-2 font-mono sm:grid-cols-3">
        {combat.map(([label, value]) => value == null ? null : <div key={label} className={cell}>
          <dt className="text-[10px] text-slate-400 font-bold">{label}</dt>
          <dd className="text-lg font-extrabold text-slate-100 mt-0.5">{value}</dd>
        </div>)}
      </dl>
    </section>}

    {view!=='stats'&&<section className="silph-container @container">
      <div className="silph-titolo-container">
        <h3 className="text-xs font-bold text-slate-100 font-mono uppercase tracking-wider flex items-center gap-2">
          <BrainCircuit className="w-4 h-4 text-emerald-400" /> Competenze Pokémon
        </h3>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs font-mono @max-[32rem]:grid-cols-1 @min-[32rem]:@max-[45rem]:grid-cols-2">
        {pokemonSkillGroups.map(({ category, keys }) => {
          const { icon: Icon, border, divider, text, hover, badge } = groups[category as keyof typeof groups];
          return <div key={category} className={`min-w-0 space-y-1.5 p-2.5 rounded-lg bg-slate-900/60 border ${border}`}>
            <div className={`flex items-center justify-between border-b pb-1.5 ${divider}`}>
              <span className={`text-[11px] uppercase font-bold tracking-wider flex items-center gap-1.5 ${text}`}>
                <Icon className="w-3.5 h-3.5" />{category}
              </span>
              <span className={`text-[9px] font-mono px-1.5 py-0.2 rounded border ${badge} ${border}`}>{keys.length} skill</span>
            </div>
            {keys.map(key => {
              const name = skillLabel(key);
              const rank = skillValue({ ...pokemon.skills }, key);
              if (key === 'evasion' || key === 'clash') return <div key={key} className={skillRow}>
                <span className="text-slate-300 text-[11px] leading-snug">{name}</span>
                <span className={`text-[10px] font-bold ${text}`}>{rank}</span>
              </div>;

              const attribute = explainPokeroleMoveDicePool({ formula: skillBaseAttributes(key).replace('/', ' o '), stats: currentStats });
              const value = attribute?.total;
              const attributeName = attribute?.choices[0]?.replace(/ \(.*\)$/, '') ?? translatePokeroleFormulaToItalian(skillBaseAttributes(key));
              const pool = value == null ? null : value + rank + bonus;
              const calculation = pool == null ? `${rank} · —` :
                `${attributeName.slice(0, 3).toLocaleUpperCase('it')} ${value} + ${rank}${bonus ? ` + ${bonus}` : ''} = ${pool}d6`;
              if(readOnly)return <div key={key} className={skillRow}><span className="text-slate-300 text-[11px] leading-snug">{name}</span><span className={`text-[10px] font-bold ${text}`}>{calculation}</span></div>;
              return <button type="button" key={key} disabled={!pool}
                onClick={() => { if (pool) onLaunchCustomDice?.(`${pokemon.name} · ${attributeName} ${value} + ${name} ${rank}`, pool, 'DEX'); }}
                className={`${skillRow} transition-colors hover:bg-slate-800/80 cursor-pointer group`}
                title={pool == null ? 'Attributo da compilare' : `${attributeName} ${value} + ${name} ${rank}${bonus ? ` + ${bonus}` : ''} = ${pool}d6`}>
                <span className={`text-slate-300 text-[11px] leading-snug ${hover}`}>{name}</span>
                <span className={`text-[10px] font-bold ${text}`}>{calculation}</span>
              </button>;
            })}
          </div>;
        })}
      </div>
    </section>}
  </div>;
}
