import React from 'react';
import {
  Box,
  Compass,
  Dices,
  Eye,
  Map,
  Redo2,
  Shield,
  Undo2,
  User,
  Zap,
} from 'lucide-react';
import { BIOME_META, BiomeType, ViewMode, ViewRole } from '../vtt/schema';

interface ToolbarProps {
  mapName: string;
  biome: BiomeType;
  viewMode: ViewMode;
  viewRole: ViewRole;
  blackoutActive: boolean;
  canUndo: boolean;
  canRedo: boolean;

  onSelectBiome: (biome: BiomeType) => void;
  onSelectViewMode: (mode: ViewMode) => void;
  onSelectViewRole: (role: ViewRole) => void;
  onRename: (name: string) => void;
  onRegenerate: () => void;
  onUndo: () => void;
  onRedo: () => void;

  onOpenVttModal: () => void;
}

const BIOME_ORDER: BiomeType[] = [
  BiomeType.CAVE,
  BiomeType.STATION,
  BiomeType.MOUNTAIN,
  BiomeType.FOREST,
];

export const Toolbar: React.FC<ToolbarProps> = ({
  mapName,
  biome,
  viewMode,
  viewRole,
  blackoutActive,
  canUndo,
  canRedo,

  onSelectBiome,
  onSelectViewMode,
  onSelectViewRole,
  onRename,
  onRegenerate,
  onUndo,
  onRedo,

  onOpenVttModal,
}) => {
  return (
    <div className="shrink-0">
      {/* Barra operativa del workspace */}
      <div className="flex min-h-11 flex-wrap items-center gap-2 border-b border-[#28303b] bg-[#161a20] px-4">
        <select aria-label="Genera ambiente" className="max-w-40 rounded bg-slate-900 p-1 text-xs text-cyan-200" value=""
          onChange={e=>{if(e.target.value&&confirm('Generare una nuova mappa al posto di quella aperta?'))onSelectBiome(e.target.value as BiomeType)}}>
          <option value="">Genera ambiente…</option>
          {BIOME_ORDER.map(b=><option key={b} value={b}>{BIOME_META[b].shortLabel}</option>)}
        </select>
        <button type="button" onClick={onOpenVttModal} className="text-xs text-cyan-200">Esporta</button>
        <div className="flex min-w-0 items-center gap-3">
          <input
            type="text"
            value={mapName}
            onChange={(e) => onRename(e.target.value)}
            aria-label="Nome mappa"
            className="w-44 rounded border border-transparent bg-transparent px-1.5 py-1 text-sm font-medium text-[#e8edf2] transition-colors hover:border-[#2c3542] focus:border-[#d97706] focus:bg-[#101419] focus:outline-none sm:w-56"
          />

          <span className="hidden h-4 w-px bg-[#28303b] sm:block" aria-hidden="true" />



          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              className="rounded p-1.5 text-[#9aa7b6] transition-colors hover:bg-[#222933] hover:text-white disabled:opacity-35 disabled:hover:bg-transparent"
              title="Annulla (Ctrl+Z)"
              aria-label="Annulla"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              className="rounded p-1.5 text-[#9aa7b6] transition-colors hover:bg-[#222933] hover:text-white disabled:opacity-35 disabled:hover:bg-transparent"
              title="Ripeti (Ctrl+Y)"
              aria-label="Ripeti"
            >
              <Redo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={()=>{if(confirm('Rigenerare la mappa corrente?'))onRegenerate()}}
              className="ml-1 flex items-center gap-1.5 rounded border border-[#2c3542] bg-[#1c222b] px-2.5 py-1 text-xs font-medium text-[#d6dee7] transition-colors hover:border-[#3d4857] hover:text-white whitespace-nowrap shrink-0"
              title="Genera una nuova mappa casuale per questo ambiente"
            >
              <Dices className="h-3.5 w-3.5 text-amber-400" />
              <span className="hidden sm:inline">Rigenera</span>
            </button>
          </div>
        </div>

        {/* Switch Master / Giocatore (visibilità LOS & stato blackout) */}
        <div className="flex items-center gap-2 shrink-0">
          {blackoutActive && (
            <span className="hidden rounded border border-red-500/40 bg-red-500/15 px-2 py-0.5 font-mono text-[10px] font-medium text-red-200 lg:inline whitespace-nowrap">
              BLACKOUT
            </span>
          )}
          <div className="flex items-center gap-0.5 rounded-md border border-[#28303b] bg-[#0f1216] p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onSelectViewRole('master')}
              className={`flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                viewRole === 'master'
                  ? 'bg-[#283240] text-amber-200'
                  : 'text-[#8c99a8] hover:text-white'
              }`}
              title="Vista Master (vede tutta la mappa e la nebbia dei giocatori)"
            >
              <Shield className="h-3 w-3" />
              <span className="hidden sm:inline">Master</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectViewRole('player')}
              className={`flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                viewRole === 'player'
                  ? 'bg-[#283240] text-sky-200'
                  : 'text-[#8c99a8] hover:text-white'
              }`}
              title="Vista Giocatore (solo linea di vista e zone illuminate)"
            >
              <User className="h-3 w-3" />
              <span className="hidden sm:inline">Giocatore</span>
            </button>
          </div>
        </div>

        {/* Switch principale 2D ⇄ 3D Orbita ⇄ 3D Interna */}
        <div className="flex items-center gap-0.5 rounded-md border border-[#28303b] bg-[#0f1216] p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => onSelectViewMode(ViewMode.PLAN_2D)}
            className={`flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              viewMode === ViewMode.PLAN_2D
                ? 'bg-[#283240] text-white'
                : 'text-[#8c99a8] hover:text-white'
            }`}
            title="Editor planimetria 2D (1)"
          >
            <Map className="h-3.5 w-3.5" />
            <span>2D</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectViewMode(ViewMode.ORBIT_3D)}
            className={`flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              viewMode === ViewMode.ORBIT_3D
                ? 'bg-[#283240] text-white'
                : 'text-[#8c99a8] hover:text-white'
            }`}
            title="Visualizzazione diorama 3D (2)"
          >
            <Box className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">3D Orbita</span>
            <span className="sm:hidden">3D</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectViewMode(ViewMode.INSIDE_3D)}
            className={`flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              viewMode === ViewMode.INSIDE_3D
                ? 'bg-[#d97706] text-white'
                : 'text-[#8c99a8] hover:text-white'
            }`}
            title="Entra nella mappa in prima persona (3)"
          >
            {viewMode === ViewMode.INSIDE_3D ? (
              <Eye className="h-3.5 w-3.5" />
            ) : (
              <Compass className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">Dentro 3D</span>
            <span className="sm:hidden">VTT</span>
          </button>
        </div>
      </div>
    </div>
  );
};
