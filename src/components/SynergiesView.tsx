import { useState } from 'react';
import { 
  INSTALLABLE_MODULES, 
  SYNERGY_MATRIX, 
  findSynergy, 
  SynergyPair,
  ModuleInfo
} from '../data/modulesData';
import { 
  Sparkles, 
  Search, 
  ArrowRight, 
  Dices, 
  ShieldCheck, 
  Layers,
  Zap,
  HelpCircle
} from 'lucide-react';
import { pokelarAudio } from '../utils/audio';

interface SynergiesViewProps {
  slot1: string | null;
  slot2: string | null;
  slot3: string | null;
  onLaunchTest: (moduleId: string) => void;
  onGoToSlots: () => void;
}

export function SynergiesView({
  slot1,
  slot2,
  slot3,
  onLaunchTest,
  onGoToSlots
}: SynergiesViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedModuleFilter, setSelectedModuleFilter] = useState<string>('Tutti');

  const getModule = (id: string | null): ModuleInfo | undefined => {
    if (!id) return undefined;
    return INSTALLABLE_MODULES.find((m) => m.id === id);
  };

  const mod1 = getModule(slot1);
  const mod2 = getModule(slot2);
  const mod3 = getModule(slot3);

  // Active pairwise synergies among currently installed modules
  const activePair12 = slot1 && slot2 ? findSynergy(slot1, slot2) : null;
  const activePair23 = slot2 && slot3 ? findSynergy(slot2, slot3) : null;
  const activePair13 = slot1 && slot3 ? findSynergy(slot1, slot3) : null;

  const activeSynergiesList = [
    { label: 'Slot 1 + Slot 2', synergy: activePair12, modA: mod1, modB: mod2 },
    { label: 'Slot 2 + Slot 3', synergy: activePair23, modA: mod2, modB: mod3 },
    { label: 'Slot 1 + Slot 3', synergy: activePair13, modA: mod1, modB: mod3 }
  ].filter((item) => item.synergy !== null);

  // Triple synergy synthesis
  const hasTriple = mod1 && mod2 && mod3;

  // Filter full archive
  const filteredMatrix = SYNERGY_MATRIX.filter((s) => {
    const matchesSearch =
      s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.effect.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.modA.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.modB.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesFilter =
      selectedModuleFilter === 'Tutti' ||
      s.modA === selectedModuleFilter ||
      s.modB === selectedModuleFilter;

    return matchesSearch && matchesFilter;
  });

  return (
    <div className="max-w-6xl mx-auto space-y-8 py-2">
      {/* Active Synergies Section (Current Setup) */}
      <section className="bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 border border-cyan-500/40 rounded-2xl p-5 sm:p-6 shadow-2xl relative overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4 mb-5">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-cyan-400 animate-pulse" />
              <h2 className="text-lg font-bold text-slate-100 font-display">
                Effetti Combinati Attivi nei 3 Slot
              </h2>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Rilevamento in tempo reale delle sinergie operative generate dai moduli attualmente alloggiati nel PokéLar.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono">
            <div className="flex items-center gap-2">
              <span className="text-slate-400">Moduli equipaggiati:</span>
              <span className="px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30">
                {[mod1?.shortCode || '—', mod2?.shortCode || '—', mod3?.shortCode || '—'].join(' | ')}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                pokelarAudio.playClick();
                onGoToSlots();
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 font-sans font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              <Layers className="w-3.5 h-3.5 text-cyan-400" />
              ← Catalogo Moduli
            </button>
          </div>
        </div>

        {/* If fewer than 2 modules installed */}
        {activeSynergiesList.length === 0 ? (
          <div className="p-6 rounded-xl bg-slate-950/60 border border-slate-800 text-center space-y-3">
            <HelpCircle className="w-8 h-8 text-slate-500 mx-auto" />
            <h3 className="text-sm font-semibold text-slate-200">
              Nessuna sinergia combinata attiva
            </h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Per attivare gli effetti combinati è necessario installare almeno due moduli compatibili nei 3 slot sul retro del dispositivo.
            </p>
            <div>
              <button
                onClick={onGoToSlots}
                className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold rounded-lg shadow-md transition-colors"
              >
                Vai alla configurazione Slot →
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Pairwise Synergies Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {activeSynergiesList.map(({ label, synergy, modA, modB }, index) => {
                if (!synergy || !modA || !modB) return null;
                return (
                  <div
                    key={index}
                    className="p-4 bg-slate-950/80 rounded-xl border border-cyan-500/30 shadow-lg flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between text-[10px] font-mono text-cyan-400 uppercase tracking-wider mb-1.5">
                        <span>{label}</span>
                        <span className="px-1.5 py-0.2 rounded bg-cyan-950 border border-cyan-500/30">
                          {modA.shortCode} + {modB.shortCode}
                        </span>
                      </div>

                      <h3 className="text-sm font-bold text-slate-100 font-display mb-1 flex items-center gap-1.5">
                        <Zap className="w-4 h-4 text-cyan-400 shrink-0" />
                        {synergy.name}
                      </h3>

                      <p className="text-xs text-slate-300 leading-relaxed mt-2">
                        {synergy.effect}
                      </p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-900 flex items-center justify-between">
                      <span className="text-[10px] text-emerald-400 font-mono flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        Attivo
                      </span>
                      <button
                        onClick={() => onLaunchTest(modA.id)}
                        className="px-2.5 py-1 text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded flex items-center gap-1.5 transition-colors"
                      >
                        <Dices className="w-3.5 h-3.5" />
                        Lancia Prova (D6)
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Triple Synergy Grand Synthesis */}
            {hasTriple && mod1 && mod2 && mod3 && (
              <div className="p-4.5 bg-gradient-to-r from-blue-950/60 via-slate-900 to-indigo-950/60 rounded-xl border-2 border-cyan-400/50 shadow-xl space-y-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-cyan-400" />
                  <h3 className="text-sm font-bold text-slate-100 font-display uppercase tracking-wider">
                    Sintesi Tripla di Sistema ({mod1.shortCode} + {mod2.shortCode} + {mod3.shortCode})
                  </h3>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">
                  Tutti i 3 slot del PokéLar sono sincronizzati. Il processore <span className="text-cyan-300 font-mono">INTERFACCIA</span> fonde i flussi di dati di {mod1.name}, {mod2.name} e {mod3.name} in un unico canale di analisi tattica integrato per la massima efficienza sul campo.
                </p>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Full Synergies Archive & Explorer */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-100 font-display">
              Archivio Completo delle Sinergie a Coppie
            </h2>
            <p className="text-xs text-slate-400">
              Consulta l\'intero catalogo ufficiale Silph Corporation delle interazioni tra i moduli intercambiabili.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Cerca sinergia o modulo..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 w-48 sm:w-60"
              />
            </div>
          </div>
        </div>

        {/* Filter by Module */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
          <span className="text-slate-400 text-[11px] font-mono shrink-0 mr-1">Filtra per modulo:</span>
          {['Tutti', 'DEX', 'MED', 'CAMERA', 'SCAN', 'MAP', 'RADAR', 'SONAR', 'TRACE', 'REPAIR', 'SPETTROSONDA'].map((modCode) => (
            <button
              key={modCode}
              onClick={() => {
                pokelarAudio.playClick();
                setSelectedModuleFilter(modCode);
              }}
              className={`px-2.5 py-1 rounded text-xs whitespace-nowrap transition-colors ${
                selectedModuleFilter === modCode
                  ? 'bg-cyan-500 text-slate-950 font-bold'
                  : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
              }`}
            >
              {modCode}
            </button>
          ))}
        </div>

        {/* Synergies Cards List */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredMatrix.map((item, index) => {
            const isPairActive =
              (slot1 === item.modA && (slot2 === item.modB || slot3 === item.modB)) ||
              (slot1 === item.modB && (slot2 === item.modA || slot3 === item.modA)) ||
              (slot2 === item.modA && slot3 === item.modB) ||
              (slot2 === item.modB && slot3 === item.modA);

            return (
              <div
                key={index}
                className={`p-4 rounded-xl border transition-all ${
                  isPairActive
                    ? 'bg-slate-900/90 border-cyan-500/60 shadow-[0_0_15px_rgba(6,182,212,0.15)]'
                    : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-xs font-mono font-bold bg-slate-950 text-cyan-300 border border-cyan-500/30">
                      {item.modA}
                    </span>
                    <span className="text-slate-500 font-mono">+</span>
                    <span className="px-2 py-0.5 rounded text-xs font-mono font-bold bg-slate-950 text-cyan-300 border border-cyan-500/30">
                      {item.modB}
                    </span>
                  </div>

                  {isPairActive ? (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/40 flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-cyan-400" />
                      Attiva Ora
                    </span>
                  ) : item.isSpecial ? (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-950 text-purple-300 border border-purple-500/30">
                      Anomala
                    </span>
                  ) : null}
                </div>

                <h3 className="text-sm font-bold text-slate-100 font-display mb-1.5">
                  {item.name}
                </h3>

                <p className="text-xs text-slate-300 leading-relaxed">
                  {item.effect}
                </p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
