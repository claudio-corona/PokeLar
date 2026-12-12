import {useEffect,useState} from 'react';
import {Check} from 'lucide-react';
import type {Battle, BattleAbilitySelectionRow} from './battleModel';
import {tacticalButton,tacticalPanel,tacticTitle} from './BattleView';
import {masterField} from '../MasterRecordFields';

export function BattleAbilitySelection({battle,busy,execute,player=false,deployId,onCloseDeploy}:{battle:Battle;busy:boolean;execute:(action:string,body:Record<string,unknown>)=>Promise<unknown>;player?:boolean;deployId?:number;onCloseDeploy?:()=>void}) {
  const all=battle.state.abilitySelection ?? [];
  const required=all.filter(row=>row.required);
  const missing=required.filter(row=>row.selectedId==null);
  const rows=player&&battle.status!=='draft'?all.filter(row=>!row.locked&&row.selectedId==null&&(row.required||row.pokemonId===deployId)):all;
  if (battle.status==='ended' || !rows.length) return null;
  const content=<section className={tacticalPanel} aria-label="Abilità per la lotta">
    <h2 className={tacticTitle}>Una sola abilità per Pokémon</h2>
    <p className="text-xs text-slate-400">La scelta è bloccata dall’inizio della lotta, anche dopo ritiro e rientro. Le sostituzioni previste da mosse e abilità restano consentite.</p>
    {battle.state.abilitySelectionReady===false ? <p className="text-xs text-amber-200" role="status">{missing.length
      ? `Abilità confermate: ${required.length-missing.length}/${required.length}. Da confermare: ${missing.map(row=>row.name).join(', ')}.`
      : 'Le tue abilità sono confermate. In attesa delle scelte degli altri partecipanti.'}</p>
      : <p className="flex items-center gap-1 text-xs text-emerald-300" role="status"><Check size={14}/>Abilità dei partecipanti confermate.</p>}
    <div className="mt-2 space-y-2">{rows.map(row=><AbilityRow key={row.pokemonId} row={row} busy={busy} execute={execute}/>)}</div>
    {deployId&&onCloseDeploy&&<button type="button" className={tacticalButton} onClick={onCloseDeploy}>Chiudi richiesta ingresso</button>}
  </section>;
  if(player&&battle.status==='draft'&&battle.state.abilitySelectionReady!==false) return <details className={tacticalPanel}><summary className="cursor-pointer text-xs text-cyan-200">Abilità · scelte completate, modifica in preparazione</summary>{content}</details>;
  return content;
}
function AbilityRow({row,busy,execute}:{row:BattleAbilitySelectionRow;busy:boolean;execute:(action:string,body:Record<string,unknown>)=>Promise<unknown>}) {
  const [choice,setChoice]=useState(row.selectedId?.toString() ?? '');
  useEffect(()=>setChoice(row.selectedId?.toString() ?? ''),[row.selectedId,row.pokemonId]);
  const confirmed=row.selectedId!=null;
  const unchanged=confirmed&&choice===String(row.selectedId);
  if (!row.canSelect || row.locked) return <p className="text-xs"><span className="text-cyan-200">{row.name}</span> · {confirmed ? `${row.selectedName} · confermata` : 'In attesa della scelta del giocatore'}{row.locked ? ' · scelta bloccata' : ''}</p>;
  return <div className="space-y-1"><div className="flex flex-wrap items-end gap-2">
    <label className="flex-1 text-xs">Abilità per {row.name}{!row.required ? ' · prima dell’ingresso' : ''}<select className={masterField} value={choice} disabled={busy || !row.options.length} onChange={e=>setChoice(e.target.value)}>
      <option value="">Scegli una sola abilità</option>{row.options.map(ability=><option key={ability.id} value={ability.id}>{ability.name}</option>)}
    </select></label>
    <button className={tacticalButton} type="button" disabled={busy || !choice || unchanged} onClick={()=>void execute('select_ability',{pokemonId:row.pokemonId,abilityId:Number(choice)})}>{unchanged ? <><Check size={14}/>Abilità confermata · {row.name}</> : <>Conferma abilità · {row.name}</>}</button>
    </div>
    {confirmed&&<p className="flex items-center gap-1 text-xs text-emerald-300" role="status"><Check size={14}/>{row.name} · {row.selectedName} · confermata{!unchanged ? " (la nuova scelta non è ancora salvata)" : ""}</p>}
    {!row.options.length && <p className="text-xs text-amber-200">Nessuna abilità configurata: il Master deve completare la scheda prima della lotta.</p>}
  </div>;
}
