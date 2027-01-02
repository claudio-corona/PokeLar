import {
  BiomeType,
  createUid,
  MapLight,
  MapProp,
  PlacedPokemon,
  PropType,
  TerrainType,
  TimeOfDay,
  VttMapDocument,
  WallType,
} from './schema';

const DEFAULT_COLS = 36;
const DEFAULT_ROWS = 28;
const CELL_SIZE_M = 1.5;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const a = hash2D(xi, yi, seed);
  const b = hash2D(xi + 1, yi, seed);
  const c = hash2D(xi, yi + 1, seed);
  const d = hash2D(xi + 1, yi + 1, seed);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, seed: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    val += valueNoise(x * freq, y * freq, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return val / norm;
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function carveRect(
  walls: WallType[],
  terrain: TerrainType[],
  cols: number,
  rows: number,
  x0: number,
  y0: number,
  w: number,
  h: number,
  floor: TerrainType
): void {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      if (x >= 1 && y >= 1 && x < cols - 1 && y < rows - 1) {
        const idx = y * cols + x;
        walls[idx] = WallType.NONE;
        terrain[idx] = floor;
      }
    }
  }
}

export function generateCaveMap(seed = 42): VttMapDocument {
  const cols = DEFAULT_COLS;
  const rows = DEFAULT_ROWS;
  const rng = mulberry32(seed);
  const total = cols * rows;
  const terrain = new Array<TerrainType>(total).fill(TerrainType.CAVE_FLOOR);
  const elevation = new Array<number>(total).fill(0);
  const walls = new Array<WallType>(total).fill(WallType.CAVE_ROCK);
  const props: MapProp[] = [];
  const lights: MapLight[] = [];

  // Definizione camere organiche e gallerie
  const chambers = [
    { cx: 7, cy: 19, rx: 4.5, ry: 4.2, name: 'Ingresso' },
    { cx: 16, cy: 14, rx: 6.2, ry: 5.5, name: 'Sala Grande' },
    { cx: 27, cy: 9, rx: 5.2, ry: 4.4, name: 'Grotta dei Cristalli' },
    { cx: 26, cy: 20, rx: 4.8, ry: 4.0, name: 'Bacino Sotterraneo' },
  ];

  const tunnels = [
    [chambers[0], chambers[1]],
    [chambers[1], chambers[2]],
    [chambers[1], chambers[3]],
    [chambers[2], chambers[3]],
  ];

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const idx = y * cols + x;
      const n = fbm(x * 0.14, y * 0.14, seed, 3);
      let inside = false;

      if (x > 1 && y > 1 && x < cols - 2 && y < rows - 2) {
        for (const c of chambers) {
          const dx = (x - c.cx) / c.rx;
          const dy = (y - c.cy) / c.ry;
          if (dx * dx + dy * dy < 0.92 + (n - 0.5) * 0.55) {
            inside = true;
            break;
          }
        }
        if (!inside) {
          for (const [a, b] of tunnels) {
            const d = distToSegment(x, y, a.cx, a.cy, b.cx, b.cy);
            if (d < 1.9 + (n - 0.5) * 1.1) {
              inside = true;
              break;
            }
          }
        }
      }

      if (inside) {
        walls[idx] = WallType.NONE;
        const floorNoise = fbm(x * 0.22, y * 0.22, seed + 51, 3);
        elevation[idx] = Number(((floorNoise - 0.45) * 0.65).toFixed(2));

        // Lago sotterraneo nella camera sud-est
        const poolDist = Math.hypot((x - chambers[3].cx) / 3.4, (y - chambers[3].cy) / 2.7);
        if (poolDist < 0.85 + (floorNoise - 0.5) * 0.35) {
          terrain[idx] = TerrainType.WATER;
          elevation[idx] = -0.55;
        } else if (Math.hypot(x - chambers[2].cx, y - chambers[2].cy) < 4.5 && floorNoise > 0.53) {
          terrain[idx] = TerrainType.STONE;
        } else {
          terrain[idx] = TerrainType.CAVE_FLOOR;
        }
      } else {
        elevation[idx] = 0;
      }
    }
  }

  // Aggiunta pilastri naturali, stalagmiti, cristalli e lanterne
  const crystalPositions = [
    { x: 26.2, y: 7.4 },
    { x: 29.3, y: 9.8 },
    { x: 24.4, y: 10.6 },
    { x: 27.6, y: 11.4 },
  ];
  for (const cp of crystalPositions) {
    props.push({
      id: createUid('prop'),
      type: PropType.CRYSTAL,
      x: cp.x,
      y: cp.y,
      rotation: rng() * Math.PI * 2,
      scale: 0.9 + rng() * 0.5,
      label: 'Cristallo azzurro',
    });
  }

  // Luci dei cristalli e del campo base
  lights.push(
    {
      id: createUid('light'),
      x: 27,
      y: 9,
      height: 1.4,
      color: '#38bdf8',
      radius: 13,
      intensity: 3.4,
      flicker: true,
      label: 'Bagliore cristalli',
    },
    {
      id: createUid('light'),
      x: 16.5,
      y: 14.5,
      height: 0.9,
      color: '#fb923c',
      radius: 12,
      intensity: 3.2,
      flicker: true,
      label: 'Falò spedizione',
    },
    {
      id: createUid('light'),
      x: 7.8,
      y: 18.8,
      height: 1.6,
      color: '#fbbf24',
      radius: 9,
      intensity: 2.3,
      flicker: true,
      label: 'Lanterna ingresso',
    },
    {
      id: createUid('light'),
      x: 25.8,
      y: 19.6,
      height: 1.3,
      color: '#2dd4bf',
      radius: 10,
      intensity: 2.2,
      label: 'Riflesso lago',
    }
  );

  // Falò e accampamento nella Sala Grande
  props.push(
    { id: createUid('prop'), type: PropType.CAMPFIRE, x: 16.5, y: 14.5, rotation: 0, scale: 1.05, label: 'Falò' },
    { id: createUid('prop'), type: PropType.CRATE, x: 14.0, y: 15.6, rotation: 0.35, scale: 0.95, label: 'Rifornimenti' },
    { id: createUid('prop'), type: PropType.CRATE, x: 14.8, y: 16.2, rotation: -0.2, scale: 0.85 },
    { id: createUid('prop'), type: PropType.LANTERN, x: 7.8, y: 18.8, rotation: 0, scale: 1.0, label: 'Lanterna' },
    { id: createUid('prop'), type: PropType.PILLAR, x: 13.5, y: 12.2, rotation: 0, scale: 1.25 },
    { id: createUid('prop'), type: PropType.PILLAR, x: 19.2, y: 15.8, rotation: 0, scale: 1.15 }
  );

  // Stalagmiti e massi sparsi lungo i bordi liberi
  for (let i = 0; i < 20; i++) {
    const px = 3 + rng() * (cols - 6);
    const py = 3 + rng() * (rows - 6);
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    const idx = iy * cols + ix;
    if (walls[idx] !== WallType.NONE || terrain[idx] === TerrainType.WATER) continue;
    // Lascia spazio al centro delle camere
    const tooClose = props.some((p) => Math.hypot(p.x - px, p.y - py) < 1.8)
      || Math.hypot(px - 7.5, py - 19) < 2.2
      || Math.hypot(px - 16.5, py - 14.5) < 2.4;
    if (tooClose) continue;
    props.push({
      id: createUid('prop'),
      type: rng() > 0.45 ? PropType.STALAGMITE : PropType.BOULDER,
      x: Number(px.toFixed(2)),
      y: Number(py.toFixed(2)),
      rotation: rng() * Math.PI * 2,
      scale: 0.75 + rng() * 0.55,
    });
  }

  return {
    schemaVersion: '1.0.0',
    id: createUid('cave'),
    name: 'Grotta dei Cristalli',
    biome: BiomeType.CAVE,
    grid: { cols, rows, cellSizeMeters: CELL_SIZE_M },
    terrain,
    elevation,
    walls,
    props,
    pokemon: [
      { id: createUid('pk'), dexId: 41, x: 11.4, y: 16.5, rotation: 0.8 },
      { id: createUid('pk'), dexId: 42, x: 20.5, y: 12.2, rotation: -0.9 },
      { id: createUid('pk'), dexId: 50, x: 15.2, y: 15.0, rotation: -0.4 },
      { id: createUid('pk'), dexId: 27, x: 9.6, y: 18.0, rotation: 1.1 },
      { id: createUid('pk'), dexId: 23, x: 25.0, y: 10.1, rotation: -1.4 },
    ] satisfies PlacedPokemon[],
    lights,
    spawn: { x: 8.2, y: 18.8, yaw: -1.15 },
    atmosphere: {
      timeOfDay: TimeOfDay.UNDERGROUND,
      fogDensity: 0.022,
      ceilingVisible: true,
      waterLevel: -0.22,
      wallHeight: 4.2,
    },
    updatedAt: new Date().toISOString(),
  };
}

export function generateStationMap(seed = 108): VttMapDocument {
  const cols = DEFAULT_COLS;
  const rows = DEFAULT_ROWS;
  const total = cols * rows;
  const terrain = new Array<TerrainType>(total).fill(TerrainType.LAB_FLOOR);
  const elevation = new Array<number>(total).fill(0);
  const walls = new Array<WallType>(total).fill(WallType.BULKHEAD);
  const props: MapProp[] = [];
  const lights: MapLight[] = [];

  // Stanza di controllo centrale (Hub ottagonale / rettangolare)
  carveRect(walls, terrain, cols, rows, 13, 10, 10, 8, TerrainType.LAB_FLOOR);
  // Corridoi cardinali
  carveRect(walls, terrain, cols, rows, 7, 13, 7, 2, TerrainType.LAB_GRATE); // Ovest
  carveRect(walls, terrain, cols, rows, 22, 13, 7, 2, TerrainType.LAB_GRATE); // Est
  carveRect(walls, terrain, cols, rows, 17, 5, 2, 6, TerrainType.LAB_GRATE); // Nord
  carveRect(walls, terrain, cols, rows, 17, 17, 2, 5, TerrainType.LAB_GRATE); // Sud

  // Laboratorio ricerca (Ovest)
  carveRect(walls, terrain, cols, rows, 3, 9, 6, 10, TerrainType.LAB_FLOOR);
  // Sala server e criogenica (Est)
  carveRect(walls, terrain, cols, rows, 27, 9, 6, 10, TerrainType.LAB_GRATE);
  // Ponte di osservazione (Nord)
  carveRect(walls, terrain, cols, rows, 12, 2, 12, 4, TerrainType.LAB_FLOOR);
  // Camera stagna d'ingresso (Sud)
  carveRect(walls, terrain, cols, rows, 14, 21, 8, 5, TerrainType.LAB_FLOOR);

  // Griglia tecnica sul perimetro della sala centrale
  for (let x = 14; x < 22; x++) {
    terrain[11 * cols + x] = TerrainType.LAB_GRATE;
    terrain[16 * cols + x] = TerrainType.LAB_GRATE;
  }

  // Paratie / porte nei passaggi chiave
  const doors = [
    { x: 18, y: 18.0, rot: 0, label: 'Airlock Sud' },
    { x: 18, y: 9.5, rot: 0, label: 'Osservatorio' },
    { x: 12.5, y: 14.0, rot: Math.PI / 2, label: 'Ala Bio-Lab' },
    { x: 23.5, y: 14.0, rot: Math.PI / 2, label: 'Sala Server' },
  ];
  for (const d of doors) {
    props.push({
      id: createUid('prop'),
      type: PropType.DOOR_BULKHEAD,
      x: d.x,
      y: d.y,
      rotation: d.rot,
      scale: 1.0,
      label: d.label,
    });
  }

  // Console comando nell'hub centrale e nel ponte nord
  props.push(
    { id: createUid('prop'), type: PropType.CONSOLE, x: 15.5, y: 13.0, rotation: Math.PI * 0.2, scale: 1.05, label: 'Console A' },
    { id: createUid('prop'), type: PropType.CONSOLE, x: 20.5, y: 13.0, rotation: -Math.PI * 0.2, scale: 1.05, label: 'Console B' },
    { id: createUid('prop'), type: PropType.CONSOLE, x: 18.0, y: 3.1, rotation: 0, scale: 1.2, label: 'Timone / Radar' },
    { id: createUid('prop'), type: PropType.PILLAR, x: 14.0, y: 10.9, rotation: 0, scale: 1.0 },
    { id: createUid('prop'), type: PropType.PILLAR, x: 22.0, y: 10.9, rotation: 0, scale: 1.0 },
    { id: createUid('prop'), type: PropType.PILLAR, x: 14.0, y: 17.1, rotation: 0, scale: 1.0 },
    { id: createUid('prop'), type: PropType.PILLAR, x: 22.0, y: 17.1, rotation: 0, scale: 1.0 },
    // Bio-Lab Ovest
    { id: createUid('prop'), type: PropType.LAB_TABLE, x: 5.8, y: 11.5, rotation: 0, scale: 1.05, label: 'Banco campioni' },
    { id: createUid('prop'), type: PropType.LAB_TABLE, x: 5.8, y: 16.5, rotation: 0, scale: 1.05, label: 'Analisi chimiche' },
    { id: createUid('prop'), type: PropType.CRATE, x: 3.8, y: 10.2, rotation: 0.1, scale: 0.9 },
    // Sala Server Est
    { id: createUid('prop'), type: PropType.SERVER_RACK, x: 31.6, y: 11.0, rotation: -Math.PI / 2, scale: 1.05, label: 'Rack 01' },
    { id: createUid('prop'), type: PropType.SERVER_RACK, x: 31.6, y: 13.0, rotation: -Math.PI / 2, scale: 1.05, label: 'Rack 02' },
    { id: createUid('prop'), type: PropType.SERVER_RACK, x: 31.6, y: 15.0, rotation: -Math.PI / 2, scale: 1.05, label: 'Rack 03' },
    { id: createUid('prop'), type: PropType.SERVER_RACK, x: 31.6, y: 17.0, rotation: -Math.PI / 2, scale: 1.05, label: 'Rack 04' },
    // Stivaggio ingresso Sud
    { id: createUid('prop'), type: PropType.CRATE, x: 15.2, y: 24.4, rotation: 0.08, scale: 1.0, label: 'Tute EVA' },
    { id: createUid('prop'), type: PropType.CRATE, x: 20.8, y: 24.4, rotation: -0.15, scale: 0.95 }
  );

  // Luci fluorescenti / tattiche
  const stationOffset = (seed % 3) * 0.2;
  lights.push(
    { id: createUid('light'), x: 18, y: 14, height: 2.9, color: '#e0f2fe', radius: 14, intensity: 3.0, label: 'Hub principale' },
    { id: createUid('light'), x: 6, y: 14, height: 2.8, color: '#bae6fd', radius: 11, intensity: 2.6, label: 'Bio-Lab' },
    { id: createUid('light'), x: 30, y: 14, height: 2.8, color: '#38bdf8', radius: 11, intensity: 2.6, label: 'Server Bay' },
    { id: createUid('light'), x: 18, y: 4, height: 2.7, color: '#f59e0b', radius: 10, intensity: 2.4 + stationOffset, label: 'Osservatorio' },
    { id: createUid('light'), x: 18, y: 23, height: 2.7, color: '#fb923c', radius: 10, intensity: 2.2, label: 'Camera stagna' }
  );

  return {
    schemaVersion: '1.0.0',
    id: createUid('station'),
    name: 'Base Polare Aurelia',
    biome: BiomeType.STATION,
    grid: { cols, rows, cellSizeMeters: CELL_SIZE_M },
    terrain,
    elevation,
    walls,
    props,
    pokemon: [
      { id: createUid('pk'), dexId: 25, x: 17.0, y: 21.8, rotation: 0.3 },
      { id: createUid('pk'), dexId: 1, x: 15.8, y: 14.2, rotation: 0.9 },
      { id: createUid('pk'), dexId: 4, x: 18.1, y: 14.6, rotation: 0.0 },
      { id: createUid('pk'), dexId: 7, x: 20.1, y: 14.0, rotation: -0.8 },
      { id: createUid('pk'), dexId: 35, x: 6.4, y: 14.0, rotation: 1.5 },
    ] satisfies PlacedPokemon[],
    lights,
    spawn: { x: 18.0, y: 23.2, yaw: 0 },
    atmosphere: {
      timeOfDay: TimeOfDay.DAY,
      fogDensity: 0.008,
      ceilingVisible: true,
      waterLevel: -1.0,
      wallHeight: 3.2,
    },
    updatedAt: new Date().toISOString(),
  };
}

export function generateMountainMap(seed = 77): VttMapDocument {
  const cols = DEFAULT_COLS;
  const rows = DEFAULT_ROWS;
  const rng = mulberry32(seed);
  const total = cols * rows;
  const terrain = new Array<TerrainType>(total).fill(TerrainType.ROCK);
  const elevation = new Array<number>(total).fill(0);
  const walls = new Array<WallType>(total).fill(WallType.NONE);
  const props: MapProp[] = [];
  const lights: MapLight[] = [];

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const idx = y * cols + x;
      const nx = x / cols;
      const ny = y / rows;

      // Due vette laterali con un valico / sentiero sinuoso al centro
      const passCenter = 0.5 + Math.sin(ny * Math.PI * 1.6 + seed * 0.1) * 0.14;
      const distPass = Math.abs(nx - passCenter);
      const ridge = Math.pow(Math.min(1, distPass * 2.1), 1.35) * 6.8;
      const noise = fbm(x * 0.11, y * 0.11, seed, 4) * 3.4;
      const peakBonus =
        Math.max(0, 1 - Math.hypot(nx - 0.18, ny - 0.35) * 3.1) * 4.2 +
        Math.max(0, 1 - Math.hypot(nx - 0.84, ny - 0.58) * 3.0) * 4.5;

      const h = ridge + noise + peakBonus - 1.3;
      elevation[idx] = Number(h.toFixed(2));

      // Sentiero lungo il passo
      if (distPass < 0.068) {
        terrain[idx] = TerrainType.DIRT;
        elevation[idx] = Number((h * 0.35 + 0.6).toFixed(2));
      } else if (elevation[idx] < -0.15) {
        terrain[idx] = TerrainType.ICE;
      } else if (elevation[idx] > 4.2) {
        terrain[idx] = TerrainType.SNOW;
      } else if (elevation[idx] < 1.35 && fbm(x * 0.18, y * 0.18, seed + 13, 2) > 0.42) {
        terrain[idx] = TerrainType.GRASS;
      } else {
        terrain[idx] = TerrainType.ROCK;
      }
    }
  }

  // Piccola zona accampamento lungo il passo
  const campX = 18.0;
  const campY = 17.5;
  props.push(
    { id: createUid('prop'), type: PropType.CAMPFIRE, x: campX, y: campY, rotation: 0, scale: 1.0, label: 'Bivacco del valico' },
    { id: createUid('prop'), type: PropType.SIGNPOST, x: 16.5, y: 20.5, rotation: 0.4, scale: 1.0, label: 'Segnavia Nord' },
    { id: createUid('prop'), type: PropType.CRATE, x: campX + 1.5, y: campY + 0.8, rotation: 0.3, scale: 0.9 }
  );

  lights.push({
    id: createUid('light'),
    x: campX,
    y: campY,
    height: 0.9,
    color: '#fb923c',
    radius: 10,
    intensity: 2.8,
    flicker: true,
    label: 'Fuoco bivacco',
  });

  // Pini sulle quote basse e massi sulle quote medie/alte
  for (let i = 0; i < 48; i++) {
    const px = 1.5 + rng() * (cols - 3);
    const py = 1.5 + rng() * (rows - 3);
    const idx = Math.floor(py) * cols + Math.floor(px);
    const t = terrain[idx];
    const h = elevation[idx];
    if (t === TerrainType.DIRT || t === TerrainType.ICE) continue;
    if (Math.hypot(px - campX, py - campY) < 2.6 || Math.hypot(px - 18, py - 24) < 2.5) continue;
    if (props.some((p) => Math.hypot(p.x - px, p.y - py) < 1.55)) continue;

    if (h < 2.6 && rng() > 0.35) {
      props.push({
        id: createUid('prop'),
        type: PropType.PINE,
        x: Number(px.toFixed(2)),
        y: Number(py.toFixed(2)),
        rotation: rng() * Math.PI * 2,
        scale: 0.82 + rng() * 0.48,
      });
    } else if (rng() > 0.4) {
      props.push({
        id: createUid('prop'),
        type: rng() > 0.92 && h > 3.5 ? PropType.CRYSTAL : PropType.BOULDER,
        x: Number(px.toFixed(2)),
        y: Number(py.toFixed(2)),
        rotation: rng() * Math.PI * 2,
        scale: 0.78 + rng() * 0.75,
      });
    }
  }

  return {
    schemaVersion: '1.0.0',
    id: createUid('mountain'),
    name: 'Valico delle Vette Grigie',
    biome: BiomeType.MOUNTAIN,
    grid: { cols, rows, cellSizeMeters: CELL_SIZE_M },
    terrain,
    elevation,
    walls,
    props,
    pokemon: [
      { id: createUid('pk'), dexId: 6, x: 19.6, y: 19.2, rotation: -0.4 },
      { id: createUid('pk'), dexId: 18, x: 16.2, y: 18.2, rotation: 0.6 },
      { id: createUid('pk'), dexId: 28, x: 17.0, y: 22.0, rotation: 0.9 },
      { id: createUid('pk'), dexId: 34, x: 20.4, y: 22.8, rotation: -0.7 },
      { id: createUid('pk'), dexId: 24, x: 16.6, y: 13.5, rotation: 0.2 },
    ] satisfies PlacedPokemon[],
    lights,
    spawn: { x: 18.0, y: 23.5, yaw: 0 },
    atmosphere: {
      timeOfDay: TimeOfDay.DAY,
      fogDensity: 0.009,
      ceilingVisible: false,
      waterLevel: -0.35,
      wallHeight: 3.4,
    },
    updatedAt: new Date().toISOString(),
  };
}

export function generateForestMap(seed = 213): VttMapDocument {
  const cols = DEFAULT_COLS;
  const rows = DEFAULT_ROWS;
  const rng = mulberry32(seed);
  const total = cols * rows;
  const terrain = new Array<TerrainType>(total).fill(TerrainType.GRASS);
  const elevation = new Array<number>(total).fill(0);
  const walls = new Array<WallType>(total).fill(WallType.NONE);
  const props: MapProp[] = [];
  const lights: MapLight[] = [];

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const idx = y * cols + x;
      const nx = x / cols;
      const ny = y / rows;

      const hills = (fbm(x * 0.1, y * 0.1, seed, 4) - 0.42) * 2.5;
      // Radura centrale leggermente rialzata e piatta
      const clearingDist = Math.hypot((x - 18) / 6.5, (y - 14) / 5.2);
      const clearingBlend = Math.min(1, Math.max(0, clearingDist - 0.4));
      elevation[idx] = Number((hills * clearingBlend + 0.18).toFixed(2));

      // Torrente sinuoso che attraversa il lato ovest/nord
      const streamCenter = 0.28 + Math.sin(ny * Math.PI * 2.1 + 0.6) * 0.09;
      const distStream = Math.abs(nx - streamCenter);
      // Sentiero verso la radura
      const pathCenter = 0.54 + Math.cos(ny * Math.PI * 1.4) * 0.1;
      const distPath = Math.abs(nx - pathCenter);

      if (distStream < 0.048) {
        terrain[idx] = TerrainType.WATER;
        elevation[idx] = -0.35;
      } else if (distStream < 0.085) {
        terrain[idx] = TerrainType.MOSS;
      } else if (distPath < 0.042 && ny > 0.35) {
        terrain[idx] = TerrainType.DIRT;
      } else if (clearingDist < 0.95) {
        terrain[idx] = clearingDist < 0.5 ? TerrainType.DIRT : TerrainType.MOSS;
      } else {
        terrain[idx] = fbm(x * 0.2, y * 0.2, seed + 33, 2) > 0.56 ? TerrainType.MOSS : TerrainType.GRASS;
      }
    }
  }

  // Radura con falò, tronchi e lanterne
  props.push(
    { id: createUid('prop'), type: PropType.CAMPFIRE, x: 18, y: 14, rotation: 0, scale: 1.05, label: 'Falò della radura' },
    { id: createUid('prop'), type: PropType.FALLEN_LOG, x: 16.2, y: 14.4, rotation: 1.25, scale: 0.95 },
    { id: createUid('prop'), type: PropType.FALLEN_LOG, x: 19.7, y: 13.7, rotation: -1.15, scale: 0.95 },
    { id: createUid('prop'), type: PropType.LANTERN, x: 19.2, y: 18.8, rotation: 0, scale: 1.0, label: 'Lanterna sentiero' },
    { id: createUid('prop'), type: PropType.SIGNPOST, x: 18.9, y: 20.4, rotation: -0.25, scale: 1.0, label: 'Bivio del Bosco' }
  );

  lights.push(
    {
      id: createUid('light'),
      x: 18,
      y: 14,
      height: 0.85,
      color: '#f97316',
      radius: 13,
      intensity: 3.3,
      flicker: true,
      label: 'Fuoco accampamento',
    },
    {
      id: createUid('light'),
      x: 19.2,
      y: 18.8,
      height: 1.6,
      color: '#fbbf24',
      radius: 8,
      intensity: 2.0,
      flicker: true,
      label: 'Lanterna',
    }
  );

  // Alberi (pini e querce), cespugli e massi attorno alla radura e lungo il torrente
  for (let i = 0; i < 68; i++) {
    const px = 1.2 + rng() * (cols - 2.4);
    const py = 1.2 + rng() * (rows - 2.4);
    const idx = Math.floor(py) * cols + Math.floor(px);
    const t = terrain[idx];
    if (t === TerrainType.WATER || t === TerrainType.DIRT) continue;
    if (Math.hypot(px - 18, py - 14) < 3.6) continue;
    if (Math.hypot(px - 19.0, py - 21.5) < 2.2) continue;
    if (props.some((p) => Math.hypot(p.x - px, p.y - py) < 1.75)) continue;

    const r = rng();
    const type =
      r < 0.42
        ? PropType.PINE
        : r < 0.7
          ? PropType.OAK
          : r < 0.86
            ? PropType.SHRUB
            : PropType.BOULDER;
    props.push({
      id: createUid('prop'),
      type,
      x: Number(px.toFixed(2)),
      y: Number(py.toFixed(2)),
      rotation: rng() * Math.PI * 2,
      scale: 0.8 + rng() * 0.48,
    });
  }

  return {
    schemaVersion: '1.0.0',
    id: createUid('forest'),
    name: 'Radura del Vecchio Bosco',
    biome: BiomeType.FOREST,
    grid: { cols, rows, cellSizeMeters: CELL_SIZE_M },
    terrain,
    elevation,
    walls,
    props,
    pokemon: [
      { id: createUid('pk'), dexId: 3, x: 16.8, y: 17.0, rotation: 0.35 },
      { id: createUid('pk'), dexId: 25, x: 19.8, y: 20.6, rotation: -0.6 },
      { id: createUid('pk'), dexId: 12, x: 17.8, y: 15.8, rotation: 0.1 },
      { id: createUid('pk'), dexId: 37, x: 20.2, y: 15.2, rotation: -1.1 },
      { id: createUid('pk'), dexId: 43, x: 15.8, y: 12.8, rotation: 0.8 },
      { id: createUid('pk'), dexId: 10, x: 18.2, y: 19.6, rotation: 0.4 },
    ] satisfies PlacedPokemon[],
    lights,
    spawn: { x: 18.8, y: 21.5, yaw: 0.1 },
    atmosphere: {
      timeOfDay: TimeOfDay.DAY,
      fogDensity: 0.006,
      ceilingVisible: false,
      waterLevel: -0.15,
      wallHeight: 3.4,
    },
    updatedAt: new Date().toISOString(),
  };
}

export function generateMapByBiome(biome: BiomeType, seed = Date.now() % 10000): VttMapDocument {
  switch (biome) {
    case BiomeType.CAVE:
      return generateCaveMap(seed);
    case BiomeType.STATION:
      return generateStationMap(seed);
    case BiomeType.MOUNTAIN:
      return generateMountainMap(seed);
    case BiomeType.FOREST:
      return generateForestMap(seed);
  }
}
