import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Crosshair, GripVertical } from 'lucide-react';
import { SilphDialogHeader } from '../SilphTransferDialog';
import { silphDialogSurface, silphRadioAction } from '../silphTheme';
import { CombatantCard, tacticalButton, tacticTitle } from './BattleView';
import {hasOrdinaryTurn,type Battle,type Combatant} from './battleModel';

export function battleParticipants(battle: Battle) {
  const direction = Object.values(battle.state.effects).some((effect) => effect.key === 'trick-room') ? -1 : 1;
  return battle.state.participants.slice().sort((a, b) =>
    Number(b.active) - Number(a.active) ||
    Number(hasOrdinaryTurn(b)) - Number(hasOrdinaryTurn(a)) ||
    (a.turnOrder ?? Infinity) - (b.turnOrder ?? Infinity) ||
    (b.abilityInitiative ?? 0) - (a.abilityInitiative ?? 0) ||
    Number(b.initiative != null) - Number(a.initiative != null) ||
    direction * ((b.initiative ?? -100) - (a.initiative ?? -100)) ||
    (b.initiativeBase ?? -100) - (a.initiativeBase ?? -100));
}

export function BattleBoard({ battle, selected, target, targets, inspected, onSelect, master = false, onReorder, busy, quickControls }: {
  battle: Battle;
  selected?: string;
  target?: string;
  targets?: readonly string[];
  inspected?: string;
  onSelect: (entry: Combatant) => void;
  master?: boolean;
  onReorder?: (keys: string[]) => void;
  busy?: boolean;
  quickControls?: (entry: Combatant) => ReactNode;
}) {
  const [dragged, setDragged] = useState('');
  const [destination, setDestination] = useState('');
  const participants = battleParticipants(battle);
  const marked=(key:string)=>key===target||!!targets?.includes(key);
  const activeKeys = participants.filter(hasOrdinaryTurn).map((entry) => entry.key);
  const move = (key: string, target: string) => {
    if (!onReorder || busy || key === target) return;
    const from = activeKeys.indexOf(key);
    const to = activeKeys.indexOf(target);
    if (from < 0 || to < 0) return;
    const order = activeKeys.slice();
    order.splice(to, 0, ...order.splice(from, 1));
    onReorder(order);
  };

  const renderEntry=(entry:Combatant)=>{
        const position = activeKeys.indexOf(entry.key);
        const name = (master || entry.own ? entry.name : entry.publicName) || 'Soggetto non identificato';
        const reorderable = Boolean(onReorder && hasOrdinaryTurn(entry));
        return <div key={entry.key} data-combatant={entry.key}
          className={`${master?'w-[min(86%,17.75rem)] shrink-0 snap-start':'min-w-0'} rounded-xl border bg-slate-900/50 ${destination === entry.key ? 'border-cyan-400' : !master&&marked(entry.key)?'border-rose-400/70':!master&&entry.key===inspected?'border-indigo-400/70':'border-slate-800'} ${dragged === entry.key ? 'opacity-50' : ''}`}
          onDragOver={(event) => {
            if (!hasOrdinaryTurn(entry) || !dragged || dragged === entry.key) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            setDestination(entry.key);
          }}
          onDrop={(event) => {
            if (!dragged || !hasOrdinaryTurn(entry)) return;
            event.preventDefault();
            move(dragged, entry.key);
            setDragged(''); setDestination('');
          }}>
          {reorderable && <div className="flex items-center justify-between gap-1 border-b border-slate-800 px-2 py-1.5 text-xs">
            <span draggable={!busy} className="inline-flex cursor-grab items-center gap-1 font-mono text-slate-400" title="Trascina per riordinare"
              onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', entry.key); setDragged(entry.key); }}
              onDragEnd={() => { setDragged(''); setDestination(''); }}><GripVertical size={15} /> {position + 1} · {entry.team}</span>
            <div className="flex gap-1">
              <button type="button" className={silphRadioAction} disabled={busy || position === 0} aria-label={`Anticipa ${name}`}
                onClick={() => move(entry.key, activeKeys[position - 1])}><ArrowLeft size={13} /></button>
              <button type="button" className={silphRadioAction} disabled={busy || position === activeKeys.length - 1} aria-label={`Posticipa ${name}`}
                onClick={() => move(entry.key, activeKeys[position + 1])}><ArrowRight size={13} /></button>
            </div>
          </div>}
          <CombatantCard combatant={entry} battle={battle} master={master} selected={entry.key === selected || (master && entry.key === target)} targeted={!master && marked(entry.key)} inspected={!master&&entry.key===inspected} compact={!master} onSelect={() => onSelect(entry)}
            quickControls={quickControls?.(entry)} />
        </div>;
  };
  // Group only the server-projected team and position; ownership is not a team.
  const teams=Array.from(participants.reduce((groups,entry)=>{const team=entry.team||'Team non noto';const group=groups.get(team)??[];group.push(entry);groups.set(team,group);return groups;},new Map<string,Combatant[]>()));
  const arena=(entry:Combatant)=>Boolean(entry.isPokemon||entry.pokemonId||entry.inArena===true);
  const zones:[string,(entry:Combatant)=>boolean][]=[
    ['Arena',entry=>entry.active&&arena(entry)],
    ['Area allenatori',entry=>entry.active&&!arena(entry)&&entry.inArena===false],
    ['Posizione non nota',entry=>entry.active&&!arena(entry)&&entry.inArena!==false],
    ['Riserva / fuori campo',entry=>!entry.active],
  ];
  return <section aria-label="Campo di battaglia" className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className={tacticTitle}><Crosshair size={16} /> Campo di battaglia</h2>
      <span className="font-mono text-xs text-slate-400">{participants.filter(entry=>entry.active).length} in campo · {activeKeys.length} turni</span>
    </div>
    {!participants.length && <p className="rounded-xl border border-dashed border-slate-700 p-5 text-sm text-slate-400">Nessun combattente sul campo.</p>}
    <div className={master ? 'flex snap-x items-start gap-3 overflow-x-auto overscroll-x-contain pb-3' : 'grid grid-cols-1 items-start gap-3 lg:grid-cols-2'} aria-label="Schede dei combattenti">
      {master?participants.map(renderEntry):teams.map(([team,entries])=><section key={team} className="min-w-0 space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
        <h3 className="font-mono text-xs font-bold uppercase text-cyan-300">{team}</h3>
        {zones.map(([label,match])=>{const members=entries.filter(match);return members.length>0&&<div key={label} className="space-y-2"><h4 className="font-mono text-[10px] uppercase tracking-wider text-slate-400">{label}</h4><div className="grid gap-2 xl:grid-cols-2">{members.map(renderEntry)}</div></div>;})}
      </section>)}

    </div>
  </section>;
}

export function BattleDialog({ title, onClose, children, open=true, player=false }: { title: string; onClose: () => void; children: ReactNode; open?:boolean; player?:boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if(open)dialog?.showModal();
    else dialog?.close();
    return () => dialog?.close();
  }, [open]);
  return <dialog ref={ref} aria-labelledby={titleId}
    onClick={player?event=>{if(event.target!==event.currentTarget)return;const rect=event.currentTarget.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)onClose();}:undefined}
    className={`${silphDialogSurface} m-auto max-h-[94dvh] w-[calc(100%_-_1rem)] max-w-3xl p-0 backdrop:bg-slate-950/80 backdrop:backdrop-blur-sm`}
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <SilphDialogHeader icon={Crosshair} title={title} titleId={titleId} onClose={onClose} />
    <div style={player?{scrollbarColor:"#334155 #020617",scrollbarWidth:"thin"}:undefined} className="max-h-[calc(94dvh-4rem)] space-y-3 overflow-y-auto p-3 sm:p-4">{children}</div>
  </dialog>;
}

export function BattleTabs<T extends string>({ label, values, current, onChange }: {
  label: string; values: readonly T[]; current: T; onChange: (value: T) => void;
}) {
  return <nav aria-label={label} className="flex flex-wrap gap-1.5">
    {values.map((value) => <button type="button" key={value} aria-pressed={current === value} onClick={() => onChange(value)}
      className={`${tacticalButton} aria-pressed:border-cyan-400 aria-pressed:bg-cyan-900/65`}>{value}</button>)}
  </nav>;
}
