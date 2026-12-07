/** R04 candidate: UI input only. Authorization and dice evaluation stay server-side. */
export type ModuleRollMode = 'digital' | 'physical' | 'successes';
export type ModuleRollDraft = {
  mode: ModuleRollMode;
  faces: number[];
  successes: string;
};
export type ModuleRollInput =
  | { mode: 'digital' }
  | { mode: 'physical'; faces: number[] }
  | { mode: 'successes'; successes: number };

export function newModuleRollDraft(mode: ModuleRollMode = 'digital'): ModuleRollDraft {
  return { mode, faces: [], successes: '' };
}

/** A null result means incomplete/invalid input: disable submit, never convert blank to zero. */
export function buildModuleRollInput(draft: ModuleRollDraft, authorizedPool: number | null): ModuleRollInput | null {
  if (authorizedPool !== null && (!Number.isInteger(authorizedPool) || authorizedPool < 1 || authorizedPool > 100)) return null;
  switch (draft.mode) {
    case 'digital':
      return authorizedPool === null ? null : { mode: 'digital' };
    case 'physical':
      return authorizedPool !== null && draft.faces.length === authorizedPool &&
        draft.faces.every(face => Number.isInteger(face) && face >= 1 && face <= 6)
        ? { mode: 'physical', faces: [...draft.faces] } : null;
    case 'successes': {
      const text = draft.successes.trim();
      if (!/^\d+$/.test(text)) return null;
      const successes = Number(text);
      return Number.isSafeInteger(successes) && successes <= (authorizedPool ?? 100)
        ? { mode: 'successes', successes } : null;
    }
    default:
      return null;
  }
}
