/** UI helper, consumes server-projected candidates. Never an authorization boundary. */
export type TargetOption = { key: string; eligible: boolean; reasonCode?: string; reasonLabel?: string };
export type SelectionRule = { mode: 'manual' | 'implicit' | 'automatic' | 'context' | 'unresolved'; min: number; max: number };
export const manual = (min: number, max: number): SelectionRule => {
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max < min) throw new Error('Cardinalità non valida');
  return { mode: 'manual', min, max };
};
export const unresolved: SelectionRule = { mode: 'unresolved', min: 0, max: 0 };
export const implicit: SelectionRule = { mode: 'implicit', min: 0, max: 0 };
export function fixedSelection(kind: string): SelectionRule | undefined {
  switch (kind) {
    case 'grapple': case 'ambush': case 'cover-an-ally': case 'stabilize-an-ally': case 'struggle': case 'capture':
      return manual(1,1);
    case 'help-another': case 'evade': case 'clash': case 'specialClash': case 'noDefense': case 'react':
      return { mode: 'context', min: 0, max: 0 };
    case 'flee': case 'pass': case 'recharge': case 'search_cover': case 'reach_cover': case 'leave_cover':
    case 'enter_arena': case 'exit_arena': case 'release_grapple': return implicit;
    default: return undefined; // move, item, command, formation, skill: explicit adapter required
  }
}
/** An invalidated selection is removed, not silently retargeted. Caller resets when action/move changes. */
export function pruneSelection(previous: readonly string[], rule: SelectionRule, options: readonly TargetOption[]): string[] {
  if (rule.mode !== 'manual') return [];
  const valid = new Set(options.filter(x=>x.eligible).map(x=>x.key));
  return [...new Set(previous)].filter(k=>valid.has(k)).slice(0,rule.max);
}
export function toggleSelection(previous: readonly string[], key: string, rule: SelectionRule, options: readonly TargetOption[]): string[] {
  const selected = pruneSelection(previous,rule,options);
  if (rule.mode !== 'manual' || !options.some(o=>o.key===key && o.eligible)) return selected;
  if (selected.includes(key)) return selected.filter(k=>k!==key);
  if (rule.max===1) return [key];
  return selected.length<rule.max ? [...selected,key] : selected;
}
export function selectionReady(selected: readonly string[], rule: SelectionRule, options: readonly TargetOption[], contextReady = false): boolean {
  if (rule.mode==='unresolved') return false;
  if (rule.mode==='automatic' || rule.mode==='context') return contextReady && selected.length===0;
  if (rule.mode==='implicit') return selected.length===0;
  const valid=pruneSelection(selected,rule,options);
  return valid.length===selected.length && valid.length>=rule.min && valid.length<=rule.max;
}
export type FormationChoice = { recallKey?: string; deployPokemonId?: number };
export type RosterOption = { dbId: number; eligible: boolean };
export function formationReady(kind: 'withdraw'|'deploy'|'switch', choice: FormationChoice, recall: readonly TargetOption[], roster: readonly RosterOption[]): boolean {
  const outgoing=typeof choice.recallKey==='string' && recall.some(x=>x.eligible && x.key===choice.recallKey);
  const incoming=typeof choice.deployPokemonId==='number' && Number.isInteger(choice.deployPokemonId) && roster.some(x=>x.eligible && x.dbId===choice.deployPokemonId);
  return kind==='withdraw' ? outgoing && choice.deployPokemonId===undefined : kind==='deploy' ? incoming && choice.recallKey===undefined : outgoing && incoming;
}
