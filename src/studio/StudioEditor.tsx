import {stageAsset} from './library';
import {getEnvironment} from './vtt/livingWorld';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Editor2D, SelectionTarget } from './components/Editor2D';
import { Inspector } from './components/Inspector';
import { Toolbar } from './components/Toolbar';
import { ToolRail } from './components/ToolRail';
import { Viewport3D } from './components/Viewport3D';
import { VttModal } from './components/VttModal';
import { generateMapByBiome } from './vtt/generators';
import { pokemonAssets } from './vtt/pokemonAssets';
import { customMapAssets } from './vtt/customMapAssets';
import {
  BIOME_META,
  BiomeType,
  createUid,
  EditorTool,
  ElevationBrushMode,
  EnvironmentState,
  HazardType,
  LivingEvent,
  PROP_CATALOG,
  PropType,
  TerrainType,
  validateVttMap,
  ViewMode,
  ViewRole,
  VttMapDocument,
  WallType,
} from './vtt/schema';
const MAX_HISTORY = 35;
export default function StudioEditor({initial,preview,onEdit}:{initial:VttMapDocument;preview:boolean;onEdit:(m:VttMapDocument)=>void}) {

  const [map, setMap] = useState<VttMapDocument>(initial);
  const [viewMode, setViewMode] = useState<ViewMode>(ViewMode.PLAN_2D);
  const [activeTool, setActiveTool] = useState<EditorTool>(EditorTool.SELECT);
  const [brushSize, setBrushSize] = useState<number>(2);
  const [floor,setFloor]=useState<string|null>(null),[wall,setWall]=useState<string|null>(null);
  const [activeTerrain, setActiveTerrain] = useState<TerrainType>(() => BIOME_META[map.biome].defaultTerrain);
  const [activeWall, setActiveWall] = useState<WallType>(() => {
    const def = BIOME_META[map.biome].defaultWall;
    return def === WallType.NONE ? WallType.CLIFF : def;
  });
  const [activeProp, setActiveProp] = useState<PropType>(() => {
    const match = PROP_CATALOG.find((p) => p.biomes.includes(map.biome));
    return match ? match.id : PropType.BOULDER;
  });
  const [activePokemonDexId, setActivePokemonDexId] = useState<number>(25);
  const [activePokemonForm, setActivePokemonForm] = useState<string>('regular');
  const [activePokemonShiny, setActivePokemonShiny] = useState<boolean>(false);
  const [activeCustomPropAssetId, setActiveCustomPropAssetId] = useState<string | null>(null);
  const [customAssetVersion, setCustomAssetVersion] = useState<number>(0);
  const [pokemonCatalogVersion, setPokemonCatalogVersion] = useState<number>(0);
  const [customGlbUrls, setCustomGlbUrls] = useState<Record<number, string>>({});
  const customGlbUrlsRef = useRef<Record<number, string>>({});
  customGlbUrlsRef.current = customGlbUrls;
  const [activeElevationMode, setActiveElevationMode] = useState<ElevationBrushMode>('raise');
  const [activeLightColor, setActiveLightColor] = useState<string>('#fbbf24');
  const [activeLightRadius, setActiveLightRadius] = useState<number>(11);

  const [showGrid, setShowGrid] = useState(true);
  const [showLights, setShowLights] = useState(true);
  const [showContours, setShowContours] = useState(true);
  const [showFog, setShowFog] = useState(false);
  const [viewRole, setViewRole] = useState<ViewRole>(preview?'player':'master');
  const [activeZoneType, setActiveZoneType] = useState<HazardType>('trigger');
  const [selection, setSelection] = useState<SelectionTarget>(null);
  const [vttModalOpen, setVttModalOpen] = useState(false);

  const [undoStack, setUndoStack] = useState<VttMapDocument[]>([]);
  const [redoStack, setRedoStack] = useState<VttMapDocument[]>([]);
  const mapRef = useRef(map);
  mapRef.current=map;
  useEffect(()=>{if(!preview)onEdit(map)},[map,preview,onEdit]);
  useEffect(()=>{if(preview)setMap(initial)},[initial,preview]);
  useEffect(()=>{customGlbUrlsRef.current=customGlbUrls},[customGlbUrls]);
  useEffect(()=>()=>{Object.values(customGlbUrlsRef.current).forEach(url=>URL.revokeObjectURL(url))},[]);
  mapRef.current = map;
  useEffect(() => {
    const unsub = pokemonAssets.onCatalogChange(() => {
      setPokemonCatalogVersion((v) => v + 1);
    });
    const unsubCustom = customMapAssets.onChange(() => {
      setCustomAssetVersion((v) => v + 1);
      setActiveCustomPropAssetId((prev) => (prev && !customMapAssets.getAssetMeta(prev) ? null : prev));
    });
    void pokemonAssets.ensureFullCatalogLoaded();
    void customMapAssets.ensureInitialized();
    return () => {
      unsub();
      unsubCustom();
    };
  }, []);
  const handleUploadCustomGlb = useCallback(async(dexId: number, file: File) => {
    stageAsset('models/'+dexId+'.glb',new Uint8Array(await file.arrayBuffer()));
    const objectUrl = URL.createObjectURL(file);
    setCustomGlbUrls((prev) => {
      const old = prev[dexId];
      if (old) URL.revokeObjectURL(old);
      return { ...prev, [dexId]: objectUrl };
    });
  }, []);

  const handleClearCustomGlb = useCallback((dexId: number) => {
    stageAsset('models/'+dexId+'.glb');
    setCustomGlbUrls((prev) => {
      const old = prev[dexId];
      if (!old) return prev;
      URL.revokeObjectURL(old);
      const next = { ...prev };
      delete next[dexId];
      return next;
    });
  }, []);

  const pushUndoSnapshot = useCallback(() => {
    setUndoStack((prev) => {
      const next = [...prev, mapRef.current];
      return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
    });
    setRedoStack([]);
  }, []);

  const handleMapChange = useCallback(
    (updater: (prev: VttMapDocument) => VttMapDocument, recordUndo = false) => {
      if (recordUndo) {
        pushUndoSnapshot();
      }
      setMap((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        return { ...next, updatedAt: new Date().toISOString() };
      });
    },
    [pushUndoSnapshot]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r, mapRef.current]);
      setMap(last);
      setSelection(null);
      return prev.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setUndoStack((u) => [...u, mapRef.current]);
      setMap(last);
      setSelection(null);
      return prev.slice(0, -1);
    });
  }, []);

  const applyBiomeDefaults = useCallback((biome: BiomeType) => {
    const meta = BIOME_META[biome];
    setFloor(null);setWall(null);
    setActiveTerrain(meta.defaultTerrain);
    setActiveWall(meta.defaultWall === WallType.NONE ? WallType.CLIFF : meta.defaultWall);
    const firstProp = PROP_CATALOG.find((p) => p.biomes.includes(biome));
    if (firstProp) setActiveProp(firstProp.id);
  }, []);

  const handleSelectBiome = useCallback(
    (biome: BiomeType) => {
      pushUndoSnapshot();
      const seed = biome === BiomeType.CAVE ? 42 : biome === BiomeType.STATION ? 108 : biome === BiomeType.MOUNTAIN ? 77 : 213;
      const next = generateMapByBiome(biome, seed);
      setMap(next);
      setSelection(null);
      applyBiomeDefaults(biome);
    },
    [pushUndoSnapshot, applyBiomeDefaults]
  );

  const handleRegenerate = useCallback(() => {
    pushUndoSnapshot();
    const seed = Math.floor(Math.random() * 99999);
    const next = generateMapByBiome(mapRef.current.biome, seed);
    setMap(next);
    setSelection(null);
  }, [pushUndoSnapshot]);

  const handleSelectPokemonDex = useCallback((dexId: number) => {
    setActivePokemonDexId(dexId);
    setActivePokemonForm('regular');
    void pokemonAssets.fetchSpeciesDetails(dexId);
  }, []);

  const handleDuplicateSelection = useCallback(() => {
    if (!selection || selection.kind !== 'pokemon') return;
    const current = (mapRef.current.pokemon ?? []).find((pk) => pk.id === selection.id);
    if (!current) return;
    pushUndoSnapshot();
    const copy = {
      ...current,
      id: createUid('pk'),
      x: Number(Math.min(mapRef.current.grid.cols - 0.5, current.x + 0.85).toFixed(2)),
      y: Number(Math.min(mapRef.current.grid.rows - 0.5, current.y + 0.85).toFixed(2)),
    };
    setMap((prev) => ({
      ...prev,
      pokemon: [...(prev.pokemon ?? []), copy],
      updatedAt: new Date().toISOString(),
    }));
    setSelection({ kind: 'pokemon', id: copy.id });
  }, [selection, pushUndoSnapshot]);

  const handleDeleteSelection = useCallback(() => {
    if (!selection || selection.kind === 'spawn') return;
    pushUndoSnapshot();
    if (selection.kind === 'prop') {
      setMap((prev) => ({ ...prev, props: prev.props.filter((p) => p.id !== selection.id) }));
    } else if (selection.kind === 'light') {
      setMap((prev) => ({ ...prev, lights: prev.lights.filter((l) => l.id !== selection.id) }));
    } else if (selection.kind === 'pokemon') {
      setMap((prev) => ({
        ...prev,
        pokemon: (prev.pokemon ?? []).filter((pk) => pk.id !== selection.id),
      }));
    } else if (selection.kind === 'zone') {
      setMap((prev) => ({
        ...prev,
        zones: (prev.zones ?? []).filter((z) => z.id !== selection.id),
      }));
    }
    setSelection(null);
  }, [selection, pushUndoSnapshot]);

  const handleUpdateAtmosphere = useCallback(
    (patch: Partial<VttMapDocument['atmosphere']>) => {
      setMap((prev) => ({
        ...prev,
        atmosphere: { ...prev.atmosphere, ...patch },
        updatedAt: new Date().toISOString(),
      }));
    },
    []
  );

  const handleSaveSpawnFromPose = useCallback(
    (cellX: number, cellY: number, yaw: number) => {
      pushUndoSnapshot();
      setMap((prev) => ({
        ...prev,
        spawn: { x: cellX, y: cellY, yaw },
        updatedAt: new Date().toISOString(),
      }));
    },
    [pushUndoSnapshot]
  );

  const handleImportMap = useCallback(
    (next: VttMapDocument) => {
      delete next.zones;delete next.events;
      pushUndoSnapshot();
      setMap(next);
      setSelection(null);
      applyBiomeDefaults(next.biome);
    },
    [pushUndoSnapshot, applyBiomeDefaults]
  );

  const handleQuickEnvPatch = useCallback((patch: Partial<EnvironmentState>) => {
    setMap((prev) => ({
      ...prev,
      environment: { ...getEnvironment(prev), ...patch },
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if(preview)return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z')
      ) {
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && viewMode === ViewMode.PLAN_2D) {
        e.preventDefault();
        handleDuplicateSelection();
      } else if (e.key === '1') {
        setViewMode(ViewMode.PLAN_2D);
      } else if (e.key === '2') {
        setViewMode(ViewMode.ORBIT_3D);
      } else if (e.key === '3') {
        setViewMode(ViewMode.INSIDE_3D);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && viewMode === ViewMode.PLAN_2D) {
        handleDeleteSelection();
        if (vttModalOpen) setVttModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, handleDuplicateSelection, handleDeleteSelection, viewMode, vttModalOpen]);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#0f1216]">
      {preview ? <div className="flex gap-2 p-2">{([ViewMode.PLAN_2D,ViewMode.ORBIT_3D,ViewMode.INSIDE_3D]).map((v,i)=><button className="rounded border border-cyan-700 px-3" key={v} onClick={()=>setViewMode(v)}>{["2D","3D","Prima persona"][i]}</button>)}</div> : <Toolbar
        mapName={map.name}
        biome={map.biome}
        viewMode={viewMode}
        viewRole={viewRole}
        blackoutActive={getEnvironment(map).blackout}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onSelectBiome={handleSelectBiome}
        onSelectViewMode={setViewMode}
        onSelectViewRole={(role) => {
          setViewRole(role);
          if (role === 'player') setShowFog(true);
        }}
        onRename={(name) => handleMapChange((prev) => ({ ...prev, name }))}
        onRegenerate={handleRegenerate}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenVttModal={() => setVttModalOpen(true)}
      />}

      <main className="flex min-h-0 flex-1 overflow-hidden">
        {viewMode === ViewMode.PLAN_2D ? (
          <>
            {!preview&&<ToolRail activeTool={preview?EditorTool.PAN:activeTool} onSelectTool={setActiveTool} />}
            <div className="min-w-0 flex-1">
              <Editor2D
                map={map}
                activeTool={preview?EditorTool.PAN:activeTool}
                brushSize={brushSize}
                activeTerrain={activeTerrain} floor={floor} wall={wall}
                activeWall={activeWall}
                activeProp={activeProp}
                activeCustomPropAssetId={activeCustomPropAssetId}
                activePokemonDexId={activePokemonDexId}
                activePokemonForm={activePokemonForm}
                activePokemonShiny={activePokemonShiny}
                activeElevationMode={activeElevationMode}
                activeLightColor={activeLightColor}
                activeLightRadius={activeLightRadius}
                activeZoneType={activeZoneType}
                viewRole={viewRole}
                showGrid={showGrid}
                showLights={showLights}
                showContours={showContours}
                showFog={showFog}
                selection={selection}
                onSelect={setSelection}
                onMapChange={preview?()=>{}:handleMapChange}
                onPushUndoSnapshot={pushUndoSnapshot}
                onEnterInsideView={() => setViewMode(ViewMode.INSIDE_3D)}
              />
            </div>
            {!preview&&<Inspector
              map={map}
              activeTool={preview?EditorTool.PAN:activeTool}
              brushSize={brushSize}
              activeTerrain={activeTerrain} floor={floor} wall={wall}
              activeWall={activeWall}
              activeProp={activeProp}
              activeCustomPropAssetId={activeCustomPropAssetId}
              customAssetVersion={customAssetVersion}
              activePokemonDexId={activePokemonDexId}
              activePokemonForm={activePokemonForm}
              activePokemonShiny={activePokemonShiny}
              pokemonCatalogVersion={pokemonCatalogVersion}
              customGlbUrls={customGlbUrls}
              activeElevationMode={activeElevationMode}
              activeLightColor={activeLightColor}
              activeLightRadius={activeLightRadius}
              activeZoneType={activeZoneType}
              viewRole={viewRole}
              showGrid={showGrid}
              showLights={showLights}
              showContours={showContours}
              showFog={showFog}
              selection={selection}
              onBrushSizeChange={setBrushSize}
              setFloor={setFloor} setWall={setWall}
              onTerrainChange={t=>{setFloor(null);setActiveTerrain(t)}}
              onWallChange={w=>{setWall(null);setActiveWall(w)}}
              onPropChange={(p) => {
                setActiveProp(p);
                setActiveCustomPropAssetId(null);
              }}
              onCustomPropAssetChange={setActiveCustomPropAssetId}
              onPokemonDexChange={handleSelectPokemonDex}
              onPokemonFormChange={setActivePokemonForm}
              onPokemonShinyChange={setActivePokemonShiny}
              onUploadCustomGlb={handleUploadCustomGlb}
              onClearCustomGlb={handleClearCustomGlb}
              onElevationModeChange={setActiveElevationMode}
              onLightColorChange={setActiveLightColor}
              onLightRadiusChange={setActiveLightRadius}
              onZoneTypeChange={setActiveZoneType}
              onToggleGrid={() => setShowGrid((v) => !v)}
              onToggleLights={() => setShowLights((v) => !v)}
              onToggleContours={() => setShowContours((v) => !v)}
              onToggleFog={() => setShowFog((v) => !v)}
              onQuickEnvPatch={handleQuickEnvPatch}
              onMapChange={preview?()=>{}:handleMapChange}
              onPushUndoSnapshot={pushUndoSnapshot}
              onDeleteSelection={handleDeleteSelection}
              onDuplicateSelection={handleDuplicateSelection}
              onEnterInsideView={() => setViewMode(ViewMode.INSIDE_3D)}
            />}
          </>
        ) : (
          <Viewport3D
            map={map}
            viewMode={viewMode}
            viewRole={viewRole}
            showGrid={showGrid}
            customGlbUrls={customGlbUrls}
            onToggleGrid={() => setShowGrid((v) => !v)}
            onUpdateAtmosphere={preview?()=>{}:handleUpdateAtmosphere}
            onSaveSpawnFromPose={preview?()=>{}:handleSaveSpawnFromPose}
            onSwitchView={setViewMode}
          />
        )}
      </main>


      {vttModalOpen && (
        <VttModal
          map={map}
          onClose={() => setVttModalOpen(false)}
          onImportMap={handleImportMap}
        />
      )}
    </div>
  );
}
