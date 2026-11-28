import { useState } from 'react';
import { Dices, Layers, Maximize2, Plus, RotateCcw, Sparkles, X } from 'lucide-react';
import { INSTALLABLE_MODULES, ModuleInfo, SECRET_BLACK_MODULE, getModuleByIdWithSecret } from '../data/modulesData';
import { PokelarSheetConfig, BorsaItem, hasSecretBlackModule, logDiceRollToSheet } from '../services/googleDrivePokemon';
import { pokelarAudio } from '../utils/audio';
import { mapModuleIdToScreenApp, saveModuleRoll } from '../utils/moduleRollStore';

interface MobileSlotsViewProps {
  slot1: string | null;
  slot2: string | null;
  slot3: string | null;
  onSetSlot: (slotNum: 1 | 2 | 3, moduleId: string | null) => void;
  onOpenModuleOnScreen: (moduleId: string) => void;
  onOpenSynergies: () => void;
  onOpenCatalog: () => void;
  pokelarConfig?: PokelarSheetConfig;
  borsaItems?: BorsaItem[];
  accessToken?: string | null;
  spreadsheetId?: string | null;
}

export function MobileSlotsView({
  slot1,
  slot2,
  slot3,
  onSetSlot,
  onOpenModuleOnScreen,
  onOpenSynergies,
  onOpenCatalog,
  pokelarConfig,
  borsaItems = [],
  accessToken,
  spreadsheetId,
}: MobileSlotsViewProps) {
  const [editingSlot, setEditingSlot] = useState<1 | 2 | 3 | null>(null);
  const [promptModule, setPromptModule] = useState<{ id: string; name: string } | null>(null);
  const [promptDiceCount, setPromptDiceCount] = useState<number>(4);
  const [isPromptRolling, setIsPromptRolling] = useState<boolean>(false);

  const ownsBlackModule = hasSecretBlackModule(pokelarConfig, borsaItems);
  const getModule = (id: string | null): ModuleInfo | undefined => getModuleByIdWithSecret(id);

  const slots: Array<{
    num: 1 | 2 | 3;
    mod: ModuleInfo | undefined;
    accentText: string;
    accentBorder: string;
    accentBtn: string;
  }> = [
    {
      num: 1,
      mod: getModule(slot1),
      accentText: 'text-cyan-400',
      accentBorder: 'border-cyan-500/40',
      accentBtn: 'bg-cyan-500 hover:bg-cyan-400 text-slate-950',
    },
    {
      num: 2,
      mod: getModule(slot2),
      accentText: 'text-emerald-400',
      accentBorder: 'border-emerald-500/40',
      accentBtn: 'bg-emerald-500 hover:bg-emerald-400 text-slate-950',
    },
    {
      num: 3,
      mod: getModule(slot3),
      accentText: 'text-amber-400',
      accentBorder: 'border-amber-500/40',
      accentBtn: 'bg-amber-500 hover:bg-amber-400 text-slate-950',
    },
  ];

  const installedCount = [slot1, slot2, slot3].filter(Boolean).length;

  const handleOpenRollPrompt = (mod: ModuleInfo) => {
    pokelarAudio.playClick();
    const customLevel = pokelarConfig?.moduleLevels?.[mod.id];
    setPromptDiceCount(customLevel && customLevel > 0 ? Math.min(10, 2 + customLevel) : 4);
    setPromptModule({ id: mod.id, name: mod.name });
  };

  const handleExecuteRoll = () => {
    if (!promptModule || isPromptRolling) return;
    setIsPromptRolling(true);
    pokelarAudio.playDiceRoll();

    setTimeout(async () => {
      const results: number[] = [];
      for (let i = 0; i < promptDiceCount; i++) {
        results.push(Math.floor(Math.random() * 6) + 1);
      }
      const successes = results.filter((v) => v >= 4).length;

      saveModuleRoll(promptModule.id, promptDiceCount, results, successes);

      if (accessToken && spreadsheetId) {
        const now = new Date();
        const dateFormatted = `${String(now.getDate()).padStart(2, '0')}/${String(
          now.getMonth() + 1
        ).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours()).padStart(
          2,
          '0'
        )}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(
          2,
          '0'
        )}`;
        await logDiceRollToSheet(accessToken, spreadsheetId, {
          timestamp: dateFormatted,
          actionName: `Prova Modulo ${promptModule.name}`,
          diceCount: promptDiceCount,
          results,
          successes,
          outcome:
            successes === 0
              ? '0 Successi: prova fallita o segnale disturbato.'
              : `${successes} Successi: parametri acquisiti.`,
        });
      }

      setIsPromptRolling(false);
      const modId = promptModule.id;
      setPromptModule(null);

      if (successes > 0) {
        pokelarAudio.playSuccessChirp(successes >= 4);
      } else {
        pokelarAudio.playFailBeep();
      }

      onOpenModuleOnScreen(modId);
    }, 550);
  };

  return (
    <div className="space-y-4">
      {/* Header Summary */}
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800">
        <div>
          <h1 className="text-base font-bold text-slate-100 font-display tracking-wide">
            Slot Moduli Attivi
          </h1>
          <p className="text-xs text-slate-400">
            {installedCount} su 3 slot equipaggiati · Tocca uno slot per installare o cambiare modulo
          </p>
        </div>
        {installedCount > 0 && (
          <button
            onClick={() => {
              pokelarAudio.playEjectModule();
              onSetSlot(1, null);
              onSetSlot(2, null);
              onSetSlot(3, null);
            }}
            className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-rose-300 border border-slate-800 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5 text-rose-400" />
            <span>Svuota Tutti</span>
          </button>
        )}
      </div>

      {/* The 3 Clean Software Slot Cards (Zero Chassis Graphic) */}
      <div className="space-y-3">
        {slots.map(({ num, mod, accentText, accentBorder, accentBtn }) => {
          const customLevel = mod ? pokelarConfig?.moduleLevels?.[mod.id] : undefined;
          const hasScreen = mod ? mapModuleIdToScreenApp(mod.id) !== 'home' : false;

          return (
            <div
              key={num}
              className={`rounded-2xl p-4 bg-slate-900/90 border transition-colors ${
                mod ? accentBorder : 'border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
                  <span className={`font-semibold ${accentText}`}>SLOT 0{num}</span>
                  {mod && (
                    <>
                      <span className="text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-400">{mod.category}</span>
                      {customLevel && (
                        <>
                          <span className="text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-amber-300 font-semibold">Lv.{customLevel}</span>
                        </>
                      )}
                    </>
                  )}
                </div>

                {mod && (
                  <button
                    onClick={() => {
                      pokelarAudio.playEjectModule();
                      onSetSlot(num, null);
                    }}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg text-xs text-slate-400 hover:text-rose-300 hover:bg-slate-800 flex items-center gap-1 transition-colors cursor-pointer"
                    title="Rimuovi modulo"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Rimuovi</span>
                  </button>
                )}
              </div>

              {mod ? (
                <div className="space-y-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-100">{mod.name}</h2>
                    <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{mod.summary}</p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {hasScreen ? (
                      <button
                        onClick={() => {
                          pokelarAudio.playClick();
                          onOpenModuleOnScreen(mod.id);
                        }}
                        className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-cyan-300 border border-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                        <span>Apri Modulo</span>
                      </button>
                    ) : (
                      <button
                        onClick={() => {
                          pokelarAudio.playClick();
                          setEditingSlot(num);
                        }}
                        className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>Cambia Modulo</span>
                      </button>
                    )}

                    <button
                      onClick={() => handleOpenRollPrompt(mod)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${accentBtn}`}
                    >
                      <Dices className="w-3.5 h-3.5" />
                      <span>Prova D6</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-xs text-slate-500">Slot libero</span>
                  <button
                    onClick={() => {
                      pokelarAudio.playClick();
                      setEditingSlot(num);
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4 text-cyan-400" />
                    <span>Installa Modulo</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Quick Actions to Synergies & Full Catalog */}
      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <button
          onClick={() => {
            pokelarAudio.playClick();
            onOpenSynergies();
          }}
          className="min-h-[48px] px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Sparkles className="w-4 h-4 text-cyan-400 shrink-0" />
          <span>Effetti Combinati</span>
        </button>

        <button
          onClick={() => {
            pokelarAudio.playClick();
            onOpenCatalog();
          }}
          className="min-h-[48px] px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Layers className="w-4 h-4 text-slate-400 shrink-0" />
          <span>Catalogo Moduli</span>
        </button>
      </div>

      {/* Bottom Sheet Module Picker */}
      {editingSlot && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center">
          <div className="w-full max-w-lg bg-slate-900 border-t sm:border border-slate-800 rounded-t-3xl sm:rounded-2xl p-4 pb-8 sm:p-5 shadow-2xl max-h-[85dvh] flex flex-col">
            <div className="w-10 h-1.5 bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-100 font-display">
                  Seleziona Modulo per Slot 0{editingSlot}
                </h3>
                <p className="text-xs text-slate-400">
                  Tocca un modulo disponibile per installarlo immediatamente
                </p>
              </div>
              <button
                onClick={() => setEditingSlot(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-100 rounded-xl hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto space-y-2 pr-1">
              {[
                ...INSTALLABLE_MODULES.filter((m) => {
                  if (
                    !pokelarConfig?.installableModuleIds ||
                    pokelarConfig.installableModuleIds.length === 0
                  ) {
                    return pokelarConfig?.hasBlackModule ? false : true;
                  }
                  return pokelarConfig.installableModuleIds.includes(m.id);
                }),
                ...(ownsBlackModule ? [SECRET_BLACK_MODULE] : []),
              ].map((m) => {
                const isEquippedElsewhere =
                  (editingSlot !== 1 && slot1 === m.id) ||
                  (editingSlot !== 2 && slot2 === m.id) ||
                  (editingSlot !== 3 && slot3 === m.id);
                const customModLevel = pokelarConfig?.moduleLevels?.[m.id];

                return (
                  <button
                    key={m.id}
                    disabled={isEquippedElsewhere}
                    onClick={() => {
                      pokelarAudio.playInsertModule();
                      onSetSlot(editingSlot, m.id);
                      setEditingSlot(null);
                    }}
                    className={`w-full min-h-[56px] p-3.5 rounded-xl border text-left transition-colors ${
                      isEquippedElsewhere
                        ? 'opacity-45 bg-slate-950 border-slate-800 cursor-not-allowed'
                        : 'bg-slate-950/80 hover:bg-slate-800 border-slate-800 hover:border-cyan-500/40 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-sm font-semibold text-slate-100">{m.name}</span>
                      <div className="flex items-center gap-1.5 text-xs font-mono text-slate-400 tabular-nums shrink-0">
                        {customModLevel && (
                          <span className="text-amber-300 font-semibold">Lv.{customModLevel}</span>
                        )}
                        <span>{m.shortCode}</span>
                      </div>
                    </div>
                    <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                      {m.summary}
                    </p>
                    {isEquippedElsewhere && (
                      <div className="text-[11px] font-mono text-amber-400 mt-1.5">
                        Già installato in un altro slot
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Dice Roll Stepper Modal */}
      {promptModule && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-2xl space-y-4 text-left">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h4 className="font-display font-bold text-sm text-slate-100">
                  Prova Modulo {promptModule.id}
                </h4>
                <p className="text-xs text-slate-400">{promptModule.name}</p>
              </div>
              <button
                onClick={() => setPromptModule(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <label className="text-xs text-slate-300 block">
                Numero di dadi D6 da lanciare:
              </label>
              <div className="flex items-center justify-center gap-5 bg-slate-950 p-3 rounded-xl border border-slate-800">
                <button
                  onClick={() => {
                    pokelarAudio.playClick();
                    setPromptDiceCount(Math.max(1, promptDiceCount - 1));
                  }}
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-lg flex items-center justify-center cursor-pointer"
                >
                  -
                </button>
                <span className="font-mono font-bold text-2xl text-cyan-300 w-12 text-center tabular-nums">
                  {promptDiceCount}
                </span>
                <button
                  onClick={() => {
                    pokelarAudio.playClick();
                    setPromptDiceCount(Math.min(15, promptDiceCount + 1));
                  }}
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-lg flex items-center justify-center cursor-pointer"
                >
                  +
                </button>
              </div>

              <div className="flex items-center justify-center gap-1.5 pt-1 flex-wrap">
                {[1, 2, 3, 4, 5, 6, 8].map((n) => (
                  <button
                    key={n}
                    onClick={() => {
                      pokelarAudio.playClick();
                      setPromptDiceCount(n);
                    }}
                    className={`min-h-[36px] px-3 py-1 text-xs font-mono tabular-nums rounded-lg border transition-colors cursor-pointer ${
                      promptDiceCount === n
                        ? 'bg-cyan-500 text-slate-950 font-bold border-cyan-400'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                    }`}
                  >
                    {n}d6
                  </button>
                ))}
              </div>
            </div>

            <button
              disabled={isPromptRolling}
              onClick={handleExecuteRoll}
              className="w-full min-h-[48px] py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition-transform active:scale-[0.98] cursor-pointer disabled:opacity-50"
            >
              <Dices className={`w-4 h-4 ${isPromptRolling ? 'animate-spin' : ''}`} />
              <span>{isPromptRolling ? 'Lancio in corso...' : 'Lancia Dadi e Apri Modulo'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
