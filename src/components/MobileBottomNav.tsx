import {
  ChevronRight,
  Cpu,
  Dices,
  FileSpreadsheet,
  Grid,
  Layers,
  Lock,
  LogOut,
  Package,
  RefreshCw,
  Satellite,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { pokelarAudio } from '../utils/audio';
import { PWAInstallButton } from './PWAInstallButton';

export type AppNavTab = 'interface' | 'chassis' | 'drive' | 'modules' | 'synergies' | 'items' | 'datasheet' | 'more';

interface MobileBottomNavProps {
  activeTab: AppNavTab;
  setActiveTab: (tab: AppNavTab) => void;
  installedCount: number;
  pokemonCount: number;
}

export function MobileBottomNav({
  activeTab,
  setActiveTab,
  installedCount,
  pokemonCount,
}: MobileBottomNavProps) {
  const isMoreGroup =
    activeTab === 'more' ||
    activeTab === 'modules' ||
    activeTab === 'synergies' ||
    activeTab === 'items' ||
    activeTab === 'datasheet';

  return (
    <nav
      aria-label="Navigazione principale mobile"
      className="fixed bottom-0 left-0 right-0 z-40 bg-slate-950/95 backdrop-blur-md border-t border-slate-800 pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-4 items-center h-16 max-w-lg mx-auto px-1">
        <button
          onClick={() => {
            pokelarAudio.playClick();
            setActiveTab('interface');
          }}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'interface' ? 'text-cyan-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Cpu className="w-5 h-5" />
          <span className="text-[11px] font-medium tracking-tight whitespace-nowrap">Terminale</span>
        </button>

        <button
          onClick={() => {
            pokelarAudio.playClick();
            setActiveTab('chassis');
          }}
          className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'chassis' ? 'text-cyan-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <div className="flex items-center gap-1">
            <Layers className="w-5 h-5" />
            <span className="text-[10px] font-mono tabular-nums text-cyan-300">
              {installedCount}/3
            </span>
          </div>
          <span className="text-[11px] font-medium tracking-tight whitespace-nowrap">Slot</span>
        </button>

        <button
          onClick={() => {
            pokelarAudio.playClick();
            setActiveTab('drive');
          }}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'drive' ? 'text-emerald-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <div className="flex items-center gap-1">
            <FileSpreadsheet className="w-5 h-5" />
            {pokemonCount > 0 && (
              <span className="text-[10px] font-mono tabular-nums text-emerald-300">
                {pokemonCount}
              </span>
            )}
          </div>
          <span className="text-[11px] font-medium tracking-tight whitespace-nowrap">Scheda Drive</span>
        </button>

        <button
          onClick={() => {
            pokelarAudio.playClick();
            setActiveTab('more');
          }}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer ${
            isMoreGroup ? 'text-cyan-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Grid className="w-5 h-5" />
          <span className="text-[11px] font-medium tracking-tight whitespace-nowrap">Menu</span>
        </button>
      </div>
    </nav>
  );
}

interface MobileMoreViewProps {
  setActiveTab: (tab: AppNavTab) => void;
  onOpenDiceModal: () => void;
  onOpenMasterModal: () => void;
  hasMasterSheet: boolean;
  user: any;
  hasActiveDriveToken?: boolean;
  onReconnectDrive?: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function MobileMoreView({
  setActiveTab,
  onOpenDiceModal,
  onOpenMasterModal,
  hasMasterSheet,
  user,
  hasActiveDriveToken = false,
  onReconnectDrive,
  onSignIn,
  onSignOut,
}: MobileMoreViewProps) {
  return (
    <div className="space-y-5">
      <div className="pb-3 border-b border-slate-800">
        <h1 className="text-base font-bold text-slate-100 font-display tracking-wide">
          Strumenti & Configurazione
        </h1>
        <p className="text-xs text-slate-400">
          Catalogo moduli Silph, sinergie combinate, simulatore dadi e account Google
        </p>
      </div>

      {/* Install App Banner (automatically hidden when already installed as standalone PWA) */}
      <PWAInstallButton fullWidth />

      {/* Primary Tools List (Ergonomic 60px+ Tap Rows) */}
      <div className="rounded-2xl bg-slate-900/90 border border-slate-800 divide-y divide-slate-800 overflow-hidden">
        <button
          onClick={() => {
            pokelarAudio.playClick();
            onOpenDiceModal();
          }}
          className="w-full min-h-[60px] px-4 py-3 flex items-center justify-between text-left hover:bg-slate-800/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-9 h-9 rounded-full bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
              <Dices className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-100">Simulatore Dadi D6</div>
              <div className="text-xs text-slate-400">Tiri liberi o prove modulo con log su foglio</div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
        </button>

        <button
          onClick={() => {
            pokelarAudio.playClick();
            setActiveTab('modules');
          }}
          className="w-full min-h-[60px] px-4 py-3 flex items-center justify-between text-left hover:bg-slate-800/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-9 h-9 rounded-full bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-100">Catalogo Moduli Silph</div>
              <div className="text-xs text-slate-400">Elenco completo specifiche e livelli moduli</div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
        </button>

        <button
          onClick={() => {
            pokelarAudio.playClick();
            setActiveTab('synergies');
          }}
          className="w-full min-h-[60px] px-4 py-3 flex items-center justify-between text-left hover:bg-slate-800/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-9 h-9 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-100">Effetti Combinati</div>
              <div className="text-xs text-slate-400">Sinergie attive tra i moduli installati</div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
        </button>

        <button
          onClick={() => {
            pokelarAudio.playClick();
            setActiveTab('items');
          }}
          className="w-full min-h-[60px] px-4 py-3 flex items-center justify-between text-left hover:bg-slate-800/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-9 h-9 rounded-full bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
              <Package className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-100">Catalogo Strumenti</div>
              <div className="text-xs text-slate-400">Enciclopedia Strumenti & Magazzino Silph</div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
        </button>

        <button
          onClick={() => {
            pokelarAudio.playClick();
            setActiveTab('datasheet');
          }}
          className="w-full min-h-[60px] px-4 py-3 flex items-center justify-between text-left hover:bg-slate-800/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-9 h-9 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300 shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-100">Scheda Tecnica Silph</div>
              <div className="text-xs text-slate-400">Specifiche hardware, Enciclopedia Mosse e Abilità</div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
        </button>

        <button
          onClick={() => {
            pokelarAudio.playClick();
            onOpenMasterModal();
          }}
          className="w-full min-h-[60px] px-4 py-3 flex items-center justify-between text-left hover:bg-slate-800/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-9 h-9 rounded-full bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
              <Satellite className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-100">Foglio Master Campagna</div>
              <div className="text-xs text-slate-400">
                {hasMasterSheet
                  ? 'Collegato · Risposte live del Master attive'
                  : 'Configura ID foglio condiviso del Master'}
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
        </button>
      </div>

      {/* Account Google Section */}
      <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 space-y-3">
        <div className="text-xs font-medium text-slate-400">Account Google Connesso</div>
        {user ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <UserCheck
                  className={`w-4 h-4 shrink-0 ${
                    hasActiveDriveToken ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                />
                <div className="truncate text-sm font-medium text-slate-100">
                  {user.displayName || user.email}
                </div>
              </div>
              <button
                data-skip-auto-renew="true"
                onClick={() => {
                  pokelarAudio.playClick();
                  onSignOut();
                }}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 text-rose-300 border border-slate-800 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Esci</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => {
                  pokelarAudio.playClick();
                  setActiveTab('drive');
                }}
                className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                <span>Scegli Foglio Drive</span>
              </button>

              {onReconnectDrive && (
                <button
                  data-skip-auto-renew="true"
                  onClick={() => {
                    pokelarAudio.playClick();
                    onReconnectDrive();
                  }}
                  className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer border ${
                    !hasActiveDriveToken
                      ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border-amber-500/40'
                      : 'bg-slate-950 hover:bg-slate-800 text-slate-300 border-slate-700'
                  }`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${!hasActiveDriveToken ? 'text-amber-300' : 'text-emerald-400'}`} />
                  <span>Rinnova</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <button
            onClick={() => {
              pokelarAudio.playClick();
              onSignIn();
            }}
            className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Lock className="w-4 h-4" />
            <span>Accedi con Google</span>
          </button>
        )}
      </div>
    </div>
  );
}
