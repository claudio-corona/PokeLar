import { pokemonTypes, typeEffectiveness, typeModifier } from '../data/typeEffectiveness';
import { POKEMON_TYPE_CONFIG } from '../data/encyclopediaData';
import { TypeMatchupPicker } from './TypeMatchupPicker';

const factors: Record<string, { label: string; color: string }> = {
  immune: { label: 'IMM', color: 'bg-violet-950 text-violet-200' },
  '-1': { label: '−1', color: 'bg-emerald-950 text-emerald-200' },
  0: { label: '0', color: 'bg-slate-900 text-slate-400' },
  1: { label: '+1', color: 'bg-rose-950 text-rose-200' },
};

export function TypeEffectivenessChart() {
  const name = (type: keyof typeof typeEffectiveness) => typeEffectiveness[type].name;
  return <section className="space-y-3 p-3 sm:p-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h3 className="font-mono text-sm font-bold text-cyan-200">Schema Debolezze</h3>
        <p className="text-xs text-slate-400">Tipo difensore sulle righe, tipo della mossa sulle colonne.</p>
      </div>
      <div className="flex flex-wrap gap-2 text-xs font-mono">
        {[['immune', 'Immunità'], ['-1', 'Resistenza'], ['0', 'Neutro'], ['1', 'Debolezza']].map(([factor, label]) =>
          <span key={factor} className={`rounded-lg px-2 py-1 ${factors[factor].color}`}>{factors[factor].label} {label}</span>)}
      </div>
    </div>
    <TypeMatchupPicker />
    <div className="max-h-[65dvh] overflow-auto rounded-xl border border-slate-800" tabIndex={0}>
      <table className="w-full border-separate border-spacing-0 text-center font-mono text-[11px]">
        <thead className="sticky top-0 z-10 bg-slate-950">
          <tr>
            <th className="sticky left-0 z-10 border-b border-slate-800 bg-slate-950 p-2 text-left">Difesa ↓ · Mossa →</th>
            {pokemonTypes.map((type) => <th key={type} scope="col" className={`border-b border-slate-800 px-3 py-2 ${POKEMON_TYPE_CONFIG[name(type)]?.text ?? 'text-slate-300'}`}>{name(type)}</th>)}
          </tr>
        </thead>
        <tbody>
          {pokemonTypes.map((defense) => <tr key={defense}>
            <th scope="row" className="sticky left-0 whitespace-nowrap border-b border-slate-800 bg-slate-950 px-2 py-1.5 text-left">{name(defense)}</th>
            {pokemonTypes.map((attack) => {
              const factor = factors[typeModifier(attack, [defense]) ?? 'immune'];
              return <td key={attack} className={`border-b border-r border-slate-800/70 px-3 py-1.5 ${factor.color}`} title={`${name(attack)} su ${name(defense)} · ${factor.label}`}>{factor.label}</td>;
            })}
          </tr>)}
        </tbody>
      </table>
    </div>
    <p className="text-xs text-slate-400">Somma i modificatori dei due tipi dopo il tiro di danno. Il bonus richiede almeno un successo. L’immunità annulla il danno, mentre gli effetti di Supporto si valutano separatamente.</p>
  </section>;
}
