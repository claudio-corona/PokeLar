import { useRef, useState } from 'react';
import { apiRequest } from '../services/apiClient';
import type { BorsaItem } from '../types/pokelar';

const labels = { manual: 'Risoluzione del Master', happinessScore: 'Varia Felicità (0–5)', healing: 'Recupera HP', will: 'Varia Volontà', hunger: 'Varia Fame (%)', happiness: 'Varia Felicità (%)', trait: 'Modifica attributo in lotta', cure: 'Rimuovi condizione' };
const conditions = { poison: 'Avvelenamento', toxic: 'Avvelenamento grave', sleep: 'Sonno', paralysis: 'Paralisi', freeze: 'Congelamento', burn: 'Scottatura I', majorBurn: 'Scottatura II', severeBurn: 'Scottatura III', confusion: 'Confusione', flinch: 'Tentennamento', attraction: 'Innamoramento', disable: 'Inibizione' };
type Kind = keyof typeof labels;
const traits = {str:"Forza",dex:"Destrezza",vit:"Vitalità",spe:"Speciale",ins:"Intuito"};
type Effect = { note?:string; stat?: keyof typeof traits; type: Kind; amount?: number; condition?: keyof typeof conditions };
export type ItemProfile = { target: 'trainer' | 'pokemon' | 'either'; effects: Effect[] };
const pokemonOnly = (e: Effect) => ['hunger','happiness','happinessScore','cure','trait'].includes(e.type);

export function ItemEffectEditor({ value, change }: { value?: ItemProfile | null; change: (p: ItemProfile | null) => void }) {
  const effects = value?.effects ?? [];
  const target = value?.target ?? 'either';
  const update = (rows: Effect[]) => change(rows.length ? { target, effects: rows } : null);
  const replace = (i: number, row: Effect) => update(effects.map((e, n) => n === i ? row : e));
  return <fieldset className="space-y-2 rounded border border-slate-700 p-3"><legend>Effetti all’utilizzo</legend>
    {value && <label>Bersaglio <select aria-label="Bersaglio" value={target} onChange={e => change({ ...value, target: e.target.value as ItemProfile['target'] })}>
      <option disabled={effects.some(pokemonOnly)} value="either">Allenatore o Pokémon</option>
      <option disabled={effects.some(pokemonOnly)} value="trainer">Allenatore</option><option value="pokemon">Pokémon</option></select></label>}
    {effects.map((effect, i) => <div key={i} className="flex flex-wrap gap-2">
      <select aria-label={'Effetto ' + (i+1)} value={effect.type} onChange={e => {
        const type = e.target.value as Kind;
        replace(i, type === 'manual' ? {type,note:'Effetto da risolvere con il Master.'} : type === 'cure' ? { type, condition: 'poison' } : type === 'trait' ? {type, stat:'str', amount:1} : { type, amount: 1 });
      }}>{Object.entries(labels).map(([type, label]) => <option key={type} value={type} disabled={target !== 'pokemon' && pokemonOnly({type:type as Kind})}>{label}</option>)}</select>
      {effect.type === 'trait' && <select aria-label="Attributo" value={effect.stat} onChange={e => replace(i,{...effect,stat:e.target.value as Effect['stat']})}>
        {Object.entries(traits).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select>}
      {effect.type === 'manual' ? <label>Indicazioni <input value={effect.note ?? ''} required onChange={e => replace(i,{...effect,note:e.target.value})}/></label> : effect.type === 'cure' ? <select aria-label="Condizione" value={effect.condition} onChange={e => replace(i, {...effect, condition:e.target.value as Effect['condition']})}>
        {Object.entries(conditions).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select>
        : <label>Quantità <input className="w-20" type="number" step="1" required min={effect.type === 'healing' ? 1 : undefined}
          value={effect.amount ?? ''} onChange={e => replace(i,{...effect, amount:e.target.value === '' ? undefined : Number(e.target.value)})}/></label>}
      <button type="button" onClick={() => update(effects.filter((_, n) => n !== i))}>Rimuovi</button>
    </div>)}
    <button type="button" onClick={() => update([...effects,{type:'healing',amount:1}])}>Aggiungi effetto</button>
  </fieldset>;
}

export function UseInventoryItem({ item, pokemon, saved, beforeUse }: { item: BorsaItem; pokemon: { dbId?:number; name:string }[];
  saved: (items:BorsaItem[], changes:string[]) => Promise<void>; beforeUse: () => Promise<void> }) {
  const [manualWounds,setManualWounds] = useState(false);
  const [units,setUnits] = useState(1);
  const [target,setTarget] = useState('');
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const pending = useRef(false);
  const attempt = useRef({intent:'', key:''});
  const profile = item.medicine ? {target:item.medicine.target,effects:[]} : item.useProfile;
  if (!profile || !item.dbId) return null;
  if (profile.effects.some(e => e.type === 'trait')) return <p className="text-xs">Utilizzabile nel Battle Organizer.</p>;
  const choice = profile.target === 'trainer' ? 'trainer' : target;
  async function use() {
    if (pending.current || !choice) return;
    pending.current = true;
    setBusy(true);
    setMessage('');
    const intent = JSON.stringify([item.dbId,item.useRevision,choice,units,manualWounds]);
    if (intent !== attempt.current.intent) attempt.current = {intent,key:crypto.randomUUID()};
    try {
      await beforeUse();
      const result = await apiRequest<{changes:string[]; items:BorsaItem[]}>('/api/items/use',{method:'POST',
        body:{units,manualWounds,inventoryId:item.dbId,pokemonId:choice === 'trainer' ? null : Number(choice),revision:item.useRevision,requestId:attempt.current.key}});
      await saved(result.items,result.changes);
      setMessage(result.changes.join(' · '));
      attempt.current.intent = '';
    } catch (e) { setMessage(String(e)); }
    finally { pending.current = false; setBusy(false); }
  }
  return <div className="space-x-2 py-2 text-xs">
    {profile.effects.filter(e => e.type === 'manual').map((e,i) => <p key={i}>Gestione del Master · {e.note}</p>)}
    {item.medicine?.note && <p>{item.medicine.note}</p>}
    {item.medicine?.kind === 'potion' && <label><input type="checkbox" checked={manualWounds} onChange={e => setManualWounds(e.target.checked)}/> Solo consumo · ferite gestite dal Master</label>}
    {item.medicine?.kind === 'potion' && <label>Unità <input className="w-16" type="number" min={1} value={units} onChange={e => setUnits(Number(e.target.value))}/></label>}
    {profile.target !== 'trainer' && <select aria-label="Bersaglio dello strumento" disabled={busy} value={target} onChange={e => setTarget(e.target.value)}>
      <option value="">Scegli bersaglio</option>{profile.target === 'either' && <option value="trainer">Allenatore</option>}
      {pokemon.filter(p => p.dbId).map(p => <option key={p.dbId} value={p.dbId}>{p.name}</option>)}</select>}
    <button type="button" disabled={busy || !choice} onClick={use}>{item.useAction ?? 'Usa'} {item.name}</button>
    {message && <span role="status">{message}</span>}
  </div>;
}
