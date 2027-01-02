import {
  BiomeType,
  cellIndex,
  createUid,
  type EnvironmentState,
  type EventAction,
  type EventCondition,
  type HazardType,
  type HazardZone,
  inBounds,
  type LightRole,
  type LivingEvent,
  type MapLight,
  type MapProp,
  PropType,
  TerrainType,
  type VttMapDocument,
  WallType,
} from './schema.ts';

export interface VisibilityResult {
  cols: number;
  rows: number;
  /** 1 se la cella è in linea di vista dall'osservatore, 0 altrimenti */
  los: Uint8Array;
  /** Intensità luce stimata 0..1 sulla cella */
  light: Float32Array;
  /** 1 se effettivamente visibile al giocatore (in LOS e sufficientemente illuminata) */
  visible: Uint8Array;
}

export const HAZARD_META: Record<
  HazardType,
  { label: string; color2D: string; stroke2D: string; defaultBlocksMovement: boolean; defaultBlocksLight: boolean }
> = {
  trigger: {
    label: 'Area Trigger',
    color2D: 'rgba(245, 158, 11, 0.16)',
    stroke2D: '#f59e0b',
    defaultBlocksMovement: false,
    defaultBlocksLight: false,
  },
  fire: {
    label: 'Incendio',
    color2D: 'rgba(249, 115, 22, 0.34)',
    stroke2D: '#f97316',
    defaultBlocksMovement: true,
    defaultBlocksLight: false,
  },
  flood: {
    label: 'Allagamento',
    color2D: 'rgba(14, 165, 233, 0.34)',
    stroke2D: '#38bdf8',
    defaultBlocksMovement: false,
    defaultBlocksLight: false,
  },
  rubble: {
    label: 'Crollo / Macerie',
    color2D: 'rgba(120, 113, 108, 0.62)',
    stroke2D: '#a8a29e',
    defaultBlocksMovement: true,
    defaultBlocksLight: true,
  },
};

export const LIGHT_ROLE_META: Record<LightRole, { label: string }> = {
  normal: { label: 'Normale' },
  emergency: { label: 'Emergenza' },
  natural: { label: 'Naturale' },
  fire: { label: 'Fuoco' },
};

export function getEnvironment(map: VttMapDocument): EnvironmentState {
  return (
    map.environment ?? {
      blackout: false,
      emergencyLights: false,
      movementMode: 'free',
    }
  );
}

/**
 * Restituisce true se una luce deve emettere illuminazione nello stato corrente.
 */
export function isLightEffectivelyOn(light: MapLight, env: EnvironmentState): boolean {
  const role: LightRole = light.role ?? (light.flicker ? 'fire' : 'normal');
  if (light.enabled === false) return false;
  if (role === 'emergency') return env.emergencyLights;
  if (env.blackout && role === 'normal') return false;
  return true;
}

/**
 * Controlla se una cella è bloccata da un muro, porta chiusa/bloccata o maceria.
 */
export function isCellOpaque(map: VttMapDocument, cx: number, cy: number): boolean {
  if (!inBounds(cx, cy, map.grid)) return true;
  if (map.walls[cellIndex(cx, cy, map.grid.cols)] !== WallType.NONE) return true;

  for (const p of map.props) {
    if (p.type === PropType.DOOR_BULKHEAD) {
      const state = p.state ?? 'closed';
      if (state === 'closed' || state === 'locked') {
        if (Math.floor(p.x) === cx && Math.floor(p.y) === cy) return true;
      }
    }
  }

  for (const z of map.zones ?? []) {
    if (z.active && z.blocksLight) {
      if (cx >= z.x && cx < z.x + z.w && cy >= z.y && cy < z.y + z.h) return true;
    }
  }

  return false;
}

export function isCellBlockedForMovement(map: VttMapDocument, cx: number, cy: number): boolean {
  if (!inBounds(cx, cy, map.grid)) return true;
  if (map.walls[cellIndex(cx, cy, map.grid.cols)] !== WallType.NONE) return true;

  for (const p of map.props) {
    if (p.type === PropType.DOOR_BULKHEAD) {
      const state = p.state ?? 'closed';
      if (state === 'closed' || state === 'locked') {
        if (Math.floor(p.x) === cx && Math.floor(p.y) === cy) return true;
      }
    }
  }

  for (const z of map.zones ?? []) {
    if (z.active && z.blocksMovement) {
      if (cx >= z.x && cx < z.x + z.w && cy >= z.y && cy < z.y + z.h) return true;
    }
  }

  return false;
}

/**
 * Raycast discreto DDA leggero tra due celle per la linea di vista.
 */
function hasLineOfSight(
  map: VttMapDocument,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  if (steps <= 1) return true;

  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const sx = Math.floor(x0 + dx * t + 0.5);
    const sy = Math.floor(y0 + dy * t + 0.5);
    if (sx === x1 && sy === y1) return true;
    if (isCellOpaque(map, sx, sy)) return false;
  }
  return true;
}

/**
 * Calcola griglia di visibilità individuale (LOS + illuminazione attiva / blackout).
 */
export function computeVisibility(
  map: VttMapDocument,
  observerX: number,
  observerY: number,
  maxSightCells = 18
): VisibilityResult {
  const { cols, rows, cellSizeMeters } = map.grid;
  const total = cols * rows;
  const los = new Uint8Array(total);
  const light = new Float32Array(total);
  const visible = new Uint8Array(total);
  const env = getEnvironment(map);

  const ox = Math.max(0, Math.min(cols - 1, Math.floor(observerX)));
  const oy = Math.max(0, Math.min(rows - 1, Math.floor(observerY)));

  // Luce ambiente base (ridotta drasticamente durante blackout)
  const ambientBase = env.blackout ? 0.08 : map.atmosphere.timeOfDay === 'underground' ? 0.42 : 0.72;
  light.fill(ambientBase);

  // Contributo luci dinamiche attive
  for (const l of map.lights) {
    if (!isLightEffectivelyOn(l, env)) continue;
    const radiusCells = Math.max(1, l.radius / cellSizeMeters);
    const rCeil = Math.ceil(radiusCells);
    const lx = Math.floor(l.x);
    const ly = Math.floor(l.y);
    for (let y = Math.max(0, ly - rCeil); y <= Math.min(rows - 1, ly + rCeil); y++) {
      for (let x = Math.max(0, lx - rCeil); x <= Math.min(cols - 1, lx + rCeil); x++) {
        const d = Math.hypot(x + 0.5 - l.x, y + 0.5 - l.y);
        if (d > radiusCells) continue;
        const falloff = (1 - d / radiusCells) * Math.min(1, l.intensity * 0.45);
        const idx = y * cols + x;
        if (falloff > 0.05 && hasLineOfSight(map, lx, ly, x, y)) {
          light[idx] = Math.min(1, light[idx] + falloff);
        }
      }
    }
  }

  // Contributo luminoso incendi attivi
  for (const z of map.zones ?? []) {
    if (!z.active || z.type !== 'fire') continue;
    const cx = z.x + z.w / 2;
    const cy = z.y + z.h / 2;
    const r = Math.max(z.w, z.h) + 3.2;
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(rows - 1, Math.ceil(cy + r)); y++) {
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(cols - 1, Math.ceil(cx + r)); x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (d < r) {
          const idx = y * cols + x;
          light[idx] = Math.min(1, light[idx] + (1 - d / r) * 0.72);
        }
      }
    }
  }

  // Torcia personale vicina al personaggio
  const torchRadius = env.blackout ? 4.4 : 6.0;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const idx = y * cols + x;
      const dist = Math.hypot(x + 0.5 - observerX, y + 0.5 - observerY);
      if (dist > maxSightCells) continue;
      if (hasLineOfSight(map, ox, oy, x, y)) {
        los[idx] = 1;
        if (dist <= torchRadius) {
          light[idx] = Math.min(1, light[idx] + (1 - dist / torchRadius) * 0.85);
        }
        visible[idx] = light[idx] >= 0.2 ? 1 : 0;
      }
    }
  }

  return { cols, rows, los, light, visible };
}

/**
 * Semplice pathfinding BFS per spostare Pokémon/entità attorno a muri e porte chiuse.
 */
export function findNextStepBFS(
  map: VttMapDocument,
  startX: number,
  startY: number,
  targetX: number,
  targetY: number
): { x: number; y: number } | null {
  const { cols, rows } = map.grid;
  const sx = Math.max(0, Math.min(cols - 1, Math.floor(startX)));
  const sy = Math.max(0, Math.min(rows - 1, Math.floor(startY)));
  const tx = Math.max(0, Math.min(cols - 1, Math.floor(targetX)));
  const ty = Math.max(0, Math.min(rows - 1, Math.floor(targetY)));

  if (sx === tx && sy === ty) return null;

  const visited = new Uint8Array(cols * rows);
  const parent = new Int32Array(cols * rows).fill(-1);
  const queue: number[] = [];
  const startIdx = sy * cols + sx;
  const goalIdx = ty * cols + tx;

  visited[startIdx] = 1;
  queue.push(startIdx);

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];

  let found = false;
  let head = 0;
  while (head < queue.length && head < 700) {
    const cur = queue[head++];
    if (cur === goalIdx) {
      found = true;
      break;
    }
    const cx = cur % cols;
    const cy = Math.floor(cur / cols);
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inBounds(nx, ny, map.grid)) continue;
      const nIdx = ny * cols + nx;
      if (visited[nIdx]) continue;
      if (nIdx !== goalIdx && isCellBlockedForMovement(map, nx, ny)) continue;
      visited[nIdx] = 1;
      parent[nIdx] = cur;
      queue.push(nIdx);
    }
  }

  if (!found) return null;
  let cur = goalIdx;
  while (parent[cur] !== -1 && parent[cur] !== startIdx) {
    cur = parent[cur];
  }
  return { x: (cur % cols) + 0.5, y: Math.floor(cur / cols) + 0.5 };
}
