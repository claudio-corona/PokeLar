// Player canvas recovered from Terminale-Silph 859f63e; provisional PokéLar adapter.
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Power,Cpu,Gauge,Sliders,CheckCircle2,AlertTriangle,Package,Link2,Lock,Unlock} from 'lucide-react';
import {evaluateCircuitGrid} from '../circuitEngine';
import {RotatingCircuitsGame} from '../puzzles/RotatingCircuitsGame';
import {soundEngine} from '../puzzles/sound';
import {SilphDialog} from '../../SilphTransferDialog';
import {ProtectedImage} from '../../ProtectedImage';
import {normalizeMachine,type MachineryConfig,type MachineInput,type MachineComponent} from './types';
interface Props {config:MachineryConfig;disabled:boolean;components?:MachineComponent[];inventoryId?:number|null;onSelectInventory?:(id:number)=>void;onSubmit:(v:MachineInput)=>boolean|void|Promise<boolean|void>;preview?:boolean;}
export function MachineryView({config,disabled,components=[],inventoryId,onSelectInventory,onSubmit,preview=false}:Props){
 const mach=normalizeMachine(config);
 const device={name:'Macchinario',machinery:mach};
 const [values,setValues]=useState<MachineInput['machineValues']>({});
 const [overrides,setOverrides]=useState<MachineInput['circuitOverrides']>({});
 const [slotAssignments,setAssignments]=useState<Record<string,string>>({});
 const [selectedItemId,setSelectedItemId]=useState<string|null>(null);
 const [sending,setSending]=useState(false);
 const sendingRef=useRef(false);
 const [feedback,setFeedback]=useState<{ok:boolean;text:string}|null>(null);
 const [circuitModalOpen,setCircuitModalOpen]=useState(false);
 const [listView,setListView]=useState(!config.elements.every(e=>e.x!==undefined&&e.y!==undefined&&e.width!==undefined&&e.height!==undefined));
 const [compact,setCompact]=useState(()=>window.matchMedia('(max-width:767px)').matches);
 useEffect(()=>{const media=window.matchMedia('(max-width:767px)');const resize=()=>setCompact(media.matches);media.addEventListener('change',resize);return()=>media.removeEventListener('change',resize);},[]);
 const positioned=!listView&&!compact;
 const inventoryItems=components.map(c=>({id:String(c.id),name:c.name,quantity:c.free,category:'Componente',energyOutput:undefined,energyType:undefined}));
 const installed=config.installed??{};
 const session={machineryControlValues:values,circuitOverrides:overrides,slotAssignments:{...slotAssignments,...Object.fromEntries(Object.keys(installed).map(id=>[id,'installed']))},machineryActivated:false};
 const circuitPuzzle=mach.circuitGrid?{title:'Circuiti energetici',params:{circuitGrid:mach.circuitGrid}}:null;
 const circuitEval=useMemo(()=>mach.circuitGrid?evaluateCircuitGrid(mach.circuitGrid,overrides,[]):null,[mach.circuitGrid,overrides]);
 const onCircuitUpdate=(key:string,patch:{rotation?:0|90|180|270;switchClosed?:boolean;insertedItemId?:string})=>{if(disabled)return;setOverrides(old=>({...old,[key]:{...old[key],...(patch.rotation!==undefined?{rotation:patch.rotation}:{}),...(patch.switchClosed!==undefined?{switchClosed:patch.switchClosed}:{})}}));};
 const onMachineAction=async(id:string,value?:string|number|boolean)=>{if(disabled)return {ok:false,error:'Interazione non disponibile.'};if(typeof value==='number'||typeof value==='boolean')setValues(old=>({...old,[id]:value}));return {ok:true};};
 const onInsertItem=async(slotId:string,itemId:string|null)=>{
  if(disabled||installed[slotId])return {ok:false,error:'Slot non modificabile.'};
  const row=components.find(c=>String(c.id)===itemId);
  if(itemId!==null&&(!row||row.free<Object.keys(slotAssignments).filter(id=>id!==slotId).length+1))return {ok:false,error:'Componente non disponibile.'};
  // One canonical inventory row per attempt, as required by the existing reservation.
  if(itemId!==null&&Object.entries(slotAssignments).some(([id,item])=>id!==slotId&&item!==itemId))return {ok:false,error:'Usa la stessa riga della Borsa per gli slot del tentativo.'};
  if(row)onSelectInventory?.(row.id);
  setAssignments(old=>{const next={...old};if(itemId===null)delete next[slotId];else next[slotId]=itemId;return next;});
  setValues(old=>({...old,[slotId]:itemId!==null}));return {ok:true};
 };
  const firstKnob = mach.elements.find((e) => e.type === 'knob');

  const getLinkedKnob = (meterId: string) => {
    const meter = mach.elements.find((e) => e.id === meterId);
    if (!meter) return firstKnob;
    return (
      (meter.linkedKnobId ? mach.elements.find((e) => e.id === meter.linkedKnobId && e.type === 'knob') : undefined) ||
      firstKnob
    );
  };

  const getLinkedMetersForKnob = (knobId: string) =>
    mach.elements.filter(
      (m) =>
        (m.type === 'stability_meter' || m.type === 'gauge') &&
        (m.linkedKnobId === knobId || (!m.linkedKnobId && firstKnob?.id === knobId))
    );

  const isElementOperational = (elementId: string): boolean => {
    const target = mach.elements.find((e) => e.id === elementId);
    if (!target) return true;
    if (target.type === 'item_slot') {
      return Boolean(installed[target.id])||Boolean(session.slotAssignments[target.id])&&String(inventoryId)===session.slotAssignments[target.id];
    }
    if (target.type === 'circuit_grid') {
      return Boolean(circuitEval?.allSatisfied);
    }
    if (target.type === 'knob') {
      const val = Number(session.machineryControlValues[target.id] ?? 35);
      return val >= mach.requiredStabilityMin && val <= mach.requiredStabilityMax;
    }
    if (target.type === 'stability_meter' || target.type === 'gauge') {
      const knob = getLinkedKnob(target.id);
      if (!knob) return false;
      const val = Number(session.machineryControlValues[knob.id] ?? 35);
      return val >= mach.requiredStabilityMin && val <= mach.requiredStabilityMax;
    }
    if (target.type === 'lever') {
      return Boolean(session.machineryControlValues[target.id]) &&
        (target.requiresElementIds||[]).every(id=>isElementOperational(id));
    }
    return true;
  };


 const handleSlotDropOrClick=async(slotId:string)=>{const picked=selectedItemId??(inventoryId?String(inventoryId):null);const result=await onInsertItem(slotId,slotAssignments[slotId]?null:picked);setFeedback({ok:result.ok,text:result.ok?'Slot provvisorio aggiornato.':result.error??'Seleziona un componente dalla Borsa.'});setSelectedItemId(null);};
 // All controls already required by the server, plus Master-selected links.
 const startRequirements=(id:string)=>mach.elements.filter(e=>e.id!==id&&(
   ['knob','stability_meter','circuit_grid','item_slot'].includes(e.type)||
   (e.type==='lever'&&e.requiredForStart)||
   (mach.elements.find(b=>b.id===id)?.requiresElementIds||[]).includes(e.id)));
 const missingStartRequirements=(id:string)=>startRequirements(id).filter(e=>!isElementOperational(e.id));
 const handleStartSequence=async(id:string)=>{
   if(disabled||sendingRef.current||missingStartRequirements(id).length)return;
   const selected=Object.entries(values).filter(([key,v])=>v===true&&mach.elements.some(e=>e.id===key&&e.type==='item_slot')&&!installed[key]);
   if(selected.length!==mach.elements.filter(e=>e.type==='item_slot'&&!installed[e.id]).length||
     selected.some(([key])=>!components.some(c=>String(c.id)===slotAssignments[key]&&c.id===inventoryId&&c.free>=selected.length))){
     setFeedback({ok:false,text:'Verifica la selezione dei componenti disponibili nella Borsa.'});return;
   }
   sendingRef.current=true;setSending(true);setFeedback(null);soundEngine.play('click');
   try{
     const nextValues={...values,[id]:true};
     const accepted=await onSubmit({machineValues:nextValues,circuitOverrides:{...overrides}});
     if(accepted===false)setFeedback({ok:false,text:'Invio non confermato. Verifica lo stato della richiesta.'});
     else if(preview)setFeedback({ok:true,text:'Avvio provato in anteprima. Nessuna richiesta reale inviata.'});
   }catch(e){setFeedback({ok:false,text:String(e)});}
   finally{sendingRef.current=false;setSending(false);}
 };
  return (
    <div className="space-y-4">
      <div className="p-3 bg-slate-900/90 border border-slate-800 rounded-lg flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-300">{mach.startupSequenceText}</p>
        {session.machineryActivated && (
          <div className="flex items-center gap-2 text-xs font-mono text-emerald-400 font-semibold">
            <CheckCircle2 className="w-4 h-4" />
            <span>Sistema operativo. Sequenza di avvio completata.</span>
          </div>
        )}
      </div>

      <label className="flex gap-2 text-xs text-cyan-200"><input type="checkbox" checked={listView||compact} disabled={compact} onChange={e=>setListView(e.target.checked)}/>Vista elenco · controlli accessibili</label>
      {/* Interactive Machinery Canvas */}
      <div className={positioned?"relative w-full aspect-[16/9] min-h-[380px] bg-slate-950 border border-slate-800 rounded-lg overflow-hidden":"relative grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-lg border border-slate-800 bg-slate-950 p-3"}>
        {mach.backgroundImageUrl&&<ProtectedImage
          src={mach.backgroundImageUrl??undefined}
          alt={device.name}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-slate-950/60" />

        {/* Visual SVG conduit lines connecting stability meters <-> knobs and levers <-> prerequisites */}
        <svg
          style={{display:positioned?undefined:'none'}} viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          {mach.elements.map((el) => {
            const cx = el.x + el.width / 2;
            const cy = el.y + el.height / 2;

            if (el.type === 'stability_meter' || el.type === 'gauge') {
              const knob = getLinkedKnob(el.id);
              if (!knob) return null;
              const val = Number(session.machineryControlValues[knob.id] ?? 35);
              const inBand = val >= mach.requiredStabilityMin && val <= mach.requiredStabilityMax;
              return (
                <line
                  key={`player-stab-${el.id}-${knob.id}`}
                  x1={cx}
                  y1={cy}
                  x2={knob.x + knob.width / 2}
                  y2={knob.y + knob.height / 2}
                  stroke={inBand ? 'rgba(52,211,153,0.75)' : 'rgba(34,211,238,0.65)'}
                  strokeWidth={0.45}
                  strokeDasharray="1.5 0.9"
                />
              );
            }

            if ((el.type === 'lever'||el.type === 'button') && el.requiresElementIds && el.requiresElementIds.length > 0) {
              return el.requiresElementIds.map((reqId) => {
                const reqEl = mach.elements.find((r) => r.id === reqId);
                if (!reqEl) return null;
                const ready = isElementOperational(reqId);
                return (
                  <line
                    key={`player-lever-${el.id}-${reqEl.id}`}
                    x1={reqEl.x + reqEl.width / 2}
                    y1={reqEl.y + reqEl.height / 2}
                    x2={cx}
                    y2={cy}
                    stroke={ready ? 'rgba(52,211,153,0.7)' : 'rgba(244,63,94,0.55)'}
                    strokeWidth={0.45}
                    strokeDasharray="1.1 0.9"
                  />
                );
              });
            }

            return null;
          })}
        </svg>

        {mach.elements.map((el) => {
          const style: React.CSSProperties = positioned ? {
            left: `${el.x}%`,
            top: `${el.y}%`,
            width: `${el.width}%`,
            height: `${el.height}%`,
          } : {};

          if (el.type === 'item_slot') {
            const assignedId = session.slotAssignments[el.id];
            const assignedItem = installed[el.id]?{name:'Componente installato'}:inventoryItems.find((i) => i.id === assignedId);
            return (
              <div
                key={el.id}
                role="button" tabIndex={disabled?-1:0} aria-label={el.label} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();void handleSlotDropOrClick(el.id);}}}
                style={style}
                onDragOver={(e) => e.preventDefault()}
                onDrop={async (e) => {
                  e.preventDefault();
                  const itemId = e.dataTransfer.getData('text/silph-item');
                  if (itemId) {
                    const res = await onInsertItem(el.id, itemId);
                    setFeedback({
                      ok: res.ok,
                      text: res.ok ? 'Componente inserito.' : res.error || 'Componente incompatibile.',
                    });
                  }
                }}
                onClick={() => handleSlotDropOrClick(el.id)}
                className={`${positioned?'absolute':'relative min-h-[8rem]'} p-2 rounded border-2 backdrop-blur-sm cursor-pointer flex flex-col items-center justify-center text-center transition-colors ${
                  assignedItem
                    ? 'border-emerald-400 bg-emerald-950/75 text-emerald-100'
                    : selectedItemId
                    ? 'border-cyan-400 bg-cyan-950/60 text-cyan-100'
                    : 'border-amber-400/70 bg-slate-950/80 text-slate-200 hover:border-cyan-400'
                }`}
              >
                <Cpu className="w-4 h-4 mb-1 shrink-0" />
                <div className="text-[11px] font-mono font-semibold leading-tight line-clamp-2">
                  {assignedItem ? assignedItem.name : el.label}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  {installed[el.id]?'Installato · rimozione Master':assignedItem ? 'Provvisorio · tocca per rimuovere' : 'Trascina o clicca'}
                </div>
              </div>
            );
          }

          if (el.type === 'circuit_grid') {
            return (
              <div
                key={el.id}
                style={style}
                className={`${positioned?'absolute':'relative min-h-[12rem]'} p-2.5 rounded border border-slate-700 bg-slate-950/88 backdrop-blur-sm flex flex-col justify-between overflow-hidden`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-mono mb-1">
                  <span className="text-cyan-300 truncate">{el.label}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    {circuitEval && (
                      <span className={circuitEval.allSatisfied ? 'text-emerald-400' : 'text-amber-400'}>
                        {circuitEval.destinationsSatisfied}/{circuitEval.destinationsTotal}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setCircuitModalOpen(true)}
                      className="px-2 py-0.5 bg-slate-800 hover:bg-slate-700 rounded text-[11px] text-slate-200"
                    >
                      Espandi
                    </button>
                  </div>
                </div>
                {circuitPuzzle && (
                  <div className="flex-1 overflow-auto">
                    <RotatingCircuitsGame
                      gridConfig={mach.circuitGrid!} machineMode disabled={disabled}
                      overrides={session.circuitOverrides}
                      inventoryItems={[]}
                      onCellUpdate={onCircuitUpdate}
                      embedded
                    />
                  </div>
                )}
              </div>
            );
          }

          if (el.type === 'stability_meter' || el.type === 'gauge') {
            const linkedKnob = getLinkedKnob(el.id);
            const meterVal = linkedKnob ? Number(session.machineryControlValues[linkedKnob.id] ?? 35) : 35;
            const inBand = Boolean(linkedKnob) && meterVal >= mach.requiredStabilityMin && meterVal <= mach.requiredStabilityMax;
            return (
              <div
                key={el.id}
                style={style}
                className={`${positioned?'absolute':'relative min-h-[8rem]'} p-2.5 rounded border bg-slate-950/88 backdrop-blur-sm flex flex-col justify-between transition-colors ${
                  inBand ? 'border-emerald-500/60' : 'border-cyan-500/50'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-200 gap-1">
                  <span className="flex items-center gap-1 truncate">
                    <Gauge className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    <span className="truncate">{el.label}</span>
                  </span>
                  <span className={inBand ? 'text-emerald-400 font-bold shrink-0' : 'text-amber-400 font-bold shrink-0'}>
                    {meterVal}%
                  </span>
                </div>
                <div className="h-3 bg-slate-900 border border-slate-800 rounded relative overflow-hidden">
                  <div
                    className="absolute top-0 bottom-0 bg-emerald-500/30 border-x border-emerald-400"
                    style={{
                      left: `${mach.requiredStabilityMin}%`,
                      width: `${mach.requiredStabilityMax - mach.requiredStabilityMin}%`,
                    }}
                  />
                  <div
                    className={`h-full transition-all ${inBand ? 'bg-emerald-400' : 'bg-amber-400'}`}
                    style={{ width: `${meterVal}%` }}
                  />
                </div>
                <div className="flex items-center justify-between gap-1 text-[9.5px] font-mono text-slate-400">
                  <span className="truncate">
                    Banda: {mach.requiredStabilityMin}–{mach.requiredStabilityMax}%
                  </span>
                  {linkedKnob && (
                    <span className="flex items-center gap-1 text-cyan-300 truncate shrink" title={`Regolato da: ${linkedKnob.label}`}>
                      <Link2 className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{linkedKnob.label}</span>
                    </span>
                  )}
                </div>
              </div>
            );
          }

          if (el.type === 'knob') {
            const val = Number(session.machineryControlValues[el.id] ?? 35);
            const linkedMeters = getLinkedMetersForKnob(el.id);
            const inBand = val >= mach.requiredStabilityMin && val <= mach.requiredStabilityMax;
            return (
              <div
                key={el.id}
                style={style}
                className={`${positioned?'absolute':'relative min-h-[8rem]'} p-2.5 rounded border bg-slate-950/88 backdrop-blur-sm flex flex-col justify-between transition-colors ${
                  linkedMeters.length > 0
                    ? inBand
                      ? 'border-emerald-500/60'
                      : 'border-cyan-500/50'
                    : 'border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-200 gap-1">
                  <span className="flex items-center gap-1 truncate">
                    <Sliders className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="truncate">{el.label}</span>
                  </span>
                  <span className={inBand ? 'text-emerald-400 font-bold shrink-0' : 'text-cyan-300 shrink-0'}>
                    {val}%
                  </span>
                </div>
                <span aria-hidden="true" className="relative mx-auto block size-6 shrink-0 rounded-full border-2 border-amber-400 bg-slate-800" style={{transform:`rotate(${val*2.7-135}deg)`}}><span className="absolute left-1/2 top-0 h-2 w-0.5 bg-amber-300"/></span>
                <input
                  disabled={disabled} aria-label={el.label} type="range"
                  min={0}
                  max={100}
                  value={val}
                  onChange={(e) => {
                    soundEngine.play('click');
                    onMachineAction(el.id, Number(e.target.value));
                  }}
                  className="w-full accent-amber-400"
                />
                {linkedMeters.length > 0 && (
                  <div
                    className="flex items-center gap-1 text-[9.5px] font-mono text-cyan-300 truncate"
                    title={`Regola: ${linkedMeters.map((m) => m.label).join(', ')}`}
                  >
                    <Link2 className="w-2.5 h-2.5 shrink-0" />
                    <span className="truncate">
                      Regola: {linkedMeters.map((m) => m.label).join(', ')}
                    </span>
                  </div>
                )}
              </div>
            );
          }

          if (el.type === 'lever') {
            const reqElements = (el.requiresElementIds || [])
              .map((id) => mach.elements.find((r) => r.id === id))
              .filter((r): r is NonNullable<typeof r> => Boolean(r));
            const missingReqs = reqElements.filter((r) => !isElementOperational(r.id));
            const isLocked = missingReqs.length > 0;
            const on = !isLocked && Boolean(session.machineryControlValues[el.id]);

            return (
              <button
                key={el.id}
                disabled={disabled} type="button"
                style={style}
                onClick={async () => {
                  if (isLocked) {
                    soundEngine.play('access_denied');
                    setFeedback({
                      ok: false,
                      text: `Leva "${el.label}" bloccata. Rendere prima operativo: ${missingReqs
                        .map((r) => r.label)
                        .join(', ')}.`,
                    });
                    return;
                  }
                  soundEngine.play('click');
                  const res = await onMachineAction(el.id, !on);
                  if (!res.ok && res.error) {
                    setFeedback({ ok: false, text: res.error });
                  }
                }}
                title={
                  isLocked
                    ? `Bloccata — richiede: ${missingReqs.map((r) => r.label).join(', ')}`
                    : on
                    ? 'Leva inserita — clicca per disinserire'
                    : 'Sbloccata — clicca per inserire'
                }
                className={`${positioned?'absolute':'relative min-h-[8rem]'} p-2 rounded border-2 font-mono text-xs flex flex-col items-center justify-center text-center transition-colors ${
                  isLocked
                    ? 'border-rose-500/60 bg-slate-950/90 text-slate-400 cursor-not-allowed'
                    : on
                    ? 'border-emerald-400 bg-emerald-950/85 text-emerald-100'
                    : 'border-amber-400/80 bg-slate-900/90 text-amber-100 hover:border-cyan-400'
                }`}
              >
                <span aria-hidden="true" className="relative mb-1 flex h-9 w-7 justify-center rounded-full border border-slate-600 bg-slate-950"><span className={`absolute h-7 w-2 origin-bottom rounded bg-slate-300 transition-transform ${on?'rotate-[-30deg]':'rotate-[30deg]'}`}><span className="absolute -left-1 -top-1 size-4 rounded-full bg-rose-500"/></span></span>
                <div className="flex items-center gap-1 max-w-full">
                  {isLocked ? (
                    <Lock className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  ) : (
                    <Unlock className={`w-3.5 h-3.5 shrink-0 ${on ? 'text-emerald-400' : 'text-amber-400'}`} />
                  )}
                  <span className="truncate font-semibold">{el.label}</span>
                </div>
                <span
                  className={`text-[10px] mt-0.5 font-semibold ${
                    isLocked ? 'text-rose-400' : on ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {isLocked ? 'BLOCCATA' : on ? 'INSERITA' : reqElements.length > 0 ? 'SBLOCCATA — INSERISCI' : 'DISINSERITA'}
                </span>
                {isLocked && (
                  <span className="text-[9px] text-slate-400 mt-0.5 line-clamp-2 leading-tight">
                    Richiede: {missingReqs.map((r) => r.label).join(', ')}
                  </span>
                )}
              </button>
            );
          }

          if (el.type === 'display') {
            return (
              <div
                key={el.id}
                style={style}
                className={`${positioned?'absolute':'relative min-h-[8rem]'} p-2 rounded border border-cyan-500/40 bg-slate-950/90 font-mono text-xs text-cyan-300 flex items-center justify-center text-center`}
              >
                {el.displayText || el.label}
              </div>
            );
          }

          // Button (Power / Ignition)
          const missingStart=missingStartRequirements(el.id);
          const startLocked=missingStart.length>0;
          return (
            <button
              key={el.id}
              type="button"
              style={style}
              onClick={() => void handleStartSequence(el.id)}
              disabled={disabled||sending||startLocked}
              aria-label={el.label}
              aria-description={startLocked?'Richiede: '+missingStart.map(e=>e.label).join(', '):sending?'Invio in corso':'Avvia e invia il controllo'}
              title={startLocked?'Richiede: '+missingStart.map(e=>e.label).join(', '):'Avvia e invia il controllo'}
              className={`${positioned?'absolute':'relative min-h-[8rem]'} p-2 rounded border-2 font-medium text-xs sm:text-sm flex items-center justify-center gap-2 transition-all active:scale-95 ${
                startLocked||disabled
                  ? 'border-slate-600 bg-slate-900 text-slate-400 cursor-not-allowed'
                  : sending
                  ? 'border-cyan-500 bg-cyan-950 text-cyan-200 cursor-wait'
                  : 'border-emerald-400 bg-emerald-700 hover:bg-emerald-600 text-white font-semibold'
              }`}
            >
              {startLocked?<Lock className="w-4 h-4 shrink-0"/>:<Power className="w-4 h-4 shrink-0"/>}
              <span className="min-w-0 flex flex-col text-center leading-tight">
                <span className="truncate">{sending?'Invio…':el.label}</span>
                {startLocked&&<span className="text-[9px] line-clamp-2">Richiede: {missingStart.map(e=>e.label).join(', ')}</span>}
              </span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded border text-xs font-mono flex items-center gap-2 ${
            feedback.ok
              ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-200'
              : 'border-amber-500/50 bg-amber-950/40 text-amber-200'
          }`}
        >
          {feedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Player Virtual Inventory Dock (supports drag-and-drop AND click-to-select for touchscreens) */}
      <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-lg space-y-2.5">
        <div className="flex items-center justify-between text-xs font-mono text-slate-300">
          <span className="flex items-center gap-1.5">
            <Package className="w-4 h-4 text-cyan-400" />
            Inventario Componenti Disponibili (trascina o tocca per inserire negli slot)
          </span>
          {selectedItemId && (
            <button
              type="button"
              onClick={() => setSelectedItemId(null)}
              className="text-amber-400 hover:underline"
            >
              Annulla selezione
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {inventoryItems.map((it) => {
            const isSelected = selectedItemId === it.id;
            const isPlaced = Object.values(session.slotAssignments).includes(it.id);
            return (
              <button
                key={it.id}
                type="button"
                disabled={disabled} draggable={!disabled}
                onDragStart={(e) => e.dataTransfer.setData('text/silph-item', it.id)}
                onClick={() => {
                  soundEngine.play('click');
                  setSelectedItemId(isSelected ? null : it.id);
                }}
                className={`px-3 py-2 rounded border text-left transition-colors ${
                  isSelected
                    ? 'border-cyan-400 bg-cyan-950/70 text-white'
                    : isPlaced
                    ? 'border-emerald-700/60 bg-emerald-950/30 text-emerald-200'
                    : 'border-slate-700 bg-slate-950 hover:border-slate-500 text-slate-200'
                }`}
              >
                <div className="text-xs font-medium">{it.name}</div>
                <div className="text-[10px] font-mono text-slate-400">
                  {it.quantity} disponibili · {Object.values(slotAssignments).filter(id=>id===it.id).length} provvisori
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {!mach.elements.some(e=>e.type==='button')&&<p role="status" className="text-xs text-amber-300">Macchinario senza pulsante di avvio configurato.</p>}
      {preview&&<p className="text-xs text-amber-300">Anteprima isolata · nessuna risorsa, richiesta o entità viene modificata.</p>}
      {circuitModalOpen&&mach.circuitGrid&&<SilphDialog icon={Cpu} title="Circuiti energetici" wide onClose={()=>setCircuitModalOpen(false)}><RotatingCircuitsGame gridConfig={mach.circuitGrid} machineMode disabled={disabled} overrides={overrides} inventoryItems={[]} onCellUpdate={onCircuitUpdate} embedded/></SilphDialog>}

    </div>
  );
}
