export interface ModuleRollRecord {
  successes: number;
  results: number[];
  diceCount: number;
  timestamp: string;
}

const ROLL_STORAGE_PREFIX = 'pokelar_last_roll_';
const ROLL_UPDATED_EVENT = 'pokelar_module_roll_updated';

/**
 * Normalizes moduleId to uppercase
 */
export function normalizeModuleId(moduleId: string): string {
  return moduleId.trim().toUpperCase();
}

/**
 * Saves a roll result for a specific module and dispatches a notification event
 */
export function saveModuleRoll(
  moduleId: string,
  diceCount: number,
  results: number[],
  successes: number,
  timestamp?: string
): ModuleRollRecord {
  const normId = normalizeModuleId(moduleId);
  const now = new Date();
  const timeStr = timestamp || `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

  const record: ModuleRollRecord = {
    successes,
    results,
    diceCount,
    timestamp: timeStr
  };

  try {
    localStorage.setItem(`${ROLL_STORAGE_PREFIX}${normId}`, JSON.stringify(record));
  } catch (err) {
    console.warn(`Could not save roll for ${normId}:`, err);
  }

  // Dispatch custom event so any active component can re-render immediately
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(ROLL_UPDATED_EVENT, {
        detail: { moduleId: normId, record }
      })
    );
  }

  return record;
}

/**
 * Retrieves the last roll for a specific module
 */
export function getModuleRoll(moduleId: string): ModuleRollRecord | null {
  const normId = normalizeModuleId(moduleId);
  try {
    const raw = localStorage.getItem(`${ROLL_STORAGE_PREFIX}${normId}`);
    if (raw) {
      return JSON.parse(raw);
    }
  } catch {}
  return null;
}

/**
 * Clears the recorded roll for a module
 */
export function clearModuleRoll(moduleId: string): void {
  const normId = normalizeModuleId(moduleId);
  try {
    localStorage.removeItem(`${ROLL_STORAGE_PREFIX}${normId}`);
  } catch {}

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(ROLL_UPDATED_EVENT, {
        detail: { moduleId: normId, record: null }
      })
    );
  }
}

/**
 * Maps a moduleId (e.g., 'SCAN', 'TRACE', 'MAP', 'RADAR', 'MED', 'REPAIR', 'CAMERA', 'SPETTROSONDA', 'DEX')
 * to the corresponding screenApp in PokelarChassis ('scan', 'map', 'dex', 'repair', 'med', 'camera', 'spettrosonda')
 */
export function mapModuleIdToScreenApp(moduleId: string): 'scan' | 'map' | 'dex' | 'repair' | 'med' | 'camera' | 'spettrosonda' | 'archive' | 'com' | 'borsa' | 'rocket' | 'home' {
  const normId = normalizeModuleId(moduleId);
  if (['SCAN', 'TRACE'].includes(normId)) return 'scan';
  if (['MAP', 'RADAR', 'SONAR'].includes(normId)) return 'map';
  if (normId === 'DEX') return 'dex';
  if (normId === 'REPAIR') return 'repair';
  if (normId === 'MED') return 'med';
  if (normId === 'CAMERA') return 'camera';
  if (normId === 'SPETTROSONDA') return 'spettrosonda';
  if (normId === 'ARCHIVE') return 'archive';
  if (normId === 'COM') return 'com';
  if (['BORSA', 'BAG', 'INVENTARIO'].includes(normId)) return 'borsa';
  if (['ROCKET', 'NERO', 'MODULO NERO', 'MODULO ROCKET'].includes(normId)) return 'rocket';
  return 'home';
}

