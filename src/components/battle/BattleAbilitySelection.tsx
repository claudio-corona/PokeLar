import {useEffect,useState} from 'react';
import type {Battle, BattleAbilitySelectionRow} from './battleModel';
import {tacticalButton,tacticalPanel,tacticTitle} from './BattleView';
import {masterField} from '../MasterRecordFields';

export function BattleAbilitySelection({battle,busy,execute}:{battle:Battle;busy:boolean;execute:(action:string,body:Record<string,unknown>)=>Promise<unknown>}) {
  const rows=battle.state.abilitySelection ?? [];
  if (battle.status==='ended' || !rows.length) return null;
  return <section className={tacticalPanel} aria-label="Abilità per la lotta">
    <h2 className={tacticTitle}>Una sola abilità per Pokémon</h2>
    <p className="text-xs text-slate-400">La scelta è bloccata dall’inizio della lotta, anche dopo ritiro e rientro. Le sostituzioni previste da mosse e abilità restano consentite.</p>
    {battle.state.abilitySelectionReady===false && <p className="text-xs text-amber-200" role="status">Completa le scelte dei partecipanti prima di combattere.</p>}
    <div className="mt-2 space-y-2">{rows.map(row=><AbilityRow key={row.pokemonId} row={row} busy={busy} execute={execute}/>)}</div>
  </section>;
}
function AbilityRow({row,busy,execute}:{row:BattleAbilitySelectionRow;busy:boolean;execute:(action:string,body:Record<string,unknown>)=>Promise<unknown>}) {
  const [choice,setChoice]=useState(row.selectedId?.toString() ?? '');
  useEffect(()=>setChoice(row.selectedId?.toString() ?? ''),[row.selectedId,row.pokemonId]);
  if (!row.canSelect || row.locked) return <p className="text-xs"><span className="text-cyan-200">{row.name}</span> · {row.selectedName ?? 'In attesa della scelta del giocatore'}{row.locked ? ' · scelta bloccata' : ''}</p>;
  return <div className="flex flex-wrap items-end gap-2">
    <label className="flex-1 text-xs">Abilità per {row.name}{!row.required ? ' · prima dell’ingresso' : ''}<select className={masterField} value={choice} disabled={busy || !row.options.length} onChange={e=>setChoice(e.target.value)}>
      <option value="">Scegli una sola abilità</option>{row.options.map(ability=><option key={ability.id} value={ability.id}>{ability.name}</option>)}
    </select></label>
    <button className={tacticalButton} type="button" disabled={busy || !choice} onClick={()=>void execute('select_ability',{pokemonId:row.pokemonId,abilityId:Number(choice)})}>Conferma abilità · {row.name}</button>
    {!row.options.length && <p className="text-xs text-amber-200">Nessuna abilità configurata: il Master deve completare la scheda prima della lotta.</p>}
  </div>;
}
