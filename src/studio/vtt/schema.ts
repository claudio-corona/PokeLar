/**
 * Schema canonico per planimetrie VTT 2D/3D.
 * Progettato per essere serializzato in JSON e riutilizzato direttamente
 * da motori di linea di vista (LOS), illuminazione dinamica e navigazione 3D.
 */

export const BiomeType = {
  CAVE: 'cave',
  STATION: 'station',
  MOUNTAIN: 'mountain',
  FOREST: 'forest',
} as const;
export type BiomeType = typeof BiomeType[keyof typeof BiomeType];

export const TerrainType = {
  VOID: 'void',
  STONE: 'stone',
  CAVE_FLOOR: 'cave_floor',
  DIRT: 'dirt',
  GRASS: 'grass',
  MOSS: 'moss',
  SNOW: 'snow',
  ROCK: 'rock',
  WATER: 'water',
  LAB_FLOOR: 'lab_floor',
  LAB_GRATE: 'lab_grate',
  ICE: 'ice',
} as const;
export type TerrainType = typeof TerrainType[keyof typeof TerrainType];

export const WallType = {
  NONE: 0,
  CAVE_ROCK: 1,
  BULKHEAD: 2,
  REINFORCED: 3,
  CLIFF: 4,
} as const;
export type WallType = typeof WallType[keyof typeof WallType];

export const PropType = {
  PINE: 'pine',
  OAK: 'oak',
  BOULDER: 'boulder',
  STALAGMITE: 'stalagmite',
  CRYSTAL: 'crystal',
  CONSOLE: 'console',
  LAB_TABLE: 'lab_table',
  DOOR_BULKHEAD: 'door_bulkhead',
  CRATE: 'crate',
  LANTERN: 'lantern',
  CAMPFIRE: 'campfire',
  FALLEN_LOG: 'fallen_log',
  SERVER_RACK: 'server_rack',
  PILLAR: 'pillar',
  SIGNPOST: 'signpost',
  SHRUB: 'shrub',
} as const;
export type PropType = typeof PropType[keyof typeof PropType];

export const TimeOfDay = {
  DAY: 'day',
  DUSK: 'dusk',
  NIGHT: 'night',
  UNDERGROUND: 'underground',
} as const;
export type TimeOfDay = typeof TimeOfDay[keyof typeof TimeOfDay];

export const EditorTool = {
  SELECT: 'select',
  PAN: 'pan',
  TERRAIN: 'terrain',
  WALL: 'wall',
  ELEVATION: 'elevation',
  PROP: 'prop',
  POKEMON: 'pokemon',
  ZONE: 'zone',
  LIGHT: 'light',
  SPAWN: 'spawn',
  ERASE: 'erase',
} as const;
export type EditorTool = typeof EditorTool[keyof typeof EditorTool];

export const ViewMode = {
  PLAN_2D: '2d',
  ORBIT_3D: '3d_orbit',
  INSIDE_3D: '3d_inside',
} as const;
export type ViewMode = typeof ViewMode[keyof typeof ViewMode];

export type ViewRole = 'master' | 'player';
export type PropState = 'open' | 'closed' | 'locked' | 'active' | 'off' | 'broken';
export type LightRole = 'normal' | 'emergency' | 'natural' | 'fire';
export type HazardType = 'trigger' | 'fire' | 'flood' | 'rubble';
export type MovementMode = 'free' | 'prompt' | 'locked';

export type ElevationBrushMode = 'raise' | 'lower' | 'smooth' | 'flatten';

export interface GridConfig {
  cols: number;
  rows: number;
  /** Metri reali per cella (default VTT: 1.5m ≈ 5 ft) */
  cellSizeMeters: number;
}

export interface MapProp {
  id: string;
  type: PropType;
  /** Coordinata in unità cella (0..cols) */
  x: number;
  /** Coordinata in unità cella (0..rows) */
  y: number;
  /** Rotazione sull'asse verticale in radianti */
  rotation: number;
  /** Fattore di scala uniforme (0.5..2.0) */
  scale: number;
  /** Stato dinamico Living World (es. open/closed/locked per porte, active/off per terminali) */
  state?: PropState;
  /** Marca il prop come interattivo dal giocatore o da eventi */
  interactive?: boolean;
  /** Gruppo logico opzionale per azioni massive */
  group?: string;
  /** Etichetta opzionale VTT */
  label?: string;
  /** ID asset 3D personalizzato importato (.zip/.dae/.fbx/.obj/.glb) */
  customAssetId?: string;
}

export interface PlacedPokemon {
  id: string;
  /** Numero Pokédex nazionale (1..1025+) */
  dexId: number;
  /** Forma alternativa canonica (default: 'regular') */
  form?: string;
  /** Coordinata in unità cella (0..cols) */
  x: number;
  /** Coordinata in unità cella (0..rows) */
  y: number;
  /** Rotazione sull'asse verticale in radianti */
  rotation: number;
  /** Moltiplicatore manuale rispetto all'altezza ufficiale (0.25..4.0, default: 1.0) */
  scale?: number;
  /** Variante cromatica shiny */
  shiny?: boolean;
  /** Soprannome opzionale */
  nickname?: string;
  /** Stato animazione corrente (solo Riposo o Camminata) */
  animMode?: 'idle' | 'walk';
  /** Visibilità controllata dal Master o dagli eventi */
  visible?: boolean;
  /** Stato addormentato (es. scenario Ursaring) */
  asleep?: boolean;
  /** Destinazione opzionale per spostamenti guidati da Event Studio */
  targetX?: number;
  targetY?: number;
}

export interface MapLight {
  id: string;
  /** Coordinata in unità cella */
  x: number;
  /** Coordinata in unità cella */
  y: number;
  /** Altezza dal suolo in metri */
  height: number;
  /** Colore esadecimale */
  color: string;
  /** Raggio d'illuminazione in metri */
  radius: number;
  /** Intensità relativa (0.2..6) */
  intensity: number;
  /** Accesa/spenta (default: true) */
  enabled?: boolean;
  /** Ruolo funzionale per blackout e luci d'emergenza */
  role?: LightRole;
  flicker?: boolean;
  label?: string;
}

export interface HazardZone {
  id: string;
  type: HazardType;
  label: string;
  /** Angolo superiore sinistro in unità cella */
  x: number;
  y: number;
  /** Larghezza e altezza in unità cella */
  w: number;
  h: number;
  active: boolean;
  blocksMovement: boolean;
  blocksLight: boolean;
}

export interface EnvironmentState {
  blackout: boolean;
  emergencyLights: boolean;
  movementMode: MovementMode;
}

export type EventTriggerType =
  | 'manual'
  | 'enter_zone'
  | 'door_state'
  | 'prop_activate'
  | 'timer'
  | 'event_chain';

export interface EventTrigger {
  type: EventTriggerType;
  zoneId?: string;
  propId?: string;
  desiredState?: PropState;
  delaySeconds?: number;
}

export type EventConditionType =
  | 'blackout_is'
  | 'door_state_is'
  | 'hazard_active'
  | 'event_completed';

export interface EventCondition {
  id: string;
  type: EventConditionType;
  targetId?: string;
  expectedBool?: boolean;
  expectedState?: PropState;
}

export type EventActionType =
  | 'set_blackout'
  | 'set_emergency'
  | 'toggle_lights'
  | 'set_door'
  | 'destroy_wall'
  | 'set_hazard'
  | 'wake_or_move_pokemon'
  | 'play_pokemon_cry'
  | 'trigger_event';

export interface EventAction {
  id: string;
  type: EventActionType;
  /** Ritardo opzionale rispetto all'inizio dell'evento (ms) */
  delayMs: number;
  targetId?: string;
  boolValue?: boolean;
  doorState?: 'open' | 'closed' | 'locked';
  lightGroup?: 'all' | 'normal' | 'emergency' | 'fire';
  wallRect?: { x: number; y: number; w: number; h: number };
  destX?: number;
  destY?: number;
  pokemonVisible?: boolean;
  pokemonDexId?: number;
  pokemonForm?: string;
  note?: string;
}

export interface LivingEvent {
  id: string;
  name: string;
  enabled: boolean;
  once: boolean;
  triggered?: boolean;
  trigger: EventTrigger;
  conditions: EventCondition[];
  actions: EventAction[];
}

export interface SpawnPoint {
  x: number;
  y: number;
  /** Orientamento iniziale della camera in radianti (0 = Nord / -Z) */
  yaw: number;
}

export interface WallSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  height: number;
  wallType: WallType;
  blocksLight: boolean;
  blocksMovement: boolean;
}

export interface AtmosphereConfig {
  timeOfDay: TimeOfDay;
  fogDensity: number;
  /** Mostra il soffitto in 3D (grotte / stazioni) */
  ceilingVisible: boolean;
  /** Quota dell'acqua in metri */
  waterLevel: number;
  /** Altezza standard pareti in metri */
  wallHeight: number;
}

export interface MapEnvironment3dConfig {
  assetId: string;
  name: string;
  scale: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  rotationY: number;
  hideProceduralTerrain?: boolean;
}

export interface MapSurfaceOverrides {
  terrain?: Partial<Record<TerrainType, string>>;
  wall?: Partial<Record<WallType, string>>;
}

export interface VttMapDocument {
  schemaVersion: '1.0.0';
  id: string;
  name: string;
  biome: BiomeType;
  grid: GridConfig;
  /** Array row-major di lunghezza cols * rows */
  terrain: TerrainType[];
  /** Array row-major di lunghezza cols * rows (quota in metri) */
  elevation: number[];
  /** Array row-major di lunghezza cols * rows */
  walls: WallType[];
  props: MapProp[];
  pokemon?: PlacedPokemon[];
  zones?: HazardZone[];
  lights: MapLight[];
  spawn: SpawnPoint;
  atmosphere: AtmosphereConfig;
  environment?: EnvironmentState;
  environment3d?: MapEnvironment3dConfig;
  floorTiles?: Record<number,string>;
  wallTiles?: Record<number,string>;
  surfaceOverrides?: MapSurfaceOverrides;
  events?: LivingEvent[];
  /** Segmenti murali derivati automaticamente per LOS/illuminazione VTT */
  derivedWallSegments?: WallSegment[];
  updatedAt: string;
}

export interface TerrainMeta {
  id: TerrainType;
  label: string;
  color2D: string;
  color3D: string;
  roughness: number;
  metalness: number;
  defaultFor?: BiomeType[];
}

export const TERRAIN_CATALOG: TerrainMeta[] = [
  { id: TerrainType.CAVE_FLOOR, label: 'Suolo caverna', color2D: '#cca87b', color3D: '#c7a072', roughness: 0.9, metalness: 0.0, defaultFor: [BiomeType.CAVE] },
  { id: TerrainType.STONE, label: 'Pietra', color2D: '#bcc4cc', color3D: '#b4bec8', roughness: 0.85, metalness: 0.0 },
  { id: TerrainType.LAB_FLOOR, label: 'Pavimento lab', color2D: '#e4edf5', color3D: '#e8f0f6', roughness: 0.38, metalness: 0.08, defaultFor: [BiomeType.STATION] },
  { id: TerrainType.LAB_GRATE, label: 'Griglia tecnica', color2D: '#8ca9c2', color3D: '#86a2ba', roughness: 0.4, metalness: 0.3 },
  { id: TerrainType.GRASS, label: 'Erba', color2D: '#70c850', color3D: '#66c94d', roughness: 0.88, metalness: 0.0, defaultFor: [BiomeType.FOREST] },
  { id: TerrainType.MOSS, label: 'Muschio', color2D: '#4da851', color3D: '#44a049', roughness: 0.92, metalness: 0.0 },
  { id: TerrainType.DIRT, label: 'Sentiero / Terra', color2D: '#e8c47a', color3D: '#e4bc70', roughness: 0.92, metalness: 0.0 },
  { id: TerrainType.ROCK, label: 'Roccia alpina', color2D: '#a2a9b0', color3D: '#9ba3ad', roughness: 0.9, metalness: 0.0, defaultFor: [BiomeType.MOUNTAIN] },
  { id: TerrainType.SNOW, label: 'Neve', color2D: '#f2f8fd', color3D: '#f6fbff', roughness: 0.78, metalness: 0.0 },
  { id: TerrainType.ICE, label: 'Ghiaccio', color2D: '#8ce2f7', color3D: '#7fddfa', roughness: 0.14, metalness: 0.05 },
  { id: TerrainType.WATER, label: 'Acqua', color2D: '#40a0f0', color3D: '#2ca2f0', roughness: 0.12, metalness: 0.05 },
];

export const TERRAIN_MAP: Record<TerrainType, TerrainMeta> = Object.fromEntries(
  TERRAIN_CATALOG.map((item) => [item.id, item])
) as Record<TerrainType, TerrainMeta>;

export interface PropMeta {
  id: PropType;
  label: string;
  biomes: BiomeType[];
  footprintCells: number;
  color2D: string;
  blocksMovement: boolean;
}

export const PROP_CATALOG: PropMeta[] = [
  { id: PropType.PINE, label: 'Pino', biomes: [BiomeType.FOREST, BiomeType.MOUNTAIN], footprintCells: 0.9, color2D: '#274d33', blocksMovement: true },
  { id: PropType.OAK, label: 'Quercia', biomes: [BiomeType.FOREST], footprintCells: 1.15, color2D: '#3d6e35', blocksMovement: true },
  { id: PropType.SHRUB, label: 'Cespuglio', biomes: [BiomeType.FOREST, BiomeType.MOUNTAIN], footprintCells: 0.55, color2D: '#4c7a3e', blocksMovement: false },
  { id: PropType.FALLEN_LOG, label: 'Tronco caduto', biomes: [BiomeType.FOREST], footprintCells: 0.8, color2D: '#6a4d34', blocksMovement: true },
  { id: PropType.BOULDER, label: 'Masso', biomes: [BiomeType.MOUNTAIN, BiomeType.CAVE, BiomeType.FOREST], footprintCells: 0.78, color2D: '#7d8289', blocksMovement: true },
  { id: PropType.STALAGMITE, label: 'Stalagmite', biomes: [BiomeType.CAVE], footprintCells: 0.45, color2D: '#8a7c6e', blocksMovement: true },
  { id: PropType.CRYSTAL, label: 'Cristallo', biomes: [BiomeType.CAVE, BiomeType.MOUNTAIN], footprintCells: 0.5, color2D: '#38bdf8', blocksMovement: true },
  { id: PropType.PILLAR, label: 'Colonna', biomes: [BiomeType.CAVE, BiomeType.STATION], footprintCells: 0.55, color2D: '#6f7782', blocksMovement: true },
  { id: PropType.DOOR_BULKHEAD, label: 'Porta paratia', biomes: [BiomeType.STATION], footprintCells: 0.95, color2D: '#d97706', blocksMovement: false },
  { id: PropType.CONSOLE, label: 'Console', biomes: [BiomeType.STATION], footprintCells: 0.75, color2D: '#38bdf8', blocksMovement: true },
  { id: PropType.LAB_TABLE, label: 'Tavolo lab', biomes: [BiomeType.STATION], footprintCells: 0.95, color2D: '#94a3b8', blocksMovement: true },
  { id: PropType.SERVER_RACK, label: 'Rack server', biomes: [BiomeType.STATION], footprintCells: 0.65, color2D: '#475569', blocksMovement: true },
  { id: PropType.CRATE, label: 'Cassa cargo', biomes: [BiomeType.STATION, BiomeType.CAVE, BiomeType.MOUNTAIN], footprintCells: 0.6, color2D: '#b4742d', blocksMovement: true },
  { id: PropType.LANTERN, label: 'Lanterna', biomes: [BiomeType.CAVE, BiomeType.FOREST, BiomeType.MOUNTAIN], footprintCells: 0.3, color2D: '#f59e0b', blocksMovement: false },
  { id: PropType.CAMPFIRE, label: 'Falò', biomes: [BiomeType.FOREST, BiomeType.CAVE, BiomeType.MOUNTAIN], footprintCells: 0.65, color2D: '#f97316', blocksMovement: false },
  { id: PropType.SIGNPOST, label: 'Segnale', biomes: [BiomeType.FOREST, BiomeType.MOUNTAIN], footprintCells: 0.35, color2D: '#9c7853', blocksMovement: false },
];

export const PROP_MAP: Record<PropType, PropMeta> = Object.fromEntries(
  PROP_CATALOG.map((item) => [item.id, item])
) as Record<PropType, PropMeta>;

export interface BiomeMeta {
  id: BiomeType;
  label: string;
  shortLabel: string;
  description: string;
  defaultWall: WallType;
  defaultTerrain: TerrainType;
  isIndoor: boolean;
  defaultTime: TimeOfDay;
}

export const BIOME_META: Record<BiomeType, BiomeMeta> = {
  [BiomeType.CAVE]: {
    id: BiomeType.CAVE,
    label: 'Grotta carsica',
    shortLabel: 'Grotta',
    description: 'Cunicoli sotterranei, stalagmiti, laghi interni e vene di cristallo.',
    defaultWall: WallType.CAVE_ROCK,
    defaultTerrain: TerrainType.CAVE_FLOOR,
    isIndoor: true,
    defaultTime: TimeOfDay.UNDERGROUND,
  },
  [BiomeType.STATION]: {
    id: BiomeType.STATION,
    label: 'Stazione scientifica',
    shortLabel: 'Stazione',
    description: 'Moduli pressurizzati, paratie, console diagnostiche e laboratori.',
    defaultWall: WallType.BULKHEAD,
    defaultTerrain: TerrainType.LAB_FLOOR,
    isIndoor: true,
    defaultTime: TimeOfDay.DAY,
  },
  [BiomeType.MOUNTAIN]: {
    id: BiomeType.MOUNTAIN,
    label: 'Passo montano',
    shortLabel: 'Montagne',
    description: 'Creste rocciose scolpibili, vette innevate, sentieri e dirupi.',
    defaultWall: WallType.CLIFF,
    defaultTerrain: TerrainType.ROCK,
    isIndoor: false,
    defaultTime: TimeOfDay.DAY,
  },
  [BiomeType.FOREST]: {
    id: BiomeType.FOREST,
    label: 'Bosco alpino',
    shortLabel: 'Boschi',
    description: 'Radure muschiose, torrenti, alberi multi-parte e accampamenti.',
    defaultWall: WallType.NONE,
    defaultTerrain: TerrainType.GRASS,
    isIndoor: false,
    defaultTime: TimeOfDay.DAY,
  },
};

export const WALL_META: Record<WallType, { label: string; color2D: string; color3D: string }> = {
  [WallType.NONE]: { label: 'Nessuno', color2D: 'transparent', color3D: '#000000' },
  [WallType.CAVE_ROCK]: { label: 'Roccia caverna', color2D: '#7d5a3b', color3D: '#946e4c' },
  [WallType.BULKHEAD]: { label: 'Paratia modulo', color2D: '#507aa3', color3D: '#729bc4' },
  [WallType.REINFORCED]: { label: 'Muro blindato', color2D: '#405b78', color3D: '#5c7896' },
  [WallType.CLIFF]: { label: 'Parete rocciosa', color2D: '#787e87', color3D: '#8c95a0' },
};

export function createUid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function cellIndex(x: number, y: number, cols: number): number {
  return y * cols + x;
}

export function inBounds(x: number, y: number, grid: GridConfig): boolean {
  return x >= 0 && y >= 0 && x < grid.cols && y < grid.rows;
}

/**
 * Interpolazione bilineare della quota del terreno in metri.
 * Utilizzata sia dal posizionamento props in 3D che dalla camera in prima persona.
 */
export function sampleElevation(map: VttMapDocument, cellX: number, cellY: number): number {
  const { cols, rows } = map.grid;
  const gx = Math.max(0, Math.min(cols - 1.001, cellX - 0.5));
  const gy = Math.max(0, Math.min(rows - 1.001, cellY - 0.5));
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const x1 = Math.min(cols - 1, x0 + 1);
  const y1 = Math.min(rows - 1, y0 + 1);
  const tx = gx - x0;
  const ty = gy - y0;

  const e00 = map.elevation[y0 * cols + x0] ?? 0;
  const e10 = map.elevation[y0 * cols + x1] ?? 0;
  const e01 = map.elevation[y1 * cols + x0] ?? 0;
  const e11 = map.elevation[y1 * cols + x1] ?? 0;

  const a = e00 + (e10 - e00) * tx;
  const b = e01 + (e11 - e01) * tx;
  return a + (b - a) * ty;
}

/**
 * Converte coordinate cella (x, y) in coordinate mondo Three.js (x, z) centrate sull'origine.
 */
export function cellToWorld(map: VttMapDocument, cellX: number, cellY: number): { x: number; z: number } {
  const s = map.grid.cellSizeMeters;
  return {
    x: (cellX - map.grid.cols / 2) * s,
    z: (cellY - map.grid.rows / 2) * s,
  };
}

export function worldToCell(map: VttMapDocument, wx: number, wz: number): { x: number; y: number } {
  const s = map.grid.cellSizeMeters;
  return {
    x: wx / s + map.grid.cols / 2,
    y: wz / s + map.grid.rows / 2,
  };
}

/**
 * Estrae i segmenti murali di confine (con merge di segmenti adiacenti collineari)
 * pronti per raycasting di linea di vista (LOS) e occlusioni di luce nei VTT 2D/3D.
 */
export function extractWallSegments(map: VttMapDocument): WallSegment[] {
  const { cols, rows, cellSizeMeters } = map.grid;
  const segments: WallSegment[] = [];
  const wallH = map.atmosphere.wallHeight;

  const wallAt = (x: number, y: number): WallType => {
    if (x < 0 || y < 0 || x >= cols || y >= rows) return WallType.NONE;
    return map.walls[y * cols + x];
  };

  // Orizzontali (bordi superiori e inferiori)
  for (let y = 0; y <= rows; y++) {
    let runStart = -1;
    let runType:WallType = WallType.NONE;
    for (let x = 0; x <= cols; x++) {
      const above = wallAt(x, y - 1);
      const below = wallAt(x, y);
      const hasEdge = x < cols && ((above !== WallType.NONE) !== (below !== WallType.NONE));
      const edgeType = above !== WallType.NONE ? above : below;

      if (hasEdge && runStart === -1) {
        runStart = x;
        runType = edgeType;
      } else if (hasEdge && edgeType === runType) {
        continue;
      } else if (runStart !== -1) {
        segments.push({
          x1: runStart * cellSizeMeters,
          y1: y * cellSizeMeters,
          x2: x * cellSizeMeters,
          y2: y * cellSizeMeters,
          height: wallH,
          wallType: runType,
          blocksLight: runType !== WallType.NONE,
          blocksMovement: runType !== WallType.NONE,
        });
        if (hasEdge) {
          runStart = x;
          runType = edgeType;
        } else {
          runStart = -1;
          runType = WallType.NONE;
        }
      }
    }
  }

  // Verticali (bordi sinistri e destri)
  for (let x = 0; x <= cols; x++) {
    let runStart = -1;
    let runType:WallType = WallType.NONE;
    for (let y = 0; y <= rows; y++) {
      const left = wallAt(x - 1, y);
      const right = wallAt(x, y);
      const hasEdge = y < rows && ((left !== WallType.NONE) !== (right !== WallType.NONE));
      const edgeType = left !== WallType.NONE ? left : right;

      if (hasEdge && runStart === -1) {
        runStart = y;
        runType = edgeType;
      } else if (hasEdge && edgeType === runType) {
        continue;
      } else if (runStart !== -1) {
        segments.push({
          x1: x * cellSizeMeters,
          y1: runStart * cellSizeMeters,
          x2: x * cellSizeMeters,
          y2: y * cellSizeMeters,
          height: wallH,
          wallType: runType,
          blocksLight: runType !== WallType.NONE,
          blocksMovement: runType !== WallType.NONE,
        });
        if (hasEdge) {
          runStart = y;
          runType = edgeType;
        } else {
          runStart = -1;
          runType = WallType.NONE;
        }
      }
    }
  }

  return segments;
}

export function serializeVttMap(map: VttMapDocument): string {
  const payload: VttMapDocument = {
    ...map,
    derivedWallSegments: extractWallSegments(map),
    updatedAt: new Date().toISOString(),
  };
  return JSON.stringify(payload, null, 2);
}

export function validateVttMap(raw: unknown): VttMapDocument | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<VttMapDocument>;
  if (!obj.grid || typeof obj.grid.cols !== 'number' || typeof obj.grid.rows !== 'number') {
    return null;
  }
  const total = obj.grid.cols * obj.grid.rows;
  const tiles=(record?:Record<number,string>)=>Object.fromEntries(Object.entries(record??{}).filter(
    ([key,id])=>String(Number(key))===key&&Number.isInteger(+key)&&+key>=0&&+key<total&&typeof id==='string'&&/^[a-z0-9_:.-]{1,140}$/i.test(id)
  ));
  if (!Array.isArray(obj.terrain) || obj.terrain.length !== total) return null;
  if (!Array.isArray(obj.elevation) || obj.elevation.length !== total) return null;
  if (!Array.isArray(obj.walls) || obj.walls.length !== total) return null;
  if (!Array.isArray(obj.props) || !Array.isArray(obj.lights)) return null;
  if (!obj.spawn || typeof obj.spawn.x !== 'number' || typeof obj.spawn.y !== 'number') return null;

  return {
    schemaVersion: '1.0.0',
    id: obj.id ?? createUid('map'),
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name : 'Mappa importata',
    biome: obj.biome && obj.biome in BIOME_META ? obj.biome : BiomeType.CAVE,
    grid: {
      cols: obj.grid.cols,
      rows: obj.grid.rows,
      cellSizeMeters: typeof obj.grid.cellSizeMeters === 'number' ? obj.grid.cellSizeMeters : 1.5,
    },
    terrain: obj.terrain, floorTiles:tiles(obj.floorTiles),wallTiles:tiles(obj.wallTiles),
    elevation: obj.elevation,
    walls: obj.walls,
    props: obj.props.map((p) => ({
      ...p,
      ...(typeof p.customAssetId === 'string' && p.customAssetId ? { customAssetId: p.customAssetId } : {}),
    })),
    pokemon: Array.isArray(obj.pokemon)
      ? obj.pokemon
          .filter((pk): pk is PlacedPokemon => Boolean(pk && typeof pk.dexId === 'number' && typeof pk.x === 'number' && typeof pk.y === 'number'))
          .map((pk) => ({
            ...pk,
            id: typeof pk.id === 'string' && pk.id ? pk.id : createUid('pk'),
            form: typeof pk.form === 'string' && pk.form ? pk.form : 'regular',
            rotation: typeof pk.rotation === 'number' && Number.isFinite(pk.rotation) ? pk.rotation : 0,
            scale: typeof pk.scale === 'number' && Number.isFinite(pk.scale) ? Math.max(0.25, Math.min(4.0, pk.scale)) : 1.0,
            animMode: pk.animMode === 'walk' ? 'walk' : 'idle',
            visible: pk.visible !== false,
            asleep: Boolean(pk.asleep),
          }))
      : [],
    zones: Array.isArray(obj.zones) ? obj.zones : [],
    lights: obj.lights,
    spawn: obj.spawn,
    atmosphere: obj.atmosphere ?? {
      timeOfDay: TimeOfDay.DAY,
      fogDensity: 0.014,
      ceilingVisible: obj.biome === BiomeType.CAVE || obj.biome === BiomeType.STATION,
      waterLevel: -0.25,
      wallHeight: 3.4,
    },
    environment: obj.environment
      ? {
          blackout: Boolean(obj.environment.blackout),
          emergencyLights: Boolean(obj.environment.emergencyLights),
          movementMode:
            obj.environment.movementMode === 'locked' || obj.environment.movementMode === 'prompt'
              ? obj.environment.movementMode
              : 'free',
        }
      : { blackout: false, emergencyLights: false, movementMode: 'free' },
    ...(obj.environment3d &&
    typeof obj.environment3d === 'object' &&
    typeof obj.environment3d.assetId === 'string' &&
    obj.environment3d.assetId
      ? {
          environment3d: {
            assetId: obj.environment3d.assetId,
            name:
              typeof obj.environment3d.name === 'string' && obj.environment3d.name
                ? obj.environment3d.name
                : 'Ambiente 3D',
            scale:
              typeof obj.environment3d.scale === 'number' && Number.isFinite(obj.environment3d.scale)
                ? Math.max(0.2, Math.min(4, obj.environment3d.scale))
                : 1,
            offsetX:
              typeof obj.environment3d.offsetX === 'number' && Number.isFinite(obj.environment3d.offsetX)
                ? obj.environment3d.offsetX
                : 0,
            offsetY:
              typeof obj.environment3d.offsetY === 'number' && Number.isFinite(obj.environment3d.offsetY)
                ? obj.environment3d.offsetY
                : 0,
            offsetZ:
              typeof obj.environment3d.offsetZ === 'number' && Number.isFinite(obj.environment3d.offsetZ)
                ? obj.environment3d.offsetZ
                : 0,
            rotationY:
              typeof obj.environment3d.rotationY === 'number' && Number.isFinite(obj.environment3d.rotationY)
                ? obj.environment3d.rotationY
                : 0,
            hideProceduralTerrain: Boolean(obj.environment3d.hideProceduralTerrain),
          },
        }
      : {}),
    ...(obj.surfaceOverrides && typeof obj.surfaceOverrides === 'object'
      ? {
          surfaceOverrides: {
            ...(obj.surfaceOverrides.terrain && typeof obj.surfaceOverrides.terrain === 'object'
              ? {
                  terrain: Object.fromEntries(
                    Object.entries(obj.surfaceOverrides.terrain).filter(
                      ([, v]) => typeof v === 'string' && v.length > 0
                    )
                  ) as Partial<Record<TerrainType, string>>,
                }
              : {}),
            ...(obj.surfaceOverrides.wall && typeof obj.surfaceOverrides.wall === 'object'
              ? {
                  wall: Object.fromEntries(
                    Object.entries(obj.surfaceOverrides.wall).filter(
                      ([, v]) => typeof v === 'string' && v.length > 0
                    )
                  ) as Partial<Record<WallType, string>>,
                }
              : {}),
          },
        }
      : {}),
    events: Array.isArray(obj.events) ? obj.events : [],
    updatedAt: new Date().toISOString(),
  };
}
