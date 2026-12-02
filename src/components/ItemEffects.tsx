import { Apple, CupSoda, Package } from 'lucide-react';
import { SilphTransferChoice, SilphTransferDialog } from './SilphTransferDialog';
import { useRef, useState } from 'react';
import { apiRequest } from '../services/apiClient';
import type { BorsaItem } from '../types/pokelar';

const labels = { campaignTrait:'Modifica temporanea di campagna',satiety:'Sazietà',permanentTrait:'Incremento permanente (progressione)', manual: 'Risoluzione del Master', happinessScore: 'Varia Felicità (0–5)', healing: 'Recupera HP', will: 'Varia Volontà', hunger: 'Varia Fame (%)', happiness: 'Varia Felicità (%)', trait: 'Modifica attributo in lotta', cure: 'Rimuovi condizione' };
const conditions = { poison: 'Avvelenamento', toxic: 'Avvelenamento grave', sleep: 'Sonno', paralysis: 'Paralisi', freeze: 'Congelamento', burn: 'Scottatura I', majorBurn: 'Scottatura II', severeBurn: 'Scottatura III', confusion: 'Confusione', flinch: 'Tentennamento', attraction: 'Innamoramento', disable: 'Inibizione' };
type Kind = keyof typeof labels;
const traits = {str:"Forza",dex:"Destrezza",vit:"Vitalità",spe:"Speciale",ins:"Intuito",tough:"Grinta",cool:"Classe",beauty:"Bellezza",cute:"Grazia",clever:"Acume"};
type Effect = { delayHours?:number; durationHours?:number|null; note?:string; stat?: keyof typeof traits; type: Kind; amount?: number; condition?: keyof typeof conditions };
const effectDefaults: Partial<Record<Kind,Effect>> = {
  campaignTrait:{type:'campaignTrait',stat:'str',amount:1,delayHours:0,durationHours:24},
  satiety:{type:'satiety',delayHours:0,durationHours:24},
  permanentTrait:{type:'permanentTrait',stat:'str',amount:1},
  manual:{type:'manual',note:'Effetto da risolvere con il Master.'},
  cure:{type:'cure',condition:'poison'},
  trait:{type:'trait',stat:'str',amount:1},
};
export type ItemProfile = { target: 'trainer' | 'pokemon' | 'either'; effects: Effect[] };
const pokemonOnly = (e: Effect) => ['happiness','happinessScore','cure','trait'].includes(e.type);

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
        replace(i,{...(effectDefaults[type] ?? {type,amount:1})});
      }}>{Object.entries(labels).map(([type, label]) => <option key={type} value={type} disabled={target !== 'pokemon' && pokemonOnly({type:type as Kind})}>{label}</option>)}</select>
      {['trait','campaignTrait','permanentTrait'].includes(effect.type) && <select aria-label="Attributo" value={effect.stat} onChange={e => replace(i,{...effect,stat:e.target.value as Effect['stat']})}>
        {Object.entries(traits).filter(([k])=>effect.type!=='trait'||['str','dex','vit','spe','ins'].includes(k)).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select>}
      {effect.type === 'manual' ? <label>Indicazioni <input value={effect.note ?? ''} required onChange={e => replace(i,{...effect,note:e.target.value})}/></label> : effect.type === 'cure' ? <select aria-label="Condizione" value={effect.condition} onChange={e => replace(i, {...effect, condition:e.target.value as Effect['condition']})}>
        {Object.entries(conditions).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select>
        : effect.type==='satiety' ? null : <label>Quantità <input className="w-20" type="number" step="1" required min={effect.type === 'healing' ? 1 : undefined}
          value={effect.amount ?? ''} onChange={e => replace(i,{...effect, amount:e.target.value === '' ? undefined : Number(e.target.value)})}/></label>}
      {effect.type!=='trait' && effect.type!=='manual' && <label>Ritardo (ore)<input className="w-20" type="number" min={0} step={1} value={effect.delayHours ?? 0} onChange={e=>replace(i,{...effect,delayHours:Number(e.target.value)})}/></label>}
      {['campaignTrait','satiety'].includes(effect.type) && <label>Durata (ore)<input className="w-20" type="number" min={1} step={1} required value={effect.durationHours ?? 24} onChange={e=>replace(i,{...effect,durationHours:Number(e.target.value)})}/></label>}
      {effect.type==='permanentTrait' && <p className="text-xs">Richiede punti disponibili e limiti validi nella progressione.</p>}
      <button type="button" onClick={() => update(effects.filter((_, n) => n !== i))}>Rimuovi</button>
    </div>)}
    <button type="button" onClick={() => update([...effects,{type:'manual',note:'Effetto da configurare con il Master.'}])}>Aggiungi effetto</button>
  </fieldset>;
}

export function UseInventoryItem({ item, pokemon, saved, beforeUse }: { item: BorsaItem; pokemon: { dbId?:number; name:string }[];
  saved: (items:BorsaItem[], changes:string[]) => Promise<void>; beforeUse: () => Promise<void> }) {
  const [open,setOpen] = useState(false);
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
  const action = item.useAction ?? 'Usa';
  const Icon = action === 'Mangia' ? Apple : action === 'Bevi' ? CupSoda : Package;
  const canSelf = profile.target !== 'pokemon' || action === 'Mangia' || action === 'Bevi';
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
      setOpen(false);
      attempt.current.intent = '';
    } catch (e) { setMessage(String(e)); }
    finally { pending.current = false; setBusy(false); }
  }
  return <>
    <button type="button" aria-label={action+' '+item.name} onClick={() => {setMessage('');setTarget('');setOpen(true);}}
      className="px-2 py-0.5 rounded-md bg-cyan-950/70 hover:bg-cyan-900/80 text-cyan-300 border border-cyan-500/40 hover:border-cyan-400 text-[9px] font-mono font-bold flex items-center gap-1 cursor-pointer transition-colors">
      <Icon className="w-2.5 h-2.5" /><span>{action}</span>
    </button>
    {open && <SilphTransferDialog icon={Icon} title={action+' · '+item.name} subtitle="Scegli il destinatario"
      confirmLabel={action === 'Mangia' ? 'Conferma consumo' : action === 'Bevi' ? 'Conferma bevanda' : 'Conferma utilizzo'}
      busyLabel="Salvataggio…" busy={busy} canConfirm={Boolean(choice)} onClose={() => setOpen(false)} onConfirm={use}>
      {item.medicine?.note && <p className="text-xs text-cyan-200">{item.medicine.note}</p>}
      {profile.effects.filter(e => e.type === 'manual').map((e,i) => <p key={i} className="text-xs text-slate-300">Gestione del Master · {e.note}</p>)}
      {item.medicine?.kind === 'potion' && <div className="space-y-2 text-xs">
        <label className="flex items-center gap-2"><input type="checkbox" checked={manualWounds} onChange={e => setManualWounds(e.target.checked)}/> Solo consumo · ferite gestite dal Master</label>
        <label>Unità <input className="w-16 rounded border border-slate-700 bg-slate-950 p-1" type="number" min={1} value={units} onChange={e => setUnits(Number(e.target.value))}/></label>
      </div>}
      <fieldset className="space-y-2"><legend className="mb-2 text-xs text-slate-400">Destinatario</legend>
        {canSelf && <SilphTransferChoice group={'use-'+item.id} value="trainer" name="Me stesso"
          description="L’allenatore di questa Borsa" selected={choice === 'trainer'} disabled={busy}
          onSelect={() => setTarget('trainer')} />}
        {profile.target !== 'trainer' && pokemon.filter(p => p.dbId).map(p =>
          <SilphTransferChoice key={p.dbId} group={'use-'+item.id} value={String(p.dbId)} name={p.name}
            selected={choice === String(p.dbId)} disabled={busy} onSelect={() => setTarget(String(p.dbId))}/>)}
      </fieldset>
      {choice === 'trainer' && profile.target === 'pokemon' && profile.effects.some(e => !['healing','will','manual','hunger','campaignTrait','permanentTrait','satiety'].includes(e.type)) &&
        <p className="text-xs text-amber-200">Gli effetti specifici dei Pokémon saranno risolti dal Master.</p>}
      {message && <p role="status" className="text-xs text-amber-200">{message}</p>}
    </SilphTransferDialog>}
    {!open && message && <span role="status" className="text-xs text-cyan-200">{message}</span>}
  </>;
}
