import {DeviceHeaderButton} from '../DeviceHeader';
import type {BoundCampaignClient} from '../../services/campaignSession';
import {PlayerLocationWorkspace} from '../locations/react/PlayerLocationWorkspace';
import { useState } from 'react';
import {
  Footprints,
  Scan,
  ArrowLeft
} from 'lucide-react';
import { pokelarAudio } from '../../utils/audio';
import { MasterResponseCard } from './MasterResponseCard';

interface ScanTraceTouchScreenProps {
  campaignClient?:BoundCampaignClient;
  hasScan: boolean;
  hasTrace: boolean;
  onLaunchTest?: (moduleId: string) => void;
  onLaunchCustomDice?: (actionName: string, diceCount: number, moduleId?: string) => void;
  onBack: () => void;
}

export function ScanTraceTouchScreen({
  campaignClient,
  hasScan,
  hasTrace,
  onBack
}: ScanTraceTouchScreenProps) {
  const initialTab = hasScan ? 'scan' : 'trace';
  const [activeTab, setActiveTab] = useState<'scan' | 'trace'>(initialTab);

  return (
    <div className="space-y-3 text-left">
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg bg-emerald-950 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
            {activeTab === 'scan' ? <Scan className="w-3.5 h-3.5" /> : <Footprints className="w-3.5 h-3.5" />}
          </div>
          <div>
            <span className="text-xs font-bold text-slate-100 uppercase tracking-wider">
              {activeTab === 'scan' ? 'Modulo SCAN' : 'Modulo TRACE'}
            </span>
            <span className="text-[10px] text-emerald-400 font-mono ml-2">
              {activeTab === 'scan' ? 'Spettrometria Ambientale' : 'Ricostruzione Forense'}
            </span>
          </div>
        </div>

        <DeviceHeaderButton kind="back"
          onClick={() => {
            pokelarAudio.playClick();
            onBack();
          }}
          className="p-1 rounded bg-slate-900 hover:bg-slate-850 text-slate-400 hover:text-slate-200 border border-slate-800 text-[10px] flex items-center gap-1 font-mono transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3 h-3" />
          <span>Indietro</span>
        </DeviceHeaderButton>
      </div>

      <div className="flex items-center gap-2 p-1 bg-slate-900 rounded-lg border border-slate-800 text-xs">
        {hasScan && (
          <button
            onClick={() => {
              pokelarAudio.playClick();
              setActiveTab('scan');
            }}
            className={`flex-1 py-1.5 px-3 rounded-md font-medium text-center flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'scan'
                ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-500/40 shadow-sm'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-850'
            }`}
          >
            <Scan className="w-3.5 h-3.5 text-emerald-400" />
            <span>Spettrometria (SCAN)</span>
          </button>
        )}

        {hasTrace && (
          <button
            onClick={() => {
              pokelarAudio.playClick();
              setActiveTab('trace');
            }}
            className={`flex-1 py-1.5 px-3 rounded-md font-medium text-center flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'trace'
                ? 'bg-amber-950/80 text-amber-300 border border-amber-500/40 shadow-sm'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-850'
            }`}
          >
            <Footprints className="w-3.5 h-3.5 text-amber-400" />
            <span>Analisi Tracce (TRACE)</span>
          </button>
        )}
      </div>

      {activeTab === 'scan' && hasScan && (
        <div className="space-y-3">
          <MasterResponseCard moduleId="SCAN" accentColor="emerald" />
          {campaignClient&&<PlayerLocationWorkspace client={campaignClient} module="SCAN"/>}
        </div>
      )}

      {activeTab === 'trace' && hasTrace && (
        <div className="space-y-3">
          <MasterResponseCard moduleId="TRACE" accentColor="amber" />
          {campaignClient&&<PlayerLocationWorkspace client={campaignClient} module="TRACE"/>}
        </div>
      )}
    </div>
  );
}
