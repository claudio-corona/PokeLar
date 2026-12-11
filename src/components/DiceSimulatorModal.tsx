import {useRef} from 'react';
import {apiRequest} from '../services/apiClient';
import type {PokemonMember} from '../types/pokelar';
import { useState, useEffect } from 'react';
import { 
  INSTALLABLE_MODULES, 
  BASE_MODULES,
  SECRET_BLACK_MODULE,
  ModuleInfo 
} from '../data/modulesData';

const ALL_MODULES_LIST: ModuleInfo[] = [
  ...INSTALLABLE_MODULES,
  SECRET_BLACK_MODULE,
  ...BASE_MODULES.map((b) => ({
    id: b.id,
    name: b.name,
    shortCode: b.id,
    category: 'Supporto' as const,
    color: b.id === 'ARCHIVE' ? 'amber' : 'blue',
    accentHex: b.id === 'ARCHIVE' ? '#f59e0b' : '#3b82f6',
    iconName: b.iconName,
    summary: b.description,
    description: b.description,
    canDo: b.canDo,
    cannotDo: b.cannotDo,
    exampleOutput: '',
    diceActionName: b.id === 'ARCHIVE' ? 'Consultazione Memoria ARCHIVE' : 'Trasmissione Radio Silph',
    testPrompt: '',
  })),
];
import { 
  Dices, 
  X, 
  RotateCw, 
  CheckCircle2, 
  XCircle, 
  Sparkles, 
  Terminal, 
  History,
  Database
} from 'lucide-react';
import { pokelarAudio } from '../utils/audio';
import { MasterResponseCard } from './touchscreen/MasterResponseCard';
import { MASTER_MODULE_DEFINITIONS } from '../utils/masterModuleDefaults';
import { saveModuleRoll } from '../utils/moduleRollStore';
import { logDiceRollToCloudDb } from '../services/cloudDbClient';
import type { PokelarConfig, BorsaItem } from '../types/pokelar';
import { hasSecretBlackModule } from '../utils/pokemonHelpers';

interface RollRecord {
  id: string;
  moduleId: string;
  moduleName: string;
  diceCount: number;
  results: number[];
  successes: number;
  criticals: number;
  timestamp: string;
  summary: string;
  isLogged?: boolean;
}

interface DiceSimulatorModalProps {
  pokemon?:PokemonMember[];
  trainerWill?:number;
  onVitalsChanged?:()=>void|Promise<void>;
  isOpen: boolean;
  onClose: () => void;
  initialModuleId?: string | null;
  slot1: string | null;
  slot2: string | null;
  slot3: string | null;
  initialDiceCount?: number;
  customActionTitle?: string | null;
  autoRoll?: boolean;
  pokelarConfig?: PokelarConfig;
  borsaItems?: BorsaItem[];
  onReturnToModuleScreen?: (moduleId: string) => void;
}

export function DiceSimulatorModal({
  isOpen,
  pokemon=[],trainerWill,onVitalsChanged,
  onClose,
  initialModuleId,
  slot1,
  slot2,
  slot3,
  initialDiceCount = 4,
  customActionTitle = null,
  autoRoll = false,
  pokelarConfig,
  borsaItems = [],
  onReturnToModuleScreen
}: DiceSimulatorModalProps) {
  const ownsBlackModule = hasSecretBlackModule(pokelarConfig, borsaItems);
  const isBlackEquipped = ownsBlackModule && (slot1 === 'NERO' || slot2 === 'NERO' || slot3 === 'NERO');

  // Helper to verify if a module is available in the user's Pokelar config
  const isModuleAvailable = (modId: string) => {
    if (modId === 'NERO') {
      return isBlackEquipped;
    }
    if (['ARCHIVE', 'COM', 'ACCESS', 'STATUS', 'INTERFACE', 'BORSA', 'BAG'].includes(modId)) {
      return true;
    }
    if (!pokelarConfig?.installableModuleIds) {
      return pokelarConfig?.hasBlackModule ? false : true;
    }
    return pokelarConfig.installableModuleIds.includes(modId);
  };

  const availableModules = [
    ...INSTALLABLE_MODULES.filter((m) => isModuleAvailable(m.id)),
    ...(isBlackEquipped ? [SECRET_BLACK_MODULE] : []),
  ];
  const defaultModule =
    (initialModuleId && isModuleAvailable(initialModuleId) ? initialModuleId : null) ||
    (slot1 && isModuleAvailable(slot1) ? slot1 : null) ||
    (slot2 && isModuleAvailable(slot2) ? slot2 : null) ||
    (slot3 && isModuleAvailable(slot3) ? slot3 : null) ||
    availableModules[0]?.id ||
    'DEX';

  const [selectedModuleId, setSelectedModuleId] = useState<string>(defaultModule);

  useEffect(() => {
    if (initialModuleId && isModuleAvailable(initialModuleId)) {
      setSelectedModuleId(initialModuleId);
    } else if (!isModuleAvailable(selectedModuleId)) {
      setSelectedModuleId(defaultModule);
    }
  }, [initialModuleId, pokelarConfig]);
  const [diceCount, setDiceCount] = useState<number>(initialDiceCount || 4);
  const [isRolling, setIsRolling] = useState<boolean>(false);
  const [lastResults, setLastResults] = useState<number[] | null>(null);
  const [history, setHistory] = useState<RollRecord[]>([]);
  const [lastLoggedStatus, setLastLoggedStatus] = useState<boolean>(false);

  const [pushFate,setPushFate]=useState(false),[subject,setSubject]=useState(0),[rollKind,setRollKind]=useState<'test'|'damage'|'chance'>('test'),[willError,setWillError]=useState(''),[automatic,setAutomatic]=useState(0);
  const willRequest=useRef<{key:string;id:string}|null>(null);
  const availableWill=subject?pokemon.find(p=>p.dbId===subject)?.willCurrent:trainerWill;
  // Roll Execution logic
  const executeRoll = (count: number, modId?: string, actionTitle?: string | null, allowFate=true) => {
    if (count < 1) return;
    setIsRolling(true);
    pokelarAudio.playDiceRoll();
    setWillError('');setAutomatic(0);
    if(pushFate&&allowFate){
      const body={pool:count,kind:rollKind,pokemonId:subject||null,pushFate:true};
      const key=JSON.stringify(body);if(willRequest.current?.key!==key)willRequest.current={key,id:crypto.randomUUID()};
      void apiRequest<{roll:{dice:number[];successes:number}}>('/api/activities/skill/roll',{method:'POST',body:{...body,requestId:willRequest.current.id}}).then(result=>{
        setLastResults(result.roll.dice);setAutomatic(1);setLastLoggedStatus(true);
        setHistory(old=>[{id:crypto.randomUUID(),moduleId:modId??selectedModuleId,moduleName:actionTitle??'Prova',diceCount:count,results:result.roll.dice,successes:result.roll.successes,criticals:result.roll.dice.filter(d=>d===6).length,timestamp:new Date().toLocaleTimeString(),summary:'Pushing Fate · 1 WP · +1 successo protetto',isLogged:true},...old]);
        willRequest.current=null;setPushFate(false);void onVitalsChanged?.();
      }).catch(error=>setWillError(String(error))).finally(()=>setIsRolling(false));
      return;
    }


    setTimeout(async () => {
      const rolled: number[] = [];
      for (let i = 0; i < count; i++) {
        rolled.push(Math.floor(Math.random() * 6) + 1);
      }
      setLastResults(rolled);
      setIsRolling(false);

      // Rule calculation: 4, 5, or 6 is a success
      const successes = rolled.filter((val) => val >= 4).length;
      const criticals = rolled.filter((val) => val === 6).length;

      if (successes > 0) {
        pokelarAudio.playSuccessChirp(criticals > 0);
      } else {
        pokelarAudio.playFailBeep();
      }

      // Generate narrative readout based on module & successes
      let summaryText = '';
      if (successes === 0) {
        summaryText = 'Nessun successo (0). Prova fallita o bersaglio fuori portata.';
      } else if (successes === 1) {
        summaryText = '1 Successo: Risultato parziale, acquisiti parametri operativi.';
      } else if (successes <= 3) {
        summaryText = `${successes} Successi: Test completato con successo nominale!`;
      } else {
        summaryText = `${successes} Successi: Risultato critico eccezionale ad altissima precisione Silph!`;
      }

      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

      const activeMod = ALL_MODULES_LIST.find((m) => m.id === (modId || selectedModuleId)) || ALL_MODULES_LIST[0];
      const rollActionName = actionTitle || activeMod.diceActionName || activeMod.name;

      const isCustomMoveRoll = Boolean(actionTitle);
      let didLog = false;
      if (!isCustomMoveRoll) {
        const record = saveModuleRoll(activeMod.id, count, rolled, successes, timeStr, rollActionName);
        didLog = (await record.persisted) ?? false;
      } else {
        didLog = await logDiceRollToCloudDb({
          moduleId: activeMod.id,
          actionName: rollActionName,
          diceCount: count,
          results: rolled,
          successes,
          outcome: summaryText
        });
      }
      setLastLoggedStatus(didLog);

      const newRecord: RollRecord = {
        id: Math.random().toString(36).substring(2, 9),
        moduleId: activeMod.id,
        moduleName: rollActionName,
        diceCount: count,
        results: rolled,
        successes,
        criticals,
        timestamp: timeStr,
        summary: summaryText,
        isLogged: didLog
      };

      setHistory((prev) => [newRecord, ...prev.slice(0, 19)]);
    }, 550);
  };

  // Sync initial dice count, module and auto-roll when opening
  useEffect(() => {
    if (isOpen) {
      const count = initialDiceCount || 4;
      setDiceCount(count);
      if (initialModuleId) setSelectedModuleId(initialModuleId);

      if (autoRoll) {
        executeRoll(count, initialModuleId || undefined, customActionTitle,false);
      }
    }
  }, [isOpen, initialDiceCount, initialModuleId, autoRoll]);

  if (!isOpen) return null;

  const currentModule = ALL_MODULES_LIST.find((m) => m.id === selectedModuleId) || ALL_MODULES_LIST[0];

  // User manual button roll
  const handleRollDice = () => {
    if (isRolling) return;
    executeRoll(diceCount, selectedModuleId, customActionTitle);
  };

  // Helper to render realistic D6 die face with dots
  const renderDie = (val: number, index: number) => {
    const isSuccess = val >= 4;
    const isCritical = val === 6;

    // Dot positions inside 3x3 grid
    const dotMap: Record<number, number[]> = {
      1: [4],
      2: [0, 8],
      3: [0, 4, 8],
      4: [0, 2, 6, 8],
      5: [0, 2, 4, 6, 8],
      6: [0, 2, 3, 5, 6, 8]
    };

    const activeDots = dotMap[val] || [];

    return (
      <div
        key={index}
        className={`w-14 h-14 sm:w-16 sm:h-16 rounded-xl border-2 p-2 flex flex-col justify-between items-center transition-all shadow-md relative ${
          isCritical
            ? 'bg-gradient-to-br from-amber-950 to-slate-900 border-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.5)] scale-105'
            : isSuccess
            ? 'bg-gradient-to-br from-emerald-950 to-slate-900 border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.35)]'
            : 'bg-slate-950/80 border-slate-700 opacity-60'
        }`}
      >
        {/* Success badge over die */}
        <div className="absolute -top-2.5 -right-2 text-[9px] font-mono font-bold px-1.5 py-0.2 rounded-full shadow">
          {isCritical ? (
            <span className="bg-amber-400 text-slate-950 flex items-center gap-0.5">
              <Sparkles className="w-2.5 h-2.5" /> 6
            </span>
          ) : isSuccess ? (
            <span className="bg-emerald-400 text-slate-950">✓ OK</span>
          ) : (
            <span className="bg-slate-700 text-slate-300">✗</span>
          )}
        </div>

        {/* 3x3 Grid for authentic D6 dots */}
        <div className="w-full h-full grid grid-cols-3 grid-rows-3 gap-1 place-items-center">
          {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((dotIdx) => {
            const hasDot = activeDots.includes(dotIdx);
            return (
              <div
                key={dotIdx}
                className={`w-2 h-2 rounded-full transition-all ${
                  hasDot
                    ? isCritical
                      ? 'bg-amber-300 shadow-[0_0_4px_#f59e0b]'
                      : isSuccess
                      ? 'bg-emerald-300 shadow-[0_0_4px_#10b981]'
                      : 'bg-slate-400'
                    : 'opacity-0'
                }`}
              />
            );
          })}
        </div>

        <div className="text-[9px] font-mono text-slate-400 font-semibold">
          Dado {index + 1}: {val}
        </div>
      </div>
    );
  };

  const totalSuccesses = lastResults ? lastResults.filter((val) => val >= 4).length+automatic : 0;
  const totalCriticals = lastResults ? lastResults.filter((val) => val === 6).length : 0;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5 my-6 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-300">
              <Dices className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-slate-100 font-display">
                  Simulatore Prova (Dadi D6)
                </h2>
                {customActionTitle && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30">
                    {customActionTitle}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                Regola di verifica: un dado D6 determina <span className="text-emerald-400 font-semibold font-mono">1 Successo</span> se ottiene <span className="text-cyan-300 font-mono font-semibold">4, 5 o 6</span>.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Module Selector & Test Specification - ONLY shown if NOT a custom move/skill roll */}
        {!customActionTitle ? (
          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-300 font-mono uppercase tracking-wider block">
              1. Seleziona il Modulo da attivare:
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {INSTALLABLE_MODULES.map((m) => {
                const isSelected = selectedModuleId === m.id;
                const isInstalled = slot1 === m.id || slot2 === m.id || slot3 === m.id;
                const isAvailable = isModuleAvailable(m.id);

                return (
                  <button
                    key={m.id}
                    disabled={!isAvailable}
                    onClick={() => {
                      if (!isAvailable) return;
                      pokelarAudio.playClick();
                      setSelectedModuleId(m.id);
                    }}
                    title={!isAvailable ? 'Modulo non disponibile nel PokéLar' : undefined}
                    className={`p-2 rounded-lg border text-left transition-all ${
                      !isAvailable
                        ? 'opacity-35 bg-slate-950/40 border-slate-900 cursor-not-allowed text-slate-600'
                        : isSelected
                        ? 'bg-cyan-950/80 border-cyan-500 text-cyan-200 shadow-[0_0_10px_rgba(6,182,212,0.3)] cursor-pointer'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-300 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold font-display">{m.shortCode}</span>
                      <div className="flex items-center gap-1">
                        {!isAvailable && (
                          <span className="text-[8px] font-mono px-1 rounded bg-rose-950/80 text-rose-400 border border-rose-800">
                            N/D
                          </span>
                        )}
                        {isInstalled && (
                          <span className="text-[9px] font-mono px-1 rounded bg-cyan-950 text-cyan-400 border border-cyan-800">
                            Slot
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-[11px] truncate text-slate-200 mt-0.5">{m.name.replace('Modulo ', '')}</div>
                  </button>
                );
              })}
            </div>

            {/* Current selected module description banner */}
            <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-start gap-3">
              <span
                className="w-3 h-3 rounded-full mt-1 shrink-0"
                style={{ backgroundColor: currentModule.accentHex }}
              />
              <div className="space-y-1 text-xs">
                <div className="font-semibold text-slate-100 flex items-center gap-2">
                  <span>{currentModule.name}</span>
                  <span className="text-[10px] font-mono text-cyan-400">[{currentModule.diceActionName}]</span>
                </div>
                <p className="text-slate-300 text-[11px] leading-relaxed">
                  {currentModule.testPrompt}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-3 bg-slate-950 rounded-xl border border-cyan-500/30 flex items-center justify-between">
            <div>
              <div className="text-xs font-mono text-cyan-400 uppercase font-semibold">Tiro Mossa / Abilità Pokémon</div>
              <div className="text-sm font-bold text-slate-100">{customActionTitle}</div>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/40 font-bold">
              {diceCount} D6
            </span>
          </div>
        )}

        {/* Dice Count Selector */}
        <div className="space-y-2 bg-slate-950/60 p-4 rounded-xl border border-slate-800">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-300 font-mono uppercase tracking-wider">
              2. Numero di dadi D6 da lanciare:
            </label>
            <span className="text-xs font-mono text-cyan-300 font-bold">
              {diceCount} {diceCount === 1 ? 'Dado' : 'Dadi'} D6
            </span>
          </div>

          <div className="flex items-center gap-3">
            {/* Stepper buttons */}
            <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-lg border border-slate-700">
              <button
                onClick={() => {
                  pokelarAudio.playClick();
                  setDiceCount(Math.max(1, diceCount - 1));
                }}
                className="w-8 h-8 rounded bg-slate-800 hover:bg-slate-750 text-slate-200 text-sm font-bold flex items-center justify-center"
              >
                -
              </button>
              <input
                type="number"
                min={1}
                max={20}
                value={diceCount}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  if (!isNaN(val)) setDiceCount(Math.min(20, Math.max(1, val)));
                }}
                className="w-12 text-center bg-transparent font-mono font-bold text-sm text-cyan-300 focus:outline-none"
              />
              <button
                onClick={() => {
                  pokelarAudio.playClick();
                  setDiceCount(Math.min(20, diceCount + 1));
                }}
                className="w-8 h-8 rounded bg-slate-800 hover:bg-slate-750 text-slate-200 text-sm font-bold flex items-center justify-center"
              >
                +
              </button>
            </div>

            {/* Quick preset buttons */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {[1, 3, 4, 6, 8, 10].map((num) => (
                <button
                  key={num}
                  onClick={() => {
                    pokelarAudio.playClick();
                    setDiceCount(num);
                  }}
                  className={`px-2.5 py-1 text-xs rounded-md font-mono transition-colors ${
                    diceCount === num
                      ? 'bg-cyan-500 text-slate-950 font-bold'
                      : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
                  }`}
                >
                  {num}d6
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Roll Trigger Button */}
        <div>
          {(() => {
            const isActionAllowed = Boolean(customActionTitle) || isModuleAvailable(selectedModuleId);
            const canExecuteRoll = !isRolling && isActionAllowed;

            return (
              <button
                disabled={!canExecuteRoll}
                onClick={handleRollDice}
                className={`w-full py-3.5 rounded-xl font-bold font-display text-base transition-all flex items-center justify-center gap-2 shadow-lg ${
                  !canExecuteRoll
                    ? 'bg-slate-900 border border-slate-800 text-slate-500 cursor-not-allowed opacity-50'
                    : 'bg-gradient-to-r from-cyan-500 via-blue-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-slate-950 shadow-[0_0_25px_rgba(6,182,212,0.4)] active:scale-[0.99] cursor-pointer'
                }`}
              >
                {isRolling ? (
                  <>
                    <RotateCw className="w-5 h-5 animate-spin text-cyan-400" />
                    <span>Lancio dadi in corso...</span>
                  </>
                ) : !isActionAllowed ? (
                  <>
                    <Dices className="w-5 h-5 text-slate-500" />
                    <span>Modulo Non Disponibile per il Lancio</span>
                  </>
                ) : (
                  <>
                    <Dices className="w-5 h-5 text-slate-950" />
                    <span>Avvia Modulo: Lancia {diceCount} Dadi D6</span>
                  </>
                )}
              </button>
            );
          })()}
        </div>

        {/* Results Visual Display */}
        {lastResults && (
          <div className="space-y-4 pt-3 border-t border-slate-800 animate-fadeIn">
            <div className="space-y-2 p-3 text-xs">
              <label>Tipo tiro<select value={rollKind} onChange={event=>{setRollKind(event.target.value as typeof rollKind);setPushFate(false);}}><option value="test">Prova</option><option value="damage">Danno</option><option value="chance">Chance Dice</option></select></label>
              <label>Soggetto<select value={subject} onChange={event=>setSubject(Number(event.target.value))}><option value={0}>Allenatore</option>{pokemon.filter(p=>p.dbId).map(p=><option key={p.dbId} value={p.dbId}>{p.name}</option>)}</select></label>
              <label className="flex gap-2"><input type="checkbox" checked={pushFate} disabled={isRolling||rollKind!=='test'||(availableWill??0)<1&&!pushFate} onChange={event=>setPushFate(event.target.checked)}/>Pushing Fate · 1 WP · +1 successo protetto (WP {availableWill??'—'})</label>
              {automatic>0&&<p>+1 successo automatico protetto · 1 WP speso</p>}{willError&&<p role="alert" className="text-rose-200">{willError}</p>}
            </div>
            {/* Outcome Banner */}
            <div
              className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                totalSuccesses > 0
                  ? 'bg-emerald-950/40 border-emerald-500/50 shadow-[0_0_20px_rgba(16,185,129,0.15)]'
                  : 'bg-rose-950/40 border-rose-500/50 shadow-[0_0_20px_rgba(244,63,94,0.15)]'
              }`}
            >
              <div className="flex items-center gap-3">
                {totalSuccesses > 0 ? (
                  <CheckCircle2 className="w-7 h-7 text-emerald-400 shrink-0" />
                ) : (
                  <XCircle className="w-7 h-7 text-rose-400 shrink-0" />
                )}
                <div>
                  <div className="text-base font-bold font-display text-slate-100">
                    {totalSuccesses} {totalSuccesses === 1 ? 'Successo' : 'Successi'} decretati su {lastResults.length} dadi
                  </div>
                  <div className="text-xs text-slate-300 font-mono">
                    {totalSuccesses > 0
                      ? `Risultati validi (4, 5, 6): ${totalSuccesses} ${totalCriticals > 0 ? `(di cui ${totalCriticals} con 6 critico)` : ''}`
                      : 'Nessun dado ha ottenuto 4, 5 o 6.'}
                  </div>
                </div>
              </div>

              <div className="text-right">
                <span
                  className={`text-xs font-mono font-bold px-3 py-1 rounded-full uppercase tracking-wider ${
                    totalSuccesses >= 4
                      ? 'bg-cyan-400 text-slate-950'
                      : totalSuccesses >= 1
                      ? 'bg-emerald-400 text-slate-950'
                      : 'bg-rose-600 text-slate-100'
                  }`}
                >
                  {totalSuccesses >= 4
                    ? 'Successo Straordinario'
                    : totalSuccesses >= 1
                    ? 'Successo Operativo'
                    : 'Fallimento Prova'}
                </span>
              </div>
            </div>

            {/* Dice Visual Grid */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-mono text-slate-400 uppercase">
                Dadi estratti (4, 5, 6 = Successo):
              </div>
              <div className="flex flex-wrap gap-2.5">
                {lastResults.map((val, idx) => renderDie(val, idx))}
              </div>
            </div>

            {/* MariaDB Roll Log Confirmation */}
            <div className="p-2 bg-emerald-950/40 rounded-lg border border-emerald-500/30 flex items-center justify-between text-[11px] font-mono text-emerald-300">
              <span className="flex items-center gap-1.5">
                <Database className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Registrato su MariaDB · <strong>Registro Tiri</strong></span>
              </span>
              <span className="text-[10px] text-emerald-400/80">
                {lastLoggedStatus ? '✓ Salvato' : 'Sincronizzazione in corso...'}
              </span>
            </div>

            {/* Tactical Log Output - ONLY shown for standard module test, NOT for moves */}
            {!customActionTitle && (
              <>
                <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-1.5 font-mono text-xs">
                  <div className="flex items-center gap-1.5 text-cyan-400 font-bold border-b border-slate-800/80 pb-1">
                    <Terminal className="w-4 h-4" />
                    <span>RAPPORTO TATTICO SILPH POKÉLAR:</span>
                  </div>
                  <p className="text-slate-300 leading-relaxed text-[11px]">
                    {totalSuccesses === 0
                      ? `[ERRORE 0x14] Il modulo ${currentModule.name} ha incontrato un'ostruzione o assenza di segnale. Dati insufficienti per formulare una lettura affidabile.`
                      : totalSuccesses <= 2
                      ? `[RAPPORTO NOMINALE] Il modulo ${currentModule.name} ha agganciato la lettura. Dati base trasmessi alla memoria interna ARCHIVE.`
                      : `[ALTA FEDELTÀ] ${currentModule.name} opera al massimo potenziale. Rilevati parametri dettagliati, coordinate e marcatori biometrici.`}
                  </p>
                  <div className="pt-1 text-[10px] text-slate-400">
                    Esempio telemetria modulo: {currentModule.exampleOutput.replace(/\\n/g, ' · ')}
                  </div>
                </div>

                {/* Master Live Response from MariaDB according to roll successes */}
                {MASTER_MODULE_DEFINITIONS[currentModule.id.toUpperCase()] && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-mono text-cyan-400 font-bold px-1">
                      <span>RISPOSTA MASTER ASSOCIATA AL TIRO ({totalSuccesses} SUCCESSI):</span>
                    </div>
                    <MasterResponseCard
                      moduleId={currentModule.id.toUpperCase()}
                      currentRollSuccesses={totalSuccesses}
                    />
                  </div>
                )}

                {/* Action button to return directly to the module screen as requested */}
                {onReturnToModuleScreen && (
                  <button
                    onClick={() => {
                      pokelarAudio.playClick();
                      onClose();
                      onReturnToModuleScreen(currentModule.id);
                    }}
                    className="w-full py-3 px-4 rounded-xl font-bold font-display text-xs tracking-wider flex items-center justify-center gap-2 bg-gradient-to-r from-cyan-600 via-cyan-500 to-blue-500 hover:from-cyan-500 hover:to-blue-400 text-slate-950 shadow-lg shadow-cyan-950/50 transition-all active:scale-[0.98] cursor-pointer"
                  >
                    <span>➡️ TORNA ALLA SCHERMATA {currentModule.id} CON LA RISPOSTA ({totalSuccesses} {totalSuccesses === 1 ? 'SUCCESSO' : 'SUCCESSI'})</span>
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {/* History of rolls in this session */}
        {history.length > 0 && (
          <div className="pt-2 border-t border-slate-800 space-y-2">
            <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono uppercase">
              <History className="w-3.5 h-3.5" />
              <span>Cronologia Prove Sessione:</span>
            </div>
            <div className="space-y-1.5 max-h-32 overflow-y-auto">
              {history.map((record) => (
                <div
                  key={record.id}
                  className="flex items-center justify-between text-[11px] font-mono p-2 bg-slate-950/60 rounded-lg border border-slate-800/60 text-slate-300"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">{record.timestamp}</span>
                    <span className="text-cyan-400 font-semibold">{record.moduleName}</span>
                    <span className="text-slate-400">({record.diceCount}d6)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-400">[{record.results.join(', ')}]</span>
                    <span
                      className={`font-bold px-1.5 py-0.2 rounded ${
                        record.successes > 0
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                          : 'bg-rose-950 text-rose-300 border border-rose-800'
                      }`}
                    >
                      {record.successes} Succ.
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
