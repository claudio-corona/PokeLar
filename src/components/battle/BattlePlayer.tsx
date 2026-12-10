import type {BoundCampaignClient} from '../../services/campaignSession';
import { MegaBattleCommand } from './BattleView';
import { PokeballIcon } from '../PokeballIcon';
import {BattleAbilitySelection} from './BattleAbilitySelection';
import { useEffect, useRef, useState } from 'react';
import { Plus, Shield, Swords } from 'lucide-react';
import { BattleActions, isRollReady, RollEditor } from './BattleActions';
import { BattleField, BattleHeaderCard, BattleLog, tacticalButton, tacticalPanel, tacticTitle } from './BattleView';
import { emptyRoll, sendBattle, type Battle, type IncomingAttack, type Roll } from './battleModel';
import { masterField } from '../MasterRecordFields';
import { BattleBoard, BattleTabs } from './BattleBoard';
import { getPokemonSpriteUrl } from '../../utils/pokemonHelpers';

export function BattlePlayer({ battle, installed, onModule, suspended, campaignClient }: { battle: Battle; installed: string[]; suspended?: boolean; campaignClient?:BoundCampaignClient; onModule: (module: string, target?: string) => void }) {
  const [tab,setTab] = useState<'Squadra' | 'Campo' | 'Registro'>('Squadra');
  const [dock,setDock] = useState<'ridotto'|'normale'|'espanso'>('normale');
  const [panel,setPanel] = useState<'action'|'module'|'incoming'>('action');
  const [incomingAttack,setIncomingAttack] = useState<IncomingAttack>();
  const [selection,setSelection] = useState('');
  const [target,setTarget] = useState('');
  const [actionTargets,setActionTargets] = useState<string[]>([]);
  const [followTurn,setFollowTurn] = useState(true);
  const [draftRevision,setDraftRevision] = useState<number|null>(null);
  const [formVersion,setFormVersion] = useState(0);
  const [deployId,setDeployId] = useState<number>();
  const [module,setModule] = useState('');
  const [roll,setRoll] = useState<Roll>(emptyRoll);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const running = useRef(false);
  const request = useRef<{ payload: string; id: string; revision:number } | null>(null);
  const own=battle.state.participants.filter(entry=>entry.own);
  const canAct=(entry:typeof own[number])=>entry.active&&(entry.pokemon?.hpCurrent??entry.hp?.current??1)>0;
  const validOwn=own.filter(canAct);
  const turn=validOwn.find(entry=>entry.key===battle.state.activeKey);
  const selected=selection?own.find(entry=>entry.key===selection):turn??validOwn[0];
  const dirty=draftRevision!==null;
  const stale=dirty&&draftRevision!==battle.revision;
  const incoming=(battle.state.reactable??[]).filter(attack=>attack.targetKey&&validOwn.some(entry=>entry.key===attack.targetKey));
  const liveReaction=incomingAttack&&incoming.find(attack=>attack.id===incomingAttack.id&&attack.targetKey===incomingAttack.targetKey);
  const actorValid=!!selected&&canAct(selected);
  const operational=!suspended&&['draft','active'].includes(battle.status);
  const locked=busy||!operational||!actorValid||stale||(panel==='incoming'&&!liveReaction);
  useEffect(()=>{
    if (busy||dirty||panel!=='action') return;
    if (followTurn&&turn&&selection!==turn.key) setSelection(turn.key);
    else if (!validOwn.some(entry=>entry.key===selection)) setSelection(validOwn[0]?.key??'');
  },[battle.state.activeKey,battle.revision,followTurn,dirty,panel,busy,selection]);
  const markDirty=()=>setDraftRevision(current=>current??battle.revision);
  const resetDraft=()=>{setDraftRevision(null);setFormVersion(value=>value+1);setIncomingAttack(undefined);setPanel('action');setModule('');setRoll(emptyRoll);setActionTargets([]);};
  const mayDiscard=()=>!dirty||window.confirm('Abbandonare la bozza non inviata?');
  const selectActor=(key:string)=>{
    if(busy||key===selection&&panel==='action')return;
    if(!mayDiscard())return;
    resetDraft();setSelection(key);setFollowTurn(false);setTarget('');
  };
  const openIncoming=(attack:IncomingAttack)=>{
    if(!attack.targetKey||busy||!operational||!mayDiscard())return;
    resetDraft();setSelection(attack.targetKey);setIncomingAttack(attack);setPanel('incoming');setDock('espanso');
    setDraftRevision(battle.revision);
  };
  const available=installed.filter(id=>battle.state.moduleRules[id]!=='blocked');
  const mode=battle.state.moduleRules[module]??'approval';
  const execute=async(action:string,body:Record<string,unknown>)=>{
    if(running.current||!operational)return false;
    if(campaignClient&&action!=='select_ability'&&action!=='spend_will'&&
      (action!=='submit'||!['move','evade','clash','specialClash','noDefense','deploy','withdraw','switch','flee'].includes(String(body.kind)))){
      setError('Comando non disponibile in questa lotta CAM.');
      return false;
    }
    const administrative=action==='select_ability'||action==='submit'&&body.kind==='deploy';
    if(!administrative&&(locked||body.key!==undefined&&body.key!==selected?.key))return false;
    if(panel==='incoming'&&!administrative&&action==='submit'&&
      (!liveReaction||body.reactionTo!==liveReaction.id||body.key!==liveReaction.targetKey))return false;
    running.current=true;setBusy(true);setError('');setMessage('');
    try{
      const payload=JSON.stringify([battle.id,action,body]);
      if(request.current?.payload!==payload)request.current={payload,id:crypto.randomUUID(),revision:battle.revision};
      if(campaignClient) await campaignClient.scoped(`/api/battle/${battle.id}`,'POST',{
        ...body,action,requestId:request.current.id,expectedRevision:request.current.revision,
      });
      else await sendBattle(battle.id,action,body,request.current.id);
      request.current=null;setMessage('Azione registrata.');
      if(!administrative){
        setDraftRevision(null);
        if(panel==='incoming'){setIncomingAttack(undefined);setPanel('action');setFormVersion(value=>value+1);}
      }
      return true;
    }catch(reason){setError(String(reason));return false;}
    finally{running.current=false;setBusy(false);}
  };
  const deploy=async(pokemonId:number)=>{
    const choice=battle.state.abilitySelection?.find(row=>row.pokemonId===pokemonId);
    if(choice&&choice.selectedId==null){setDeployId(pokemonId);setMessage('Scegli l’abilità prima dell’ingresso.');return;}
    if(await execute('submit',{kind:'deploy',pokemonId})){setDeployId(undefined);setMessage('Richiesta di ingresso inviata al Master.');}
  };
  const moduleTarget=battle.state.participants.find(entry=>entry.key===target&&entry.active&&entry.isPokemon);
  const validModuleTarget=module!=='DEX'||!!moduleTarget;
  return <div className="space-y-3 text-left">
    <BattleHeaderCard battle={battle}/>
    <BattleAbilitySelection battle={battle} player deployId={deployId} onCloseDeploy={()=>setDeployId(undefined)} busy={busy||!operational} execute={execute}/>
    {battle.status==='paused'&&<p className="rounded-xl border border-amber-500/30 bg-amber-950/40 p-3 text-sm">In pausa. Attendi che il Master riprenda il combattimento.</p>}
    {incoming.length>0&&battle.status==='active'&&<section className={tacticalPanel} aria-label="Attacchi in arrivo">
      <h2 className={tacticTitle}><Shield size={16}/> Risposte e reazioni · {incoming.length}</h2>
      <div className="flex flex-wrap gap-2">{incoming.map(attack=><button type="button" className={tacticalButton} key={attack.id+':'+attack.targetKey} disabled={busy||!operational}
        onClick={()=>openIncoming(attack)}>{attack.label} · {own.find(entry=>entry.key===attack.targetKey)?.name??'Combattente'}</button>)}</div>
    </section>}
    <div className="grid items-start gap-3 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="order-2 space-y-2 lg:order-none">
        <BattleTabs label="Pannello tattico" values={['Squadra','Campo','Registro']} current={tab} onChange={setTab}/>
        {tab==='Squadra'&&<BattleRoster battle={battle} busy={busy||!operational} onDeploy={deploy}/>}
        {tab==='Campo'&&<BattleField battle={battle}/>}
        {tab==='Registro'&&<BattleLog battle={battle}/>}
      </aside>
      <div className="order-1 min-w-0 space-y-3 lg:order-none">
        <BattleBoard battle={battle} selected={selected?.key} targets={actionTargets} inspected={target} onSelect={entry=>{
          if(entry.own&&entry.active&&canAct(entry))selectActor(entry.key);else setTarget(entry.key);
        }}/>
        {!!Object.values(battle.state.pending).length&&<section className={tacticalPanel}>
          <h2 className={tacticTitle}>Richieste inviate</h2>
          <ul className="space-y-1 text-sm text-slate-300">{Object.values(battle.state.pending).map(action=><li key={action.id}>{action.label}</li>)}</ul>
        </section>}
      </div>
    </div>
    {battle.status!=='ended'&&<section aria-label="Pannello comandi combattimento" className="sticky bottom-0 z-10 rounded-xl border border-cyan-500/40 bg-slate-950 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={tacticTitle}><Swords size={16}/> Comandi · {selected?.name??'Nessun attore valido'}</h2>
        <div className="flex flex-wrap gap-1">{(['ridotto','normale','espanso'] as const).map(size=><button type="button" key={size} aria-pressed={dock===size} className={tacticalButton} onClick={()=>setDock(size)}>{size}</button>)}</div>
      </div>
      <div className="flex flex-wrap items-center gap-2 py-1 text-xs">
        <label className="flex items-center gap-1"><input type="checkbox" checked={followTurn} onChange={event=>setFollowTurn(event.target.checked)}/> Segui il mio turno</label>
        {selected&&<span className="text-cyan-200">{selected.key===battle.state.activeKey?'In turno':'Fuori turno'} · Azioni {selected.roundActions??0}/5</span>}
        {target&&<span className="text-slate-400">Ispezione: {battle.state.participants.find(entry=>entry.key===target)?.publicName??'Soggetto non identificato'}</span>}
        {dirty&&<button type="button" className={tacticalButton} disabled={busy} onClick={()=>{if(mayDiscard())resetDraft();}}>Annulla bozza</button>}
      </div>
      {stale&&<div role="status" className="space-y-1 text-xs text-amber-200">Il combattimento è cambiato: bozza conservata, invio sospeso. Controlla attore, bersagli, costi e tiro aggiornati.
        <button type="button" className={tacticalButton} disabled={busy||!actorValid||!operational||panel==='incoming'&&!liveReaction} onClick={()=>setDraftRevision(battle.revision)}>Ho ricontrollato la bozza</button>
      </div>}
      {!actorValid&&<p className="text-xs text-amber-200">Attore non più disponibile. Seleziona un combattente valido; nessun invio automatico.</p>}
      {panel==='incoming'&&!liveReaction&&<p className="text-xs text-amber-200">Questa reazione è scaduta. Annulla la bozza o scegli un altro attacco.</p>}
      <div className={dock==='ridotto'?'max-h-[22dvh] space-y-2 overflow-y-auto':dock==='normale'?'max-h-[36dvh] space-y-2 overflow-y-auto overscroll-contain':'max-h-[62dvh] space-y-2 overflow-y-auto overscroll-contain'}>
        {selected&&<><div hidden={dock==='ridotto'} className="flex flex-wrap gap-2">
          <button type="button" className={tacticalButton} disabled={busy||!operational} onClick={()=>{if(panel!=='action'&&mayDiscard())resetDraft();}}>Azioni</button>
          {available.length>0&&<button type="button" className={tacticalButton} disabled={locked||panel==='incoming'} onClick={()=>{setPanel('module');setDock('espanso');}}>Moduli Silph</button>}
          {panel==='action'&&<MegaBattleCommand entry={selected} busy={locked} run={()=>void execute('request_mega',{key:selected.key})}/>}
        </div>
        {panel==='incoming'&&incomingAttack&&<div hidden={dock==='ridotto'} className={tacticalPanel}>
          <p className={tacticTitle}><Shield size={16}/> {incomingAttack.label}</p>
          <p className="text-sm">{incomingAttack.attacker} → {selected.name}</p>
          {incomingAttack.accuracy!=null&&<p className="text-xs">Precisione avversaria · {incomingAttack.accuracy} successi</p>}
          <button type="button" className={tacticalButton} disabled={locked} onClick={()=>void execute('submit',{key:selected.key,kind:'noDefense',reactionTo:incomingAttack.id})}>Non reagire</button>
        </div>}
        <div hidden={panel==='module'} onChangeCapture={markDirty} onClickCapture={markDirty}>
          <BattleActions key={selected.key+':'+(incomingAttack?.id??'ordinary')+':'+formVersion} battle={battle} combatant={selected}
            initialKind={incomingAttack?incomingAttack.options?.[0]??(selected.pokemon?'react':''):undefined}
            initialReaction={incomingAttack?.id} dockMode={dock} onExpand={()=>{if(dock==='ridotto')setDock('normale');}} onTargetsChange={setActionTargets}
            defenseOptions={incomingAttack?.options} onModules={available.length&&panel!=='incoming'?()=>{setPanel('module');setDock('espanso');}:undefined}
            execute={execute} busy={locked}/>
        </div>
        {panel==='module'&&<div hidden={dock==='ridotto'} className={tacticalPanel} onChangeCapture={markDirty}>
          <label className="block text-xs">Modulo equipaggiato<select className={masterField} value={module} onChange={event=>setModule(event.target.value)}><option value="">Seleziona modulo</option>{available.map(id=><option key={id}>{id}</option>)}</select></label>
          {module==='DEX'&&<label className="block text-xs">Bersaglio scansione<select className={masterField} value={target} onChange={event=>setTarget(event.target.value)}><option value="">Soggetto sul campo</option>{battle.state.participants.filter(entry=>entry.active&&entry.isPokemon).map(entry=><option key={entry.key} value={entry.key}>{entry.own?entry.name:entry.publicName}</option>)}</select></label>}
          {mode==='check'&&<RollEditor roll={roll} onChange={setRoll} willReroll={selected.will?.roundMode==='reroll'} allowWill={Boolean(selected.will)}/>}
          {module&&<button className={tacticalButton} type="button" disabled={locked||!available.includes(module)||!validModuleTarget||mode==='check'&&!isRollReady(roll,selected.will?.roundMode==='reroll')} onClick={async()=>{
            const granted=module==='DEX'?battle.state.dexGrantedTargets?.includes(target):battle.state.moduleGrants?.includes(module);
            if(granted){setPanel('action');onModule(module,target);return;}
            if(await execute('submit',{key:selected.key,kind:'module',module,targets:target?[target]:[],roll:mode==='check'?roll:undefined})){
              if(mode==='free'||mode==='action'&&module!=='DEX'){setPanel('action');onModule(module,target);}
              else setMessage('Richiesta inviata. Attendi l’autorizzazione del Master.');
            }
          }}>{(module==='DEX'?battle.state.dexGrantedTargets?.includes(target):battle.state.moduleGrants?.includes(module))||mode==='free'||mode==='action'&&module!=='DEX'?'Apri modulo':'Chiedi autorizzazione'}</button>}
        </div>}
        </>}
      </div>
      {error&&<p role="alert" className="rounded bg-rose-950 p-2 text-sm text-rose-200">{error}</p>}
      {message&&<p role="status" className="text-xs text-emerald-300">{message}</p>}
    </section>}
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
