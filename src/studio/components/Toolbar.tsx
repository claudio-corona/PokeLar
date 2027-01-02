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
      {/* Header principale 3 zone pulite */}
      <header className="flex h-12 items-center justify-between gap-8 border-b border-[#28303b] bg-[#13171c] px-4">
        {/* Zona 1: wordmark puro su singola riga */}
        <span className="font-display text-base font-semibold tracking-tight text-[#f1f5f9] whitespace-nowrap shrink-0">
          Map Studio
        </span>

        {/* Zona 2: biomi / tipologie di planimetria */}
        <nav aria-label="Ambienti" className="hidden md:flex items-center gap-6 text-sm font-medium">
          {BIOME_ORDER.map((b) => {
            const active = biome === b;
            return (
              <button
                key={b}
                type="button"
                onClick={() => onSelectBiome(b)}
                className={`relative py-3 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-[#f8fafc]'
                    : 'text-[#8c99a8] hover:text-[#e2e8f0]'
                }`}
              >
                {BIOME_META[b].shortLabel}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#d97706]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zona 3: Export VTT */}
        <div className="flex items-center gap-2 shrink-0">

          <button
            type="button"
            onClick={onOpenVttModal}
            className="rounded-md bg-[#d97706] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#ea8814] whitespace-nowrap shrink-0"
          >
            Esporta VTT
          </button>
        </div>
      </header>

      {/* Barra operativa del workspace */}
      <div className="flex h-11 items-center justify-between gap-4 border-b border-[#28303b] bg-[#161a20] px-4">
        <div className="flex min-w-0 items-center gap-3">
          <input
            type="text"
            value={mapName}
            onChange={(e) => onRename(e.target.value)}
            aria-label="Nome mappa"
            className="w-44 rounded border border-transparent bg-transparent px-1.5 py-1 text-sm font-medium text-[#e8edf2] transition-colors hover:border-[#2c3542] focus:border-[#d97706] focus:bg-[#101419] focus:outline-none sm:w-56"
          />

          <span className="hidden h-4 w-px bg-[#28303b] sm:block" aria-hidden="true" />

          {/* Selettore bioma compatto su schermi piccoli */}
          <select
            aria-label="Seleziona ambiente"
            value={biome}
            onChange={(e) => onSelectBiome(e.target.value as BiomeType)}
            className="rounded border border-[#2c3542] bg-[#101419] px-2 py-1 text-xs text-[#d6dee7] focus:border-[#d97706] focus:outline-none md:hidden"
          >
            {BIOME_ORDER.map((b) => (
              <option key={b} value={b}>
                {BIOME_META[b].shortLabel}
              </option>
            ))}
          </select>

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
              onClick={onRegenerate}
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
