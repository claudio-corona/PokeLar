export type AbilityRow={pokemonId:number;required:boolean;canSelect:boolean;locked:boolean;selectedId:number|null;options:readonly unknown[]};
export type BattleStatus='draft'|'active'|'paused'|'ended';
export function abilityVisibility(status:BattleStatus,rows:readonly AbilityRow[],requestedDeployId?:number){
  const own=rows.filter(r=>r.canSelect);
  if(status==='ended')return {mode:'hidden' as const,rows:[],blocked:[]};
  const need=own.filter(r=>!r.locked&&r.selectedId===null&&(r.required||r.pokemonId===requestedDeployId));
  const blocked=need.filter(r=>r.options.length===0).map(r=>r.pokemonId);
  if(need.length)return {mode:'required' as const,rows:need,blocked};
  if(status==='draft'&&own.some(r=>!r.locked))return {mode:'summary' as const,rows:own.filter(r=>!r.locked),blocked};
  return {mode:'hidden' as const,rows:[],blocked};
}
