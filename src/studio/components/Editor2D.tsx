import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  cellIndex,
  createUid,
  EditorTool,
  ElevationBrushMode,
  inBounds,
  MapLight,
  MapProp,
  PlacedPokemon,
  PROP_MAP,
  PropType,
  sampleElevation,
  TERRAIN_MAP,
  TerrainType,
  VttMapDocument,
  WallType,
} from '../vtt/schema';
import { formatDexId, HUMAN_PLAYER_HEIGHT_M, POKEMON_MAP } from '../vtt/pokemonData';
import { pokemonAssets } from '../vtt/pokemonAssets';
import { customMapAssets } from '../vtt/customMapAssets';
import {
  computeVisibility,
  getEnvironment,
  HAZARD_META,
  isLightEffectivelyOn,
} from '../vtt/livingWorld';
import { HazardType, HazardZone, ViewRole } from '../vtt/schema';
import { createPixelTileAtlas, PixelTileAtlas } from '../vtt/pixelTiles2d';
import {
  drawDriveProp,
  drawDriveTerrainTile,
  drawDriveWallTile,
  drawRpgCharacterFrame,
  driveAssets,
  rotationToRpgRow,
} from '../vtt/driveAssets';

export type SelectionTarget =
  | { kind: 'prop'; id: string }
  | { kind: 'pokemon'; id: string }
  | { kind: 'zone'; id: string }
  | { kind: 'light'; id: string }
  | { kind: 'spawn' }
  | null;

interface Editor2DProps {
  map: VttMapDocument;
  activeTool: EditorTool;
  brushSize: number;
  activeTerrain: TerrainType;
  activeWall: WallType; floor:string|null; wall:string|null;
  activeProp: PropType;
  activeCustomPropAssetId: string | null;
  activePokemonDexId: number;
  activePokemonForm: string;
  activePokemonShiny: boolean;
  activeZoneType: HazardType;
  activeElevationMode: ElevationBrushMode;
  activeLightColor: string;
  activeLightRadius: number;
  viewRole: ViewRole;
  showGrid: boolean;
  showLights: boolean;
  showContours: boolean;
  showFog: boolean;
  selection: SelectionTarget;
  onSelect: (sel: SelectionTarget) => void;
  onMapChange: (updater: (prev: VttMapDocument) => VttMapDocument, recordUndo?: boolean) => void;
  onPushUndoSnapshot: () => void;
  onEnterInsideView?: () => void;
}

const DEFAULT_CELL_PX = 28;

export const Editor2D: React.FC<Editor2DProps> = ({
  map,
  activeTool,
  brushSize,
  activeTerrain,
  activeWall,floor,wall,
  activeProp,
  activeCustomPropAssetId,
  activePokemonDexId,
  activePokemonForm,
  activePokemonShiny,
  activeZoneType,
  activeElevationMode,
  activeLightColor,
  activeLightRadius,
  viewRole,
  showGrid,
  showLights,
  showContours,
  showFog,
  selection,
  onSelect,
  onMapChange,
  onPushUndoSnapshot,
  onEnterInsideView,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [view, setView] = useState({ offsetX: 0, offsetY: 0, zoom: 1 });
  const [hoverCell, setHoverCell] = useState<{ x: number; y: number } | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const [resizeTick, setResizeTick] = useState(0);
  const [assetTick, setAssetTick] = useState(0);
  const [animTick, setAnimTick] = useState(0);
  const [dragHover, setDragHover] = useState(false);
  const atlasRef = useRef<PixelTileAtlas | null>(null);
  if (!atlasRef.current && typeof document !== 'undefined') {
    atlasRef.current = createPixelTileAtlas();
  }

  const viewRef = useRef(view);
  viewRef.current = view;
  const isInitializedRef = useRef(false);

  const dragRef = useRef<{
    active: boolean;
    mode: 'pan' | 'paint' | 'move_prop' | 'move_pokemon' | 'move_zone' | 'move_light' | 'move_spawn' | 'rotate_spawn';
    lastScreenX: number;
    lastScreenY: number;
    targetId?: string;
    moved?: boolean;
  }>({ active: false, mode: 'paint', lastScreenX: 0, lastScreenY: 0 });

  const fitView = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    const mapW = map.grid.cols * DEFAULT_CELL_PX;
    const mapH = map.grid.rows * DEFAULT_CELL_PX;
    const pad = 48;
    const zoom = Math.max(0.45, Math.min(2.2, Math.min((cw - pad) / mapW, (ch - pad) / mapH)));
    setView({
      zoom,
      offsetX: (cw - mapW * zoom) / 2,
      offsetY: (ch - mapH * zoom) / 2,
    });
  }, [map.grid.cols, map.grid.rows]);

  useEffect(() => {
    if (!isInitializedRef.current) {
      isInitializedRef.current = true;
      fitView();
    }
  }, [fitView]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setResizeTick((t) => t + 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Ridisegna la tela quando arrivano nuovi sprite, tileset Drive o dettagli dall'enciclopedia
  useEffect(() => {
    driveAssets.ensureCoreLoaded();
    const unsubDrive = driveAssets.onAssetLoad(() => setAssetTick((t) => t + 1));
    const unsubSprite = pokemonAssets.onSpriteLoad(() => setAssetTick((t) => t + 1));
    const unsubCatalog = pokemonAssets.onCatalogChange(() => setAssetTick((t) => t + 1));
    const unsubCustom = customMapAssets.onChange(() => setAssetTick((t) => t + 1));
    const timer = window.setInterval(() => {
      setAnimTick((t) => (t + 1) % 1024);
    }, 240);
    return () => {
      unsubDrive();
      unsubSprite();
      unsubCatalog();
      unsubCustom();
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && (e.target as HTMLElement)?.tagName !== 'INPUT') {
        setSpaceDown(true);
      }
      if (e.code === 'KeyF' && (e.target as HTMLElement)?.tagName !== 'INPUT') {
        fitView();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceDown(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [fitView]);

  const screenToCell = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const rect = canvasRef.current!.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const { offsetX, offsetY, zoom } = viewRef.current;
      return {
        x: (sx - offsetX) / (DEFAULT_CELL_PX * zoom),
        y: (sy - offsetY) / (DEFAULT_CELL_PX * zoom),
      };
    },
    []
  );

  const drawProp2D = useCallback(
    (ctx: CanvasRenderingContext2D, prop: MapProp, px: number, py: number, cellPx: number, isSelected: boolean) => {
      const meta = PROP_MAP[prop.type];
      const r = meta.footprintCells * cellPx * 0.5 * prop.scale;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(-prop.rotation);

      // Ombra morbida sotto l'oggetto
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath();
      ctx.ellipse(2, 3, r * 0.96, r * 0.88, 0, 0, Math.PI * 2);
      ctx.fill();

      switch (prop.type) {
        case PropType.PINE: {
          // Pino stilizzato classico GBA con contorno scuro e tre strati vivi
          const tiers = [
            { rad: r * 1.12, col: '#246838', outline: '#143c22', pts: 7 },
            { rad: r * 0.82, col: '#389848', outline: '#1f542c', pts: 7 },
            { rad: r * 0.48, col: '#58c058', outline: '#2d7a36', pts: 6 },
          ];
          tiers.forEach((t, ti) => {
            ctx.fillStyle = t.col;
            ctx.strokeStyle = t.outline;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            for (let i = 0; i < t.pts * 2; i++) {
              const a = (i / (t.pts * 2)) * Math.PI * 2 + ti * 0.35;
              const rad = i % 2 === 0 ? t.rad : t.rad * 0.66;
              if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
              else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          });
          break;
        }
        case PropType.OAK: {
          // Chioma arrotondata classica GBA con bordo verde scuro e riflesso brillante
          ctx.fillStyle = '#246830';
          ctx.strokeStyle = '#143b1c';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          const lobes = [
            [-0.36, -0.25, 0.56, '#38a840'],
            [0.36, -0.18, 0.52, '#50c448'],
            [0.05, 0.34, 0.54, '#32903a'],
            [-0.12, -0.14, 0.48, '#78e058'],
          ] as const;
          lobes.forEach(([lx, ly, lr, col]) => {
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.arc(lx * r, ly * r, lr * r, 0, Math.PI * 2);
            ctx.fill();
          });
          break;
        }
        case PropType.SHRUB: {
          ctx.fillStyle = '#406a34';
          ctx.beginPath();
          ctx.arc(-r * 0.25, 0, r * 0.65, 0, Math.PI * 2);
          ctx.arc(r * 0.28, r * 0.1, r * 0.58, 0, Math.PI * 2);
          ctx.arc(0, -r * 0.25, r * 0.56, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case PropType.FALLEN_LOG: {
          ctx.fillStyle = '#6b4d32';
          ctx.strokeStyle = '#362415';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(-r * 1.45, -r * 0.38, r * 2.9, r * 0.76, r * 0.28);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#4a733f';
          ctx.fillRect(-r * 0.7, -r * 0.25, r * 1.25, r * 0.32);
          break;
        }
        case PropType.BOULDER:
        case PropType.STALAGMITE: {
          ctx.fillStyle = prop.type === PropType.STALAGMITE ? '#8b7b6c' : '#7c828a';
          ctx.strokeStyle = '#292d33';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2;
            const rad = r * (i % 2 === 0 ? 1.05 : 0.82);
            if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
            else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          // Evidenza luce zenithale
          ctx.fillStyle = 'rgba(255,255,255,0.22)';
          ctx.beginPath();
          ctx.arc(-r * 0.2, -r * 0.2, r * 0.42, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case PropType.CRYSTAL: {
          const pts = 5;
          ctx.fillStyle = '#0ea5e9';
          ctx.strokeStyle = '#e0f2fe';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          for (let i = 0; i < pts * 2; i++) {
            const a = (i / (pts * 2)) * Math.PI * 2;
            const rad = i % 2 === 0 ? r * 1.18 : r * 0.46;
            if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
            else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#bae6fd';
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case PropType.DOOR_BULKHEAD: {
          ctx.fillStyle = '#28323e';
          ctx.fillRect(-r * 1.45, -r * 0.34, r * 2.9, r * 0.68);
          ctx.fillStyle = '#d97706';
          ctx.fillRect(-r * 1.15, -r * 0.14, r * 0.72, r * 0.28);
          ctx.fillRect(r * 0.43, -r * 0.14, r * 0.72, r * 0.28);
          ctx.strokeStyle = '#f8fafc';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(-r * 0.35, 0);
          ctx.lineTo(r * 0.35, 0);
          ctx.stroke();
          break;
        }
        case PropType.CONSOLE: {
          ctx.fillStyle = '#334155';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.2;
          ctx.fillRect(-r * 1.0, -r * 0.56, r * 2.0, r * 1.12);
          ctx.strokeRect(-r * 1.0, -r * 0.56, r * 2.0, r * 1.12);
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(-r * 0.78, -r * 0.36, r * 1.56, r * 0.36);
          ctx.fillStyle = '#d97706';
          ctx.fillRect(-r * 0.65, r * 0.18, r * 0.5, r * 0.16);
          break;
        }
        case PropType.LAB_TABLE: {
          ctx.fillStyle = '#94a3b8';
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 1.2;
          ctx.fillRect(-r * 1.22, -r * 0.62, r * 2.44, r * 1.24);
          ctx.strokeRect(-r * 1.22, -r * 0.62, r * 2.44, r * 1.24);
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(-r * 0.52, 0, r * 0.18, 0, Math.PI * 2);
          ctx.arc(-r * 0.22, -r * 0.12, r * 0.14, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case PropType.SERVER_RACK: {
          ctx.fillStyle = '#334155';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.2;
          ctx.fillRect(-r * 0.85, -r * 0.7, r * 1.7, r * 1.4);
          ctx.strokeRect(-r * 0.85, -r * 0.7, r * 1.7, r * 1.4);
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(-r * 0.55, r * 0.4, r * 1.1, r * 0.14);
          break;
        }
        case PropType.CRATE: {
          ctx.fillStyle = '#a46f3c';
          ctx.strokeStyle = '#382513';
          ctx.lineWidth = 1.2;
          ctx.fillRect(-r * 0.82, -r * 0.82, r * 1.64, r * 1.64);
          ctx.strokeRect(-r * 0.82, -r * 0.82, r * 1.64, r * 1.64);
          ctx.beginPath();
          ctx.moveTo(-r * 0.82, -r * 0.82);
          ctx.lineTo(r * 0.82, r * 0.82);
          ctx.stroke();
          break;
        }
        case PropType.CAMPFIRE: {
          ctx.strokeStyle = '#64748b';
          ctx.lineWidth = Math.max(2, r * 0.28);
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.74, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#f97316';
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.54, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case PropType.LANTERN: {
          ctx.fillStyle = '#fbbf24';
          ctx.strokeStyle = '#78350f';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.76, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          break;
        }
        case PropType.PILLAR: {
          ctx.fillStyle = '#525a64';
          ctx.strokeStyle = '#1e2228';
          ctx.lineWidth = 1.2;
          ctx.fillRect(-r * 0.82, -r * 0.82, r * 1.64, r * 1.64);
          ctx.strokeRect(-r * 0.82, -r * 0.82, r * 1.64, r * 1.64);
          ctx.fillStyle = '#7d8691';
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        default: {
          ctx.fillStyle = meta.color2D;
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.75, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
      }

      if (isSelected) {
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.restore();
    },
    []
  );

  // Rendering principale del Canvas 2D
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Sfondo tavolo pulito attorno al tilemap retro
    ctx.fillStyle = '#18212c';
    ctx.fillRect(0, 0, width, height);

    const { offsetX, offsetY, zoom } = view;
    const cellPx = DEFAULT_CELL_PX * zoom;
    const { cols, rows } = map.grid;
    const atlas = atlasRef.current;

    ctx.save();
    ctx.translate(offsetX, offsetY);

    // Ombra netta sotto la mappa
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fillRect(6, 8, cols * cellPx, rows * cellPx);

    // 1. Terreno (eventuale superficie Switch/custom associata -> tileset Drive -> fallback locale)
    ctx.imageSmoothingEnabled = false;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const idx = y * cols + x;
        const tType = map.terrain[idx];
        const customFloorSid = map.floorTiles?.[idx] ?? map.surfaceOverrides?.terrain?.[tType] ?? customMapAssets.getTerrainOverride(tType);
        const customFloorImg = customFloorSid ? customMapAssets.getSurfaceImage(customFloorSid) : null;
        if (customFloorImg) {
          ctx.drawImage(customFloorImg, x * cellPx, y * cellPx, cellPx + 0.5, cellPx + 0.5);
        } else {
          const drewDrive = drawDriveTerrainTile(ctx, map, x, y, x * cellPx, y * cellPx, cellPx, animTick);
          if (!drewDrive) {
            const tileCanvas = atlas?.terrain[tType];
            if (tileCanvas) {
              ctx.drawImage(tileCanvas, x * cellPx, y * cellPx, cellPx + 0.5, cellPx + 0.5);
            } else {
              ctx.fillStyle = TERRAIN_MAP[tType].color2D;
              ctx.fillRect(x * cellPx, y * cellPx, cellPx + 0.5, cellPx + 0.5);
            }
          }
        }

        // Leggera ombreggiatura altimetrica per leggibilità delle colline
        const hL = x > 0 ? map.elevation[idx - 1] : map.elevation[idx];
        const hR = x < cols - 1 ? map.elevation[idx + 1] : map.elevation[idx];
        const hU = y > 0 ? map.elevation[idx - cols] : map.elevation[idx];
        const hD = y < rows - 1 ? map.elevation[idx + cols] : map.elevation[idx];
        const slope = (hR - hL) + (hD - hU);
        if (Math.abs(slope) > 0.12) {
          ctx.fillStyle =
            slope < 0
              ? `rgba(255,255,240,${Math.min(0.18, Math.abs(slope) * 0.055)})`
              : `rgba(20,32,48,${Math.min(0.22, Math.abs(slope) * 0.065)})`;
          ctx.fillRect(x * cellPx, y * cellPx, cellPx + 0.5, cellPx + 0.5);
        }
      }
    }
    ctx.imageSmoothingEnabled = true;

    // 2. Curve di livello topografiche (ogni 1m)
    if (showContours) {
      ctx.strokeStyle = 'rgba(20, 26, 34, 0.42)';
      ctx.lineWidth = Math.max(0.8, 1.0 * Math.min(1.2, zoom));
      ctx.beginPath();
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const idx = y * cols + x;
          if (map.walls[idx] !== WallType.NONE) continue;
          const level = Math.floor(map.elevation[idx] * 0.85);
          if (x < cols - 1 && map.walls[idx + 1] === WallType.NONE && Math.floor(map.elevation[idx + 1] * 0.85) !== level) {
            ctx.moveTo((x + 1) * cellPx, y * cellPx);
            ctx.lineTo((x + 1) * cellPx, (y + 1) * cellPx);
          }
          if (y < rows - 1 && map.walls[idx + cols] === WallType.NONE && Math.floor(map.elevation[idx + cols] * 0.85) !== level) {
            ctx.moveTo(x * cellPx, (y + 1) * cellPx);
            ctx.lineTo((x + 1) * cellPx, (y + 1) * cellPx);
          }
        }
      }
      ctx.stroke();
    }

    // 3. Ombra portata dai muri sui pavimenti
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (map.walls[y * cols + x] !== WallType.NONE) continue;
        const wallUp = y > 0 && map.walls[(y - 1) * cols + x] !== WallType.NONE;
        const wallLeft = x > 0 && map.walls[y * cols + (x - 1)] !== WallType.NONE;
        if (wallUp) {
          ctx.fillStyle = 'rgba(0,0,0,0.28)';
          ctx.fillRect(x * cellPx, y * cellPx, cellPx, cellPx * 0.24);
        }
        if (wallLeft) {
          ctx.fillStyle = 'rgba(0,0,0,0.22)';
          ctx.fillRect(x * cellPx, y * cellPx, cellPx * 0.2, cellPx);
        }
      }
    }

    // 4. Reticolo tattico
    if (showGrid) {
      ctx.strokeStyle = 'rgba(255,255,255,0.09)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x <= cols; x++) {
        const px = Math.round(x * cellPx) + 0.5;
        ctx.moveTo(px, 0);
        ctx.lineTo(px, rows * cellPx);
      }
      for (let y = 0; y <= rows; y++) {
        const py = Math.round(y * cellPx) + 0.5;
        ctx.moveTo(0, py);
        ctx.lineTo(cols * cellPx, py);
      }
      ctx.stroke();
    }

    // 5. Muri e pareti (superficie Switch/custom associata -> Drive -> fallback procedurale)
    ctx.imageSmoothingEnabled = false;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const wt = map.walls[y * cols + x];
        if (wt === WallType.NONE) continue;
        const px = x * cellPx;
        const py = y * cellPx;
        const customWallSid = map.wallTiles?.[y*cols+x] ?? map.surfaceOverrides?.wall?.[wt] ?? customMapAssets.getWallOverride(wt);
        const customWallImg = customWallSid ? customMapAssets.getSurfaceImage(customWallSid) : null;
        if (customWallImg) {
          ctx.drawImage(customWallImg, px, py, cellPx + 0.5, cellPx + 0.5);
        } else {
          const drewDriveWall = drawDriveWallTile(ctx, map, x, y, px, py, cellPx);
          if (!drewDriveWall) {
            const wallTile = atlas?.walls[wt];
            if (wallTile) {
              ctx.drawImage(wallTile, px, py, cellPx + 0.5, cellPx + 0.5);
            }
          }
        }

        // Bordo scuro stile RPG classico lungo i confini verso stanze aperte (sempre utile per leggibilità muri)
        ctx.strokeStyle = wt === WallType.BULKHEAD ? '#28405a' : '#2d2014';
        ctx.lineWidth = Math.max(2, 2.4 * Math.min(1.2, zoom));
        ctx.beginPath();
        if (y > 0 && map.walls[(y - 1) * cols + x] === WallType.NONE) {
          ctx.moveTo(px, py + 0.5);
          ctx.lineTo(px + cellPx, py + 0.5);
        }
        if (y < rows - 1 && map.walls[(y + 1) * cols + x] === WallType.NONE) {
          ctx.moveTo(px, py + cellPx - 0.5);
          ctx.lineTo(px + cellPx, py + cellPx - 0.5);
        }
        if (x > 0 && map.walls[y * cols + (x - 1)] === WallType.NONE) {
          ctx.moveTo(px + 0.5, py);
          ctx.lineTo(px + 0.5, py + cellPx);
        }
        if (x < cols - 1 && map.walls[y * cols + (x + 1)] === WallType.NONE) {
          ctx.moveTo(px + cellPx - 0.5, py);
          ctx.lineTo(px + cellPx - 0.5, py + cellPx);
        }
        ctx.stroke();
      }
    }
    ctx.imageSmoothingEnabled = true;

    const env = getEnvironment(map);
    const vis = showFog || viewRole === 'player'
      ? computeVisibility(map, map.spawn.x, map.spawn.y)
      : null;

    // 5b. Zone dinamiche Living World (Trigger, Incendio, Allagamento, Crollo)
    for (const z of map.zones ?? []) {
      if (z.type === 'trigger' && viewRole === 'player') continue;
      if (!z.active && viewRole === 'player') continue;
      const meta = HAZARD_META[z.type];
      const zx = z.x * cellPx;
      const zy = z.y * cellPx;
      const zw = z.w * cellPx;
      const zh = z.h * cellPx;
      const isSel = selection?.kind === 'zone' && selection.id === z.id;

      ctx.save();
      ctx.globalAlpha = z.active ? 1 : 0.38;
      ctx.fillStyle = meta.color2D;
      ctx.fillRect(zx, zy, zw, zh);
      ctx.strokeStyle = isSel ? '#fde047' : meta.stroke2D;
      ctx.lineWidth = isSel ? 2.4 : 1.5;
      if (z.type === 'trigger' || !z.active) ctx.setLineDash([5, 4]);
      ctx.strokeRect(zx + 0.5, zy + 0.5, zw - 1, zh - 1);
      ctx.setLineDash([]);

      if (viewRole === 'master' || z.type !== 'trigger') {
        ctx.font = `600 ${Math.max(9, Math.round(9 * Math.min(1.15, zoom)))}px "JetBrains Mono", monospace`;
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(z.label, zx + 4, zy + 12);
      }
      ctx.restore();
    }

    // 6. Aloni luci VTT (rispettando stato blackout, emergenza e toggle enabled)
    if (showLights) {
      for (const l of map.lights) {
        if (!isLightEffectivelyOn(l, env)) continue;
        const lx = l.x * cellPx;
        const ly = l.y * cellPx;
        const radiusPx = (l.radius / map.grid.cellSizeMeters) * cellPx;
        const grad = ctx.createRadialGradient(lx, ly, 2, lx, ly, radiusPx);
        grad.addColorStop(0, `${l.color}66`);
        grad.addColorStop(0.55, `${l.color}24`);
        grad.addColorStop(1, `${l.color}00`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(lx, ly, radiusPx, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 7. Props cartografici (sprite reali Drive + marker asset 3D Switch personalizzati)
    for (const prop of map.props) {
      const isSelected = selection?.kind === 'prop' && selection.id === prop.id;
      const customId = prop.customAssetId || customMapAssets.getOverrideForPropType(prop.type);
      const customMeta = customId ? customMapAssets.getAssetMeta(customId) : null;

      if (prop.customAssetId && customMeta) {
        const px = prop.x * cellPx;
        const py = prop.y * cellPx;
        const r = Math.max(cellPx * 0.48, cellPx * 0.55 * prop.scale);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(-prop.rotation);
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.fillRect(-r + 2, -r + 3, r * 2, r * 2);
        ctx.fillStyle = '#0ea5e9';
        ctx.strokeStyle = isSelected ? '#fde047' : '#e0f2fe';
        ctx.lineWidth = isSelected ? 2.4 : 1.5;
        ctx.fillRect(-r, -r, r * 2, r * 2);
        ctx.strokeRect(-r, -r, r * 2, r * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-3, -r - 2, 6, 4);
        ctx.restore();
        if (isSelected || view.zoom >= 1.05) {
          ctx.save();
          ctx.font = `600 ${Math.max(9, Math.round(9 * Math.min(1.15, view.zoom)))}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'center';
          const tw = ctx.measureText(customMeta.name).width + 8;
          ctx.fillStyle = 'rgba(15,18,22,0.88)';
          ctx.fillRect(px - tw / 2, py - r - 17, tw, 13);
          ctx.fillStyle = '#7dd3fc';
          ctx.fillText(customMeta.name, px, py - r - 7);
          ctx.restore();
        }
      } else {
        const drewDriveProp = drawDriveProp(
          ctx,
          prop,
          prop.x * cellPx,
          prop.y * cellPx,
          cellPx,
          animTick,
          isSelected
        );
        if (!drewDriveProp) {
          drawProp2D(ctx, prop, prop.x * cellPx, prop.y * cellPx, cellPx, isSelected);
        }
        if (customMeta) {
          // Badge discreto "3D" sugli oggetti con override modello Switch
          ctx.save();
          ctx.fillStyle = '#0284c7';
          ctx.strokeStyle = '#e0f2fe';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(prop.x * cellPx + cellPx * 0.28, prop.y * cellPx - cellPx * 0.28, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
      if (prop.type === PropType.DOOR_BULKHEAD) {
        const st = prop.state ?? 'closed';
        const dotColor = st === 'open' ? '#10b981' : st === 'locked' ? '#ef4444' : '#f59e0b';
        ctx.save();
        ctx.fillStyle = dotColor;
        ctx.strokeStyle = '#0f1216';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(prop.x * cellPx, prop.y * cellPx, Math.max(4, cellPx * 0.16), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 7b. Pokémon (visibilità Master/Giocatore, overworld 4x4 Drive + fallback PokéAPI #810+)
    const pkList = map.pokemon ?? [];
    for (const pk of pkList) {
      if (viewRole === 'player' && pk.visible === false) continue;
      if (viewRole === 'player' && vis) {
        const cx = Math.max(0, Math.min(cols - 1, Math.floor(pk.x)));
        const cy = Math.max(0, Math.min(rows - 1, Math.floor(pk.y)));
        if (!vis.visible[cy * cols + cx]) continue;
      }
      const localSpecies = POKEMON_MAP[pk.dexId];
      const catEntry = pokemonAssets.getEntry(pk.dexId);
      const displayName = pk.nickname || catEntry?.name || localSpecies?.name || `#${pk.dexId}`;
      const baseHeightM = pokemonAssets.getEffectiveModelHeightMeters(pk.dexId);
      const userScale = pk.scale ?? 1.0;
      const isSelected = selection?.kind === 'pokemon' && selection.id === pk.id;
      const px = pk.x * cellPx;
      const py = pk.y * cellPx;
      const formKey = pk.form || 'regular';
      const relScale = Math.max(0.42, Math.min(2.4, (baseHeightM * userScale) / HUMAN_PLAYER_HEIGHT_M));
      const r = cellPx * 0.45 * relScale;
      const driveSheet = pk.dexId===0 ? driveAssets.getLocalImage('playerWalk') : driveAssets.getPokemonOverworldSheet(pk.dexId, formKey, Boolean(pk.shiny));
      const spriteImg = driveSheet ? null : pokemonAssets.getSpriteImage(pk.dexId, formKey, Boolean(pk.shiny));
      const hasVisualSprite = Boolean(driveSheet || (spriteImg && spriteImg.complete && spriteImg.naturalWidth > 0));

      ctx.save();
      ctx.translate(px, py);

      if (!driveSheet) {
        // Ombra morbida sotto il Pokémon (drawRpgCharacterFrame disegna già l'ombra RPG)
        ctx.fillStyle = 'rgba(0,0,0,0.36)';
        ctx.beginPath();
        ctx.ellipse(0, r * 0.52, r * 0.88, r * 0.46, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Alone di selezione e indicatore orientamento (rotation = 0 -> Sud / +Y)
      if (isSelected) {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(0, r * 0.42, Math.max(cellPx * 0.42, r * 0.98), Math.max(cellPx * 0.24, r * 0.58), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.save();
      ctx.rotate(-pk.rotation + Math.PI / 2);
      ctx.fillStyle = isSelected ? '#fde047' : 'rgba(255,255,255,0.65)';
      ctx.beginPath();
      ctx.moveTo(Math.max(cellPx * 0.48, r * 1.16), 0);
      ctx.lineTo(Math.max(cellPx * 0.34, r * 0.82), -Math.max(3, r * 0.2));
      ctx.lineTo(Math.max(cellPx * 0.34, r * 0.82), Math.max(3, r * 0.2));
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      if (driveSheet) {
        const dirRow = rotationToRpgRow(pk.rotation, false);
        const walkFrame = pk.asleep ? 0 : pk.animMode === 'walk' ? animTick % 4 : 0;
        const overworldSize = Math.max(cellPx * 0.84, Math.min(cellPx * 2.55, cellPx * 1.2 * relScale));
        drawRpgCharacterFrame(ctx, driveSheet, dirRow, walkFrame, 0, 0, overworldSize, true);
      } else if (spriteImg && spriteImg.complete && spriteImg.naturalWidth > 0) {
        const spriteSize = r * 2.45;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(spriteImg, -spriteSize / 2, -spriteSize * 0.62, spriteSize, spriteSize);
      } else {
        // Fallback locale immediato (pedina bicolore stile RPG classico)
        const fillCol =
          pk.shiny && localSpecies?.shinyPrimary
            ? localSpecies.shinyPrimary
            : localSpecies?.primaryColor ?? catEntry?.primaryColor ?? '#7b8fa8';
        const secCol =
          pk.shiny && localSpecies?.shinyAccent
            ? localSpecies.shinyAccent
            : localSpecies?.secondaryColor ?? '#d8e3ee';

        ctx.fillStyle = fillCol;
        ctx.strokeStyle = isSelected ? '#fde047' : '#18202c';
        ctx.lineWidth = isSelected ? 2.4 : 1.7;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = secCol;
        ctx.beginPath();
        ctx.arc(0, r * 0.14, r * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }

      // Badge etichetta quando selezionato o zoom elevato (+ Zzz se addormentato)
      if (pk.asleep) {
        ctx.font = `700 ${Math.max(9, Math.round(10 * Math.min(1.2, zoom)))}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#93c5fd';
        ctx.fillText('Zzz', Math.max(10, r * 0.72), -Math.max(14, r * 0.9));
      }
      if (pk.visible === false && viewRole === 'master') {
        ctx.font = `600 8px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#94a3b8';
        ctx.fillText('NASCOSTO', 0, Math.max(14, r) + 11);
      }
      if (isSelected || zoom >= 1.15) {
        ctx.font = `600 ${Math.max(9, Math.round(9 * Math.min(1.2, zoom)))}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        const formTag = formKey !== 'regular' ? ` (${formKey})` : '';
        const label = `${formatDexId(pk.dexId)} ${displayName}${formTag}`;
        ctx.fillStyle = 'rgba(15, 18, 22, 0.88)';
        const tw = ctx.measureText(label).width + 8;
        const ly = hasVisualSprite ? -Math.max(cellPx * 0.72, r * 1.55) - 10 : -r - 16;
        ctx.fillRect(-tw / 2, ly, tw, 13);
        ctx.fillStyle = pk.shiny ? '#fde047' : '#f1f5f9';
        ctx.fillText(label, 0, ly + 10);
      }

      ctx.restore();
    }

    // 7c. Nebbia di guerra / Visibilità individuale LOS + Blackout
    if (vis) {
      ctx.save();
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const idx = y * cols + x;
          if (vis.visible[idx]) continue;
          ctx.fillStyle =
            viewRole === 'player'
              ? 'rgba(6, 8, 13, 0.93)'
              : env.blackout
                ? 'rgba(6, 8, 13, 0.42)'
                : 'rgba(8, 11, 18, 0.28)';
          ctx.fillRect(x * cellPx, y * cellPx, cellPx + 0.5, cellPx + 0.5);
        }
      }
      ctx.restore();
    }

    // 8. Marker luci modificabili
    if (showLights) {
      for (const l of map.lights) {
        const lx = l.x * cellPx;
        const ly = l.y * cellPx;
        const isSel = selection?.kind === 'light' && selection.id === l.id;
        ctx.save();
        ctx.fillStyle = l.color;
        ctx.strokeStyle = isSel ? '#ffffff' : '#0f1216';
        ctx.lineWidth = isSel ? 2.2 : 1.5;
        ctx.beginPath();
        ctx.arc(lx, ly, isSel ? 7 : 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (isSel) {
          ctx.strokeStyle = `${l.color}99`;
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(lx, ly, (l.radius / map.grid.cellSizeMeters) * cellPx, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      }
    }

    // 9. Punto vista (Spawn / Giocatore con sprite allenatore Drive)
    {
      const sx = map.spawn.x * cellPx;
      const sy = map.spawn.y * cellPx;
      const isSel = selection?.kind === 'spawn';
      const playerSheet = driveAssets.getLocalImage('playerWalk');

      ctx.save();
      ctx.translate(sx, sy);

      // Cono visivo prima persona (yaw=0 -> Nord / -Y in 2D)
      const lookAngle = -map.spawn.yaw - Math.PI / 2;
      ctx.save();
      ctx.rotate(lookAngle);
      const coneLen = cellPx * 2.1;
      const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, coneLen);
      grad.addColorStop(0, 'rgba(245, 158, 11, 0.45)');
      grad.addColorStop(1, 'rgba(245, 158, 11, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, coneLen, -0.45, 0.45);
      ctx.closePath();
      ctx.fill();

      if (!playerSheet) {
        // Fallback token freccia rosso/bianco
        ctx.fillStyle = '#e53935';
        ctx.strokeStyle = isSel ? '#fde047' : '#ffffff';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(12, 0);
        ctx.lineTo(-8, -8);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-8, 8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      if (playerSheet) {
        if (isSel) {
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.ellipse(0, cellPx * 0.2, cellPx * 0.46, cellPx * 0.26, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        const dirRow = rotationToRpgRow(map.spawn.yaw, true);
        drawRpgCharacterFrame(ctx, playerSheet, dirRow, 0, 0, 0, cellPx * 1.24, true);
      }
      ctx.restore();
    }

    // Bordo mappa
    ctx.strokeStyle = '#394452';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0, 0, cols * cellPx, rows * cellPx);

    // 10. Anteprima pennello sotto il cursore
    if (hoverCell && inBounds(Math.floor(hoverCell.x), Math.floor(hoverCell.y), map.grid)) {
      if (
        activeTool === EditorTool.TERRAIN ||
        activeTool === EditorTool.WALL ||
        activeTool === EditorTool.ELEVATION ||
        activeTool === EditorTool.ERASE
      ) {
        const half = (brushSize - 1) / 2;
        const bx = (Math.floor(hoverCell.x) - Math.floor(half)) * cellPx;
        const by = (Math.floor(hoverCell.y) - Math.floor(half)) * cellPx;
        ctx.strokeStyle = activeTool === EditorTool.ERASE ? '#ef4444' : '#f59e0b';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(bx, by, brushSize * cellPx, brushSize * cellPx);
      } else if (activeTool === EditorTool.PROP) {
        ctx.globalAlpha = 0.65;
        const previewProp: MapProp = {
          id: 'preview',
          type: activeProp,
          x: hoverCell.x,
          y: hoverCell.y,
          rotation: 0,
          scale: 1,
          ...(activeCustomPropAssetId ? { customAssetId: activeCustomPropAssetId } : {}),
        };
        const previewCustomMeta = activeCustomPropAssetId
          ? customMapAssets.getAssetMeta(activeCustomPropAssetId)
          : null;
        if (previewCustomMeta) {
          const px = hoverCell.x * cellPx;
          const py = hoverCell.y * cellPx;
          const r = cellPx * 0.55;
          ctx.fillStyle = '#0ea5e9';
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 1.8;
          ctx.fillRect(px - r, py - r, r * 2, r * 2);
          ctx.strokeRect(px - r, py - r, r * 2, r * 2);
        } else if (!drawDriveProp(ctx, previewProp, hoverCell.x * cellPx, hoverCell.y * cellPx, cellPx, animTick, false)) {
          drawProp2D(
            ctx,
            previewProp,
            hoverCell.x * cellPx,
            hoverCell.y * cellPx,
            cellPx,
            false
          );
        }
        ctx.globalAlpha = 1;
      } else if (activeTool === EditorTool.POKEMON) {
        const drivePreview = driveAssets.getPokemonOverworldSheet(
          activePokemonDexId,
          activePokemonForm,
          activePokemonShiny
        );
        const previewImg = drivePreview ? null : pokemonAssets.getSpriteImage(activePokemonDexId, activePokemonForm, activePokemonShiny);
        const hM = pokemonAssets.getEffectiveModelHeightMeters(activePokemonDexId);
        const relScale = Math.max(0.45, Math.min(2.0, hM / HUMAN_PLAYER_HEIGHT_M));
        const r = cellPx * 0.45 * relScale;
        ctx.save();
        ctx.globalAlpha = 0.72;
        if (drivePreview) {
          const overworldSize = Math.max(cellPx * 0.84, Math.min(cellPx * 2.4, cellPx * 1.2 * relScale));
          drawRpgCharacterFrame(ctx, drivePreview, 0, 0, hoverCell.x * cellPx, hoverCell.y * cellPx, overworldSize, false);
        } else if (previewImg && previewImg.complete && previewImg.naturalWidth > 0) {
          const s = r * 2.45;
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(previewImg, hoverCell.x * cellPx - s / 2, hoverCell.y * cellPx - s * 0.62, s, s);
        } else {
          ctx.fillStyle = '#d97706';
          ctx.beginPath();
          ctx.arc(hoverCell.x * cellPx, hoverCell.y * cellPx, r * 0.75, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (activeTool === EditorTool.ZONE) {
        const meta = HAZARD_META[activeZoneType];
        ctx.save();
        ctx.fillStyle = meta.color2D;
        ctx.strokeStyle = meta.stroke2D;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        const gx = Math.floor(hoverCell.x) * cellPx;
        const gy = Math.floor(hoverCell.y) * cellPx;
        ctx.fillRect(gx, gy, 3 * cellPx, 3 * cellPx);
        ctx.strokeRect(gx, gy, 3 * cellPx, 3 * cellPx);
        ctx.restore();
      }
    }

    ctx.restore();
  }, [map, view, hoverCell, viewRole, showGrid, showLights, showContours, showFog, selection, activeTool, brushSize, activeProp, activeCustomPropAssetId, activePokemonDexId, activePokemonForm, activePokemonShiny, activeZoneType, drawProp2D, resizeTick, assetTick, animTick]);

  const applyBrushAt = useCallback(
    (cellX: number, cellY: number) => {
      const cx = Math.floor(cellX);
      const cy = Math.floor(cellY);
      const half = Math.floor((brushSize - 1) / 2);

      onMapChange((prev) => {
        const { cols, rows } = prev.grid;
        if (activeTool === EditorTool.TERRAIN) {
          const nextTerrain = prev.terrain.slice();
          const tiles={...prev.floorTiles};
          let changed = false;
          for (let dy = -half; dy < brushSize - half; dy++) {
            for (let dx = -half; dx < brushSize - half; dx++) {
              const tx = cx + dx;
              const ty = cy + dy;
              if (!inBounds(tx, ty, prev.grid)) continue;
              const idx = cellIndex(tx, ty, cols);
              if (nextTerrain[idx] !== activeTerrain || (tiles[idx]??null)!==floor) {
                if(floor)tiles[idx]=floor;else delete tiles[idx];
                nextTerrain[idx] = activeTerrain;
                changed = true;
              }
            }
          }
          return changed ? { ...prev, terrain: nextTerrain, floorTiles:tiles } : prev;
        }

        if (activeTool === EditorTool.WALL) {
          const nextWalls = prev.walls.slice();
          const tiles={...prev.wallTiles};
          let changed = false;
          for (let dy = -half; dy < brushSize - half; dy++) {
            for (let dx = -half; dx < brushSize - half; dx++) {
              const tx = cx + dx;
              const ty = cy + dy;
              if (!inBounds(tx, ty, prev.grid)) continue;
              const idx = cellIndex(tx, ty, cols);
              if (nextWalls[idx] !== activeWall || (tiles[idx]??null)!==wall) {
                if(wall)tiles[idx]=wall;else delete tiles[idx];
                nextWalls[idx] = activeWall;
                changed = true;
              }
            }
          }
          return changed ? { ...prev, walls: nextWalls, wallTiles:tiles } : prev;
        }

        if (activeTool === EditorTool.ELEVATION) {
          const nextElev = prev.elevation.slice();
          let changed = false;
          for (let dy = -half; dy < brushSize - half; dy++) {
            for (let dx = -half; dx < brushSize - half; dx++) {
              const tx = cx + dx;
              const ty = cy + dy;
              if (!inBounds(tx, ty, prev.grid)) continue;
              const idx = cellIndex(tx, ty, cols);
              const cur = nextElev[idx];
              let target = cur;
              if (activeElevationMode === 'raise') {
                target = Math.min(9.0, cur + 0.35);
              } else if (activeElevationMode === 'lower') {
                target = Math.max(-2.0, cur - 0.35);
              } else if (activeElevationMode === 'flatten') {
                const centerH = prev.elevation[cellIndex(Math.max(0, Math.min(cols - 1, cx)), Math.max(0, Math.min(rows - 1, cy)), cols)];
                target = cur + (centerH - cur) * 0.45;
              } else {
                // Smooth
                let sum = 0;
                let count = 0;
                for (let ny = -1; ny <= 1; ny++) {
                  for (let nx = -1; nx <= 1; nx++) {
                    if (inBounds(tx + nx, ty + ny, prev.grid)) {
                      sum += prev.elevation[cellIndex(tx + nx, ty + ny, cols)];
                      count++;
                    }
                  }
                }
                target = sum / Math.max(1, count);
              }
              const rounded = Number(target.toFixed(2));
              if (rounded !== cur) {
                nextElev[idx] = rounded;
                changed = true;
              }
            }
          }
          return changed ? { ...prev, elevation: nextElev } : prev;
        }

        if (activeTool === EditorTool.ERASE) {
          const nextWalls = prev.walls.slice();
          const tiles={...prev.wallTiles};
          let changed = false;
          for (let dy = -half; dy < brushSize - half; dy++) {
            for (let dx = -half; dx < brushSize - half; dx++) {
              const tx = cx + dx;
              const ty = cy + dy;
              if (!inBounds(tx, ty, prev.grid)) continue;
              const idx = cellIndex(tx, ty, cols);
              if (nextWalls[idx] !== WallType.NONE) {
                delete tiles[idx];nextWalls[idx] = WallType.NONE;
                changed = true;
              }
            }
          }
          const eraseRadius = Math.max(0.55, brushSize * 0.52);
          const nextProps = prev.props.filter((p) => Math.hypot(p.x - cellX, p.y - cellY) > eraseRadius);
          const nextPokemon = (prev.pokemon ?? []).filter((p) => Math.hypot(p.x - cellX, p.y - cellY) > eraseRadius);
          const nextLights = prev.lights.filter((l) => Math.hypot(l.x - cellX, l.y - cellY) > eraseRadius);
          if (
            changed ||
            nextProps.length !== prev.props.length ||
            nextPokemon.length !== (prev.pokemon ?? []).length ||
            nextLights.length !== prev.lights.length
          ) {
            return { ...prev, walls: nextWalls, wallTiles:tiles, props: nextProps, pokemon: nextPokemon, lights: nextLights };
          }
        }

        return prev;
      });
    },
    [activeTool, activeTerrain, activeWall,floor,wall, activeElevationMode, brushSize, onMapChange]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const cell = screenToCell(e.clientX, e.clientY);

    if (e.button === 1 || spaceDown || activeTool === EditorTool.PAN) {
      dragRef.current = { active: true, mode: 'pan', lastScreenX: e.clientX, lastScreenY: e.clientY };
      return;
    }

    if (e.button === 2) {
      dragRef.current = { active: true, mode: 'pan', lastScreenX: e.clientX, lastScreenY: e.clientY };
      return;
    }

    if (activeTool === EditorTool.SELECT) {
      // Controlla prima spawn, poi luci, poi props
      if (Math.hypot(cell.x - map.spawn.x, cell.y - map.spawn.y) < 0.72) {
        onSelect({ kind: 'spawn' });
        onPushUndoSnapshot();
        dragRef.current = { active: true, mode: 'move_spawn', lastScreenX: e.clientX, lastScreenY: e.clientY };
        return;
      }
      const hitLight = map.lights.find((l) => Math.hypot(cell.x - l.x, cell.y - l.y) < 0.55);
      if (hitLight) {
        onSelect({ kind: 'light', id: hitLight.id });
        onPushUndoSnapshot();
        dragRef.current = { active: true, mode: 'move_light', targetId: hitLight.id, lastScreenX: e.clientX, lastScreenY: e.clientY };
        return;
      }
      const hitPokemon = [...(map.pokemon ?? [])]
        .reverse()
        .find((p) => Math.hypot(cell.x - p.x, cell.y - p.y) < 0.65);
      if (hitPokemon) {
        onSelect({ kind: 'pokemon', id: hitPokemon.id });
        onPushUndoSnapshot();
        dragRef.current = { active: true, mode: 'move_pokemon', targetId: hitPokemon.id, lastScreenX: e.clientX, lastScreenY: e.clientY };
        return;
      }
      const hitProp = [...map.props]
        .reverse()
        .find((p) => Math.hypot(cell.x - p.x, cell.y - p.y) < Math.max(0.6, PROP_MAP[p.type].footprintCells * 0.65 * p.scale));
      if (hitProp) {
        onSelect({ kind: 'prop', id: hitProp.id });
        onPushUndoSnapshot();
        dragRef.current = { active: true, mode: 'move_prop', targetId: hitProp.id, lastScreenX: e.clientX, lastScreenY: e.clientY };
        return;
      }
      const hitZone = [...(map.zones ?? [])]
        .reverse()
        .find((z) => cell.x >= z.x && cell.x <= z.x + z.w && cell.y >= z.y && cell.y <= z.y + z.h);
      if (hitZone && viewRole === 'master') {
        onSelect({ kind: 'zone', id: hitZone.id });
        onPushUndoSnapshot();
        dragRef.current = { active: true, mode: 'move_zone', targetId: hitZone.id, lastScreenX: e.clientX, lastScreenY: e.clientY };
        return;
      }
      onSelect(null);
      return;
    }

    if (!inBounds(Math.floor(cell.x), Math.floor(cell.y), map.grid)) return;

    if (activeTool === EditorTool.ZONE) {
      onPushUndoSnapshot();
      const meta = HAZARD_META[activeZoneType];
      const newZone: HazardZone = {
        id: createUid('zone'),
        type: activeZoneType,
        label: meta.label,
        x: Math.max(0, Math.min(map.grid.cols - 3, Math.floor(cell.x))),
        y: Math.max(0, Math.min(map.grid.rows - 3, Math.floor(cell.y))),
        w: 3,
        h: 3,
        active: true,
        blocksMovement: meta.defaultBlocksMovement,
        blocksLight: meta.defaultBlocksLight,
      };
      onMapChange((prev) => ({ ...prev, zones: [...(prev.zones ?? []), newZone] }));
      onSelect({ kind: 'zone', id: newZone.id });
      return;
    }

    if (activeTool === EditorTool.POKEMON) {
      onPushUndoSnapshot();
      const newPk: PlacedPokemon = {
        id: createUid('pk'),
        dexId: activePokemonDexId,
        form: activePokemonForm || 'regular',
        x: Number(cell.x.toFixed(2)),
        y: Number(cell.y.toFixed(2)),
        rotation: 0,
        scale: 1.0,
        shiny: activePokemonShiny || undefined,
        animMode: 'idle',
      };
      onMapChange((prev) => ({ ...prev, pokemon: [...(prev.pokemon ?? []), newPk] }));
      onSelect({ kind: 'pokemon', id: newPk.id });
      void pokemonAssets.fetchSpeciesDetails(activePokemonDexId);
      return;
    }

    if (activeTool === EditorTool.PROP) {
      onPushUndoSnapshot();
      const customMeta = activeCustomPropAssetId ? customMapAssets.getAssetMeta(activeCustomPropAssetId) : null;
      const newProp: MapProp = {
        id: createUid('prop'),
        type: activeProp,
        x: Number(cell.x.toFixed(2)),
        y: Number(cell.y.toFixed(2)),
        rotation: 0,
        scale: 1,
        ...(activeCustomPropAssetId ? { customAssetId: activeCustomPropAssetId } : {}),
        ...(customMeta ? { label: customMeta.name } : {}),
      };
      onMapChange((prev) => ({ ...prev, props: [...prev.props, newProp] }));
      onSelect({ kind: 'prop', id: newProp.id });
      return;
    }

    if (activeTool === EditorTool.LIGHT) {
      onPushUndoSnapshot();
      const newLight: MapLight = {
        id: createUid('light'),
        x: Number(cell.x.toFixed(2)),
        y: Number(cell.y.toFixed(2)),
        height: 1.6,
        color: activeLightColor,
        radius: activeLightRadius,
        intensity: 2.8,
        flicker: activeLightColor === '#f97316' || activeLightColor === '#fb923c' || activeLightColor === '#fbbf24',
        label: 'Luce',
      };
      onMapChange((prev) => ({ ...prev, lights: [...prev.lights, newLight] }));
      onSelect({ kind: 'light', id: newLight.id });
      return;
    }

    if (activeTool === EditorTool.SPAWN) {
      onPushUndoSnapshot();
      onMapChange((prev) => ({ ...prev, spawn: { ...prev.spawn, x: Number(cell.x.toFixed(2)), y: Number(cell.y.toFixed(2)) } }));
      onSelect({ kind: 'spawn' });
      dragRef.current = { active: true, mode: 'rotate_spawn', lastScreenX: e.clientX, lastScreenY: e.clientY };
      return;
    }

    // Pennelli continui
    onPushUndoSnapshot();
    dragRef.current = { active: true, mode: 'paint', lastScreenX: e.clientX, lastScreenY: e.clientY };
    applyBrushAt(cell.x, cell.y);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cell = screenToCell(e.clientX, e.clientY);
    setHoverCell(cell);

    if (!dragRef.current.active) return;

    if (dragRef.current.mode === 'pan') {
      const dx = e.clientX - dragRef.current.lastScreenX;
      const dy = e.clientY - dragRef.current.lastScreenY;
      dragRef.current.lastScreenX = e.clientX;
      dragRef.current.lastScreenY = e.clientY;
      setView((prev) => ({ ...prev, offsetX: prev.offsetX + dx, offsetY: prev.offsetY + dy }));
      return;
    }

    if (dragRef.current.mode === 'paint') {
      applyBrushAt(cell.x, cell.y);
      return;
    }

    if (dragRef.current.mode === 'move_pokemon' && dragRef.current.targetId) {
      const id = dragRef.current.targetId;
      onMapChange((prev) => ({
        ...prev,
        pokemon: (prev.pokemon ?? []).map((p) =>
          p.id === id
            ? {
                ...p,
                x: Number(Math.max(0.4, Math.min(prev.grid.cols - 0.4, cell.x)).toFixed(2)),
                y: Number(Math.max(0.4, Math.min(prev.grid.rows - 0.4, cell.y)).toFixed(2)),
              }
            : p
        ),
      }));
      return;
    }

    if (dragRef.current.mode === 'move_prop' && dragRef.current.targetId) {
      const id = dragRef.current.targetId;
      onMapChange((prev) => ({
        ...prev,
        props: prev.props.map((p) =>
          p.id === id
            ? {
                ...p,
                x: Number(Math.max(0.4, Math.min(prev.grid.cols - 0.4, cell.x)).toFixed(2)),
                y: Number(Math.max(0.4, Math.min(prev.grid.rows - 0.4, cell.y)).toFixed(2)),
              }
            : p
        ),
      }));
      return;
    }

    if (dragRef.current.mode === 'move_zone' && dragRef.current.targetId) {
      const id = dragRef.current.targetId;
      onMapChange((prev) => ({
        ...prev,
        zones: (prev.zones ?? []).map((z) =>
          z.id === id
            ? {
                ...z,
                x: Math.max(0, Math.min(prev.grid.cols - z.w, Math.round(cell.x - z.w / 2))),
                y: Math.max(0, Math.min(prev.grid.rows - z.h, Math.round(cell.y - z.h / 2))),
              }
            : z
        ),
      }));
      return;
    }

    if (dragRef.current.mode === 'move_light' && dragRef.current.targetId) {
      const id = dragRef.current.targetId;
      onMapChange((prev) => ({
        ...prev,
        lights: prev.lights.map((l) =>
          l.id === id
            ? {
                ...l,
                x: Number(Math.max(0.4, Math.min(prev.grid.cols - 0.4, cell.x)).toFixed(2)),
                y: Number(Math.max(0.4, Math.min(prev.grid.rows - 0.4, cell.y)).toFixed(2)),
              }
            : l
        ),
      }));
      return;
    }

    if (dragRef.current.mode === 'move_spawn') {
      onMapChange((prev) => ({
        ...prev,
        spawn: {
          ...prev.spawn,
          x: Number(Math.max(0.5, Math.min(prev.grid.cols - 0.5, cell.x)).toFixed(2)),
          y: Number(Math.max(0.5, Math.min(prev.grid.rows - 0.5, cell.y)).toFixed(2)),
        },
      }));
      return;
    }

    if (dragRef.current.mode === 'rotate_spawn') {
      onMapChange((prev) => {
        const dx = cell.x - prev.spawn.x;
        const dy = cell.y - prev.spawn.y;
        if (Math.hypot(dx, dy) < 0.25) return prev;
        // yaw=0 guarda verso Nord (-Y in 2D -> -Z in 3D)
        const yaw = Math.atan2(-dx, -dy);
        return { ...prev, spawn: { ...prev.spawn, yaw: Number(yaw.toFixed(2)) } };
      });
    }
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = canvasRef.current!.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setView((prev) => {
      const nextZoom = Math.max(0.4, Math.min(3.2, prev.zoom * factor));
      const ratio = nextZoom / prev.zoom;
      return {
        zoom: nextZoom,
        offsetX: mx - (mx - prev.offsetX) * ratio,
        offsetY: my - (my - prev.offsetY) * ratio,
      };
    });
  };

  const hoveredInfo =
    hoverCell && inBounds(Math.floor(hoverCell.x), Math.floor(hoverCell.y), map.grid)
      ? {
          x: Math.floor(hoverCell.x),
          y: Math.floor(hoverCell.y),
          elev: sampleElevation(map, hoverCell.x, hoverCell.y).toFixed(1),
          terrain: TERRAIN_MAP[map.terrain[cellIndex(Math.floor(hoverCell.x), Math.floor(hoverCell.y), map.grid.cols)]].label,
        }
      : null;

  const cursorClass =
    spaceDown || activeTool === EditorTool.PAN
      ? 'cursor-grab active:cursor-grabbing'
      : activeTool === EditorTool.SELECT
        ? 'cursor-default'
        : 'cursor-crosshair';

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.dataTransfer.types.includes('application/x-pokelar-pokemon')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (!dragHover) setDragHover(true);
      setHoverCell(screenToCell(e.clientX, e.clientY));
    }
  };

  const handleDragLeave = () => {
    if (dragHover) setDragHover(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    const raw = e.dataTransfer.getData('application/x-pokelar-pokemon');
    setDragHover(false);
    if (!raw) return;
    e.preventDefault();
    try {
      const payload = JSON.parse(raw) as { dexId: number; form?: string; shiny?: boolean };
      if (typeof payload.dexId !== 'number') return;
      const cell = screenToCell(e.clientX, e.clientY);
      const clampedX = Math.max(0.5, Math.min(map.grid.cols - 0.5, cell.x));
      const clampedY = Math.max(0.5, Math.min(map.grid.rows - 0.5, cell.y));
      onPushUndoSnapshot();
      const newPk: PlacedPokemon = {
        id: createUid('pk'),
        dexId: payload.dexId,
        form: payload.form || 'regular',
        x: Number(clampedX.toFixed(2)),
        y: Number(clampedY.toFixed(2)),
        rotation: 0,
        scale: 1.0,
        shiny: payload.shiny || undefined,
        animMode: 'idle',
      };
      onMapChange((prev) => ({ ...prev, pokemon: [...(prev.pokemon ?? []), newPk] }));
      onSelect({ kind: 'pokemon', id: newPk.id });
      void pokemonAssets.fetchSpeciesDetails(payload.dexId);
    } catch {
      // Payload non valido
    }
  };

  return (
    <div
      ref={containerRef}
      className={`relative h-full w-full overflow-hidden bg-[#0d1014] ${dragHover ? 'ring-2 ring-inset ring-[#d97706]' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <canvas
        ref={canvasRef}
        className={`block h-full w-full touch-none ${cursorClass}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => setHoverCell(null)}
        onWheel={handleWheel}
        onContextMenu={(e) => e.preventDefault()}
        onDoubleClick={() => {
          if (activeTool === EditorTool.SELECT && selection?.kind === 'spawn' && onEnterInsideView) {
            onEnterInsideView();
          }
        }}
      />

      {/* Barra inferiore discreta con coordinate reali VTT e controlli zoom */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 rounded-md border border-[#28303b] bg-[#14181e]/92 px-3 py-1.5 font-mono text-xs text-[#9aa7b6] tabular-nums">
          <span>
            {map.grid.cols}×{map.grid.rows} celle
          </span>
          <span aria-hidden="true" className="text-[#4a5565]">·</span>
          <span>{map.grid.cellSizeMeters.toFixed(1)} m/cella</span>
          {map.environment3d && (
            <>
              <span aria-hidden="true" className="text-[#4a5565]">·</span>
              <span className="text-emerald-300">3D: {map.environment3d.name}</span>
            </>
          )}
          {hoveredInfo && (
            <>
              <span aria-hidden="true" className="text-[#4a5565]">·</span>
              <span className="text-[#e8edf2]">
                {hoveredInfo.x}, {hoveredInfo.y}
              </span>
              <span aria-hidden="true" className="text-[#4a5565]">·</span>
              <span>Quota {hoveredInfo.elev} m</span>
              <span aria-hidden="true" className="text-[#4a5565]">·</span>
              <span className="text-[#c5d0dc]">{hoveredInfo.terrain}</span>
            </>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-1 rounded-md border border-[#28303b] bg-[#14181e]/92 p-1">
          <button
            type="button"
            onClick={() => setView((v) => ({ ...v, zoom: Math.max(0.4, v.zoom * 0.85) }))}
            className="rounded px-2 py-1 font-mono text-xs text-[#c5d0dc] transition-colors hover:bg-[#232a34] hover:text-white"
            title="Riduci zoom"
          >
            −
          </button>
          <span className="min-w-[46px] text-center font-mono text-xs text-[#9aa7b6] tabular-nums">
            {Math.round(view.zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setView((v) => ({ ...v, zoom: Math.min(3.2, v.zoom * 1.18) }))}
            className="rounded px-2 py-1 font-mono text-xs text-[#c5d0dc] transition-colors hover:bg-[#232a34] hover:text-white"
            title="Aumenta zoom"
          >
            +
          </button>
          <button
            type="button"
            onClick={fitView}
            className="ml-0.5 rounded px-2 py-1 text-xs text-[#c5d0dc] transition-colors hover:bg-[#232a34] hover:text-white whitespace-nowrap"
            title="Centra mappa (F)"
          >
            Adatta
          </button>
        </div>
      </div>
    </div>
  );
};
