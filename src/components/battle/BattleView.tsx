import { Binary, CloudSun, Crosshair, Heart, RadioTower, Shield, Swords, Zap } from 'lucide-react';
import { POKEMON_TYPE_CONFIG, translatePokemonTypeToItalian } from '../../data/encyclopediaData';
import { getPokemonSpriteUrl } from '../../utils/pokemonHelpers';
import { silphPanel } from '../silphTheme';
import { PokemonAbilityList } from '../AbilityDetails';
import { type Battle, type Combatant, type Roll, statuses } from './battleModel';

export const tacticalPanel = `${silphPanel} p-3 space-y-3`;
export const tacticalButton = 'inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-950/60 px-3 py-1.5 text-sm text-cyan-100 hover:border-cyan-400 disabled:opacity-40';
export const tacticTitle = 'flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-cyan-300';

export function BattleHeaderCard({ battle, master }: { battle: Battle; master?: boolean }) {
  const active = battle.state.participants.find((entry) => entry.active && entry.key === battle.state.activeKey);
  const activeName = active && ((master || active.own ? active.name : active.publicName) || 'Soggetto non identificato');
  return <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-500/40 bg-gradient-to-r from-cyan-950/80 to-slate-950 p-4 shadow-[0_0_22px_rgba(6,182,212,0.12)]">
    <div className="flex items-center gap-3">
      <div className="rounded-xl border border-cyan-400/40 bg-cyan-500/10 p-3 text-cyan-300"><RadarIcon /></div>
      <div><p className={tacticTitle}>Silph Corporation · Battle Organizer</p><h3 className="font-display text-xl font-bold">{battle.name}</h3>
        {battle.state.location && <p className="text-sm text-slate-400">{battle.state.location}</p>}</div>
    </div>
    {(battle.status === 'active' || battle.status === 'paused') && <div aria-live="polite"
      className="rounded-xl border border-amber-500/40 bg-amber-950/40 px-3 py-2 font-mono text-sm text-amber-200">
      <span className="block text-[10px] uppercase tracking-wider text-amber-300">Turno attuale</span>
      <strong>{activeName ?? 'Da assegnare'}</strong>
    </div>}
    <div className="rounded-xl border border-cyan-700 bg-slate-950 px-3 py-2 text-right font-mono text-sm">
      <strong className="text-cyan-200">ROUND {battle.state.round}</strong>
      <span className="block text-xs text-slate-400">{statuses[battle.status]}</span>
    </div>
  </header>;
}

function RadarIcon() { return <RadioTower size={20} />; }

export function TypeBadge({ type }: { type: string }) {
  const name = translatePokemonTypeToItalian(type);
  const color = POKEMON_TYPE_CONFIG[name];
  return <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${color ? `${color.bg} ${color.border} ${color.text}` : 'border-slate-700 text-slate-300'}`}>{name}</span>;
}

function VitalBar({ label, value, total, will = false }: { label: string; value: number; total: number; will?: boolean }) {
  const percent = Math.min(100, Math.max(0, 100 * value / (total || 1)));
  return <div className="space-y-1">
    <div className="flex justify-between font-mono text-[10px]"><span className={will ? 'text-cyan-300' : 'text-emerald-300'}>{label}</span><span>{value}/{total}</span></div>
    <div className="h-1.5 overflow-hidden rounded-full border border-slate-800 bg-slate-950"><div style={{ width: `${percent}%` }}
      className={`h-full rounded-full transition-all ${will ? 'bg-cyan-400' : percent < 30 ? 'bg-rose-400' : 'bg-emerald-400'}`} /></div>
  </div>;
}

export function CombatantCard({ combatant, battle, selected, master, onSelect }: {
  combatant: Combatant; battle: Battle; selected: boolean; master?: boolean; onSelect: () => void;
}) {
  const p = combatant.pokemon;
  const photo = p ? getPokemonSpriteUrl(p.dexNumber, p.species, p.spriteUrl) : combatant.photo;
  const count = battle.events.filter((event) => event.round === battle.state.round && event.key === combatant.key && event.kind === 'resolve' && event.countsAction && event.decision !== 'cancel').length;
  return <button type="button" aria-pressed={selected} onClick={onSelect}
    className={`min-w-0 rounded-2xl border p-2.5 text-left transition ${selected ? 'border-cyan-400/70 bg-cyan-950/40' : combatant.own ? 'border-emerald-600/40 bg-emerald-950/25' : 'border-slate-800 bg-slate-900'}`}>
    <div className="flex items-center gap-2">
      <span className="grid size-14 shrink-0 place-items-center rounded-xl border border-slate-800 bg-slate-950">
        {photo ? <img src={photo} alt="" className="size-12 object-contain" onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = '/Silph.png'; }} /> : <Crosshair size={22} className="text-slate-500" />}
      </span>
      <span className="min-w-0 flex-1">
        <strong className="block break-words font-display text-sm">{master || combatant.own ? combatant.name : combatant.publicName}</strong>
        <span className="block text-xs text-slate-400">{p?.species ? [p.species, combatant.owner].filter(Boolean).join(' · ') : combatant.appearance || combatant.owner || combatant.team}</span>
        <span className="mt-1 flex flex-wrap gap-1">{p?.types?.split(/[/|,]/).map((type) => <TypeBadge key={type} type={type.trim()} />)}
          {combatant.key === battle.state.activeKey && <span className="rounded bg-amber-950 px-1 font-mono text-[10px] text-amber-200">ATTIVO</span>}
          {!combatant.active && <span className="rounded bg-slate-800 px-1 font-mono text-[10px]">RISERVA</span>}
        </span>
      </span>
    </div>
    {p && <div className="mt-2 grid grid-cols-2 gap-2"><VitalBar label="PS" value={p.hpCurrent ?? 0} total={p.hpMax ?? 0} />
      <VitalBar label="VOL" value={p.willCurrent ?? 0} total={p.willMax ?? 0} will /></div>}
    {!p && combatant.will && <div className="mt-2"><VitalBar label="VOL" value={combatant.will.current} total={combatant.will.max} will /></div>}
    <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[10px] text-slate-400">
      <span>INI {combatant.initiative ?? '—'}</span>{p && <><span>{p.rank}</span><span>{p.statusCondition}</span><span>Azioni {count}</span></>}
    </div>
  </button>;
}

export function BattleField({ battle }: { battle: Battle }) {
  return <section className={tacticalPanel}><h4 className={tacticTitle}><CloudSun size={16} /> Campo</h4>
    {battle.state.description && <p className="text-sm text-slate-300">{battle.state.description}</p>}
    <div className="flex flex-wrap gap-1">
      {Object.values(battle.state.effects).map((effect) => <span key={effect.key} className="rounded-lg border border-indigo-500/40 bg-indigo-950/40 px-2 py-1 text-xs text-indigo-200">
        {effect.kind} · {effect.name}{effect.team && ` · ${effect.team}`}{effect.rounds != null && ` · ${effect.rounds} R`}{effect.secret && ' · riservato'}</span>)}
      {!Object.values(battle.state.effects).length && <span className="text-xs text-slate-500">Nessun effetto attivo</span>}
    </div>
  </section>;
}

export function CombatantDetails({ combatant }: { combatant: Combatant }) {
  const member = combatant.pokemon;
  if (!member) return null;
  return <section className={tacticalPanel}>
    <h4 className={tacticTitle}><Shield size={16} /> {member.name} · Statistiche</h4>
    <div className="grid grid-cols-3 gap-1 text-xs sm:grid-cols-5">{Object.entries(member.stats ?? {}).filter(([key]) => ['str','dex','vit','spe','ins'].includes(key)).map(([key,value]) =>
      <div key={key} className="rounded-lg border border-slate-800 bg-slate-900 p-2 font-mono"><strong className="uppercase text-cyan-200">{key} {value}</strong>
        <div className="mt-1.5 flex flex-wrap gap-0.5">{Array.from({length: Math.max(6, Math.min(10, Number(value)))}, (_,index) => <i key={index}
          className={`size-1.5 rounded-full ${index < Number(value) ? 'bg-cyan-400 shadow-[0_0_6px_#22d3ee]' : 'bg-slate-700'}`} />)}</div></div>)}</div>
    <p className="flex flex-wrap gap-2 font-mono text-xs"><span><Heart size={12} className="inline" /> Dif {member.derived?.defense ?? '—'} / {member.derived?.specialDefense ?? '—'}</span>
      <span><Zap size={12} className="inline" /> Eva {member.derived?.evasion ?? '—'}</span><span>Contrasto {member.derived?.physicalClash ?? '—'} / {member.derived?.specialClash ?? '—'}</span></p>
    {member.heldItemName && <p className="text-xs text-slate-300">Strumento · {member.heldItemName}</p>}
    {!!member.abilities?.length && <details className="space-y-2">
      <summary className="cursor-pointer font-mono text-xs text-cyan-200">Abilità</summary>
      <PokemonAbilityList abilities={member.abilities} />
    </details>}
    {combatant.modifiers?.length ? <p className="text-xs text-amber-300">{combatant.modifiers.join(' · ')}</p> : null}
  </section>;
}

export function RollLine({ roll }: { roll: Roll }) {
  return <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-300">
    {roll.formula && <span>{roll.formula}</span>} <span className="font-mono text-cyan-200">{roll.pool}d6 · {roll.successes} successi
      {roll.automatic ? ` + ${roll.automatic} automatici` : ''}{roll.painPenalty ? ` − ${roll.painPenalty} dolore` : ''} · soglia {roll.difficulty}</span>
    {roll.faces.map((die,index) => <span key={index} className={`grid size-6 place-items-center rounded border font-mono ${die >= 4 ? 'border-emerald-500/40 bg-emerald-950 text-emerald-200' : 'border-slate-700 bg-slate-800'}`}>{die}</span>)}
    <span>{roll.mode === 'digital' ? 'Digitale' : roll.mode === 'physical' ? 'Dadi fisici' : 'Manuale'}</span>
    {roll.willReroll && <span className="text-cyan-300">Dado ritirato {roll.willReroll.from} → {roll.willReroll.to}</span>}
    {roll.willFate && <span className="text-cyan-300">Destino forzato</span>}
    {roll.chanceDie && <span className="text-amber-300">Chance Die</span>}
  </div>;
}

export function BattleLog({ battle }: { battle: Battle }) {
  return <section className={tacticalPanel}><h4 className={tacticTitle}><Binary size={16} /> Registro operativo</h4>
    <ol className="max-h-60 space-y-1 overflow-auto">{battle.events.filter((event) => event.kind !== 'settings' && event.kind !== 'participant').slice().reverse().map((event,index) =>
      <li key={index} className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-xs">
        <strong><Swords size={11} className="mr-1 inline text-rose-300" /> R{event.round} · {event.label}</strong>
        {event.decision && <span className="ml-1 text-slate-400">· {{confirm:'risolta',cancel:'annullata',fail:'fallita'}[event.decision]}</span>}
        {event.note && <p className="break-words text-slate-300">{event.note}</p>}
        {event.roll && <RollLine roll={event.roll} />}
        {Boolean(event.details?.damageRoll) && <RollLine roll={event.details?.damageRoll as Roll} />}
        {event.details && 'effect' in event.details && <p>Efficacia · {event.details.effect === null ? 'immune' : String(event.details.effect)}</p>}
        {event.applied && <p>PS {event.applied.before} → {event.applied.after}</p>}
        {event.will && <p className="font-mono text-cyan-200">Volontà {event.will.before} → {event.will.after}
          {event.will.after === 0 && <span className="text-amber-200"> · Svenimento a fine scena</span>}</p>}
      </li>)}</ol>
  </section>;
}
