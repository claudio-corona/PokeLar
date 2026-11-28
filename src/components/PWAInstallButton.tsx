import React, { useState } from 'react';
import { Download, Smartphone, X, WifiOff, MoreVertical, Share } from 'lucide-react';
import { usePWAInstall, useOnlineStatus } from '../hooks/useMobilePlatform';
import { pokelarAudio } from '../utils/audio';

interface PWAInstallButtonProps {
  compact?: boolean;
  fullWidth?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  fullWidth = false,
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  // Native Chromium / Android / Desktop install prompt available
  if (isInstallable) {
    return (
      <button
        onClick={async () => {
          pokelarAudio.playClick();
          await install();
        }}
        className={
          fullWidth
            ? 'w-full min-h-[48px] px-4 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-transform active:scale-[0.98] cursor-pointer whitespace-nowrap'
            : compact
            ? 'min-h-[36px] px-2.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0'
            : 'px-3.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0'
        }
        title="Installa PokéLar sulla schermata Home a tutto schermo"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? 'Installa' : 'Installa App'}</span>
      </button>
    );
  }

  // Fallback guide for mobile browsers (e.g. iOS Safari or Android browser before prompt / in-app browser)
  if (isIOS || isAndroid || fullWidth) {
    return (
      <>
        <button
          onClick={() => {
            pokelarAudio.playClick();
            setShowGuide(true);
          }}
          className={
            fullWidth
              ? 'w-full min-h-[48px] px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-cyan-500/40 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap'
              : 'min-h-[36px] px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-cyan-500/40 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0'
          }
          title="Come installare l'app sulla schermata Home"
        >
          <Smartphone className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span>{compact ? 'Installa' : 'Installa sulla Home'}</span>
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-800 p-5 shadow-2xl space-y-4 text-left">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Smartphone className="w-5 h-5 text-cyan-400" />
                  <h3 className="text-sm font-semibold text-slate-100 font-display">
                    Installa PokéLar su {isIOS ? 'iPhone / iPad' : 'Android'}
                  </h3>
                </div>
                <button
                  onClick={() => setShowGuide(false)}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isIOS ? (
                <div className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
                  <p className="flex items-start gap-2">
                    <span className="font-mono text-cyan-400 font-bold">1.</span>
                    <span>
                      Tocca il tasto <strong>Condividi</strong> (<Share className="w-3.5 h-3.5 inline text-cyan-400" />) nella barra di Safari.
                    </span>
                  </p>
                  <p className="flex items-start gap-2">
                    <span className="font-mono text-cyan-400 font-bold">2.</span>
                    <span>
                      Scorri in basso e seleziona <strong>Aggiungi alla schermata Home</strong> per aprirla a tutto schermo.
                    </span>
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
                  <p className="flex items-start gap-2">
                    <span className="font-mono text-cyan-400 font-bold">1.</span>
                    <span>
                      Apri questo link direttamente in <strong>Google Chrome</strong> su Android e tocca il menu <MoreVertical className="w-3.5 h-3.5 inline text-cyan-400" /> in alto a destra.
                    </span>
                  </p>
                  <p className="flex items-start gap-2">
                    <span className="font-mono text-cyan-400 font-bold">2.</span>
                    <span>
                      Tocca <strong>Installa applicazione</strong> (o <strong>Aggiungi a schermata Home</strong>) per usarla come app nativa a pieno schermo senza barra del browser.
                    </span>
                  </p>
                </div>
              )}

              <button
                onClick={() => setShowGuide(false)}
                className="w-full min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold transition-colors cursor-pointer"
              >
                Chiudi
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC<{ hasBottomNav?: boolean }> = ({
  hasBottomNav = false,
}) => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      className={`fixed left-4 right-4 sm:right-auto z-50 flex items-center gap-2 rounded-xl bg-amber-950/95 border border-amber-500/40 px-3.5 py-2 text-xs font-medium text-amber-200 shadow-lg backdrop-blur-md ${
        hasBottomNav ? 'bottom-20' : 'bottom-4'
      }`}
    >
      <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
      <span>Modalità Offline — Connessione assente, dati locali attivi.</span>
    </div>
  );
};
