import { useState } from 'react';
import { 
  Ghost, 
  Activity, 
  Dices, 
  Sparkles, 
  ShieldAlert, 
  Radio, 
  Zap,
  Waves,
  ArrowLeft
} from 'lucide-react';
import { pokelarAudio } from '../../utils/audio';
import { MasterResponseCard } from './MasterResponseCard';

interface SpettrosondaTouchScreenProps {
  onLaunchTest?: (moduleId: string) => void;
  onLaunchCustomDice?: (actionName: string, diceCount: number, moduleId?: string) => void;
  onBack: () => void;
  accessToken?: string | null;
  masterSpreadsheetId?: string | null;
  spreadsheetId?: string | null;
  onOpenMasterConfig?: () => void;
}

export function SpettrosondaTouchScreen({
  onBack,
  accessToken,
  masterSpreadsheetId,
  spreadsheetId,
  onOpenMasterConfig
}: SpettrosondaTouchScreenProps) {
  const [pulseActive, setPulseActive] = useState(false);

  const handlePulse = () => {
    pokelarAudio.playScanningBeep();
    setPulseActive(true);
    setTimeout(() => setPulseActive(false), 800);
  };

  return (
    <div className="space-y-3 text-left">
      {/* Top Header Bar */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-full bg-purple-600/20 border border-purple-500/40 flex items-center justify-center text-purple-400">
            <Ghost className="w-3.5 h-3.5" />
          </div>
          <div>
            <span className="text-xs font-bold text-slate-100 uppercase tracking-wider">Spettrosonda</span>
            <span className="text-[10px] text-purple-400 font-mono ml-2">Rilevatore Spettro-Paranormale</span>
          </div>
        </div>

        <button
          onClick={() => {
            pokelarAudio.playClick();
            onBack();
          }}
          className="p-1 rounded bg-slate-900 hover:bg-slate-850 text-slate-400 hover:text-slate-200 border border-slate-800 text-[10px] flex items-center gap-1 font-mono transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3 h-3" />
          <span>Indietro</span>
        </button>
      </div>

      {/* Master Admin Sheet Live Response */}
      <MasterResponseCard
        moduleId="SPETTROSONDA"
        accentColor="purple"
        accessToken={accessToken}
        masterSpreadsheetId={masterSpreadsheetId}
        spreadsheetId={spreadsheetId}
        onOpenMasterConfig={onOpenMasterConfig}
      />

      {/* Main Paranormal HUD */}
      <div className="p-3 bg-slate-950 rounded-xl border border-purple-500/40 font-mono text-xs space-y-2.5 relative overflow-hidden shadow-[0_0_25px_rgba(168,85,247,0.15)]">
        {/* Glow ambient background effect */}
        <div className="absolute top-0 right-0 w-32 h-32 bg-purple-600/10 rounded-full blur-2xl pointer-events-none" />

        <div className="flex items-center justify-between border-b border-slate-800 pb-1.5 relative z-10">
          <span className="text-purple-400 font-bold flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-purple-400 animate-pulse" />
            FREQUENZE ECTOPLASMICHE
          </span>
          <span className="text-[9px] px-1.5 py-0.5 rounded bg-purple-950 text-purple-300 border border-purple-500/40 font-bold animate-pulse">
            ATTIVITÀ RILEVATA
          </span>
        </div>

        {/* Spectral Oscilloscope Animation Box */}
        <div className="relative w-full h-24 bg-slate-900 rounded-lg border border-purple-500/30 overflow-hidden flex items-center justify-center p-2">
          {/* Animated wave lines */}
          <div className="w-full flex items-center justify-between gap-1 opacity-80">
            {[40, 65, 25, 90, 45, 80, 100, 30, 70, 50, 85, 35, 95, 60, 20, 75, 45, 90].map((h, i) => (
              <div
                key={i}
                style={{ height: `${h}%` }}
                className={`w-1.5 rounded-full transition-all duration-300 ${
                  pulseActive ? 'bg-purple-300 shadow-[0_0_8px_#c084fc]' : 'bg-purple-500/70'
                }`}
              />
            ))}
          </div>

          <div className="absolute bottom-1 right-2 text-[8px] text-purple-300 font-mono">
            RISONANZA: 14.28 kHz
          </div>
        </div>

        {/* Spectral Telemetry Parameters */}
        <div className="grid grid-cols-2 gap-2 text-[10px]">
          <div className="p-2 bg-slate-900 rounded border border-slate-850">
            <span className="text-slate-400 block">Densità Ectoplasma:</span>
            <span className="text-purple-300 font-bold text-xs">5.6 μE/m³ (Anomalo)</span>
          </div>
          <div className="p-2 bg-slate-900 rounded border border-slate-850">
            <span className="text-slate-400 block">Firma Energetica:</span>
            <span className="text-rose-300 font-bold text-xs">Spettro / Veleno</span>
          </div>
          <div className="p-2 bg-slate-900 rounded border border-slate-850">
            <span className="text-slate-400 block">Distanza Stimata:</span>
            <span className="text-amber-300 font-bold text-xs">~14 metri (Alle spalle)</span>
          </div>
          <div className="p-2 bg-slate-900 rounded border border-slate-850">
            <span className="text-slate-400 block">Polarità Eterica:</span>
            <span className="text-cyan-300 font-bold text-xs">Negativa / Fluttuante</span>
          </div>
        </div>

        {/* Warning notification */}
        <div className="p-2 bg-purple-950/40 rounded border border-purple-500/30 text-[10px] text-purple-200">
          👻 <strong>Avviso Silph Paranormale:</strong> Presenza spettrale invisibile a occhio nudo nelle vicinanze. Il modulo permette di interagire e tracciare entità incorporee.
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex gap-2">
        <button
          onClick={handlePulse}
          className="w-full py-2.5 bg-purple-700 hover:bg-purple-600 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-md transition-all active:scale-95 cursor-pointer"
        >
          <Waves className="w-3.5 h-3.5" />
          <span>EMETTI IMPULSO SPETTRALE (ECO RADAR)</span>
        </button>
      </div>
    </div>
  );
}
