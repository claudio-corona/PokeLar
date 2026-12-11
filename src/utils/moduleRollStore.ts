import { logDiceRollToCloudDb } from '../services/cloudDbClient';

export interface ModuleRollRecord {
  successes: number;
  results: number[];
  diceCount: number;
  timestamp: string;
  persisted?: Promise<boolean>;
}

const ROLL_UPDATED_EVENT = 'pokelar_module_roll_updated';
const memoryRolls = new Map<string, ModuleRollRecord>();

export function resetModuleRolls(): void {
  memoryRolls.clear();
}

export function normalizeModuleId(moduleId: string): string {
  return moduleId.trim().toUpperCase();
}

export function saveModuleRoll(
  moduleId: string,
  diceCount: number,
  results: number[],
  successes: number,
  timestamp?: string,
  actionName?: string
): ModuleRollRecord {
  const normId = normalizeModuleId(moduleId);
  const now = new Date();
  const timeStr =
    timestamp ||
    `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(
      now.getSeconds()
    ).padStart(2, '0')}`;

  const record: ModuleRollRecord = {
    successes,
    results,
    diceCount,
    timestamp: timeStr
  };

  memoryRolls.set(normId, record);

  // Registra su MariaDB in background per storico Master & multi-dispositivo
  record.persisted = logDiceRollToCloudDb({
    moduleId: normId,
    actionName: actionName || `Prova Modulo ${normId}`,
    diceCount,
    results,
    successes,
    outcome: `${successes} Successi`
  });

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(ROLL_UPDATED_EVENT, {
        detail: { moduleId: normId, record }
      })
    );
  }

  return record;
}

export function getModuleRoll(moduleId: string): ModuleRollRecord | null {
  const normId = normalizeModuleId(moduleId);
  return memoryRolls.get(normId) || null;
}

export function clearModuleRoll(moduleId: string): void {
  const normId = normalizeModuleId(moduleId);
  memoryRolls.delete(normId);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(ROLL_UPDATED_EVENT, {
        detail: { moduleId: normId, record: null }
      })
    );
  }
}

export function mapModuleIdToScreenApp(
  moduleId: string
):
  | 'scan'
  | 'map'
  | 'dex'
  | 'repair'
  | 'med'
  | 'camera'
  | 'spettrosonda'
  | 'archive'
  | 'com'
  | 'borsa'
  | 'rocket'
  | 'home' {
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
