import catalog from '../field-catalog.json';
export type Scope='global'|'team'|'participant';
export type FieldDraft={presetId:string;scope:Scope;rounds:number|null;secret:boolean;team?:string;participantKey?:string;penalty?:number;annotation?:string};
export const presets=catalog;
export function changePreset(id:string,previous?:FieldDraft):FieldDraft {
  const row=presets.find(r=>r.id===id);if(!row)throw Error('Preset non valido');
  // Retain intentional duration/privacy only, never stale target, scope or extra fields.
  return {presetId:id,scope:row.scopes[0] as Scope,rounds:previous?.rounds??null,secret:previous?.secret??false,...(row.adapter==='visibility'?{penalty:1}:{})};
}
export function makePayload(d:FieldDraft):Record<string,unknown>{
  const row=presets.find(r=>r.id===d.presetId);if(!row||!row.scopes.includes(d.scope))throw Error('Preset o ambito non valido');
  if(d.rounds!==null&&(!Number.isInteger(d.rounds)||d.rounds<1||d.rounds>100))throw Error('Durata non valida');
  const out:Record<string,unknown>={presetId:d.presetId,scope:d.scope,rounds:d.rounds,secret:d.secret};
  if(d.scope==='team'){if(!d.team)throw Error('Schieramento richiesto');out.team=d.team;}
  if(d.scope==='participant'){if(!d.participantKey)throw Error('Soggetto richiesto');out.participantKey=d.participantKey;}
  if(row.adapter==='visibility'){if(!Number.isInteger(d.penalty)||d.penalty!<1||d.penalty!>6)throw Error('Penalità non valida');out.penalty=d.penalty;}
  if(row.adapter==='annotation'){if(!d.annotation?.trim())throw Error('Annotazione richiesta');out.annotation=d.annotation.trim();}
  return out;
}
