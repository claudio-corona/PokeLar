import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, Crosshair, Dices, Flag, Play, Plus, Shield, Swords, Trash2 } from 'lucide-react';
import { apiRequest } from '../../services/apiClient';
import { fetchAdminAllPokemon, fetchAdminLocations } from '../../services/cloudDbClient';
import type { AdminTrainerListRow } from '../../types/pokelar';
import { masterField } from '../MasterRecordFields';
import { explainPokeroleMoveDicePool } from '../../data/encyclopediaData';
import { getPokemonSpriteUrl } from '../../utils/pokemonHelpers';
import { BattleActions, isRollReady, RollEditor } from './BattleActions';
import { WillFateButton } from './BattleWill';
import { BattleField, BattleHeaderCard, BattleLog, CombatantCard, CombatantDetails, RollLine, tacticalButton, tacticalPanel, tacticTitle } from './BattleView';
import { battleEndpoint, emptyRoll, isSupportMove, sendBattle, statuses, type Battle, type BattleHeader, type Combatant, type Pending, type Roll } from './battleModel';

type Run = (action: string, data?: Record<string, unknown>) => Promise<boolean>;

export function BattleControl({ trainers }: { trainers: AdminTrainerListRow[] }) {
  const [battles,setBattles] = useState<BattleHeader[]>([]);
  const [battle,setBattle] = useState<Battle>();
  const [id,setId] = useState(0);
  const [name,setName] = useState('');
  const [selected,setSelected] = useState('');
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [busy,setBusy] = useState(false);
  const running = useRef(false);
  const lastRequest = useRef<{payload: string; id: string} | null>(null);

  const loadList = async () => setBattles((await apiRequest<{battles:BattleHeader[]}>('/api/battle')).battles);
  useEffect(() => { void loadList().catch((reason) => setError(reason.message)); }, []);
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try {
        const result = await apiRequest<{battle:Battle}>(battleEndpoint(id));
        if (!cancelled) setBattle((current) => !current || current.id !== id || result.battle.revision >= current.revision ? result.battle : current);
      } catch (reason) {
        if (!cancelled) setError(String(reason));
      }
      if (!cancelled) timer = setTimeout(refresh,4000);
    };
    void refresh();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [id]);

  const execute: Run = async (action, data = {}) => {
    if (running.current || !id) return false;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      const payload = JSON.stringify([id,action,data]);
      if (lastRequest.current?.payload !== payload) lastRequest.current = {payload,id:crypto.randomUUID()};
      await sendBattle(id,action,data,lastRequest.current.id);
      lastRequest.current = null;
      setBattle((await apiRequest<{battle:Battle}>(battleEndpoint(id))).battle);
      if (['settings','start','pause','resume','end'].includes(action)) await loadList();
      return true;
    } catch (reason) { setError(String(reason)); return false; }
    finally { setBusy(false); running.current = false; }
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || running.current) return;
    running.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const result = await apiRequest<{id:number}>('/api/battle',{method:'POST',body:{name}});
      setName(''); await loadList(); setId(result.id);
    } catch (reason) { setError(String(reason)); }
    finally { running.current=false; setBusy(false); }
  };
  const combatant = battle?.state.participants.find((entry) => entry.key === (selected || battle.state.activeKey));
  const changeId = (next: number) => { setBattle(undefined); setSelected(''); setId(next); setError(''); setNotice(''); };
  const remove = async () => {
    if (running.current || battle?.id !== id || battle.status !== 'ended') return;
    if (!window.confirm(`Eliminare definitivamente il combattimento «${battle.name}» e il suo registro?`)) return;
    running.current = true; setBusy(true); setError(''); setNotice('');
    try {
      await apiRequest(battleEndpoint(id), { method: 'DELETE' });
      changeId(0);
      setBattles((current) => current.filter((item) => item.id !== id));
      setNotice('Combattimento eliminato.');
    } catch (reason) { setError(String(reason)); }
    finally { running.current = false; setBusy(false); }
  };
  return <div className="space-y-3">
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="text-sm">Incontri<select className={masterField} value={id} disabled={busy} onChange={(e) => changeId(Number(e.target.value))}>
        <option value={0}>Seleziona combattimento</option>{battles.map((item) => <option key={item.id} value={item.id}>{item.name} · {statuses[item.status]}</option>)}
      </select></label>
      <form className="flex items-end gap-2" onSubmit={create}><label className="flex-1 text-sm">Nuovo incontro<input className={masterField} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></label>
        <button type="submit" className={tacticalButton} disabled={busy || !name.trim()}><Plus size={16} /> Crea</button></form>
    </div>
    {error && <p role="alert" className="rounded-lg border border-rose-600/40 bg-rose-950/40 p-2 text-sm text-rose-200">{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald-300">{notice}</p>}
    {battle?.id === id && <div key={battle.id} className="space-y-3">
      <BattleHeaderCard battle={battle} master />
      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.2fr)_minmax(0,1fr)]">
        <aside className="space-y-3">
          <BattleLifecycle battle={battle} busy={busy} run={execute} onRemove={remove} />
          <BattleField battle={battle} />
          {battle.status !== 'ended' && <><BattleSettings battle={battle} run={execute} busy={busy} /><FieldControls battle={battle} run={execute} busy={busy} /></>}
          <section className={tacticalPanel}><h4 className={tacticTitle}><Flag size={15} /> Iniziativa</h4>
            {battle.status === 'active' && <button type="button" className={tacticalButton}
              disabled={busy || Object.values(battle.state.pending).length > 0 || !battle.state.participants.some((entry) => entry.active)}
              onClick={async () => { if (await execute('advance_turn')) setSelected(''); }}>Turno successivo</button>}
            {battle.state.participants.filter((entry) => entry.active).slice().sort((a,b) => (b.initiative ?? -999)-(a.initiative ?? -999)).map((entry) =>
              <button key={entry.key} type="button" aria-pressed={entry.key === battle.state.activeKey} className={`${tacticalButton} w-full justify-between aria-pressed:border-amber-500/60 aria-pressed:bg-amber-950/40 aria-pressed:text-amber-200`} disabled={busy} onClick={() => {
                setSelected(entry.key);
                if (battle.status==='active') void execute('participant',{key:entry.key,focus:true});
              }}><span>{entry.name}{entry.key === battle.state.activeKey && ' · In turno'}</span><strong className="font-mono">{entry.initiative ?? '—'}</strong></button>)}
          </section>
        </aside>
        <div className="space-y-3">
          <section className={tacticalPanel}><h4 className={tacticTitle}><Crosshair size={16} /> Campo di battaglia</h4>
            {[...new Set(battle.state.participants.map((entry) => entry.team))].map((team) => <div key={team} className="space-y-1">
              <h5 className="font-mono text-xs font-bold text-violet-300">{team}</h5>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{battle.state.participants.filter((entry) => entry.team===team).map((entry) =>
                <CombatantCard key={entry.key} combatant={entry} master battle={battle} selected={selected===entry.key} onSelect={() => setSelected(entry.key)} />)}</div>
            </div>)}
            {battle.status !== 'ended' && <AddCombatant trainers={trainers} run={execute} busy={busy} />}
          </section>
          {combatant && <div key={combatant.key} className="space-y-2"><CombatantDetails combatant={combatant} />
            <ParticipantControls combatant={combatant} run={execute} busy={busy || battle.status==='ended'} />
            {battle.status==='active' && combatant.active && <div className={tacticalPanel}><BattleActions battle={battle} combatant={combatant} execute={execute} busy={busy} /></div>}
          </div>}
          {battle.status==='ended' && <section className={tacticalPanel}><h4 className={tacticTitle}>Riepilogo</h4>
            <p>{battle.state.outcome || 'Esito non specificato'} · Round {battle.state.round}</p>
            <p>{battle.events.filter((event) => event.decision==='confirm').length} azioni risolte · {battle.state.participants.filter((entry) => entry.pokemon?.hpCurrent===0).length} KO</p>
            {battle.state.notes && <p>{battle.state.notes}</p>}
            {battle.state.participants.filter((entry) => entry.pokemonId).map((entry) => <Award key={entry.key} combatant={entry} points={battle.state.awards?.[entry.key]} run={execute} busy={busy} />)}
          </section>}
        </div>
        <div className="space-y-3">
          <section className={tacticalPanel}><h4 className={tacticTitle}><Swords size={16} /> Azioni in attesa</h4>
            {!Object.values(battle.state.pending).length && <p className="text-xs text-slate-400">Nessuna richiesta.</p>}
            {Object.values(battle.state.pending).map((action) => <ResolveForm key={`${action.id}-${action.targets.join('-')}`} action={action} battle={battle} run={execute} busy={busy} />)}
            {['active','paused'].includes(battle.status) && <ResolveForm battle={battle} run={execute} busy={busy} />}
          </section>
          <BattleLog battle={battle} />
        </div>
      </div>
    </div>}
  </div>;
}

function BattleLifecycle({ battle, run, busy, onRemove }: { battle: Battle; run: Run; busy: boolean; onRemove: () => void }) {
  const [allow,setAllow] = useState(false);
  const [outcome,setOutcome] = useState('');
  const [endRound,setEndRound] = useState(false);
  const conditions = battle.state.participants.filter((entry) => entry.active && entry.pokemon?.statusCondition && entry.pokemon.statusCondition !== 'Sano');
  return <section className={tacticalPanel}>
    <h4 className={tacticTitle}><Shield size={16} /> Battle Control</h4>
    {battle.status === 'ended' && <button type="button" className={`${tacticalButton} border-rose-500/40 bg-rose-950/50 text-rose-200 hover:border-rose-400`}
      disabled={busy} onClick={onRemove}><Trash2 size={15} /> Elimina combattimento</button>}
    {battle.status==='draft' && <button className={tacticalButton} type="button" disabled={busy || !battle.state.participants.length} onClick={() => void run('start')}><Play size={15} /> Avvia combattimento</button>}
    {battle.status==='paused' && <button className={tacticalButton} type="button" disabled={busy} onClick={() => void run('resume')}>Riprendi</button>}
    {battle.status==='active' && <>
      <label className="flex gap-2 text-xs"><input type="checkbox" checked={allow} onChange={(e) => setAllow(e.target.checked)} /> Menu normale durante la pausa</label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={tacticalButton} disabled={busy} onClick={() => void run('pause',{allowNormal:allow})}>Pausa</button>
        <button type="button" className={tacticalButton} disabled={busy} onClick={() => setEndRound(!endRound)}>Fine round</button>
      </div>
      {endRound && <div className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-950/20 p-2 text-xs">
        <p>Controlla condizioni, danni periodici e cure prima di azzerare le azioni del round.</p>
        {conditions.map((entry) => <p key={entry.key}>{entry.name} · {entry.pokemon?.statusCondition}</p>)}
        {Object.values(battle.state.effects).filter((effect) => effect.rounds!=null).map((effect) => <p key={effect.key}>{effect.name} · {effect.rounds} → {(effect.rounds ?? 1)-1}</p>)}
        <button type="button" className={tacticalButton} disabled={busy || Object.values(battle.state.pending).length>0}
          onClick={async () => { if (await run('next')) setEndRound(false); }}>Conferma nuovo round</button>
      </div>}
    </>}
    {['active','paused'].includes(battle.status) && <details><summary className="cursor-pointer text-sm text-rose-300">Concludi incontro</summary>
      <input className={masterField} aria-label="Esito" placeholder="Esito" value={outcome} onChange={(e) => setOutcome(e.target.value)} />
      <button type="button" className={`${tacticalButton} mt-2`} disabled={busy} onClick={() => { if (window.confirm('Concludere il combattimento?')) void run('end',{outcome}); }}>Termina</button>
    </details>}
  </section>;
}

function BattleSettings({ battle, run, busy }: { battle: Battle; run: Run; busy: boolean }) {
  const [settings,setSettings] = useState({name:battle.name,location:battle.state.location,description:battle.state.description,notes:battle.state.notes ?? '',registerDex:battle.state.registerDex ?? false});
  const [locations,setLocations] = useState<string[]>([]);
  const [module,setModule] = useState('DEX');
  const [rule,setRule] = useState('approval');
  useEffect(() => { void fetchAdminLocations().then((rows) => setLocations(rows.map((row) => row.name))).catch(() => {}); }, []);
  return <details className={tacticalPanel}><summary className="cursor-pointer font-mono text-xs text-cyan-200">Incontro e regole dei moduli</summary>
    <form className="space-y-1" onSubmit={(event) => { event.preventDefault(); void run('settings',settings); }}>
      {([['name','Nome'],['location','Luogo'],['description','Descrizione pubblica'],['notes','Note Master']] as const).map(([key,label]) =>
        <label key={key} className="block text-xs">{label}<input className={masterField} list={key==='location' ? 'battle-locations' : undefined} value={settings[key]}
          onChange={(e) => setSettings({...settings,[key]:e.target.value})} /></label>)}
      <datalist id="battle-locations">{locations.map((location) => <option key={location}>{location}</option>)}</datalist>
      <label className="flex gap-2 text-xs"><input type="checkbox" checked={settings.registerDex} onChange={(e) => setSettings({...settings,registerDex:e.target.checked})} /> Registra scansioni nel Pokédex</label>
      <button type="submit" className={tacticalButton} disabled={busy}>Salva</button>
    </form>
    <div className="grid grid-cols-2 gap-1">
      <label className="text-xs">Modulo<select className={masterField} value={module} onChange={(e) => { setModule(e.target.value); setRule(battle.state.moduleRules[e.target.value] ?? 'approval'); }}>
        {['DEX','MED','SCAN','TRACE','RADAR','SONAR','REPAIR','CAMERA','SPETTROSONDA','MAP','ROCKET'].map((key) => <option key={key}>{key}</option>)}
      </select></label>
      <label className="text-xs">Regola<select className={masterField} value={rule} onChange={(e) => setRule(e.target.value)}>
        <option value="approval">Autorizzazione</option><option value="free">Senza azione</option><option value="action">Consuma azione</option>
        <option value="check">Richiede prova</option><option value="blocked">Non consentito</option>
      </select></label>
    </div>
    <button className={tacticalButton} type="button" disabled={busy} onClick={() => void run('module_rules',{module,rule})}>Salva regola modulo</button>
  </details>;
}

function FieldControls({ battle, run, busy }: { battle: Battle; run: Run; busy: boolean }) {
  const [kind,setKind] = useState('Meteo');
  const [name,setName] = useState('');
  const [rounds,setRounds] = useState('');
  const [team,setTeam] = useState('');
  const [secret,setSecret] = useState(false);
  return <details className={tacticalPanel}><summary className="cursor-pointer font-mono text-xs text-cyan-200">Gestisci effetti del campo</summary>
    <form className="space-y-2" onSubmit={async (event) => {
      event.preventDefault();
      if (await run('field',{kind,name,rounds:rounds ? Number(rounds) : undefined,team,secret})) setName('');
    }}>
      <div className="grid grid-cols-2 gap-1 text-xs"><label>Categoria<select className={masterField} value={kind} onChange={(e) => setKind(e.target.value)}>
        {['Meteo','Terreno','Barriera','Copertura','Pericolo','Altro'].map((item) => <option key={item}>{item}</option>)}</select></label>
        <label>Round<input className={masterField} type="number" min={1} max={100} value={rounds} onChange={(e) => setRounds(e.target.value)} /></label></div>
      <label className="block text-xs">Effetto<input className={masterField} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="block text-xs">Schieramento<input className={masterField} value={team} onChange={(e) => setTeam(e.target.value)} /></label>
      <label className="flex gap-2 text-xs"><input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} /> Segreto</label>
      <button className={tacticalButton} type="submit" disabled={busy || !name.trim()}>Aggiungi effetto</button>
    </form>
    {Object.values(battle.state.effects).map((entry) => <button key={entry.key} className={tacticalButton} type="button" disabled={busy}
      onClick={() => void run('field',{key:entry.key,remove:true})}>Rimuovi {entry.name}</button>)}
  </details>;
}

function AddCombatant({ trainers, run, busy }: { trainers: AdminTrainerListRow[]; run: Run; busy: boolean }) {
  const [pokemon,setPokemon] = useState<Awaited<ReturnType<typeof fetchAdminAllPokemon>>>([]);
  const [error,setError] = useState('');
  const [query,setQuery] = useState('');
  const [team,setTeam] = useState('');
  const [reserve,setReserve] = useState(false);
  const [visible,setVisible] = useState(false);
  const [kind,setKind] = useState<'pokemon' | 'trainer'>('pokemon');
  const rows = kind==='pokemon' ? pokemon.map((row) => ({id:Number(row.dbId),name:String(row.name),detail:`${row.species ?? ''} · ${row.trainerName ?? 'Selvatico'}`,
    photo:getPokemonSpriteUrl(row.dexNumber,row.species,row.spriteUrl)})) : trainers.filter((row) => !Number(row.is_archived)).map((row) => ({
      id:row.id,name:row.name,detail:row.trainer_type,photo:row.image_url}));
  return <details className="rounded-xl border border-cyan-700/40 p-2" onToggle={(event) => {
    if (event.currentTarget.open) void fetchAdminAllPokemon().then(setPokemon).catch((reason) => setError(String(reason)));
  }}>
    <summary className="cursor-pointer font-mono text-xs text-cyan-200">Aggiungi partecipante o rinforzo</summary>
    <div className="grid grid-cols-2 gap-2 text-xs">
      <label>Schieramento<input className={masterField} value={team} onChange={(e) => setTeam(e.target.value)} /></label>
      <label>Tipo<select className={masterField} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
        <option value="pokemon">Pokémon</option><option value="trainer">Allenatore PG / PNG</option></select></label>
    </div>
    <div className="my-2 flex flex-wrap gap-2 text-xs">
      <label><input type="checkbox" checked={reserve} onChange={(e) => setReserve(e.target.checked)} /> Riserva</label>
      <label><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} /> Rivela identità</label>
    </div>
    <input type="search" className={masterField} aria-label="Cerca partecipante" placeholder="Cerca per nome, specie o proprietario" value={query} onChange={(e) => setQuery(e.target.value)} />
    {error && <p role="alert">{error}</p>}
    <div className="mt-2 grid max-h-48 gap-1 overflow-auto">
      {rows.filter((row) => `${row.name} ${row.detail}`.toLowerCase().includes(query.toLowerCase())).slice(0,24).map((row) => <button key={row.id} type="button"
        className={`${tacticalButton} justify-start text-left`} disabled={busy || !team.trim()} onClick={() => void run('add',{kind,sourceId:row.id,team,reserve,visible})}>
        {row.photo && <img src={row.photo} alt="" className="size-9 object-contain" />}<span>{row.name}<small className="block text-slate-400">{row.detail}</small></span>
      </button>)}
    </div>
  </details>;
}

function ParticipantControls({ combatant, run, busy }: { combatant: Combatant; run: Run; busy: boolean }) {
  const [hp,setHp] = useState(combatant.pokemon?.hpCurrent ?? 0);
  const [will,setWill] = useState(combatant.pokemon?.willCurrent ?? 0);
  const [condition,setCondition] = useState(combatant.pokemon?.statusCondition ?? 'Sano');
  const [initiative,setInitiative] = useState(combatant.initiative ?? 0);
  const [description,setDescription] = useState(combatant.appearance ?? '');
  const [identity,setIdentity] = useState(combatant.publicName);
  const [visible,setVisible] = useState(combatant.visible ?? false);
  const [modifier,setModifier] = useState(combatant.modifiers?.[0] ?? '');
  useEffect(() => { setHp(combatant.pokemon?.hpCurrent ?? 0); setWill(combatant.pokemon?.willCurrent ?? 0); setCondition(combatant.pokemon?.statusCondition ?? 'Sano'); },
    [combatant.pokemon?.hpCurrent,combatant.pokemon?.willCurrent,combatant.pokemon?.statusCondition]);
  useEffect(() => { setInitiative(combatant.initiative ?? 0); }, [combatant.initiative]);
  return <details open className={tacticalPanel}><summary className="cursor-pointer font-mono text-xs text-cyan-200">Controlli · {combatant.name}</summary>
    <form className="space-y-2" onSubmit={(event) => {
      event.preventDefault();
      void run('participant',{key:combatant.key,initiative,appearance:description,publicName:identity,visible,modifier,
        ...(combatant.pokemon ? {
          hp: hp !== combatant.pokemon.hpCurrent ? hp : undefined,
          will: will !== combatant.pokemon.willCurrent ? will : undefined,
          condition: condition !== (combatant.pokemon.statusCondition ?? 'Sano') ? condition : undefined,
        } : {})});
    }}>
      <div className="grid grid-cols-2 gap-2 text-xs">
        {combatant.pokemon && <>
          <label>PS<input className={masterField} type="number" min={0} max={combatant.pokemon.hpMax} value={hp} onChange={(e) => setHp(Number(e.target.value))} /></label>
          <label>Volontà<input className={masterField} type="number" min={0} max={combatant.pokemon.willMax} value={will} onChange={(e) => setWill(Number(e.target.value))} /></label>
          <label>Condizione<input className={masterField} value={condition} onChange={(e) => setCondition(e.target.value)} /></label>
        </>}
        <label>Iniziativa<input className={masterField} type="number" value={initiative} onChange={(e) => setInitiative(Number(e.target.value))} /></label>
        <label>Identità pubblica<input className={masterField} value={identity} onChange={(e) => setIdentity(e.target.value)} /></label>
        <label>Stato pubblico<input className={masterField} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        <label>Modificatore temporaneo<input className={masterField} value={modifier} onChange={(e) => setModifier(e.target.value)} /></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} /> Mostra immagine</label>
      </div>
      <div className="flex flex-wrap gap-1">
        <button className={tacticalButton} type="submit" disabled={busy}>Salva scheda</button>
        {combatant.pokemon && <button className={tacticalButton} type="button" disabled={busy} onClick={() => void run('participant',{key:combatant.key,rollInitiative:true})}>Tira iniziativa</button>}
        <button className={tacticalButton} type="button" disabled={busy} onClick={() => void run('participant',{key:combatant.key,active:!combatant.active})}>
          {combatant.active ? 'Ritira' : 'Manda in campo'}</button>
      </div>
    </form>
    {combatant.pokemon?.abilities?.length ? <div className="text-xs"><strong>Abilità</strong><p>{combatant.pokemon.abilities.map((ability) => ability.name).join(', ')}</p></div> : null}
  </details>;
}

function ResolveForm({ action, battle, run, busy }: { action?: Pending; battle: Battle; run: Run; busy: boolean }) {
  const [target,setTarget] = useState(action?.targets[0] ?? '');
  const [source,setSource] = useState('');
  const [label,setLabel] = useState('');
  const [note,setNote] = useState('');
  const [damage,setDamage] = useState('');
  const [heal,setHeal] = useState('');
  const [publicEvent,setPublic] = useState(false);
  const [counts,setCounts] = useState(action?.kind !== 'module' || battle.state.moduleRules[action.module ?? ''] === 'action');
  const [consume,setConsume] = useState(false);
  const [capture,setCapture] = useState(false);
  const [reserve,setReserve] = useState(true);
  const [happiness,setHappiness] = useState('');
  const [loyalty,setLoyalty] = useState('');
  const isDeployment = action?.kind === 'deploy';
  const isMove = action?.kind === 'move';
  const support = isMove && isSupportMove(action.move?.category);
  const actingCombatant = battle.state.participants.find((item) => item.key === action?.key);
  const attacker = actingCombatant?.pokemon;
  const willReroll = actingCombatant?.will?.roundMode === 'reroll';
  const estimateAccuracy = explainPokeroleMoveDicePool({formula:action?.move?.accuracyFormula ?? undefined,stats:attacker?.stats,skills:attacker?.skills});
  const [precision,setPrecision] = useState<Roll>({...emptyRoll,mode:'digital',pool:Math.max(0,estimateAccuracy?.total ?? action?.move?.accuracyDice ?? 0),
    successes:undefined,formula:action?.move?.accuracyFormula ?? ''});
  const estimate = explainPokeroleMoveDicePool({formula:action?.move?.damageFormula ?? undefined,stats:attacker?.stats,skills:attacker?.skills});
  const [damageRoll,setDamageRoll] = useState<Roll>({...emptyRoll,mode:'digital',successes:undefined,formula:action?.move?.damageFormula ?? ''});
  const baseDamagePool = estimate?.total ?? action?.move?.damageDice;
  const [beforeDefense,setBeforeDefense] = useState(baseDamagePool == null ? '' : String(Math.max(0,baseDamagePool)));
  const [effect,setEffect] = useState('');
  const [poolModifiers,setPoolModifiers] = useState({situational:0,stab:0,critical:0});
  const staged = action?.damageByTarget?.[target];
  const needsPrecision = isMove && (!action.roll || !action.targets.length);
  const passed = action?.roll?.passed === true;
  const canConfirm = !isMove || Boolean(target) && !needsPrecision && passed && (support || Boolean(staged));
  const victim = battle.state.participants.find((entry) => entry.key === target)?.pokemon;
  const special = ['special','speciale'].includes(action?.move?.category?.toLowerCase() ?? '');
  const defense = (special ? victim?.derived?.specialDefense : victim?.derived?.defense) ?? 0;
  const calculatedPool = beforeDefense === '' ? null : Number(beforeDefense) + Object.values(poolModifiers).reduce((sum, value) => sum + value, 0) - defense;
  const useCalculatedPool = calculatedPool !== null && (calculatedPool > 0 || damageRoll.mode !== 'physical');
  const damageInput = {...damageRoll,pool:useCalculatedPool ? Math.max(0,calculatedPool) : damageRoll.pool};
  const stage = (step: 'roll_accuracy' | 'roll_damage') => run(step, {
    pendingId:action?.id,targetKey:target,
    roll:step === 'roll_accuracy' ? action?.roll ? undefined : precision : {
      ...damageInput,...poolModifiers,beforeDefense:beforeDefense === '' ? undefined : Number(beforeDefense),
    },
    effectOverride:effect === '' ? undefined : effect === 'immune' ? effect : Number(effect),
  });
  const resolve = (decision: string) => run('resolve',{pendingId:action?.id,key:source,label,note,targetKey:target,
    public:publicEvent,countsAction:counts,consume,captured:capture,reserve,
    happiness:happiness==='' ? undefined : Number(happiness),loyalty:loyalty==='' ? undefined : Number(loyalty),
    damage:isMove || damage==='' ? undefined : Number(damage),heal:heal==='' ? undefined : Number(heal),
    decision,
    withdraw:action?.kind==='withdraw' || action?.kind==='switch' || action?.kind==='flee',activate:action?.kind==='switch'});
  return <details open={isMove || undefined} className="rounded-xl border border-amber-500/30 bg-slate-900 p-2">
    <summary className="cursor-pointer font-mono text-xs text-amber-200">{action?.label ?? 'Registra azione al tavolo'}</summary>
    <form className="mt-2 space-y-2" onSubmit={async (event) => { event.preventDefault(); if (canConfirm && await resolve('confirm') && !action) {
      setLabel(''); setNote(''); setDamage(''); setHeal('');
    } }}>
      {!isMove && action?.roll && <RollLine roll={action.roll} />}
      {!isMove && <WillFateButton action={action} combatant={actingCombatant} execute={run} busy={busy} />}
      {action?.reactionTo && <p className="text-xs text-amber-300">Risposta difensiva · {Object.values(battle.state.pending).find((entry) => entry.id === action.reactionTo)?.label ?? 'azione registrata'}</p>}
      {action?.note && <p className="text-xs text-slate-300">{action.note}</p>}
      {!action && <label className="block text-xs">Combattente<select className={masterField} value={source} onChange={(e) => setSource(e.target.value)}>
        <option value="">Evento di campo</option>{battle.state.participants.map((entry) => <option key={entry.key} value={entry.key}>{entry.name}</option>)}</select></label>}
      {!isDeployment && <label className="block text-xs">Bersaglio<select className={masterField} value={target} onChange={(e) => setTarget(e.target.value)}>
        <option value="">Nessun bersaglio</option>{battle.state.participants.filter((entry) => entry.pokemonId && (!isMove || !action.targets.length || action.targets.includes(entry.key))).map((entry) =>
          <option key={entry.key} value={entry.key}>{entry.name}</option>)}</select></label>}
      {isDeployment && <p className="text-xs text-cyan-200">Il Pokémon si aggiunge allo schieramento dell’allenatore.</p>}
      {isMove && <>
        <section className="space-y-2 rounded-xl border border-cyan-800 bg-slate-950 p-3">
          <h5 className="font-mono font-bold text-cyan-300">1 · Precisione</h5>
          {action.roll && <><RollLine roll={action.roll} /><p className={passed ? 'text-sm text-emerald-300' : 'text-sm text-rose-300'}>
            {passed ? 'Precisione riuscita' : 'Precisione fallita'}</p></>}
          <WillFateButton action={action} combatant={actingCombatant} execute={run} busy={busy} />
          {needsPrecision && <>
            {!action.roll && <RollEditor roll={precision} onChange={setPrecision} requireSuccesses willReroll={willReroll} allowWill={Boolean(actingCombatant?.will)} />}
            <button type="button" className={tacticalButton} disabled={busy || !target || (!action.roll && !isRollReady(precision, willReroll))}
              onClick={() => void stage('roll_accuracy')}><Dices size={15} /> {action.roll ? 'Associa bersaglio' : precision.mode === 'digital' ? 'Tira precisione' : 'Registra precisione'}</button>
          </>}
        </section>
        <section className="space-y-2 rounded-xl border border-rose-900 bg-slate-950 p-3">
          <h5 className="font-mono font-bold text-rose-300">2 · Danno</h5>
          {needsPrecision ? <p className="text-xs text-slate-400">Completa la precisione per accedere al danno.</p>
            : !passed ? <p className="text-xs text-slate-400">La mossa non ha colpito.</p>
            : support ? <p className="text-xs text-slate-400">Mossa di supporto · puoi confermare l’effetto.</p>
            : staged ? <>
              <RollLine roll={staged.details.damageRoll} />
              <p className="text-xs text-slate-400">Efficacia · {staged.details.effect === null ? 'Immunità' : staged.details.effect}</p>
              <label className="block text-xs font-bold text-rose-200">Danno finale
                <input className={masterField} type="number" value={staged.damage} readOnly />
              </label>
            </> : target && <>
              <RollEditor roll={damageInput} fixedPool={useCalculatedPool} onChange={setDamageRoll} damage requireSuccesses />
              <details><summary className="cursor-pointer text-xs text-rose-200">Difesa, modificatori ed efficacia</summary>
                <label className="block text-xs">Riserva prima della difesa (difesa {defense})
                  <input className={masterField} type="number" min={0} value={beforeDefense} onChange={(event) => setBeforeDefense(event.target.value)} />
                </label>
                <div className="grid grid-cols-3 gap-1 text-xs">
                  {([['situational','Situazione'],['stab','STAB'],['critical','Critico']] as const).map(([key,label]) => <label key={key}>{label}
                    <input type="number" min={-50} max={50} className={masterField} value={poolModifiers[key]} onChange={(e) => setPoolModifiers({...poolModifiers,[key]:Number(e.target.value)})} /></label>)}
                </div>
                <label className="block text-xs">Efficacia<select className={masterField} value={effect} onChange={(e) => setEffect(e.target.value)}>
                  <option value="">Dai tipi del bersaglio</option><option value="immune">Immune</option>{[-2,-1,0,1,2].map((item) => <option key={item}>{item}</option>)}</select></label>
              </details>
              {damageInput.mode === 'digital' && damageInput.pool === 0 && <p className="text-xs text-amber-200">Riserva a zero. Registra i dadi fisici o i successi del tiro al tavolo.</p>}
              <button type="button" className={`${tacticalButton} border-rose-500/60 bg-rose-950 text-rose-200`}
                disabled={busy || !isRollReady(damageInput)} onClick={() => void stage('roll_damage')}>
                <Dices size={15} /> {damageInput.mode === 'digital' ? 'Tira danno' : 'Registra danno'}
              </button>
            </>}
        </section>
      </>}
      {!isDeployment && <div className="grid grid-cols-2 gap-1 text-xs">
        {!isMove && <label>Danno finale<input className={masterField} type="number" min={0} value={damage} onChange={(e) => setDamage(e.target.value)} /></label>}
        <label>Cure<input className={masterField} type="number" min={0} value={heal} onChange={(e) => setHeal(e.target.value)} /></label>
      </div>}
      {action?.inventoryId && <label className="flex gap-2 text-xs"><input type="checkbox" checked={consume} onChange={(e) => setConsume(e.target.checked)} /> Registra consumo o utilizzi</label>}
      {action?.kind === 'capture' && <>
        <label className="flex gap-2 text-xs"><input type="checkbox" checked={capture} onChange={(e) => setCapture(e.target.checked)} /> Cattura riuscita</label>
        {capture && <div className="grid grid-cols-2 gap-1 text-xs">
          <label>Felicità<input className={masterField} type="number" min={0} max={5} value={happiness} onChange={(e) => setHappiness(e.target.value)} /></label>
          <label>Lealtà<input className={masterField} type="number" min={0} max={5} value={loyalty} onChange={(e) => setLoyalty(e.target.value)} /></label>
          <label className="flex gap-2"><input type="checkbox" checked={reserve} onChange={(e) => setReserve(e.target.checked)} /> In riserva</label>
        </div>}
      </>}
      <input className={masterField} placeholder="Titolo nel registro" aria-label="Titolo nel registro" value={label} onChange={(e) => setLabel(e.target.value)} />
      <input className={masterField} placeholder="Esito o effetti" aria-label="Esito o effetti" value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="flex flex-wrap gap-2 text-xs">
        <label><input type="checkbox" checked={counts} onChange={(e) => setCounts(e.target.checked)} /> Conta azione</label>
        <label><input type="checkbox" checked={publicEvent} onChange={(e) => setPublic(e.target.checked)} /> Pubblica nel registro</label>
      </div>
      <div className="flex flex-wrap gap-1">
        <button className={tacticalButton} type="submit" disabled={busy || !canConfirm}><Check size={15} /> {isMove ? 'Conferma mossa' : isDeployment ? 'Conferma ingresso' : 'Conferma'}</button>
        {action && <><button className={tacticalButton} type="button" disabled={busy || Boolean(isMove && (!target || needsPrecision))} onClick={() => void resolve('fail')}>{isMove ? 'Segna mossa fallita' : 'Fallita'}</button>
          <button className={tacticalButton} type="button" disabled={busy} onClick={() => void resolve('cancel')}>Annulla</button></>}
      </div>
    </form>
  </details>;
}

function Award({ combatant, points, run, busy }: { combatant: Combatant; points?: number; run: Run; busy: boolean }) {
  const [amount,setAmount] = useState(0);
  return <form className="flex items-end gap-2" onSubmit={(event) => { event.preventDefault(); void run('award',{key:combatant.key,points:amount}); }}>
    {points ? <p className="text-sm">{combatant.name} · +{points} TP</p> : <>
      <label className="text-xs">{combatant.name} · Ricompensa TP<input type="number" min={1} className={masterField} value={amount || ''} onChange={(e) => setAmount(Number(e.target.value))} /></label>
      <button type="submit" className={tacticalButton} disabled={!amount || busy}>Assegna</button>
    </>}
  </form>;
}
