import { useState } from 'react';
import { 
  INSTALLABLE_MODULES, 
  BASE_MODULES, 
  PRESET_LOADOUTS, 
  ModuleInfo,
  getModuleByIdWithSecret
} from '../data/modulesData';
import { 
  Dices, 
  Plus, 
  X, 
  Layers, 
  Check, 
  Cpu, 
  Compass, 
  Sparkles,
  Info,
  Maximize2
} from 'lucide-react';
import { pokelarAudio } from '../utils/audio';
import { PokelarSheetConfig } from '../services/googleDrivePokemon';

interface SlotManagerProps {
  slot1: string | null;
  slot2: string | null;
  slot3: string | null;
  onSetSlot: (slotNum: 1 | 2 | 3, moduleId: string | null) => void;
  onLaunchTest: (moduleId: string) => void;
  onOpenSynergies: () => void;
  pokelarConfig?: PokelarSheetConfig;
  onOpenTouchScreen?: (moduleId: string) => void;
}

export function SlotManager({
  slot1,
  slot2,
  slot3,
  onSetSlot,
  onLaunchTest,
  onOpenSynergies,
  pokelarConfig,
  onOpenTouchScreen
}: SlotManagerProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('Tutti');
  const [expandedModuleId, setExpandedModuleId] = useState<string | null>(null);
  const [showBaseModules, setShowBaseModules] = useState<boolean>(false);

  const getModule = (id: string | null): ModuleInfo | undefined => getModuleByIdWithSecret(id);

  const mod1 = getModule(slot1);
  const mod2 = getModule(slot2);
  const mod3 = getModule(slot3);

  const filteredModules = INSTALLABLE_MODULES.filter((m) => {
    if (selectedCategory === 'Tutti') return true;
    return m.category === selectedCategory;
  });

  const categories = ['Tutti', 'Esplorazione', 'Investigazione', 'Supporto', 'Anomalo'];

  return (
    <div className="max-w-6xl mx-auto space-y-8 py-2">
      {/* 3 Physical Slots Bay Control Bar */}
      <section className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-cyan-400" />
              <h2 className="text-lg font-bold text-slate-100 font-display">
                Alloggiamento 3 Slot Modulari
              </h2>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Configura i tre slot sul retro del PokéLar Silph per abilitare funzioni operative e sinergie combinate.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                pokelarAudio.playClick();
                onOpenSynergies();
              }}
              className="px-3.5 py-2 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-500/40 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              Effetti Combinati
            </button>
          </div>
        </div>

        {/* 3 Slots Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* SLOT 1 */}
          <div className="relative rounded-xl border-2 border-cyan-500/40 bg-slate-950 p-4 flex flex-col justify-between shadow-[0_0_15px_rgba(6,182,212,0.1)]">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 shadow-[0_0_8px_#06b6d4]" />
                <span className="text-xs font-mono font-bold tracking-wider text-cyan-300">
                  SLOT 1
                </span>
              </div>
              {mod1 && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-800">
                  {mod1.shortCode}
                </span>
              )}
            </div>

            {mod1 ? (
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">{mod1.name}</h3>
                  <span className="text-[10px] font-mono text-cyan-400 uppercase tracking-wider">{mod1.category}</span>
                  <p className="text-xs text-slate-300 mt-1 line-clamp-2">{mod1.summary}</p>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-900">
                  {onOpenTouchScreen && (
                    <button
                      onClick={() => {
                        pokelarAudio.playClick();
                        onOpenTouchScreen(mod1.id);
                      }}
                      className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-cyan-500/40 text-xs font-semibold rounded-lg flex items-center justify-center gap-1 transition-colors cursor-pointer"
                      title="Avvia modulo sul display touch frontale"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      Apri Touch
                    </button>
                  )}
                  <button
                    onClick={() => onLaunchTest(mod1.id)}
                    className="flex-1 py-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Dices className="w-3.5 h-3.5" />
                    Lancia D6
                  </button>
                  <button
                    onClick={() => {
                      pokelarAudio.playEjectModule();
                      onSetSlot(1, null);
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-900 rounded-lg transition-colors cursor-pointer"
                    title="Espelli da Slot 1"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-6 text-center space-y-2">
                <div className="text-xs text-slate-500 font-mono">Slot 1 Vuoto</div>
                <p className="text-[11px] text-slate-400">Seleziona un modulo dal catalogo sottostante per equipaggiarlo.</p>
              </div>
            )}
          </div>

          {/* SLOT 2 */}
          <div className="relative rounded-xl border-2 border-emerald-500/40 bg-slate-950 p-4 flex flex-col justify-between shadow-[0_0_15px_rgba(16,185,129,0.1)]">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#10b981]" />
                <span className="text-xs font-mono font-bold tracking-wider text-emerald-300">
                  SLOT 2
                </span>
              </div>
              {mod2 && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800">
                  {mod2.shortCode}
                </span>
              )}
            </div>

            {mod2 ? (
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">{mod2.name}</h3>
                  <span className="text-[10px] font-mono text-emerald-400 uppercase tracking-wider">{mod2.category}</span>
                  <p className="text-xs text-slate-300 mt-1 line-clamp-2">{mod2.summary}</p>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-900">
                  {onOpenTouchScreen && (
                    <button
                      onClick={() => {
                        pokelarAudio.playClick();
                        onOpenTouchScreen(mod2.id);
                      }}
                      className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-emerald-300 border border-emerald-500/40 text-xs font-semibold rounded-lg flex items-center justify-center gap-1 transition-colors cursor-pointer"
                      title="Avvia modulo sul display touch frontale"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      Apri Touch
                    </button>
                  )}
                  <button
                    onClick={() => onLaunchTest(mod2.id)}
                    className="flex-1 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Dices className="w-3.5 h-3.5" />
                    Lancia D6
                  </button>
                  <button
                    onClick={() => {
                      pokelarAudio.playEjectModule();
                      onSetSlot(2, null);
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-900 rounded-lg transition-colors cursor-pointer"
                    title="Espelli da Slot 2"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-6 text-center space-y-2">
                <div className="text-xs text-slate-500 font-mono">Slot 2 Vuoto</div>
                <p className="text-[11px] text-slate-400">Seleziona un modulo dal catalogo sottostante per equipaggiarlo.</p>
              </div>
            )}
          </div>

          {/* SLOT 3 */}
          <div className="relative rounded-xl border-2 border-amber-500/40 bg-slate-950 p-4 flex flex-col justify-between shadow-[0_0_15px_rgba(245,158,11,0.1)]">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shadow-[0_0_8px_#f59e0b]" />
                <span className="text-xs font-mono font-bold tracking-wider text-amber-300">
                  SLOT 3
                </span>
              </div>
              {mod3 && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-800">
                  {mod3.shortCode}
                </span>
              )}
            </div>

            {mod3 ? (
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">{mod3.name}</h3>
                  <span className="text-[10px] font-mono text-amber-400 uppercase tracking-wider">{mod3.category}</span>
                  <p className="text-xs text-slate-300 mt-1 line-clamp-2">{mod3.summary}</p>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-900">
                  {onOpenTouchScreen && (
                    <button
                      onClick={() => {
                        pokelarAudio.playClick();
                        onOpenTouchScreen(mod3.id);
                      }}
                      className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-amber-300 border border-amber-500/40 text-xs font-semibold rounded-lg flex items-center justify-center gap-1 transition-colors cursor-pointer"
                      title="Avvia modulo sul display touch frontale"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      Apri Touch
                    </button>
                  )}
                  <button
                    onClick={() => onLaunchTest(mod3.id)}
                    className="flex-1 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Dices className="w-3.5 h-3.5" />
                    Lancia D6
                  </button>
                  <button
                    onClick={() => {
                      pokelarAudio.playEjectModule();
                      onSetSlot(3, null);
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-900 rounded-lg transition-colors cursor-pointer"
                    title="Espelli da Slot 3"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-6 text-center space-y-2">
                <div className="text-xs text-slate-500 font-mono">Slot 3 Vuoto</div>
                <p className="text-[11px] text-slate-400">Seleziona un modulo dal catalogo sottostante per equipaggiarlo.</p>
              </div>
            )}
          </div>
        </div>

        {/* Quick Presets Carousel */}
        <div className="mt-5 pt-4 border-t border-slate-800">
          <div className="text-xs font-semibold text-slate-400 uppercase font-mono tracking-wider mb-2">
            Preset Operativi Consigliati Silph:
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {PRESET_LOADOUTS.map((preset) => {
              const isModAvailable = (modId: string) => {
                if (!pokelarConfig?.installableModuleIds || pokelarConfig.installableModuleIds.length === 0) {
                  return true;
                }
                return pokelarConfig.installableModuleIds.includes(modId);
              };

              const s1Allowed = isModAvailable(preset.slot1);
              const s2Allowed = isModAvailable(preset.slot2);
              const s3Allowed = isModAvailable(preset.slot3);

              const availableCount = [s1Allowed, s2Allowed, s3Allowed].filter(Boolean).length;
              const isFullyAvailable = s1Allowed && s2Allowed && s3Allowed;
              const isPartiallyAvailable = availableCount > 0;
              const isLocked = !isPartiallyAvailable;

              return (
                <button
                  key={preset.name}
                  disabled={isLocked}
                  onClick={() => {
                    pokelarAudio.playInsertModule();
                    // Never install modules that are not available in this PokéLar
                    onSetSlot(1, s1Allowed ? preset.slot1 : null);
                    onSetSlot(2, s2Allowed ? preset.slot2 : null);
                    onSetSlot(3, s3Allowed ? preset.slot3 : null);
                  }}
                  title={
                    isLocked
                      ? "Nessun modulo di questo preset è disponibile nel PokéLar"
                      : !isFullyAvailable
                      ? `Installa solo i moduli disponibili (${availableCount}/3)`
                      : "Installa preset completo"
                  }
                  className={`p-2.5 rounded-xl border text-left transition-all group ${
                    isLocked
                      ? 'bg-slate-950/50 border-slate-900 opacity-40 cursor-not-allowed'
                      : 'bg-slate-800/80 hover:bg-slate-750 hover:border-cyan-500/50 border-slate-700 cursor-pointer'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className={`text-xs font-semibold truncate ${isLocked ? 'text-slate-500' : 'text-slate-200 group-hover:text-cyan-300'}`}>
                      {preset.name}
                    </span>
                    {!isFullyAvailable && !isLocked && (
                      <span className="text-[9px] font-mono px-1 rounded bg-amber-950 text-amber-400 border border-amber-800 shrink-0">
                        {availableCount}/3
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate mt-0.5">
                    <span className={s1Allowed ? 'text-slate-300' : 'text-slate-600 line-through'}>{preset.slot1}</span>
                    {' + '}
                    <span className={s2Allowed ? 'text-slate-300' : 'text-slate-600 line-through'}>{preset.slot2}</span>
                    {' + '}
                    <span className={s3Allowed ? 'text-slate-300' : 'text-slate-600 line-through'}>{preset.slot3}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Installable Modules Catalog */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-100 font-display">
              Catalogo Moduli Intercambiabili
            </h2>
            <p className="text-xs text-slate-400">
              Esplora le caratteristiche, le funzioni autorizzate e i limiti operativi di ciascun modulo Silph.
            </p>
          </div>

          {/* Category filter tabs */}
          <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800 overflow-x-auto">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => {
                  pokelarAudio.playClick();
                  setSelectedCategory(cat);
                }}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  selectedCategory === cat
                    ? 'bg-slate-800 text-cyan-300 shadow-sm border border-cyan-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Modules Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredModules.map((module) => {
            const isInstalledInSlot1 = slot1 === module.id;
            const isInstalledInSlot2 = slot2 === module.id;
            const isInstalledInSlot3 = slot3 === module.id;
            const isInstalled = isInstalledInSlot1 || isInstalledInSlot2 || isInstalledInSlot3;
            const isExpanded = expandedModuleId === module.id;

            // Check if allowed by Pokelar config from player's Google Sheet (BA3:BG11)
            const isAllowed = !pokelarConfig?.installableModuleIds?.length || pokelarConfig.installableModuleIds.includes(module.id);
            const playerLevel = pokelarConfig?.moduleLevels?.[module.id] || (module.id === 'DEX' ? pokelarConfig?.dexLevel : undefined);

            const canInstallSlot1 = isInstalledInSlot1 || (isAllowed && !isInstalledInSlot2 && !isInstalledInSlot3);
            const canInstallSlot2 = isInstalledInSlot2 || (isAllowed && !isInstalledInSlot1 && !isInstalledInSlot3);
            const canInstallSlot3 = isInstalledInSlot3 || (isAllowed && !isInstalledInSlot1 && !isInstalledInSlot2);

            return (
              <div
                key={module.id}
                className={`rounded-xl border transition-all flex flex-col justify-between p-4.5 ${
                  isInstalled
                    ? 'bg-slate-900 border-cyan-500/50 shadow-[0_0_15px_rgba(6,182,212,0.12)]'
                    : !isAllowed
                    ? 'bg-slate-950/60 border-slate-900 opacity-60'
                    : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div>
                  {/* Module Card Header */}
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: module.accentHex }}
                        />
                        <h3 className="text-sm font-bold text-slate-100 font-display">
                          {module.name}
                        </h3>
                        {playerLevel && (
                          <span className="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded bg-purple-950 text-purple-300 border border-purple-500/30">
                            Lv.{playerLevel}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-slate-400 font-mono mt-0.5">
                        <span>{module.category}</span>
                        <span>·</span>
                        <span>Cod: {module.shortCode}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isAllowed && (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-950/70 text-rose-300 border border-rose-500/30">
                          Non abilitato
                        </span>
                      )}
                      {isInstalled && (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30 flex items-center gap-1">
                          <Check className="w-3 h-3 text-cyan-400" />
                          Slot {isInstalledInSlot1 ? '1' : isInstalledInSlot2 ? '2' : '3'}
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed mb-3">
                    {module.summary}
                  </p>

                  {/* Expanded view showing full prompt details (canDo, cannotDo, example) */}
                  {isExpanded && (
                    <div className="space-y-2.5 pt-2.5 border-t border-slate-800 text-xs text-slate-300">
                      <div>
                        <div className="text-[10px] font-mono text-emerald-400 uppercase font-semibold">
                          Permette di:
                        </div>
                        <ul className="list-disc list-inside text-[11px] text-slate-300 space-y-0.5 mt-0.5">
                          {module.canDo.map((item, idx) => (
                            <li key={idx} className="leading-snug">{item}</li>
                          ))}
                        </ul>
                      </div>

                      <div>
                        <div className="text-[10px] font-mono text-rose-400 uppercase font-semibold">
                          Non permette di:
                        </div>
                        <ul className="list-disc list-inside text-[11px] text-slate-400 space-y-0.5 mt-0.5">
                          {module.cannotDo.map((item, idx) => (
                            <li key={idx} className="leading-snug">{item}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                        <div className="text-[10px] font-mono text-cyan-400 uppercase mb-1">
                          Esempio Risposta Silph:
                        </div>
                        <pre className="text-[10px] font-mono text-slate-300 whitespace-pre-wrap leading-relaxed">
                          {module.exampleOutput.replace(/\\n/g, '\n')}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>

                {/* Card Actions Footer */}
                <div className="mt-4 pt-3 border-t border-slate-800/80 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      onClick={() => setExpandedModuleId(isExpanded ? null : module.id)}
                      className="text-xs text-cyan-400 hover:text-cyan-300 hover:underline flex items-center gap-1"
                    >
                      <Info className="w-3.5 h-3.5" />
                      {isExpanded ? 'Comprimi dettagli' : 'Dettagli & Limiti'}
                    </button>

                    <button
                      disabled={!isAllowed}
                      onClick={() => {
                        if (isAllowed) onLaunchTest(module.id);
                      }}
                      title={!isAllowed ? "Modulo non disponibile nel PokéLar per simulazione dadi" : "Esegui test simulatore D6"}
                      className={`px-2.5 py-1 text-xs font-semibold rounded flex items-center gap-1.5 transition-colors ${
                        !isAllowed
                          ? 'bg-slate-950 text-slate-600 border border-slate-900 cursor-not-allowed opacity-40'
                          : 'bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 cursor-pointer'
                      }`}
                    >
                      <Dices className={`w-3.5 h-3.5 ${isAllowed ? 'text-cyan-400' : 'text-slate-600'}`} />
                      Test D6
                    </button>
                  </div>

                  {/* Slot Allocation Buttons */}
                  <div className="flex items-center gap-1.5 pt-1">
                    <span className="text-[10px] text-slate-400 font-mono shrink-0">Installa in:</span>
                    <div className="grid grid-cols-3 gap-1 flex-1">
                      <button
                        disabled={!canInstallSlot1}
                        onClick={() => {
                          pokelarAudio.playInsertModule();
                          onSetSlot(1, isInstalledInSlot1 ? null : module.id);
                        }}
                        title={
                          isInstalledInSlot1
                            ? 'Rimuovi da Slot 1'
                            : isInstalledInSlot2 || isInstalledInSlot3
                            ? 'Modulo già installato in un altro slot'
                            : !isAllowed
                            ? 'Modulo non abilitato in questo PokéLar'
                            : 'Installa in Slot 1'
                        }
                        className={`py-1 text-[10px] font-mono font-medium rounded transition-colors ${
                          isInstalledInSlot1
                            ? 'bg-cyan-500 text-slate-950 font-bold'
                            : !canInstallSlot1
                            ? 'bg-slate-900 text-slate-600 border border-slate-850 cursor-not-allowed opacity-50'
                            : 'bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer'
                        }`}
                      >
                        {isInstalledInSlot1 ? 'Estrai 1' : 'Slot 1'}
                      </button>
                      <button
                        disabled={!canInstallSlot2}
                        onClick={() => {
                          pokelarAudio.playInsertModule();
                          onSetSlot(2, isInstalledInSlot2 ? null : module.id);
                        }}
                        title={
                          isInstalledInSlot2
                            ? 'Rimuovi da Slot 2'
                            : isInstalledInSlot1 || isInstalledInSlot3
                            ? 'Modulo già installato in un altro slot'
                            : !isAllowed
                            ? 'Modulo non abilitato in questo PokéLar'
                            : 'Installa in Slot 2'
                        }
                        className={`py-1 text-[10px] font-mono font-medium rounded transition-colors ${
                          isInstalledInSlot2
                            ? 'bg-emerald-500 text-slate-950 font-bold'
                            : !canInstallSlot2
                            ? 'bg-slate-900 text-slate-600 border border-slate-850 cursor-not-allowed opacity-50'
                            : 'bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer'
                        }`}
                      >
                        {isInstalledInSlot2 ? 'Estrai 2' : 'Slot 2'}
                      </button>
                      <button
                        disabled={!canInstallSlot3}
                        onClick={() => {
                          pokelarAudio.playInsertModule();
                          onSetSlot(3, isInstalledInSlot3 ? null : module.id);
                        }}
                        title={
                          isInstalledInSlot3
                            ? 'Rimuovi da Slot 3'
                            : isInstalledInSlot1 || isInstalledInSlot2
                            ? 'Modulo già installato in un altro slot'
                            : !isAllowed
                            ? 'Modulo non abilitato in questo PokéLar'
                            : 'Installa in Slot 3'
                        }
                        className={`py-1 text-[10px] font-mono font-medium rounded transition-colors ${
                          isInstalledInSlot3
                            ? 'bg-amber-500 text-slate-950 font-bold'
                            : !canInstallSlot3
                            ? 'bg-slate-900 text-slate-600 border border-slate-850 cursor-not-allowed opacity-50'
                            : 'bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer'
                        }`}
                      >
                        {isInstalledInSlot3 ? 'Estrai 3' : 'Slot 3'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Pre-installed Base Modules Collapsible */}
      <section className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5">
        <div className="flex items-center justify-between cursor-pointer" onClick={() => setShowBaseModules(!showBaseModules)}>
          <div>
            <div className="flex items-center gap-2">
              <Cpu className="w-5 h-5 text-slate-400" />
              <h3 className="text-base font-bold text-slate-200 font-display">
                Moduli Interni Preinstallati (PokéLar Base)
              </h3>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Il modello base del PokéLar contiene già 5 moduli interni nativi: ACCESS, STATUS, COM, ARCHIVE, INTERFACCIA.
            </p>
          </div>
          <button className="text-xs text-cyan-400 hover:underline">
            {showBaseModules ? 'Nascondi ▲' : 'Mostra ▼'}
          </button>
        </div>

        {showBaseModules && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 mt-4 pt-4 border-t border-slate-800">
            {BASE_MODULES.map((base) => (
              <div key={base.id} className="p-3 bg-slate-950/80 rounded-xl border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-cyan-300 font-display">{base.name}</span>
                  <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-900 text-slate-400">Interno</span>
                </div>
                <p className="text-xs text-slate-300">{base.description}</p>
                <div className="text-[10px] text-slate-400 space-y-1">
                  <span className="text-emerald-400 font-mono block">Permette di:</span>
                  <ul className="list-disc list-inside space-y-0.5">
                    {base.canDo.slice(0, 2).map((item, idx) => (
                      <li key={idx} className="truncate">{item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
