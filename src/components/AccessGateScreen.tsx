import { useState, type ReactNode } from 'react';
import { SilphLogo } from './SilphLogo';
import type { AuthGateState, AuthUser } from '../types/pokelar';
import {
  LogIn,
  Clock,
  ShieldAlert,
  RefreshCw,
  LogOut,
  Terminal,
  UserCheck,
  AlertCircle
} from 'lucide-react';

interface AccessGateScreenProps {
  user: AuthUser | null;
  authGate: AuthGateState | null;
  authError: string | null;
  isLoading: boolean;
  onSignIn: (forceSelect?: boolean) => Promise<void>;
  onRecheckPending: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onOpenMasterConsole?: () => void;
  campaignContent?: ReactNode;
}

export function AccessGateScreen({
  user,
  authGate,
  authError,
  isLoading,
  onSignIn,
  onRecheckPending,
  onSignOut,
  onOpenMasterConsole,
  campaignContent
}: AccessGateScreenProps) {
  const [busy, setBusy] = useState(false);

  const runAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#070d1c] text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/95 shadow-2xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-800 bg-slate-950/70 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center shrink-0">
            <SilphLogo className="w-7 h-7" />
          </div>
          <div>
            <div className="text-[11px] font-mono uppercase tracking-[0.18em] text-cyan-400">
              Silph Corporation · MariaDB
            </div>
            <h1 className="text-lg font-bold text-white tracking-tight">
              Terminale PokéLar
            </h1>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {authError && (
            <div role="alert" className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          {campaignContent}

          {/* 1. ACCOUNT IN CODA DI ATTESA */}
          {authGate?.status === 'pending' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-amber-950/40 border border-amber-500/40 space-y-2">
                <div className="flex items-center gap-2 text-amber-300 font-semibold text-sm">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>Account in attesa di approvazione Master</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  L&apos;account Google{' '}
                  <strong className="text-white font-mono">{authGate.email || 'sconosciuto'}</strong>{' '}
                  è stato registrato nella coda di accesso. Attendi che il Game Master approvi la richiesta e colleghi il tuo profilo allenatore (TRNR).
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  disabled={busy || isLoading}
                  onClick={() => runAction(onRecheckPending)}
                  className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
                  <span>Ricontrolla autorizzazione</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction(() => onSignIn(true))}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Cambia account</span>
                </button>
              </div>
            </div>
          )}

          {/* 2. ACCOUNT DISABILITATO O REVOCATO */}
          {(authGate?.status === 'disabled' || authGate?.status === 'revoked') && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-rose-950/50 border border-rose-500/40 space-y-2">
                <div className="flex items-center gap-2 text-rose-300 font-semibold text-sm">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>Accesso non autorizzato</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {authGate.message}
                  {authGate.email ? ` (${authGate.email})` : ''}
                </p>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => runAction(() => onSignIn(true))}
                className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>Accedi con un altro account Google</span>
              </button>
            </div>
          )}

          {/* 3. ACCOUNT ATTIVO MA SENZA TRNR ASSEGNATO */}
          {!authGate && user && user.trainerId === null && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
                <div className="flex items-center gap-2 text-cyan-300 font-semibold text-sm">
                  <UserCheck className="w-4 h-4 shrink-0" />
                  <span>Account attivo — Nessun TRNR collegato</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Sei autenticato come <span className="font-mono text-white">{user.email}</span>.
                  {user.role === 'master'
                    ? ' Puoi accedere subito alla Console Master o collegare una scheda TRNR al tuo account.'
                    : ' Il Game Master deve ancora associare una scheda allenatore (TRNR) al tuo account.'}
                </p>
              </div>

              <div className="flex flex-col gap-2.5">
                {user.role === 'master' && onOpenMasterConsole && (
                  <button
                    type="button"
                    onClick={onOpenMasterConsole}
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Terminal className="w-4 h-4" />
                    <span>Apri Console Master</span>
                  </button>
                )}
                <div className="flex gap-2.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runAction(onRecheckPending)}
                    className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
                    <span>Aggiorna profilo</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runAction(onSignOut)}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Esci</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 4. SCHERMATA DI ACCESSO INIZIALE */}
          {!authGate && !user && !campaignContent && (
            <div className="space-y-4">
              <p className="text-xs text-slate-300 leading-relaxed">
                Accedi con il tuo account Google autorizzato per sincronizzare in tempo reale scheda allenatore, squadra Pokémon, inventario ed enciclopedie dal database della campagna.
              </p>

              <button
                type="button"
                disabled={busy || isLoading}
                onClick={() => runAction(() => onSignIn(false))}
                className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-bold text-sm flex items-center justify-center gap-2.5 shadow-lg shadow-cyan-500/15 transition-colors cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>{busy || isLoading ? 'Verifica in corso...' : 'Accedi con Google'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
