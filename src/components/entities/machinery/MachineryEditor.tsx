// Visual editor recovered from Terminale-Silph 859f63e; entity-draft adapter.
import React, {useMemo,useRef,useState} from 'react';
import {Plus,Trash2,Upload,Eye,Move,Link2,Lock} from 'lucide-react';
import type {CircuitCell,CircuitGridConfig,EnergyType} from '../circuitTypes';
import {evaluateCircuitGrid} from '../circuitEngine';
import {ENERGY_COLORS,ENERGY_LABELS,RotatingCircuitsGame} from '../puzzles/RotatingCircuitsGame';
import {EntityItemPicker,type EntityCatalogItem} from '../EntityMasterFields';
import {NumberStepper,masterField} from '../../MasterRecordFields';
import {ProtectedImage} from '../../ProtectedImage';
import {machineKinds,normalizeMachine,type MachineryConfig,type MachineryElement,type MachineryElementType} from './types';
interface Props {value:MachineryConfig;items:EntityCatalogItem[];disabled:boolean;onChange:(v:MachineryConfig)=>void;onUploadMedia:(f:File)=>Promise<string|null>;onOpenPreview:()=>void;}
export function MachineryEditor({value,items,disabled,onChange,onUploadMedia,onOpenPreview}:Props){
 const mach=normalizeMachine(value);
 const draft={name:'',machinery:mach};
 const setDraft=(next:typeof draft)=>{if(!disabled)onChange(next.machinery);};
 const [selectedElId,setSelectedElId]=useState<string|null>(mach.elements[0]?.id??null);
 const [subTab,setSubTab]=useState<'canvas'|'circuits'>('canvas');
 const [selectedCircuitKey,setSelectedCircuitKey]=useState('0,0');
 const [showLines,setShowLines]=useState(true);
 const canvasRef=useRef<HTMLDivElement|null>(null);
 const dragModeRef=useRef<{id:string;mode:'move'|'resize';startX:number;startY:number;origEl:MachineryElement}|null>(null);
 const newGrid=(rows:number,cols:number):CircuitGridConfig=>({rows,cols,cells:Array.from({length:rows*cols},(_,i)=>({row:Math.floor(i/cols),col:i%cols,type:'empty',rotation:0}))});
 const activeCircuitGrid=mach.circuitGrid??newGrid(3,3);
 const circuitEval=useMemo(()=>evaluateCircuitGrid(activeCircuitGrid,{},[]),[mach.circuitGrid]);
 const selectedEl=mach.elements.find(e=>e.id===selectedElId);
 const updateElement=(id:string,patch:Partial<MachineryElement>)=>setDraft({...draft,machinery:{...mach,elements:mach.elements.map(e=>e.id===id?{...e,...patch}:e)}});
 const addElement=(type:MachineryElementType)=>{if(disabled||mach.elements.length>=30)return;const id=crypto.randomUUID();const el:MachineryElement={id,type,label:machineKinds[type],x:15,y:20,width:type==='circuit_grid'?35:18,height:type==='circuit_grid'?45:16,displayText:'',linkedKnobId:null,requiresElementIds:[],requiredForStart:false,itemId:null};setDraft({...draft,machinery:{...mach,elements:[...mach.elements,el],...(type==='circuit_grid'&&!mach.circuitGrid?{circuitGrid:newGrid(3,3)}:{})}});setSelectedElId(id);};
 const handleCanvasPointerMove=(e:React.PointerEvent)=>{const drag=dragModeRef.current,rect=canvasRef.current?.getBoundingClientRect();if(disabled||!drag||!rect)return;const dx=(e.clientX-drag.startX)/rect.width*100,dy=(e.clientY-drag.startY)/rect.height*100;const old=drag.origEl;updateElement(drag.id,drag.mode==='move'?{x:Math.max(0,Math.min(100-old.width,Math.round(old.x+dx))),y:Math.max(0,Math.min(100-old.height,Math.round(old.y+dy)))}:{width:Math.max(8,Math.min(100-old.x,Math.round(old.width+dx))),height:Math.max(8,Math.min(100-old.y,Math.round(old.height+dy)))});};
 const updateCircuitCell=(row:number,col:number,patch:Partial<CircuitCell>)=>setDraft({...draft,machinery:{...mach,circuitGrid:{...activeCircuitGrid,cells:activeCircuitGrid.cells.map(c=>c.row===row&&c.col===col?{...c,...patch}:c)}}});
 const resize=(rows:number,cols:number)=>{if(disabled)return;if(activeCircuitGrid.cells.some(c=>c.type!=='empty'&&(c.row>=rows||c.col>=cols))&&!window.confirm('Le celle fuori dalla nuova griglia verranno rimosse dalla bozza. Continuare?'))return;const next=newGrid(rows,cols);next.cells=next.cells.map(c=>activeCircuitGrid.cells.find(old=>old.row===c.row&&old.col===c.col)??c);setDraft({...draft,machinery:{...mach,circuitGrid:next}});setSelectedCircuitKey('0,0');};
 const [selRow,selCol]=selectedCircuitKey.split(',').map(Number);
 const selectedCell=activeCircuitGrid.cells.find(c=>c.row===selRow&&c.col===selCol);
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-5">
      <label className="flex gap-2 text-xs"><input type="checkbox" checked={showLines} onChange={e=>setShowLines(e.target.checked)}/>Mostra collegamenti</label>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">Editor visuale macchinari e circuiti</h2>
          <p className="text-xs text-slate-400">
            Trascina e ridimensiona i controlli sull’immagine del macchinario e progetta i circuiti energetici.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenPreview}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs rounded flex items-center gap-1.5"
          >
            <Eye className="w-3.5 h-3.5 text-cyan-400" />
            Anteprima Giocatore
          </button>

        </div>
      </div>

      <div className="flex gap-1 p-1 bg-[#0D1424] border border-slate-800 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setSubTab('canvas')}
          className={`px-4 py-1.5 rounded text-xs font-medium ${
            subTab === 'canvas' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Pannello Visuale Macchinario
        </button>
        <button
          type="button"
          onClick={() => setSubTab('circuits')}
          className={`px-4 py-1.5 rounded text-xs font-medium ${
            subTab === 'circuits' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Editor Circuiti Energetici
        </button>
      </div>

      {subTab === 'canvas' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Drag & Resize Canvas */}
          <div className="lg:col-span-8 space-y-3">
            <div className="flex flex-wrap items-center gap-2 p-2.5 bg-[#0D1424] border border-slate-800 rounded-lg">
              <span className="text-xs text-slate-400 mr-1">Aggiungi elemento:</span>
              {(
                [
                  ['item_slot', 'Slot Oggetto'],
                  ['button', 'Pulsante'],
                  ['lever', 'Leva'],
                  ['knob', 'Manopola'],
                  ['display', 'Display'],
                  ['stability_meter', 'Stabilità'],
                  ['gauge', 'Indicatore'],
                  ['circuit_grid', 'Griglia Circuiti'],
                ] as Array<[MachineryElementType, string]>
              ).map(([t, label]) => (
                <button
                  key={t}
                  type="button"
                  disabled={disabled || mach.elements.length>=30} onClick={() => addElement(t)}
                  className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded text-[11px] text-slate-200 flex items-center gap-1"
                >
                  <Plus className="w-3 h-3 text-cyan-400" />
                  {label}
                </button>
              ))}
              {mach.backgroundImageUrl&&<button type="button" className="silph-tasto-menu" onClick={()=>setDraft({...draft,machinery:{...mach,backgroundImageUrl:null}})}>Rimuovi sfondo</button>}
              <label className="ml-auto px-2.5 py-1 bg-slate-800 hover:bg-slate-700 rounded text-[11px] text-cyan-300 cursor-pointer flex items-center gap-1">
                <Upload className="w-3 h-3" />
                Sfondo macchinario
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const url = await onUploadMedia(f);
                    if (url) setDraft({ ...draft, machinery: { ...mach, backgroundImageUrl: url } });
                  }}
                />
              </label>
            </div>

            <div
              ref={canvasRef}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={() => {
                dragModeRef.current = null;
              }}
              onPointerCancel={() => { dragModeRef.current = null; }}
              className="relative w-full aspect-[16/9] bg-slate-950 border border-slate-700 rounded-lg overflow-hidden select-none touch-none"
            >
              {mach.backgroundImageUrl&&<ProtectedImage
                src={mach.backgroundImageUrl??undefined}
                alt="Sfondo macchinario"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-55 pointer-events-none"
              />}
              {/* Visual SVG connector lines for stability-knob links & lever prerequisites */}
              <svg
                style={{display:showLines?undefined:'none'}} viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full pointer-events-none z-10"
              >
                {mach.elements.map((el) => {
                  const cx = el.x + el.width / 2;
                  const cy = el.y + el.height / 2;

                  if (el.type === 'stability_meter' || el.type === 'gauge') {
                    const targetKnob =
                      (el.linkedKnobId ? mach.elements.find((k) => k.id === el.linkedKnobId && k.type === 'knob') : undefined) ||
                      mach.elements.find((k) => k.type === 'knob');
                    if (!targetKnob) return null;
                    const kx = targetKnob.x + targetKnob.width / 2;
                    const ky = targetKnob.y + targetKnob.height / 2;
                    const active = selectedElId === el.id || selectedElId === targetKnob.id;
                    return (
                      <line
                        key={`link-stab-${el.id}-${targetKnob.id}`}
                        x1={cx}
                        y1={cy}
                        x2={kx}
                        y2={ky}
                        stroke={active ? '#22d3ee' : 'rgba(34,211,238,0.45)'}
                        strokeWidth={active ? 0.65 : 0.38}
                        strokeDasharray="1.6 1"
                      />
                    );
                  }

                  if ((el.type === 'lever'||el.type === 'button') && el.requiresElementIds && el.requiresElementIds.length > 0) {
                    return el.requiresElementIds.map((reqId) => {
                      const reqEl = mach.elements.find((r) => r.id === reqId);
                      if (!reqEl) return null;
                      const rx = reqEl.x + reqEl.width / 2;
                      const ry = reqEl.y + reqEl.height / 2;
                      const active = selectedElId === el.id || selectedElId === reqEl.id;
                      return (
                        <line
                          key={`link-lever-${el.id}-${reqEl.id}`}
                          x1={rx}
                          y1={ry}
                          x2={cx}
                          y2={cy}
                          stroke={active ? '#fbbf24' : 'rgba(251,191,36,0.45)'}
                          strokeWidth={active ? 0.65 : 0.38}
                          strokeDasharray="1.1 0.9"
                        />
                      );
                    });
                  }

                  return null;
                })}
              </svg>

              {mach.elements.map((el) => {
                const isSel = el.id === selectedElId;
                const linkedKnob =
                  el.type === 'stability_meter' || el.type === 'gauge'
                    ? (el.linkedKnobId ? mach.elements.find((k) => k.id === el.linkedKnobId && k.type === 'knob') : undefined) ||
                      mach.elements.find((k) => k.type === 'knob')
                    : undefined;
                const linkedMeters =
                  el.type === 'knob'
                    ? mach.elements.filter(
                        (m) =>
                          (m.type === 'stability_meter' || m.type === 'gauge') &&
                          (m.linkedKnobId === el.id ||
                            (!m.linkedKnobId && mach.elements.find((k) => k.type === 'knob')?.id === el.id))
                      )
                    : [];
                const leverReqCount =
                  (el.type === 'lever'||el.type === 'button')
                    ? (el.requiresElementIds || []).filter((id) => mach.elements.some((r) => r.id === id)).length
                    : 0;
                const isRelatedToSelected =
                  selectedEl &&
                  ((selectedEl.type === 'stability_meter' && linkedMeters.some((m) => m.id === selectedEl.id)) ||
                    (selectedEl.type === 'knob' && linkedKnob?.id === selectedEl.id) ||
                    ((selectedEl.type === 'lever'||selectedEl.type === 'button') && selectedEl.requiresElementIds?.includes(el.id)) ||
                    ((el.type === 'lever'||el.type === 'button') && el.requiresElementIds?.includes(selectedEl.id)));

                return (
                  <div
                    key={el.id}
                    role="button" tabIndex={0} aria-label={`Seleziona ${el.label}`} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelectedElId(el.id);}}}
                    style={{
                      left: `${el.x}%`,
                      top: `${el.y}%`,
                      width: `${el.width}%`,
                      height: `${el.height}%`,
                    }}
                    onPointerDown={(e) => {
                      if(disabled)return;
                      e.stopPropagation();
                      canvasRef.current?.setPointerCapture(e.pointerId);
                      setSelectedElId(el.id);
                      dragModeRef.current = {
                        id: el.id,
                        mode: 'move',
                        startX: e.clientX,
                        startY: e.clientY,
                        origEl: el,
                      };
                    }}
                    className={`absolute rounded border-2 p-1.5 cursor-move flex flex-col justify-between ${
                      isSel
                        ? 'border-cyan-400 bg-cyan-950/75 text-white z-20'
                        : isRelatedToSelected
                        ? 'border-emerald-400 bg-emerald-950/60 text-white z-15'
                        : 'border-amber-400/70 bg-slate-950/75 text-slate-200 z-10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                      <span className="truncate">{el.label}</span>
                      <Move className="w-3 h-3 shrink-0 opacity-70" />
                    </div>
                    <div className="space-y-0.5">
                      {(el.type === 'stability_meter' || el.type === 'gauge') && (
                        <div className="text-[9px] font-mono text-cyan-300 flex items-center gap-1 truncate">
                          <Link2 className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">
                            {linkedKnob ? linkedKnob.label : 'Nessuna manopola'}
                          </span>
                        </div>
                      )}
                      {el.type === 'knob' && linkedMeters.length > 0 && (
                        <div className="text-[9px] font-mono text-cyan-300 flex items-center gap-1 truncate">
                          <Link2 className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">
                            {linkedMeters.map((m) => m.label).join(', ')}
                          </span>
                        </div>
                      )}
                      {(el.type === 'lever'||el.type === 'button') && leverReqCount > 0 && (
                        <div className="text-[9px] font-mono text-amber-300 flex items-center gap-1 truncate">
                          <Lock className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">
                            {leverReqCount} {leverReqCount === 1 ? 'prerequisito' : 'prerequisiti'}
                          </span>
                        </div>
                      )}
                      <div className="text-[9px] font-mono text-slate-400">
                        {machineKinds[el.type]} · {el.width}%×{el.height}%
                      </div>
                    </div>
                    {/* Resize handle bottom-right */}
                    <div
                      onPointerDown={(e) => {
                        if(disabled)return;
                        e.stopPropagation();
                        canvasRef.current?.setPointerCapture(e.pointerId);
                        setSelectedElId(el.id);
                        dragModeRef.current = {
                          id: el.id,
                          mode: 'resize',
                          startX: e.clientX,
                          startY: e.clientY,
                          origEl: el,
                        };
                      }}
                      className="w-3.5 h-3.5 bg-cyan-400 rounded-tl absolute bottom-0 right-0 cursor-nwse-resize"
                      title="Trascina per ridimensionare"
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-slate-400 px-1">
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-4 border-t-2 border-dashed border-cyan-400" />
                Collegamento Indicatore Stabilità ↔ Manopola
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-4 border-t-2 border-dashed border-amber-400" />
                Prerequisito di sblocco Leva di Controllo
              </span>
            </div>
          </div>

          {/* Right: Element Properties & Global Machine Settings */}
          <div className="lg:col-span-4 space-y-4">
            <div className="p-4 bg-[#0D1424] border border-slate-800 rounded-lg space-y-3">
              <h3 className="text-sm font-semibold text-white">Proprietà Elemento Selezionato</h3>
              {selectedEl ? (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="block text-slate-400 mb-1">Etichetta</label>
                    <input
                      type="text" maxLength={120}
                      value={selectedEl.label}
                      onChange={(e) => updateElement(selectedEl.id, { label: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-white"
                    />
                  </div>

                  {selectedEl.type==='item_slot'&&<EntityItemPicker label="Componente richiesto" items={items} disabled={disabled} clearable={false} value={selectedEl.itemId} onChange={itemId=>updateElement(selectedEl.id,{itemId})}/>}
                  <div className="grid grid-cols-2 gap-2">{(['x','y','width','height'] as const).map(key=><NumberStepper key={key} label={{x:'X (%)',y:'Y (%)',width:'Larghezza (%)',height:'Altezza (%)'}[key]} value={selectedEl[key]} min={key==='x'||key==='y'?0:8} max={key==='x'?100-selectedEl.width:key==='y'?100-selectedEl.height:key==='width'?100-selectedEl.x:100-selectedEl.y} disabled={disabled} onChange={n=>updateElement(selectedEl.id,{[key]:Math.round(n??0)})}/>)}</div>
                  {selectedEl.type === 'display' && (
                    <div>
                      <label className="block text-slate-400 mb-1">Testo visualizzato</label>
                      <input
                        type="text" maxLength={1000}
                        value={selectedEl.displayText || ''}
                        onChange={(e) => updateElement(selectedEl.id, { displayText: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-white"
                      />
                    </div>
                  )}

                  {(selectedEl.type === 'stability_meter' || selectedEl.type === 'gauge') && (
                    <div className="p-2.5 bg-cyan-950/30 border border-cyan-800/60 rounded space-y-2">
                      <label className="flex items-center gap-1.5 text-cyan-300 font-medium">
                        <Link2 className="w-3.5 h-3.5" />
                        Manopola di regolazione collegata
                      </label>
                      {mach.elements.some((e) => e.type === 'knob') ? (
                        <>
                          <select
                            value={selectedEl.linkedKnobId || ''}
                            onChange={(e) =>
                              updateElement(selectedEl.id, { linkedKnobId: e.target.value || null })
                            }
                            className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-white"
                          >
                            <option value="">Automatica (prima manopola del pannello)</option>
                            {mach.elements
                              .filter((e) => e.type === 'knob')
                              .map((k) => (
                                <option key={k.id} value={k.id}>
                                  {k.label}
                                </option>
                              ))}
                          </select>
                          <p className="text-[10px] text-slate-400 leading-snug">
                            Sul pannello giocatore apparirà una linea e un’etichetta che indica chiaramente quale manopola regola questo indicatore.
                          </p>
                        </>
                      ) : (
                        <p className="text-[11px] text-amber-300">
                          Aggiungi almeno una <strong>Manopola</strong> al pannello per collegare questo indicatore.
                        </p>
                      )}
                    </div>
                  )}

                  {selectedEl.type === 'knob' && (
                    <div className="p-2.5 bg-cyan-950/25 border border-slate-700 rounded space-y-1.5">
                      <div className="flex items-center gap-1.5 text-cyan-300 font-medium">
                        <Link2 className="w-3.5 h-3.5" />
                        Indicatori di stabilità collegati
                      </div>
                      {(() => {
                        const firstKnobId = mach.elements.find((e) => e.type === 'knob')?.id;
                        const bound = mach.elements.filter(
                          (m) =>
                            (m.type === 'stability_meter' || m.type === 'gauge') &&
                            (m.linkedKnobId === selectedEl.id ||
                              (!m.linkedKnobId && firstKnobId === selectedEl.id))
                        );
                        return bound.length > 0 ? (
                          <ul className="space-y-1 text-[11px] text-slate-200 font-mono">
                            {bound.map((m) => (
                              <li key={m.id} className="px-2 py-1 bg-slate-950 border border-slate-800 rounded">
                                ⇄ {m.label}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-[10px] text-slate-400">
                            Nessun indicatore collegato. Seleziona un Indicatore di Stabilità per associarlo a questa manopola.
                          </p>
                        );
                      })()}
                    </div>
                  )}

                  {(selectedEl.type === 'lever'||selectedEl.type === 'button') && (
                    <div className="p-2.5 bg-amber-950/25 border border-amber-800/60 rounded space-y-2.5">
                      <div className="flex items-center gap-1.5 text-amber-300 font-medium">
                        <Lock className="w-3.5 h-3.5" />
                        {selectedEl.type==='button'?'Prerequisiti di avvio':'Prerequisiti per inserire la leva'}
                      </div>
                      <p className="text-[10px] text-slate-400 leading-snug">
                        {selectedEl.type==='button'?'Seleziona i moduli da collegare ad Avvio. Il pulsante resta bloccato anche se mancano i controlli obbligatori del macchinario.':'Seleziona i moduli che devono essere già operativi prima che il giocatore possa inserire questa leva.'}
                      </p>

                      {(() => {
                        const candidates = mach.elements.filter(
                          (c) =>
                            c.id !== selectedEl.id &&
                            (c.type === 'circuit_grid' ||
                              c.type === 'item_slot' ||
                              c.type === 'stability_meter' ||
                              c.type === 'gauge' ||
                              c.type === 'knob' ||
                              (selectedEl.type==='button'&&c.type==='lever'))
                        );
                        const activeReqs = selectedEl.requiresElementIds || [];

                        const toggleReq = (id: string) => {
                          const next = activeReqs.includes(id)
                            ? activeReqs.filter((r) => r !== id)
                            : [...activeReqs, id];
                          updateElement(selectedEl.id, { requiresElementIds: next });
                        };

                        return (
                          <>
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  updateElement(selectedEl.id, {
                                    requiresElementIds: candidates
                                      .filter((c) => c.type === 'circuit_grid')
                                      .map((c) => c.id),
                                  })
                                }
                                className="px-2 py-0.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded text-[10px] text-cyan-300"
                              >
                                Solo Circuiti
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateElement(selectedEl.id, {
                                    requiresElementIds: candidates
                                      .filter((c) => c.type === 'item_slot')
                                      .map((c) => c.id),
                                  })
                                }
                                className="px-2 py-0.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded text-[10px] text-amber-300"
                              >
                                Tutti gli Slot
                              </button>
                              <button
                                type="button"
                                onClick={() => updateElement(selectedEl.id, { requiresElementIds: [] })}
                                className="px-2 py-0.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded text-[10px] text-slate-400"
                              >
                                {selectedEl.type==='button'?'Nessun collegamento extra':'Nessuno (libera)'}
                              </button>
                            </div>

                            {candidates.length > 0 ? (
                              <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                                {candidates.map((c) => {
                                  const kindLabel =
                                    c.type === 'circuit_grid'
                                      ? 'circuiti risolti'
                                      : c.type === 'item_slot'
                                      ? 'oggetto inserito'
                                      : c.type === 'lever'
                                      ? 'leva inserita'
                                      : 'in banda nominale';
                                  return (
                                    <label
                                      key={c.id}
                                      className="flex items-center gap-2 px-2 py-1 bg-slate-950 border border-slate-800 rounded cursor-pointer hover:border-slate-600"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={activeReqs.includes(c.id)}
                                        onChange={() => toggleReq(c.id)}
                                        className="accent-amber-400"
                                      />
                                      <span className="truncate text-[11px] text-slate-200 flex-1">{c.label}</span>
                                      <span className="text-[9px] font-mono text-slate-500 shrink-0">{kindLabel}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            ) : (
                              <p className="text-[10px] text-slate-500">
                                Nessun altro modulo disponibile sul pannello.
                              </p>
                            )}
                          </>
                        );
                      })()}

                      {selectedEl.type==='lever'&&<label className="flex items-center gap-2 pt-1 border-t border-slate-800 text-[11px] text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedEl.requiredForStart)}
                          onChange={(e) =>
                            updateElement(selectedEl.id, { requiredForStart: e.target.checked })
                          }
                          className="accent-emerald-400"
                        />
                        Richiesta inserita per avviare il macchinario
                      </label>}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const removedId = selectedEl.id;
                      setDraft({
                        ...draft,
                        machinery: {
                          ...mach,
                          elements: mach.elements
                            .filter((e) => e.id !== removedId)
                            .map((e) => ({
                              ...e,
                              linkedKnobId: e.linkedKnobId === removedId ? null : e.linkedKnobId,
                              requiresElementIds: e.requiresElementIds?.filter((id) => id !== removedId),
                            })),
                        },
                      });
                      setSelectedElId(null);
                    }}
                    className="w-full py-1.5 bg-rose-950/60 hover:bg-rose-900 border border-rose-800 rounded text-rose-200 flex items-center justify-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Rimuovi elemento
                  </button>
                </div>
              ) : (
                <p className="text-xs text-slate-400">Seleziona un controllo sul pannello per modificarne i parametri.</p>
              )}
            </div>

            <div className="p-4 bg-[#0D1424] border border-slate-800 rounded-lg space-y-3 text-xs">
              <h3 className="text-sm font-semibold text-white">Condizioni di Avvio</h3><label className="block">Sequenza di avvio<textarea className={masterField} maxLength={1000} value={mach.startupSequenceText} onChange={e=>setDraft({...draft,machinery:{...mach,startupSequenceText:e.target.value}})}/></label>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">Stabilità Min (%)</label>
                  <input
                    type="number" min={0} max={100}
                    value={mach.requiredStabilityMin}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        machinery: { ...mach, requiredStabilityMin: Math.max(0,Math.min(100,Math.round(Number(e.target.value)||0))) },
                      })
                    }
                    className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Stabilità Max (%)</label>
                  <input
                    type="number" min={0} max={100}
                    value={mach.requiredStabilityMax}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        machinery: { ...mach, requiredStabilityMax: Math.max(0,Math.min(100,Math.round(Number(e.target.value)||0))) },
                      })
                    }
                    className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Messaggio al completamento</label>
                <input
                  type="text"
                  maxLength={1000} value={mach.completionMessage}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      machinery: { ...mach, completionMessage: e.target.value },
                    })
                  }
                  className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-white"
                />
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Section 10: Energy Circuit Visual Editor */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 p-4 bg-[#0D1424] border border-slate-800 rounded-lg space-y-3">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-slate-300">
                Griglia Circuiti ({activeCircuitGrid.rows}×{activeCircuitGrid.cols})
              </span>
              <span className={circuitEval.allSatisfied ? 'text-emerald-400' : 'text-amber-400'}>
                Destinazioni valide: {circuitEval.destinationsSatisfied}/{circuitEval.destinationsTotal}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2"><NumberStepper label="Righe" value={activeCircuitGrid.rows} min={1} max={10} disabled={disabled} onChange={n=>resize(Math.round(n??1),activeCircuitGrid.cols)}/><NumberStepper label="Colonne" value={activeCircuitGrid.cols} min={1} max={10} disabled={disabled} onChange={n=>resize(activeCircuitGrid.rows,Math.round(n??1))}/></div>
            <div className="overflow-x-auto"><RotatingCircuitsGame gridConfig={activeCircuitGrid} machineMode embedded inventoryItems={[]} overrides={{}} onCellUpdate={()=>{}} onSelectCell={key=>setSelectedCircuitKey(key)} selectedCellKey={selectedCircuitKey}/></div>
            <p className="text-xs text-slate-400">Anteprima del flusso energetico · la valutazione definitiva resta al server.</p>
          </div>

          <div className="lg:col-span-5 p-4 bg-[#0D1424] border border-slate-800 rounded-lg space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-white">Cella Selezionata ({selectedCircuitKey})</h3>
            {selectedCell && (
              <div className="space-y-3">
                <div>
                  <label className="block text-slate-400 mb-1">Tipologia componente</label>
                  <select
                    value={selectedCell.type}
                    onChange={(e) =>
                      updateCircuitCell(selRow, selCol, {
                        type: e.target.value as CircuitCell['type'],
                        ...(e.target.value === 'conductor' && !selectedCell.shape ? {shape:'straight' as const} : {}),
                      })
                    }
                    className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-white"
                  >
                    <option value="empty">Vuoto</option>
                    <option value="source">Fonte di energia</option>
                    <option value="destination">Destinazione energetica</option>
                    <option value="slot">Slot cella (non innestabile nel circuito)</option><option value="elemental_cell">Cella elementale (non innestabile nel circuito)</option>
                    <option value="conductor">Conduttore</option>
                    <option value="accumulator">Accumulatore (+25)</option>
                    <option value="battery">Batteria (+25)</option>
                    <option value="resistor">Resistenza (-20)</option>
                    <option value="switch">Interruttore</option>
                    <option value="diverter">Deviatore</option>
                    <option value="converter">Convertitore tipologia</option>
                    <option value="damaged">Componente danneggiato</option>
                  </select>
                </div>

                {!['empty','damaged','slot','elemental_cell'].includes(selectedCell.type) && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-slate-400 mb-1">Forma</label>
                      <select
                        value={selectedCell.shape || 'straight'}
                        onChange={(e) =>
                          updateCircuitCell(selRow, selCol, { shape: e.target.value as CircuitCell['shape'] })
                        }
                        className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-white"
                      >
                        <option value="straight">Rettilineo</option>
                        <option value="corner">Curva</option>
                        <option value="tee">Derivazione T</option>
                        <option value="cross">Incrocio</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Rotazione</label>
                      <select
                        value={selectedCell.rotation}
                        onChange={(e) =>
                          updateCircuitCell(selRow, selCol, {
                            rotation: Number(e.target.value) as 0 | 90 | 180 | 270,
                          })
                        }
                        className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-white"
                      >
                        <option value={0}>0°</option>
                        <option value={90}>90°</option>
                        <option value={180}>180°</option>
                        <option value={270}>270°</option>
                      </select>
                    </div>
                  </div>
                )}

                {(selectedCell.type === 'source' || selectedCell.type === 'destination' || selectedCell.type === 'slot') && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-slate-400 mb-1">Tipologia energia</label>
                      <select
                        value={selectedCell.requiredType || selectedCell.energyType || 'standard'}
                        onChange={(e) => {
                          const et = e.target.value as EnergyType;
                          updateCircuitCell(selRow, selCol, { energyType: et, requiredType: et });
                        }}
                        className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-white"
                      >
                        {Object.entries(ENERGY_LABELS).map(([k, l]) => (
                          <option key={k} value={k}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">
                        {selectedCell.type === 'destination' ? 'Potenza richiesta (kW)' : 'Potenza generata (kW)'}
                      </label>
                      <input
                        type="number" min={1} max={200}
                        value={
                          selectedCell.type === 'destination'
                            ? selectedCell.requiredAmount ?? 40
                            : selectedCell.energyAmount ?? 100
                        }
                        onChange={(e) => {
                          const val = Math.max(1,Math.min(200,Math.round(Number(e.target.value)||1)));
                          updateCircuitCell(
                            selRow,
                            selCol,
                            selectedCell.type === 'destination' ? { requiredAmount: val } : { energyAmount: val }
                          );
                        }}
                        className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-white"
                      />
                    </div>
                  </div>
                )}

                {selectedCell.type === 'converter' && (
                  <div>
                    <label className="block text-slate-400 mb-1">Converti in tipologia</label>
                    <select
                      value={selectedCell.convertToType || 'standard'}
                      onChange={(e) =>
                        updateCircuitCell(selRow, selCol, { convertToType: e.target.value as EnergyType })
                      }
                      className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-white"
                    >
                      {Object.entries(ENERGY_LABELS).map(([k, l]) => (
                        <option key={k} value={k}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {selectedCell.type==='switch'&&<label className="flex gap-2"><input type="checkbox" checked={selectedCell.switchClosed??true} onChange={e=>updateCircuitCell(selRow,selCol,{switchClosed:e.target.checked})}/>Interruttore chiuso</label>}
                <label className="flex items-center gap-2 text-slate-300">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedCell.locked)}
                    onChange={(e) => updateCircuitCell(selRow, selCol, { locked: e.target.checked })}
                    className="accent-cyan-500"
                  />
                  Componente bloccato (non ruotabile dal giocatore)
                </label>
              </div>
            )}
          </div>
        </div>
      )}
    </fieldset>
  );
}
