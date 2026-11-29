import { useEffect, useState } from 'react';
import { Dices, Send, Swords } from 'lucide-react';
import { explainPokeroleMoveDicePool, findMatchingMoveInEncyclopedia, movePropertyMeaning, splitMoveProperties, normalizeMoveProperty } from '../../data/encyclopediaData';
import { masterField } from '../MasterRecordFields';
import { emptyRoll, type Battle, type Combatant, type Roll } from './battleModel';
import { RollLine, tacticalButton, tacticTitle, TypeBadge } from './BattleView';
import { fetchMasterBootstrapFromCloudDb, type CloudMasterBootstrap } from '../../services/cloudDbClient';

export function RollEditor({ roll, onChange }: { roll: Roll; onChange: (roll: Roll) => void }) {
  return <fieldset className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-2">
    <legend className="px-1 font-mono text-xs text-cyan-300"><Dices size={14} className="inline" /> Lancio</legend>
    <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
      <label>Metodo<select className={masterField} value={roll.mode} onChange={(e) => onChange({ ...roll, mode: e.target.value as Roll['mode'] })}>
        <option value="digital">Digitale</option><option value="physical">Dadi fisici</option><option value="successes">Successi manuali</option></select></label>
      {([['pool','Riserva'],['difficulty','Soglia'],['automatic','Automatici']] as const).map(([key,label]) =>
        <label key={key}>{label}<input type="number" min={0} max={100} className={masterField} value={roll[key]} onChange={(e) => onChange({ ...roll, [key]:Number(e.target.value) })} /></label>)}
    </div>
    {roll.mode === 'physical' && <div>
      <div className="flex flex-wrap gap-1">{[1,2,3,4,5,6].map((face) => <button key={face} type="button" className={tacticalButton}
        disabled={roll.faces.length >= roll.pool} onClick={() => onChange({...roll,faces:[...roll.faces,face]})}>{face}</button>)}
        <button type="button" className={tacticalButton} onClick={() => onChange({...roll,faces:roll.faces.slice(0,-1)})}>⌫</button>
      </div>
      <input className={masterField} aria-label="Facce dei dadi" value={roll.faces.join(' ')} inputMode="numeric"
        onChange={(e) => onChange({...roll,faces:(e.target.value.match(/[1-6]/g) ?? []).map(Number)})} />
    </div>}
    {roll.mode === 'successes' && <label className="block text-xs">Successi effettivi
      <input className={masterField} type="number" min={0} max={100} value={roll.successes} onChange={(e) => onChange({...roll,successes:Number(e.target.value)})} /></label>}
    <input className={masterField} aria-label="Formula del lancio" placeholder="Formula del lancio" value={roll.formula} onChange={(e) => onChange({...roll,formula:e.target.value})} />
  </fieldset>;
}

const pokemonActions = [['move','Mossa'],['evade','Evasione'],['clash','Contrasto fisico'],['specialClash','Contrasto speciale'],['react','Reazione'],['held','Strumento tenuto'],['pass','Passa']];
const trainerActions = [['command','Comando'],['item','Strumento'],['capture','Cattura'],['switch','Cambio'],['withdraw','Ritiro'],['skill','Skill'],['flee','Fuga'],['other','Altra azione']];

export function BattleActions({ battle, combatant, execute, busy }: { battle: Battle; combatant: Combatant;
  execute: (action: string, body: Record<string, unknown>) => Promise<boolean>; busy: boolean }) {
  const [kind,setKind] = useState(combatant.pokemon ? 'move' : 'command');
  const [moveId,setMove] = useState(0);
  const [targets,setTargets] = useState<string[]>([]);
  const [inventory,setInventory] = useState(0);
  const [qty,setQty] = useState(1);
  const [note,setNote] = useState('');
  const [reaction,setReaction] = useState('');
  const [withRoll,setWithRoll] = useState(false);
  const [roll,setRoll] = useState<Roll>(emptyRoll);
  const [catalog,setCatalog] = useState<CloudMasterBootstrap['encyclopedias']>();
  useEffect(() => { void fetchMasterBootstrapFromCloudDb().then((response) => setCatalog(response?.encyclopedias)); }, []);
  const moves = combatant.pokemon?.moves?.filter((move) => move.isLearned !== false) ?? [];
  const move = moves.find((item) => item.id === moveId);
  const book = move ? findMatchingMoveInEncyclopedia(move.name,catalog?.moves ?? []) : undefined;
  const movePick = ['move','clash','specialClash'].includes(kind);
  const itemPick = kind === 'item' || kind === 'capture';
  const targetsAvailable = battle.state.participants.filter((target) => kind === 'switch'
    ? !target.active && target.own && Boolean(target.pokemon) : target.active);
  const purpose = [ ...(combatant.pokemon ? pokemonActions : []), ...trainerActions ];
  const changeKind = (next: string) => {
    setKind(next); setTargets([]); setNote(''); setWithRoll(false); setReaction(''); setRoll(emptyRoll);
  };
  const pools = move && combatant.pokemon ? [
    explainPokeroleMoveDicePool({formula: move.accuracyFormula ?? book?.accuracyFormula, stats:combatant.pokemon.stats, skills:combatant.pokemon.skills}),
    explainPokeroleMoveDicePool({formula: move.damageFormula ?? book?.damageFormula, stats:combatant.pokemon.stats, skills:combatant.pokemon.skills,
      powerHint: book?.power}),
  ] : [];
  const canSend = (!movePick || moveId > 0) && (!itemPick || inventory > 0) && (kind !== 'capture' || targets.length === 1);
  const notes = new Map((catalog?.movePropertyNotes ?? []).map((item) => [normalizeMoveProperty(item.label),item.comment]));
  return <form className="space-y-2" onSubmit={async (e) => {
    e.preventDefault();
    if (!canSend || busy) return;
    const ok = await execute('submit',{kind,key:combatant.key,moveId,note,targets,inventoryId:inventory,quantity:qty,
      reactionTo:reaction || undefined,roll:withRoll ? roll : undefined});
    if (ok) { setNote(''); setTargets([]); setWithRoll(false); }
  }}>
    <h4 className={tacticTitle}><Swords size={16} /> Azioni · {combatant.name}</h4>
    <div className="flex flex-wrap gap-1">{purpose.map(([value,label]) => <button key={value} type="button"
      className={`${tacticalButton} ${value===kind?'border-cyan-300 bg-cyan-900':''}`} aria-pressed={value===kind} onClick={() => changeKind(value)}>{label}</button>)}</div>
    {movePick && <label className="block text-xs">Mossa appresa
      <select className={masterField} value={moveId} onChange={(e) => {
        const id = Number(e.target.value);
        setMove(id);
        const chosen = moves.find((candidate) => candidate.id === id);
        const result = explainPokeroleMoveDicePool({formula:chosen?.accuracyFormula ?? undefined,stats:combatant.pokemon?.stats,skills:combatant.pokemon?.skills});
        setRoll({...emptyRoll,pool:Math.max(0,result?.total ?? 0),formula:chosen?.accuracyFormula ?? ''});
      }}><option value={0}>Seleziona mossa</option>{moves.map((choice) => <option key={choice.id} value={choice.id}>{choice.name}</option>)}</select>
    </label>}
    {movePick && move && <div className="space-y-1 rounded-xl border border-slate-700 bg-slate-900 p-3 text-xs">
      <p className="flex flex-wrap items-center gap-2"><strong>{move.name}</strong>{book?.nameEn} <TypeBadge type={move.type || 'Senza tipo'} /> {move.category}</p>
      <p className="font-mono text-cyan-200">Precisione {move.accuracyFormula || book?.accuracyFormula || '—'}{pools[0] && ` · ${pools[0].total}d6 ${pools[0].choices.join(', ')}`}</p>
      <p className="font-mono text-amber-200">Danno {move.damageFormula || book?.damageFormula || '—'}{pools[1] && ` · ${pools[1].total}d6 prima della difesa`}</p>
      <p>{[book?.power && `Potenza ${book.power}`,book?.target,book?.reaction,book?.accuracyPenalty].filter(Boolean).join(' · ')}</p>
      <p>{move.effects || book?.effect}</p>{book?.description && <p className="text-slate-400">{book.description}</p>}
      {splitMoveProperties(book?.properties).map((property) => <details key={property}><summary className="text-cyan-300">{property}</summary>{movePropertyMeaning(property,notes)}</details>)}
    </div>}
    {itemPick && <div className="grid grid-cols-2 gap-2 text-xs">
      <label>Strumento<select className={masterField} value={inventory} onChange={(e) => setInventory(Number(e.target.value))}>
        <option value={0}>Tasca Rapida</option>{battle.state.inventory?.filter((item) => item.dbId && item.quantity>0).map((item) => <option key={item.id} value={item.dbId}>{item.name} ×{item.quantity}</option>)}
      </select></label><label>Quantità<input className={masterField} type="number" min={1} max={99} value={qty} onChange={(e) => setQty(Number(e.target.value))} /></label>
    </div>}
    {(movePick || itemPick || ['switch','skill','react','other'].includes(kind)) && <fieldset className="space-y-1">
      <legend className="font-mono text-xs text-cyan-200">Bersagli</legend>
      <div className="flex max-h-24 flex-wrap gap-1 overflow-auto">{targetsAvailable.map((target) => <label key={target.key} className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs">
        <input type="checkbox" checked={targets.includes(target.key)} onChange={(e) => setTargets(e.target.checked ? [...targets,target.key] : targets.filter((key) => key!==target.key))} /> {target.own ? target.name : target.publicName}
      </label>)}</div>
    </fieldset>}
    {['evade','clash','specialClash','react'].includes(kind) && <label className="block text-xs">Azione in risposta
      <select className={masterField} value={reaction} onChange={(e) => setReaction(e.target.value)}><option value="">Indica nel registro al tavolo</option>
        {(battle.state.reactable ?? Object.values(battle.state.pending).filter((action) => action.key !== combatant.key)).map((action) => <option key={action.id} value={action.id}>{action.label}</option>)}
      </select></label>}
    <label className="block text-xs">Nota per il Master<input className={masterField} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></label>
    <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={withRoll} onChange={(e) => setWithRoll(e.target.checked)} /> Aggiungi un lancio</label>
    {withRoll && <RollEditor roll={roll} onChange={setRoll} />}
    <button type="submit" className={tacticalButton} disabled={!canSend || busy || battle.status !== 'active'}><Send size={15} /> Invia al Master</button>
    {Object.values(battle.state.pending).filter((action) => action.key === combatant.key).map((action) => <div key={action.id} className="rounded-lg border border-amber-500/30 bg-amber-950/30 p-2 text-xs">
      {action.label} · in attesa {action.roll && <RollLine roll={action.roll} />}
    </div>)}
  </form>;
}
