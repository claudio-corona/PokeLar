import { SilphLogo } from './SilphLogo';
import {
  Volume2,
  VolumeX,
  Layers,
  Cpu,
  ShieldCheck,
  FileSpreadsheet,
  Lock,
  LogOut,
  Package,
  RefreshCw,
  Satellite,
  UserCheck,
} from 'lucide-react';
import { pokelarAudio } from '../utils/audio';
import { PWAInstallButton } from './PWAInstallButton';
import { AppNavTab } from './MobileBottomNav';

interface TopNavProps {
  activeTab: AppNavTab;
  setActiveTab: (tab: AppNavTab) => void;
  isMuted: boolean;
  onToggleMute: () => void;
  onOpenDiceModal: () => void;
  installedCount: number;
  pokemonCount?: number;
  user?: any;
  hasActiveDriveToken?: boolean;
  onReconnectDrive?: () => void;
  onSignIn?: () => void;
  onSignOut?: () => void;
  onOpenMasterModal?: () => void;
  hasMasterSheet?: boolean;
  isFramelessMobile?: boolean;
}

export function TopNav({
  activeTab,
  setActiveTab,
  isMuted,
  onToggleMute,
  installedCount,
  pokemonCount = 0,
  user,
  hasActiveDriveToken = false,
  onReconnectDrive,
  onSignIn,
  onSignOut,
  onOpenMasterModal,
  hasMasterSheet = false,
  isFramelessMobile = false,
}: TopNavProps) {
  return (
    <header
      className={`sticky top-0 z-40 w-full border-b border-slate-800 bg-slate-950/95 backdrop-blur-md transition-colors ${
        isFramelessMobile ? 'px-3.5 py-2' : 'px-4 sm:px-8 py-3'
      }`}
    >
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
        {/* Zone 1: Brand wordmark */}
        <div
          className="flex items-center gap-2.5 shrink-0 cursor-pointer"
          onClick={() => setActiveTab('interface')}
        >
          <SilphLogo size={isFramelessMobile ? 26 : 32} variant="white" glow={true} />
          <div className="flex flex-col">
            <span className="text-sm sm:text-base font-semibold tracking-wider uppercase text-slate-100 font-display whitespace-nowrap">
              PokéLar
            </span>
            {!isFramelessMobile && (
              <span className="text-[10px] tracking-widest text-slate-400 uppercase font-mono whitespace-nowrap">
                Silph Corporation
              </span>
            )}
          </div>
        </div>

        {/* Zone 2: Desktop Navigation Tabs */}
        {!isFramelessMobile && (
          <nav className="hidden md:flex items-center gap-1 bg-slate-900/80 p-1 rounded-lg border border-slate-800/80">
            <button
              onClick={() => {
                pokelarAudio.playClick();
                setActiveTab('interface');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                activeTab === 'interface'
                  ? 'bg-slate-800 text-cyan-300 shadow-sm border border-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              Schermo Touch
            </button>

            <button
              onClick={() => {
                pokelarAudio.playClick();
                setActiveTab('chassis');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                activeTab === 'chassis'
                  ? 'bg-slate-800 text-cyan-300 shadow-sm border border-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Retro 3 Slot
              <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.2 bg-slate-950 text-cyan-400 rounded border border-cyan-500/20">
                {installedCount}/3
              </span>
            </button>

            <button
              onClick={() => {
                pokelarAudio.playClick();
                setActiveTab('modules');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'modules' || activeTab === 'synergies'
                  ? 'bg-slate-800 text-cyan-300 shadow-sm border border-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Catalogo Moduli
            </button>

            <button
              onClick={() => {
                pokelarAudio.playClick();
                setActiveTab('items');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'items'
                  ? 'bg-slate-800 text-amber-300 shadow-sm border border-amber-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Package className="w-3.5 h-3.5 text-amber-400" />
              Catalogo Strumenti
            </button>

            <button
              onClick={() => {
                pokelarAudio.playClick();
                setActiveTab('datasheet');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'datasheet'
                  ? 'bg-slate-800 text-cyan-300 shadow-sm border border-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
              Scheda Tecnica
            </button>
          </nav>
        )}

        {/* Zone 3: PWA Install, Master Sheet, Google Auth & Audio */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <PWAInstallButton compact={isFramelessMobile} />

          {/* Master Sheet Button */}
          {onOpenMasterModal && (
            <button
              onClick={() => {
                pokelarAudio.playClick();
                onOpenMasterModal();
              }}
              title={
                hasMasterSheet
                  ? 'Foglio Master Silph Collegato'
                  : 'Collega Foglio Master di Amministrazione'
              }
              className={`min-h-[36px] min-w-[36px] p-2 sm:px-3 sm:py-1.5 rounded-lg border transition-colors flex items-center justify-center gap-1.5 text-xs font-mono ${
                hasMasterSheet
                  ? 'bg-cyan-950/80 border-cyan-500/40 text-cyan-300 hover:bg-cyan-900/60'
                  : 'border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800/80'
              }`}
            >
              <Satellite className={`w-4 h-4 ${hasMasterSheet ? 'text-cyan-400' : 'text-slate-400'}`} />
              <span className="hidden sm:inline font-semibold whitespace-nowrap">Master Sheet</span>
            </button>
          )}

          {/* Google Auth + Squadra Drive (PKMN) Picker */}
          {user ? (
            <div
              className={`flex items-center gap-1 p-1 bg-slate-900 border rounded-lg text-xs font-mono transition-colors ${
                activeTab === 'drive'
                  ? 'border-emerald-400/70 bg-emerald-950/30 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                  : hasActiveDriveToken
                  ? 'border-emerald-500/30'
                  : 'border-amber-500/40'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  pokelarAudio.playClick();
                  setActiveTab('drive');
                }}
                title="Apri Squadra Drive (PKMN) per scegliere o sincronizzare il foglio"
                className={`flex items-center gap-1.5 px-2 py-1 rounded-md transition-colors cursor-pointer ${
                  activeTab === 'drive'
                    ? 'bg-emerald-500/20 text-emerald-200'
                    : hasActiveDriveToken
                    ? 'text-emerald-300 hover:bg-slate-800'
                    : 'text-amber-300 hover:bg-slate-800'
                }`}
              >
                <UserCheck
                  className={`w-3.5 h-3.5 shrink-0 ${
                    hasActiveDriveToken ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                />
                <span className="hidden sm:inline max-w-[105px] truncate font-medium">
                  {user.displayName || user.email}
                </span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-950/90 text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold">
                  <FileSpreadsheet className="w-3 h-3 text-emerald-400" />
                  <span>PKMN</span>
                  {pokemonCount > 0 && (
                    <span className="tabular-nums text-emerald-200">({pokemonCount})</span>
                  )}
                </span>
              </button>

              {onReconnectDrive && (
                <button
                  type="button"
                  data-skip-auto-renew="true"
                  onClick={onReconnectDrive}
                  title="Rinnova token Google Drive"
                  className={`px-1.5 py-1 rounded-md text-[10px] font-semibold flex items-center gap-1 transition-colors cursor-pointer border ${
                    !hasActiveDriveToken
                      ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border-amber-500/40'
                      : 'bg-slate-950/70 hover:bg-slate-800 text-slate-300 border-slate-700/80'
                  }`}
                >
                  <RefreshCw className={`w-3 h-3 ${!hasActiveDriveToken ? 'text-amber-300' : 'text-emerald-400'}`} />
                  <span className={!hasActiveDriveToken ? 'inline' : 'hidden lg:inline'}>Rinnova</span>
                </button>
              )}

              {onSignOut && (
                <button
                  type="button"
                  data-skip-auto-renew="true"
                  onClick={onSignOut}
                  title="Disconnetti account Google"
                  className="p-1 text-slate-400 hover:text-rose-400 hover:bg-slate-800 rounded transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ) : (
            onSignIn && (
              <button
                onClick={onSignIn}
                className="min-h-[36px] px-2.5 py-1.5 text-xs bg-amber-950/40 hover:bg-amber-900/40 text-amber-300 border border-amber-500/40 rounded-lg flex items-center gap-1.5 font-mono transition-colors whitespace-nowrap cursor-pointer"
                title="Accedi con Google per sincronizzare la scheda e i tiri"
              >
                <Lock className="w-3 h-3 text-amber-400 shrink-0" />
                <span className="hidden sm:inline">Accedi Google</span>
                <span className="sm:hidden">Accedi</span>
              </button>
            )
          )}

          {/* Audio toggle button */}
          <button
            onClick={onToggleMute}
            title={isMuted ? 'Attiva audio effetti' : 'Disattiva audio'}
            aria-label={isMuted ? 'Attiva audio effetti' : 'Disattiva audio'}
            className="min-h-[36px] min-w-[36px] p-2 text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 rounded-lg border border-slate-800 flex items-center justify-center transition-colors cursor-pointer"
          >
            {isMuted ? (
              <VolumeX className="w-4 h-4 text-rose-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-cyan-400" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
