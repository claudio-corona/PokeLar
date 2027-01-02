import { HeldEquipmentDetails } from '../ItemEffects';
import { PokeballIcon } from '../PokeballIcon';
import type { ReactNode } from 'react';
import { Binary, CloudSun, Crosshair, Heart, RadioTower, Shield, Swords, Zap } from 'lucide-react';
import { POKEMON_TYPE_CONFIG, translatePokemonTypeToItalian } from '../../data/encyclopediaData';
import { getPokemonSpriteUrl } from '../../utils/pokemonHelpers';
import { silphPanel } from '../silphTheme';
import { PokemonAbilityList } from '../AbilityDetails';
import { CombatDamageBreakdown } from './CombatDamageBreakdown';
import { conditionPenaltyText, type DamageDetails } from './combatLogView';
import { type Battle, type BattleCondition, type Combatant, type Roll, statuses } from './battleModel';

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
    <div className="flex justify-between font-mono text-[10px]"><span className={will ? 'text-purple-300' : 'text-rose-300'}>{label}</span><span>{value}/{total}</span></div>
    <div className="h-1.5 overflow-hidden rounded-full border border-slate-800 bg-slate-950"><div style={{ width: `${percent}%` }}
      className={`h-full rounded-full transition-all ${will ? 'bg-purple-500' : percent > 50 ? 'bg-emerald-500' : percent > 20 ? 'bg-amber-500' : 'bg-rose-500'}`} /></div>
  </div>;
}

export function CombatantCard({ combatant, battle, selected, master, onSelect, quickControls, targeted=false, inspected=false, compact=false }: {
  combatant: Combatant; battle: Battle; selected: boolean; master?: boolean; onSelect: () => void; quickControls?: ReactNode; targeted?:boolean; inspected?:boolean; compact?:boolean;
}) {
  const p = combatant.pokemon;
  const photo = p ? getPokemonSpriteUrl(p.dexNumber, p.species, p.spriteUrl) : combatant.photo || (combatant.spriteSpecies ? getPokemonSpriteUrl(undefined,combatant.spriteSpecies) : undefined);
  const active = combatant.key === battle.state.activeKey;
  const count = combatant.roundActions ?? battle.events.filter(event=>event.round===battle.state.round&&event.kind==='resolve'&&event.decision!=='cancel').reduce((total,event)=>total+(event.actionCharges!==undefined
    ?event.actionCharges.filter(charge=>charge.key===combatant.key).reduce((sum,charge)=>sum+charge.cost,0)
    :event.countsAction&&(event.actionKey??event.key)===combatant.key?(event.actionCost??1):0),0);
  const name = (master || combatant.own ? combatant.name : combatant.publicName) || 'Soggetto non identificato';
  return <article className={`${compact?'space-y-1.5 p-2':'space-y-2 p-2.5'} rounded-xl border text-left ${selected&&compact?'ring-1 ring-cyan-400':''} ${active ? 'border-amber-500/60 bg-amber-950/15' : selected ? 'border-cyan-400/60 bg-cyan-950/30' : 'border-transparent'}`}>
    <button type="button" aria-pressed={selected} onClick={onSelect} className="flex w-full items-center gap-2 rounded-lg text-left hover:bg-cyan-950/40">
      <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-slate-800 bg-slate-950">
        {photo ? <img src={photo} alt="" className="size-9 object-contain" onError={(event) => {
          if (!event.currentTarget.src.endsWith('/Silph.png')) event.currentTarget.src = '/Silph.png';
        }} /> : <Crosshair size={18} className="text-slate-500" />}
      </span>
      <span className="min-w-0 flex-1">
        <strong className="block break-words font-display text-sm">{name}<PokeballIcon pokemon={p} /></strong>
        <span className="block text-xs text-slate-400">{p?.species ? [p.species, combatant.owner].filter(Boolean).join(' · ') : combatant.appearance || combatant.owner || combatant.team}</span>
      </span>
      {active && <span className="rounded bg-amber-950 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">IN TURNO</span>}
      {!combatant.active && <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px]">{compact&&(p?.hpCurrent??combatant.hp?.current??1)<=0?'KO':'RISERVA'}</span>}
    </button>
    {compact&&<div className="flex flex-wrap gap-1 text-[10px] font-mono">{selected&&<span className="text-cyan-200">ATTORE</span>}{targeted&&<span className="text-rose-300">BERSAGLIO</span>}{inspected&&<span className="text-indigo-300">ISPEZIONE</span>}{(p?.hpCurrent??combatant.hp?.current??1)<=0&&<span className="text-rose-300">KO</span>}{combatant.manualOutOfRange&&<span className="text-amber-300">FUORI PORTATA</span>}</div>}
    {(master||combatant.own)&&combatant.active&&!combatant.isPokemon&&!combatant.pokemonId&&<p className="text-xs text-cyan-200">{combatant.coverRef?'Al riparo · '+combatant.coverRef:combatant.inArena?'Mischia'+(combatant.coverTurnDeferred?' · turno dal prossimo round':''):'Area Allenatori · senza turno ordinario'}{combatant.coverLocated&&(' · riparo individuato: '+combatant.coverLocated)}{combatant.pendingArena!==undefined&&(' · prossimo round: '+(combatant.pendingArena?'mischia':'area protetta'))}</p>}
    {p && <div className="grid grid-cols-2 gap-3"><VitalBar label="PS" value={p.hpCurrent ?? 0} total={p.hpMax ?? 0} />
      <VitalBar label="VOL" value={p.willCurrent ?? 0} total={p.willMax ?? 0} will /></div>}
    {!p && (combatant.hp || combatant.will) && <div className="grid grid-cols-2 gap-3">
      {combatant.hp && <VitalBar label="PS" value={combatant.hp.current} total={combatant.hp.max} />}
      {combatant.will && <VitalBar label="VOL" value={combatant.will.current} total={combatant.will.max} will />}
    </div>}
    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-slate-400">
      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-cyan-200">INI {combatant.initiative ?? '—'}</span>
      {p?.types?.split(/[/|,]/).filter(Boolean).map((type) => <TypeBadge key={type} type={type.trim()} />)}
      {p && <><span>{p.rank}</span>{p.hpCurrent===0 ? <span className="font-bold text-rose-300">K.O.</span> : <>
        <span className={p.statusCondition !== 'Sano' ? 'text-amber-300' : ''}>{p.statusCondition}</span>
        <span>{(combatant.readyRound??0)>battle.state.round ? 'Agisce dal round '+combatant.readyRound :
          combatant.finishedRound?'Azioni terminate':<>Azioni {count}/{battle.state.combatRules?.actionLimit??5}</>}</span>
      </>}</>}
      {compact&&!p&&combatant.own&&<span>{combatant.finishedRound?'Azioni terminate':<>Azioni {count}/{battle.state.combatRules?.actionLimit??5}</>}</span>}
    </div>
    {combatant.heldEquipment && (compact?<details className="text-xs"><summary className="cursor-pointer text-cyan-200">Strumento tenuto</summary><HeldEquipmentDetails equipment={combatant.heldEquipment} compact /></details>:<HeldEquipmentDetails equipment={combatant.heldEquipment} compact />)}
    {quickControls}
    {p && <details className="group border-t border-slate-800 pt-2">
      <summary className="cursor-pointer font-mono text-xs text-cyan-200">Scheda Pokémon</summary>
      <div className="mt-2"><CombatantDetails combatant={combatant} /></div>
    </details>}
  </article>;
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
    <h4 className={tacticTitle}><Shield size={16} /> {member.name}<PokeballIcon pokemon={member} /> · Statistiche</h4>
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
    {Boolean(combatant.conditions?.length) && <div className="flex flex-wrap gap-1">
      {combatant.conditions?.map((condition) => <ConditionBadge key={condition.id} condition={condition} />)}
    </div>}
    {combatant.temporaryEffects?.length ? <p className="text-xs text-cyan-300">{combatant.temporaryEffects.join(' · ')}</p> : null}
    {combatant.modifiers?.length ? <p className="text-xs text-amber-300">{combatant.modifiers.join(' · ')}</p> : null}
  </section>;
}

export function ConditionBadge({ condition }: { condition: BattleCondition }) {
  const tone = condition.category === 'aggravante' ? 'text-rose-300 border-rose-800' :
    condition.category === 'volatile' ? 'text-amber-300 border-amber-800' : 'text-cyan-300 border-cyan-800';
  return <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs ${tone}`}
    title={`${condition.category} · ${condition.origin}`}>
    <Crosshair size={12} /> {condition.label}
  </span>;
}

export function MegaBattleCommand({entry, busy, master, run}: {
  entry: Combatant; busy: boolean; master?: boolean; run: () => void;
}) {
  if (!entry.megaRequirements && !entry.megaReady) return null;
  const label = master ? 'Megaevolvi · 1 Volontà' : entry.megaRequested ? 'Megaevoluzione richiesta' : 'Richiedi Megaevoluzione';
  return <div className="space-y-1">
    <button className={tacticalButton} type="button" disabled={busy || !entry.megaReady || !master && entry.megaRequested} onClick={run}>{label}</button>
    {master && entry.megaRequested && <p className="text-xs text-cyan-200">Richiesta del giocatore</p>}
    {entry.megaRequirements?.length ? <ul className="space-y-0.5 text-xs text-amber-200">
      {entry.megaRequirements.map(reason=><li key={reason}>{reason}</li>)}
    </ul> : entry.megaReady && <p className="text-xs text-cyan-200">{entry.megaReady}</p>}
  </div>;
}

export function RollLine({ roll }: { roll: Roll }) {
  return <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-300">
    {roll.formula && <span>{roll.formula}</span>}
    {roll.heldBonusSource && <span className="text-cyan-300">Strumento · {roll.heldBonusSource}</span>}
    <span className="font-mono text-cyan-200">{roll.pool}d6 · {roll.successes} successi iniziali</span>
    {Boolean(roll.automatic) && <span>Bonus · +{roll.automatic} successi automatici</span>}
    {Boolean(roll.painPenalty) && <span className="text-amber-300">Dolore −{roll.painPenalty}</span>}
    {Boolean(roll.visibilityPenalty) && <span className="text-amber-300">Visibilità −{roll.visibilityPenalty}</span>}
    {roll.faces.map((die,index) => <span key={index} className={`grid size-6 place-items-center rounded border font-mono ${die >= 4 ? 'border-emerald-500/40 bg-emerald-950 text-emerald-200' : 'border-slate-700 bg-slate-800'}`}>{die}</span>)}
    <span>{roll.damageRule==='lucky' && 'Danno Lucky · '}{roll.damageRule && roll.damageRule!=='lucky' ? (roll.damageRule==='maximum'?'Danni Massimi · senza tiro':'Danni Medi · senza tiro') : roll.mode === 'digital' ? 'Digitale' : roll.mode === 'physical' ? 'Dadi fisici' : 'Manuale'}</span>
    {roll.willReroll && <span className="text-cyan-300">Dado ritirato {roll.willReroll.from} → {roll.willReroll.to}</span>}
    {roll.willFate && <span className="text-cyan-300">Destino forzato</span>}
    {Boolean(roll.accuracyPenalty) && <span className="text-amber-300">Bassa precisione −{roll.accuracyPenalty} successi</span>}
    {Boolean(roll.accuracyModifier) && <span className="text-cyan-300">Precisione {roll.accuracyModifier! > 0 ? '+' : ''}{roll.accuracyModifier} successi</span>}
    {conditionPenaltyText(roll) && <span className="text-amber-300">{conditionPenaltyText(roll)}</span>}
    {roll.effectiveSuccesses != null && <strong className="text-cyan-200">{roll.effectiveSuccesses} successi effettivi</strong>}
    <span>Difficoltà {roll.difficulty}</span>
    {roll.passed != null && <strong className={roll.passed ? 'text-emerald-300' : 'text-rose-300'}>{roll.passed ? 'Riuscito' : 'Fallito'}</strong>}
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
        {!event.roll && Boolean(event.details?.damageRoll) && <RollLine roll={event.details?.damageRoll as Roll} />}
        {event.details && <CombatDamageBreakdown details={event.details as DamageDetails} />}
        {Boolean(event.details?.sealRoll) && <RollLine roll={event.details?.sealRoll as Roll} />}
        {Array.isArray(event.details?.roundEffects) && event.details.roundEffects.map((entry) => <p key={entry.key}>
          {entry.name} · PS {entry.applied.before} → {entry.applied.after}
        </p>)}
        {Array.isArray(event.details?.exhausted) && <p>Svenimento per Volontà esaurita · {event.details.exhausted.join(', ')}</p>}
        {event.details?.additionalStatus != null && typeof event.details.additionalStatus === 'object' && 'condition' in event.details.additionalStatus &&
          <p>Effetto · {String(event.details.additionalStatus.condition)}
            {'opportunity' in event.details.additionalStatus && Array.isArray(event.details.additionalStatus.opportunity) && event.details.additionalStatus.opportunity.length > 0 &&
              ` · Dadi Opportunità ${event.details.additionalStatus.opportunity.join(', ')}`}
            {'applied' in event.details.additionalStatus && (event.details.additionalStatus.applied ? ' · applicato' : ' · fallito')}
          </p>}
        {Array.isArray(event.details?.addedEffects) && event.details.addedEffects.map((group,index) => <div key={index}>
          {Array.isArray(group.opportunity) && group.opportunity.length > 0 &&
            <p>Dadi Opportunità · {group.opportunity.join(', ')}</p>}
          {Array.isArray(group.effects) && group.effects.map((effect: string | {condition?:string; applied?:boolean; recipient?:string; trait?:string; amount?:number}, effectIndex:number) =>
            <p key={effectIndex}>{typeof effect === 'string' ? effect :
              'condition' in effect ? `${effect.condition} · ${effect.applied ? 'applicato' : 'fallito'}` :
              `${effect.recipient} · ${effect.trait} ${Number(effect.amount).toLocaleString('it-IT',{signDisplay:'always'})}`}</p>)}
        </div>)}
        {event.details?.statChange != null && typeof event.details.statChange === 'object' && 'trait' in event.details.statChange &&
          <p>{String(event.details.statChange.trait)} · {'amount' in event.details.statChange ? Number(event.details.statChange.amount).toLocaleString('it-IT', { signDisplay: 'always' }) : ''}</p>}
        {['moveEffect','ability','abilityImmunity','shield'].map((key) => typeof event.details?.[key] === 'string' &&
          <p key={key} className="text-cyan-200">{String(event.details[key])}</p>)}
        {Array.isArray(event.details?.effectMessages) && event.details.effectMessages.map((message,index) => <p key={index}>{String(message)}</p>)}
        {event.hpChanges?.map((change,i)=><p key={i} className="font-mono text-cyan-200">
          {change.name} · PS {change.before} → {change.after}{change.after===0 && ' · K.O.'}
        </p>)}
        {event.applied && <p>PS {event.applied.before} → {event.applied.after}</p>}
        {event.will && <p className="font-mono text-cyan-200">Volontà {event.will.before} → {event.will.after}
          {event.will.after === 0 && <span className="text-amber-200"> · Svenimento a fine scena</span>}</p>}
      </li>)}</ol>
  </section>;
}


type BattleRun=(action:string,data:Record<string,unknown>)=>Promise<unknown>;

export function FinishActions({battle,entry,run,busy}:{battle:Battle;entry:Combatant;run:BattleRun;busy:boolean}){
  if(!battle.state.combatRules?.autoPass||battle.status!=='active'||!entry.active||entry.finishedRound||
    (entry.roundActions??0)>=battle.state.combatRules.actionLimit)return null;
  return <button type="button" className={tacticalButton} disabled={busy} onClick={()=>{
    if(window.confirm(`${entry.name} rinuncia alle azioni residue e alle reazioni che costano azioni fino al prossimo round. La scelta è definitiva. Continuare?`))
      void run('finish_actions',{key:entry.key,round:battle.state.round});
  }}>Termina azioni del round</button>;
}

export function FateDecisions({battle,run,busy,master=false}:{battle:Battle;run:BattleRun;busy:boolean;master?:boolean}){
  return <>{Object.values(battle.state.pending).map(p=>{
    const actor=battle.state.participants.find(m=>m.key===p.key);
    if(!p.askFate||!actor||!p.roll)return null;
    return <section key={p.id} className={tacticalPanel}>
      <h3 className={tacticTitle}>{actor.name} · {p.label}</h3>
      <RollLine roll={p.roll}/>
      {p.fateOutcome && <p className="text-sm text-cyan-200">Con +1 successo · {p.fateOutcome}</p>}
      {master&&actor.isPlayer?<p className="text-xs">In attesa della scelta del giocatore sulla Volontà.</p>:<div className="flex flex-wrap gap-2">
        <button type="button" className={tacticalButton} disabled={busy} onClick={()=>void run('push_fate',{pendingId:p.id})}>Forza il destino · +1 successo · 1 PV</button>
        <button type="button" className={tacticalButton} disabled={busy} onClick={()=>void run('decline_fate',{pendingId:p.id})}>Prosegui senza Volontà</button>
      </div>}
    </section>;
  })}</>;
}
