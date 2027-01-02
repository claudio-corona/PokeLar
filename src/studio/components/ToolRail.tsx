import React from 'react';
import {
  BrickWall,
  Eraser,
  Flame,
  Footprints,
  Hand,
  Lightbulb,
  Mountain,
  MousePointer2,
  Navigation,
  Paintbrush,
  Trees,
} from 'lucide-react';
import { EditorTool } from '../vtt/schema';

interface ToolRailProps {
  activeTool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
}

const TOOLS: Array<{ id: EditorTool; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: EditorTool.SELECT, label: 'Seleziona', icon: MousePointer2 },
  { id: EditorTool.PAN, label: 'Sposta vista', icon: Hand },
  { id: EditorTool.TERRAIN, label: 'Terreno', icon: Paintbrush },
  { id: EditorTool.WALL, label: 'Pareti', icon: BrickWall },
  { id: EditorTool.ELEVATION, label: 'Rilievo', icon: Mountain },
  { id: EditorTool.PROP, label: 'Oggetti', icon: Trees },
  { id: EditorTool.POKEMON, label: 'Pokémon (Pokédex completo)', icon: Footprints },

  { id: EditorTool.LIGHT, label: 'Luci', icon: Lightbulb },
  { id: EditorTool.SPAWN, label: 'Punto vista', icon: Navigation },
  { id: EditorTool.ERASE, label: 'Gomma', icon: Eraser },
];

export const ToolRail: React.FC<ToolRailProps> = ({ activeTool, onSelectTool }) => {
  return (
    <aside
      aria-label="Strumenti editor 2D"
      className="flex w-14 shrink-0 flex-col items-center gap-1 border-r border-[#28303b] bg-[#161a20] py-3"
    >
      {TOOLS.map((tool) => {
        const Icon = tool.icon;
        const active = activeTool === tool.id;
        return (
          <button
            key={tool.id}
            type="button"
            onClick={() => onSelectTool(tool.id)}
            title={tool.label}
            aria-label={tool.label}
            className={`group relative flex h-10 w-10 items-center justify-center rounded-md transition-colors ${
              active
                ? 'bg-[#d97706] text-white'
                : 'text-[#8c99a8] hover:bg-[#222933] hover:text-[#f1f5f9]'
            }`}
          >
            <Icon className="h-4 w-4" />
          </button>
        );
      })}
    </aside>
  );
};
