import { useState, useEffect } from 'react';
import { 
  RefreshCw, 
  Satellite, 
  Dices, 
  CheckCircle2, 
  AlertCircle, 
  Info, 
  FileSpreadsheet, 
  RotateCcw,
  X
} from 'lucide-react';
import { 
  ModuleResponseTier, 
  MasterDataSource,
  completeMasterTiers,
  fetchMasterModuleTiers, 
  getMasterSpreadsheetId, 
  MASTER_MODULE_DEFINITIONS 
} from '../../services/adminMasterSheet';
import { logDiceRollToSheet } from '../../services/googleDrivePokemon';
import { pokelarAudio } from '../../utils/audio';
import { getModuleRoll, saveModuleRoll } from '../../utils/moduleRollStore';

export interface ModuleRollRecord {
  successes: number;
  results: number[];
  diceCount: number;
  timestamp: string;
}

interface MasterResponseCardProps {
  moduleId: string; // 'SCAN' | 'TRACE' | 'MAP' | 'RADAR' | 'SONAR' | 'MED' | 'REPAIR' | 'CAMERA' | 'SPETTROSONDA'
  accentColor?: 'emerald' | 'amber' | 'cyan' | 'blue' | 'rose' | 'purple' | 'orange';
  currentRollSuccesses?: number | null;
  accessToken?: string | null;
  masterSpreadsheetId?: string | null;
  spreadsheetId?: string | null;
  onOpenMasterConfig?: () => void;
  onRollCompleted?: (record: ModuleRollRecord) => void;
}

export function MasterResponseCard({
  moduleId,
  accentColor = 'cyan',
  currentRollSuccesses = null,
  accessToken,
  masterSpreadsheetId,
  spreadsheetId,
  onOpenMasterConfig,
  onRollCompleted
}: MasterResponseCardProps) {
  const normId = moduleId.toUpperCase();
  const effectiveSheetId = masterSpreadsheetId || getMasterSpreadsheetId();

  // Load last roll from centralized store or prop
  const [lastRoll, setLastRoll] = useState<ModuleRollRecord | null>(() => {
    if (currentRollSuccesses !== null && currentRollSuccesses !== undefined) {
      return {
        successes: currentRollSuccesses,
        results: [currentRollSuccesses >= 1 ? 5 : 2],
        diceCount: 4,
        timestamp: 'Adesso'
      };
    }
    return getModuleRoll(normId);
  });

  const [tiers, setTiers] = useState<Record<number, ModuleResponseTier>>(() => {
    return MASTER_MODULE_DEFINITIONS[normId]?.defaultTiers || {};
  });
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [dataSource, setDataSource] = useState<MasterDataSource>('campaign_default');
  const [lastUpdated, setLastUpdated] = useState<string>('Precaricato');

  // Dice Prompt Modal State
  const [isDicePromptOpen, setIsDicePromptOpen] = useState<boolean>(false);
  const [diceCountToRoll, setDiceCountToRoll] = useState<number>(4);
  const [isRollingAnimation, setIsRollingAnimation] = useState<boolean>(false);

  // Listen to external roll updates (e.g. from Chassis or Dice Simulator)
  useEffect(() => {
    const handleUpdate = (e: any) => {
      if (e.detail?.moduleId === normId) {
        setLastRoll(e.detail.record);
      }
    };
    window.addEventListener('pokelar_module_roll_updated', handleUpdate);
    return () => window.removeEventListener('pokelar_module_roll_updated', handleUpdate);
  }, [normId]);

  // Sync if currentRollSuccesses prop changes from outside
  useEffect(() => {
    if (currentRollSuccesses !== null && currentRollSuccesses !== undefined) {
      const rec = saveModuleRoll(
        normId,
        4,
        [currentRollSuccesses >= 1 ? 5 : 2],
        currentRollSuccesses
      );
      setLastRoll(rec);
    }
  }, [currentRollSuccesses, normId]);

  // Load from Master Google Sheet (or automatic Firestore Cloud Master fallback)
  const loadMasterData = async (silent: boolean = false) => {
    if (!silent) setIsRefreshing(true);
    try {
      const res = await fetchMasterModuleTiers(accessToken, effectiveSheetId, normId);
      setTiers(res.tiers);
      setDataSource(res.source);
      setLastUpdated(res.lastUpdated);
      if (!silent) {
        pokelarAudio.playSuccessChirp();
      }
    } catch (e) {
      console.warn(`Error loading master data for ${normId}:`, e);
      if (!silent) pokelarAudio.playFailBeep();
    } finally {
      if (!silent) setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadMasterData(true);
  }, [normId, effectiveSheetId, accessToken]);

  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === 'visible') {
        loadMasterData(true);
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [normId, effectiveSheetId, accessToken]);

  // Execute the dice roll requested by user
  const handleExecuteRoll = async () => {
    pokelarAudio.playDiceRoll();
    setIsRollingAnimation(true);

    // Refresh Master answers right as dice roll starts so the revealed tier is always up-to-date
    fetchMasterModuleTiers(accessToken, effectiveSheetId, normId)
      .then((res) => {
        setTiers(res.tiers);
        setDataSource(res.source);
        setLastUpdated(res.lastUpdated);
      })
      .catch(() => {});

    setTimeout(async () => {
      const rolledResults: number[] = [];
      let succCount = 0;

      for (let i = 0; i < diceCountToRoll; i++) {
        const val = Math.floor(Math.random() * 6) + 1;
        rolledResults.push(val);
        if (val >= 4) succCount++;
      }

      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
      const dateFormatted = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()} ${timeStr}`;

      const rollRecord = saveModuleRoll(
        normId,
        diceCountToRoll,
        rolledResults,
        succCount,
        timeStr
      );
      setLastRoll(rollRecord);

      // Log roll to Google Sheets "Tiri" tab if connected
      if (accessToken && spreadsheetId) {
        const def = MASTER_MODULE_DEFINITIONS[normId];
        const summary = succCount === 0 
          ? '0 Successi: prova fallita o segnale disturbato.' 
          : `${succCount} Successi: parametri acquisiti.`;

        await logDiceRollToSheet(accessToken, spreadsheetId, {
          timestamp: dateFormatted,
          actionName: `Prova Modulo ${def ? def.name : normId}`,
          diceCount: diceCountToRoll,
          results: rolledResults,
          successes: succCount,
          outcome: summary
        });
      }

      setIsRollingAnimation(false);
      setIsDicePromptOpen(false);

      if (succCount > 0) {
        pokelarAudio.playSuccessChirp(succCount >= 4);
      } else {
        pokelarAudio.playFailBeep();
      }

      if (onRollCompleted) {
        onRollCompleted(rollRecord);
      }
    }, 600);
  };

  // Color styles
  const colorStyles = {
    emerald: {
      border: 'border-emerald-500/40',
      badge: 'bg-emerald-950 text-emerald-300 border-emerald-500/30',
      glow: 'shadow-[0_0_15px_rgba(16,185,129,0.12)]',
      text: 'text-emerald-400',
      btn: 'bg-emerald-600 hover:bg-emerald-500 text-slate-950',
      btnHover: 'hover:border-emerald-500/50'
    },
    amber: {
      border: 'border-amber-500/40',
      badge: 'bg-amber-950 text-amber-300 border-amber-500/30',
      glow: 'shadow-[0_0_15px_rgba(245,158,11,0.12)]',
      text: 'text-amber-400',
      btn: 'bg-amber-500 hover:bg-amber-400 text-slate-950',
      btnHover: 'hover:border-amber-500/50'
    },
    cyan: {
      border: 'border-cyan-500/40',
      badge: 'bg-cyan-950 text-cyan-300 border-cyan-500/30',
      glow: 'shadow-[0_0_15px_rgba(6,182,212,0.12)]',
      text: 'text-cyan-400',
      btn: 'bg-cyan-600 hover:bg-cyan-500 text-slate-950',
      btnHover: 'hover:border-cyan-500/50'
    },
    blue: {
      border: 'border-blue-500/40',
      badge: 'bg-blue-950 text-blue-300 border-blue-500/30',
      glow: 'shadow-[0_0_15px_rgba(59,130,246,0.12)]',
      text: 'text-blue-400',
      btn: 'bg-blue-600 hover:bg-blue-500 text-white',
      btnHover: 'hover:border-blue-500/50'
    },
    rose: {
      border: 'border-rose-500/40',
      badge: 'bg-rose-950 text-rose-300 border-rose-500/30',
      glow: 'shadow-[0_0_15px_rgba(244,63,94,0.12)]',
      text: 'text-rose-400',
      btn: 'bg-rose-600 hover:bg-rose-500 text-white',
      btnHover: 'hover:border-rose-500/50'
    },
    purple: {
      border: 'border-purple-500/40',
      badge: 'bg-purple-950 text-purple-300 border-purple-500/30',
      glow: 'shadow-[0_0_15px_rgba(168,85,247,0.12)]',
      text: 'text-purple-400',
      btn: 'bg-purple-600 hover:bg-purple-500 text-white',
      btnHover: 'hover:border-purple-500/50'
    },
    orange: {
      border: 'border-orange-500/40',
      badge: 'bg-orange-950 text-orange-300 border-orange-500/30',
      glow: 'shadow-[0_0_15px_rgba(249,115,22,0.12)]',
      text: 'text-orange-400',
      btn: 'bg-orange-500 hover:bg-orange-400 text-slate-950',
      btnHover: 'hover:border-orange-500/50'
    }
  }[accentColor] || {
    border: 'border-cyan-500/40',
    badge: 'bg-cyan-950 text-cyan-300 border-cyan-500/30',
    glow: 'shadow-[0_0_15px_rgba(6,182,212,0.12)]',
    text: 'text-cyan-400',
    btn: 'bg-cyan-600 hover:bg-cyan-500 text-slate-950',
    btnHover: 'hover:border-cyan-500/50'
  };

  // Compute active tier ONLY if a roll has been made
  const rollTierIndex = lastRoll !== null ? Math.min(Math.max(lastRoll.successes, 0), 4) : null;
  const activeTier: ModuleResponseTier | null = rollTierIndex !== null 
    ? (tiers[rollTierIndex] || {
        successes: rollTierIndex,
        successLabel: `${rollTierIndex} Successi`,
        title: 'Risposta Non Definita',
        description: 'Nessuna risposta configurata dal Master per questo livello di successi.'
      })
    : null;

  return (
    <div className={`p-3 bg-slate-950/95 rounded-xl border ${colorStyles.border} ${colorStyles.glow} space-y-2.5 transition-all text-left`}>
      {/* Header bar: Live Source & Refresh button */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="flex items-center gap-1 font-mono text-[10px]">
            <Satellite className={`w-3.5 h-3.5 ${colorStyles.text} animate-pulse`} />
            <span className="font-bold text-slate-200">RISPOSTA MASTER SILPH</span>
          </div>

          {dataSource === 'google_sheets' ? (
            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-emerald-950/90 text-emerald-300 border border-emerald-500/40 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
              Foglio: <strong>{normId}</strong> [LIVE]
            </span>
          ) : dataSource === 'cloudways_db' ? (
            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-cyan-950/90 text-cyan-300 border border-cyan-500/40 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-ping" />
              DB Cloudways: <strong>{normId}</strong> [LIVE]
            </span>
          ) : (
            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-slate-900 text-slate-400 border border-slate-750 flex items-center gap-1">
              Campagna Standard
            </span>
          )}
        </div>

        {/* Refresh button requested by user */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => loadMasterData(false)}
            disabled={isRefreshing}
            className={`px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-850 border border-slate-750 ${colorStyles.btnHover} text-[10px] font-mono text-cyan-300 flex items-center gap-1 transition-all active:scale-95 disabled:opacity-50`}
            title="Aggiorna la lettura dei dati dal Foglio di Amministrazione senza ricaricare la pagina"
          >
            <RefreshCw className={`w-3 h-3 text-cyan-400 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isRefreshing ? 'Lettura...' : 'Aggiorna Dati'}</span>
          </button>

          {onOpenMasterConfig && (
            <button
              onClick={onOpenMasterConfig}
              className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 text-[10px]"
              title="Configura Foglio Master Silph"
            >
              <FileSpreadsheet className="w-3 h-3 text-slate-400" />
            </button>
          )}
        </div>
      </div>

      {/* CASE 1: NO ROLL HAS BEEN PERFORMED YET */}
      {lastRoll === null ? (
        <div className="p-4 bg-slate-900/80 rounded-xl border border-slate-800 text-center space-y-3">
          <div className="flex flex-col items-center gap-1.5">
            <div className={`w-10 h-10 rounded-full bg-slate-950 border ${colorStyles.border} flex items-center justify-center text-cyan-400`}>
              <Dices className="w-5 h-5 animate-pulse" />
            </div>
            <div className="font-mono text-xs font-bold text-slate-200">
              PROVA MODULO NON ANCORA ESEGUITA
            </div>
            <p className="text-[11px] text-slate-400 max-w-sm mx-auto leading-relaxed">
              Lancia la prova con i dadi D6 del PokéLar: in base al numero di successi ottenuti, il terminale sbloccherà <strong>esclusivamente la risposta corrispondente</strong> impostata dal Master.
            </p>
          </div>

          <button
            onClick={() => {
              pokelarAudio.playClick();
              setIsDicePromptOpen(true);
            }}
            className={`w-full py-2.5 px-4 rounded-xl font-bold font-display text-xs tracking-wider flex items-center justify-center gap-2 shadow-md transition-all active:scale-[0.98] ${colorStyles.btn}`}
          >
            <Dices className="w-4 h-4" />
            <span>🎲 PROVA MODULO (LANCIA DADI D6)</span>
          </button>
        </div>
      ) : (
        /* CASE 2: ROLL PERFORMED - SHOW ONLY THE EXACT CORRESPONDING RESPONSE TIER */
        <div className="space-y-2">
          {/* Roll outcome bar */}
          <div className="flex items-center justify-between p-2 bg-slate-900/90 rounded-lg border border-slate-800 text-[10px] font-mono">
            <div className="flex items-center gap-2">
              <span className={`px-2 py-0.5 rounded font-bold ${
                lastRoll.successes > 0 
                  ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/30' 
                  : 'bg-rose-950 text-rose-300 border border-rose-500/30'
              }`}>
                {lastRoll.successes} {lastRoll.successes === 1 ? 'Successo' : 'Successi'}
              </span>
              <span className="text-slate-400">
                Dadi: [{lastRoll.results.join(', ')}] ({lastRoll.diceCount}d6)
              </span>
            </div>

            <button
              onClick={() => {
                pokelarAudio.playClick();
                setIsDicePromptOpen(true);
              }}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-750 text-cyan-300 border border-slate-700 flex items-center gap-1.5 transition-colors font-mono font-medium text-[10px]"
              title="Esegui una nuova Prova Modulo con i dadi D6"
            >
              <Dices className="w-3.5 h-3.5 text-cyan-400" />
              <span>🎲 Prova Modulo (Nuovo Lancio)</span>
            </button>
          </div>

          {/* Exclusive Single Response Display */}
          {activeTier && (
            <div className="p-3 bg-slate-900/90 rounded-xl border border-slate-800 space-y-2">
              <div className="flex items-start justify-between gap-2 border-b border-slate-800/80 pb-1.5">
                <div className="flex items-center gap-2">
                  <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${colorStyles.badge}`}>
                    {activeTier.successLabel}
                  </span>
                  <span className="text-xs font-bold text-slate-100">{activeTier.title}</span>
                </div>
                <span className="text-[9px] font-mono text-slate-500">Agg.: {lastUpdated}</span>
              </div>

              {/* Main narrative text from the Master */}
              <p className="text-xs text-slate-200 leading-relaxed font-sans font-normal">
                "{activeTier.description}"
              </p>

              {/* Telemetry row */}
              {activeTier.telemetry && (
                <div className="p-2 bg-slate-950 rounded border border-slate-850 text-[10px] font-mono text-cyan-300">
                  <span className="text-slate-500 font-semibold mr-1">TELEMETRIA:</span>
                  <span>{activeTier.telemetry}</span>
                </div>
              )}

              {/* Operative notes */}
              {activeTier.notes && (
                <div className="flex items-start gap-1 text-[10px] font-mono text-slate-400">
                  <Info className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                  <span className="italic">{activeTier.notes}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* QUICK DICE COUNT SELECTOR MODAL / PROMPT */}
      {isDicePromptOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="relative w-full max-w-sm bg-slate-900 border border-cyan-500/40 rounded-2xl p-4 shadow-[0_0_30px_rgba(6,182,212,0.3)] space-y-4 text-left">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <Dices className="w-4 h-4 text-cyan-400" />
                <span className="font-display font-bold text-sm text-slate-100">
                  Prova Modulo {normId}
                </span>
              </div>
              <button
                onClick={() => setIsDicePromptOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-mono text-slate-300 block">
                Quanti dadi D6 vuoi tirare per questa prova?
              </label>

              {/* Stepper */}
              <div className="flex items-center justify-center gap-3 bg-slate-950 p-2 rounded-xl border border-slate-800">
                <button
                  onClick={() => {
                    pokelarAudio.playClick();
                    setDiceCountToRoll(Math.max(1, diceCountToRoll - 1));
                  }}
                  className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-750 text-slate-100 font-bold text-lg flex items-center justify-center"
                >
                  -
                </button>
                <span className="font-mono font-bold text-xl text-cyan-300 w-12 text-center">
                  {diceCountToRoll}
                </span>
                <button
                  onClick={() => {
                    pokelarAudio.playClick();
                    setDiceCountToRoll(Math.min(15, diceCountToRoll + 1));
                  }}
                  className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-750 text-slate-100 font-bold text-lg flex items-center justify-center"
                >
                  +
                </button>
              </div>

              {/* Quick Presets */}
              <div className="flex items-center justify-center gap-1.5 pt-1">
                {[1, 2, 3, 4, 5, 6, 8].map((n) => (
                  <button
                    key={n}
                    onClick={() => {
                      pokelarAudio.playClick();
                      setDiceCountToRoll(n);
                    }}
                    className={`px-2 py-1 text-[11px] font-mono rounded border transition-colors ${
                      diceCountToRoll === n
                        ? 'bg-cyan-500 text-slate-950 font-bold border-cyan-400'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                    }`}
                  >
                    {n}d6
                  </button>
                ))}
              </div>
            </div>

            <div className="text-[10px] text-slate-400 font-mono text-center">
              Regola Silph D6: ogni 4, 5, 6 = 1 Successo
            </div>

            {/* Launch button */}
            <button
              disabled={isRollingAnimation}
              onClick={handleExecuteRoll}
              className={`w-full py-3 rounded-xl font-bold font-display text-sm tracking-wider flex items-center justify-center gap-2 shadow-lg transition-all active:scale-[0.98] ${colorStyles.btn}`}
            >
              <Dices className={`w-4 h-4 ${isRollingAnimation ? 'animate-spin' : ''}`} />
              <span>{isRollingAnimation ? 'LANCIO IN CORSO...' : 'LANCIA DADI E MOSTRA RISULTATO'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
