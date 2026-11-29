import { useRef, useState } from 'react';
import { Crosshair, Plus, RadioTower } from 'lucide-react';
import { BattleActions, isRollReady, RollEditor } from './BattleActions';
import { BattleField, BattleHeaderCard, BattleLog, CombatantCard, CombatantDetails, tacticalButton, tacticalPanel, tacticTitle } from './BattleView';
import { emptyRoll, sendBattle, type Battle, type Roll } from './battleModel';
import { masterField } from '../MasterRecordFields';
import { getPokemonSpriteUrl } from '../../utils/pokemonHelpers';

export function BattlePlayer({ battle, installed, onModule }: { battle: Battle; installed: string[]; onModule: (module: string, target?: string) => void }) {
  const [tab,setTab] = useState<'Campo' | 'Azioni' | 'Registro'>('Campo');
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
  const teams = [...new Set(battle.state.participants.map((entry) => entry.team))];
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
  return <div className="@container space-y-3 text-left">
    <BattleHeaderCard battle={battle} />
    <nav className="flex flex-wrap gap-2 @min-[680px]:hidden" aria-label="Schermate combattimento">
      {(['Campo','Azioni','Registro'] as const).map((view) => <button key={view} type="button" className={`${tacticalButton} aria-pressed:border-cyan-300 aria-pressed:bg-cyan-900`}
        aria-pressed={tab===view} onClick={() => setTab(view)}>{view}</button>)}
    </nav>
    <div className={`${tab==='Campo' ? '' : 'hidden'} @min-[680px]:block`}><BattleField battle={battle} /></div>
    <div className="grid items-start gap-3 @min-[680px]:grid-cols-2">
      <section className={`${tacticalPanel} ${tab==='Campo' ? '' : 'hidden'} @min-[680px]:block`}><h4 className={tacticTitle}><Crosshair size={16} /> Schieramenti</h4>
        {teams.map((team) => <div key={team} className="space-y-1">
          <h5 className={`font-mono text-xs font-bold ${battle.state.participants.some((entry) => entry.team===team && entry.own) ? 'text-emerald-300' : 'text-violet-300'}`}>{team}</h5>
          <div className="grid gap-2 @min-[520px]:grid-cols-2">{battle.state.participants.filter((entry) => entry.team===team).map((entry) =>
            <CombatantCard key={entry.key} combatant={entry} battle={battle} selected={entry.key===selected?.key || entry.key===target}
              onSelect={() => entry.own && entry.active ? setSelection(entry.key) : setTarget(entry.key)} />)}</div>
        </div>)}
      </section>
      <div className={`min-w-0 space-y-3 ${tab==='Azioni' ? '' : 'hidden'} @min-[680px]:block`}>
        {battle.status==='paused' && <p className="rounded-xl border border-amber-500/30 bg-amber-950/40 p-3 text-sm">In pausa. Attendi che il Master riprenda il combattimento.</p>}
        <BattleRoster battle={battle} busy={busy} onDeploy={async (pokemonId) => {
          if (await execute('submit',{kind:'deploy',pokemonId})) setMessage('Richiesta di ingresso inviata al Master.');
        }} />
        {selected && <CombatantDetails combatant={selected} />}
        {selected && battle.status==='active' && <>
          <div className={tacticalPanel}><BattleActions key={selected.key} battle={battle} combatant={selected} execute={execute} busy={busy} /></div>
          <details className={tacticalPanel}><summary className="cursor-pointer font-mono text-xs text-cyan-200"><RadioTower size={16} className="mr-1 inline" /> Utilizza modulo</summary>
            <label className="block text-xs">Modulo equipaggiato<select className={masterField} value={module} onChange={(e) => setModule(e.target.value)}>
              <option value="">Seleziona modulo</option>{available.map((id) => <option key={id}>{id}</option>)}</select></label>
            {module==='DEX' && <label className="block text-xs">Bersaglio scansione<select className={masterField} value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Soggetto sul campo</option>{battle.state.participants.filter((entry) => entry.active && entry.isPokemon).map((entry) =>
                <option key={entry.key} value={entry.key}>{entry.own ? entry.name : entry.publicName}</option>)}</select></label>}
            {mode==='check' && <RollEditor roll={roll} onChange={setRoll} willReroll={selected.will?.roundMode === 'reroll'} allowWill={Boolean(selected.will)} />}
            {module && <button className={tacticalButton} type="button"
              disabled={busy || (module==='DEX' && !target) || (mode==='check' && !isRollReady(roll, selected.will?.roundMode === 'reroll'))} onClick={async () => {
                const granted = battle.state.moduleGrants?.includes(module);
                if (granted) { onModule(module,target); return; }
                if (await execute('submit',{key:selected.key,kind:'module',module,targets:target ? [target] : [],roll:mode==='check' ? roll : undefined})) {
                  if (mode==='free' || mode==='action') onModule(module,target);
                  else setMessage('Richiesta inviata. Attendi l’autorizzazione del Master.');
                }
              }}>{(battle.state.moduleGrants?.includes(module) || mode==='free' || mode==='action') ? 'Apri modulo' : 'Chiedi autorizzazione'}</button>}
          </details>
        </>}
        {error && <p role="alert" className="rounded bg-rose-950 p-2 text-sm text-rose-200">{error}</p>}
        {message && <p role="status" className="text-sm text-emerald-300">{message}</p>}
      </div>
    </div>
    <div className={`${tab==='Registro' ? '' : 'hidden'} @min-[680px]:block`}><BattleLog battle={battle} /></div>
  </div>;
}

function BattleRoster({ battle, busy, onDeploy }: { battle: Battle; busy: boolean; onDeploy: (pokemonId: number) => void }) {
  const fielded = new Set(battle.state.participants.filter((entry) => entry.own && entry.active).map((entry) => entry.pokemonId));
  const requested = new Set(Object.values(battle.state.pending).map((action) => action.deployPokemonId));
  return <section className={tacticalPanel} aria-label="La tua squadra Pokémon">
    <h4 className={tacticTitle}><Plus size={16} /> La tua squadra Pokémon</h4>
    <ul className="grid max-h-64 gap-1.5 overflow-y-auto">
      {(battle.state.roster ?? []).map((member) => {
        const inField = fielded.has(member.dbId);
        const waiting = requested.has(member.dbId);
        const available = !inField && !waiting && member.hpCurrent > 0;
        return <li key={member.dbId} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/80 p-2">
          <img src={getPokemonSpriteUrl(member.dexNumber, member.species, member.spriteUrl)} alt=""
            className="size-10 shrink-0 rounded-lg border border-slate-800 bg-slate-950 object-contain" />
          <div className="min-w-0 flex-1">
            <strong className="block break-words text-sm">{member.name}</strong>
            <p className="font-mono text-[10px] text-slate-400">{member.isReserve ? 'Riserva' : 'Squadra'} · PS {member.hpCurrent}/{member.hpMax}</p>
          </div>
          {available ? <button type="button" className={`${tacticalButton} ml-auto`} disabled={busy || battle.status !== 'active'}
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
