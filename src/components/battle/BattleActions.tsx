import { useEffect, useState } from 'react';
import { Dices, Send, Swords } from 'lucide-react';
import { explainPokeroleMoveDicePool, findMatchingMoveInEncyclopedia, movePropertyMeaning, splitMoveProperties, normalizeMoveProperty } from '../../data/encyclopediaData';
import { masterField } from '../MasterRecordFields';
import { emptyRoll, isSupportMove, type Battle, type Combatant, type Roll } from './battleModel';
import { RollLine, tacticalButton, tacticTitle, TypeBadge } from './BattleView';
import { fetchMasterBootstrapFromCloudDb, type CloudMasterBootstrap } from '../../services/cloudDbClient';
import { BattleWillControls, WillFateButton } from './BattleWill';

export function RollEditor({ roll, onChange, title = 'Lancio', fixedPool = false, damage = false, requireSuccesses = false, willReroll = false, allowWill = false }: {
  roll: Roll; onChange: (roll: Roll) => void; title?: string; fixedPool?: boolean; damage?: boolean; requireSuccesses?: boolean; willReroll?: boolean; allowWill?: boolean;
}) {
  return <fieldset className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-2">
    <legend className="px-1 font-mono text-xs text-cyan-300"><Dices size={14} className="inline" /> {title}</legend>
    <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
      <label>Metodo<select className={masterField} value={roll.mode} onChange={(e) => onChange({ ...roll, mode: e.target.value as Roll['mode'] })}>
        <option value="digital">Digitale</option><option value="physical">Dadi fisici</option><option value="successes">Successi manuali</option></select></label>
      {([['pool','Riserva'],['difficulty','Soglia'],['automatic','Automatici']] as const).filter(([key]) => !damage || key === 'pool').map(([key,label]) =>
        <label key={key}>{label}<input type="number" min={0} max={100} className={masterField} readOnly={key === 'pool' && fixedPool} value={roll[key]} onChange={(e) => onChange({ ...roll, [key]:Number(e.target.value) })} /></label>)}
    </div>
    {roll.mode === 'physical' && <div>
      <div className="flex flex-wrap gap-1">{[1,2,3,4,5,6].map((face) => <button key={face} type="button" className={tacticalButton}
        disabled={roll.faces.length >= roll.pool} onClick={() => onChange({...roll,faces:[...roll.faces,face]})}>{face}</button>)}
        <button type="button" className={tacticalButton} onClick={() => onChange({...roll,faces:roll.faces.slice(0,-1)})}>⌫</button>
      </div>
      <input className={masterField} aria-label="Facce dei dadi" value={roll.faces.join(' ')} inputMode="numeric"
        onChange={(e) => onChange({...roll,faces:(e.target.value.match(/[1-6]/g) ?? []).map(Number)})} />
      {willReroll && roll.faces.some((face) => face < 4) && <label className="mt-1 block text-xs text-cyan-200">Nuovo risultato del dado fallito
        <select className={masterField} value={roll.willRerollFace ?? ''} onChange={(e) => onChange({ ...roll, willRerollFace: Number(e.target.value) || undefined })}>
          <option value="">Registra il dado ritirato</option>{[1,2,3,4,5,6].map((face) => <option key={face}>{face}</option>)}
        </select>
      </label>}
    </div>}
    {roll.mode === 'successes' && <>
      <label className="block text-xs">Successi effettivi
        <input className={masterField} type="number" min={0} max={100} value={roll.successes ?? ''} required={requireSuccesses} onChange={(e) => onChange({...roll,successes:e.target.value === '' && requireSuccesses ? undefined : Number(e.target.value)})} />
      </label>
      {allowWill && <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={Boolean(roll.chanceDie)}
        onChange={(e) => onChange({ ...roll, chanceDie: e.target.checked })} /> Risultato di un Chance Die</label>}
      {willReroll && !roll.chanceDie && <p className="text-xs text-slate-400">Includi il risultato del dado ritirato al tavolo.</p>}
    </>}
    <input className={masterField} aria-label="Formula del lancio" placeholder="Formula del lancio" value={roll.formula} onChange={(e) => onChange({...roll,formula:e.target.value})} />
  </fieldset>;
}

const pokemonActions = [['move','Mossa'],['evade','Evasione'],['clash','Contrasto fisico'],['specialClash','Contrasto speciale'],['react','Reazione'],['held','Strumento tenuto'],['pass','Passa']];
const trainerActions = [['command','Comando'],['item','Strumento'],['capture','Cattura'],['switch','Cambio'],['withdraw','Ritiro'],['skill','Skill'],['flee','Fuga'],['other','Altra azione']];

export function isRollReady(roll: Roll, willReroll = false) {
  if (roll.mode === 'successes') return roll.successes != null;
  if (roll.mode === 'physical') return roll.pool > 0 && roll.faces.length === roll.pool &&
    (!willReroll || roll.willRerollFace != null || roll.faces.every((face) => face >= 4));
  return roll.pool > 0;
}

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
  const [accuracy,setAccuracy] = useState<Roll>({...emptyRoll,mode:'digital',successes:undefined});
  const [catalog,setCatalog] = useState<CloudMasterBootstrap['encyclopedias']>();
  useEffect(() => { void fetchMasterBootstrapFromCloudDb().then((response) => setCatalog(response?.encyclopedias)); }, []);
  const moves = combatant.pokemon?.moves?.filter((move) => move.isLearned !== false) ?? [];
  const move = moves.find((item) => item.id === moveId);
  const book = move ? findMatchingMoveInEncyclopedia(move.name,catalog?.moves ?? []) : undefined;
  const movePick = ['move','clash','specialClash'].includes(kind);
  const itemPick = kind === 'item' || kind === 'capture';
  const willReroll = combatant.will?.roundMode === 'reroll';
  const targetsAvailable = battle.state.participants.filter((target) => kind === 'switch'
    ? !target.active && target.own && Boolean(target.pokemon) : target.active && (kind !== 'move' || target.isPokemon || Boolean(target.pokemon)));
  const purpose = [ ...(combatant.pokemon ? pokemonActions : []), ...trainerActions ];
  const changeKind = (next: string) => {
    const derived = combatant.pokemon?.derived;
    const defense = next === 'evade' ? { pool: derived?.evasion, formula: 'Destrezza + Evasione' }
      : next === 'clash' ? { pool: derived?.physicalClash, formula: 'Forza + Contrasto' }
        : next === 'specialClash' ? { pool: derived?.specialClash, formula: 'Speciale + Contrasto' } : null;
    setKind(next); setTargets([]); setNote(''); setWithRoll(Boolean(defense)); setReaction('');
    setRoll(defense ? {...emptyRoll, mode:'digital', pool:defense.pool ?? 0, formula:defense.formula, successes:undefined} : emptyRoll);
  };
  const pools = move && combatant.pokemon ? [
    explainPokeroleMoveDicePool({formula: move.accuracyFormula ?? book?.accuracyFormula, stats:combatant.pokemon.stats, skills:combatant.pokemon.skills}),
    explainPokeroleMoveDicePool({formula: move.damageFormula ?? book?.damageFormula, stats:combatant.pokemon.stats, skills:combatant.pokemon.skills,
      powerHint: book?.power}),
  ] : [];
  const canSend = (!movePick || moveId > 0) && (!itemPick || inventory > 0) && (kind !== 'capture' || targets.length === 1)
    && (kind !== 'move' || targets.some((key) => targetsAvailable.some((target) => target.key === key)) && isRollReady(accuracy, willReroll))
    && (kind === 'move' || !withRoll || isRollReady(roll, willReroll));
  const notes = new Map((catalog?.movePropertyNotes ?? []).map((item) => [normalizeMoveProperty(item.label),item.comment]));
  return <form className="space-y-2" onSubmit={async (e) => {
    e.preventDefault();
    if (!canSend || busy) return;
    const ok = await execute('submit',{kind,key:combatant.key,moveId,note,targets,inventoryId:inventory,quantity:qty,
      reactionTo:reaction || undefined,roll:kind === 'move' ? accuracy : withRoll ? roll : undefined});
    if (ok) {
      setNote(''); setTargets([]);
      setWithRoll(['evade','clash','specialClash'].includes(kind));
      setRoll((current) => ({ ...current, faces: [], willRerollFace: undefined, chanceDie: undefined }));
      setAccuracy((current) => ({ ...current, faces: [], successes: undefined, willRerollFace: undefined, chanceDie: undefined }));
    }
  }}>
    <h4 className={tacticTitle}><Swords size={16} /> Azioni · {combatant.name}</h4>
    <BattleWillControls combatant={combatant} execute={execute} busy={busy} />
    <div className="flex flex-wrap gap-1">{purpose.map(([value,label]) => <button key={value} type="button"
      className={`${tacticalButton} ${value===kind?'border-cyan-300 bg-cyan-900':''}`} aria-pressed={value===kind} onClick={() => changeKind(value)}>{label}</button>)}</div>
    {movePick && <label className="block text-xs">Mossa appresa
      <select className={masterField} value={moveId} onChange={(e) => {
        const id = Number(e.target.value);
        setMove(id);
        setTargets([]);
        const chosen = moves.find((candidate) => candidate.id === id);
        const catalogMove = chosen && findMatchingMoveInEncyclopedia(chosen.name,catalog?.moves ?? []);
        const formula = chosen?.accuracyFormula || catalogMove?.accuracyFormula || '';
        const result = explainPokeroleMoveDicePool({formula,stats:combatant.pokemon?.stats,skills:combatant.pokemon?.skills});
        setAccuracy({...emptyRoll,mode:'digital',successes:undefined,pool:Math.max(0,result?.total ?? chosen?.accuracyDice ?? 0),formula});
      }}><option value={0}>Seleziona mossa</option>{moves.map((choice) => <option key={choice.id} value={choice.id}>{choice.name}</option>)}</select>
    </label>}
    {movePick && move && <div className="space-y-1 rounded-xl border border-slate-700 bg-slate-900 p-3 text-xs">
      <p className="flex flex-wrap items-center gap-2"><strong>{move.name}</strong>{book?.nameEn} <TypeBadge type={move.type || 'Senza tipo'} /> {move.category}</p>
      <div className="grid gap-2 border-b border-slate-800 py-2 sm:grid-cols-2">
        <div className="rounded-lg border border-cyan-800 bg-slate-950 p-2 font-mono text-cyan-200">
          <strong className="block uppercase text-cyan-400">1 · Precisione</strong>
          {move.accuracyFormula || book?.accuracyFormula || '—'}{pools[0] && ` · ${pools[0].total}d6 ${pools[0].choices.join(', ')}`}
        </div>
        <div className="rounded-lg border border-rose-900 bg-slate-950 p-2 font-mono text-rose-200">
          <strong className="block uppercase text-rose-400">2 · Danno</strong>
          {isSupportMove(move.category) ? 'Mossa di supporto' : <>{move.damageFormula || book?.damageFormula || '—'}{pools[1] && ` · ${pools[1].total}d6 prima della difesa`}</>}
        </div>
      </div>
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
    {kind === 'move' ? move && targets.length > 0 && <RollEditor title="1 · Tiro di precisione obbligatorio" roll={accuracy} onChange={setAccuracy} requireSuccesses willReroll={willReroll} allowWill={Boolean(combatant.will)} /> :
      <><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={withRoll} onChange={(e) => setWithRoll(e.target.checked)} /> Aggiungi un lancio</label>
      {withRoll && <RollEditor roll={roll} onChange={setRoll} willReroll={willReroll} allowWill={Boolean(combatant.will)} />}</>}
    <button type="submit" className={tacticalButton} disabled={!canSend || busy || battle.status !== 'active'}>
      {kind === 'move' ? <Dices size={15} /> : <Send size={15} />}
      {kind === 'move' ? accuracy.mode === 'digital' ? 'Tira precisione e registra mossa' : 'Registra precisione e mossa' : 'Invia al Master'}
    </button>
    {Object.values(battle.state.pending).filter((action) => action.key === combatant.key).map((action) => <div key={action.id} className="rounded-lg border border-amber-500/30 bg-amber-950/30 p-2 text-xs">
      {action.label} · {action.kind === 'move' && action.roll
        ? action.roll.passed ? 'Precisione riuscita · in attesa del Master' : 'Precisione fallita · in attesa del Master'
        : 'in attesa'}
      {action.roll && <RollLine roll={action.roll} />}
      <WillFateButton action={action} combatant={combatant} execute={execute} busy={busy} />
    </div>)}
  </form>;
}
