import catalog from '../environment-catalog.json';
export const environments=catalog;
export const naturalEnvironments=catalog.filter(r=>r.source==='natural');
/** Receives projected, authorized options from server. Never infer from raw effect labels. */
export function variants(allowedIds:readonly string[]){const ids=new Set(allowedIds);return catalog.filter(r=>ids.has(r.id));}
export function groupNatural(ids:readonly string[]){const selected=new Set(ids);return [...new Set(naturalEnvironments.map(r=>r.group))].map(group=>({group,variants:naturalEnvironments.filter(r=>r.group===group).map(r=>({...r,selected:selected.has(r.id)}))}));}
export function toggleNatural(ids:readonly string[],id:string,on:boolean){if(!naturalEnvironments.some(r=>r.id===id))throw Error('Variante naturale non valida');const next=new Set(ids.filter(i=>naturalEnvironments.some(r=>r.id===i)));on?next.add(id):next.delete(id);return [...next];}
