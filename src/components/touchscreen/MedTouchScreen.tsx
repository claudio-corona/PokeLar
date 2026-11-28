import { useState } from 'react';
import { 
  HeartPulse, 
  Activity, 
  Dices, 
  ShieldAlert, 
  CheckCircle2, 
  Thermometer, 
  Droplets,
  AlertCircle,
  ArrowLeft
} from 'lucide-react';
import { pokelarAudio } from '../../utils/audio';
import { MasterResponseCard } from './MasterResponseCard';

interface MedTouchScreenProps {
  onLaunchTest?: (moduleId: string) => void;
  onLaunchCustomDice?: (actionName: string, diceCount: number, moduleId?: string) => void;
  onBack: () => void;
  accessToken?: string | null;
  masterSpreadsheetId?: string | null;
  spreadsheetId?: string | null;
  onOpenMasterConfig?: () => void;
}

export function MedTouchScreen({
  onBack,
  accessToken,
  masterSpreadsheetId,
  spreadsheetId,
  onOpenMasterConfig
}: MedTouchScreenProps) {
  const [selectedStatus, setSelectedStatus] = useState<'healthy' | 'poison' | 'paralysis' | 'burn'>('healthy');

  return (
    <div className="space-y-3 text-left">
      {/* Top Header Bar */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-full bg-red-600/20 border border-red-500/40 flex items-center justify-center text-red-400">
            <HeartPulse className="w-3.5 h-3.5" />
          </div>
          <div>
            <span className="text-xs font-bold text-slate-100 uppercase tracking-wider">Modulo MED</span>
            <span className="text-[10px] text-red-400 font-mono ml-2">Monitoraggio Vitale & Supporto Medico</span>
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
        moduleId="MED"
        accentColor="rose"
        accessToken={accessToken}
        masterSpreadsheetId={masterSpreadsheetId}
        spreadsheetId={spreadsheetId}
        onOpenMasterConfig={onOpenMasterConfig}
      />

      {/* Main Medical HUD */}
      <div className="p-3 bg-slate-950 rounded-xl border border-red-500/30 font-mono text-xs space-y-2.5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
          <span className="text-red-400 font-bold flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-red-400" />
            TELEMETRIA CLINICA IN TEMPO REALE
          </span>
          <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/30 font-bold">
            STATO: STABILE
          </span>
        </div>

        {/* Vital Parameters Grid */}
        <div className="grid grid-cols-2 gap-2 text-[10px]">
          <div className="p-2 bg-slate-900 rounded border border-slate-850">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Frequenza Cardiaca:</span>
              <span className="text-emerald-400 font-bold text-xs">74 bpm</span>
            </div>
            <div className="text-[9px] text-slate-500 mt-0.5">Ritmo sinusale regolare</div>
          </div>

          <div className="p-2 bg-slate-900 rounded border border-slate-850">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Saturazione O₂:</span>
              <span className="text-cyan-300 font-bold text-xs">98% (SpO2)</span>
            </div>
            <div className="text-[9px] text-slate-500 mt-0.5">Ossigenazione ottimale</div>
          </div>

          <div className="p-2 bg-slate-900 rounded border border-slate-850">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Pressione Arteriosa:</span>
              <span className="text-slate-200 font-bold text-xs">120/80 mmHg</span>
            </div>
            <div className="text-[9px] text-slate-500 mt-0.5">Normotensione</div>
          </div>

          <div className="p-2 bg-slate-900 rounded border border-slate-850">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Temperatura Corporea:</span>
              <span className="text-amber-300 font-bold text-xs">36.7 °C</span>
            </div>
            <div className="text-[9px] text-slate-500 mt-0.5">Nessuno stato febbrile</div>
          </div>
        </div>

        {/* Status conditions triage & emergency protocols */}
        <div className="space-y-1.5 pt-1">
          <div className="text-[10px] text-slate-400 uppercase font-bold">
            Prontuario Trattamenti d'Urgenza Silph:
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            {[
              { id: 'poison', label: 'Avvelenamento', cure: 'Antidoto Silph entro 15 min per bloccare degradazione PS.' },
              { id: 'paralysis', label: 'Paralisi', cure: 'Antiparalisi o massaggio decontratturante. Velocità dimezzata.' },
              { id: 'burn', label: 'Scottatura', cure: 'Unguento Scottatura e reidratazione immediata. Dimezza attacco fisico.' },
              { id: 'healthy', label: 'Stanchezza / PS', cure: 'Riposo in Poké Ball, Pozione Silph o Baccacedro.' }
            ].map((st) => (
              <div
                key={st.id}
                onClick={() => {
                  pokelarAudio.playClick();
                  setSelectedStatus(st.id as any);
                }}
                className={`p-2 rounded cursor-pointer border transition-all ${
                  selectedStatus === st.id
                    ? 'bg-red-950/80 text-red-200 border-red-500/50 font-semibold shadow-sm'
                    : 'bg-slate-900 text-slate-400 border-slate-850 hover:text-slate-300'
                }`}
              >
                <div className="font-bold text-[10px] text-slate-200 mb-0.5">{st.label}</div>
                <div className="text-[9px] text-slate-400 leading-tight">{st.cure}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
