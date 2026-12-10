import {DeviceHeaderButton} from '../DeviceHeader';
import type {BoundCampaignClient} from '../../services/campaignSession';
import {PlayerLocationWorkspace} from '../locations/react/PlayerLocationWorkspace';
import {
  Wrench,
  ArrowLeft
} from 'lucide-react';
import { pokelarAudio } from '../../utils/audio';
import { MasterResponseCard } from './MasterResponseCard';

interface RepairTouchScreenProps {
  campaignClient?:BoundCampaignClient;
  onLaunchTest?: (moduleId: string) => void;
  onLaunchCustomDice?: (actionName: string, diceCount: number, moduleId?: string) => void;
  onBack: () => void;
}

export function RepairTouchScreen({ onBack,campaignClient }: RepairTouchScreenProps) {

  return (
    <div className="space-y-3 text-left">
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-full bg-orange-600/20 border border-orange-500/40 flex items-center justify-center text-orange-400">
            <Wrench className="w-3.5 h-3.5" />
          </div>
          <div>
            <span className="text-xs font-bold text-slate-100 uppercase tracking-wider">Modulo REPAIR</span>
            <span className="text-[10px] text-orange-400 font-mono ml-2">Diagnostica HW &amp; Assistenza Riparazioni</span>
          </div>
        </div>

        <DeviceHeaderButton kind="back"
          onClick={() => {
            pokelarAudio.playClick();
            onBack();
          }}
          className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 text-[10px] flex items-center gap-1 font-mono transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3 h-3" />
          <span>Indietro</span>
        </DeviceHeaderButton>
      </div>

      <MasterResponseCard moduleId="REPAIR" accentColor="orange" />

      {campaignClient?<PlayerLocationWorkspace client={campaignClient} module="REPAIR"/>:<p className="text-xs text-slate-400">Per una diagnosi contestuale seleziona un macchinario effettivamente presente in Luoghi.</p>}
    </div>
  );
}
