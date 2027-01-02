import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Layers,
  LightbulbOff,
  Loader2,
  Moon,
  Package,
  RotateCcw,
  Search,
  Siren,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  Zap,
} from 'lucide-react';
import {
  formatDexId,
  HUMAN_PLAYER_HEIGHT_M,
  POKEMON_MAP,
} from '../vtt/pokemonData';
import { getSpriteUrl, pokemonAssets } from '../vtt/pokemonAssets';
import { driveAssets } from '../vtt/driveAssets';
import {
  customMapAssets,
  SwitchSourceGame,
} from '../vtt/customMapAssets';
import {
  DRIVE_3D_ARCHIVES,

  DRIVE_3D_ITEMS,
  DRIVE_3D_SURFACE_MAP,
  DRIVE_3D_SURFACES,
  Drive3dCategory,
  Drive3dItem,
  Drive3dSurfaceItem,
} from '../vtt/drive3dCatalog';
import { getEnvironment, HAZARD_META, LIGHT_ROLE_META } from '../vtt/livingWorld';
import {
  BIOME_META,
  EditorTool,
  ElevationBrushMode,
  EnvironmentState,
  HazardType,
  LightRole,
  PROP_CATALOG,
  PROP_MAP,
  PropType,
  TERRAIN_CATALOG,
  TERRAIN_MAP,
  TerrainType,
  ViewRole,
  VttMapDocument,
  WALL_META,
  WallType,
} from '../vtt/schema';
import { SelectionTarget } from './Editor2D';

interface InspectorProps {
  map: VttMapDocument;
  activeTool: EditorTool;
  brushSize: number;
  activeTerrain: TerrainType;
  activeWall: WallType;
  activeProp: PropType;
  activeCustomPropAssetId: string | null;
  customAssetVersion: number;
  activePokemonDexId: number;
  activePokemonForm: string;
  activePokemonShiny: boolean;
  pokemonCatalogVersion: number;
  customGlbUrls: Record<number, string>;
  activeElevationMode: ElevationBrushMode;
  activeLightColor: string;
  activeLightRadius: number;
  activeZoneType: HazardType;
  viewRole: ViewRole;
  showGrid: boolean;
  showLights: boolean;
  showContours: boolean;
  showFog: boolean;
  selection: SelectionTarget;
  onBrushSizeChange: (size: number) => void;
  onTerrainChange: (t: TerrainType) => void;
  onWallChange: (w: WallType) => void;
  onPropChange: (p: PropType) => void;
  onCustomPropAssetChange: (assetId: string | null) => void;
  onPokemonDexChange: (dexId: number) => void;
  onPokemonFormChange: (form: string) => void;
  onPokemonShinyChange: (shiny: boolean) => void;
  onUploadCustomGlb: (dexId: number, file: File) => void;
  onClearCustomGlb: (dexId: number) => void;
  onElevationModeChange: (m: ElevationBrushMode) => void;
  onLightColorChange: (color: string) => void;
  onLightRadiusChange: (r: number) => void;
  onZoneTypeChange: (t: HazardType) => void;
  onToggleGrid: () => void;
  onToggleLights: () => void;
  onToggleContours: () => void;
  onToggleFog: () => void;
  onQuickEnvPatch: (patch: Partial<EnvironmentState>) => void;

  onMapChange: (updater: (prev: VttMapDocument) => VttMapDocument, recordUndo?: boolean) => void;
  onPushUndoSnapshot: () => void;
  onDeleteSelection: () => void;
  onDuplicateSelection: () => void;
  onEnterInsideView: () => void;
}

const LIGHT_SWATCHES = ['#fbbf24', '#f97316', '#38bdf8', '#2dd4bf', '#e0f2fe', '#f87171'];

const WALL_OPTIONS: WallType[] = [
  WallType.CAVE_ROCK,
  WallType.BULKHEAD,
  WallType.REINFORCED,
  WallType.CLIFF,
];

const ELEV_MODES: Array<{ id: ElevationBrushMode; label: string }> = [
  { id: 'raise', label: 'Alza' },
  { id: 'lower', label: 'Abbassa' },
  { id: 'smooth', label: 'Leviga' },
  { id: 'flatten', label: 'Piana' },
];

export const Inspector: React.FC<InspectorProps> = ({
  map,
  activeTool,
  brushSize,
  activeTerrain,
  activeWall,
  activeProp,
  activeCustomPropAssetId,
  customAssetVersion,
  activePokemonDexId,
  activePokemonForm,
  activePokemonShiny,
  pokemonCatalogVersion,
  customGlbUrls,
  activeElevationMode,
  activeLightColor,
  activeLightRadius,
  activeZoneType,
  viewRole,
  showGrid,
  showLights,
  showContours,
  showFog,
  selection,
  onBrushSizeChange,
  onTerrainChange,
  onWallChange,
  onPropChange,
  onCustomPropAssetChange,
  onPokemonDexChange,
  onPokemonFormChange,
  onPokemonShinyChange,
  onUploadCustomGlb,
  onClearCustomGlb,
  onElevationModeChange,
  onLightColorChange,
  onLightRadiusChange,
  onZoneTypeChange,
  onToggleGrid,
  onToggleLights,
  onToggleContours,
  onToggleFog,
  onQuickEnvPatch,

  onMapChange,
  onPushUndoSnapshot,
  onDeleteSelection,
  onDuplicateSelection,
  onEnterInsideView,
}) => {
  const [pokemonQuery, setPokemonQuery] = useState('');
  const [cryStatus, setCryStatus] = useState<'idle' | 'playing' | 'missing' | 'blocked'>('idle');
  const [assetImportBusy, setAssetImportBusy] = useState(false);
  const [assetImportError, setAssetImportError] = useState<string | null>(null);
  const [assetSourceGame, setAssetSourceGame] = useState<SwitchSourceGame>('letsgo');
  const [driveCategory, setDriveCategory] = useState<Drive3dCategory>('props');
  const [driveQuery, setDriveQuery] = useState('');
  const [surfaceQuery, setSurfaceQuery] = useState('');
  const [driveBusyId, setDriveBusyId] = useState<string | null>(null);
  const glbInputRef = useRef<HTMLInputElement>(null);
  const glbTargetDexRef = useRef<number>(activePokemonDexId);
  const mapAssetInputRef = useRef<HTMLInputElement>(null);
  const mapAssetIntentRef = useRef<
    { mode: 'standalone' } | { mode: 'override'; propType: PropType } | { mode: 'singleProp'; propId: string }
  >({ mode: 'standalone' });
  const surfaceInputRef = useRef<HTMLInputElement>(null);
  const surfaceIntentRef = useRef<
    { kind: 'floor'; terrain: TerrainType } | { kind: 'wall'; wall: WallType }
  >({ kind: 'floor', terrain: TerrainType.LAB_FLOOR });

  const selectedProp =
    selection?.kind === 'prop' ? map.props.find((p) => p.id === selection.id) ?? null : null;
  const selectedLight =
    selection?.kind === 'light' ? map.lights.find((l) => l.id === selection.id) ?? null : null;
  const selectedPokemon =
    selection?.kind === 'pokemon'
      ? (map.pokemon ?? []).find((pk) => pk.id === selection.id) ?? null
      : null;
  const selectedZone =
    selection?.kind === 'zone'
      ? (map.zones ?? []).find((z) => z.id === selection.id) ?? null
      : null;
  const env = getEnvironment(map);

  // Recupero lazy altezza/tipi ufficiali quando un Pokémon viene selezionato
  useEffect(() => {
    if (selectedPokemon) {
      void pokemonAssets.fetchSpeciesDetails(selectedPokemon.dexId);
    }
  }, [selectedPokemon?.dexId]);

  useEffect(() => {
    if (activeTool === EditorTool.POKEMON) {
      void pokemonAssets.fetchSpeciesDetails(activePokemonDexId);
    }
  }, [activeTool, activePokemonDexId]);

  useEffect(() => {
    setCryStatus('idle');
  }, [selectedPokemon?.id]);

  const allEntries = useMemo(() => pokemonAssets.getAllEntries(), [pokemonCatalogVersion]);
  const catalogState = pokemonAssets.getCatalogState();
  const activeEntry = pokemonAssets.getEntry(activePokemonDexId) ?? allEntries[0];
  const activeForms = useMemo(
    () => (activeEntry ? pokemonAssets.getFormsForDexId(activeEntry.dexId) : []),
    [activeEntry, pokemonCatalogVersion]
  );

  const selectedEntry = selectedPokemon ? pokemonAssets.getEntry(selectedPokemon.dexId) ?? null : null;
  const selectedLocalSpecies = selectedPokemon ? POKEMON_MAP[selectedPokemon.dexId] ?? null : null;
  const selectedForms = useMemo(
    () => (selectedPokemon ? pokemonAssets.getFormsForDexId(selectedPokemon.dexId) : []),
    [selectedPokemon, pokemonCatalogVersion]
  );

  const filteredPokemon = useMemo(() => {
    const q = pokemonQuery.trim().toLowerCase();
    const list = !q
      ? allEntries
      : allEntries.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            formatDexId(p.dexId).includes(q) ||
            String(p.dexId).includes(q) ||
            p.types.some((t) => t.toLowerCase().includes(q))
        );
    // Limita il DOM per fluidità mantenendo tutti i risultati ricercabili
    return list.slice(0, 120);
  }, [allEntries, pokemonQuery]);

  const handlePlayCry = async (dexId: number, form = 'regular') => {
    setCryStatus('playing');
    const res = await pokemonAssets.playCry(dexId, form);
    if (res.ok) {
      window.setTimeout(() => setCryStatus('idle'), 900);
    } else {
      setCryStatus(res.reason === 'blocked' ? 'blocked' : 'missing');
      window.setTimeout(() => setCryStatus('idle'), 2200);
    }
  };

  const triggerGlbUpload = (dexId: number) => {
    glbTargetDexRef.current = dexId;
    if (glbInputRef.current) {
      glbInputRef.current.value = '';
      glbInputRef.current.click();
    }
  };

  const recommendedProps = PROP_CATALOG.filter((p) => p.biomes.includes(map.biome));
  const otherProps = PROP_CATALOG.filter((p) => !p.biomes.includes(map.biome));
  const importedMapAssets = useMemo(
    () => customMapAssets.getAllAssets().filter((a) => !a.driveArchiveId),
    [customAssetVersion]
  );
  const propOverrides = useMemo(() => customMapAssets.getOverrideMap(), [customAssetVersion]);
  const activeCustomAssetMeta = customMapAssets.getAssetMeta(activeCustomPropAssetId);
  const customFloorSurfaces = useMemo(
    () => customMapAssets.getAllCustomSurfaces().filter((s) => s.surfaceKind === 'floor'),
    [customAssetVersion]
  );
  const customWallSurfaces = useMemo(
    () => customMapAssets.getAllCustomSurfaces().filter((s) => s.surfaceKind === 'wall'),
    [customAssetVersion]
  );

  const activeTerrainSurfaceId =
    map.surfaceOverrides?.terrain?.[activeTerrain] ?? customMapAssets.getTerrainOverride(activeTerrain);
  const activeWallSurfaceId =
    map.surfaceOverrides?.wall?.[activeWall] ?? customMapAssets.getWallOverride(activeWall);

  const filteredDriveItems = useMemo(() => {
    const q = driveQuery.trim().toLowerCase();
    return DRIVE_3D_ITEMS.filter((item) => {
      if (item.category !== driveCategory) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        (item.packLabel ?? '').toLowerCase().includes(q) ||
        item.entryPath.toLowerCase().includes(q)
      );
    });
  }, [driveCategory, driveQuery]);

  const filteredDriveSurfaces = useMemo(() => {
    const q = (activeTool === EditorTool.PROP ? driveQuery : surfaceQuery).trim().toLowerCase();
    return DRIVE_3D_SURFACES.filter((s) => {
      if (activeTool === EditorTool.TERRAIN && s.surfaceKind !== 'floor') return false;
      if (activeTool === EditorTool.WALL && s.surfaceKind !== 'wall') return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || s.subtitle.toLowerCase().includes(q);
    });
  }, [activeTool, driveQuery, surfaceQuery]);

  const handleApplyTerrainSurface = async (terrain: TerrainType, surfaceId: string | null) => {
    setAssetImportError(null);
    if (surfaceId && DRIVE_3D_SURFACE_MAP[surfaceId]) {
      setDriveBusyId(surfaceId);
      try {
        await customMapAssets.activateDriveSurface(surfaceId);
      } catch (err) {
        setAssetImportError(
          err instanceof Error ? err.message : 'Download texture pavimento Switch non riuscito.'
        );
        setDriveBusyId(null);
        return;
      } finally {
        setDriveBusyId((prev) => (prev === surfaceId ? null : prev));
      }
    }
    customMapAssets.setTerrainOverride(terrain, surfaceId);
    onPushUndoSnapshot();
    onMapChange((prev) => {
      const nextTerrain = { ...(prev.surfaceOverrides?.terrain ?? {}) };
      if (surfaceId) nextTerrain[terrain] = surfaceId;
      else delete nextTerrain[terrain];
      return {
        ...prev,
        surfaceOverrides: {
          ...prev.surfaceOverrides,
          terrain: nextTerrain,
        },
      };
    });
  };

  const handleApplyWallSurface = async (wall: WallType, surfaceId: string | null) => {
    setAssetImportError(null);
    if (surfaceId && DRIVE_3D_SURFACE_MAP[surfaceId]) {
      setDriveBusyId(surfaceId);
      try {
        await customMapAssets.activateDriveSurface(surfaceId);
      } catch (err) {
        setAssetImportError(
          err instanceof Error ? err.message : 'Download texture parete Switch non riuscito.'
        );
        setDriveBusyId(null);
        return;
      } finally {
        setDriveBusyId((prev) => (prev === surfaceId ? null : prev));
      }
    }
    customMapAssets.setWallOverride(wall, surfaceId);
    onPushUndoSnapshot();
    onMapChange((prev) => {
      const nextWall = { ...(prev.surfaceOverrides?.wall ?? {}) };
      if (surfaceId) nextWall[wall] = surfaceId;
      else delete nextWall[wall];
      return {
        ...prev,
        surfaceOverrides: {
          ...prev.surfaceOverrides,
          wall: nextWall,
        },
      };
    });
  };

  const handleActivateSurfaceItem = async (surf: Drive3dSurfaceItem) => {
    if (surf.surfaceKind === 'floor') {
      await handleApplyTerrainSurface(activeTerrain, surf.id);
    } else {
      await handleApplyWallSurface(activeWall, surf.id);
    }
  };

  const triggerSurfaceUpload = (
    intent: { kind: 'floor'; terrain: TerrainType } | { kind: 'wall'; wall: WallType }
  ) => {
    surfaceIntentRef.current = intent;
    setAssetImportError(null);
    if (surfaceInputRef.current) {
      surfaceInputRef.current.value = '';
      surfaceInputRef.current.click();
    }
  };

  const handleSurfaceFileSelected = async (file: File) => {
    setAssetImportBusy(true);
    setAssetImportError(null);
    try {
      const intent = surfaceIntentRef.current;
      const meta = await customMapAssets.importSurfaceImage(file, intent.kind);
      if (intent.kind === 'floor') {
        await handleApplyTerrainSurface(intent.terrain, meta.id);
      } else {
        await handleApplyWallSurface(intent.wall, meta.id);
      }
    } catch (err) {
      setAssetImportError(
        err instanceof Error ? err.message : 'Errore durante il caricamento della texture.'
      );
    } finally {
      setAssetImportBusy(false);
    }
  };

  const handleActivateDriveItem = async (item: Drive3dItem, asOverride = false) => {
    setAssetImportError(null);
    setDriveBusyId(item.id);
    try {
      const meta = await customMapAssets.activateDriveItem(item.id, {
        overridePropType: asOverride ? activeProp : undefined,
      });
      if (item.category === 'environments') {
        onPushUndoSnapshot();
        onMapChange((prev) => ({
          ...prev,
          biome: item.recommendedBiome ?? prev.biome,
          environment3d: {
            assetId: meta.id,
            name: item.name,
            scale: 1,
            offsetX: 0,
            offsetY: 0,
            offsetZ: 0,
            rotationY: 0,
            hideProceduralTerrain: true,
          },
        }));
      } else if (!asOverride) {
        onCustomPropAssetChange(activeCustomPropAssetId === meta.id ? null : meta.id);
      }
    } catch (err) {
      setAssetImportError(
        err instanceof Error ? err.message : 'Download pacchetto della campagna non riuscito.'
      );
    } finally {
      setDriveBusyId((prev) => (prev === item.id ? null : prev));
    }
  };

  const triggerMapAssetUpload = (
    intent: { mode: 'standalone' } | { mode: 'override'; propType: PropType } | { mode: 'singleProp'; propId: string }
  ) => {
    mapAssetIntentRef.current = intent;
    setAssetImportError(null);
    if (mapAssetInputRef.current) {
      mapAssetInputRef.current.value = '';
      mapAssetInputRef.current.click();
    }
  };

  const handleMapAssetFileSelected = async (file: File) => {
    setAssetImportBusy(true);
    setAssetImportError(null);
    try {
      const intent = mapAssetIntentRef.current;
      const meta = await customMapAssets.importFile(file, {
        sourceGame: assetSourceGame,
        targetHeightMeters: 2.6,
        overridePropType: intent.mode === 'override' ? intent.propType : undefined,
      });
      if (intent.mode === 'standalone') {
        onCustomPropAssetChange(meta.id);
      } else if (intent.mode === 'singleProp') {
        onPushUndoSnapshot();
        onMapChange((prev) => ({
          ...prev,
          props: prev.props.map((p) =>
            p.id === intent.propId ? { ...p, customAssetId: meta.id, label: meta.name } : p
          ),
        }));
      }
    } catch (err) {
      setAssetImportError(
        err instanceof Error ? err.message : 'Errore durante l’importazione del pacchetto 3D.'
      );
    } finally {
      setAssetImportBusy(false);
    }
  };

  return (
    <aside className="flex w-72 shrink-0 flex-col overflow-y-auto border-l border-[#28303b] bg-[#161a20] max-lg:hidden">
      <input
        ref={glbInputRef}
        type="file"
        accept=".glb,.gltf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            onUploadCustomGlb(glbTargetDexRef.current, file);
          }
        }}
      />
      <input
        ref={mapAssetInputRef}
        type="file"
        accept=".zip,.dae,.fbx,.obj,.glb,.gltf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleMapAssetFileSelected(file);
          }
        }}
      />
      <input
        ref={surfaceInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleSurfaceFileSelected(file);
          }
        }}
      />
      <div className="border-b border-[#28303b] px-4 py-3">
        <p className="text-xs font-semibold text-[#e8edf2]">{BIOME_META[map.biome].label}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-[#8c99a8]">
          {BIOME_META[map.biome].description}
        </p>
      </div>

      {/* Sezione contestuale strumento attivo */}
      <div className="flex-1 space-y-5 p-4">
        {(activeTool === EditorTool.TERRAIN ||
          activeTool === EditorTool.WALL ||
          activeTool === EditorTool.ELEVATION ||
          activeTool === EditorTool.ERASE) && (
          <section className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#d6dee7]">Dimensione pennello</span>
              <span className="font-mono text-[#9aa7b6] tabular-nums">
                {brushSize}×{brushSize}
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={5}
              step={1}
              value={brushSize}
              onChange={(e) => onBrushSizeChange(Number(e.target.value))}
              className="studio-slider w-full"
            />
          </section>
        )}

        {activeTool === EditorTool.TERRAIN && (
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-[#d6dee7]">Materiale pavimento</h3>
            <div className="grid grid-cols-2 gap-1.5">
              {TERRAIN_CATALOG.map((t) => {
                const active = activeTerrain === t.id;
                const sid =
                  map.surfaceOverrides?.terrain?.[t.id] ?? customMapAssets.getTerrainOverride(t.id);
                const thumbUrl = sid ? customMapAssets.getSurfaceDataUrl(sid) : null;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onTerrainChange(t.id)}
                    className={`flex items-center gap-2 rounded border px-2 py-1.5 text-left text-xs transition-colors ${
                      active
                        ? 'border-[#d97706] bg-[#242b35] text-white'
                        : 'border-[#28303b] bg-[#12161b] text-[#b1bcc9] hover:border-[#3c4858]'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-sm border border-black/30 bg-cover bg-center"
                      style={{
                        backgroundColor: t.color2D,
                        ...(thumbUrl ? { backgroundImage: `url(${thumbUrl})` } : {}),
                      }}
                    />
                    <span className="min-w-0 flex-1 truncate">{t.label}</span>
                    {sid && (
                      <span className="rounded bg-[#1a3448] px-1 py-0.5 font-mono text-[8px] text-sky-300">
                        3D
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Sostituzione pavimento 3D con texture Switch (Drive) o locale */}
            <div className="space-y-2 border-t border-[#28303b] pt-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#e8edf2]">
                  Pavimento 3D «{TERRAIN_MAP[activeTerrain].label}»
                </span>
                {activeTerrainSurfaceId && (
                  <button
                    type="button"
                    onClick={() => void handleApplyTerrainSurface(activeTerrain, null)}
                    className="inline-flex items-center gap-1 text-[10px] text-sky-300 hover:text-white"
                    title="Ripristina pavimento procedurale"
                  >
                    <RotateCcw className="h-2.5 w-2.5" />
                    Ripristina
                  </button>
                )}
              </div>

              {activeTerrainSurfaceId && (
                <div className="flex items-center gap-2 rounded border border-sky-500/40 bg-[#131d29] px-2 py-1.5 text-[11px]">
                  <div
                    className="h-6 w-6 shrink-0 rounded border border-white/20 bg-cover bg-center"
                    style={{
                      backgroundImage: customMapAssets.getSurfaceDataUrl(activeTerrainSurfaceId)
                        ? `url(${customMapAssets.getSurfaceDataUrl(activeTerrainSurfaceId)})`
                        : undefined,
                    }}
                  />
                  <span className="min-w-0 flex-1 truncate text-sky-200">
                    {customMapAssets.getSurfaceName(activeTerrainSurfaceId) ?? 'Texture personalizzata'}
                  </span>
                </div>
              )}

              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[#6e7d8f]" />
                <input
                  type="text"
                  value={surfaceQuery}
                  onChange={(e) => setSurfaceQuery(e.target.value)}
                  placeholder="Cerca pavimento Switch (Silph, Rocket...)..."
                  className="w-full rounded border border-[#28303b] bg-[#12161b] py-1 pl-7 pr-2 text-[11px] text-[#e8edf2] placeholder-[#6e7d8f] focus:border-sky-400 focus:outline-none"
                />
              </div>

              <div className="max-h-40 space-y-1 overflow-y-auto pr-0.5">
                {customFloorSurfaces.map((s) => {
                  const isActive = activeTerrainSurfaceId === s.id;
                  const dataUrl = customMapAssets.getSurfaceDataUrl(s.id);
                  return (
                    <div
                      key={s.id}
                      className={`flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] ${
                        isActive
                          ? 'border-sky-400 bg-[#1a2736] text-white'
                          : 'border-[#28303b] bg-[#12161b] text-[#c5d0dc]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          void handleApplyTerrainSurface(activeTerrain, isActive ? null : s.id)
                        }
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <span
                          className="h-5 w-5 shrink-0 rounded-sm border border-white/15 bg-cover bg-center"
                          style={dataUrl ? { backgroundImage: `url(${dataUrl})` } : undefined}
                        />
                        <span className="truncate font-medium">{s.name}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void customMapAssets.deleteCustomSurface(s.id)}
                        className="rounded p-1 text-[#7e8d9e] hover:text-red-300"
                        title="Elimina texture"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}

                {filteredDriveSurfaces.map((surf) => {
                  const isActive = activeTerrainSurfaceId === surf.id;
                  const isBusy = driveBusyId === surf.id || customMapAssets.isItemBusy(surf.id);
                  const isCached = customMapAssets.isArchiveCached(surf.archiveId);
                  const dataUrl = customMapAssets.getSurfaceDataUrl(surf.id);
                  return (
                    <button
                      key={surf.id}
                      type="button"
                      disabled={Boolean(driveBusyId)}
                      onClick={() =>
                        void handleApplyTerrainSurface(activeTerrain, isActive ? null : surf.id)
                      }
                      className={`flex w-full items-center gap-2 rounded border px-2 py-1 text-left text-[11px] transition-colors ${
                        isActive
                          ? 'border-sky-400 bg-[#1a2736] text-white'
                          : 'border-[#28303b] bg-[#12161b] text-[#c5d0dc] hover:border-[#3c4858]'
                      }`}
                    >
                      <span
                        className="h-5 w-5 shrink-0 rounded-sm border border-white/15 bg-[#1d242e] bg-cover bg-center"
                        style={dataUrl ? { backgroundImage: `url(${dataUrl})` } : undefined}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{surf.name}</span>
                        <span className="block truncate text-[9px] text-[#7e8d9e]">
                          {surf.subtitle}
                        </span>
                      </span>
                      <span className="shrink-0 text-[#7e8d9e]">
                        {isBusy ? (
                          <Loader2 className="h-3 w-3 animate-spin text-sky-400" />
                        ) : isActive || isCached ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Download className="h-3 w-3" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={assetImportBusy}
                onClick={() => triggerSurfaceUpload({ kind: 'floor', terrain: activeTerrain })}
                className="flex w-full items-center justify-center gap-1.5 rounded border border-[#28303b] bg-[#12161b] px-2.5 py-1.5 text-[11px] font-medium text-[#d6dee7] transition-colors hover:border-sky-400 hover:text-white"
              >
                <Upload className="h-3 w-3" />
                Carica texture pavimento (.png/.jpg)
              </button>
              {assetImportError && (
                <p className="rounded border border-red-500/40 bg-red-500/10 px-2 py-1 text-[10px] text-red-200">
                  {assetImportError}
                </p>
              )}
            </div>
          </section>
        )}

        {activeTool === EditorTool.WALL && (
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-[#d6dee7]">Tipo parete</h3>
            <div className="space-y-1.5">
              {WALL_OPTIONS.map((wt) => {
                const active = activeWall === wt;
                const sid = map.surfaceOverrides?.wall?.[wt] ?? customMapAssets.getWallOverride(wt);
                const thumbUrl = sid ? customMapAssets.getSurfaceDataUrl(sid) : null;
                return (
                  <button
                    key={wt}
                    type="button"
                    onClick={() => onWallChange(wt)}
                    className={`flex w-full items-center gap-2.5 rounded border px-2.5 py-2 text-xs transition-colors ${
                      active
                        ? 'border-[#d97706] bg-[#242b35] text-white'
                        : 'border-[#28303b] bg-[#12161b] text-[#b1bcc9] hover:border-[#3c4858]'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-sm border border-white/20 bg-cover bg-center"
                      style={{
                        backgroundColor: WALL_META[wt].color3D,
                        ...(thumbUrl ? { backgroundImage: `url(${thumbUrl})` } : {}),
                      }}
                    />
                    <span className="min-w-0 flex-1 text-left">{WALL_META[wt].label}</span>
                    {sid && (
                      <span className="rounded bg-[#1a3448] px-1 py-0.5 font-mono text-[8px] text-sky-300">
                        3D
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Sostituzione parete 3D con texture Switch (Drive) o locale */}
            <div className="space-y-2 border-t border-[#28303b] pt-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#e8edf2]">
                  Parete 3D «{WALL_META[activeWall].label}»
                </span>
                {activeWallSurfaceId && (
                  <button
                    type="button"
                    onClick={() => void handleApplyWallSurface(activeWall, null)}
                    className="inline-flex items-center gap-1 text-[10px] text-sky-300 hover:text-white"
                    title="Ripristina parete procedurale"
                  >
                    <RotateCcw className="h-2.5 w-2.5" />
                    Ripristina
                  </button>
                )}
              </div>

              {activeWallSurfaceId && (
                <div className="flex items-center gap-2 rounded border border-sky-500/40 bg-[#131d29] px-2 py-1.5 text-[11px]">
                  <div
                    className="h-6 w-6 shrink-0 rounded border border-white/20 bg-cover bg-center"
                    style={{
                      backgroundImage: customMapAssets.getSurfaceDataUrl(activeWallSurfaceId)
                        ? `url(${customMapAssets.getSurfaceDataUrl(activeWallSurfaceId)})`
                        : undefined,
                    }}
                  />
                  <span className="min-w-0 flex-1 truncate text-sky-200">
                    {customMapAssets.getSurfaceName(activeWallSurfaceId) ?? 'Texture personalizzata'}
                  </span>
                </div>
              )}

              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[#6e7d8f]" />
                <input
                  type="text"
                  value={surfaceQuery}
                  onChange={(e) => setSurfaceQuery(e.target.value)}
                  placeholder="Cerca parete Switch (Silph, Rocket, Grotta...)..."
                  className="w-full rounded border border-[#28303b] bg-[#12161b] py-1 pl-7 pr-2 text-[11px] text-[#e8edf2] placeholder-[#6e7d8f] focus:border-sky-400 focus:outline-none"
                />
              </div>

              <div className="max-h-40 space-y-1 overflow-y-auto pr-0.5">
                {customWallSurfaces.map((s) => {
                  const isActive = activeWallSurfaceId === s.id;
                  const dataUrl = customMapAssets.getSurfaceDataUrl(s.id);
                  return (
                    <div
                      key={s.id}
                      className={`flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] ${
                        isActive
                          ? 'border-sky-400 bg-[#1a2736] text-white'
                          : 'border-[#28303b] bg-[#12161b] text-[#c5d0dc]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          void handleApplyWallSurface(activeWall, isActive ? null : s.id)
                        }
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <span
                          className="h-5 w-5 shrink-0 rounded-sm border border-white/15 bg-cover bg-center"
                          style={dataUrl ? { backgroundImage: `url(${dataUrl})` } : undefined}
                        />
                        <span className="truncate font-medium">{s.name}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void customMapAssets.deleteCustomSurface(s.id)}
                        className="rounded p-1 text-[#7e8d9e] hover:text-red-300"
                        title="Elimina texture"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}

                {filteredDriveSurfaces.map((surf) => {
                  const isActive = activeWallSurfaceId === surf.id;
                  const isBusy = driveBusyId === surf.id || customMapAssets.isItemBusy(surf.id);
                  const isCached = customMapAssets.isArchiveCached(surf.archiveId);
                  const dataUrl = customMapAssets.getSurfaceDataUrl(surf.id);
                  return (
                    <button
                      key={surf.id}
                      type="button"
                      disabled={Boolean(driveBusyId)}
                      onClick={() =>
                        void handleApplyWallSurface(activeWall, isActive ? null : surf.id)
                      }
                      className={`flex w-full items-center gap-2 rounded border px-2 py-1 text-left text-[11px] transition-colors ${
                        isActive
                          ? 'border-sky-400 bg-[#1a2736] text-white'
                          : 'border-[#28303b] bg-[#12161b] text-[#c5d0dc] hover:border-[#3c4858]'
                      }`}
                    >
                      <span
                        className="h-5 w-5 shrink-0 rounded-sm border border-white/15 bg-[#1d242e] bg-cover bg-center"
                        style={dataUrl ? { backgroundImage: `url(${dataUrl})` } : undefined}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{surf.name}</span>
                        <span className="block truncate text-[9px] text-[#7e8d9e]">
                          {surf.subtitle}
                        </span>
                      </span>
                      <span className="shrink-0 text-[#7e8d9e]">
                        {isBusy ? (
                          <Loader2 className="h-3 w-3 animate-spin text-sky-400" />
                        ) : isActive || isCached ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Download className="h-3 w-3" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={assetImportBusy}
                onClick={() => triggerSurfaceUpload({ kind: 'wall', wall: activeWall })}
                className="flex w-full items-center justify-center gap-1.5 rounded border border-[#28303b] bg-[#12161b] px-2.5 py-1.5 text-[11px] font-medium text-[#d6dee7] transition-colors hover:border-sky-400 hover:text-white"
              >
                <Upload className="h-3 w-3" />
                Carica texture parete (.png/.jpg)
              </button>
              {assetImportError && (
                <p className="rounded border border-red-500/40 bg-red-500/10 px-2 py-1 text-[10px] text-red-200">
                  {assetImportError}
                </p>
              )}
            </div>
          </section>
        )}

        {activeTool === EditorTool.ELEVATION && (
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-[#d6dee7]">Modalità rilievo</h3>
            <div className="grid grid-cols-2 gap-1.5">
              {ELEV_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onElevationModeChange(m.id)}
                  className={`rounded border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    activeElevationMode === m.id
                      ? 'border-[#d97706] bg-[#242b35] text-white'
                      : 'border-[#28303b] bg-[#12161b] text-[#b1bcc9] hover:border-[#3c4858]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] leading-relaxed text-[#8c99a8]">
              Le curve di livello si aggiornano in tempo reale e modellano il terreno 3D.
            </p>
          </section>
        )}

        {activeTool === EditorTool.PROP && (
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-[#d6dee7]">Oggetti consigliati</h3>
            <div className="grid grid-cols-2 gap-1.5">
              {recommendedProps.map((p) => {
                const isActive = activeProp === p.id && !activeCustomPropAssetId;
                const hasOverride = Boolean(propOverrides[p.id]);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onPropChange(p.id)}
                    className={`flex items-center gap-1.5 rounded border px-2 py-1.5 text-left text-xs transition-colors ${
                      isActive
                        ? 'border-[#d97706] bg-[#242b35] text-white'
                        : 'border-[#28303b] bg-[#12161b] text-[#b1bcc9] hover:border-[#3c4858]'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: p.color2D }}
                    />
                    <span className="min-w-0 flex-1 truncate">{p.label}</span>
                    {hasOverride && (
                      <span className="rounded bg-[#1a3448] px-1 py-0.5 font-mono text-[9px] text-sky-300">
                        3D
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {otherProps.length > 0 && (
              <>
                <h4 className="pt-1 text-xs font-medium text-[#8c99a8]">Altri ambienti</h4>
                <div className="grid grid-cols-2 gap-1.5">
                  {otherProps.map((p) => {
                    const isActive = activeProp === p.id && !activeCustomPropAssetId;
                    const hasOverride = Boolean(propOverrides[p.id]);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onPropChange(p.id)}
                        className={`flex items-center gap-1.5 rounded border px-2 py-1.5 text-left text-xs transition-colors ${
                          isActive
                            ? 'border-[#d97706] bg-[#242b35] text-white'
                            : 'border-[#28303b] bg-[#12161b] text-[#9aa7b6] hover:border-[#3c4858]'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: p.color2D }}
                        />
                        <span className="min-w-0 flex-1 truncate">{p.label}</span>
                        {hasOverride && (
                          <span className="rounded bg-[#1a3448] px-1 py-0.5 font-mono text-[9px] text-sky-300">
                            3D
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {/* Libreria 3D della campagna (Pokémon Let's Go) + Importazione locale */}
            <div className="space-y-2.5 border-t border-[#28303b] pt-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[#e8edf2]">
                  <Package className="h-3.5 w-3.5 text-sky-400" />
                  Libreria 3D Switch (Drive)
                </h4>

              </div>

              {/* Schede categoria: Oggetti singoli, 40 Porte, Pavimenti/Pareti, Mappe 3D */}
              <div className="grid grid-cols-2 gap-1 rounded border border-[#28303b] bg-[#12161b] p-0.5">
                {(
                  [
                    { id: 'props', label: 'Oggetti (58)' },
                    { id: 'doors', label: 'Porte (40)' },
                    { id: 'surfaces', label: 'Pavim. / Pareti' },
                    { id: 'environments', label: 'Mappe 3D' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDriveCategory(tab.id)}
                    className={`rounded px-1.5 py-1 text-[10px] font-medium transition-colors ${
                      driveCategory === tab.id
                        ? 'bg-[#0ea5e9] text-white'
                        : 'text-[#9aa7b6] hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[#6e7d8f]" />
                <input
                  type="text"
                  value={driveQuery}
                  onChange={(e) => setDriveQuery(e.target.value)}
                  placeholder={
                    driveCategory === 'props'
                      ? 'Cerca oggetto (divano, pc, barile, torcia...)...'
                      : driveCategory === 'doors'
                        ? 'Cerca porta (Centro, Palestra, Silph)...'
                        : driveCategory === 'surfaces'
                          ? 'Cerca pavimento o parete Switch...'
                          : 'Cerca mappa intera (Silph, Torre...)...'
                  }
                  className="w-full rounded border border-[#28303b] bg-[#12161b] py-1 pl-7 pr-2 text-[11px] text-[#e8edf2] placeholder-[#6e7d8f] focus:border-sky-400 focus:outline-none"
                />
              </div>

              <div className="max-h-56 space-y-1 overflow-y-auto pr-0.5">
                {driveCategory === 'surfaces' ? (
                  <>
                    <p className="px-0.5 text-[10px] text-[#8c99a8]">
                      Clicca per associare al tipo attivo:{' '}
                      <span className="text-sky-300">
                        {TERRAIN_MAP[activeTerrain].label} / {WALL_META[activeWall].label}
                      </span>
                    </p>
                    {filteredDriveSurfaces.map((surf) => {
                      const isActive =
                        surf.surfaceKind === 'floor'
                          ? activeTerrainSurfaceId === surf.id
                          : activeWallSurfaceId === surf.id;
                      const isBusy = driveBusyId === surf.id || customMapAssets.isItemBusy(surf.id);
                      const isCached = customMapAssets.isArchiveCached(surf.archiveId);
                      const dataUrl = customMapAssets.getSurfaceDataUrl(surf.id);
                      return (
                        <button
                          key={surf.id}
                          type="button"
                          disabled={Boolean(driveBusyId)}
                          onClick={() => void handleActivateSurfaceItem(surf)}
                          className={`flex w-full items-center gap-2 rounded border px-2 py-1 text-left text-[11px] transition-colors ${
                            isActive
                              ? 'border-sky-400 bg-[#1a2736] text-white'
                              : 'border-[#28303b] bg-[#12161b] text-[#c5d0dc] hover:border-[#3c4858]'
                          }`}
                        >
                          <span
                            className="h-5 w-5 shrink-0 rounded-sm border border-white/15 bg-[#1d242e] bg-cover bg-center"
                            style={dataUrl ? { backgroundImage: `url(${dataUrl})` } : undefined}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate font-medium">{surf.name}</span>
                              <span className="rounded bg-[#1c232d] px-1 py-0.5 font-mono text-[8px] text-[#9fb2c7]">
                                {surf.surfaceKind === 'floor' ? 'PAV' : 'PAR'}
                              </span>
                            </span>
                            <span className="block truncate text-[9px] text-[#7e8d9e]">
                              {surf.subtitle}
                            </span>
                          </span>
                          <span className="shrink-0 text-[#7e8d9e]">
                            {isBusy ? (
                              <Loader2 className="h-3 w-3 animate-spin text-sky-400" />
                            ) : isActive || isCached ? (
                              <Check className="h-3 w-3 text-emerald-400" />
                            ) : (
                              <Download className="h-3 w-3" />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </>
                ) : (
                  <>
                    {filteredDriveItems.map((item) => {
                      const archiveMeta = DRIVE_3D_ARCHIVES[item.archiveId];
                      const isCached = customMapAssets.isArchiveCached(item.archiveId);
                      const isBusy = driveBusyId === item.id || customMapAssets.isItemBusy(item.id);
                      const isSelectedProp = activeCustomPropAssetId === item.id;
                      const isActiveEnv =
                        item.category === 'environments' && map.environment3d?.assetId === item.id;
                      const isOverride = propOverrides[activeProp] === item.id;
                      const activeHighlight = isSelectedProp || isActiveEnv;

                      return (
                        <div
                          key={item.id}
                          className={`flex items-center gap-1 rounded border px-2 py-1.5 text-xs transition-colors ${
                            activeHighlight
                              ? 'border-sky-400 bg-[#1a2736] text-white'
                              : 'border-[#28303b] bg-[#12161b] text-[#c5d0dc] hover:border-[#3c4858]'
                          }`}
                        >
                          <button
                            type="button"
                            disabled={Boolean(driveBusyId)}
                            onClick={() => void handleActivateDriveItem(item, false)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="truncate font-medium">{item.name}</span>
                              {isActiveEnv && (
                                <span className="rounded bg-emerald-500/20 px-1 py-0.5 font-mono text-[9px] text-emerald-300">
                                  ATTIVO
                                </span>
                              )}
                            </div>
                            <p className="truncate text-[10px] text-[#7e8d9e]">
                              {item.subtitle}
                              {!isCached && archiveMeta ? ` · ${archiveMeta.sizeLabel}` : ''}
                            </p>
                          </button>

                          {item.category !== 'environments' && (
                            <button
                              type="button"
                              disabled={Boolean(driveBusyId)}
                              onClick={() => void handleActivateDriveItem(item, true)}
                              className={`rounded border px-1.5 py-0.5 text-[9px] transition-colors ${
                                isOverride
                                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                                  : 'border-[#28303b] text-[#8c99a8] hover:border-[#3c4858] hover:text-white'
                              }`}
                              title={`Sostituisci tutti i «${PROP_MAP[activeProp].label}» in 3D`}
                            >
                              {isOverride ? 'Tipo ✓' : 'Su tipo'}
                            </button>
                          )}

                          <span className="flex h-5 w-5 shrink-0 items-center justify-center text-[#7e8d9e]">
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                            ) : activeHighlight || isCached ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <Download className="h-3.5 w-3.5" />
                            )}
                          </span>
                        </div>
                      );
                    })}
                    {filteredDriveItems.length === 0 && (
                      <p className="py-3 text-center text-[11px] text-[#7e8d9e]">
                        Nessun asset corrispondente.
                      </p>
                    )}
                  </>
                )}
              </div>

              {activeCustomAssetMeta && (
                <div className="space-y-1.5 rounded border border-sky-500/40 bg-[#131d29] p-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate font-medium text-sky-200">
                      Pronto: {activeCustomAssetMeta.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => onCustomPropAssetChange(null)}
                      className="text-[10px] text-[#9aa7b6] hover:text-white"
                    >
                      Deseleziona
                    </button>
                  </div>
                  <p className="text-[10px] text-sky-300/90">
                    Clicca sulla mappa 2D per posizionare questo modello 3D.
                  </p>
                  <div className="flex justify-between text-[10px] text-[#9aa7b6]">
                    <span>Altezza 3D (uomo 1.70 m)</span>
                    <span className="font-mono text-[#e8edf2] tabular-nums">
                      {activeCustomAssetMeta.targetHeightMeters.toFixed(2)} m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={8}
                    step={0.05}
                    value={activeCustomAssetMeta.targetHeightMeters}
                    onChange={(e) =>
                      void customMapAssets.setTargetHeight(
                        activeCustomAssetMeta.id,
                        Number(e.target.value)
                      )
                    }
                    className="studio-slider w-full"
                  />
                </div>
              )}

              {map.environment3d && (
                <div className="space-y-2 rounded border border-emerald-500/40 bg-[#11201b] p-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <Layers className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span className="truncate font-semibold text-emerald-100">
                        {map.environment3d.name}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onPushUndoSnapshot();
                        onMapChange((prev) => ({ ...prev, environment3d: undefined }));
                      }}
                      className="rounded p-1 text-[#9aa7b6] hover:bg-red-500/20 hover:text-red-300"
                      title="Rimuovi scenario 3D"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>

                  <label className="flex cursor-pointer items-center justify-between text-[11px] text-[#c5d0dc]">
                    <span>Nascondi terreno/pareti base</span>
                    <input
                      type="checkbox"
                      checked={Boolean(map.environment3d.hideProceduralTerrain)}
                      onChange={(e) => {
                        const hideProceduralTerrain = e.target.checked;
                        onPushUndoSnapshot();
                        onMapChange((prev) =>
                          prev.environment3d
                            ? {
                                ...prev,
                                environment3d: {
                                  ...prev.environment3d,
                                  hideProceduralTerrain,
                                },
                              }
                            : prev
                        );
                      }}
                      className="accent-emerald-500"
                    />
                  </label>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-[#9aa7b6]">
                      <span>Scala scenario</span>
                      <span className="font-mono text-[#e8edf2] tabular-nums">
                        {map.environment3d.scale.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.4}
                      max={2.4}
                      step={0.05}
                      value={map.environment3d.scale}
                      onMouseDown={onPushUndoSnapshot}
                      onChange={(e) => {
                        const scale = Number(e.target.value);
                        onMapChange((prev) =>
                          prev.environment3d
                            ? { ...prev, environment3d: { ...prev.environment3d, scale } }
                            : prev
                        );
                      }}
                      className="studio-slider w-full"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-[#9aa7b6]">
                      <span>Quota verticale Y</span>
                      <span className="font-mono text-[#e8edf2] tabular-nums">
                        {map.environment3d.offsetY.toFixed(2)} m
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-3}
                      max={3}
                      step={0.05}
                      value={map.environment3d.offsetY}
                      onMouseDown={onPushUndoSnapshot}
                      onChange={(e) => {
                        const offsetY = Number(e.target.value);
                        onMapChange((prev) =>
                          prev.environment3d
                            ? { ...prev, environment3d: { ...prev.environment3d, offsetY } }
                            : prev
                        );
                      }}
                      className="studio-slider w-full"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-[#9aa7b6]">
                      <span>Rotazione</span>
                      <span className="font-mono text-[#e8edf2] tabular-nums">
                        {Math.round((map.environment3d.rotationY * 180) / Math.PI)}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-Math.PI}
                      max={Math.PI}
                      step={Math.PI / 12}
                      value={map.environment3d.rotationY}
                      onMouseDown={onPushUndoSnapshot}
                      onChange={(e) => {
                        const rotationY = Number(e.target.value);
                        onMapChange((prev) =>
                          prev.environment3d
                            ? { ...prev, environment3d: { ...prev.environment3d, rotationY } }
                            : prev
                        );
                      }}
                      className="studio-slider w-full"
                    />
                  </div>
                </div>
              )}

              {propOverrides[activeProp] && !activeCustomPropAssetId && (
                <div className="flex items-center justify-between rounded border border-sky-500/30 bg-[#121922] px-2 py-1 text-[11px]">
                  <span className="truncate text-sky-200">
                    Tipo «{PROP_MAP[activeProp].label}» →{' '}
                    {customMapAssets.getAssetMeta(propOverrides[activeProp])?.name ?? 'Custom'}
                  </span>
                  <button
                    type="button"
                    onClick={() => customMapAssets.setOverrideForPropType(activeProp, null)}
                    className="ml-2 text-[#9aa7b6] hover:text-red-300"
                    title="Ripristina modello 3D integrato"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                </div>
              )}

              {assetImportError && (
                <p className="rounded border border-red-500/40 bg-red-500/10 px-2 py-1 text-[11px] text-red-200">
                  {assetImportError}
                </p>
              )}

              {/* Importazione file locale manuale (.zip / .dae / .fbx / .obj / .glb) */}
              <div className="space-y-1.5 border-t border-[#28303b] pt-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[#b1bcc9]">Importa pacchetto locale</span>
                  <select
                    value={assetSourceGame}
                    onChange={(e) => setAssetSourceGame(e.target.value as SwitchSourceGame)}
                    className="rounded border border-[#28303b] bg-[#12161b] px-1.5 py-0.5 text-[10px] text-[#c5d0dc] focus:border-[#d97706] focus:outline-none"
                    title="Origine pacchetto"
                  >
                    <option value="letsgo">Let&apos;s Go</option>
                    <option value="swsh">Sword / Shield</option>
                    <option value="sv">Scarlet / Violet</option>
                    <option value="custom">Altro</option>
                  </select>
                </div>

                <button
                  type="button"
                  disabled={assetImportBusy}
                  onClick={() => triggerMapAssetUpload({ mode: 'standalone' })}
                  className="flex w-full items-center justify-center gap-1.5 rounded border border-[#28303b] bg-[#12161b] px-2.5 py-1.5 text-[11px] font-medium text-[#d6dee7] transition-colors hover:border-sky-400 hover:text-white disabled:opacity-50"
                >
                  <Upload className="h-3 w-3" />
                  {assetImportBusy ? 'Importazione...' : 'Carica .zip / .dae / .fbx / .glb'}
                </button>

                {importedMapAssets.length > 0 && (
                  <div className="max-h-32 space-y-1 overflow-y-auto pr-0.5">
                    {importedMapAssets.map((asset) => {
                      const isSelectedStandalone = activeCustomPropAssetId === asset.id;
                      const isOverrideForCurrent = propOverrides[activeProp] === asset.id;
                      return (
                        <div
                          key={asset.id}
                          className={`flex items-center justify-between gap-1 rounded border px-2 py-1 text-[11px] ${
                            isSelectedStandalone
                              ? 'border-sky-400 bg-[#1b2735]'
                              : 'border-[#28303b] bg-[#12161b]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onCustomPropAssetChange(isSelectedStandalone ? null : asset.id)
                            }
                            className="min-w-0 flex-1 text-left"
                          >
                            <p className="truncate font-medium text-[#e8edf2]">{asset.name}</p>
                            <p className="font-mono text-[9px] text-[#8c99a8]">
                              {asset.ext.toUpperCase()} · {asset.textureCount} tex ·{' '}
                              {asset.targetHeightMeters.toFixed(1)}m
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              customMapAssets.setOverrideForPropType(
                                activeProp,
                                isOverrideForCurrent ? null : asset.id
                              )
                            }
                            className={`rounded border px-1.5 py-0.5 text-[9px] ${
                              isOverrideForCurrent
                                ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                                : 'border-[#28303b] text-[#9aa7b6] hover:text-white'
                            }`}
                          >
                            {isOverrideForCurrent ? 'Tipo ✓' : 'Su tipo'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void customMapAssets.deleteAsset(asset.id)}
                            className="rounded p-1 text-[#7e8d9e] hover:text-red-300"
                            title="Elimina asset"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

              </div>
            </div>
          </section>
        )}

        {activeTool === EditorTool.POKEMON && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="truncate text-xs font-semibold text-[#d6dee7]">
                  Pokémon ({allEntries.length})
                </h3>
                {catalogState === 'loading' && (
                  <p className="text-[10px] text-[#7e8d9e]">Sincronizzo Pokédex...</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onPokemonShinyChange(!activePokemonShiny)}
                className={`flex shrink-0 items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                  activePokemonShiny
                    ? 'border-[#d97706] bg-[#d97706]/20 text-amber-200'
                    : 'border-[#28303b] bg-[#12161b] text-[#9aa7b6] hover:border-[#3c4858] hover:text-white'
                }`}
                title="Posiziona variante Shiny"
              >
                <Sparkles className="h-3 w-3" />
                Shiny
              </button>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6e7d8f]" />
              <input
                type="text"
                value={pokemonQuery}
                onChange={(e) => setPokemonQuery(e.target.value)}
                placeholder="Cerca per nome, numero o tipo..."
                className="w-full rounded border border-[#28303b] bg-[#12161b] py-1.5 pl-8 pr-2.5 text-xs text-[#e8edf2] placeholder-[#6e7d8f] focus:border-[#d97706] focus:outline-none"
              />
            </div>

            <p className="text-[10px] text-[#7e8d9e]">
              Trascina un Pokémon sulla mappa 2D o clicca per posizionarlo.
            </p>

            <div className="max-h-64 space-y-1 overflow-y-auto pr-0.5">
              {filteredPokemon.map((pk) => {
                const active = activePokemonDexId === pk.dexId;
                const hasGlb = Boolean(customGlbUrls[pk.dexId]);
                const hM = pk.heightMeters ?? pokemonAssets.getEffectiveHeightMeters(pk.dexId);
                const fallbackUrl = getSpriteUrl(pk.apiId, activePokemonShiny);
                const driveIconUrl = !activePokemonShiny ? driveAssets.getDriveIconUrl(pk.dexId) : null;
                const spriteUrl = driveIconUrl ?? fallbackUrl;
                return (
                  <button
                    key={pk.dexId}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      onPokemonDexChange(pk.dexId);
                      e.dataTransfer.setData(
                        'application/x-pokelar-pokemon',
                        JSON.stringify({
                          dexId: pk.dexId,
                          form: active ? activePokemonForm : 'regular',
                          shiny: activePokemonShiny,
                        })
                      );
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onClick={() => onPokemonDexChange(pk.dexId)}
                    className={`flex w-full cursor-grab items-center gap-2 rounded border px-1.5 py-1 text-left text-xs transition-colors active:cursor-grabbing ${
                      active
                        ? 'border-[#d97706] bg-[#242b35] text-white'
                        : 'border-[#28303b] bg-[#12161b] text-[#b1bcc9] hover:border-[#3c4858]'
                    }`}
                  >
                    <div className="relative flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded bg-[#181e26]">
                      <img
                        src={spriteUrl}
                        alt={pk.name}
                        loading="lazy"
                        className="h-7 w-7 object-contain"
                        style={{ imageRendering: 'pixelated' }}
                        onLoad={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = '';
                        }}
                        onError={(e) => {
                          const img = e.currentTarget as HTMLImageElement;
                          if (img.dataset.fallbackUsed !== '1' && driveIconUrl && img.src !== fallbackUrl) {
                            img.dataset.fallbackUsed = '1';
                            img.src = fallbackUrl;
                          } else {
                            img.style.display = 'none';
                          }
                        }}
                      />
                    </div>
                    <span className="font-mono text-[10px] text-[#7e8d9e] tabular-nums">
                      {formatDexId(pk.dexId)}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-medium">{pk.name}</span>
                    {pk.forms.length > 1 && (
                      <span className="rounded bg-[#222b36] px-1 py-0.5 font-mono text-[9px] text-[#9fb2c7]">
                        {pk.forms.length}F
                      </span>
                    )}
                    {hasGlb && (
                      <span className="rounded bg-[#28384a] px-1 py-0.5 font-mono text-[9px] text-sky-300">
                        GLB
                      </span>
                    )}
                    <span className="font-mono text-[10px] text-[#9aa7b6] tabular-nums">
                      {pk.heightMeters ? `${hM.toFixed(1)}m` : '—'}
                    </span>
                  </button>
                );
              })}
              {filteredPokemon.length === 0 && (
                <p className="py-4 text-center text-xs text-[#7e8d9e]">Nessun risultato.</p>
              )}
            </div>

            {activeEntry && (
              <div className="space-y-2 rounded-md border border-[#28303b] bg-[#12161b] p-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#e8edf2]">
                    {formatDexId(activeEntry.dexId)} {activeEntry.name}
                  </span>
                  <span className="font-mono text-[11px] text-[#9aa7b6] tabular-nums">
                    {pokemonAssets.getEffectiveHeightMeters(activeEntry.dexId).toFixed(2)} m
                  </span>
                </div>

                {activeForms.length > 1 && (
                  <div className="space-y-1">
                    <label className="text-[10px] text-[#8c99a8]">Forma</label>
                    <select
                      value={activePokemonForm}
                      onChange={(e) => onPokemonFormChange(e.target.value)}
                      className="w-full rounded border border-[#2e3846] bg-[#1b212a] px-2 py-1 text-xs text-[#e8edf2] focus:border-[#d97706] focus:outline-none"
                    >
                      {activeForms.map((f) => (
                        <option key={f.formKey} value={f.formKey}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <p className="text-[11px] leading-relaxed text-[#8c99a8]">
                  In 3D viene caricato automaticamente il modello GLB in scala reale (uomo{' '}
                  {HUMAN_PLAYER_HEIGHT_M.toFixed(2)} m).
                </p>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handlePlayCry(activeEntry.dexId, activePokemonForm)}
                    className="flex items-center justify-center gap-1 rounded border border-[#2e3846] bg-[#1b212a] px-2 py-1.5 text-[11px] font-medium text-[#d6dee7] transition-colors hover:border-[#d97706] hover:text-white"
                    title="Ascolta il verso del Pokémon"
                  >
                    <Volume2 className="h-3 w-3" />
                    Verso
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerGlbUpload(activeEntry.dexId)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded border border-[#2e3846] bg-[#1b212a] px-2 py-1.5 text-[11px] font-medium text-[#d6dee7] transition-colors hover:border-[#d97706] hover:text-white"
                    title="Sostituisci con un file .glb/.gltf locale"
                  >
                    <Upload className="h-3 w-3" />
                    {customGlbUrls[activeEntry.dexId] ? 'Cambia .glb' : 'Override .glb'}
                  </button>
                  {customGlbUrls[activeEntry.dexId] && (
                    <button
                      type="button"
                      onClick={() => onClearCustomGlb(activeEntry.dexId)}
                      className="rounded border border-[#2e3846] bg-[#1b212a] p-1.5 text-[#9aa7b6] transition-colors hover:border-red-400/50 hover:text-red-300"
                      title="Ripristina modello remoto"
                    >
                      <RotateCcw className="h-3 w-3" />
                    </button>
                  )}
                </div>
                {cryStatus === 'missing' && (
                  <p className="text-[10px] text-[#9aa7b6]">Verso audio non disponibile.</p>
                )}
              </div>
            )}
          </section>
        )}

        {activeTool === EditorTool.LIGHT && (
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-[#d6dee7]">Nuova sorgente luminosa</h3>
            <div className="flex flex-wrap gap-2">
              {LIGHT_SWATCHES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onLightColorChange(c)}
                  aria-label={`Colore luce ${c}`}
                  className={`h-7 w-7 rounded-md border-2 transition-transform ${
                    activeLightColor === c ? 'scale-105 border-white' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-[#9aa7b6]">Raggio</span>
                <span className="font-mono text-[#e8edf2] tabular-nums">{activeLightRadius} m</span>
              </div>
              <input
                type="range"
                min={4}
                max={24}
                step={1}
                value={activeLightRadius}
                onChange={(e) => onLightRadiusChange(Number(e.target.value))}
                className="studio-slider w-full"
              />
            </div>
          </section>
        )}

        {activeTool === EditorTool.ZONE && (
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold text-[#d6dee7]">Zone e pericoli dinamici</h3>
            <div className="grid grid-cols-1 gap-1.5">
              {(['trigger', 'fire', 'flood', 'rubble'] as HazardType[]).map((zt) => {
                const meta = HAZARD_META[zt];
                const active = activeZoneType === zt;
                return (
                  <button
                    key={zt}
                    type="button"
                    onClick={() => onZoneTypeChange(zt)}
                    className={`flex items-center gap-2.5 rounded border px-2.5 py-2 text-left text-xs transition-colors ${
                      active
                        ? 'border-[#d97706] bg-[#242b35] text-white'
                        : 'border-[#28303b] bg-[#12161b] text-[#b1bcc9] hover:border-[#3c4858]'
                    }`}
                  >
                    <span
                      className="h-3 w-3 shrink-0 rounded-sm border"
                      style={{ backgroundColor: meta.color2D, borderColor: meta.stroke2D }}
                    />
                    <span>{meta.label}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] leading-relaxed text-[#8c99a8]">
              Clicca sulla mappa 2D per posizionare la zona. Le aree trigger sono visibili solo al Master.
            </p>
          </section>
        )}

        {activeTool === EditorTool.SPAWN && (
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-[#d6dee7]">Punto vista (Spawn)</h3>
            <p className="text-xs leading-relaxed text-[#9aa7b6]">
              Clicca e trascina sulla mappa per posizionare la camera e orientare la visuale in prima persona.
            </p>
            <button
              type="button"
              onClick={onEnterInsideView}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-[#d97706] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#ea8814]"
            >
              <Eye className="h-3.5 w-3.5" />
              Entra da questo punto
            </button>
          </section>
        )}

        {/* Proprietà Pokémon selezionato */}
        {selectedPokemon && (() => {
          const baseHeightM = pokemonAssets.getEffectiveHeightMeters(selectedPokemon.dexId);
          const userScale = selectedPokemon.scale ?? 1.0;
          const finalHeightM = baseHeightM * userScale;
          const maxScaleM = Math.max(HUMAN_PLAYER_HEIGHT_M, finalHeightM, 2.0);
          const pkPct = Math.max(6, Math.round((finalHeightM / maxScaleM) * 100));
          const humanPct = Math.max(6, Math.round((HUMAN_PLAYER_HEIGHT_M / maxScaleM) * 100));
          const displayName =
            selectedPokemon.nickname ||
            selectedEntry?.name ||
            selectedLocalSpecies?.name ||
            `Pokémon #${selectedPokemon.dexId}`;
          const types = selectedEntry?.types?.length
            ? selectedEntry.types
            : selectedLocalSpecies?.types ?? [];
          const pkColor =
            selectedPokemon.shiny && selectedLocalSpecies?.shinyPrimary
              ? selectedLocalSpecies.shinyPrimary
              : selectedLocalSpecies?.primaryColor ?? selectedEntry?.primaryColor ?? '#7b8fa8';
          const formKey = selectedPokemon.form || 'regular';
          const apiId = pokemonAssets.resolveApiIdForForm(selectedPokemon.dexId, formKey);
          const fallbackSpriteUrl = getSpriteUrl(apiId, Boolean(selectedPokemon.shiny));
          const driveIconUrl =
            !selectedPokemon.shiny && formKey === 'regular'
              ? driveAssets.getDriveIconUrl(selectedPokemon.dexId)
              : null;
          const spriteUrl = driveIconUrl ?? fallbackSpriteUrl;
          const hasGlbOverride = Boolean(customGlbUrls[selectedPokemon.dexId]);
          const animMode = selectedPokemon.animMode === 'walk' ? 'walk' : 'idle';

          return (
            <section className="space-y-3 border-t border-[#28303b] pt-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-[#28303b] bg-[#12161b]">
                    <img
                      src={spriteUrl}
                      alt={displayName}
                      className="h-9 w-9 object-contain"
                      style={{ imageRendering: 'pixelated' }}
                      onError={(e) => {
                        const img = e.currentTarget as HTMLImageElement;
                        if (driveIconUrl && img.src !== fallbackSpriteUrl) {
                          img.src = fallbackSpriteUrl;
                        }
                      }}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] text-[#8c99a8] tabular-nums">
                        {formatDexId(selectedPokemon.dexId)}
                      </span>
                      <h3 className="truncate text-xs font-semibold text-[#e8edf2]">
                        {displayName}
                      </h3>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-[#8c99a8]">
                      {types.length > 0 ? types.join(' / ') : 'Caricamento tipi...'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={onDuplicateSelection}
                    className="rounded p-1 text-[#9aa7b6] hover:bg-[#232b36] hover:text-white"
                    title="Duplica Pokémon (Ctrl+D)"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={onDeleteSelection}
                    className="rounded p-1 text-[#9aa7b6] hover:bg-red-500/15 hover:text-red-300"
                    title="Rimuovi Pokémon"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Forma alternativa */}
              {selectedForms.length > 1 && (
                <div className="space-y-1">
                  <label className="text-[11px] text-[#9aa7b6]">Forma alternativa</label>
                  <select
                    value={formKey}
                    onChange={(e) => {
                      const nextForm = e.target.value;
                      onPushUndoSnapshot();
                      onMapChange((prev) => ({
                        ...prev,
                        pokemon: (prev.pokemon ?? []).map((pk) =>
                          pk.id === selectedPokemon.id ? { ...pk, form: nextForm } : pk
                        ),
                      }));
                    }}
                    className="w-full rounded border border-[#28303b] bg-[#12161b] px-2 py-1.5 text-xs text-[#e8edf2] focus:border-[#d97706] focus:outline-none"
                  >
                    {selectedForms.map((f) => (
                      <option key={f.formKey} value={f.formKey}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Confronto altezza reale vs umano 1.70 m */}
              <div className="space-y-2 rounded-md border border-[#28303b] bg-[#12161b] p-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#9aa7b6]">Altezza effettiva</span>
                  <span className="font-mono text-[#e8edf2] tabular-nums">
                    {(finalHeightM / HUMAN_PLAYER_HEIGHT_M).toFixed(2)}× umano
                  </span>
                </div>
                <div className="space-y-1.5">
                  <div className="space-y-0.5">
                    <div className="flex justify-between text-[10px] text-[#b1bcc9]">
                      <span>{displayName}</span>
                      <span className="font-mono tabular-nums">{finalHeightM.toFixed(2)} m</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-sm bg-[#1e242e]">
                      <div
                        className="h-full rounded-sm transition-all"
                        style={{ width: `${pkPct}%`, backgroundColor: pkColor }}
                      />
                    </div>
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex justify-between text-[10px] text-[#9aa7b6]">
                      <span>Giocatore umano</span>
                      <span className="font-mono tabular-nums">{HUMAN_PLAYER_HEIGHT_M.toFixed(2)} m</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-sm bg-[#1e242e]">
                      <div
                        className="h-full rounded-sm bg-[#60a5fa]"
                        style={{ width: `${humanPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Scala manuale */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9aa7b6]">Scala manuale</span>
                  <span className="font-mono text-[#e8edf2] tabular-nums">
                    {userScale.toFixed(2)}× ({finalHeightM.toFixed(2)} m)
                  </span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={4.0}
                  step={0.05}
                  value={userScale}
                  onMouseDown={onPushUndoSnapshot}
                  onChange={(e) => {
                    const nextScale = Number(e.target.value);
                    onMapChange((prev) => ({
                      ...prev,
                      pokemon: (prev.pokemon ?? []).map((pk) =>
                        pk.id === selectedPokemon.id ? { ...pk, scale: nextScale } : pk
                      ),
                    }));
                  }}
                  className="studio-slider w-full"
                />
              </div>

              {/* Rotazione */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9aa7b6]">Rotazione</span>
                  <span className="font-mono text-[#e8edf2] tabular-nums">
                    {Math.round((selectedPokemon.rotation * 180) / Math.PI)}°
                  </span>
                </div>
                <input
                  type="range"
                  min={-Math.PI}
                  max={Math.PI}
                  step={0.05}
                  value={selectedPokemon.rotation}
                  onMouseDown={onPushUndoSnapshot}
                  onChange={(e) => {
                    const rot = Number(e.target.value);
                    onMapChange((prev) => ({
                      ...prev,
                      pokemon: (prev.pokemon ?? []).map((pk) =>
                        pk.id === selectedPokemon.id ? { ...pk, rotation: rot } : pk
                      ),
                    }));
                  }}
                  className="studio-slider w-full"
                />
              </div>

              {/* Animazione 3D: Riposo / Camminata */}
              <div className="space-y-1.5">
                <span className="text-xs text-[#9aa7b6]">Animazione 3D</span>
                <div className="grid grid-cols-2 gap-1 rounded-md border border-[#28303b] bg-[#12161b] p-0.5">
                  {(['idle', 'walk'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        onPushUndoSnapshot();
                        onMapChange((prev) => ({
                          ...prev,
                          pokemon: (prev.pokemon ?? []).map((pk) =>
                            pk.id === selectedPokemon.id ? { ...pk, animMode: mode } : pk
                          ),
                        }));
                      }}
                      className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
                        animMode === mode
                          ? 'bg-[#d97706] text-white'
                          : 'text-[#9aa7b6] hover:text-white'
                      }`}
                    >
                      {mode === 'idle' ? 'Riposo' : 'Camminata'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Azioni rapide: Shiny, Verso, GLB */}
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onPushUndoSnapshot();
                    onMapChange((prev) => ({
                      ...prev,
                      pokemon: (prev.pokemon ?? []).map((pk) =>
                        pk.id === selectedPokemon.id ? { ...pk, shiny: !pk.shiny } : pk
                      ),
                    }));
                  }}
                  className={`flex items-center justify-center gap-1 rounded border px-1.5 py-1.5 text-[11px] font-medium transition-colors ${
                    selectedPokemon.shiny
                      ? 'border-[#d97706] bg-[#d97706]/20 text-amber-200'
                      : 'border-[#28303b] bg-[#12161b] text-[#b1bcc9] hover:border-[#3c4858]'
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  Shiny
                </button>
                <button
                  type="button"
                  onClick={() => void handlePlayCry(selectedPokemon.dexId, formKey)}
                  className="flex items-center justify-center gap-1 rounded border border-[#28303b] bg-[#12161b] px-1.5 py-1.5 text-[11px] font-medium text-[#d6dee7] transition-colors hover:border-[#d97706] hover:text-white"
                  title="Riproduci verso del Pokémon"
                >
                  <Volume2 className="h-3 w-3" />
                  Verso
                </button>
                <button
                  type="button"
                  onClick={() => triggerGlbUpload(selectedPokemon.dexId)}
                  className="flex items-center justify-center gap-1 rounded border border-[#28303b] bg-[#12161b] px-1.5 py-1.5 text-[11px] font-medium text-[#d6dee7] transition-colors hover:border-[#d97706] hover:text-white"
                  title="Carica modello .glb/.gltf locale"
                >
                  <Upload className="h-3 w-3" />
                  {hasGlbOverride ? 'Cambia' : 'GLB'}
                </button>
              </div>
              {cryStatus === 'missing' && (
                <p className="text-[10px] text-[#9aa7b6]">Verso audio non disponibile per questa forma.</p>
              )}
              {cryStatus === 'blocked' && (
                <p className="text-[10px] text-amber-300/90">Audio bloccato dal browser.</p>
              )}
              {/* Visibilità e Stato addormentato (Living World) */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onPushUndoSnapshot();
                    onMapChange((prev) => ({
                      ...prev,
                      pokemon: (prev.pokemon ?? []).map((pk) =>
                        pk.id === selectedPokemon.id
                          ? { ...pk, visible: pk.visible === false ? true : false }
                          : pk
                      ),
                    }));
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                    selectedPokemon.visible === false
                      ? 'border-red-500/50 bg-red-500/15 text-red-200'
                      : 'border-[#28303b] bg-[#12161b] text-[#d6dee7] hover:border-[#3c4858]'
                  }`}
                >
                  {selectedPokemon.visible === false ? (
                    <>
                      <EyeOff className="h-3 w-3" />
                      Nascosto
                    </>
                  ) : (
                    <>
                      <Eye className="h-3 w-3" />
                      Visibile
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onPushUndoSnapshot();
                    onMapChange((prev) => ({
                      ...prev,
                      pokemon: (prev.pokemon ?? []).map((pk) =>
                        pk.id === selectedPokemon.id
                          ? {
                              ...pk,
                              asleep: !pk.asleep,
                              animMode: !pk.asleep ? 'idle' : pk.animMode,
                              targetX: !pk.asleep ? undefined : pk.targetX,
                              targetY: !pk.asleep ? undefined : pk.targetY,
                            }
                          : pk
                      ),
                    }));
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                    selectedPokemon.asleep
                      ? 'border-indigo-400/60 bg-indigo-500/20 text-indigo-200'
                      : 'border-[#28303b] bg-[#12161b] text-[#9aa7b6] hover:border-[#3c4858]'
                  }`}
                >
                  <Moon className="h-3 w-3" />
                  {selectedPokemon.asleep ? 'Dormiente' : 'Sveglio'}
                </button>
              </div>
              {hasGlbOverride && (
                <button
                  type="button"
                  onClick={() => onClearCustomGlb(selectedPokemon.dexId)}
                  className="flex w-full items-center justify-center gap-1.5 rounded border border-[#28303b] bg-[#12161b] px-2 py-1 text-[11px] text-[#9aa7b6] hover:border-red-400/40 hover:text-red-300"
                >
                  <RotateCcw className="h-3 w-3" />
                  Ripristina modello remoto GLB
                </button>
              )}
            </section>
          );
        })()}

        {/* Proprietà oggetto selezionato */}
        {selectedProp && (
          <section className="space-y-3 border-t border-[#28303b] pt-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#e8edf2]">
                {PROP_MAP[selectedProp.type].label}
              </h3>
              <button
                type="button"
                onClick={onDeleteSelection}
                className="rounded p-1 text-[#9aa7b6] hover:bg-red-500/15 hover:text-red-300"
                title="Elimina oggetto"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-[#9aa7b6]">Rotazione</span>
                <span className="font-mono text-[#e8edf2] tabular-nums">
                  {Math.round((selectedProp.rotation * 180) / Math.PI)}°
                </span>
              </div>
              <input
                type="range"
                min={-Math.PI}
                max={Math.PI}
                step={0.05}
                value={selectedProp.rotation}
                onMouseDown={onPushUndoSnapshot}
                onChange={(e) => {
                  const rot = Number(e.target.value);
                  onMapChange((prev) => ({
                    ...prev,
                    props: prev.props.map((p) => (p.id === selectedProp.id ? { ...p, rotation: rot } : p)),
                  }));
                }}
                className="studio-slider w-full"
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-[#9aa7b6]">Scala</span>
                <span className="font-mono text-[#e8edf2] tabular-nums">
                  {selectedProp.scale.toFixed(2)}×
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={1.9}
                step={0.05}
                value={selectedProp.scale}
                onMouseDown={onPushUndoSnapshot}
                onChange={(e) => {
                  const sc = Number(e.target.value);
                  onMapChange((prev) => ({
                    ...prev,
                    props: prev.props.map((p) => (p.id === selectedProp.id ? { ...p, scale: sc } : p)),
                  }));
                }}
                className="studio-slider w-full"
              />
            </div>
            {selectedProp.type === PropType.DOOR_BULKHEAD && (
              <div className="space-y-1.5 pt-1">
                <span className="text-xs text-[#9aa7b6]">Stato porta</span>
                <div className="grid grid-cols-3 gap-1 rounded-md border border-[#28303b] bg-[#12161b] p-0.5">
                  {(
                    [
                      { id: 'open', label: 'Aperta' },
                      { id: 'closed', label: 'Chiusa' },
                      { id: 'locked', label: 'Bloccata' },
                    ] as const
                  ).map((st) => {
                    const current = selectedProp.state ?? 'closed';
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          onPushUndoSnapshot();
                          onMapChange((prev) => ({
                            ...prev,
                            props: prev.props.map((p) =>
                              p.id === selectedProp.id ? { ...p, state: st.id } : p
                            ),
                          }));
                        }}
                        className={`rounded px-1.5 py-1 text-[11px] font-medium transition-colors ${
                          current === st.id
                            ? st.id === 'open'
                              ? 'bg-emerald-600 text-white'
                              : st.id === 'locked'
                                ? 'bg-red-600 text-white'
                                : 'bg-[#d97706] text-white'
                            : 'text-[#9aa7b6] hover:text-white'
                        }`}
                      >
                        {st.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Modello 3D Switch personalizzato per singolo oggetto */}
            <div className="space-y-1.5 border-t border-[#28303b] pt-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#9aa7b6]">Modello 3D Switch</span>
                {selectedProp.customAssetId && (
                  <button
                    type="button"
                    onClick={() => {
                      onPushUndoSnapshot();
                      onMapChange((prev) => ({
                        ...prev,
                        props: prev.props.map((p) =>
                          p.id === selectedProp.id
                            ? { ...p, customAssetId: undefined, label: undefined }
                            : p
                        ),
                      }));
                    }}
                    className="text-sky-300 hover:text-white"
                  >
                    Ripristina
                  </button>
                )}
              </div>
              <select
                value={selectedProp.customAssetId ?? ''}
                onChange={(e) => {
                  const nextAssetId = e.target.value || undefined;
                  if (nextAssetId) {
                    void customMapAssets.ensureParsed(nextAssetId);
                  }
                  const meta = nextAssetId ? customMapAssets.getAssetMeta(nextAssetId) : null;
                  onPushUndoSnapshot();
                  onMapChange((prev) => ({
                    ...prev,
                    props: prev.props.map((p) =>
                      p.id === selectedProp.id
                        ? { ...p, customAssetId: nextAssetId, label: meta?.name }
                        : p
                    ),
                  }));
                }}
                className="w-full rounded border border-[#28303b] bg-[#12161b] px-2 py-1 text-xs text-[#e8edf2] focus:border-[#d97706] focus:outline-none"
              >
                <option value="">Modello 3D integrato ({PROP_MAP[selectedProp.type].label})</option>
                <optgroup label="Libreria privata (Let's Go)">
                  {DRIVE_3D_ITEMS.filter(
                    (item) => item.category === 'props' || item.category === 'doors'
                  ).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </optgroup>
                {importedMapAssets.length > 0 && (
                  <optgroup label="Importati locali">
                    {importedMapAssets.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.ext.toUpperCase()})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <button
                type="button"
                disabled={assetImportBusy}
                onClick={() => triggerMapAssetUpload({ mode: 'singleProp', propId: selectedProp.id })}
                className="flex w-full items-center justify-center gap-1.5 rounded border border-[#28303b] bg-[#12161b] px-2 py-1 text-[11px] text-[#d6dee7] transition-colors hover:border-[#d97706] hover:text-white"
              >
                <Upload className="h-3 w-3" />
                Assegna .zip / .dae / .fbx / .glb
              </button>
            </div>
          </section>
        )}

        {/* Proprietà luce selezionata */}
        {selectedLight && (
          <section className="space-y-3 border-t border-[#28303b] pt-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#e8edf2]">Luce selezionata</h3>
              <button
                type="button"
                onClick={onDeleteSelection}
                className="rounded p-1 text-[#9aa7b6] hover:bg-red-500/15 hover:text-red-300"
                title="Elimina luce"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {LIGHT_SWATCHES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    onPushUndoSnapshot();
                    onMapChange((prev) => ({
                      ...prev,
                      lights: prev.lights.map((l) => (l.id === selectedLight.id ? { ...l, color: c } : l)),
                    }));
                  }}
                  className={`h-6 w-6 rounded border-2 ${
                    selectedLight.color === c ? 'border-white' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-[#9aa7b6]">Raggio</span>
                <span className="font-mono text-[#e8edf2] tabular-nums">{selectedLight.radius} m</span>
              </div>
              <input
                type="range"
                min={3}
                max={26}
                step={1}
                value={selectedLight.radius}
                onMouseDown={onPushUndoSnapshot}
                onChange={(e) => {
                  const r = Number(e.target.value);
                  onMapChange((prev) => ({
                    ...prev,
                    lights: prev.lights.map((l) => (l.id === selectedLight.id ? { ...l, radius: r } : l)),
                  }));
                }}
                className="studio-slider w-full"
              />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-[#9aa7b6]">Altezza</span>
                <span className="font-mono text-[#e8edf2] tabular-nums">
                  {selectedLight.height.toFixed(1)} m
                </span>
              </div>
              <input
                type="range"
                min={0.4}
                max={4.0}
                step={0.1}
                value={selectedLight.height}
                onMouseDown={onPushUndoSnapshot}
                onChange={(e) => {
                  const h = Number(e.target.value);
                  onMapChange((prev) => ({
                    ...prev,
                    lights: prev.lights.map((l) => (l.id === selectedLight.id ? { ...l, height: h } : l)),
                  }));
                }}
                className="studio-slider w-full"
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  onPushUndoSnapshot();
                  onMapChange((prev) => ({
                    ...prev,
                    lights: prev.lights.map((l) =>
                      l.id === selectedLight.id
                        ? { ...l, enabled: l.enabled === false ? true : false }
                        : l
                    ),
                  }));
                }}
                className={`rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                  selectedLight.enabled === false
                    ? 'border-[#28303b] bg-[#12161b] text-[#8c99a8]'
                    : 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                }`}
              >
                {selectedLight.enabled === false ? 'Spenta' : 'Accesa'}
              </button>
              <select
                value={selectedLight.role ?? (selectedLight.flicker ? 'fire' : 'normal')}
                onChange={(e) => {
                  const role = e.target.value as LightRole;
                  onPushUndoSnapshot();
                  onMapChange((prev) => ({
                    ...prev,
                    lights: prev.lights.map((l) =>
                      l.id === selectedLight.id ? { ...l, role } : l
                    ),
                  }));
                }}
                className="rounded border border-[#28303b] bg-[#12161b] px-2 py-1 text-[11px] text-[#e8edf2] focus:border-[#d97706] focus:outline-none"
              >
                {(Object.keys(LIGHT_ROLE_META) as LightRole[]).map((rk) => (
                  <option key={rk} value={rk}>
                    {LIGHT_ROLE_META[rk].label}
                  </option>
                ))}
              </select>
            </div>
          </section>
        )}

        {/* Proprietà zona dinamica / pericolo selezionata */}
        {selectedZone && (
          <section className="space-y-3 border-t border-[#28303b] pt-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#e8edf2]">
                {HAZARD_META[selectedZone.type].label}
              </h3>
              <button
                type="button"
                onClick={onDeleteSelection}
                className="rounded p-1 text-[#9aa7b6] hover:bg-red-500/15 hover:text-red-300"
                title="Elimina zona"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <input
              type="text"
              value={selectedZone.label}
              onChange={(e) => {
                const label = e.target.value;
                onMapChange((prev) => ({
                  ...prev,
                  zones: (prev.zones ?? []).map((z) =>
                    z.id === selectedZone.id ? { ...z, label } : z
                  ),
                }));
              }}
              className="w-full rounded border border-[#28303b] bg-[#12161b] px-2.5 py-1.5 text-xs text-[#e8edf2] focus:border-[#d97706] focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-[#9aa7b6]">
                  <span>Largh.</span>
                  <span className="font-mono tabular-nums">{selectedZone.w}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={14}
                  step={1}
                  value={selectedZone.w}
                  onMouseDown={onPushUndoSnapshot}
                  onChange={(e) => {
                    const w = Number(e.target.value);
                    onMapChange((prev) => ({
                      ...prev,
                      zones: (prev.zones ?? []).map((z) =>
                        z.id === selectedZone.id ? { ...z, w } : z
                      ),
                    }));
                  }}
                  className="studio-slider w-full"
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-[#9aa7b6]">
                  <span>Alt.</span>
                  <span className="font-mono tabular-nums">{selectedZone.h}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={14}
                  step={1}
                  value={selectedZone.h}
                  onMouseDown={onPushUndoSnapshot}
                  onChange={(e) => {
                    const h = Number(e.target.value);
                    onMapChange((prev) => ({
                      ...prev,
                      zones: (prev.zones ?? []).map((z) =>
                        z.id === selectedZone.id ? { ...z, h } : z
                      ),
                    }));
                  }}
                  className="studio-slider w-full"
                />
              </div>
            </div>
            <div className="space-y-1.5 text-xs">
              <label className="flex cursor-pointer items-center justify-between rounded px-1 py-0.5 text-[#b1bcc9] hover:bg-[#1e242c]">
                <span>Attiva</span>
                <input
                  type="checkbox"
                  checked={selectedZone.active}
                  onChange={(e) => {
                    onPushUndoSnapshot();
                    const active = e.target.checked;
                    onMapChange((prev) => ({
                      ...prev,
                      zones: (prev.zones ?? []).map((z) =>
                        z.id === selectedZone.id ? { ...z, active } : z
                      ),
                    }));
                  }}
                  className="accent-[#d97706]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between rounded px-1 py-0.5 text-[#b1bcc9] hover:bg-[#1e242c]">
                <span>Blocca movimento</span>
                <input
                  type="checkbox"
                  checked={selectedZone.blocksMovement}
                  onChange={(e) => {
                    onPushUndoSnapshot();
                    const blocksMovement = e.target.checked;
                    onMapChange((prev) => ({
                      ...prev,
                      zones: (prev.zones ?? []).map((z) =>
                        z.id === selectedZone.id ? { ...z, blocksMovement } : z
                      ),
                    }));
                  }}
                  className="accent-[#d97706]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between rounded px-1 py-0.5 text-[#b1bcc9] hover:bg-[#1e242c]">
                <span>Blocca luce / LOS</span>
                <input
                  type="checkbox"
                  checked={selectedZone.blocksLight}
                  onChange={(e) => {
                    onPushUndoSnapshot();
                    const blocksLight = e.target.checked;
                    onMapChange((prev) => ({
                      ...prev,
                      zones: (prev.zones ?? []).map((z) =>
                        z.id === selectedZone.id ? { ...z, blocksLight } : z
                      ),
                    }));
                  }}
                  className="accent-[#d97706]"
                />
              </label>
            </div>
          </section>
        )}

        {selection?.kind === 'spawn' && (
          <section className="space-y-3 border-t border-[#28303b] pt-4">
            <h3 className="text-xs font-semibold text-[#e8edf2]">Orientamento camera</h3>
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-[#9aa7b6]">Direzione</span>
                <span className="font-mono text-[#e8edf2] tabular-nums">
                  {Math.round(((-map.spawn.yaw * 180) / Math.PI + 360) % 360)}°
                </span>
              </div>
              <input
                type="range"
                min={-Math.PI}
                max={Math.PI}
                step={0.05}
                value={map.spawn.yaw}
                onMouseDown={onPushUndoSnapshot}
                onChange={(e) => {
                  const yaw = Number(e.target.value);
                  onMapChange((prev) => ({ ...prev, spawn: { ...prev.spawn, yaw } }));
                }}
                className="studio-slider w-full"
              />
            </div>
            <button
              type="button"
              onClick={onEnterInsideView}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-[#283240] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#344153]"
            >
              <Eye className="h-3.5 w-3.5" />
              Apri visuale interna 3D
            </button>
          </section>
        )}

        {/* Livelli di visualizzazione 2D */}
        <section className="space-y-2 border-t border-[#28303b] pt-4">
          <h3 className="text-xs font-semibold text-[#d6dee7]">Livelli planimetria</h3>
          <div className="space-y-1.5 text-xs">
            <label className="flex cursor-pointer items-center justify-between rounded px-1 py-1 text-[#b1bcc9] hover:bg-[#1e242c]">
              <span>Griglia tattica</span>
              <input
                type="checkbox"
                checked={showGrid}
                onChange={onToggleGrid}
                className="accent-[#d97706]"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded px-1 py-1 text-[#b1bcc9] hover:bg-[#1e242c]">
              <span>Curve di livello</span>
              <input
                type="checkbox"
                checked={showContours}
                onChange={onToggleContours}
                className="accent-[#d97706]"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded px-1 py-1 text-[#b1bcc9] hover:bg-[#1e242c]">
              <span>Raggi luminosi</span>
              <input
                type="checkbox"
                checked={showLights}
                onChange={onToggleLights}
                className="accent-[#d97706]"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded px-1 py-1 text-[#b1bcc9] hover:bg-[#1e242c]">
              <span>Nebbia LOS / Visibilità</span>
              <input
                type="checkbox"
                checked={showFog}
                onChange={onToggleFog}
                className="accent-[#d97706]"
              />
            </label>
          </div>
        </section>

        {viewRole === 'master' && (
          <section className="space-y-2 border-t border-[#28303b] pt-4">
            <h3 className="text-xs font-semibold text-[#d6dee7]">Living World (rapido)</h3>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onQuickEnvPatch({ blackout: !env.blackout })}
                className={`flex items-center justify-center gap-1 rounded border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                  env.blackout
                    ? 'border-red-500/60 bg-red-500/20 text-red-200'
                    : 'border-[#28303b] bg-[#12161b] text-[#b1bcc9] hover:border-[#3c4858]'
                }`}
              >
                <LightbulbOff className="h-3 w-3" />
                Blackout
              </button>
              <button
                type="button"
                onClick={() => onQuickEnvPatch({ emergencyLights: !env.emergencyLights })}
                className={`flex items-center justify-center gap-1 rounded border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                  env.emergencyLights
                    ? 'border-[#d97706] bg-[#d97706]/20 text-amber-200'
                    : 'border-[#28303b] bg-[#12161b] text-[#b1bcc9] hover:border-[#3c4858]'
                }`}
              >
                <Siren className="h-3 w-3" />
                Emergenza
              </button>
            </div>

          </section>
        )}

        {/* Parametri griglia VTT */}
        <section className="space-y-2 border-t border-[#28303b] pt-4">
          <h3 className="text-xs font-semibold text-[#d6dee7]">Scala metrica VTT</h3>
          <div className="flex justify-between text-xs text-[#9aa7b6]">
            <span>Metri per cella</span>
            <span className="font-mono text-[#e8edf2] tabular-nums">
              {map.grid.cellSizeMeters.toFixed(1)} m
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={3}
            step={0.5}
            value={map.grid.cellSizeMeters}
            onChange={(e) => {
              const s = Number(e.target.value);
              onMapChange((prev) => ({ ...prev, grid: { ...prev.grid, cellSizeMeters: s } }));
            }}
            className="studio-slider w-full"
          />
          <p className="text-[11px] text-[#7c8a9b]">
            Dimensione mappa:{' '}
            <span className="font-mono tabular-nums text-[#b1bcc9]">
              {(map.grid.cols * map.grid.cellSizeMeters).toFixed(0)}×{(map.grid.rows * map.grid.cellSizeMeters).toFixed(0)} m
            </span>
          </p>
        </section>
      </div>
    </aside>
  );
};
