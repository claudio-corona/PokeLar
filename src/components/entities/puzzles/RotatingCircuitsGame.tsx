// Ported from Terminale-Silph 859f63e; campaign-scoped adapter.
import React, { useMemo, useState } from 'react';
import { Lock, RotateCw, Zap, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { EnergyType, SanitizedPuzzleConfig, VirtualItem, CircuitGridConfig } from './types';
import { evaluateCircuitGrid, getCellPorts } from '../circuitEngine';
import { soundEngine } from './sound';

interface Props {
  onSelectCell?: (key:string)=>void;
  selectedCellKey?: string;
  puzzle?: SanitizedPuzzleConfig;
  gridConfig?: CircuitGridConfig;
  disabled?: boolean;
  machineMode?: boolean;
  overrides: Record<string, { rotation?: 0 | 90 | 180 | 270; switchClosed?: boolean; insertedItemId?: string }>;
  inventoryItems: VirtualItem[];
  onCellUpdate: (
    cellKey: string,
    patch: { rotation?: 0 | 90 | 180 | 270; switchClosed?: boolean; insertedItemId?: string }
  ) => void;
  onSubmit?: (submission: Record<string, unknown>) => Promise<{ solved: boolean; message: string }>;
  embedded?: boolean;
}

export const ENERGY_COLORS: Record<EnergyType, string> = {
  standard: '#06B6D4', // Cyan
  psico: '#A855F7', // Violet
  fuoco: '#F97316', // Orange/Amber
  elettro: '#FACC15', // Electric Yellow
};

export const ENERGY_LABELS: Record<EnergyType, string> = {
  standard: 'Standard',
  psico: 'Psico',
  fuoco: 'Fuoco',
  elettro: 'Elettro',
};

const CELL_LABELS: Record<CircuitGridConfig['cells'][number]['type'], string> = {
  empty: 'Vuoto', source: 'Generatore', destination: 'Destinazione',
  elemental_cell: 'Cella elementale', conductor: 'Conduttore', battery: 'Batteria',
  resistor: 'Resistenza', switch: 'Interruttore', diverter: 'Deviatore',
  converter: 'Convertitore', accumulator: 'Accumulatore', damaged: 'Danneggiato', slot: 'Slot',
};

const RESISTOR_LOSS = 20;
const ACCUMULATOR_GAIN = 25;

export const RotatingCircuitsGame: React.FC<Props> = ({
  puzzle, gridConfig, disabled=false, machineMode=false,onSelectCell,selectedCellKey,
  overrides,
  inventoryItems,
  onCellUpdate,
  onSubmit,
  embedded = false,
}) => {
  const grid = gridConfig ?? puzzle?.params.circuitGrid;
  const [selectedSlotKey, setSelectedSlotKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);

  const evalResult = useMemo(() => {
    if (!grid) return null;
    return evaluateCircuitGrid(grid, overrides, inventoryItems);
  }, [grid, overrides, inventoryItems]);

  if (!grid || !evalResult) {
    return <div className="text-sm text-slate-400">Nessuna griglia di circuito configurata.</div>;
  }

  const getState = (cell: CircuitGridConfig['cells'][number]) => evalResult.cellStates[`${cell.row},${cell.col}`];
  const destinations = grid.cells.filter(cell => cell.type === 'destination');
  const generated = grid.cells.reduce((sum, cell) =>
    ['source', 'slot', 'elemental_cell'].includes(cell.type) ? sum + (getState(cell)?.power ?? 0) : sum, 0);
  const required = destinations.reduce((sum, cell) => sum + (cell.requiredAmount ?? 40), 0);
  const activeResistors = grid.cells.filter(cell => cell.type === 'resistor' && getState(cell)?.energized).length;
  const activeBoosters = grid.cells.filter(cell =>
    (cell.type === 'battery' || cell.type === 'accumulator') && getState(cell)?.energized).length;

  const handleCellClick = (row: number, col: number) => {
    const raw = grid.cells.find((c) => c.row === row && c.col === col);
    if(onSelectCell){onSelectCell(`${row},${col}`);return;}
    if (disabled || !raw || raw.locked) return;
    if (!machineMode&&(raw.type === 'empty' || raw.type === 'damaged')) return;

    const key = `${row},${col}`;
    const currentOv = overrides[key] || {};
    // Machine mode retains the existing command and does not expose virtual inventory.
    if(machineMode){
      if(raw.type==='switch')onCellUpdate(key,{switchClosed:!(currentOv.switchClosed??raw.switchClosed??true)});
      else onCellUpdate(key,{rotation:(((currentOv.rotation??raw.rotation)+90)%360) as 0|90|180|270});
      return;
    }

    if (raw.type === 'switch') {
      soundEngine.play('click');
      const nextClosed = !(currentOv.switchClosed ?? raw.switchClosed ?? false);
      onCellUpdate(key, { switchClosed: nextClosed });
      return;
    }

    if (raw.type === 'slot' || raw.type === 'elemental_cell') {
      soundEngine.play('click');
      setSelectedSlotKey(selectedSlotKey === key ? null : key);
      return;
    }

    if (
      raw.type === 'conductor' ||
      raw.type === 'diverter' ||
      raw.type === 'resistor' ||
      raw.type === 'battery' ||
      raw.type === 'accumulator' ||
      raw.type === 'converter'
    ) {
      soundEngine.play('click');
      const curRot = currentOv.rotation ?? raw.rotation ?? 0;
      const nextRot = ((curRot + 90) % 360) as 0 | 90 | 180 | 270;
      onCellUpdate(key, { rotation: nextRot });
    }
  };

  const handleVerify = async () => {
    if (!onSubmit||disabled||submitting) return;
    setSubmitting(true);
    try{const res = await onSubmit({ overrides });setFeedback(res.message);}catch(e){setFeedback(String(e));}finally{setSubmitting(false);}
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
        <div className="flex flex-wrap items-center gap-3 text-slate-300">
          <span>
            Destinazioni alimentate:{' '}
            <strong className={evalResult.allSatisfied ? 'text-emerald-400' : 'text-amber-400'}>
              {evalResult.destinationsSatisfied}/{evalResult.destinationsTotal}
            </strong>{machineMode&&<span className="text-slate-400"> · anteprima locale</span>}
          </span>

        </div>
        <button type="button" aria-expanded={summaryOpen} onClick={() => setSummaryOpen(open => !open)}
          className="shrink-0 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700">
          {summaryOpen ? '▴ Chiudi riepilogo' : '▾ Riepilogo'}
        </button>
      </div>

      {summaryOpen && <section aria-label="Riepilogo potenza circuitale" className="space-y-2 font-mono text-xs">
        <div className="grid grid-cols-2 gap-1.5">
          {[
            { label: 'Potenza generata', value: `${generated} kW`, color: 'text-cyan-300' },
            { label: 'Potenza richiesta', value: `${required} kW`, color: 'text-slate-100' },
            { label: 'Dispersione nominale', value: activeResistors ? `−${activeResistors * RESISTOR_LOSS} kW` : '0 kW', color: 'text-amber-300' },
            { label: 'Incremento ACC / BAT', value: activeBoosters ? `+${activeBoosters * ACCUMULATOR_GAIN} kW` : '0 kW', color: 'text-emerald-300' },
          ].map(({ label, value, color }) => (
            <div key={label} className="min-w-0 rounded border border-slate-800 bg-slate-900/80 px-2 py-1.5">
              <div className="text-[10px] leading-tight text-slate-400">{label}</div>
              <div className={`text-sm font-bold tabular-nums ${color}`}>{value}</div>
            </div>
          ))}
        </div>
        <p className="text-[10px] leading-tight text-slate-400">
          Valori nominali dei nodi attivi · RES min 10 · ACC/BAT max 200 kW.
        </p>
        {destinations.map((cell, index) => {
          const state = getState(cell);
          const received = state?.power ?? 0;
          const demand = cell.requiredAmount ?? 40;
          const typeOk = !cell.requiredType || cell.requiredType === 'standard' || state?.energyType === cell.requiredType;
          const progress = demand > 0 ? Math.min(100, Math.max(0, received / demand * 100)) : (state?.energized ? 100 : 0);
          const status = state?.satisfied ? 'Alimentata' : !state?.energized ? 'Non alimentata' :
            !typeOk ? 'Tipo energetico errato' : `Mancano ${Math.max(0, demand - received)} kW`;
          return (
            <div key={`${cell.row},${cell.col}`} className="rounded border border-slate-800 bg-slate-900/60 p-2 space-y-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                <span className="text-slate-200 break-words">{cell.label || `Destinazione ${index + 1}`} <span className="text-slate-500">({cell.row + 1},{cell.col + 1})</span></span>
                <strong className={state?.satisfied ? 'text-emerald-400' : 'text-amber-400'}>{received}/{demand} kW</strong>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden" role="progressbar" aria-label="Potenza ricevuta" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                <div className={`h-full rounded-full transition-all ${state?.satisfied ? 'bg-emerald-400' : 'bg-amber-400'}`} style={{ width: `${progress}%` }} />
              </div>
              <div className="flex flex-wrap justify-between gap-x-2 text-[10px]">
                <span className={state?.satisfied ? 'text-emerald-400' : 'text-amber-300'}>{status}</span>
                <span className="text-slate-400">Tipo: {!cell.requiredType || cell.requiredType === 'standard' ? 'Qualsiasi' : ENERGY_LABELS[cell.requiredType]}{state?.energized ? ` · Ricevuto: ${ENERGY_LABELS[state.energyType]}` : ''}</span>
              </div>
            </div>
          );
        })}
      </section>}

      <div className="max-w-full overflow-x-auto"><div
        className="grid gap-1.5 p-2.5 bg-slate-950/95 border border-slate-800 rounded-lg mx-auto"
        style={{
          gridTemplateColumns: `repeat(${grid.cols}, minmax(0, 1fr))`,
          maxWidth: embedded ? '100%' : machineMode ? '540px' : `min(540px, max(${grid.cols*52+20}px, calc((100dvh - 320px) * ${grid.cols/grid.rows})))`,
          minWidth: grid.cols*52+20,
        }}
      >
        {Array.from({ length: grid.rows }).map((_, r) =>
          Array.from({ length: grid.cols }).map((__, c) => {
            const raw = grid.cells.find((cell) => cell.row === r && cell.col === c);
            if (!raw) return <div key={`${r}-${c}`} className="aspect-square bg-slate-900/30 rounded" />;

            const key = `${r},${c}`;
            const ov = overrides[key] || {};
            const merged = {
              ...raw,
              rotation: ov.rotation ?? raw.rotation,
              switchClosed: ov.switchClosed ?? raw.switchClosed,
              insertedItemId: ov.insertedItemId ?? raw.insertedItemId,
            };
            const state = evalResult.cellStates[key];
            const switchOn=merged.switchClosed??(machineMode?true:false);
            const ports = getCellPorts(merged);
            const activeColor = state?.energized
              ? ENERGY_COLORS[state.energyType]
              : merged.type === 'source'
              ? ENERGY_COLORS[merged.energyType || 'standard']
              : merged.type === 'destination'
              ? ENERGY_COLORS[merged.requiredType || 'standard']
              : '#475569';

            const insertedItem = merged.insertedItemId
              ? inventoryItems.find((i) => i.id === merged.insertedItemId)
              : undefined;

            const received = state?.power ?? 0;
            const sourceAmount = merged.energyAmount ?? 100;
            const targetAmount = merged.requiredAmount ?? 40;
            const slotOutput = insertedItem?.energyOutput ?? 0;
            const cellName = merged.label ? `${merged.label} · ${CELL_LABELS[merged.type]}` : CELL_LABELS[merged.type];
            const cellDetails = merged.type === 'source' ? `${sourceAmount} kW · ${ENERGY_LABELS[merged.energyType || 'standard']}` :
              merged.type === 'destination' ? `${received}/${targetAmount} kW · ${state?.satisfied ? 'Alimentata' : 'Non soddisfatta'}` :
              merged.type === 'accumulator' || merged.type === 'battery' ? `+${ACCUMULATOR_GAIN} kW (max 200 kW)` :
              merged.type === 'resistor' ? `−${RESISTOR_LOSS} kW (min 10 kW)` :
              merged.type === 'switch' ? (switchOn ? 'ON' : 'OFF') :
              merged.type === 'converter' ? (merged.convertToType ? `→ ${ENERGY_LABELS[merged.convertToType]}` : 'Nessuna conversione') :
              merged.type === 'slot' || merged.type === 'elemental_cell' ? (insertedItem ? `${insertedItem.name} · ${slotOutput} kW` : 'Nessuna cella inserita') :
              merged.type === 'conductor' || merged.type === 'diverter' ? `${received} kW` : '';
            const cellTitle = [cellName, `${r+1},${c+1}`, cellDetails, `${merged.rotation}°`, merged.locked ? 'Fisso' : ''].filter(Boolean).join(' · ');
            const valueClass = 'text-[10px] font-mono font-bold px-0.5 rounded bg-slate-950/95 leading-tight text-center max-w-full';

            return (
              <button
                key={key}
                type="button"
                onClick={() => handleCellClick(r, c)}
                title={cellTitle}
                aria-label={cellTitle}
                disabled={disabled||(!onSelectCell&&(!!merged.locked||(!machineMode&&['empty','damaged','source','destination'].includes(merged.type))))}
                className={`aspect-square min-h-[46px] rounded border relative flex items-center justify-center transition-colors ${
                  selectedCellKey === key ? 'border-cyan-400 bg-cyan-950/60 ring-1 ring-cyan-400' : merged.type === 'empty'
                    ? 'border-slate-900 bg-slate-950/50 cursor-default'
                    : merged.type === 'damaged'
                    ? 'border-rose-900/70 bg-rose-950/30 cursor-not-allowed'
                    : selectedSlotKey === key
                    ? 'border-cyan-400 bg-cyan-950/40'
                    : state?.satisfied
                    ? 'border-emerald-500/70 bg-emerald-950/30'
                    : 'border-slate-800 bg-slate-900/85 hover:border-slate-600'
                }`}
              >
                {/* SVG Wire Port Traces */}
                {merged.type !== 'empty' && merged.type !== 'damaged' && (
                  <svg viewBox="0 0 100 100" className="w-full h-full pointer-events-none">
                    {ports.includes('N') && (
                      <line
                        x1="50"
                        y1="50"
                        x2="50"
                        y2="0"
                        stroke={activeColor}
                        strokeWidth={state?.energized ? 11 : 8}
                        className={state?.energized ? 'silph-energy-flow' : ''}
                      />
                    )}
                    {ports.includes('E') && (
                      <line
                        x1="50"
                        y1="50"
                        x2="100"
                        y2="50"
                        stroke={activeColor}
                        strokeWidth={state?.energized ? 11 : 8}
                        className={state?.energized ? 'silph-energy-flow' : ''}
                      />
                    )}
                    {ports.includes('S') && (
                      <line
                        x1="50"
                        y1="50"
                        x2="50"
                        y2="100"
                        stroke={activeColor}
                        strokeWidth={state?.energized ? 11 : 8}
                        className={state?.energized ? 'silph-energy-flow' : ''}
                      />
                    )}
                    {ports.includes('W') && (
                      <line
                        x1="50"
                        y1="50"
                        x2="0"
                        y2="50"
                        stroke={activeColor}
                        strokeWidth={state?.energized ? 11 : 8}
                        className={state?.energized ? 'silph-energy-flow' : ''}
                      />
                    )}
                    <circle
                      cx="50"
                      cy="50"
                      r="14"
                      fill={state?.energized ? activeColor : '#1e293b'}
                      stroke={activeColor}
                      strokeWidth="4"
                    />
                  </svg>
                )}

                {/* Center Icons / Labels */}
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none p-1">
                  {merged.type === 'source' && (
                    <>
                      <Zap className="w-4 h-4 text-cyan-300 bg-slate-950/90 rounded" />
                      <span className={`${valueClass} text-cyan-200`}>{sourceAmount} kW</span>
                    </>
                  )}
                  {merged.type === 'destination' && (
                    <span className={`${valueClass} ${state?.satisfied ? 'text-emerald-300' : 'text-amber-300'}`}>
                      <span className="block">{received}/{targetAmount}</span>
                      <span className="block text-[9px]">kW{state?.satisfied ? ' ✓' : ''}</span>
                    </span>
                  )}
                  {(merged.type === 'conductor' || merged.type === 'diverter') && (
                    <span className={`${valueClass} ${state?.energized ? 'text-slate-100' : 'text-slate-500'}`}>
                      {merged.type === 'diverter' && <span className="block text-[9px]">DEV</span>}
                      {received} kW
                    </span>
                  )}
                  {merged.type === 'switch' && (
                    <span
                      className={`text-[9px] font-mono px-1 rounded ${
                        switchOn ? 'bg-emerald-500 text-slate-950' : 'bg-rose-600 text-white'
                      }`}
                    >
                      {switchOn ? 'ON' : 'OFF'}
                    </span>
                  )}
                  {merged.type === 'accumulator' && (
                    <span className={`${valueClass} text-emerald-300`}><span className="block text-[9px]">ACC</span>+{ACCUMULATOR_GAIN} kW</span>
                  )}
                  {merged.type === 'battery' && (
                    <span className={`${valueClass} text-emerald-300`}><span className="block text-[9px]">BAT</span>+{ACCUMULATOR_GAIN} kW</span>
                  )}
                  {merged.type === 'resistor' && (
                    <span className={`${valueClass} text-amber-300`}><span className="block text-[9px]">RES</span>−{RESISTOR_LOSS} kW</span>
                  )}
                  {merged.type === 'converter' && (
                    <span className="text-[9px] font-mono bg-slate-950/90 text-purple-300 px-1 rounded">
                      {merged.convertToType ? '→' + ENERGY_LABELS[merged.convertToType].slice(0, 3) : 'CONV'}
                    </span>
                  )}
                  {(merged.type === 'slot' || merged.type === 'elemental_cell') && (
                    <span className="text-[9px] font-mono bg-slate-950/90 text-slate-200 px-1 rounded truncate max-w-full">
                      <span className="block truncate">{insertedItem ? ENERGY_LABELS[insertedItem.energyType || merged.energyType || 'standard'] : 'SLOT'}</span>
                      {insertedItem && <span className="block text-cyan-200">{slotOutput} kW</span>}
                    </span>
                  )}
                  {merged.type === 'damaged' && <AlertTriangle className="w-4 h-4 text-rose-400" />}
                  {merged.locked && merged.type !== 'damaged' && (
                    <Lock className="w-2.5 h-2.5 text-slate-400 absolute top-1 right-1" />
                  )}
                  {!merged.locked && ['conductor', 'diverter', 'resistor', 'battery', 'accumulator', 'converter'].includes(merged.type) && (
                    <RotateCw className="w-2.5 h-2.5 text-slate-500 absolute bottom-1 right-1" />
                  )}
                </div>
              </button>
            );
          })
        )}
      </div></div>
      <div aria-label="Legenda tipi di energia" className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono">
          {(['standard', 'psico', 'fuoco', 'elettro'] as EnergyType[]).map((et) => (
            <span key={et} className="inline-flex items-center gap-1 text-slate-400">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: ENERGY_COLORS[et] }} />
              {ENERGY_LABELS[et]}
            </span>
          ))}
      </div>

      {/* Item selector when clicking an empty/occupied circuit slot */}
      {selectedSlotKey && !machineMode && !disabled && (
        <div className="p-3 bg-slate-900 border border-cyan-500/40 rounded-lg space-y-2">
          <div className="text-xs font-medium text-cyan-300">
            Seleziona elemento da inserire nello slot ({selectedSlotKey})
          </div>
          <div className="flex flex-wrap gap-2">
            {inventoryItems
              .filter((it) => it.energyOutput && it.energyOutput > 0)
              .map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => {
                    onCellUpdate(selectedSlotKey, { insertedItemId: it.id });
                    setSelectedSlotKey(null);
                  }}
                  className="px-3 py-1.5 text-xs bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded text-slate-100"
                >
                  {it.name} ({it.energyOutput} kW)
                </button>
              ))}
            <button
              type="button"
              onClick={() => {
                onCellUpdate(selectedSlotKey, { insertedItemId: undefined });
                setSelectedSlotKey(null);
              }}
              className="px-3 py-1.5 text-xs bg-rose-950/60 hover:bg-rose-900/60 border border-rose-800 rounded text-rose-200"
            >
              Rimuovi cella
            </button>
          </div>
        </div>
      )}

      {feedback && (
        <div className="text-xs font-mono px-3 py-2 rounded border border-amber-500/40 bg-amber-950/40 text-amber-200">
          {feedback}
        </div>
      )}

      {!embedded && onSubmit && (
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-700 bg-slate-950/95 p-2">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            {evalResult.allSatisfied && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
            <span>Tocca i segmenti per ruotarli e gli interruttori per attivarli.</span>
          </div>
          <button
            type="button"
            onClick={handleVerify}
            disabled={submitting||disabled}
            className="px-5 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-sm font-medium rounded"
          >
            {submitting ? 'Verifica...' : 'Convalida circuito'}
          </button>
        </div>
      )}
    </div>
  );
};
