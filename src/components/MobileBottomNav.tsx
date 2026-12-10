import {
  ChevronRight,
  Cpu,
  Dices,
  Grid,
  Layers,
  Lock,
  LogOut,
  Package,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { pokelarAudio } from '../utils/audio';
import { PWAInstallButton } from './PWAInstallButton';
import type { AuthUser } from '../types/pokelar';

export type AppNavTab = 'interface' | 'chassis' | 'modules' | 'synergies' | 'items' | 'datasheet' | 'more';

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
}: MobileBottomNavProps) {
  const isMoreGroup =
    activeTab === 'more' ||
    activeTab === 'modules' ||
    activeTab === 'synergies' ||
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
            setActiveTab('items');
          }}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'items' ? 'text-amber-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Package className="w-5 h-5" />
          <span className="text-[11px] font-medium tracking-tight whitespace-nowrap">Strumenti</span>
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
  onOpenMasterConsole?: () => void;
  onOpenAdmin?:()=>void;
  onChangeCampaign?:()=>void;
  isMaster?: boolean;
  user: AuthUser | null;
  trnrCode?: string | null;
  trainerName?: string | null;
  pokemonCount?: number;
  onRefreshData?: () => Promise<void> | void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function MobileMoreView({
  setActiveTab,
  onOpenDiceModal,
  onOpenMasterConsole,
  onOpenAdmin,
  onChangeCampaign,
  isMaster = false,
  user,
  trnrCode,
  trainerName,
  pokemonCount = 0,
  onRefreshData,
  onSignIn,
  onSignOut,
}: MobileMoreViewProps) {
  return (
    <div className="space-y-5">
      <div className="pb-3 border-b border-slate-800">
        <h1 className="text-base font-bold text-slate-100 font-display tracking-wide">
          Strumenti &amp; Configurazione
        </h1>
        <p className="text-xs text-slate-400">
          Catalogo moduli Silph, sinergie combinate, simulatore dadi e account PokéLar
        </p>
      </div>

      {/* Install App Banner */}
      <PWAInstallButton fullWidth />

      {/* Primary Tools List */}
      <div className="rounded-2xl bg-slate-900/90 border border-slate-800 divide-y divide-slate-800 overflow-hidden">
        {onOpenAdmin&&<button type="button" className="silph-tasto-menu w-full" onClick={onOpenAdmin}>Console Admin</button>}
        {onChangeCampaign&&<button type="button" className="silph-tasto-menu w-full" onClick={onChangeCampaign}>Cambia campagna</button>}
        {isMaster && onOpenMasterConsole && (
          <button
            onClick={() => {
              pokelarAudio.playClick();
              onOpenMasterConsole();
            }}
            className="w-full min-h-[60px] px-4 py-3 flex items-center justify-between text-left bg-cyan-950/30 hover:bg-cyan-900/30 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-9 h-9 rounded-full bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center text-cyan-300 shrink-0">
                <ShieldAlert className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-cyan-200">Console Master</div>
                <div className="text-xs text-cyan-300/70">
                  Gestione completa allenatori, Pokémon, enciclopedie e campagna
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-cyan-400 shrink-0" />
          </button>
        )}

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
              <div className="text-xs text-slate-400">Tiri liberi o prove modulo salvati su DB</div>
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
              <div className="text-xs text-slate-400">Enciclopedia Strumenti</div>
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
      </div>

      {/* Account Google Section */}
      <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 space-y-3">
        <div className="text-xs font-medium text-slate-400">Sessione Account &amp; Scheda Allenatore</div>
        {user ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <UserCheck className="w-4 h-4 shrink-0 text-emerald-400" />
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-slate-100">
                    {user.displayName || user.email}
                  </div>
                  <div className="truncate text-[11px] font-mono text-slate-400">
                    {trnrCode || 'TRNR'}
                    {trainerName ? ` · ${trainerName}` : ''} · PKMN ({pokemonCount})
                  </div>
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

            {onRefreshData && (
              <button
                onClick={() => {
                  pokelarAudio.playClick();
                  onRefreshData();
                }}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-cyan-300 border border-cyan-500/30 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Aggiorna Dati da MariaDB</span>
              </button>
            )}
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
