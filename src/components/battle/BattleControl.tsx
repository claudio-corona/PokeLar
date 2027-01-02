import {sameScene} from '../../services/sceneSync';
import {visiblePoll} from '../../services/visiblePoll';
import {CampaignSessionError} from '../../services/campaignSession';
import type {BoundCampaignClient} from '../../services/campaignSession';
import type {LocationEntry,PokemonMember} from '../../types/pokelar';
import { FinishActions, FateDecisions, MegaBattleCommand } from './BattleView';
import {BattleAbilitySelection} from './BattleAbilitySelection';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, Dices, Flag, Minus, Play, Plus, Shield, Swords, Trash2, Zap } from 'lucide-react';
import { ApiError, apiRequest } from '../../services/apiClient';
import { fetchAdminAllPokemon, fetchAdminLocations } from '../../services/cloudDbClient';
import type { AdminTrainerListRow } from '../../types/pokelar';
import { masterField } from '../MasterRecordFields';
import { campaignDeadline } from '../CampaignTime';
import { explainPokeroleMoveDicePool, POKEMON_TYPE_CONFIG } from '../../data/encyclopediaData';
import { getPokemonSpriteUrl } from '../../utils/pokemonHelpers';
import { BattleActions, isRollReady, RollEditor, v6Environments, v6TerrainIds, environmentPreview } from './BattleActions';
import { WillFateButton } from './BattleWill';
import { BattleField, BattleHeaderCard, BattleLog, ConditionBadge, RollLine, TypeBadge, tacticalButton, tacticalPanel, tacticTitle } from './BattleView';
import { battleEndpoint, emptyRoll, isSupportMove, nextBattleActionDifficulty, sendBattle, statuses, type Battle, type BattleHeader, type Combatant, type Pending, type Roll } from './battleModel';

import { BattleBoard, BattleDialog, BattleTabs, battleParticipants } from './BattleBoard';

type Run = (action: string, data?: Record<string, unknown>) => Promise<boolean>;

export function BattleControl({ trainers, campaignClient, readOnly=false }: {
  trainers: AdminTrainerListRow[]; campaignClient?: BoundCampaignClient; readOnly?: boolean;
}) {
  const request = useCallback(<T,>(path:string,method:'GET'|'POST'|'DELETE'='GET',body?:unknown)=>campaignClient
    ? campaignClient.scoped<T>(path,method,body)
    : apiRequest<T>(path,{method,body}),[campaignClient]);
  const [battles,setBattles] = useState<BattleHeader[]>([]);
  const [battle,setBattle] = useState<Battle>();
  const [id,setId] = useState(0);
  const [name,setName] = useState('');
  const [selected,setSelected] = useState('');
  const [side,setSide] = useState<'Partecipanti' | 'Campo' | 'Registro'>('Partecipanti');
  const [overlay,setOverlay] = useState<'action' | 'manage' | 'round' | 'resolve' | 'table' | 'priority'>();
  const [pendingId,setPendingId] = useState('');
  const [actionKind,setActionKind] = useState<string>();
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [sending,setBusy] = useState(false);
  const [syncPending,setSyncPending] = useState(false);
  const [syncError,setSyncError] = useState('');
  const busy = sending || syncPending;
  const running = useRef(false);
  const readGeneration = useRef(0);
  const lastRequest = useRef<{payload: string; id: string; revision?:number} | null>(null);

  const refreshBattle = useCallback(async (battleId: number, isCurrent: () => boolean = () => true) => {
    const generation = readGeneration.current;
    try {
      const { battle: latest } = await request<{battle:Battle}>(battleEndpoint(battleId));
      if (!isCurrent() || generation !== readGeneration.current) return;
      setBattle((current) => !current || current.id !== battleId || latest.revision >= current.revision ? sameScene(current, latest) : current);
      setSyncError('');
      setSyncPending(false);
    } catch (reason) {
      if (isCurrent() && generation === readGeneration.current) {
        setSyncPending(false);
        setSyncError(reason instanceof Error ? reason.message : String(reason));
      }
    }
  }, [request]);
  const loadList = useCallback(async () => setBattles((await request<{battles:BattleHeader[]}>('/api/battle')).battles),[request]);
  useEffect(() => { void loadList().catch((reason) => setError(reason.message)); }, [loadList]);
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const stop = visiblePoll(async () => {
      if (!running.current) await refreshBattle(id, () => !cancelled);
    }, 4000);
    return () => { cancelled = true; stop(); };
  }, [id,refreshBattle]);

  const execute: Run = async (action, data = {}) => {
    if (readOnly || running.current || syncPending || !id) return false;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      const payload = JSON.stringify([id,action,data]);
      if (lastRequest.current?.payload !== payload) lastRequest.current = {payload,id:crypto.randomUUID(),revision:battle?.revision};
      const command={...data,expectedRevision:lastRequest.current.revision};
      const result=campaignClient
        ? await request<{pendingId?:string}>(battleEndpoint(id),'POST',{...command,action,requestId:lastRequest.current.id})
        : await sendBattle(id,action,command,lastRequest.current.id) as {pendingId?:string};
      lastRequest.current = null;
      readGeneration.current++;
      setSyncPending(true);
      await refreshBattle(id);
      if(action==='submit'&&data.kind==='move'&&result?.pendingId&&(overlay==='action'||overlay==='priority')){
        setPendingId(result.pendingId);
        setOverlay(current=>current===overlay?'resolve':current);
      }
      if (['settings','start','pause','resume','end'].includes(action)) {
        await loadList().catch(() => setNotice('Azione registrata. L’elenco degli incontri non è stato aggiornato.'));
      }
      return true;
    } catch (reason) {
      if((reason instanceof CampaignSessionError||reason instanceof ApiError)&&reason.status===409&&reason.code!=='API_INVALID_RESPONSE'){
        lastRequest.current=null;
        readGeneration.current++;
        await refreshBattle(id);
      }
      setError(reason instanceof ApiError && reason.code === 'NETWORK_ERROR'
        ? 'Connessione interrotta. Riprova lo stesso comando per verificarne l’esito.'
        : reason instanceof Error ? reason.message : String(reason));
      return false;
    }
    finally { setBusy(false); running.current = false; }
  };
  const lastAuto=useRef('');
  useEffect(()=>{
    const step=battle?.state.automaticStep;
    if(!battle||!step||readOnly||busy||running.current||syncPending||syncError||
       battle.id!==id||battle.status!=='active'||!battle.state.combatRules?.autoRoll)return;
    const stamp=JSON.stringify([id,battle.revision,step]);
    if(lastAuto.current===stamp)return;
    lastAuto.current=stamp;
    const {action,...data}=step;
    void execute(action,{...data,expectedRevision:battle.revision});
  },[battle,id,readOnly,busy,syncPending,syncError]);


  useEffect(()=>{
    if(overlay==='resolve'&&battle?.state.combatRules?.autoRoll&&!Object.values(battle.state.pending).some(p=>p.id===pendingId))setOverlay(undefined);
  },[battle,overlay,pendingId]);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (readOnly || !name.trim() || running.current) return;
    running.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const result = await request<{id:number}>('/api/battle','POST',{name});
      setName(''); await loadList(); setId(result.id);
    } catch (reason) { setError(String(reason)); }
    finally { running.current=false; setBusy(false); }
  };
  const previousActor=useRef<string|null|undefined>(undefined);
  useEffect(()=>{
    const previous=previousActor.current;
    previousActor.current=battle?.state.activeKey;
    if(previous&&previous!==battle?.state.activeKey&&(!overlay||overlay==='resolve'))setSelected(current=>current===previous?'':current);
  },[battle?.state.activeKey,overlay]);
  const combatant = battle?.state.participants.find((entry) => entry.key === (selected || battle.state.activeKey));
  const availablePokemon = battle?.state.participants.filter((entry) => entry.active && entry.pokemon && entry.pokemon.hpCurrent!==0) ?? [];
  const changeId = (next: number) => {
    readGeneration.current++;
    setBattle(undefined); setSelected(''); setOverlay(undefined); setId(next);
    setError(''); setNotice(''); setSyncError(''); setSyncPending(false);
  };
  const remove = async () => {
    if (readOnly || running.current || battle?.id !== id || battle.status !== 'ended') return;
    if (!globalThis.confirm(`Eliminare definitivamente il combattimento «${battle.name}» e il suo registro?`)) return;
    running.current = true; setBusy(true); setError(''); setNotice('');
    try {
      await request(battleEndpoint(id),'DELETE');
      changeId(0);
      setBattles((current) => current.filter((item) => item.id !== id));
      setNotice('Combattimento eliminato.');
    } catch (reason) { setError(String(reason)); }
    finally { running.current = false; setBusy(false); }
  };
  const lifecycleOnly = battle?.state.unavailableDomains?.includes('combat') ?? false;
  const fullCombat = !battle?.state.unavailableDomains;
  const scopedOrdinary = battle?.state.unavailableDomains?.includes('advancedCombat') ?? false;
  const syncMessage = syncPending ? 'Azione registrata. Attendo l’aggiornamento del combattimento.'
    : syncError && `Aggiornamento del combattimento in attesa. ${syncError}`;
  return <div className="space-y-3">
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="text-sm">Incontri<select className={masterField} value={id} disabled={busy} onChange={(e) => changeId(Number(e.target.value))}>
        <option value={0}>Seleziona combattimento</option>{battles.map((item) => <option key={item.id} value={item.id}>{item.name} · {statuses[item.status]}</option>)}
      </select></label>
      <form className="flex items-end gap-2" onSubmit={create}><label className="flex-1 text-sm">Nuovo incontro<input className={masterField} disabled={readOnly} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></label>
        <button type="submit" className={tacticalButton} disabled={readOnly || busy || !name.trim()}><Plus size={16} /> Crea</button></form>
    </div>
    {error && <p role="alert" className="rounded-lg border border-rose-600/40 bg-rose-950/40 p-2 text-sm text-rose-200">{error}</p>}
    {!overlay && syncMessage && <p role="status" className="text-sm text-amber-200">{syncMessage}</p>}
    {notice && <p role="status" className="text-sm text-emerald-300">{notice}</p>}
    {battle?.id === id && <div key={battle.id} className="space-y-3">
      <BattleHeaderCard battle={battle} master />
      <FateDecisions master battle={battle} run={execute} busy={busy||readOnly}/>
      {battle.state.autoNotice&&<p role="status" className="text-sm text-amber-200">{battle.state.autoNotice}</p>}
      {battle.state.roundComplete&&<p role="status" className="text-sm text-cyan-200">Azioni ordinarie terminate. Verifica gli interventi degli allenatori e la fine dello scontro.</p>}
      {lifecycleOnly&&<p role="status" className="text-sm text-amber-200">Incontro tra allenatori. Aggiungi i Pokémon nella preparazione per accedere alle mosse supportate.</p>}
      {scopedOrdinary&&<p role="status" className="text-sm text-amber-200">Lotta CAM ordinaria. Il motore verifica le abilità e le mosse disponibili.</p>}
      <BattleAbilitySelection battle={battle} busy={readOnly||busy} execute={execute}/>
      {!readOnly&&<div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/65 p-2">
        <BattleLifecycle battle={battle} busy={busy||lifecycleOnly&&battle.status==='draft'&&battle.state.participants.some(entry=>entry.isPokemon)} run={execute} onRemove={remove} />
        {battle.status === 'active' && <>
          <button type="button" className={tacticalButton} disabled={busy || Object.values(battle.state.pending).length > 0 || !battle.state.activeKey}
            onClick={async () => { if (await execute('advance_turn')) setSelected(''); }}><Flag size={14} /> Turno successivo</button>
          {fullCombat&&<><button type="button" className={tacticalButton} onClick={() => setOverlay('round')}>Fine round</button>
          <button type="button" className={tacticalButton} disabled={!availablePokemon.length} onClick={() => {
            setSelected(combatant?.active && combatant.pokemon && combatant.pokemon.hpCurrent!==0 ? combatant.key : availablePokemon[0].key); setOverlay('priority');
          }}><Zap size={14} /> Mosse prioritarie</button>
          <button type="button" className={tacticalButton} onClick={() => setOverlay('table')}>Azione al tavolo</button></>}
        </>}
        {battle.status !== 'ended' && <button type="button" className={tacticalButton} disabled={busy || !battle.state.participants.some((entry) => entry.initiative != null)}
          onClick={() => void execute('reorder',{automatic:true})}>Ordina per iniziativa</button>}
      </div>}
      <div className="grid items-start gap-3 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className={`${tacticalPanel} order-2 lg:order-none`}>
          <BattleTabs label="Pannello tattico" values={['Partecipanti','Campo','Registro']} current={side} onChange={setSide} />
          {side === 'Partecipanti' && <>
            {!readOnly && battle.status !== 'ended' && <AddCombatant trainers={trainers} run={execute} busy={busy} campaignClient={campaignClient} />}
            <div className="space-y-1">
              {battleParticipants(battle).filter((entry) => entry.active).map((entry) =>
                <button key={entry.key} type="button" className={`${tacticalButton} w-full justify-between`} aria-pressed={entry.key === combatant?.key}
                  onClick={() => setSelected(entry.key)}><span className="truncate">{entry.name}</span><strong className="font-mono">{entry.initiative ?? '—'}</strong></button>)}
            </div>
          </>}
          {side === 'Campo' && <>
            <BattleField battle={battle} />
            {battle.status==='active' && combatant?.key===battle.state.activeKey && Object.entries(battle.state.fieldItemOptions ?? {}).filter(([,item])=>item.team===combatant?.team).map(([id,item])=>
              <button key={id} type="button" className={tacticalButton} disabled={busy} onClick={()=>void execute('recover_field_item',{key:combatant?.key,fieldItemId:id})}>Recupera {item.name} · 1 azione</button>)}
            {!readOnly && battle.status !== 'ended' && <>{fullCombat&&<FieldControls battle={battle} run={execute} busy={busy} />}<BattleSettings battle={battle} run={execute} busy={busy} campaignClient={campaignClient} /></>}
          </>}
          {side === 'Registro' && <BattleLog battle={battle} />}
        </aside>
        <div className="order-1 min-w-0 space-y-3 lg:order-none">
          <section className={tacticalPanel}>
            <h2 className={tacticTitle}><Swords size={16} /> Azioni in attesa <span className="rounded bg-amber-950 px-1.5 text-amber-200">{Object.values(battle.state.pending).length}</span></h2>
            {!Object.values(battle.state.pending).length && <p className="text-xs text-slate-400">Nessuna richiesta.</p>}
            <div className="flex flex-wrap gap-2">
              {Object.values(battle.state.pending).map((action) => {
                const reactions = Object.values(battle.state.pending).filter((entry) => entry.reactionTo === action.id).length;
                return <button type="button" key={action.id} className={tacticalButton} onClick={() => { setPendingId(action.id); setOverlay('resolve'); }}>
                  <Swords size={14} /> {action.reactionTo && '↳ '}{action.label}{action.waitingForReaction && ' · in attesa'}{reactions > 0 && <span className="text-amber-200"> · {reactions} {reactions === 1 ? 'risposta' : 'risposte'}</span>}
                </button>;
              })}
            </div>
          </section>
          <BattleBoard battle={battle} master selected={combatant?.key} onSelect={(entry) => setSelected(entry.key)} busy={busy}
            onReorder={!readOnly&&battle.status !== 'ended' ? (keys) => void execute('reorder',{keys}) : undefined}
            quickControls={(entry) => readOnly||battle.status === 'ended' ? null : <>
              {!entry.isPlayer&&<FinishActions battle={battle} entry={entry} run={execute} busy={busy}/>}
              <QuickControls combatant={entry} run={execute} busy={busy} initiativeOnly={!fullCombat} />
              <div className="flex flex-wrap gap-1">
                {(fullCombat||scopedOrdinary&&battle.status==='active'&&entry.isPokemon)&&['active','draft'].includes(battle.status) && entry.active && <button type="button" className={tacticalButton} onClick={() => {
                  setSelected(entry.key); setActionKind(undefined); setOverlay('action');
                }}>{battle.status==='draft' ? 'Manovre' : entry.pokemon ? 'Mosse e azioni' : 'Azioni allenatore'}</button>}
                {fullCombat&&battle.status === 'active' && entry.active && !entry.pokemon && <button type="button" className={tacticalButton} onClick={() => {
                  setSelected(entry.key); setActionKind('skill'); setOverlay('action');
                }}>Skill</button>}
                {fullCombat&&<MegaBattleCommand entry={entry} busy={busy} master run={() => {
                  if (globalThis.confirm('Confermi il legame e la valutazione del controllo della forma Mega?')) {
                    void execute('activate_mega',{key:entry.key,bondConfirmed:true});
                  }
                }} />}
                {fullCombat&&<button type="button" className={tacticalButton} onClick={() => { setSelected(entry.key); setOverlay('manage'); }}>Controlli</button>}
              </div>
            </>} />
          {battle.status==='ended' && <section className={tacticalPanel}><h4 className={tacticTitle}>Riepilogo</h4>
            <p>{battle.state.outcome || 'Esito non specificato'} · Round {battle.state.round}</p>
            <p>{battle.events.filter((event) => event.decision==='confirm').length} azioni risolte · {battle.state.participants.filter((entry) => entry.pokemon?.hpCurrent===0).length} KO</p>
            {battle.state.notes && <p>{battle.state.notes}</p>}
            {fullCombat&&battle.state.participants.filter((entry) => entry.pokemonId).map((entry) => <Award key={entry.key} combatant={entry} points={battle.state.awards?.[entry.key]} run={execute} busy={busy} />)}
          </section>}
        </div>
      </div>
      {overlay && <BattleDialog title={overlay === 'round' ? `Fine round · ${battle.state.round}` :
        overlay === 'action' ? `Azioni · ${combatant?.name ?? ''}` : overlay === 'manage' ? `Controlli · ${combatant?.name ?? ''}` :
          overlay === 'resolve' ? 'Risolvi azione' : overlay === 'priority' ? 'Mosse prioritarie' : 'Azione al tavolo'} onClose={() => setOverlay(undefined)}>
        {error && <p role="alert" className="text-sm text-rose-200">{error}</p>}
        {syncMessage && <p role="status" className="text-sm text-amber-200">{syncMessage}</p>}
        {overlay === 'round' && <EndRound battle={battle} run={execute} busy={busy} onClose={() => setOverlay(undefined)} />}
        {overlay === 'action' && combatant && <BattleActions campaignClient={campaignClient} key={combatant.key} battle={battle} combatant={combatant} initialKind={actionKind} master execute={execute} busy={busy} />}
        {overlay === 'priority' && <>
          <label className="block text-sm">Pokémon in campo<select className={masterField} value={combatant?.key ?? ''} onChange={(event) => setSelected(event.target.value)}>
            {availablePokemon.map((entry) => <option value={entry.key} key={entry.key}>{entry.name}</option>)}
          </select></label>
          {combatant && <BattleActions campaignClient={campaignClient} key={combatant.key} battle={battle} combatant={combatant} priorityOnly master initialKind="move" execute={execute} busy={busy} />}
        </>}
        {overlay === 'manage' && combatant && <ParticipantControls key={combatant.key} battle={battle} combatant={combatant} run={execute} official={battle.state.official} activeTurn={battle.state.activeKey === combatant.key && battle.status === 'active'} busy={busy || battle.status==='ended'} />}
        {overlay === 'table' && <ResolveForm battle={battle} run={execute} busy={busy} />}
        {overlay === 'resolve' && (() => {
          const pending = Object.values(battle.state.pending).find((entry) => entry.id === pendingId);
          return pending ? !fullCombat
            ? <CampaignResolution key={pending.id} action={pending} battle={battle} run={execute} busy={busy}/>
            : <AttackResolution key={pending.id} action={pending} battle={battle} run={execute} busy={busy} />
            : <p role="status" className="text-sm text-emerald-300">Azione registrata.</p>;
        })()}
      </BattleDialog>}
    </div>}
  </div>;
}

function QuickControls({ combatant, run, busy, initiativeOnly=false }: { combatant: Combatant; run: Run; busy: boolean; initiativeOnly?: boolean }) {
  const stats = combatant.pokemon;
  const hp = stats ? {current:stats.hpCurrent,max:stats.hpMax} : combatant.hp;
  const will = stats?.willCurrent ?? combatant.will?.current;
  const maxWill = stats?.willMax ?? combatant.will?.max;
  return <div className="flex flex-wrap gap-2">
    {!initiativeOnly&&hp && <QuickVital label="PS" current={hp.current} max={hp.max} busy={busy}
      onStep={(hpDelta) => void run('participant',{key:combatant.key,hpDelta})} />}
    {!initiativeOnly&&will != null && maxWill != null && <QuickVital label="Volontà" current={will} max={maxWill} busy={busy}
      onStep={(willDelta) => void run('participant',{key:combatant.key,willDelta})} />}
    <button type="button" className={tacticalButton} disabled={busy} title="Tira iniziativa"
      aria-label={`Tira iniziativa di ${combatant.name}`} onClick={() => void run('participant',{key:combatant.key,rollInitiative:true})}><Dices size={14} /> INI</button>
  </div>;
}

function QuickVital({ label, current, max, busy, onStep }: {
  label: string; current: number; max: number; busy: boolean; onStep: (delta: number) => void;
}) {
  return <div className="flex items-center gap-1 rounded-lg border border-slate-800 px-1.5">
    <button type="button" aria-label={`Riduci ${label}`} disabled={busy || current <= 0} onClick={() => onStep(-1)}
      className="rounded p-1 text-slate-300 hover:bg-cyan-950 disabled:opacity-30"><Minus size={14} /></button>
    <span className="font-mono text-[10px] text-slate-300">{label}</span>
    <button type="button" aria-label={`Aumenta ${label}`} disabled={busy || current >= max} onClick={() => onStep(1)}
      className="rounded p-1 text-cyan-300 hover:bg-cyan-950 disabled:opacity-30"><Plus size={14} /></button>
  </div>;
}

function BattleLifecycle({ battle, run, busy, onRemove }: { battle: Battle; run: Run; busy: boolean; onRemove: () => void }) {
  const [allow,setAllow] = useState(false);
  const [audioEnding,setAudioEnding]=useState('');
  const [outcome,setOutcome] = useState('');
  const [endScene,setEndScene] = useState(true);
  return <div className="contents">
    {battle.status === 'ended' && battle.state.sceneEnded === false && <button type="button" className={tacticalButton}
      disabled={busy} onClick={() => void run('close_scene')}>Concludi scena</button>}
    {battle.status === 'ended' && <button type="button" className={`${tacticalButton} border-rose-500/40 bg-rose-950/50 text-rose-200 hover:border-rose-400`}
      disabled={busy || battle.state.sceneEnded === false} onClick={onRemove}><Trash2 size={15} /> Elimina combattimento</button>}
    {battle.status==='draft' && <button className={tacticalButton} type="button" disabled={busy || !battle.state.participants.length || battle.state.abilitySelectionReady===false} onClick={() => void run('start')}><Play size={15} /> Avvia combattimento</button>}
    {battle.status==='paused' && <button className={tacticalButton} type="button" disabled={busy} onClick={() => void run('resume')}>Riprendi</button>}
    {battle.status==='active' && <details className="relative">
      <summary className={`${tacticalButton} cursor-pointer`}>Pausa</summary>
      <div className={`${tacticalPanel} absolute left-0 top-full z-10 mt-1 w-52`}>
        <label className="flex gap-2 text-xs"><input type="checkbox" checked={allow} onChange={(e) => setAllow(e.target.checked)} /> Menu normale in pausa</label>
        <button type="button" className={tacticalButton} disabled={busy} onClick={() => void run('pause',{allowNormal:allow})}>Metti in pausa</button>
      </div>
    </details>}
    {['active','paused'].includes(battle.status) && <details className="relative"><summary className={`${tacticalButton} cursor-pointer text-rose-200`}>Concludi</summary>
      <div className={`${tacticalPanel} absolute left-0 top-full z-10 mt-1 w-48`}>
        <select className={masterField} aria-label="Jingle finale" value={audioEnding} onChange={e=>setAudioEnding(e.target.value)}><option value="">Nessun jingle</option><option value="victory">Jingle vittoria</option><option value="defeat">Jingle sconfitta</option></select>
        <input className={masterField} aria-label="Esito" placeholder="Esito" value={outcome} onChange={(e) => setOutcome(e.target.value)} />
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={endScene} onChange={(e) => setEndScene(e.target.checked)} /> La scena si conclude</label>
        <button type="button" className={tacticalButton} disabled={busy} onClick={() => { if (globalThis.confirm('Concludere il combattimento?')) void run('end',{outcome,endScene,audioEnding}); }}>Termina</button>
      </div>
    </details>}
  </div>;
}

function EndRound({ battle, run, busy, onClose }: { battle: Battle; run: Run; busy: boolean; onClose: () => void }) {
  const conditions = battle.state.participants.filter((entry) => entry.active && entry.pokemon?.statusCondition && entry.pokemon.statusCondition !== 'Sano');
  return <div className="space-y-3">
    {conditions.map((entry) => <div className={tacticalPanel} key={entry.key}>
      <p className="text-sm">{entry.name} · {entry.pokemon?.statusCondition}</p>
      <QuickControls combatant={entry} run={run} busy={busy} />
      {entry.conditions?.some((condition) => condition.id === 'freeze') && <IceBreak combatant={entry} run={run} busy={busy} />}
    </div>)}
    <BattleField battle={battle} />
    <button type="button" className={tacticalButton} disabled={busy || Object.values(battle.state.pending).length>0}
      onClick={async () => { if (await run('next')) onClose(); }}>Conferma nuovo round</button>
  </div>;
}

function IceBreak({ combatant, run, busy }: { combatant: Combatant; run: Run; busy: boolean }) {
  const [attackType,setAttackType] = useState('');
  const [damage,setDamage] = useState(0);
  const frost = combatant.conditions?.find((status) => status.id === 'freeze');
  return <details className="space-y-1 text-xs"><summary>Blocco di ghiaccio · {frost?.iceHp == null ? 'integro' : `${frost.iceHp} PS`}</summary>
    <p>Registra il danno al ghiaccio dopo le difese. Una mossa superefficace contro Ghiaccio spezza il blocco subito.</p>
    <label>Tipo della mossa<select className={masterField} value={attackType} onChange={(e) => setAttackType(e.target.value)}>
      <option value="">Senza tipo</option>{Object.keys(POKEMON_TYPE_CONFIG).map((type) => <option key={type}>{type}</option>)}
    </select></label>
    <label>Danno al ghiaccio<input className={masterField} type="number" min={0} value={damage} onChange={(e) => setDamage(Number(e.target.value))} /></label>
    <button type="button" className={tacticalButton} disabled={busy} onClick={() => void run('ice_break',{key:combatant.key,attackType,damage})}>Registra tentativo</button>
  </details>;
}

function BattleSettings({ battle, run, busy,campaignClient }: { battle: Battle; run: Run; busy: boolean; campaignClient?:BoundCampaignClient }) {
  const [settings,setSettings] = useState({name:battle.name,location:battle.state.location,description:battle.state.description,notes:battle.state.notes ?? '',registerDex:battle.state.registerDex ?? false,official:battle.state.official ?? false,environmentsV6:battle.state.environment?.v6 ?? [],nightV6:battle.state.environment?.v6Night ?? false});
  const [locations,setLocations] = useState<string[]>([]);
  const [module,setModule] = useState('DEX');
  const [rule,setRule] = useState('approval');
  useEffect(() => {
    let current=true;
    const locations=campaignClient
      ? campaignClient.scoped<{locations:LocationEntry[]}>('/api/admin/locations').then(result=>result.locations)
      : fetchAdminLocations();
    void locations.then(rows=>{if(current)setLocations(rows.map(row=>row.name));}).catch(()=>{});
    return()=>{current=false;};
  }, [campaignClient]);
  return <details className={tacticalPanel}><summary className="cursor-pointer font-mono text-xs text-cyan-200">Incontro e regole dei moduli</summary>
    <form className="space-y-1" onSubmit={(event) => { event.preventDefault(); void run('settings',settings); }}>
      {([['name','Nome'],['location','Luogo'],['description','Descrizione pubblica'],['notes','Note Master']] as const).map(([key,label]) =>
        <label key={key} className="block text-xs">{label}<input className={masterField} list={key==='location' ? 'battle-locations' : undefined} value={settings[key]}
          onChange={(e) => setSettings({...settings,[key]:e.target.value})} /></label>)}
      <datalist id="battle-locations">{locations.map((location) => <option key={location}>{location}</option>)}</datalist>
      <label className="flex gap-2 text-xs"><input type="checkbox" checked={settings.registerDex} onChange={(e) => setSettings({...settings,registerDex:e.target.checked})} /> Registra scansioni nel Pokédex</label>
      <label className="flex gap-2 text-xs"><input type="checkbox" checked={settings.official} onChange={(e) => setSettings({...settings,official:e.target.checked})} /> Lotta ufficiale</label>
      <details className="space-y-1 text-xs"><summary>Ambiente per le mosse</summary>
        {battle.state.locationContext&&<div className="space-y-1 text-xs"><p>Contesto all'apertura: {battle.state.locationContext.campaignHour===null?'Tempo non impostato':campaignDeadline(battle.state.locationContext.campaignHour)}.</p><p>Ambienti proposti: {battle.state.locationContext.naturalEnvironments?.map(id=>v6Environments[id as keyof typeof v6Environments]??id).join(', ')||'Non configurati'}.</p>{battle.state.locationContext.naturalEnvironments!==null&&<button type="button" className={tacticalButton} disabled={busy} onClick={()=>setSettings(old=>({...old,environmentsV6:battle.state.locationContext!.naturalEnvironments??[]}))}>Usa proposta del luogo</button>}<p>Conferma la notte e salva le impostazioni del singolo incontro. Il luogo e il tempo non vengono modificati.</p></div>}
        <label className="flex gap-2"><input type="checkbox" checked={settings.nightV6} onChange={event=>setSettings({...settings,nightV6:event.target.checked})} /> Notte confermata</label>
        <p>Ambienti naturali (selezione multipla). Nessun bonus generale al tipo.</p>
        <div className="grid gap-1 sm:grid-cols-2">{Object.entries(v6Environments).filter(([id])=>!v6TerrainIds.includes(id)).map(([id,label])=><label key={id} className="flex items-start gap-2">
          <input type="checkbox" checked={settings.environmentsV6.includes(id)} onChange={event=>setSettings({...settings,
            environmentsV6:event.target.checked ? [...settings.environmentsV6,id] : settings.environmentsV6.filter(value=>value!==id)})} /><span>{label}{settings.environmentsV6.includes(id)&&<span className="block text-slate-400">{environmentPreview(battle.state.environment?.variantsV6?.[id])}</span>}</span>
        </label>)}</div>
        <p className="text-cyan-200">Terreno speciale attivo: {Object.entries(v6Environments).find(([id])=>id===battle.state.environment?.activeTerrainV6)?.[1]??'Nessuno'}. Modificabile dagli effetti del campo.</p>
        {!!battle.state.environment?.legacyTerrainV6?.length&&<p className="text-amber-200">Vecchie selezioni terreno conservate per verifica: {Object.entries(v6Environments).filter(([id])=>battle.state.environment?.legacyTerrainV6?.includes(id)).map(([,label])=>label).join(', ')}. Non attivano un terreno.</p>}
        <p className="text-slate-400">La notte influisce su Lucelunare secondo le regole del meteo già implementate.</p>
      </details>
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
    {module==='DEX'&&['active','paused'].includes(battle.status)&&<div className="space-y-1">
      <p className="text-xs">Autorizzazioni DEX valide per l’incontro</p>
      {Object.entries(battle.state.dexGrants??{}).flatMap(([owner,targets])=>Object.keys(targets).map(key=><div key={owner+':'+key} className="flex flex-wrap items-center gap-1 text-xs">
        <span>{battle.state.participants.find(p=>String(p.trainerId)===owner&&!p.pokemonId)?.name??('PG '+owner)} → {battle.state.participants.find(p=>p.key===key)?.name??'Bersaglio non disponibile'}</span>
        <button className={tacticalButton} disabled={busy} type="button" onClick={()=>void run('dex_revoke',{trainerId:Number(owner),targetKey:key})}>Revoca</button>
      </div>))}
    </div>}
  </details>;
}

function FieldControls({ battle, run, busy }: { battle: Battle; run: Run; busy: boolean }) {
  const [kind,setKind] = useState('Meteo');
  const [penalty,setPenalty] = useState(1);
  const [protectedKey,setProtectedKey] = useState('');
  const [name,setName] = useState('');
  const [rounds,setRounds] = useState('');
  const [team,setTeam] = useState('');
  const [secret,setSecret] = useState(false);
  const [presetId,setPresetId] = useState('');
  const [scope,setScope] = useState('global');
  const [terrainHealing,setTerrainHealing] = useState(false);
  const presets=(battle.state.fieldPresets??[]).filter(row=>row.category===kind);
  const preset=presets.find(row=>row.id===presetId);
  const active=battle.state.participants.filter(member=>member.active);
  const teams=Array.from(new Set(active.map(member=>member.team).filter(Boolean)));
  const needsTeam=scope==='team'||(presetId==='terrain-grass'&&terrainHealing);
  const needsTarget=scope==='participant';
  const resetSelection=()=>{setTeam('');setProtectedKey('');setName('');setTerrainHealing(false);setPenalty(1);setRounds('');setSecret(false);};
  const valid=!!preset&&preset.scopes.includes(scope)&&(!needsTeam||teams.includes(team))&&
    (!needsTarget||active.some(member=>member.key===protectedKey))&&(presetId!=='annotation'||!!name.trim());
  return <details className={tacticalPanel}><summary className="cursor-pointer font-mono text-xs text-cyan-200">Gestisci effetti del campo</summary>
    <form className="space-y-2" onSubmit={async (event) => {
      event.preventDefault();
      if (!valid) return;
      if (await run('field',{kind,presetId,scope,name:presetId==='annotation'?name:undefined,rounds:rounds?Number(rounds):undefined,
        team:needsTeam?team:undefined,protectedKey:needsTarget?protectedKey:undefined,secret,
        terrainHealing:presetId==='terrain-grass'&&terrainHealing,penalty:kind==='Visibilità'?penalty:undefined})) {
        setPresetId('');setScope('global');resetSelection();
      }
    }}>
      <label className="block text-xs">Categoria<select className={masterField} value={kind} onChange={event=>{setKind(event.target.value);setPresetId('');setScope('global');resetSelection();}}>
        {['Meteo','Terreno','Barriera','Copertura','Sostituto','Blocco','Protezione','Pericolo','Visibilità','Altro'].map(item=><option key={item}>{item}</option>)}
      </select></label>
      <label className="block text-xs">Effetto<select className={masterField} value={presetId} onChange={event=>{
        const next=presets.find(row=>row.id===event.target.value);setPresetId(event.target.value);setScope(next?.scopes[0]??'global');resetSelection();
      }}><option value="">Scegli un effetto</option>{presets.map(row=><option key={row.id} value={row.id}>{row.label}</option>)}</select></label>
      {preset&&<>
        <div className="space-y-1 text-xs"><p>{preset.description}</p>
          <p className="text-amber-200">{preset.baselineSupport==='manual'?'Gestione manuale: annotazione senza modificatori automatici.':'Supporto parziale: applica le regole già presenti nel motore.'}</p>
          {presetId==='cover-full'&&<p>Per un Allenatore usa Cerca/Raggiungi copertura: questo preset non concede un cambio di zona gratuito.</p>}
          {presetId==='substitute'&&<p>Configurazione Master di un sostituto già presente: nessun costo PS implicito.</p>}
        </div>
        {preset.scopes.length>1&&<label className="block text-xs">Ambito<select className={masterField} value={scope} onChange={event=>{setScope(event.target.value);setProtectedKey('');setTeam('');}}>
          {preset.scopes.map(item=><option key={item} value={item}>{item==='global'?'Campo intero':item==='team'?'Schieramento':'Partecipante'}</option>)}</select></label>}
        {presetId==='terrain-grass'&&<label className="flex gap-2 text-xs"><input type="checkbox" checked={terrainHealing} onChange={event=>{setTerrainHealing(event.target.checked);setTeam('');}}/>Attiva la cura del lato beneficiario (configurazione Master)</label>}
        {needsTeam&&<label className="block text-xs">Schieramento<select className={masterField} value={team} onChange={event=>setTeam(event.target.value)}><option value="">Scegli lato</option>{teams.map(side=><option key={side}>{side}</option>)}</select></label>}
        {needsTarget&&<label className="block text-xs">Partecipante<select className={masterField} value={protectedKey} onChange={event=>setProtectedKey(event.target.value)}><option value="">Scegli partecipante</option>
          {active.filter(member=>!['substitute','block-switch'].includes(presetId)||member.pokemonId).map(member=><option key={member.key} value={member.key}>{member.name||member.publicName}</option>)}</select></label>}
        {presetId==='annotation'&&<label className="block text-xs">Annotazione<input className={masterField} maxLength={120} value={name} onChange={event=>setName(event.target.value)}/></label>}
        {kind==='Visibilità'&&<label className="block text-xs">Penalità ai tiri<input className={masterField} type="number" min={1} max={6} required value={penalty} onChange={event=>setPenalty(Number(event.target.value))}/></label>}
        <label className="block text-xs">Durata in round (vuoto: fino alla rimozione)<input className={masterField} type="number" min={1} max={100} value={rounds} onChange={event=>setRounds(event.target.value)}/></label>
        <label className="flex gap-2 text-xs"><input type="checkbox" checked={secret} onChange={event=>setSecret(event.target.checked)}/>Segreto</label>
      </>}
      <button className={tacticalButton} type="submit" disabled={busy||!valid}>Aggiungi effetto</button>
    </form>
    {Object.values(battle.state.effects).map(entry=><div key={entry.key} className="flex flex-wrap items-center gap-2 text-xs">
      <span>{entry.name} · {entry.rounds??'∞'} round{entry.team?' · '+entry.team:''}{entry.secret?' · Segreto':''}</span>
      <button className={tacticalButton} type="button" disabled={busy} onClick={()=>void run('field',{key:entry.key,remove:true})}>Rimuovi</button>
    </div>)}
  </details>;
}

function AddCombatant({ trainers, run, busy,campaignClient }: { trainers: AdminTrainerListRow[]; run: Run; busy: boolean; campaignClient?:BoundCampaignClient }) {
  const [pokemon,setPokemon] = useState<Awaited<ReturnType<typeof fetchAdminAllPokemon>>>([]);
  const [error,setError] = useState('');
  const [query,setQuery] = useState('');
  const [team,setTeam] = useState('');
  const [reserve,setReserve] = useState(false);
  const [visible,setVisible] = useState(false);
  const [kind,setKind] = useState<'pokemon' | 'trainer'>('pokemon');
  const rows = kind==='pokemon' ? pokemon.map((row) => ({id:Number(row.dbId),trainerId:row.trainerId,name:String(row.name),detail:`${row.species ?? ''} · ${row.trainerName ?? 'Selvatico'}`,
    photo:getPokemonSpriteUrl(row.dexNumber,row.species,row.spriteUrl)})) : trainers.filter((row) => !Number(row.is_archived)).map((row) => ({
      id:row.id,name:row.name,detail:row.trainer_type,photo:row.image_url}));
  useEffect(() => {
    let current = true;
    const roster=campaignClient
      ? campaignClient.scoped<{pokemon:PokemonMember[]}>('/api/admin/pokemon').then(result=>result.pokemon)
      : fetchAdminAllPokemon();
    void roster.then((rows) => { if (current) setPokemon(rows); })
      .catch((reason) => { if (current) setError(String(reason)); });
    return () => { current = false; };
  }, [campaignClient]);
  return <details open className="rounded-xl border border-cyan-700/40 p-2">
    <summary className="cursor-pointer font-mono text-xs text-cyan-200">Aggiungi partecipante o rinforzo</summary>
    <div className="grid grid-cols-2 gap-2 text-xs">
      <label>Schieramento<input className={masterField} value={team} onChange={(e) => setTeam(e.target.value)} /></label>
      <label>Tipo<select className={masterField} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
        <option value="pokemon">Pokémon</option><option value="trainer">Allenatore PG / PNG</option></select></label>
    </div>
    <div className="my-2 flex flex-wrap gap-2 text-xs">
      <label><input type="checkbox" checked={reserve} onChange={(e) => setReserve(e.target.checked)} /> Riserva</label>
      <label><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} /> Visibile ai giocatori</label>
    </div>
    <input type="search" className={masterField} aria-label="Cerca partecipante" placeholder="Cerca per nome, specie o proprietario" value={query} onChange={(e) => setQuery(e.target.value)} />
    {error && <p role="alert">{error}</p>}
    <div className="mt-2 grid max-h-48 gap-1 overflow-auto">
      {rows.filter((row) => `${row.name} ${row.detail}`.toLowerCase().includes(query.toLowerCase())).slice(0,24).map((row) => <button key={row.id} type="button"
        className={`${tacticalButton} justify-start text-left`} disabled={busy || !team.trim()} onClick={() => void run('add',{kind,sourceId:row.id,trainerId:'trainerId' in row?row.trainerId:undefined,team,reserve,visible})}>
        {row.photo && <img src={row.photo} alt="" className="size-9 object-contain" />}<span>{row.name}<small className="block text-slate-400">{row.detail}</small></span>
      </button>)}
    </div>
  </details>;
}

function ParticipantControls({ battle, combatant, run, busy, official, activeTurn }: { battle: Battle; combatant: Combatant; run: Run; busy: boolean; official?: boolean; activeTurn: boolean }) {
  const identityName = combatant.pokemon?.name || combatant.name;
  const unidentified = 'Soggetto non identificato';
  const [hp,setHp] = useState(combatant.pokemon?.hpCurrent ?? 0);
  const [will,setWill] = useState(combatant.pokemon?.willCurrent ?? 0);
  const [condition,setCondition] = useState('');
  const [loved,setLoved] = useState('');
  const [disabledMove,setDisabledMove] = useState(0);
  const [initiative,setInitiative] = useState(combatant.initiative?.toString() ?? '');
  const [description,setDescription] = useState(combatant.appearance ?? '');
  const [outOfRange,setOutOfRange] = useState(combatant.outOfRange ?? []);
  const [manualOutOfRange,setManualOutOfRange]=useState(Boolean(combatant.manualOutOfRange));
  useEffect(()=>setManualOutOfRange(Boolean(combatant.manualOutOfRange)),[combatant.key,combatant.manualOutOfRange]);
  const [identity,setIdentity] = useState(combatant.publicName || (identityName ? unidentified : ''));
  const [visible,setVisible] = useState(combatant.visible ?? false);
  const [modifier,setModifier] = useState('');
  const [source,setSource] = useState('');
  useEffect(() => { setHp(combatant.pokemon?.hpCurrent ?? 0); setWill(combatant.pokemon?.willCurrent ?? 0); },
    [combatant.pokemon?.hpCurrent,combatant.pokemon?.willCurrent,combatant.pokemon?.statusCondition]);
  useEffect(() => { setInitiative(combatant.initiative?.toString() ?? ''); }, [combatant.initiative]);
  return <details open className={tacticalPanel}><summary className="cursor-pointer font-mono text-xs text-cyan-200">Controlli · {combatant.name}</summary>
    <form className="space-y-2" onSubmit={(event) => {
      event.preventDefault();
      void run('participant',{key:combatant.key,initiative:initiative === '' ? undefined : Number(initiative),appearance:description,publicName:identity,visible,outOfRange,manualOutOfRange,
        ...(combatant.pokemon ? {
          hp: hp !== combatant.pokemon.hpCurrent ? hp : undefined,
          will: will !== combatant.pokemon.willCurrent ? will : undefined,
        } : {})});
    }}>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={manualOutOfRange} onChange={event=>setManualOutOfRange(event.target.checked)}/> Fuori portata generale</label>
      {combatant.pokemon && <details className="text-xs">
        <summary className="cursor-pointer text-cyan-200">Pokémon fuori portata per questo utilizzatore</summary>
        <div className="grid max-h-32 gap-1 overflow-auto sm:grid-cols-2">
          {battle.state.participants.filter(member=>member.key!==combatant.key && member.isPokemon).map(member=>
            <label key={member.key} className="flex items-center gap-1">
              <input type="checkbox" checked={outOfRange.includes(member.key)} onChange={event=>setOutOfRange(event.target.checked ?
                [...outOfRange,member.key] : outOfRange.filter(key=>key!==member.key))} /> {member.name || member.publicName}
            </label>)}
        </div>
      </details>}
      <div className="grid grid-cols-2 gap-2 text-xs">
        {combatant.pokemon && <>
          <label>PS<input className={masterField} type="number" min={0} max={combatant.pokemon.hpMax} value={hp} onChange={(e) => setHp(Number(e.target.value))} /></label>
          <label>Volontà<input className={masterField} type="number" min={0} max={combatant.pokemon.willMax} value={will} onChange={(e) => setWill(Number(e.target.value))} /></label>
        </>}
        <label>Iniziativa<input className={masterField} type="number" value={initiative} onChange={(e) => setInitiative(e.target.value)} /></label>
        <label>Identità pubblica{identityName
          ? <select className={masterField} value={identity} onChange={(e) => setIdentity(e.target.value)}>
            {identity !== unidentified && identity !== identityName && <option value={identity} disabled>{identity}</option>}
            <option value={unidentified}>{unidentified}</option>
            <option value={identityName}>{identityName}</option>
          </select>
          : <input className={masterField} value={identity} onChange={(e) => setIdentity(e.target.value)} />}
        </label>
        <label>Stato pubblico<input className={masterField} value={description} onChange={(e) => setDescription(e.target.value)} /></label>

        <label className="flex items-center gap-2"><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} /> Visibile ai giocatori</label>
      </div>
      <div className="flex flex-wrap gap-1">
        <button className={tacticalButton} type="submit" disabled={busy}>Salva scheda</button>
        {combatant.pokemon && <button className={tacticalButton} type="button" disabled={busy} onClick={() => void run('participant',{key:combatant.key,rollInitiative:true})}>Tira iniziativa</button>}
        {combatant.trainerId && !combatant.pokemon && combatant.active && !official && <button className={tacticalButton} type="button" disabled={busy}
          onClick={() => {
            const next=combatant.pendingArena!==undefined?Boolean(combatant.inArena):!combatant.inArena;
            if(combatant.pendingArena===undefined&&!next&&!globalThis.confirm('Confermi che è disponibile una zona sicura?'))return;
            void run('participant',{key:combatant.key,inArena:next});
          }}>{combatant.pendingArena!==undefined?'Annulla cambio zona':combatant.inArena?'Torna nell’Area Allenatore'+(battle.status==='draft'?'':' dal prossimo round'):'Entra nella mischia'+(battle.status==='draft'?'':' dal prossimo round')}</button>}
        {(combatant.coverRef||combatant.coverLocated)&&['active','paused'].includes(battle.status)&&<button className={tacticalButton} type="button" disabled={busy} onClick={()=>{
          const coverRef=combatant.coverRef??combatant.coverLocated;
          if(coverRef&&globalThis.confirm('Rendere questo riparo non disponibile a tutti gli allenatori?'))void run('invalidate_cover',{coverRef});
        }}>Riparo distrutto / non disponibile</button>}
        <button className={tacticalButton} type="button" disabled={busy} onClick={() => void run('participant',{key:combatant.key,active:!combatant.active})}>
          {combatant.active ? 'Ritira' : 'Manda in campo'}</button>
      </div>
    </form>
    {Object.entries(combatant.abilityChoices ?? {}).map(([ability,entry]) =>
      <CombatAbilityChoice key={ability} combatantKey={combatant.key} ability={ability} label={entry.label}
        options={Object.entries(entry.options)} numeric={entry.numeric} run={run} busy={busy} />)}
    {combatant.obedience === 'high' && <p className="text-xs text-amber-200">Disobbedienza estrema · il Master decide in base alla natura.</p>}
    {combatant.obedience === 'low' && (combatant.obeying == null ?
      <button type="button" className={tacticalButton} disabled={busy || !combatant.active} onClick={() => void run('obedience',{key:combatant.key})}>
        <Dices size={14} /> Prova di Lealtà · 3 successi
      </button> : <p className="text-xs text-cyan-200">{combatant.obeying ? 'Obbedisce per il round' : 'Agisce secondo natura'}</p>)}
    {combatant.pokemon && <section className="space-y-2 border-t border-slate-800 pt-2">
      <h4 className={tacticTitle}>Condizioni</h4>
      {!combatant.conditions?.length && <p className="text-xs text-slate-400">Nessuna condizione attiva</p>}
      {combatant.conditions?.map((status) => <div key={status.id} className="space-y-1 text-xs">
        <ConditionBadge condition={status} />
        <p>{status.origin} · {status.category}{status.round != null && ` · dal round ${status.round}`}
          {status.damage > 0 && ` · ${status.damage} danni a fine round`}{status.growth > 0 && ` · +${status.growth} per round`}
        </p>
        <div className="flex flex-wrap gap-1">
          {['sleep','burn','majorBurn','severeBurn','attraction'].includes(status.id) &&
            <button type="button" className={tacticalButton} disabled={busy || !activeTurn}
              onClick={() => void run('condition_check',{key:combatant.key,condition:status.id})}>
              <Dices size={14} /> Recupero · {status.successes}/{status.recovery}
            </button>}
          <button type="button" className={tacticalButton} disabled={busy}
            onClick={() => void run('condition_edit',{key:combatant.key,condition:status.id,remove:true})}>Rimuovi {status.label}</button>
        </div>
      </div>)}
      <label className="block text-xs">Aggiungi condizione<select className={masterField} value={condition} onChange={(e) => setCondition(e.target.value)}>
        <option value="">Scegli condizione</option>
        {Object.entries(battle.state.conditionCatalog ?? {}).map(([id,label]) => <option value={id} key={id}>{label}</option>)}
      </select></label>
      {condition === 'attraction' && <label className="block text-xs">Soggetto amato<select className={masterField} value={loved} onChange={(e) => setLoved(e.target.value)}>
        <option value="">Scegli combattente</option>{battle.state.participants.filter((entry) => entry.key !== combatant.key).map((entry) => <option key={entry.key} value={entry.key}>{entry.name}</option>)}
      </select></label>}
      {condition === 'disable' && <label className="block text-xs">Mossa inibita<select className={masterField} value={disabledMove} onChange={(e) => setDisabledMove(Number(e.target.value))}>
        <option value={0}>Scegli mossa</option>{combatant.pokemon.moves?.filter((move) => move.isLearned).map((move) => <option key={move.id} value={move.id}>{move.name}</option>)}
      </select></label>}
      <button type="button" className={tacticalButton} disabled={busy || !condition || (condition==='attraction' && !loved) || (condition==='disable' && !disabledMove)}
        onClick={() => void run('condition_edit',{key:combatant.key,condition,loved,moveId:disabledMove})}>Applica condizione</button>
    </section>}
    <form className="space-y-2 border-t border-slate-800 pt-2" onSubmit={async (event) => {
      event.preventDefault();
      if (await run('participant',{key:combatant.key,modifiers:[...combatant.modifiers ?? [],`${modifier.trim()} · ${source.trim()}`]})) {
        setModifier(''); setSource('');
      }
    }}>
      <h4 className={tacticTitle}>Modificatori temporanei</h4>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <label>Modificatore<input className={masterField} maxLength={80} required value={modifier} onChange={(e) => setModifier(e.target.value)} /></label>
        <label>Fonte<input className={masterField} maxLength={60} required value={source} onChange={(e) => setSource(e.target.value)} /></label>
      </div>
      <button className={tacticalButton} disabled={busy || !modifier.trim() || !source.trim()}>Aggiungi modificatore</button>
      {combatant.modifiers?.map((value,index) => <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-900 p-2 text-sm" key={`${value}-${index}`}>
        <span>{value}</span><button className={tacticalButton} type="button" disabled={busy}
          onClick={() => void run('participant',{key:combatant.key,modifiers:combatant.modifiers!.filter((_, position) => position !== index)})}
          aria-label={`Rimuovi ${value}`}><Trash2 size={14} /></button>
      </div>)}
    </form>
  </details>;
}

function CombatAbilityChoice({ combatantKey, ability, label, options, numeric, run, busy }: {
  combatantKey: string; ability: string; label: string; options: Array<[string,string]>; numeric?: boolean; run: Run; busy: boolean;
}) {
  const [choice,setChoice] = useState('');
  return <form className="flex flex-wrap items-end gap-2 text-xs" onSubmit={(event) => {
    event.preventDefault();
    void run('ability_choice',{key:combatantKey,ability,choice});
  }}>
    {options.length > 0 && <label>{label}<select className={masterField} value={choice} onChange={(event) => setChoice(event.target.value)}>
      <option value="">Scegli</option>
      {options.map(([value,name]) => <option key={value} value={value}>{name}</option>)}
    </select></label>}
    {numeric && <label>{label}<input className={masterField} type="number" step="any" min={0} required
      value={choice} onChange={(event) => setChoice(event.target.value)} /></label>}
    <button className={tacticalButton} disabled={busy || ((numeric || options.length > 0) && !choice)}>
      {numeric || options.length ? 'Applica' : label}
    </button>
  </form>;
}

function CampaignResolution({action,battle,run,busy}:{action:Pending;battle:Battle;run:Run;busy:boolean}){
  const [roll,setRoll]=useState<Roll>({...emptyRoll,successes:undefined});
  const [seal,setSeal]=useState<Roll>({...emptyRoll,successes:undefined});
  const [reserve,setReserve]=useState(false);
  const target=action.targets[0];
  const move=action.kind==='move';
  const reaction=target?action.responsesByTarget?.[target]:undefined;
  const staged=target?action.damageByTarget?.[target]:undefined;
  const linked=Object.values(battle.state.pending).some(entry=>entry.reactionTo===action.id&&entry.reactionTiming!=='late');
  const needsDefense=move&&action.roll?.passed&&target&&!reaction&&!linked;
  const needsDamage=move&&action.roll?.passed&&target&&!linked&&reaction&&!reaction.passed&&!staged&&!isSupportMove(action.move?.category);
  const canConfirm=move
    ? Boolean(action.roll&&(!action.roll.passed||target&&!linked&&(reaction?.passed||staged||isSupportMove(action.move?.category))))
    : action.kind!=='capture'||!action.roll?.passed||isRollReady(seal);
  const stage=(kind:'roll_accuracy'|'roll_damage')=>run(kind,{pendingId:action.id,targetKey:target,roll});
  const decide=(decision:'confirm'|'cancel')=>run('resolve',{
    pendingId:action.id,decision,...(move&&target?{targetKey:target}:{}),
    ...(decision==='confirm'&&action.kind==='capture'&&action.roll?.passed?{captureRoll:seal,reserve}:{}),
  });
  return <section className="space-y-2" aria-label="Risoluzione CAM">
    <h4 className={tacticTitle}>{action.label}</h4>
    {action.roll&&<RollLine roll={action.roll}/>}
    {linked&&<p>Risolvi prima la risposta del bersaglio.</p>}
    {needsDefense&&<button type="button" className={tacticalButton} disabled={busy}
      onClick={()=>void run('submit',{kind:'noDefense',key:target,reactionTo:action.id})}>Registra nessuna risposta</button>}
    {move&&!action.roll&&target&&<>
      <RollEditor roll={roll} onChange={setRoll} title="Precisione"/>
      <button type="button" className={tacticalButton} disabled={busy||!isRollReady(roll)} onClick={()=>void stage('roll_accuracy')}>Registra precisione</button>
    </>}
    {needsDamage&&<>
      <RollEditor roll={roll} onChange={setRoll} title="Danno" damage/>
      <button type="button" className={tacticalButton} disabled={busy||!isRollReady(roll)} onClick={()=>void stage('roll_damage')}>Registra danno</button>
    </>}
    {staged&&<p>Danno registrato · {staged.damage} PS</p>}
    {action.kind==='capture'&&action.roll?.passed&&<>
      <RollEditor roll={seal} onChange={setSeal} title="Sigillo Poké Ball"/>
      <label className="flex items-center gap-2"><input type="checkbox" checked={reserve} onChange={event=>setReserve(event.target.checked)}/> Invia alla riserva</label>
    </>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className={tacticalButton} disabled={busy||!canConfirm} onClick={()=>void decide('confirm')}>Conferma esito</button>
      <button type="button" className={tacticalButton} disabled={busy} onClick={()=>void decide('cancel')}>Annulla azione</button>
    </div>
  </section>;
}
function DisobedienceDecision({action,battle,run,busy}:{action:Pending;battle:Battle;run:Run;busy:boolean}) {
  const [replace,setReplace]=useState(false);
  const pokemon=battle.state.participants.find(entry=>entry.key===action.key);
  const decide=(choice:string,replacement?:Record<string,unknown>)=>run('disobedience_decision',{pendingId:action.id,choice,replacement});
  return <section className="space-y-3" aria-label="Decisione disobbedienza">
    <p className={tacticTitle}>Disobbedienza · {pokemon?.name}</p>
    <p className="text-sm">{action.disobedience?.level==='high'?'Alta':'Bassa · prova di Lealtà fallita'} · Natura {action.disobedience?.nature??'non indicata'}</p>
    <p className="text-sm">Ordine · {action.move?.name??action.disobedience?.requestedKind}</p>
    <p className="text-sm">Bersagli · {action.targets.map(key=>battle.state.participants.find(entry=>entry.key===key)?.name??key).join(', ')||'Nessuno'}</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={tacticalButton} disabled={busy} onClick={()=>void decide('execute')}>Esegui comunque l’ordine</button>
      <button type="button" className={tacticalButton} disabled={busy} onClick={()=>setReplace(value=>!value)}>Sostituisci azione o bersagli</button>
      <button type="button" className={tacticalButton} disabled={busy} onClick={()=>void decide('lose')}>Perdi l’azione</button>
    </div>
    {replace&&pokemon&&<BattleActions battle={battle} combatant={pokemon} master busy={busy} deferResources
      initialKind={action.disobedience?.requestedKind} initialTarget={action.targets[0]} initialReaction={action.reactionTo}
      execute={(command,body)=>command==='submit'?decide('replace',body):Promise.resolve(false)}/>}
  </section>;
}

function AttackResolution({ action, battle, run, busy }: { action: Pending; battle: Battle; run: Run; busy: boolean }) {
  const [defender, setDefender] = useState('');
  const [response, setResponse] = useState('');
  const pending = Object.values(battle.state.pending);
  const attacking = battle.state.participants.find((entry) => entry.key === action.key);
  const subject = !action.responsesByTarget?.[defender] && !action.damageByTarget?.[defender] &&
    action.availableDefenses?.[defender]?.length!==0 && battle.state.participants.find(entry=>entry.key===defender);
  const defenseOptions = action.availableDefenses?.[defender] ?? (action.move?.abilityCannotEvadeTargets?.includes(defender)
    ? action.defenseOptions?.filter((option) => option !== 'evade')
    : action.defenseOptions);
  const selectedResponse = pending.find((entry) => entry.id === response);
  const nameOf = (key: string) => battle.state.participants.find((entry) => entry.key === key)?.name ?? key;
  if(action.askFate)return <FateDecisions master battle={battle} run={run} busy={busy}/>;
  if(action.kind==='disobedience')return <DisobedienceDecision action={action} battle={battle} run={run} busy={busy}/>;
  if (action.kind !== 'move') {
    const replies = pending.filter((entry) => entry.reactionTo === action.id);
    return <div className="space-y-2">
      {selectedResponse ? <>
        <button type="button" className={tacticalButton} onClick={() => setResponse('')}>Torna alla reazione</button>
        <AttackResolution key={selectedResponse.id} action={selectedResponse} battle={battle} run={run} busy={busy} />
      </> : <>
        {replies.map((reply) => <button type="button" className={tacticalButton} key={reply.id} onClick={() => setResponse(reply.id)}>
          <Shield size={14} /> {reply.label}
        </button>)}
        <ResolveForm action={action} battle={battle} run={run} busy={busy} />
      </>}
    </div>;
  }
  return <div className="space-y-3">
    <div className={tacticalPanel}>
      <h4 className={tacticTitle}><Swords size={16} /> {action.move?.name || action.label}</h4>
      <p className="text-sm text-slate-300">{attacking?.name} → {action.targets.map(nameOf).join(', ')}</p>
      {action.roll?.passed && <ul className="grid gap-1.5">
        {action.targets.map((key) => {
          const linked = pending.filter((item) => item.reactionTo === action.id && item.key === key);
          const outcome = action.responsesByTarget?.[key];
          return <li key={key} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 p-2 text-sm">
            <span>{nameOf(key)}</span>
            {linked.map((entry) => <button type="button" className={tacticalButton} key={entry.id}
              onClick={() => { setDefender(''); setResponse(entry.id); }}><Shield size={14} /> {entry.label}</button>)}
            {outcome && <span className="text-xs text-cyan-200">{outcome.kind === 'noDefense' ? 'Nessuna risposta'
              : outcome.kind === 'evade' ? (outcome.passed ? 'Evasione riuscita' : 'Evasione fallita')
                : ['clash','specialClash'].includes(outcome.kind) ? (outcome.passed ? 'Contrasto riuscito' : 'Contrasto fallito') : 'Reazione registrata'}</span>}
            {!action.askFate && action.availableDefenses?.[key]?.length!==0 && !linked.length && !outcome && !action.damageByTarget?.[key] && <button type="button" className={tacticalButton}
              onClick={() => { setResponse(''); setDefender(key); }}>Decidi risposta</button>}
          </li>;
        })}
      </ul>}
    </div>
    {selectedResponse && <AttackResolution key={selectedResponse.id} action={selectedResponse} battle={battle} run={run} busy={busy} />}
    {subject && action.targets.includes(subject.key) && !action.responsesByTarget?.[subject.key] && <div className={tacticalPanel}>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={tacticalButton} disabled={busy} onClick={async () => {
          if (await run('submit',{kind:'noDefense',key:subject.key,reactionTo:action.id})) setDefender('');
        }}>Nessuna risposta</button>
        <button type="button" className={tacticalButton} onClick={() => setDefender('')}>Torna alla mossa</button>
      </div>
      <BattleActions key={subject.key} master battle={battle} combatant={subject} initialKind={defenseOptions?.[0] ?? (defenseOptions ? 'react' : 'evade')} initialReaction={action.id} defenseOptions={defenseOptions}
        execute={async (kind, data) => {
          const ok = await run(kind,data);
          if (ok && kind === 'submit') setDefender('');
          return ok;
        }} busy={busy} />
    </div>}
    {!selectedResponse && !subject && <ResolveForm key={action.targets.join('-')} action={action} battle={battle} run={run} busy={busy} />}
    {selectedResponse && <button type="button" className={tacticalButton} onClick={() => setResponse('')}>Torna alla mossa</button>}
  </div>;
}

function ResolveForm({ action, battle, run, busy }: { action?: Pending; battle: Battle; run: Run; busy: boolean }) {
  const [target,setTarget] = useState(action?.targets[0] ?? '');
  const [coverRef,setCoverRef]=useState('');
  const [coverDifficulty,setCoverDifficulty]=useState(1);
  const [coverSuccesses,setCoverSuccesses]=useState('');
  const [coverDigital,setCoverDigital]=useState(true);
  const [source,setSource] = useState('');
  const [label,setLabel] = useState('');
  const [note,setNote] = useState('');
  const [damage,setDamage] = useState('');
  const [damageSource,setDamageSource] = useState('');
  const [heal,setHeal] = useState('');
  const [publicEvent,setPublic] = useState(false);
  const [counts,setCounts] = useState(action?.kind !== 'pass' &&
    (action?.kind !== 'module' || battle.state.moduleRules[action.module ?? ''] === 'action'));
  const [consume,setConsume] = useState(false);
  const [fieldChoices,setFieldChoices] = useState<Record<string,boolean>>({});
  const [jumpFly,setJumpFly] = useState('');
  useEffect(() => { setFieldChoices({}); setJumpFly(''); }, [action?.id]);
  const [activateHealing,setActivateHealing] = useState(!action?.mechanismV6);
  const [absorbHealing,setAbsorbHealing] = useState(true);
  const [counterAbsorbHealing,setCounterAbsorbHealing] = useState(true);
  const [contactDice,setContactDice] = useState(false);
  const [counterContactDice,setCounterContactDice] = useState(false);
  const [holdBackDamage,setHoldBackDamage] = useState(false);
  const [skipAdditionalEffects,setSkipAdditionalEffects] = useState(false);
  const [captureDefended,setCaptureDefended] = useState(false);
  const [captureEscape,setCaptureEscape] = useState(false);
  const [captureEscapePool,setCaptureEscapePool] = useState(0);
  const [captureEscapeDifficulty,setCaptureEscapeDifficulty] = useState(1);
  const [captureBroken,setCaptureBroken] = useState(false);
  const [capturePool,setCapturePool] = useState(4);
  const [captureNight,setCaptureNight]=useState(false),[captureCave,setCaptureCave]=useState(false),[captureWeightKg,setCaptureWeightKg]=useState(0);
  const [captureDifficulty,setCaptureDifficulty] = useState(1);
  const [seal,setSeal] = useState<Roll>({...emptyRoll,mode:'digital',successes:undefined,formula:'Efficacia del sigillo'});
  const [reserve,setReserve] = useState(true);
  const isDeployment = action?.kind === 'deploy' || action?.kind === 'switch' || action?.kind === 'withdraw';
  const isMove = action?.kind === 'move';
  const support = isMove && (isSupportMove(action.move?.category) || action.chargePreparation);
  const actingCombatant = battle.state.participants.find((item) => item.key === action?.key);
  const minimumAccuracy = nextBattleActionDifficulty(actingCombatant);
  const attacker = actingCombatant?.pokemon;
  const willReroll = actingCombatant?.will?.roundMode === 'reroll';
  const estimateAccuracy = explainPokeroleMoveDicePool({formula:action?.move?.accuracyFormula ?? undefined,stats:attacker?.stats,skills:attacker?.skills});
  const skillPool=action?.deferredSkill ? (actingCombatant?.trainerSkills?.[action.deferredSkill.id]?.pool ?? 0) +
    Math.min(6,Object.values(action.maneuverHelp ?? {}).reduce((sum,dice)=>sum+dice,0)) : undefined;
  const [precision,setPrecision] = useState<Roll>({...emptyRoll,mode:'digital',pool:Math.max(0,action?.accuracyBase ?? skillPool ?? estimateAccuracy?.total ?? action?.move?.accuracyDice ?? 0),
    successes:undefined,formula:action?.move?.accuracyFormula ?? action?.deferredSkill?.formula ?? ''});
  const estimate = explainPokeroleMoveDicePool({formula:action?.move?.damageFormula ?? undefined,stats:attacker?.stats,skills:attacker?.skills});
  const [damageRoll,setDamageRoll] = useState<Roll>({...emptyRoll,mode:'digital',successes:undefined,formula:action?.move?.damageFormula ?? ''});
  const baseDamagePool = action?.damageBase ?? estimate?.total ?? action?.move?.damageDice;
  const [beforeDefense,setBeforeDefense] = useState(baseDamagePool == null ? '' : String(Math.max(0,baseDamagePool)));
  const [effect,setEffect] = useState('');
  const [situational,setSituational] = useState(0);
  const [sheerForce,setSheerForce] = useState(false);
  const [drainTarget,setDrainTarget] = useState(false);
  const [applyOblivious,setApplyOblivious] = useState(false);
  const [recycleEvent,setRecycleEvent] = useState('');
  const [recycleTarget,setRecycleTarget] = useState('');
  const [repeatRecycle,setRepeatRecycle] = useState(false);
  const [teaToken,setTeaToken] = useState('');
  const [teaQuantities,setTeaQuantities] = useState<Record<number,number>>({});
  const teaPreview = action?.teaByTarget?.[target];
  useEffect(() => { setRecycleEvent(''); setRecycleTarget(''); setRepeatRecycle(false); setTeaToken(''); setTeaQuantities({}); }, [action?.id,target]);
  const [manualBerry,setManualBerry] = useState(false);
  const [throwOnFailure,setThrowOnFailure] = useState(false);
  const [lostItemOnField,setLostItemOnField] = useState(false);
  useEffect(() => { setManualBerry(false); setThrowOnFailure(false); setLostItemOnField(false); }, [action?.id,target]);
  const [switcherChoice,setSwitcherChoice] = useState('');
  const [switcherDecoyException,setSwitcherDecoyException] = useState(false);
  const switcher = action?.switcherByTarget?.[target];
  useEffect(() => { setSwitcherChoice(''); setSwitcherDecoyException(false); }, [action?.id,target]);
  const stab = action?.damageBonuses?.stab ?? 0;
  const baseCritical = action?.damageBonuses?.critical ?? 0;
  const fixedDamage = action?.fixedDamage;
  const staged = action?.damageByTarget?.[target];
  const response = action?.responsesByTarget?.[target];
  const awaitingDefense = !!action && (action.waitingForReaction || Object.values(battle.state.pending).some((entry) => entry.reactionTo === action.id && entry.reactionTiming !== 'late' && entry.key === target));
  const blocked = action?.blockedByTarget?.[target] ?? (response?.passed && response.kind==='evade'?'evade':
    response?.passed && ['clash','specialClash'].includes(response.kind)?'clash':null);
  const needsReply = battle.state.combatRules?.autoRoll && !!action?.availableDefenses?.[target]?.length && !response && !staged;
  const defensive = action && ['noDefense','evade','clash','specialClash'].includes(action.kind);
  const needsPrecision = isMove && (!action.roll || !action.targets.length);
  const passed = action?.roll?.passed === true && !action.fieldByTarget?.[target]?.missed;
  const capture = action?.capture;
  const isCapture = action?.kind === 'capture';
  const structuredPool=capture?.itemProfile?.effects.reduce((pool,e)=>{
    if(e.kind==='sealDice') return pool+(e.amount ?? 0);
    if(e.kind==='sealDiceFromTargetStat') return pool+Math.min(e.maxDice ?? 9,capture.targetDex ?? 0);
    if(e.kind==='sealDiceByWeight') return pool+Math.min(e.maxBonus ?? 5,Math.floor((capture.targetWeightKg ?? captureWeightKg)/(e.per ?? 25))*(e.amount ?? 1));
    if(e.kind==='sealDiceIfContext') return pool+((e.context==='night' ? captureNight : captureCave) ? e.amount ?? 0 : 0);
    if(e.kind==='sealDiceByRound') return pool+Math.max(0,(e.firstRound ?? 9)+((capture.round ?? 1)-1)*(e.step ?? -2));
    return pool;
  },0);
  const guaranteedSeal=capture?.itemProfile?.effects.some(e=>e.kind==='guaranteedSeal');
  const sealRoll = {...seal,pool:structuredPool ?? capture?.pool ?? capturePool,difficulty:capture?.difficulty ?? captureDifficulty,automatic:capture?.bonus ?? 0};
  const needsSeal = isCapture && action.roll?.passed && !captureDefended;
  const canConfirm = !awaitingDefense && (isCapture ? Boolean(action.roll) && (!needsSeal || guaranteedSeal || isRollReady(sealRoll)) : !isMove && (!action?.deferredSkill || Boolean(action.roll)) || Boolean(target) && !needsPrecision && passed && !needsReply && (support || !!blocked || Boolean(staged)));
  const targetMember = battle.state.participants.find((entry) => entry.key === target);
  const victim = targetMember?.pokemon;
  const special = ['special','speciale'].includes(action?.move?.category?.toLowerCase() ?? '');
  const field = action?.fieldByTarget?.[target];
  const absorption = staged ? staged.details.abilityImmunity : field?.absorption;
  const canAbsorb = ['Assorbacqua','Assorbivolt','Pellearsa','Mangiaterra'].includes(absorption ?? '');
  const damageRule=battle.state.combatRules?.damageMode??'standard';
  const rollDamage=damageRule==='standard'||damageRule==='lucky';
  const lucky=action?.lucky;
  const rawCritical = field?.criticalBlocked ? 0 : Math.max(baseCritical,field?.forcedCritical ?? 0);
  const critical=lucky?Math.min(1,rawCritical):rawCritical;
  const analytic = field?.analytic ?? 0;
  const defense = field?.defense ?? (special ? victim?.derived?.specialDefense : victim?.derived?.defense) ?? 0;
  const abilityDice = action?.abilityDice ?? 0;
  const conditionalDice = Object.entries(action?.conditionalDamageDice ?? {});
  const extraDice = conditionalDice.reduce((sum,[,amount]) => sum + amount,0) + (sheerForce && (action?.sheerForceAvailable || action?.sheerForceItemAvailable) && !action.sheerForce ? 2 : 0);
  const ladder = action?.damageLadder;
  const poolSize=(dice:number)=>Math.min(100,lucky?Math.max(0,dice):Math.max(1,dice-defense));
  const repeatPool = ladder && poolSize( ladder.before + Object.values(ladder.modifiers).reduce((sum,value) => sum + value,0) - (ladder.modifiers.critical ?? 0) - (ladder.modifiers.Ponderazione ?? 0) - (ladder.modifiers.Peso ?? 0) - (ladder.modifiers.Antagonismo ?? 0) - (ladder.modifiers.Imprudenza ?? 0) - (ladder.modifiers.Maturazione ?? 0) - (ladder.modifiers['Mossa e strumento tenuto'] ?? 0) + (field?.itemMoveDice ?? 0) + (field?.abilityDice ?? 0) + (field?.rivalryDice ?? 0) + (field?.unawareDice ?? 0) + (field?.ripenDice ?? 0) + critical + analytic);
  const calculatedPool = repeatPool != null ? Math.max(0,repeatPool - (ladder?.roll.pool ?? 0)) :
    beforeDefense === '' ? null : poolSize(Number(beforeDefense) + abilityDice + extraDice + (field?.itemMoveDice ?? 0) + (field?.abilityDice ?? 0) + (field?.rivalryDice ?? 0) + (field?.unawareDice ?? 0) + (field?.ripenDice ?? 0) + (field?.dice ?? 0) + situational + stab + critical + analytic);
  const damageInput = {...damageRoll,mode:ladder?.parental?.[0].mode ?? ladder?.roll.mode ?? damageRoll.mode,pool:calculatedPool ?? damageRoll.pool};
  const strongerTarget = fixedDamage == null && (action?.highestDefense ?? defense) > defense + baseCritical - rawCritical - analytic;
  const stage = (step: 'roll_accuracy' | 'roll_damage') => run(step, {
    pendingId:action?.id,targetKey:target,sheerForce:step === 'roll_damage' && sheerForce,sheerForceFromItem:sheerForce && action?.sheerForceItemAvailable,
    roll:step === 'roll_accuracy' ? action?.roll ? undefined : {...precision,jumpFly:jumpFly === '' ? undefined : jumpFly === 'yes'} : fixedDamage != null ? undefined : {
      ...damageInput,successes:calculatedPool === 0 ? 0 : damageInput.successes,situational,beforeDefense:beforeDefense === '' ? undefined : Number(beforeDefense),
    },
    effectOverride:action?.move?.typelessManeuver || effect === '' ? undefined : effect === 'immune' ? effect : Number(effect),
  });
  const [opposition,setOpposition] = useState<Record<string,string>>({});
  const [resistAttribute,setResistAttribute] = useState('str');
  const [lethalWounds,setLethalWounds] = useState('');
  const [fleeOutcome,setFleeOutcome] = useState('');
  const [v6Target,setV6Target] = useState('');
  const [confirmSacrifice,setConfirmSacrifice] = useState(false);
  const [v6Amount,setV6Amount] = useState('1');
  const [v6Condition,setV6Condition] = useState('');
  const [v6Allies,setV6Allies] = useState<string[]>([]);
  const [v6SacrificeRoll,setV6SacrificeRoll] = useState<Roll>({...emptyRoll,mode:'digital',formula:'Lunardanza'});
  const v6=action?.mechanismV6 ?? '';
  const sacrifice=['healing-wish','lunar-dance'].includes(v6);
  const optionalV6=['wish','strength-sap','pain-split','swallow','aqua-ring','ingrain','jungle-healing','lunar-blessing','purify','sappy-seed'].includes(v6);
  const v6AllyList=battle.state.participants.filter(member=>member.pokemonId && member.team===actingCombatant?.team &&
      (member.active || sacrifice && member.trainerId===actingCombatant?.trainerId));
  const sacrificeRoll={...v6SacrificeRoll,pool:attacker?.hpCurrent ?? 0};
  const opponents = action?.maneuver && ['grapple','ambush','flee'].includes(action.kind)
    ? battle.state.participants.filter(member=>member.active && (action.kind==='flee'
      ? member.team!==actingCombatant?.team : action.targets.includes(member.key))) : [];
  const resolve = (decision: string) => run('resolve',{pendingId:action?.id,key:source,label,note,targetKey:target,
    opposition:Object.fromEntries(opponents.map(member=>[member.key,opposition[member.key]==='pass' ? 'pass' :
      opposition[member.key]==='digital' ? {mode:'digital',attribute:resistAttribute} : opposition[member.key] ? {mode:'successes',successes:Number(opposition[member.key]),attribute:resistAttribute} : undefined])),
    lethalWounds:lethalWounds==='' ? undefined : Number(lethalWounds),fleeOutcome,v6Target,v6Amount:Number(v6Amount),v6Condition,v6Allies,v6SacrificeRoll:v6==='lunar-dance' ? sacrificeRoll : undefined,
    fieldChoices,recycleEvent,recycleTarget:recycleTarget || undefined,repeatRecycle,teaToken,teaQuantities,manualBerry,throwOnFailure,lostItemOnField,switcherChoice,switcherDecoyException,public:publicEvent,countsAction:counts,consume,reserve,activateHealing:sacrifice ? confirmSacrifice : activateHealing,absorbHealing,counterAbsorbHealing,contactDice,counterContactDice,holdBackDamage,skipAdditionalEffects,drainTarget,applyOblivious:field?.oblivious && applyOblivious,captureDefended,captureBroken,capturePool,captureDifficulty,captureNight,captureCave,captureWeightKg,captureEscape,captureEscapePool,captureEscapeDifficulty,
    captureRoll:needsSeal ? sealRoll : undefined,
    damage:isMove || damage==='' ? undefined : Number(damage),damageSource:damageSource || undefined,heal:heal==='' ? undefined : Number(heal),
    decision,
    withdraw:action?.kind==='withdraw' || action?.kind==='switch' || action?.kind==='flee',activate:action?.kind==='switch'});
  if(action&&['search_cover','reach_cover'].includes(action.kind)){
    const search=action.kind==='search_cover';
    const member=battle.state.participants.find(p=>p.key===action.key);
    const valid=!search||Boolean(coverRef.trim()&&(coverDigital||coverSuccesses!=='')); 
    const resolveCover=(decision:string)=>run('resolve',{pendingId:action.id,decision,coverRef:coverRef.trim(),
      coverRoll:search?{mode:coverDigital?'digital':'successes',difficulty:coverDifficulty,successes:coverDigital?undefined:Number(coverSuccesses)}:undefined});
    return <section className={tacticalPanel}>
      <h4 className={tacticTitle}>{action.label} · {member?.name}</h4>
      {search?<div className="space-y-2">
        <p className="text-xs">Intuito + Allerta · {member?.trainerSkills?.alert?.pool??'—'} dadi. Costo 1 azione.</p>
        <label className="block text-xs">Difficoltà<input className={masterField} type="number" min={1} max={5} value={coverDifficulty} onChange={ev=>setCoverDifficulty(Math.max(1,Math.min(5,Number(ev.target.value)||1)))}/></label>
        <label className="block text-xs">Riparo integrale (nome univoco nella lotta)<input className={masterField} maxLength={120} value={coverRef} onChange={ev=>setCoverRef(ev.target.value)}/></label>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={coverDigital} onChange={ev=>setCoverDigital(ev.target.checked)}/>Tiro digitale</label>
        {!coverDigital&&<label className="block text-xs">Successi ottenuti<input className={masterField} type="number" min={0} max={100} value={coverSuccesses} onChange={ev=>setCoverSuccesses(ev.target.value)}/></label>}
      </div>:<p className="text-xs">Conferma che il riparo individuato è ancora raggiungibile. Costo 1 azione.</p>}
      <div className="flex flex-wrap gap-2">
        <button className={tacticalButton} disabled={busy||!valid} onClick={()=>void resolveCover('confirm')}>Conferma</button>
        <button className={tacticalButton} disabled={busy||(search&&!coverDigital&&coverSuccesses==='')} onClick={()=>void resolveCover('fail')}>Fallita</button>
        <button className={tacticalButton} disabled={busy} onClick={()=>void resolveCover('cancel')}>Annulla</button>
      </div>
    </section>;
  }
  return <details open className="rounded-xl border border-amber-500/30 bg-slate-900 p-2">
    <summary className="cursor-pointer font-mono text-xs text-amber-200">{action?.label ?? 'Registra azione al tavolo'}</summary>
    {isMove&&targetMember&&!targetMember.isPokemon&&!targetMember.pokemon&&<p className="mt-2 text-xs text-amber-200">Bersaglio Allenatore: danno sui PS; eventuali condizioni ed effetti aggiuntivi sono gestiti dal Master.</p>}
    <form className="mt-2 space-y-2" onSubmit={async (event) => { event.preventDefault(); if (canConfirm && await resolve('confirm') && !action) {
      setLabel(''); setNote(''); setDamage(''); setHeal('');
    } }}>
      {opponents.map(member=><label key={member.key} className="block text-xs">Resistenza di {member.name}
        <select className={masterField} value={opposition[member.key] ?? ''} onChange={event=>setOpposition(current=>({...current,[member.key]:event.target.value}))}>
          <option value="">Registra la prova</option><option value="digital">Tira i dadi</option>{action?.kind==='flee' && <option value="pass">Rinuncia a opporsi</option>}
          {Array.from({length:31},(_,value)=><option key={value} value={value}>{value} successi</option>)}
        </select>
      </label>)}
      {action?.kind==='grapple' && <label>Attributo della resistenza<select className={masterField} value={resistAttribute} onChange={event=>setResistAttribute(event.target.value)}><option value="str">Forza</option><option value="dex">Destrezza</option></select></label>}
      {action?.kind==='flee' && action.maneuver && (actingCombatant && !actingCombatant.pokemonId && !actingCombatant.isPokemon
        ? <p className="text-xs">Fuga riuscita: l’Allenatore richiama tutti i suoi Pokémon e lascia lo scontro.</p>
        : <label>Esito in uno scontro con più partecipanti<select className={masterField} value={fleeOutcome} onChange={event=>setFleeOutcome(event.target.value)}><option value="">Scegli un esito</option><option value="withdraw">Ritira il combattente</option><option value="end">Concludi lo scontro</option></select></label>)}
      {action?.kind==='stabilize-an-ally' && <label>Ferite letali, se manca il conteggio verificato<input className={masterField} type="number" min={0} value={lethalWounds} onChange={event=>setLethalWounds(event.target.value)} /></label>}
      {action?.deferredSkill && !action.roll && <section className="space-y-2">
        <RollEditor roll={precision} onChange={setPrecision} requireSuccesses luckyChant={actingCombatant?.luckyChant} />
        <button type="button" className={tacticalButton} disabled={busy || !isRollReady(precision)} onClick={()=>void stage('roll_accuracy')}>Registra la prova di Skill</button>
      </section>}
      {!isMove && action?.roll && <RollLine roll={action.roll} />}
      {!isMove && <WillFateButton action={action} combatant={actingCombatant} execute={run} busy={busy} />}
      {action?.reactionTo && <p className="text-xs text-amber-300">Risposta difensiva · {Object.values(battle.state.pending).find((entry) => entry.id === action.reactionTo)?.label ?? 'azione registrata'}</p>}
      {action?.catalogEffect && <details className="text-xs"><summary className="cursor-pointer text-cyan-200">Regola della mossa</summary>
        <p>{action.catalogEffect}</p>
      </details>}
      {action?.masterMove && <p className="text-xs text-amber-200">Decisione del Master · {action.masterMove}</p>}
      {action?.note && <p className="text-xs text-slate-300">{action.note}</p>}
      {action?.fieldChoices && Object.entries(action.fieldChoices).map(([key,title]) => <label key={key} className="flex items-center gap-2 text-xs"><input type="checkbox" checked={fieldChoices[key] ?? false} onChange={event => setFieldChoices(current => ({...current,[key]:event.target.checked}))} />{title}</label>)}
      {action?.gravity && <label className="flex items-center gap-2 text-xs"><span>Gravità · richiede salto o volo (confermato dal Master)</span><select className={masterField} value={jumpFly} onChange={event => setJumpFly(event.target.value)}><option value="">Da classificare</option><option value="yes">Sì</option><option value="no">No</option></select></label>}
      {!action && <label className="block text-xs">Combattente<select className={masterField} value={source} onChange={(e) => setSource(e.target.value)}>
        <option value="">Evento di campo</option>{battle.state.participants.map((entry) => <option key={entry.key} value={entry.key}>{entry.name}</option>)}</select></label>}
      {action?.heldResolutionNote && <p className="text-xs text-amber-200">{action.heldResolutionNote}</p>}
      {!isDeployment && !defensive && !isCapture && <label className="block text-xs">Bersaglio<select className={masterField} value={target} onChange={(e) => setTarget(e.target.value)}>
        <option value="">Nessun bersaglio</option>{battle.state.participants.filter((entry) => (entry.pokemonId || action?.move?.typelessManeuver || action?.maneuver || Boolean(action?.targets.includes(entry.key))) && (!isMove || !action.targets.length || action.targets.includes(entry.key))).map((entry) =>
          <option key={entry.key} value={entry.key}>{entry.name}</option>)}</select></label>}
      {isDeployment && <p className="text-xs text-cyan-200">{action.kind==='withdraw'?'Il Pokémon viene richiamato.':action.kind==='switch'?'Il Pokémon richiamato lascia il posto al sostituto, che agirà dal prossimo round.':'Il Pokémon entrerà in campo e agirà dal prossimo round.'}</p>}
      {isMove && <>
        <section className="space-y-2 rounded-xl border border-cyan-800 bg-slate-950 p-3">
          <h5 className="font-mono font-bold text-cyan-300">1 · Precisione</h5>
          {action.roll && <><RollLine roll={action.roll} /><p className={passed ? 'text-sm text-emerald-300' : 'text-sm text-rose-300'}>
            {passed ? 'Precisione riuscita' : 'Precisione fallita'}</p></>}
          <WillFateButton action={action} combatant={actingCombatant} execute={run} busy={busy} />
          {needsPrecision && <>
            {!action.roll && <RollEditor roll={precision} onChange={setPrecision} luckyChant={actingCombatant?.luckyChant} minimumDifficulty={minimumAccuracy}
              requireSuccesses willReroll={willReroll} allowWill={Boolean(actingCombatant?.will)} />}
            <button type="button" className={tacticalButton} disabled={busy || !target || (!action.roll && !isRollReady(precision, willReroll))}
              onClick={() => void stage('roll_accuracy')}><Dices size={15} /> {action.roll ? 'Associa bersaglio' : precision.mode === 'digital' ? 'Tira precisione' : 'Registra precisione'}</button>
          </>}
        </section>
        <section className="space-y-2 rounded-xl border border-rose-900 bg-slate-950 p-3">
          <h5 className="font-mono font-bold text-rose-300">2 · Danno {action.effectiveType && action.effectiveType !== action.move?.type && <TypeBadge type={action.effectiveType} />}</h5>
          {conditionalDice.map(([effect,amount]) => <p key={effect} className="text-xs text-cyan-300">
            {({pallaClima:'Palla Clima',fuocardore:'Fuocardore',altruismo:'Altruismo'} as Record<string,string>)[effect] ?? effect} · +{amount}d6
          </p>)}
          {needsPrecision ? <p className="text-xs text-slate-400">Completa la precisione per accedere al danno.</p>
            : !passed ? <p className="text-xs text-slate-400">La mossa non ha colpito.</p>
            : awaitingDefense ? <p className="text-sm text-amber-200">Risolvi prima le azioni con precedenza.</p>
            : needsReply ? <p className="text-sm text-amber-200">In attesa della difesa. Il giocatore può rispondere oppure puoi usare «Decidi risposta».</p>
            : blocked==='cover-full' ? <p className="text-sm text-cyan-200">Copertura completa · conferma senza danno.</p>
            : blocked ? <p className="text-sm text-cyan-200">{blocked === 'evade'
              ? 'Evasione riuscita · danno ed effetti annullati.' : 'Contrasto riuscito · si applica il danno da Contrasto a entrambi.'}</p>
            : action.chargePreparation ? <p className="text-xs text-slate-400">Conferma la preparazione e conserva il tiro di precisione.</p>
            : support ? <p className="text-xs text-slate-400">Mossa di supporto · puoi confermare l’effetto.</p>
            : staged ? <>
              {staged.details.parentalBondRolls && <div className="space-y-1">
                <p>Amorefiliale · due tiri</p>
                {staged.details.parentalBondRolls.map((roll,index) => <RollLine key={index} roll={roll} />)}
              </div>}
              {staged.details.beforeDefense != null && <p className="text-xs">Riserva base · {staged.details.beforeDefense}d6
                {staged.details.luckyPower!=null && <> · Potenza +{staged.details.luckyPower} PS</>}
                {staged.details.defense != null && ` · Difesa −${staged.details.defense}${staged.details.luckyPower!=null?" PS":"d6"}`}</p>}
              {staged.details.poolModifiers && <ul className="flex flex-wrap gap-2 text-xs text-cyan-200">
                {Object.entries(staged.details.poolModifiers).filter(([,amount])=>amount!==0).map(([label,amount])=><li key={label}>
                  {({stab:'STAB',critical:'Critico',situational:'Situazione',meteo:'Meteo',tecnico:'Tecnico'} as Record<string,string>)[label] ?? label}{label === 'Strumento tenuto' && staged.details.heldBonusSource ? ' · ' + staged.details.heldBonusSource : ''} · {amount>0?'+':''}{amount}d6
                </li>)}
              </ul>}
              {staged.details.damageRoll ? <RollLine roll={staged.details.damageRoll} /> : <p className="text-sm">Danno fisso · {staged.details.fixedDamage} PS prima dell’efficacia</p>}
              <p className="text-xs text-slate-400">Efficacia · {staged.details.effect === null ? 'Immunità' : staged.details.effect}</p>
              <label className="block text-xs font-bold text-rose-200">Danno finale
                <input className={masterField} type="number" value={holdBackDamage ? Math.floor(staged.damage / 2) : staged.damage} readOnly />
              </label>
            </> : target && (field?.abilityRequired ? <p className="text-sm text-amber-200">{field.abilityRequired}</p> : strongerTarget ? <p className="text-sm text-amber-200">Risolvi prima i bersagli con la Difesa più alta ({action.highestDefense}).</p> : fixedDamage != null ? <button type="button" className={tacticalButton} disabled={busy}
              onClick={() => void stage('roll_damage')}>Calcola il danno fisso · {fixedDamage} PS</button> : <>
              {lucky && <p className="text-xs text-cyan-200">Danno Lucky · Potenza +{lucky.power} PS · Difesa −{defense} PS · Minimo 0 PS</p>}
              {ladder && <p className="text-xs text-cyan-200">Danno ad area · {ladder.roll.pool} dadi già registrati{calculatedPool === 0 ? ' · Riusa il tiro' : ` · Tira solo ${calculatedPool} dadi aggiuntivi`}</p>}
              {(action?.sheerForceAvailable || action?.sheerForceItemAvailable) && !ladder && <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={sheerForce} onChange={(event) => setSheerForce(event.target.checked)} /> {action.sheerForceItemAvailable ? 'Forzabruta · rinuncia all’effetto aggiunto dallo strumento per +2 dadi' : 'Forzabruta · +2 dadi senza effetti aggiuntivi'}
              </label>}
              {rollDamage && !battle.state.combatRules?.autoRoll && calculatedPool !== 0 && <RollEditor roll={damageInput} luckyChant={actingCombatant?.luckyChant} fixedPool={calculatedPool !== null} fixedMode={Boolean(ladder)} onChange={setDamageRoll} damage requireSuccesses />}
              <details><summary className="cursor-pointer text-xs text-rose-200">Difesa, modificatori ed efficacia</summary>
                <label className="block text-xs">{lucky?'Dadi base senza Potenza':`Riserva prima della difesa (difesa ${defense})`}
                  <input className={masterField} type="number" min={0} disabled={Boolean(ladder)} value={ladder?.before ?? beforeDefense} onChange={(event) => setBeforeDefense(event.target.value)} />
                </label>
                {abilityDice > 0 && <p className="font-mono text-xs text-cyan-300">Tecnico · +{abilityDice}d6 con la riserva prima della difesa</p>}
                <label className="block text-xs">Modificatore del Master
                  <input type="number" min={-50} max={50} className={masterField} disabled={Boolean(ladder)} value={ladder?.modifiers.situational ?? situational} onChange={(e) => setSituational(Number(e.target.value))} />
                </label>
                {action?.move?.typelessManeuver ? <p className="text-xs">Efficacia: neutra (manovra senza tipo).</p> : <label className="block text-xs">Efficacia<select className={masterField} value={effect} onChange={(e) => setEffect(e.target.value)}>
                  <option value="">Dai tipi del bersaglio</option><option value="immune">Immune</option>{[-2,-1,0,1,2].map((item) => <option key={item}>{item}</option>)}</select></label>}
              </details>
              {abilityDice > 0 && beforeDefense !== '' && <p className="text-xs text-cyan-300">Tecnico · +{abilityDice}d6</p>}
              {calculatedPool !== null && (stab > 0 || critical > 0) && <p className="text-xs text-cyan-300">
                {stab > 0 && `STAB +${stab}d6`}{stab > 0 && critical > 0 && ' · '}{critical > 0 && `Brutto Colpo +${critical}d6`}
              </p>}
              <button type="button" className={`${tacticalButton} border-rose-500/60 bg-rose-950 text-rose-200`}
                disabled={busy || (rollDamage && !battle.state.combatRules?.autoRoll && calculatedPool !== 0 && !isRollReady(damageInput))} onClick={() => void stage('roll_damage')}>
                <Dices size={15} /> {damageRule==='maximum'?'Applica Danni Massimi':damageRule==='average'?'Applica Danni Medi':calculatedPool === 0 ? (ladder?'Riusa il tiro di danno':'Applica danno') : damageInput.mode === 'digital' ? 'Tira danno' : 'Registra danno'}
              </button>
            </>)}
        </section>
      </>}
      {!isDeployment && !defensive && !isCapture && !blocked && <div className="grid grid-cols-2 gap-1 text-xs">
        {!isMove && <label>Danno finale<input className={masterField} type="number" min={0} value={damage} onChange={(e) => setDamage(e.target.value)} /></label>}
        {!isMove && Number(damage) > 0 && <label>Fonte del danno
          <select className={masterField} value={damageSource} onChange={(e) => setDamageSource(e.target.value)}>
            <option value="">Scegli per Magicscudo o Magidifesa</option>
            <option value="direct">Mossa fisica o speciale</option>
            <option value="super-effective">Mossa superefficace</option>
            <option value="ongoing">Danno continuato da mossa</option>
            <option value="confusion">Confusione</option>
            <option value="status">Problema o condizione di stato</option>
            <option value="exception">Malcomune, Destinobbligato, Ultimocanto o mossa autolesiva</option>
            <option value="indirect">Abilità, meteo, strumento tenuto, trappola o contraccolpo</option>
          </select>
        </label>}
        {action?.healingAmount != null ? <label className="flex items-center gap-2">
          <input type="checkbox" checked={activateHealing} onChange={(e) => setActivateHealing(e.target.checked)} /> {action.healingAmount < 0 ? 'Megalancio · cura completa' : `Cura fino a ${action.healingAmount} PS`} · 1 Will
        </label> : <label>Cure<input className={masterField} type="number" min={0} value={heal} onChange={(e) => setHeal(e.target.value)} /></label>}
      </div>}
      {isMove && passed && canAbsorb && blocked !== 'evade' && <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" checked={absorbHealing} onChange={(e) => setAbsorbHealing(e.target.checked)} /> {absorption} · Recupera 1 PS
      </label>}
      {isMove && passed && field?.counterAbsorption && <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" checked={counterAbsorbHealing} onChange={(e) => setCounterAbsorbHealing(e.target.checked)} /> {field.counterAbsorption} · L’attaccante recupera 1 PS
      </label>}
      {isMove && passed && blocked !== 'evade' && field?.contactDamage && <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" checked={contactDice} onChange={(e) => setContactDice(e.target.checked)} /> {field.contactDamage} · Tira 2 dadi invece di 1 danno
      </label>}
      {isMove && passed && field?.counterContactDamage && <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" checked={counterContactDice} onChange={(e) => setCounterContactDice(e.target.checked)} /> {field.counterContactDamage} sul Contrasto · Tira 2 dadi invece di 1 danno
      </label>}
      {isMove && passed && !blocked && <div className="flex flex-wrap gap-3 text-xs">
        {(optionalV6 || sacrifice) && <label className="flex gap-2 text-xs">
          <input type="checkbox" checked={sacrifice ? confirmSacrifice : activateHealing} onChange={event=>sacrifice ? setConfirmSacrifice(event.target.checked) : setActivateHealing(event.target.checked)} />
          {sacrifice ? 'Conferma il sacrificio' : v6==='sappy-seed' ? 'Attiva il danno di fine round · 1 Volontà' : 'Attiva l’effetto curativo · 1 Volontà'}
        </label>}
        {(v6==='lunar-blessing' && activateHealing || sacrifice && confirmSacrifice) && <label>Pokémon da curare
          <select className={masterField} value={v6Target} onChange={event=>setV6Target(event.target.value)}>
            <option value="">Scegli il destinatario</option>{v6AllyList.filter(member=>!sacrifice || member.key!==action.key).map(member=><option key={member.key} value={member.key}>{member.name}</option>)}
          </select>
        </label>}
        {v6==='lunar-dance' && confirmSacrifice && <RollEditor roll={sacrificeRoll} onChange={setV6SacrificeRoll} fixedPool requireSuccesses />}
        {v6==='pain-split' && activateHealing && <label>Danni da trasferire<select className={masterField} value={v6Amount} onChange={event=>setV6Amount(event.target.value)}>{[1,2,3].map(amount=><option key={amount}>{amount}</option>)}</select></label>}
        {['purify','secret-power'].includes(v6) && <label>{v6==='purify' ? 'Stato da purificare' : 'Grado della Scottatura se l’ambiente è Deserto o vulcano'}
          <select className={masterField} value={v6Condition} onChange={event=>setV6Condition(event.target.value)}><option value="">Scegli quando necessario</option>
            {Object.entries({burn:'Scottatura I',majorBurn:'Scottatura II',severeBurn:'Scottatura III',
              ...(v6==='purify' ? {freeze:'Congelamento',paralysis:'Paralisi',poison:'Avvelenamento',toxic:'Avvelenamento grave',sleep:'Sonno'} : {})}).map(([id,label])=><option key={id} value={id}>{label}</option>)}
          </select>
        </label>}
        {v6==='sparkly-swirl' && v6AllyList.filter(member=>member.key!==action.key).map(member=><label key={member.key} className="flex gap-2">
          <input type="checkbox" checked={v6Allies.includes(member.key)} onChange={event=>setV6Allies(list=>event.target.checked ? [...list,member.key] : list.filter(key=>key!==member.key))} /> Cura {member.name}
        </label>)}
        {action?.canChooseDrainTarget && <label className="flex items-center gap-2">
          <input type="checkbox" checked={drainTarget} onChange={(event) => setDrainTarget(event.target.checked)} /> Assorbi energia da questo bersaglio
        </label>}
        {action?.recycleOptions && <div className="space-y-2">
          <label className="block text-xs">Utilizzo da ripetere<select className={masterField} value={recycleEvent} onChange={event=>setRecycleEvent(event.target.value)}>
            <option value="">Nessun riuso</option>{Object.entries(action.recycleOptions).map(([id,name])=><option key={id} value={id}>{name}</option>)}
          </select></label>
          {recycleEvent && <label className="block text-xs">Destinatario dell’effetto<select className={masterField} value={recycleTarget} onChange={event=>setRecycleTarget(event.target.value)}>
            <option value="">Chi usa Riciclo</option>{Object.entries(action.recycleTargets ?? {}).filter(([key])=>key!==action.key).map(([key,name])=><option key={key} value={key}>{name}</option>)}
          </select></label>}
          {recycleEvent && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={repeatRecycle} onChange={event=>setRepeatRecycle(event.target.checked)} /> Autorizza il riuso dello stesso episodio se già riciclato</label>}
        </div>}
        {teaPreview && <div className="space-y-2 text-xs">
          <p>Ora del Tè · Bacche del bersaglio</p>
          {teaPreview.held.map(name=><p key={name}>{name} · 1 tenuta</p>)}
          {teaPreview.bag.map(item=><label key={item.id} className="block">{item.name} · {item.quantity} in Borsa
            <input className={masterField} type="number" min={0} max={item.quantity} step={1} value={teaQuantities[item.id] ?? 0}
              onChange={event=>{ setTeaToken(''); setTeaQuantities(current=>({...current,[item.id]:Number(event.target.value)})); }} />
          </label>)}
          {(teaPreview.held.length>0 || teaPreview.bag.length>0) && <label className="flex items-center gap-2"><input type="checkbox" checked={teaToken===teaPreview.token} onChange={event=>setTeaToken(event.target.checked ? teaPreview.token : '')} /> Conferma la Bacca tenuta e le quantità selezionate dalla Borsa</label>}
        </div>}
        {action?.manualBerryAvailable && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={manualBerry} onChange={event=>setManualBerry(event.target.checked)} /> Conferma risoluzione manuale di una Bacca senza effetti registrati</label>}
        {action?.lostItemChoice && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={lostItemOnField} onChange={event=>setLostItemOnField(event.target.checked)} /> Lascia sul campo lo strumento perso, recuperabile con un’azione</label>}
        {action?.throwOnFailureAvailable && !passed && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={throwOnFailure} onChange={event=>setThrowOnFailure(event.target.checked)} /> Lo strumento cade sul campo anche se il tiro fallisce</label>}
        {switcher && <label className="block text-xs">Sostituto<select className={masterField} value={switcherChoice} onChange={event=>setSwitcherChoice(event.target.value)}>
          <option value="">{Object.keys(switcher.options).length ? 'Prosegui senza sostituzione' : 'Nessun sostituto valido'}</option>
          {switcher.wildEnd && <option value="end-wild">Concludi la lotta selvatica</option>}
          {Object.entries(switcher.options).map(([id,name])=><option key={id} value={id}>{name}</option>)}
        </select></label>}
        {switcher?.decoy && switcherChoice && <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={switcherDecoyException} onChange={event=>setSwitcherDecoyException(event.target.checked)} /> Conferma il costo anche se causa KO o sostituisce un’esca
        </label>}
        {field?.oblivious && <label className="flex items-center gap-2">
          <input type="checkbox" checked={applyOblivious} onChange={(event) => setApplyOblivious(event.target.checked)} /> Indifferenza · annulla l’effetto sui sentimenti
        </label>}
        {!support && <label className="flex items-center gap-2"><input type="checkbox" checked={holdBackDamage} onChange={(e) => setHoldBackDamage(e.target.checked)} /> Trattieniti · metà danno</label>}
        <label className="flex items-center gap-2"><input type="checkbox" checked={skipAdditionalEffects} onChange={(e) => setSkipAdditionalEffects(e.target.checked)} /> Rinuncia agli effetti sul bersaglio</label>
      </div>}
      {action?.inventoryId && !isCapture && <label className="flex gap-2 text-xs"><input type="checkbox" checked={consume} onChange={(e) => setConsume(e.target.checked)} /> Registra consumo o utilizzi</label>}
      {isCapture && <section className="space-y-2 rounded-xl border border-cyan-800 bg-slate-950 p-3">
        <h5 className="font-mono font-bold text-cyan-300">Cattura del selvatico</h5>
        {action.roll?.passed && <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={captureDefended} onChange={(e) => setCaptureDefended(e.target.checked)} /> Lancio respinto
        </label>}
        {captureDefended && <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={captureBroken} onChange={(e) => setCaptureBroken(e.target.checked)} /> Ball rotta dal Contrasto
        </label>}
        {needsSeal && <>
          <p className="text-xs text-slate-300">{capture?.knockedOut ? 'Bersaglio svenuto · nessun bonus' : `Bonus per PS e stati · +${capture?.bonus ?? 0} successi`}</p>
          {!capture?.itemProfile && capture?.pool == null && <label className="text-xs">Dadi della Ball personalizzata<input className={masterField} type="number" min={1} max={9} value={capturePool} onChange={(e) => setCapturePool(Number(e.target.value))} /></label>}
          {capture?.difficulty == null && <label className="text-xs">Soglia di cattura scelta dal Master<input className={masterField} type="number" min={1} max={100} value={captureDifficulty} onChange={(e) => setCaptureDifficulty(Number(e.target.value))} /></label>}
          {capture?.itemProfile?.effects.some(e=>e.kind==='sealDiceIfContext') && <div className="flex gap-3 text-xs"><label><input type="checkbox" checked={captureNight} onChange={e=>setCaptureNight(e.target.checked)}/> Notte confermata dal Master</label><label><input type="checkbox" checked={captureCave} onChange={e=>setCaptureCave(e.target.checked)}/> Caverna confermata dal Master</label></div>}
          {capture?.itemProfile?.effects.some(e=>e.kind==='sealDiceByWeight') && capture.targetWeightKg==null && <label>Peso confermato dal Master (kg)<input className={masterField} type="number" min={0} value={captureWeightKg} onChange={e=>setCaptureWeightKg(Number(e.target.value))}/></label>}
          {guaranteedSeal ? <p>Master Ball · sigillo garantito dopo un lancio valido.</p> : <RollEditor title="2 · Tiro del sigillo" roll={sealRoll} onChange={setSeal} fixedPool fixedDifficulty={sealRoll.difficulty} requireSuccesses damage />}
          {capture?.runAway && !capture.knockedOut && <>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={captureEscape} onChange={(e) => setCaptureEscape(e.target.checked)} /> Fugafacile · prova di fuga dopo il sigillo
            </label>
            {captureEscape && <>
              <label className="text-xs">Riserva base di fuga<input className={masterField} type="number" min={0} max={100}
                value={captureEscapePool} onChange={(e) => setCaptureEscapePool(Number(e.target.value))} /></label>
              <label className="text-xs">Successi richiesti<input className={masterField} type="number" min={1} max={100}
                value={captureEscapeDifficulty} onChange={(e) => setCaptureEscapeDifficulty(Number(e.target.value))} /></label>
            </>}
          </>}
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={reserve} onChange={(e) => setReserve(e.target.checked)} /> Manda in riserva se catturato</label>
        </>}
      </section>}
      <input className={masterField} placeholder="Titolo nel registro" aria-label="Titolo nel registro" value={label} onChange={(e) => setLabel(e.target.value)} />
      <input className={masterField} placeholder="Esito o effetti" aria-label="Esito o effetti" value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="flex flex-wrap gap-2 text-xs">
        {!isMove && !defensive && <label><input type="checkbox" checked={counts} onChange={(e) => setCounts(e.target.checked)} /> Conta azione</label>}
        <label><input type="checkbox" checked={publicEvent} onChange={(e) => setPublic(e.target.checked)} /> Pubblica nel registro</label>
      </div>
      <div className="flex flex-wrap gap-1">
        {!isMove && awaitingDefense && <p className="text-sm text-amber-200">In attesa delle azioni con precedenza.</p>}
        <button className={tacticalButton} type="submit" disabled={busy || !canConfirm}><Check size={15} /> {isMove ? 'Conferma mossa' : isDeployment ? 'Conferma schieramento' : defensive ? 'Risolvi risposta' : 'Conferma'}</button>
        {action && <><button className={tacticalButton} type="button" disabled={busy || awaitingDefense || Boolean(isMove && (!target || needsPrecision))} onClick={() => void resolve('fail')}>{isMove ? 'Segna mossa fallita' : 'Fallita'}</button>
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
