import {presets,type FieldDraft} from './fieldForm';
/** Presentation only: static audit status is NOT proof of live runtime automation. */
export const statusLabels = {
  'Presente':'Logica presente nel motore',
  'Parziale':'Supporto parziale',
  'Da verificare':'Da verificare prima dell’automazione',
  'Master':'Gestione Master / informazione'
} as const;
export type BaselineStatus=keyof typeof statusLabels;
export type RuntimeStatus='automatic'|'partial'|'manual'|'unknown';
export const runtimeLabels:Record<RuntimeStatus,string>={automatic:'Automatica',partial:'Parziale',manual:'Manuale',unknown:'Non ancora verificata'};
export function previewField(draft:FieldDraft,scopeLabel:string,confirmedStatus:Readonly<Record<string,RuntimeStatus>>={}){
  const row=presets.find(p=>p.id===draft.presetId);
  if(!row)return null;
  const scope=draft.scope==='global'?'Intero campo':scopeLabel.trim()||'Da selezionare';
  const duration=draft.rounds===null?'Fino alla rimozione':Number.isInteger(draft.rounds)&&draft.rounds>=1&&draft.rounds<=100?`${draft.rounds} round`:'Durata non valida';
  // The host may pass confirmed integrated support by preset ID after checking engine/test evidence.
  // Do not infer this from baselineSupport or descriptions. Manual annotation remains manual.
  const requested=confirmedStatus[row.id];
  const status:RuntimeStatus=row.adapter==='annotation'||row.baselineSupport==='manual'?'manual':requested&&Object.hasOwn(runtimeLabels,requested)?requested:'unknown';
  return {id:row.id,label:row.label,description:row.description,source:row.details.source,
    effects:row.details.effects.map(e=>({...e,statusLabel:statusLabels[e.baseline as BaselineStatus]??'Da verificare'})),notes:row.details.notes,
    scope,duration,secret:draft.secret,status,runtimeLabel:runtimeLabels[status],
    penalty:row.adapter==='visibility'&&Number.isInteger(draft.penalty)&&draft.penalty!>=1&&draft.penalty!<=6?draft.penalty:null};
}
