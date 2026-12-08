import { MegaBattleCommand } from './BattleView';
import { PokeballIcon } from '../PokeballIcon';
import {BattleAbilitySelection} from './BattleAbilitySelection';
import { useEffect, useRef, useState } from 'react';
import { Plus, Shield, Swords } from 'lucide-react';
import { BattleActions, isRollReady, RollEditor } from './BattleActions';
import { BattleField, BattleHeaderCard, BattleLog, tacticalButton, tacticalPanel, tacticTitle } from './BattleView';
import { emptyRoll, sendBattle, type Battle, type IncomingAttack, type Roll } from './battleModel';
import { masterField } from '../MasterRecordFields';
import { BattleBoard, BattleDialog, BattleTabs } from './BattleBoard';
import { getPokemonSpriteUrl } from '../../utils/pokemonHelpers';

export function BattlePlayer({ battle, installed, onModule, suspended }: { battle: Battle; installed: string[]; suspended?: boolean; onModule: (module: string, target?: string) => void }) {
  const [tab,setTab] = useState<'Squadra' | 'Campo' | 'Registro'>('Squadra');
  const [panel,setPanel] = useState<'action' | 'module' | 'incoming'>();
  const [incomingAttack,setIncomingAttack] = useState<IncomingAttack>();
  const announced = useRef(new Set<string>());
  const [actionKind,setActionKind] = useState<string>();
  const [selection,setSelection] = useState('');
  const [target,setTarget] = useState('');
  const [module,setModule] = useState('');
  const [roll,setRoll] = useState<Roll>(emptyRoll);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const running = useRef(false);
  const request = useRef<{ payload: string; id: string } | null>(null);
  const selected = battle.state.participants.find((entry) => entry.key === selection && entry.own && entry.active) ??
    battle.state.participants.find((entry) => entry.own && entry.active);
  const incoming = battle.state.reactable?.find((attack) => attack.targetKey);
  const openIncoming = (attack: IncomingAttack) => {
    if (!attack.targetKey) return;
    setIncomingAttack(attack);
    setSelection(attack.targetKey);
    setPanel('incoming');
  };
  useEffect(() => {
    if (suspended || panel || !incoming?.targetKey || battle.status !== 'active') return;
    const id = `${incoming.id}:${incoming.targetKey}`;
    if (announced.current.has(id)) return;
    announced.current.add(id);
    openIncoming(incoming);
  }, [panel,incoming,battle.status,suspended]);
  const available = installed.filter((id) => battle.state.moduleRules[id] !== 'blocked');
  const mode = battle.state.moduleRules[module] ?? 'approval';
  const execute = async (action: string, body: Record<string, unknown>) => {
    if (running.current) return false;
    running.current = true; setBusy(true); setError(''); setMessage('');
    try {
      const payload = JSON.stringify([battle.id,action,body]);
      if (request.current?.payload !== payload) request.current={payload,id:crypto.randomUUID()};
      await sendBattle(battle.id,action,body,request.current.id);
      request.current=null;
      setMessage('Azione registrata.');
      return true;
    } catch (reason) { setError(String(reason)); return false; }
    finally { running.current=false; setBusy(false); }
  };
  return <div className="space-y-3 text-left">
    <BattleHeaderCard battle={battle} />
    <BattleAbilitySelection battle={battle} busy={busy || Boolean(suspended)} execute={execute}/>
    {battle.status==='paused' && <p className="rounded-xl border border-amber-500/30 bg-amber-950/40 p-3 text-sm">In pausa. Attendi che il Master riprenda il combattimento.</p>}
    {battle.status === 'active' && <div className="flex flex-wrap gap-2 rounded-xl border border-slate-800 bg-slate-900/65 p-2">
      {incoming && <button className={`${tacticalButton} border-amber-600/50 text-amber-200`} type="button" disabled={!selected}
        onClick={() => openIncoming(incoming)}><Shield size={15} /> Risposte e reazioni</button>}
    </div>}
    <div className="grid items-start gap-3 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="order-2 space-y-2 lg:order-none">
        <BattleTabs label="Pannello tattico" values={['Squadra','Campo','Registro']} current={tab} onChange={setTab} />
        {tab === 'Squadra' && <BattleRoster battle={battle} busy={busy} onDeploy={async (pokemonId) => {
          if (await execute('submit',{kind:'deploy',pokemonId})) setMessage('Richiesta di ingresso inviata al Master.');
        }} />}
        {tab === 'Campo' && <BattleField battle={battle} />}
        {tab === 'Registro' && <BattleLog battle={battle} />}
      </aside>
      <div className="order-1 min-w-0 space-y-3 lg:order-none">
        <BattleBoard battle={battle} selected={selected?.key} target={target} onSelect={(entry) => entry.own && entry.active ? setSelection(entry.key) : setTarget(entry.key)}
          quickControls={(entry) => entry.own && battle.status!=='ended' && <div className="flex flex-wrap gap-1">
            {entry.active && ['draft','active'].includes(battle.status) && <button className={tacticalButton} type="button" onClick={() => {
              setSelection(entry.key); setIncomingAttack(undefined); setActionKind(undefined); setPanel('action');
            }}><Swords size={14} /> {battle.status==='draft' ? 'Manovre' : entry.pokemon ? 'Mosse e azioni' : 'Azioni allenatore'}</button>}
            <MegaBattleCommand entry={entry} busy={busy || Boolean(suspended)}
              run={() => void execute('request_mega',{key:entry.key})} />
            {entry.megaForm && <span className="self-center text-xs text-cyan-200">{entry.megaForm}</span>}
            {entry.active && ['draft','active'].includes(battle.status) && !entry.pokemon && <button className={tacticalButton} type="button" onClick={() => {
              setSelection(entry.key); setIncomingAttack(undefined); setActionKind('skill'); setPanel('action');
            }}>Skill</button>}
          </div>} />
        {!!Object.values(battle.state.pending).length && <section className={tacticalPanel}>
          <h2 className={tacticTitle}>Richieste inviate</h2>
          <ul className="space-y-1 text-sm text-slate-300">{Object.values(battle.state.pending).map((action) => <li key={action.id}>{action.label}</li>)}</ul>
        </section>}
      </div>
    </div>
    {panel && selected && ['draft','active'].includes(battle.status) && <BattleDialog title={panel === 'incoming' || panel === 'action' && incomingAttack ? 'Attacco in arrivo'
      : panel === 'module' ? 'Moduli Silph' : `Azioni · ${selected.name}`}
      onClose={() => setPanel(undefined)}>
      {incomingAttack && (panel === 'incoming' || panel === 'action') &&
        <div className={tacticalPanel}>
          <p className={tacticTitle}><Shield size={16} /> {incomingAttack.label}</p>
          <p className="text-sm">{incomingAttack.attacker} → {selected.name}</p>
          {incomingAttack.accuracy != null && <p className="font-mono text-sm text-amber-200">Precisione avversaria · {incomingAttack.accuracy} successi</p>}
        </div>}
      {incomingAttack && (panel === 'incoming' || panel === 'action') && <div className="flex flex-wrap gap-2">
        <button className={tacticalButton} type="button" disabled={busy} onClick={async () => {
          if (await execute('submit',{key:selected.key,kind:'noDefense',reactionTo:incomingAttack.id})) {
            setIncomingAttack(undefined); setPanel(undefined);
          }
        }}>Non reagire</button>
      </div>}
      {(panel === 'action' || panel === 'incoming') && <BattleActions
        key={`${selected.key}:${incomingAttack?.id ?? actionKind ?? ''}`} battle={battle} combatant={selected}
        initialKind={incomingAttack ? incomingAttack.options?.[0] ?? (selected.pokemon ? 'react' : '') : actionKind}
        initialTarget={incomingAttack ? undefined : target} initialReaction={incomingAttack?.id}
        defenseOptions={incomingAttack?.options} onModules={available.length ? () => setPanel('module') : undefined}
        execute={async (action, data) => {
          const ok = await execute(action,data);
          if (ok && incomingAttack && action === 'submit') { setIncomingAttack(undefined); setPanel(undefined); }
          return ok;
        }} busy={busy} />}
      {panel === 'module' && <div className="space-y-3">
          <div className={tacticalPanel}>
            <label className="block text-xs">Modulo equipaggiato<select className={masterField} value={module} onChange={(e) => setModule(e.target.value)}>
              <option value="">Seleziona modulo</option>{available.map((id) => <option key={id}>{id}</option>)}</select></label>
            {module==='DEX' && <label className="block text-xs">Bersaglio scansione<select className={masterField} value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Soggetto sul campo</option>{battle.state.participants.filter((entry) => entry.active && entry.isPokemon).map((entry) =>
                <option key={entry.key} value={entry.key}>{entry.own ? entry.name : entry.publicName}</option>)}</select></label>}
            {mode==='check' && <RollEditor roll={roll} onChange={setRoll} willReroll={selected.will?.roundMode === 'reroll'} allowWill={Boolean(selected.will)} />}
            {module && <button className={tacticalButton} type="button"
              disabled={busy || (module==='DEX' && !target) || (mode==='check' && !isRollReady(roll, selected.will?.roundMode === 'reroll'))} onClick={async () => {
                const granted = module==='DEX'?battle.state.dexGrantedTargets?.includes(target):battle.state.moduleGrants?.includes(module);
                if (granted) { setPanel(undefined); onModule(module,target); return; }
                if (await execute('submit',{key:selected.key,kind:'module',module,targets:target ? [target] : [],roll:mode==='check' ? roll : undefined})) {
                  if (mode==='free' || (mode==='action'&&module!=='DEX')) { setPanel(undefined); onModule(module,target); }
                  else setMessage('Richiesta inviata. Attendi l’autorizzazione del Master.');
                }
              }}>{((module==='DEX'?battle.state.dexGrantedTargets?.includes(target):battle.state.moduleGrants?.includes(module)) || mode==='free' || (mode==='action'&&module!=='DEX')) ? 'Apri modulo' : 'Chiedi autorizzazione'}</button>}
          </div>
      </div>}
      {error && <p role="alert" className="rounded bg-rose-950 p-2 text-sm text-rose-200">{error}</p>}
      {message && <p role="status" className="text-sm text-emerald-300">{message}</p>}
    </BattleDialog>}
    {!panel && error && <p role="alert" className="rounded bg-rose-950 p-2 text-sm text-rose-200">{error}</p>}
    {!panel && message && <p role="status" className="text-sm text-emerald-300">{message}</p>}
  </div>;
}

function BattleRoster({ battle, busy, onDeploy }: { battle: Battle; busy: boolean; onDeploy: (pokemonId: number) => void }) {
  const trainer=battle.state.participants.find(p=>p.own&&p.active&&!p.pokemonId&&!p.isPokemon);
  const quote=trainer?.actionPreviews?.deploy;
  const currentQuote=quote?.revision===battle.revision?quote:undefined;
  const deployCost=currentQuote?.available?(currentQuote.actionCharges.reduce((n,c)=>n+c.cost,0)||0):null;
  const fielded = new Set(battle.state.participants.filter((entry) => entry.own && entry.active).map((entry) => entry.pokemonId));
  const requested = new Set(Object.values(battle.state.pending).map((action) => action.deployPokemonId));
  return <section className={tacticalPanel} aria-label="La tua squadra Pokémon">
    <h4 className={tacticTitle}><Plus size={16} /> La tua squadra Pokémon</h4>
    <p className="text-xs text-slate-300">Schieramento: {currentQuote?(currentQuote.available?(deployCost===0?'gratuito':deployCost+' azione Allenatore'):currentQuote.reasonLabel):'costo da verificare'}. Il nuovo Pokémon agisce dal prossimo round.</p>
    <ul className="grid max-h-64 gap-1.5 overflow-y-auto">
      {(battle.state.roster ?? []).map((member) => {
        const inField = fielded.has(member.dbId);
        const waiting = requested.has(member.dbId);
        const available = !inField && !waiting && member.hpCurrent > 0;
        return <li key={member.dbId} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/80 p-2">
          <img src={getPokemonSpriteUrl(member.dexNumber, member.species, member.spriteUrl)} alt=""
            className="size-10 shrink-0 rounded-lg border border-slate-800 bg-slate-950 object-contain" />
          <div className="min-w-0 flex-1">
            <strong className="block break-words text-sm">{member.name}<PokeballIcon pokemon={member} /></strong>
            <p className="font-mono text-[10px] text-slate-400">{member.isReserve ? 'Riserva' : 'Squadra'} · PS {member.hpCurrent}/{member.hpMax}</p>
          </div>
          {available ? <button type="button" className={`${tacticalButton} ml-auto`} disabled={busy || battle.status !== 'active'||currentQuote?.available===false}
            aria-label={`Metti in campo ${member.name}`} onClick={() => onDeploy(member.dbId)}><Plus size={14} /> Metti in campo</button>
            : <span className={`ml-auto rounded border px-1.5 py-0.5 font-mono text-[10px] ${inField
              ? 'border-emerald-500/30 bg-emerald-950 text-emerald-200' : 'border-amber-500/30 bg-amber-950 text-amber-200'}`}>
              {inField ? 'In campo' : waiting ? 'In attesa del Master' : 'KO'}
            </span>}
        </li>;
      })}
    </ul>
    {!battle.state.roster?.length && <p className="text-xs text-slate-400">Nessun Pokémon in squadra.</p>}
  </section>;
}
