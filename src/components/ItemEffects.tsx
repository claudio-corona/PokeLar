import { Apple, CupSoda, Package } from 'lucide-react';
import { SilphTransferChoice, SilphTransferDialog } from './SilphTransferDialog';
import { useRef, useState } from 'react';
import { apiRequest } from '../services/apiClient';
import heldContracts from '../../public/api/item-held-contracts.json';
import type { BorsaItem } from '../types/pokelar';

const labels = {campaignFlag:'Repellente · promemoria Master',revive:'Risveglio',healingUnits:'Unità curative', campaignTrait:'Modifica temporanea di campagna',satiety:'Sazietà',permanentTrait:'Incremento permanente (progressione)', manual: 'Risoluzione del Master', happinessScore: 'Varia Felicità (0–5)', healing: 'Recupera HP', will: 'Varia Volontà', hunger: 'Varia Fame (%)', happiness: 'Varia Felicità (%)', trait: 'Modifica attributo in lotta', cure: 'Rimuovi condizione' };
const conditions = { poison: 'Avvelenamento', toxic: 'Avvelenamento grave', sleep: 'Sonno', paralysis: 'Paralisi', freeze: 'Congelamento', burn: 'Scottatura I', majorBurn: 'Scottatura II', severeBurn: 'Scottatura III', confusion: 'Confusione', flinch: 'Tentennamento', attraction: 'Innamoramento', disable: 'Inibizione' };
type Kind = keyof typeof labels;
const traits = {str:"Forza",dex:"Destrezza",vit:"Vitalità",spe:"Speciale",ins:"Intuito",tough:"Grinta",cool:"Classe",beauty:"Bellezza",cute:"Grazia",clever:"Acume",defense:"Difesa",specialDefense:"Difesa speciale",baseHp:"PS base",willMax:"Volontà massima"};
type Effect = { flag?:string;mode?:'oneHp'|'fullHp';capacity?:number;requiresRest?:boolean;normalDamageOnly?:boolean;outsideBattleOnly?:boolean;requireConscious?:boolean;maxLethalDamageHealed?:number; respectAttributeLimit?:boolean; delayHours?:number; durationHours?:number|null; note?:string; stat?: keyof typeof traits; type: Kind; amount?: number; condition?: keyof typeof conditions };
const effectDefaults: Partial<Record<Kind,Effect>> = {
  campaignFlag:{type:'campaignFlag',flag:'repelWildPokemon',durationHours:8,delayHours:0},
  revive:{type:'revive',mode:'oneHp',outsideBattleOnly:false},
  healingUnits:{type:'healingUnits',capacity:4},
  campaignTrait:{type:'campaignTrait',stat:'str',amount:1,delayHours:0,durationHours:24},
  satiety:{type:'satiety',delayHours:0,durationHours:24},
  permanentTrait:{type:'permanentTrait',stat:'str',amount:1},
  manual:{type:'manual',note:'Effetto da risolvere con il Master.'},
  cure:{type:'cure',condition:'poison'},
  trait:{type:'trait',stat:'str',amount:1},
};
export type ItemProfile = { target: 'trainer' | 'pokemon' | 'either'; effects: Effect[]; rule?:'rareCandy'; choose?:string; amount?:number; duration?:string; replacePrevious?:boolean; allowBeyondLimit?:boolean; stackWithVitamins?:boolean; progressionCost?:number };
const pokemonOnly = (e: Effect) => (e.type==='campaignTrait' && ['defense','specialDefense','baseHp','willMax'].includes(e.stat ?? '')) || ['happiness','happinessScore','cure','trait'].includes(e.type);

export function ItemEffectEditor({ value, change }: { value?: ItemProfile | null; change: (p: ItemProfile | null) => void }) {
  const effects = value?.effects ?? [];
  const target = value?.target ?? 'either';
  const update = (rows: Effect[]) => change(rows.length ? { target, effects: rows } : null);
  const replace = (i: number, row: Effect) => update(effects.map((e, n) => n === i ? row : e));
  const rare=value?.rule==='rareCandy';
  return <fieldset className="space-y-2 rounded border border-slate-700 p-3"><legend>Effetti all’utilizzo</legend>
    <label className="flex items-center gap-2"><input type="checkbox" checked={rare} onChange={event=>change(event.target.checked ? {
      target:'pokemon',rule:'rareCandy',choose:'one_attribute_or_trait',amount:1,duration:'permanent',
      replacePrevious:true,allowBeyondLimit:true,stackWithVitamins:true,progressionCost:0,effects:[],
    } : null)}/> Caramella Rara · scelta al consumo</label>
    {rare && <p className="text-xs">+1 a un attributo o tratto scelto al consumo. Sostituisce il bonus della Caramella Rara precedente e non usa punti progressione.</p>}
    {!rare && value && <label>Bersaglio <select aria-label="Bersaglio" value={target} onChange={e => change({ ...value, target: e.target.value as ItemProfile['target'] })}>
      <option disabled={effects.some(pokemonOnly)} value="either">Allenatore o Pokémon</option>
      <option disabled={effects.some(pokemonOnly)} value="trainer">Allenatore</option><option value="pokemon">Pokémon</option></select></label>}
    {effects.map((effect, i) => <div key={i} className="flex flex-wrap gap-2">
      <select aria-label={'Effetto ' + (i+1)} value={effect.type} onChange={e => {
        const type = e.target.value as Kind;
        replace(i,{...(effectDefaults[type] ?? {type,amount:1})});
      }}>{Object.entries(labels).map(([type, label]) => <option key={type} value={type} disabled={target !== 'pokemon' && pokemonOnly({type:type as Kind})}>{label}</option>)}</select>
      {['trait','campaignTrait','permanentTrait'].includes(effect.type) && <select aria-label="Attributo" value={effect.stat} onChange={e => replace(i,{...effect,stat:e.target.value as Effect['stat']})}>
        {Object.entries(traits).filter(([k])=>effect.type==='trait' ? ['str','dex','vit','spe','ins'].includes(k) : effect.type==='campaignTrait' ? (target==='pokemon'||!['defense','specialDefense','baseHp','willMax'].includes(k)) : !['defense','specialDefense','baseHp','willMax'].includes(k)).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select>}
      {effect.type === 'manual' ? <label>Indicazioni <input value={effect.note ?? ''} required onChange={e => replace(i,{...effect,note:e.target.value})}/></label> : effect.type === 'cure' ? <select aria-label="Condizione" value={effect.condition} onChange={e => replace(i, {...effect, condition:e.target.value as Effect['condition']})}>
        {Object.entries(conditions).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select>
        : ['satiety','campaignFlag','revive','healingUnits'].includes(effect.type) ? null : <label>Quantità <input className="w-20" type="number" step="1" required min={effect.type === 'healing' ? 1 : undefined}
          value={effect.amount ?? ''} onChange={e => replace(i,{...effect, amount:e.target.value === '' ? undefined : Number(e.target.value)})}/></label>}
      {effect.type==='revive' && <label>Risveglio<select value={effect.mode} onChange={e=>replace(i,{...effect,mode:e.target.value as Effect['mode']})}><option value="oneHp">1 HP</option><option value="fullHp">Tutti gli HP</option></select></label>}
      {effect.type==='healingUnits' && <label>Capacità<select value={effect.capacity} onChange={e=>replace(i,{...effect,capacity:Number(e.target.value)})}><option value={4}>4 unità</option><option value={14}>14 unità</option></select></label>}
      {effect.type==='healing' && <label><input type="checkbox" checked={effect.requiresRest ?? false} onChange={e=>replace(i,{...effect,requiresRest:e.target.checked,delayHours:e.target.checked ? 1 : 0,...(e.target.checked ? {normalDamageOnly:true,outsideBattleOnly:true,requireConscious:true} : {})})}/> Richiede un’ora di riposo confermata dal Master</label>}
      {['healing','revive'].includes(effect.type) && <label><input type="checkbox" checked={effect.outsideBattleOnly ?? false} onChange={e=>replace(i,{...effect,outsideBattleOnly:e.target.checked})}/> Solo fuori lotta</label>}
      {effect.type==='healing' && <><label><input type="checkbox" checked={effect.requireConscious ?? false} onChange={e=>replace(i,{...effect,requireConscious:e.target.checked})}/> Richiede coscienza</label><label><input type="checkbox" checked={effect.normalDamageOnly ?? false} onChange={e=>replace(i,{...effect,normalDamageOnly:e.target.checked})}/> Solo danni normali</label></>}
      {!['trait','manual','revive','healingUnits','campaignFlag'].includes(effect.type) && <label>Ritardo (ore)<input className="w-20" type="number" min={0} step={1} value={effect.delayHours ?? 0} onChange={e=>replace(i,{...effect,delayHours:Number(e.target.value)})}/></label>}
      {['campaignTrait','satiety'].includes(effect.type) && <label>Durata (ore)<input className="w-20" type="number" min={1} step={1} required value={effect.durationHours ?? 24} onChange={e=>replace(i,{...effect,durationHours:Number(e.target.value)})}/></label>}
      {effect.type==='campaignTrait' && target==='pokemon' && <label><input type="checkbox" checked={effect.respectAttributeLimit ?? false} onChange={e=>replace(i,{...effect,respectAttributeLimit:e.target.checked})}/> Rispetta il limite dell’attributo</label>}
      {effect.type==='permanentTrait' && <p className="text-xs">Richiede punti disponibili e limiti validi nella progressione.</p>}
      <button type="button" onClick={() => update(effects.filter((_, n) => n !== i))}>Rimuovi</button>
    </div>)}
    {!rare && <button type="button" onClick={() => update([...effects,{type:'manual',note:'Effetto da configurare con il Master.'}])}>Aggiungi effetto</button>}
  </fieldset>;
}

export function UseInventoryItem({ item, pokemon, saved, beforeUse }: { item: BorsaItem; pokemon: { dbId?:number; name:string }[];
  saved: (items:BorsaItem[], changes:string[]) => Promise<void>; beforeUse: () => Promise<void> }) {
  const [rareStat,setRareStat] = useState('');
  const [open,setOpen] = useState(false);
  const [manualWounds,setManualWounds] = useState(false);
  const [units,setUnits] = useState(1);
  const [target,setTarget] = useState('');
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const pending = useRef(false);
  const attempt = useRef({intent:'', key:''});
  const rare=item.useProfile?.rule==='rareCandy';
  const profile = rare ? {target:'pokemon',effects:[]} : item.medicine ? {target:item.medicine.target,effects:[]} : item.useProfile;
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
    const intent = JSON.stringify([item.dbId,item.useRevision,choice,units,manualWounds,rareStat]);
    if (intent !== attempt.current.intent) attempt.current = {intent,key:crypto.randomUUID()};
    try {
      await beforeUse();
      const result = await apiRequest<{changes:string[]; items:BorsaItem[]}>('/api/items/use',{method:'POST',
        body:{units,manualWounds,rareStat:rare ? rareStat : undefined,inventoryId:item.dbId,pokemonId:choice === 'trainer' ? null : Number(choice),revision:item.useRevision,requestId:attempt.current.key}});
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
      busyLabel="Salvataggio…" busy={busy} canConfirm={Boolean(choice) && (!rare || Boolean(rareStat))} onClose={() => setOpen(false)} onConfirm={use}>
      {rare && <label className="block text-xs">Bonus della Caramella Rara<select aria-label="Bonus della Caramella Rara" className="ml-2 rounded bg-slate-950 p-2" value={rareStat} onChange={e=>setRareStat(e.target.value)}>
        <option value="">Scegli un parametro</option>{Object.entries(traits).filter(([stat])=>!['baseHp','willMax'].includes(stat)).map(([stat,label])=><option key={stat} value={stat}>{label}</option>)}</select>
        <p>Sostituisce il bonus precedente della Caramella Rara.</p></label>}
      {item.medicine?.note && <p className="text-xs text-cyan-200">{item.medicine.note}</p>}
      {profile.effects.filter(e => e.type === 'manual').map((e,i) => <p key={i} className="text-xs text-slate-300">Gestione del Master · {e.note}</p>)}
      {profile.effects.some(e=>['healing','revive'].includes(e.type)) && <label className="block text-xs"><input type="checkbox" checked={manualWounds} onChange={e=>setManualWounds(e.target.checked)}/> Ferite letali: registra solo il consumo, cura gestita dal Master</label>}
      {profile.effects.some(e=>e.requiresRest) && <p className="text-xs">La cura attende la conferma del riposo del Master.</p>}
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

// Same Master item form, with controls only for implemented contracts.
type HeldEffect=Record<string,string|number|boolean|string[]|number[]> & {kind:string};
type Definition={version:1;trigger:'held'|'capture'|'teach';effects:HeldEffect[]};
const heldNames:Record<string,string>={damageDice:'Dadi danno',stat:'Attributo o tratto',initiative:'Iniziativa',incomingLowAccuracy:'Penalità precisione di chi attacca',highCritical:'Critico facilitato',accuracyDice:'Dadi precisione',lowAccuracyReduction:'Riduzione Low Accuracy',typeImmunity:'Immunità di tipo',consumeHeld:'Consumo al danno subito',battleMoneyMultiplier:'Promemoria premio monetario',chosenMovePower:'Potenza della mossa scelta',chosenMoveReaction:'Reazione della mossa scelta',preventExternalStatReduction:'Protezione riduzioni esterne',reflectCondition:'Rifletti innamoramento',switcher:'Sostituzione dopo danno',damageFlat:'Danno effettivo aggiuntivo',entryHazardImmunity:'Immunità trappole ingresso',removeTypeImmunity:'Rimozione immunità Terra',addedConditionChance:'Opportunità Tentennamento',grantMoveProperty:'Proprietà Contraccolpo',chanceDiceBonus:'Dadi opportunità esistenti',chosenStat:'Parametro scelto dal portatore',suppressContactTriggers:'Protezione inneschi da contatto',reactiveDamage:'Danno a chi colpisce',addedEffectImmunity:'Protezione effetti polveri',roundEndDamage:'Danno fine round',transferHeldOnHit:'Trasferimento al contatto',ignoreWeatherEffects:'Ignora meteo sul portatore',restoreLoweredTraits:'Ripristino dei malus',skipCharge:'Salto Carica guidato (monouso)',roundEndHeal:'Cura fine round con contatore',changeMoveType:'Tipo di Tecnobotto'};
const heldDefaults:Record<string,HeldEffect>={...Object.fromEntries(Object.entries(heldContracts).filter(([kind])=>kind in heldNames).map(([kind,rows])=>[kind,rows[0] as HeldEffect])),damageDice:{kind:'damageDice',moveType:'fire',amount:1},stat:{kind:'stat',stat:'str',amount:1},initiative:{kind:'initiative',amount:2},incomingLowAccuracy:{kind:'incomingLowAccuracy',amount:1},highCritical:{kind:'highCritical',moveCategories:['physical','special']},accuracyDice:{kind:'accuracyDice',amount:2},lowAccuracyReduction:{kind:'lowAccuracyReduction',amount:2}};
export function HeldEffectEditor({value,change}:{value?:Definition|null;change:(p:Definition|null)=>void}) {
  const [kind,setKind]=useState('damageDice');
  if(value && value.trigger!=='held') return <p className="text-xs">Profilo {value.trigger==='teach' ? 'MT/DT · compatibilità nella progressione' : 'Poké Ball · sigillo strutturato'} preservato.</p>;
  const rows=value?.effects ?? [];
  const update=(effects:HeldEffect[])=>change(effects.length ? {version:1,trigger:'held',effects} : null);
  return <fieldset className="space-y-2 rounded border border-slate-700 p-3"><legend>Effetti mentre tenuto</legend>
    {rows.map((effect,i)=><div key={i} className="flex flex-wrap gap-2 text-xs"><span>{heldNames[effect.kind] ?? effect.kind}</span>
      {Object.entries(effect).filter(([key])=>key!=='kind').map(([key,v])=>typeof v==='number' && !['maxPerRound','minDamage'].includes(key) ? <label key={key}>{({amount:'Quantità',chosenAmount:'Bonus scelto',otherAmount:'Altre mosse',otherPowerAmount:'Potenza altre mosse',chanceDice:'Dadi opportunità',reaction:'Reazione',multiplier:'Moltiplicatore',maxPerRound:'Massimo per round',minDamage:'Danno minimo'} as Record<string,string>)[key] ?? key}<input className="w-16" type="number" step={1} value={v} onChange={e=>update(rows.map((r,n)=>n===i ? {...r,[key]:Number(e.target.value)} : r))}/></label> :
        key==='moveType' ? <label key={key}>Tipo<select value={String(v)} onChange={e=>update(rows.map((r,n)=>n===i ? {...r,moveType:e.target.value} : r))}>{['normal','fire','water','grass','electric','ice','fighting','poison','ground','flying','psychic','bug','rock','ghost','dragon','dark','steel','fairy'].map(t=><option key={t}>{t}</option>)}</select></label> :
        key==='stat' ? <label key={key}>Parametro<select value={String(v)} onChange={e=>update(rows.map((r,n)=>n===i ? {...r,stat:e.target.value} : r))}>{Object.entries(traits).filter(([t])=>!['baseHp','willMax'].includes(t)).map(([t,label])=><option key={t} value={t}>{label}</option>)}</select></label> : <span key={key} className="text-slate-400">{({speciesDex:'Specie (Pokédex)',evolutionStages:'Stadi evolutivi',moveCategories:'Categorie',existingChanceOnly:'Solo opportunità già previste',event:'Evento',recipient:'Destinatario',consumeOnTrigger:'Consumo all’attivazione',requiresNonRanged:'Solo ravvicinate',excludeStats:'Parametri esclusi',weathers:'Meteo ignorato',propertyWords:'Proprietà della mossa',moveSlug:'Mossa',property:'Proprietà aggiunta',condition:'Condizione',choiceCategory:'Categoria della scelta',maxPerRound:'Massimo per round',minDamage:'Danno minimo'} as Record<string,string>)[key] ?? key}: {Array.isArray(v) ? v.join(', ') : typeof v==='boolean' ? (v ? 'Sì' : 'No') : String(v)}</span>)}
      <button type="button" onClick={()=>update(rows.filter((_,n)=>n!==i))}>Rimuovi</button></div>)}
    <select aria-label="Effetto mentre tenuto" value={kind} onChange={e=>setKind(e.target.value)}>{Object.entries(heldNames).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select>
    <button type="button" onClick={()=>update([...rows,{...heldDefaults[kind]}])}>Aggiungi effetto tenuto</button>
    <p className="text-xs text-slate-400">Le scelte di mossa e parametro si risolvono sul portatore nel Battle Organizer. Nessun consumo per i bonus passivi.</p>
  </fieldset>;
}
