import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  Flashlight,
  Grid3X3,
  Layers,
  MapPin,
  RotateCcw,
  Sun,
} from 'lucide-react';
import { Engine3DStateSnapshot, MapEngine3D, PokemonLoadStatus } from '../vtt/engine3d';
import { BIOME_META, TimeOfDay, ViewMode, ViewRole, VttMapDocument } from '../vtt/schema';
import { getEnvironment } from '../vtt/livingWorld';

interface Viewport3DProps {
  map: VttMapDocument;
  viewMode: ViewMode;
  viewRole: ViewRole;
  showGrid: boolean;
  customGlbUrls: Record<number, string>;
  onToggleGrid: () => void;
  onUpdateAtmosphere: (patch: Partial<VttMapDocument['atmosphere']>) => void;
  onSaveSpawnFromPose: (cellX: number, cellY: number, yaw: number) => void;
  onSwitchView: (mode: ViewMode) => void;
}

const TIME_LABELS: Array<{ id: TimeOfDay; label: string }> = [
  { id: TimeOfDay.DAY, label: 'Giorno' },
  { id: TimeOfDay.DUSK, label: 'Tramonto' },
  { id: TimeOfDay.NIGHT, label: 'Notte' },
  { id: TimeOfDay.UNDERGROUND, label: 'Ipogeo' },
];

export const Viewport3D: React.FC<Viewport3DProps> = ({
  map,
  viewMode,
  viewRole,
  showGrid,
  customGlbUrls,
  onToggleGrid,
  onUpdateAtmosphere,
  onSaveSpawnFromPose,
  onSwitchView,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<MapEngine3D | null>(null);
  const syncedGlbRef = useRef<Record<number, string>>({});
  const [dockOpen, setDockOpen] = useState(true);
  const [headlampOn, setHeadlampOn] = useState(true);
  const [orbitCeilingOn, setOrbitCeilingOn] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [spawnSavedHint, setSpawnSavedHint] = useState(false);
  const [glbStatus, setGlbStatus] = useState<PokemonLoadStatus>({ loading: 0, total: 0 });
  const [insidePose, setInsidePose] = useState<Engine3DStateSnapshot>({
    cellX: Number(map.spawn.x.toFixed(1)),
    cellY: Number(map.spawn.y.toFixed(1)),
    yaw: Number(map.spawn.yaw.toFixed(2)),
    elevation: 0,
  });

  // Inizializzazione unica del motore WebGL
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const engine = new MapEngine3D(mount, {
      onInsideMove: (pose) => setInsidePose(pose),
      onWebGLContextLost: () => setContextLost(true),
      onPokemonLoadStatus: (status) => setGlbStatus(status),
    });
    engineRef.current = engine;
    syncedGlbRef.current = {};
    return () => {
      engine.dispose();
      engineRef.current = null;
      syncedGlbRef.current = {};
    };
  }, []);

  // Aggiorna mappa quando cambia documento
  useEffect(() => {
    engineRef.current?.setMap(map);
  }, [map]);

  // Aggiorna modalità camera
  useEffect(() => {
    engineRef.current?.setViewMode(viewMode);
  }, [viewMode]);

  // Aggiorna ruolo Master / Giocatore
  useEffect(() => {
    engineRef.current?.setViewRole(viewRole);
  }, [viewRole]);

  // Aggiorna reticolo
  useEffect(() => {
    engineRef.current?.setShowGrid(showGrid);
  }, [showGrid]);

  // Sincronizza eventuali modelli .glb/.gltf personalizzati caricati dall'utente
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const prev = syncedGlbRef.current;

    for (const [dexKey, url] of Object.entries(customGlbUrls)) {
      const dexId = Number(dexKey);
      if (prev[dexId] !== url) {
        void engine.loadCustomPokemonGlb(dexId, url);
      }
    }
    for (const dexKey of Object.keys(prev)) {
      const dexId = Number(dexKey);
      if (!customGlbUrls[dexId]) {
        engine.removeCustomPokemonGlb(dexId);
      }
    }
    syncedGlbRef.current = { ...customGlbUrls };
  }, [customGlbUrls]);

  // Scorciatoie tastiera 3D (H nascondi comandi, L torcia)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.code === 'KeyH') {
        setDockOpen((prev) => !prev);
      } else if (e.code === 'KeyL' && viewMode === ViewMode.INSIDE_3D) {
        setHeadlampOn((prev) => {
          const next = !prev;
          engineRef.current?.setHeadlamp(next);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewMode]);

  const isIndoor = BIOME_META[map.biome].isIndoor;

  const handleToggleHeadlamp = () => {
    const next = !headlampOn;
    setHeadlampOn(next);
    engineRef.current?.setHeadlamp(next);
  };

  const handleSaveSpawnHere = () => {
    const pose = engineRef.current?.getCurrentInsidePose();
    if (!pose) return;
    onSaveSpawnFromPose(pose.cellX, pose.cellY, pose.yaw);
    setSpawnSavedHint(true);
    window.setTimeout(() => setSpawnSavedHint(false), 1800);
  };

  const handleSnapshot = () => {
    if (!engineRef.current) return;
    const url = engineRef.current.captureSnapshotDataUrl();
    const link = document.createElement('a');
    link.href = url;
    link.download = `${map.name.toLowerCase().replace(/\s+/g, '-')}-3d.png`;
    link.click();
  };

  const compassDeg = Math.round(((-insidePose.yaw * 180) / Math.PI + 360) % 360);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0e1217]">
      {/* Contenitore isolato WebGL senza overlay figli */}
      <div ref={mountRef} className="h-full w-full" />

      {contextLost && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#0f1216] p-6 text-center">
          <p className="font-display text-lg font-semibold text-white">Contesto grafico interrotto</p>
          <p className="mt-1 max-w-md text-sm text-[#9aa7b6]">
            Il browser ha sospeso WebGL. Torna alla vista 2D o ricarica la vista 3D.
          </p>
          <button
            type="button"
            onClick={() => onSwitchView(ViewMode.PLAN_2D)}
            className="mt-4 rounded-md bg-[#d97706] px-4 py-2 text-sm font-medium text-white hover:bg-[#ea8814]"
          >
            Torna al 2D
          </button>
        </div>
      )}

      {/* Etichetta minimale in alto a sinistra — nessun pannello sui lati */}
      <div className="pointer-events-none absolute left-4 top-4 z-10 flex items-center gap-2 rounded-md border border-[#2c3542] bg-[#14181ee8] px-3 py-1.5 text-xs text-[#d6dee7]">
        <span className="font-medium text-white">
          {viewMode === ViewMode.INSIDE_3D ? 'Visuale interna (VTT)' : 'Vista orbita 3D'}
        </span>
        <span aria-hidden="true" className="text-[#4a5565]">·</span>
        <span className="font-mono text-[#9aa7b6] tabular-nums">
          {viewMode === ViewMode.INSIDE_3D
            ? `Cella ${insidePose.cellX}, ${insidePose.cellY} · ${compassDeg}°`
            : `${map.props.length} oggetti · ${(map.pokemon ?? []).length} Pokémon · ${map.lights.length} luci`}
        </span>
        {glbStatus.loading > 0 && (
          <>
            <span aria-hidden="true" className="text-[#4a5565]">·</span>
            <span className="font-mono text-amber-300 tabular-nums">
              GLB {glbStatus.total - glbStatus.loading}/{glbStatus.total}
            </span>
          </>
        )}
        {getEnvironment(map).blackout && (
          <>
            <span aria-hidden="true" className="text-[#4a5565]">·</span>
            <span className="font-semibold text-red-300">BLACKOUT</span>
          </>
        )}
        {viewRole === 'player' && getEnvironment(map).movementMode === 'locked' && (
          <>
            <span aria-hidden="true" className="text-[#4a5565]">·</span>
            <span className="text-amber-300">Movimento bloccato</span>
          </>
        )}
      </div>

      {/* Mirino centrale discreto solo in visuale interna */}
      {viewMode === ViewMode.INSIDE_3D && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <div className="h-1.5 w-1.5 rounded-full bg-white/55 ring-1 ring-black/40" />
        </div>
      )}

      {/* Dock inferiore collassabile (zero backdrop-filter sopra WebGL) */}
      <div
        className={`absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center transition-transform duration-200 ${
          dockOpen ? 'translate-y-0' : 'translate-y-[calc(100%-30px)]'
        }`}
        style={{ maxWidth: 'min(960px, 94vw)' }}
      >
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="mb-1 flex items-center gap-1.5 rounded-t-md border border-b-0 border-[#2c3542] bg-[#14181ef0] px-3 py-1 text-xs font-medium text-[#b9c5d3] transition-colors hover:text-white whitespace-nowrap"
          title="Mostra/nascondi comandi (H)"
        >
          {dockOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          <span>{dockOpen ? 'Nascondi comandi' : 'Mostra comandi'}</span>
        </button>

        <div className="flex flex-wrap items-center justify-center gap-2 rounded-lg border border-[#2c3542] bg-[#14181ef2] px-3 py-2 shadow-2xl">
          {/* Switch interno 3D Orbita / Dentro la mappa */}
          <div className="flex items-center gap-0.5 rounded-md bg-[#0f1216] p-0.5">
            <button
              type="button"
              onClick={() => onSwitchView(ViewMode.ORBIT_3D)}
              className={`flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === ViewMode.ORBIT_3D
                  ? 'bg-[#d97706] text-white'
                  : 'text-[#9aa7b6] hover:text-white'
              }`}
            >
              <Compass className="h-3.5 w-3.5" />
              Orbita
            </button>
            <button
              type="button"
              onClick={() => onSwitchView(ViewMode.INSIDE_3D)}
              className={`flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === ViewMode.INSIDE_3D
                  ? 'bg-[#d97706] text-white'
                  : 'text-[#9aa7b6] hover:text-white'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              Dentro
            </button>
          </div>

          <span className="h-5 w-px bg-[#2c3542]" aria-hidden="true" />

          {/* Atmosfera / Luce ambientale */}
          <div className="flex items-center gap-1">
            <Sun className="h-3.5 w-3.5 text-[#9aa7b6]" />
            {TIME_LABELS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onUpdateAtmosphere({ timeOfDay: t.id })}
                className={`rounded px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  map.atmosphere.timeOfDay === t.id
                    ? 'bg-[#283240] text-amber-300'
                    : 'text-[#9aa7b6] hover:bg-[#1e242c] hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <span className="h-5 w-px bg-[#2c3542]" aria-hidden="true" />

          {/* Opzioni scena */}
          <button
            type="button"
            onClick={onToggleGrid}
            className={`flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              showGrid ? 'bg-[#283240] text-white' : 'text-[#9aa7b6] hover:text-white'
            }`}
          >
            <Grid3X3 className="h-3.5 w-3.5" />
            Griglia
          </button>

          {isIndoor && (
            <button
              type="button"
              onClick={() => {
                if (viewMode === ViewMode.ORBIT_3D) {
                  const next = !orbitCeilingOn;
                  setOrbitCeilingOn(next);
                  engineRef.current?.setCeilingVisible(next);
                } else {
                  const next = !map.atmosphere.ceilingVisible;
                  onUpdateAtmosphere({ ceilingVisible: next });
                  engineRef.current?.setCeilingVisible(next);
                }
              }}
              className={`flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                (viewMode === ViewMode.ORBIT_3D ? orbitCeilingOn : map.atmosphere.ceilingVisible)
                  ? 'bg-[#283240] text-white'
                  : 'text-[#9aa7b6] hover:text-white'
              }`}
              title="Mostra o taglia il soffitto"
            >
              <Layers className="h-3.5 w-3.5" />
              Soffitto
            </button>
          )}

          {viewMode === ViewMode.INSIDE_3D ? (
            <>
              <button
                type="button"
                onClick={handleToggleHeadlamp}
                className={`flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  headlampOn ? 'bg-amber-600/30 text-amber-200' : 'text-[#9aa7b6] hover:text-white'
                }`}
                title="Attiva/disattiva torcia (L)"
              >
                <Flashlight className="h-3.5 w-3.5" />
                Torcia
              </button>
              <button
                type="button"
                onClick={handleSaveSpawnHere}
                className="flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium text-[#d6dee7] transition-colors hover:bg-[#232b36] hover:text-white whitespace-nowrap"
                title="Aggiorna il punto di accesso nella planimetria 2D"
              >
                <MapPin className="h-3.5 w-3.5" />
                {spawnSavedHint ? 'Salvato' : 'Fissa spawn'}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => engineRef.current?.resetOrbitCamera()}
              className="flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium text-[#d6dee7] transition-colors hover:bg-[#232b36] hover:text-white whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reimposta
            </button>
          )}

          <button
            type="button"
            onClick={handleSnapshot}
            className="flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium text-[#d6dee7] transition-colors hover:bg-[#232b36] hover:text-white whitespace-nowrap"
            title="Salva immagine PNG"
          >
            <Camera className="h-3.5 w-3.5" />
            Foto
          </button>
        </div>

        {viewMode === ViewMode.INSIDE_3D && dockOpen && (
          <p className="mt-1.5 text-center text-[11px] text-[#9aa7b6]">
            Trascina per guardarti attorno · WASD o frecce per camminare · Shift corri · L torcia · Q/E ruota
          </p>
        )}
      </div>
    </div>
  );
};
