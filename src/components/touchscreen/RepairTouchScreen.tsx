import { useState } from 'react';
import { 
  Wrench, 
  Cpu, 
  AlertTriangle, 
  CheckCircle2, 
  Dices, 
  Layers, 
  Zap, 
  Sliders,
  ArrowLeft
} from 'lucide-react';
import { pokelarAudio } from '../../utils/audio';
import { MasterResponseCard } from './MasterResponseCard';

interface RepairTouchScreenProps {
  onLaunchTest?: (moduleId: string) => void;
  onLaunchCustomDice?: (actionName: string, diceCount: number, moduleId?: string) => void;
  onBack: () => void;
  accessToken?: string | null;
  masterSpreadsheetId?: string | null;
  spreadsheetId?: string | null;
  onOpenMasterConfig?: () => void;
}

export function RepairTouchScreen({
  onBack,
  accessToken,
  masterSpreadsheetId,
  spreadsheetId,
  onOpenMasterConfig
}: RepairTouchScreenProps) {
  const [activeStep, setActiveStep] = useState<number>(1);

  return (
    <div className="space-y-3 text-left">
      {/* Top Header Bar */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-full bg-orange-600/20 border border-orange-500/40 flex items-center justify-center text-orange-400">
            <Wrench className="w-3.5 h-3.5" />
          </div>
          <div>
            <span className="text-xs font-bold text-slate-100 uppercase tracking-wider">Modulo REPAIR</span>
            <span className="text-[10px] text-orange-400 font-mono ml-2">Diagnostica HW & Assistenza Riparazioni</span>
          </div>
        </div>

        <button
          onClick={() => {
            pokelarAudio.playClick();
            onBack();
          }}
          className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 text-[10px] flex items-center gap-1 font-mono transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3 h-3" />
          <span>Indietro</span>
        </button>
      </div>

      {/* Master Admin Sheet Live Response */}
      <MasterResponseCard
        moduleId="REPAIR"
        accentColor="orange"
        accessToken={accessToken}
        masterSpreadsheetId={masterSpreadsheetId}
        spreadsheetId={spreadsheetId}
        onOpenMasterConfig={onOpenMasterConfig}
      />

      {/* Main Diagnostic HUD */}
      <div className="p-3 bg-slate-950 rounded-xl border border-orange-500/30 font-mono text-xs space-y-2.5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
          <span className="text-orange-400 font-bold flex items-center gap-1.5">
            <Cpu className="w-4 h-4 text-orange-400" />
            DIAGNOSTICA CIRCUITI HARDWARE
          </span>
          <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-500/30 animate-pulse font-bold">
            1 GUASTO RILEVATO
          </span>
        </div>

        {/* Component Health Grid */}
        <div className="grid grid-cols-2 gap-2 text-[10px]">
          <div className="p-2 bg-slate-900 rounded border border-slate-850">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Scheda PokéLar:</span>
              <span className="text-emerald-400 font-bold">OK (99.4%)</span>
            </div>
            <div className="text-[9px] text-slate-500 mt-0.5">Tensione bus 3.3V stabile</div>
          </div>

          <div className="p-2 bg-slate-900 rounded border border-slate-850">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Terminale Silph:</span>
              <span className="text-rose-400 font-bold">GUASTO</span>
            </div>
            <div className="text-[9px] text-slate-500 mt-0.5">Servomotore bloccato</div>
          </div>
        </div>

        {/* Fault details */}
        <div className="p-2.5 bg-rose-950/30 rounded-lg border border-rose-500/40 text-[10px] text-rose-200 space-y-1">
          <div className="font-bold flex items-center gap-1 text-rose-300">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
            Anomalia: Fusibile 20A fuso & Cortocircuito su servocomando
          </div>
          <div className="text-slate-300">
            Tensione misurata: 11.2V (Alimentatore ausiliario instabile). È necessario bypassare la linea danneggiata prima del riarmo.
          </div>
        </div>

        {/* Guided Step by Step Schematics */}
        <div className="space-y-1.5 pt-1">
          <div className="text-[10px] text-slate-400 uppercase font-bold">
            Procedura di Riparazione Guidata Silph:
          </div>
          <div className="space-y-1">
            {[
              { step: 1, title: 'Disconnettere la linea bus primaria di alimentazione' },
              { step: 2, title: 'Ponticellare il pin 3 con il pin 7 per escludere il solenoide' },
              { step: 3, title: 'Sostituire o ponticellare fusibile con conduttore a filo freddo' },
              { step: 4, title: 'Riavvio diagnostico e calibrazione finecorsa' }
            ].map((s) => (
              <div
                key={s.step}
                onClick={() => {
                  pokelarAudio.playClick();
                  setActiveStep(s.step);
                }}
                className={`p-1.5 rounded cursor-pointer flex items-center justify-between text-[10px] border transition-all ${
                  activeStep === s.step
                    ? 'bg-orange-950/80 text-orange-200 border-orange-500/40 font-semibold'
                    : 'bg-slate-900 text-slate-400 border-slate-850 hover:text-slate-200'
                }`}
              >
                <span>{s.step}. {s.title}</span>
                {activeStep === s.step && <CheckCircle2 className="w-3 h-3 text-orange-400 shrink-0 ml-1" />}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
