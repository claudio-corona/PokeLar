import type {BoundCampaignClient} from '../services/campaignSession';
import { Apple, CupSoda, Package, Plus, Trash2 } from 'lucide-react';
import { SilphDialog, SilphTransferChoice, SilphTransferDialog } from './SilphTransferDialog';
import { useRef, useState, cloneElement, isValidElement, type ReactNode } from 'react';
import { apiRequest } from '../services/apiClient';
import {masterField} from './MasterRecordFields';
import {silphCompactAction, silphMasterAction, silphPanel} from './silphTheme';
import heldContracts from '../../public/api/item-held-contracts.json';
import type { BorsaItem, HeldEquipment } from '../types/pokelar';
import { resolveMergedItemImageUrl } from '../services/pokeApiItemService';

const labels = {campaignFlag:'Repellente · promemoria Master',revive:'Rianima Pokémon KO',healingUnits:'Unità curative',campaignTrait:'Modifica attributo a tempo',satiety:'Protezione dalla fame',permanentTrait:'Modifica attributo permanente',manual:'Effetto manuale',happinessScore:'Modifica punti Felicità',healing:'Recupera PS',will:'Recupera o riduci Volontà',hunger:'Modifica Sazietà (%)',happiness:'Effetto storico · riconciliazione necessaria',trait:'Modifica attributo in combattimento',cure:'Rimuovi condizione'};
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

const editorField = masterField + ' min-w-0 [color-scheme:dark] [&_option]:bg-slate-950 [&_option]:text-slate-100 [&_option:disabled]:text-slate-400 [&_optgroup]:bg-slate-950 [&_optgroup]:text-cyan-200';
const editorCheck = '[color-scheme:dark] h-4 w-4 shrink-0 rounded border-slate-600 bg-slate-950 accent-cyan-400 focus:ring-2 focus:ring-cyan-400';
const editorRemove = silphMasterAction + ' shrink-0 text-rose-200 hover:border-rose-400/60 hover:text-rose-100';
const effectGroups: {label:string; kinds:Kind[]}[] = [
  {label:'Cure',kinds:['healing','healingUnits','will','revive']},
  {label:'Attributi',kinds:['campaignTrait','permanentTrait']},
  {label:'Condizioni',kinds:['cure']},
  {label:'Campagna',kinds:['hunger','satiety','happinessScore','campaignFlag']},
  {label:'Combattimento',kinds:['trait']},
  {label:'Altri effetti',kinds:['manual']},
];
function EditorField({label,children}: {label:string;children:ReactNode}) {
  return <label className="block min-w-0 text-xs font-medium text-slate-200"><span className="block">{label}</span>{isValidElement<{'aria-label'?:string}>(children) ? cloneElement(children,{'aria-label':label}) : children}</label>;
}
function EditorCheck({label,checked,change}: {label:string;checked:boolean;change:(value:boolean)=>void}) {
  return <label className="flex items-start gap-2 text-xs leading-5 text-slate-200"><input className={editorCheck} type="checkbox" checked={checked} onChange={event=>change(event.target.checked)} />{label}</label>;
}
export function ItemEffectEditor({ value, change }: { value?: ItemProfile | null; change: (p: ItemProfile | null) => void }) {
  const effects = value?.effects ?? [];
  const target = value?.target ?? 'either';
  const update = (rows: Effect[]) => change(rows.length ? { ...value, target, effects: rows } : null);
  const replace = (i: number, row: Effect) => update(effects.map((e, n) => n === i ? row : e));
  const rare=value?.rule==='rareCandy';
  function mode(next:string) {
    if ((next==='rareCandy')===rare) return;
    if (value && !window.confirm('Cambiare modalità sostituirà il profilo di utilizzo esistente. Vuoi continuare?')) return;
    change(next==='rareCandy' ? {
      target:'pokemon',rule:'rareCandy',choose:'one_attribute_or_trait',amount:1,duration:'permanent',
      replacePrevious:true,allowBeyondLimit:true,stackWithVitamins:true,progressionCost:0,effects:[],
    } : null);
  }
  return <fieldset className={silphPanel + ' min-w-0 space-y-4 p-3 sm:p-4'}>
    <legend className="px-2 font-mono text-sm font-bold text-cyan-200">Effetti all’utilizzo</legend>
    <div className="grid gap-3 sm:grid-cols-2">
      {!rare && value && <EditorField label="Bersaglio"><select className={editorField} value={target} onChange={event=>change({...value,target:event.target.value as ItemProfile['target']})}>
        <option disabled={effects.some(pokemonOnly)} value="either">Allenatore o Pokémon</option>
        <option disabled={effects.some(pokemonOnly)} value="trainer">Allenatore</option><option value="pokemon">Pokémon</option>
      </select></EditorField>}
    </div>
    {rare ? <section className="rounded-xl border border-slate-700 bg-slate-900 p-3">
      <EditorField label="Effetto 1"><select className={editorField} value="rareCandy" onChange={()=>mode('standard')}>
        <option value="standard">Effetti configurabili</option>
        <optgroup label="Attributi"><option value="rareCandy">Bonus Caramella Rara</option></optgroup>
      </select></EditorField>
      <dl className="mt-3 grid gap-2 text-xs text-cyan-100 sm:grid-cols-2">
        <div><dt>Bersaglio</dt><dd>Pokémon</dd></div>
        <div><dt>Bonus permanente</dt><dd>+1 a un attributo o tratto scelto al consumo</dd></div>
        <div><dt>Limite attributo</dt><dd>Può superarlo e si somma alle vitamine</dd></div>
        <div><dt>Punti progressione</dt><dd>0 · Sostituisce il bonus della Caramella Rara precedente</dd></div>
      </dl>
    </section> : <>
      {effects.map((effect,i)=><section key={i} aria-label={`Effetto all’utilizzo ${i+1}`} className="min-w-0 rounded-xl border border-slate-700 bg-slate-900 p-3 sm:p-4">
        <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-cyan-200">{i+1} · {labels[effect.type] ?? 'Effetto esistente'}</h4>
          <button type="button" className={editorRemove} aria-label={`Rimuovi effetto all’utilizzo ${i+1}`} onClick={()=>{
            if (effects.length===1 && !window.confirm('Rimuovere l’ultimo effetto ed eliminare il profilo di utilizzo?')) return;
            update(effects.filter((_,n)=>n!==i));
          }}><Trash2 size={14} /> Rimuovi</button>
        </header>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <EditorField label={`Effetto ${i+1}`}><select className={editorField} value={effect.type} onChange={event=>{
            if (event.target.value==='rareCandy') { mode('rareCandy'); return; }
            const type=event.target.value as Kind;replace(i,{...(effectDefaults[type] ?? {type,amount:1})});
          }}>{effect.type==='happiness'&&<option value="happiness" disabled>Effetto storico da riconciliare</option>}{effectGroups.map(group=><optgroup key={group.label} label={group.label}>{group.kinds.map(type=><option key={type} value={type} disabled={target!=='pokemon' && pokemonOnly({type})}>{labels[type]}</option>)}{group.label==='Attributi' && <option value="rareCandy">Bonus Caramella Rara</option>}</optgroup>)}</select></EditorField>
          {['trait','campaignTrait','permanentTrait'].includes(effect.type) && <EditorField label="Attributo"><select className={editorField} value={effect.stat} onChange={event=>replace(i,{...effect,stat:event.target.value as Effect['stat']})}>
            {Object.entries(traits).filter(([key])=>effect.type==='trait' ? ['str','dex','vit','spe','ins'].includes(key) : effect.type==='campaignTrait' ? (target==='pokemon'||!['defense','specialDefense','baseHp','willMax'].includes(key)) : !['defense','specialDefense','baseHp','willMax'].includes(key)).map(([key,title])=><option key={key} value={key}>{title}</option>)}
          </select></EditorField>}
          {effect.type==='manual' ? <div className="sm:col-span-2"><EditorField label="Indicazioni per il Master"><textarea className={editorField} rows={2} required value={effect.note ?? ''} onChange={event=>replace(i,{...effect,note:event.target.value})} /></EditorField></div> : effect.type==='cure' ?
            <EditorField label="Condizione"><select className={editorField} value={effect.condition} onChange={event=>replace(i,{...effect,condition:event.target.value as Effect['condition']})}>{Object.entries(conditions).map(([key,title])=><option key={key} value={key}>{title}</option>)}</select></EditorField> :
            !['satiety','campaignFlag','revive','healingUnits'].includes(effect.type) && <EditorField label={effect.type==='hunger' ? 'Variazione (%)' : effect.type==='happinessScore' ? 'Punti Felicità' : effect.type==='will' ? 'Punti Volontà (anche negativi)' : 'Quantità'}><input className={editorField} type="number" step={1} required min={effect.type==='healing' ? 1 : undefined} value={effect.amount ?? ''} onChange={event=>replace(i,{...effect,amount:event.target.value==='' ? undefined : Number(event.target.value)})} /></EditorField>}
          {effect.type==='revive' && <EditorField label="PS dopo il risveglio"><select className={editorField} value={effect.mode} onChange={event=>replace(i,{...effect,mode:event.target.value as Effect['mode']})}><option value="oneHp">1 PS</option><option value="fullHp">Tutti i PS</option></select></EditorField>}
          {effect.type==='healingUnits' && <EditorField label="Capacità"><select className={editorField} value={effect.capacity} onChange={event=>replace(i,{...effect,capacity:Number(event.target.value)})}><option value={4}>4 unità</option><option value={14}>14 unità</option></select></EditorField>}
          {!['trait','manual','revive','healingUnits','campaignFlag'].includes(effect.type) && <EditorField label="Ritardo (ore)"><input className={editorField} type="number" min={0} step={1} value={effect.delayHours ?? 0} onChange={event=>replace(i,{...effect,delayHours:Number(event.target.value)})} /></EditorField>}
          {['campaignTrait','satiety'].includes(effect.type) && <EditorField label="Durata (ore)"><input className={editorField} type="number" min={1} step={1} required value={effect.durationHours ?? 24} onChange={event=>replace(i,{...effect,durationHours:Number(event.target.value)})} /></EditorField>}
        </div>
        {['healing','revive','campaignTrait'].includes(effect.type) && <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {effect.type==='healing' && <EditorCheck label="Richiede un’ora di riposo confermata dal Master" checked={effect.requiresRest ?? false} change={checked=>replace(i,{...effect,requiresRest:checked,delayHours:checked ? 1 : 0,...(checked ? {normalDamageOnly:true,outsideBattleOnly:true,requireConscious:true} : {})})} />}
          {['healing','revive'].includes(effect.type) && <EditorCheck label="Solo fuori lotta" checked={effect.outsideBattleOnly ?? false} change={checked=>replace(i,{...effect,outsideBattleOnly:checked})} />}
          {effect.type==='healing' && <><EditorCheck label="Richiede coscienza" checked={effect.requireConscious ?? false} change={checked=>replace(i,{...effect,requireConscious:checked})} /><EditorCheck label="Solo danni normali" checked={effect.normalDamageOnly ?? false} change={checked=>replace(i,{...effect,normalDamageOnly:checked})} /></>}
          {effect.type==='campaignTrait' && target==='pokemon' && <EditorCheck label="Rispetta il limite dell’attributo" checked={effect.respectAttributeLimit ?? false} change={checked=>replace(i,{...effect,respectAttributeLimit:checked})} />}
        </div>}
        {effect.maxLethalDamageHealed!=null && <p className="mt-2 text-xs text-slate-300">Ferite letali curabili: massimo {effect.maxLethalDamageHealed} PS.</p>}
        {effect.type==='permanentTrait' && <p className="mt-2 text-xs text-slate-300">Richiede punti disponibili e limiti validi nella progressione.</p>}
        {effect.type==='campaignFlag' && <p className="mt-2 text-xs text-slate-300">Promemoria per il Master: allontana i Pokémon selvatici per 8 ore di campagna.</p>}
      </section>)}
      <button type="button" className={silphMasterAction} onClick={()=>update([...effects,{type:'manual',note:'Effetto da configurare con il Master.'}])}><Plus size={14} /> Aggiungi effetto</button>
    </>}
  </fieldset>;
}

export function UseInventoryItem({ item, pokemon, saved, beforeUse, campaignClient }: { item: BorsaItem; pokemon: { dbId?:number; name:string }[];
  saved: (items:BorsaItem[], changes:string[]) => Promise<void>; beforeUse?: () => Promise<void>; campaignClient?: BoundCampaignClient }) {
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
  if (item.useProfile?.effects?.some(effect=>effect.type==='happiness')) return <p className="text-xs text-amber-200">Utilizzo sospeso · profilo storico da riconciliare dal Master.</p>;
  const profile = rare ? {target:'pokemon',effects:[]} : item.medicine ? {target:item.medicine.target,effects:[]} : item.useProfile;
  if (!profile || !item.dbId || item.equipmentKind === 'trainerMega' || item.equipmentKind === 'megaStone') return null;
  if ((item.availableQuantity ?? item.quantity) < 1) return <p className="text-xs text-slate-400">Tutti gli esemplari sono assegnati.</p>;
  if (profile.effects.some(e => e.type === 'trait')) return null;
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
      await beforeUse?.();
      const body={units,manualWounds,rareStat:rare ? rareStat : undefined,inventoryId:item.dbId,
        pokemonId:choice === 'trainer' ? null : Number(choice),revision:item.useRevision,requestId:attempt.current.key};
      type UseResult={changes:string[];items:BorsaItem[]};
      const result=campaignClient
        ? await campaignClient.scoped<UseResult>('/api/items/use','POST',body)
        : await apiRequest<UseResult>('/api/items/use',{method:'POST',body});
      await saved(result.items,result.changes);
      setMessage(result.changes.join(' · '));
      setOpen(false);
      attempt.current.intent = '';
    } catch (e) { setMessage(String(e)); }
    finally { pending.current = false; setBusy(false); }
  }
  return <>
    <button type="button" aria-label={action+' '+item.name} onClick={() => {setMessage('');setTarget('');setOpen(true);}}
      className={silphCompactAction}>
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
export type HeldEffect=Record<string,string|number|boolean|string[]|number[]> & {kind:string};
type Definition={version:1;trigger:'held'|'capture'|'teach';effects:HeldEffect[]};
const heldV5: Record<string, { name: string; timing: string }> = {
  entryCondition: { name: 'Alterazione all’ingresso', timing: 'Automatico a ogni ingresso effettivo in campo. L’alterazione segue la sua durata normale. Lo strumento resta equipaggiato.' },
  surviveMoveKO: { name: 'Sopravvive a 1 PS', timing: 'Automatico prima del KO da danno diretto di una mossa, anche a PS parziali. Una volta per lotta. Si consuma.' },
  removeTypeImmunities: { name: 'Neutralizza le immunità della tabella dei tipi', timing: 'Passivo mentre è tenuto. Debolezze, resistenze e immunità da altre fonti seguono le regole ordinarie. Non consumabile.' },
  afterSoundMoveStat: { name: 'Speciale +1', timing: 'Automatico dopo una mossa sonora riuscita. Dura per la scena. Si consuma.' },
  onSuperEffectiveHitStats: { name: 'Forza e Speciale +1', timing: 'Automatico dopo un colpo superefficace se il portatore resta cosciente. Dura per la scena. Si consuma.' },
};
const heldNames:Record<string,string>={...Object.fromEntries(Object.entries(heldV5).map(([kind, effect]) => [kind, effect.name])),damageDice:'Dadi danno',stat:'Attributo o tratto',initiative:'Iniziativa',incomingLowAccuracy:'Penalità precisione di chi attacca',highCritical:'Critico facilitato',accuracyDice:'Dadi precisione',lowAccuracyReduction:'Riduzione della penalità di precisione',typeImmunity:'Immunità di tipo',consumeHeld:'Consumo al danno subito',battleMoneyMultiplier:'Promemoria premio monetario',chosenMovePower:'Potenza della mossa scelta',chosenMoveReaction:'Reazione della mossa scelta',preventExternalStatReduction:'Protezione riduzioni esterne',reflectCondition:'Rifletti innamoramento',switcher:'Sostituzione dopo danno',damageFlat:'Danno effettivo aggiuntivo',entryHazardImmunity:'Immunità trappole ingresso',removeTypeImmunity:'Rimozione immunità Terra',addedConditionChance:'Opportunità Tentennamento',grantMoveProperty:'Proprietà Contraccolpo',chanceDiceBonus:'Dadi opportunità esistenti',chosenStat:'Parametro scelto dal portatore',suppressContactTriggers:'Protezione inneschi da contatto',reactiveDamage:'Danno a chi colpisce',addedEffectImmunity:'Protezione effetti polveri',roundEndDamage:'Danno fine round',transferHeldOnHit:'Trasferimento al contatto',ignoreWeatherEffects:'Ignora meteo sul portatore',restoreLoweredTraits:'Ripristino dei malus',skipCharge:'Salto Carica guidato (monouso)',roundEndHeal:'Cura fine round con contatore',changeMoveType:'Tipo di Tecnobotto'};
const heldDefaults:Record<string,HeldEffect>={...Object.fromEntries(Object.entries(heldContracts).filter(([kind])=>kind in heldNames).map(([kind,rows])=>[kind,rows[0] as HeldEffect])),damageDice:{kind:'damageDice',moveType:'fire',amount:1},stat:{kind:'stat',stat:'str',amount:1},initiative:{kind:'initiative',amount:2},incomingLowAccuracy:{kind:'incomingLowAccuracy',amount:1},highCritical:{kind:'highCritical',moveCategories:['physical','special']},accuracyDice:{kind:'accuracyDice',amount:2},lowAccuracyReduction:{kind:'lowAccuracyReduction',amount:2}};
const heldGroups = [
  {label:'Cure',kinds:['roundEndHeal']},
  {label:'Attributi',kinds:['stat','chosenStat','restoreLoweredTraits','preventExternalStatReduction']},
  {label:'Condizioni',kinds:['reflectCondition','addedConditionChance','addedEffectImmunity']},
  {label:'Campagna',kinds:['battleMoneyMultiplier']},
  {label:'Combattimento',kinds:['damageDice','initiative','incomingLowAccuracy','highCritical','accuracyDice','lowAccuracyReduction','typeImmunity','chosenMovePower','chosenMoveReaction','switcher','damageFlat','entryHazardImmunity','removeTypeImmunity','grantMoveProperty','chanceDiceBonus','suppressContactTriggers','reactiveDamage','roundEndDamage','ignoreWeatherEffects','skipCharge','changeMoveType']},
  {label:'Altri effetti',kinds:['consumeHeld','transferHeldOnHit']},
];
const typeNames:Record<string,string>={normal:'Normale',fire:'Fuoco',water:'Acqua',grass:'Erba',electric:'Elettro',ice:'Ghiaccio',fighting:'Lotta',poison:'Veleno',ground:'Terra',flying:'Volante',psychic:'Psico',bug:'Coleottero',rock:'Roccia',ghost:'Spettro',dragon:'Drago',dark:'Buio',steel:'Acciaio',fairy:'Folletto'};
const heldParameterNames:Record<string,string>={stats:'Parametri',remainingHp:'PS residui',oncePerBattle:'Una volta per lotta',amount:'Quantità',chosenAmount:'Bonus alla mossa scelta',otherAmount:'Modificatore alle altre mosse',otherPowerAmount:'Potenza delle altre mosse',chanceDice:'Dadi opportunità',reaction:'Reazione',multiplier:'Moltiplicatore',maxPerRound:'Massimo per round',minDamage:'Danno minimo',lifetimeHealedLimit:'Limite totale di PS curati',speciesDex:'Specie ammesse (Pokédex)',evolutionStages:'Stadi evolutivi ammessi',moveCategories:'Categorie delle mosse',existingChanceOnly:'Solo opportunità già previste',event:'Quando si attiva',recipient:'Destinatario',consumeOnTrigger:'Consuma lo strumento all’attivazione',requiresNonRanged:'Solo mosse ravvicinate',requiresMultiAction:'Solo mosse ad azioni multiple',excludeStats:'Parametri esclusi',weathers:'Condizioni meteo ignorate',propertyWords:'Proprietà delle mosse',moveSlug:'Mossa interessata',property:'Proprietà aggiunta',condition:'Condizione',choiceCategory:'Categoria della mossa scelta',requiresSuperEffective:'Solo colpi superefficaci',moveType:'Tipo',stat:'Parametro'};
function heldValue(key:string,value:string|number|boolean|string[]|number[]): string {
  if (typeof value==='boolean') return value ? 'Sì' : 'No';
  if (typeof value==='number') return String(value);
  if (Array.isArray(value)) return value.map(entry=>key==='speciesDex' ? `N. ${entry}` : key==='evolutionStages' ? `${entry}° stadio` : heldValue(key,entry)).join(', ');
  const values:Record<string,Record<string,string>>={
    moveCategories:{physical:'Fisiche',special:'Speciali'},choiceCategory:{physical:'Fisica',special:'Speciale'},
    event:{damage_received:'Danno subito',hit_received:'Colpo ricevuto',condition_applied:'Condizione ricevuta'},
    recipient:{origin:'Chi ha causato la condizione',holder:'Portatore',attacker:'Attaccante'},
    property:{recoil:'Contraccolpo'},propertyWords:{spore:'Spore',powder:'Polveri',pollen:'Pollini'},
    weathers:{sunny:'Sole cocente',rain:'Pioggia',hail:'Grandine'},moveSlug:{'techno-blast':'Tecnobotto'},
  };
  if (key==='excludeStats' || key==='stat' || key==='stats') return traits[value as keyof typeof traits] ?? 'Parametro esistente';
  if (key==='condition') return conditions[value as keyof typeof conditions] ?? 'Condizione esistente';
  if (key==='moveType') return typeNames[value] ?? 'Tipo esistente';
  return values[key]?.[value] ?? 'Valore esistente preservato';
}
export function ItemEffectDetails({ heldEffects = [], profile, berryRule, special, consumable }: {
  heldEffects?: HeldEffect[]; profile?: ItemProfile | null; berryRule?: HeldEquipment['berryRule']; special?: boolean; consumable?: boolean | null;
}) {
  const berry = Boolean(berryRule?.hp || berryRule?.conditions?.length);
  if (special) return <div>
    <p>Equipaggiamento speciale · si usa tramite la Megaevoluzione.</p>
    {consumable === false && <p>Non consumabile.</p>}
  </div>;
  return <div className="space-y-2 text-xs text-slate-300">
    {heldEffects.map((effect, index) => {
      const mode = heldV5[effect.kind]?.timing ?? (['battleMoneyMultiplier','chosenStat','chosenMovePower','chosenMoveReaction','skipCharge'].includes(effect.kind) ? 'Prevede una scelta o conferma' :
        effect.event || ['roundEndHeal','roundEndDamage','restoreLoweredTraits'].includes(effect.kind) ? 'Automatico al verificarsi della condizione' : 'Passivo mentre è tenuto');
      return <div key={index}>
        <strong className="text-cyan-100">{heldNames[effect.kind] ?? 'Gestito dal Master'}</strong>
        <p>{mode}</p>
        <dl className="flex flex-wrap gap-x-3 gap-y-0.5">
          {Object.entries(effect).filter(([key]) => key in heldParameterNames).map(([key,value]) =>
            <div key={key} className="flex gap-1"><dt className="text-slate-400">{heldParameterNames[key]}</dt><dd>{heldValue(key,value)}</dd></div>)}
        </dl>
      </div>;
    })}
    {berry && <div><strong className="text-cyan-100">Bacca tenuta</strong>
      <p>Portatore · attivazione manuale o automatica quando prevista · si consuma.</p>
      {berryRule?.hp && <p>Recupera {berryRule.hp} PS.</p>}
      {berryRule?.conditions?.length ? <p>Cura {berryRule.conditions.map(condition => conditions[condition as keyof typeof conditions] ?? 'una condizione prevista').join(', ')}.</p> : null}
    </div>}
    {profile && <div>
      <strong className="text-cyan-100">Quando si usa dalla Borsa</strong>
      <p>Destinatario · {profile.target === 'pokemon' ? 'Pokémon' : profile.target === 'trainer' ? 'Allenatore' : 'Allenatore o Pokémon'}</p>
      {consumable != null && <p>{consumable ? 'Lo strumento si consuma con l’uso.' : 'Lo strumento resta in inventario.'}</p>}
      {profile.rule === 'rareCandy' && <p>Bonus Caramella Rara · richiede la scelta di un attributo.</p>}
      {profile.effects.map((effect,index) => <p key={index}>
        {effect.type === 'manual' ? 'Gestito dal Master' : labels[effect.type]}
        {effect.stat && ' · ' + traits[effect.stat]}{effect.condition && ' · ' + conditions[effect.condition]}
        {effect.type!=='happiness' && effect.amount != null && ' · ' + effect.amount}
        {Boolean(effect.delayHours) && ` · dopo ${effect.delayHours} ore`}{Boolean(effect.durationHours) && ` · per ${effect.durationHours} ore`}
        {effect.requiresRest && ' · richiede riposo'}{effect.outsideBattleOnly && ' · fuori lotta'}{effect.requireConscious && ' · destinatario cosciente'}
        {effect.normalDamageOnly && ' · solo danni normali'}{effect.respectAttributeLimit && ' · entro il limite dell’attributo'}
        {effect.maxLethalDamageHealed != null && ` · fino a ${effect.maxLethalDamageHealed} PS di danno letale`}
        {effect.capacity != null && ` · capacità ${effect.capacity} unità`}
        {effect.note && ' · ' + effect.note}
      </p>)}
    </div>}
    {!heldEffects.length && !berry && !profile && <p>Effetto non automatizzato · gestito dal Master.</p>}
  </div>;
}

export function InventoryItemSummary({item, effectText, detailed = false}: {item: BorsaItem; effectText?: string; detailed?: boolean}) {
  const special = item.equipmentKind === 'trainerMega' || item.equipmentKind === 'megaStone';
  const effects = item.useProfile?.effects ?? [];
  const profileLabels = [
    ...(item.heldEffects ?? []).map(effect => heldNames[effect.kind]).filter(Boolean),
    ...effects.map(effect => labels[effect.type]).filter(Boolean),
    ...(item.useProfile?.rule === 'rareCandy' ? ['Bonus Caramella Rara'] : []),
  ];
  const effect = effectText?.trim() || item.medicine?.note?.trim() || (!detailed ? [...new Set(profileLabels)].join(' · ') : '');
  const normalize = (text?: string) => text?.trim().toLocaleLowerCase('it').replace(/[.!?]+$/, '').replace(/\s+/g,' ') ?? '';
  const description = normalize(item.description);
  const rest = effects.find(entry => entry.requiresRest);
  const usesMaster = effects.some(entry => entry.type === 'manual' || entry.type === 'campaignFlag');
  const usages = [
    ...(special ? ['Equipaggiamento per la Megaevoluzione'] : []),
    ...((item.heldEffects ?? []).length ? ['Si attiva mentre è tenuto'] : []),
    ...(effects.some(entry => entry.type === 'trait') ? ['Utilizzabile soltanto in combattimento'] : []),
    ...(rest ? [rest.delayHours === 1 ? 'Richiede un’ora di riposo' : 'Richiede riposo'] : []),
    ...(usesMaster ? ['Richiede una decisione del Master'] : []),
  ].filter(note => ![description, normalize(effect)].some(text => text.includes(normalize(note))));
  return <div className="space-y-0.5 text-[11px] leading-relaxed text-slate-300">
    {item.description && <p>{item.description}</p>}
    {effect && !description.includes(normalize(effect)) && <p><span className="font-semibold text-cyan-300">Effetto</span> · {effect}</p>}
    {!detailed && usages.length > 0 && <p className="text-slate-400">{usages.join(' · ')}</p>}
    {Boolean(item.equippedTo?.length) && <p className="text-slate-400">Equipaggiato da {item.equippedTo?.map(entry => entry.name).join(' · ')}</p>}
  </div>;
}

export function InventoryItemDetails({item, effectText, onClose}: {item: BorsaItem; effectText?: string; onClose: () => void}) {
  const special = item.equipmentKind === 'trainerMega' || item.equipmentKind === 'megaStone';
  const image = resolveMergedItemImageUrl(item.name,item.imageUrl);
  return <SilphDialog icon={Package} title={item.name} subtitle={item.category} onClose={onClose}>
    <div className="flex items-start gap-3">
      {image && <img src={image} alt="" className="size-12 shrink-0 rounded-lg border border-slate-800 bg-slate-950 object-contain" />}
      <InventoryItemSummary item={item} effectText={effectText} detailed />
    </div>
    {(special || Boolean(item.heldEffects?.length) || item.useProfile || !item.medicine) &&
      <section aria-label="Meccanica dello strumento" className={`${silphPanel} space-y-2 p-2.5 text-xs text-slate-300`}>
        <h4 className="font-mono text-[10px] font-bold uppercase text-cyan-300">Meccanica</h4>
        <ItemEffectDetails heldEffects={item.heldEffects} profile={item.useProfile} consumable={item.consumable} special={special} />
      </section>}
    {item.medicine && <dl className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-300">
      <div className="flex gap-1"><dt className="text-slate-400">Destinatario</dt><dd>{item.medicine.target === 'pokemon' ? 'Pokémon' : 'Allenatore o Pokémon'}</dd></div>
      {item.medicine.capacity != null && <div className="flex gap-1"><dt className="text-slate-400">Capacità</dt><dd>{item.medicine.capacity} unità</dd></div>}
      {!item.useProfile && item.consumable != null && <div className="flex gap-1"><dt className="text-slate-400">Consumabile</dt><dd>{item.consumable ? 'Sì' : 'No'}</dd></div>}
    </dl>}
  </SilphDialog>;
}

export function HeldEquipmentDetails({ equipment, compact = false }: {equipment?: HeldEquipment | null; compact?: boolean}) {
  if (!equipment || equipment.status === 'removed') {
    return <p className="text-xs text-slate-400">{equipment ? 'Strumento consumato o rimosso' : 'Nessuno strumento equipaggiato'}</p>;
  }
  const image = resolveMergedItemImageUrl(equipment.name ?? '', equipment.imageUrl);
  const special = equipment.kind === 'megaStone' || equipment.kind === 'trainerMega';
  const status = equipment.status === 'linked' ? 'Dalla Borsa' : equipment.status === 'direct' ? 'Assegnazione diretta del Master' : 'Collegamento alla Borsa da verificare';
  return <div className="min-w-0 space-y-2 text-xs">
    <div className="flex items-center gap-2">
      {image ? <img src={image} alt="" className="size-7 shrink-0 rounded bg-slate-950 object-contain" /> : <Package size={17} className="shrink-0 text-cyan-400" />}
      <div className="min-w-0"><strong className="block break-words text-cyan-100">{equipment.name}</strong>
        <span className="text-slate-400">{equipment.temporary ? 'Dotazione temporanea · ' : ''}{status}{special && ' · Equipaggiamento Mega'}</span>
      </div>
      {equipment.blocked && <span className="rounded border border-amber-700 px-1.5 py-0.5 text-amber-200">Effetto impedito</span>}
    </div>
    {!compact && <>
      {equipment.description && <p className="text-slate-300">{equipment.description}</p>}
      {equipment.effectText && <p className="text-slate-300">{equipment.effectText}</p>}
      <ItemEffectDetails heldEffects={equipment.heldEffects} profile={equipment.useProfile} berryRule={equipment.berryRule} special={special} consumable={equipment.consumable} />
    </>}
  </div>;
}

export function HeldEffectEditor({value,change}:{value?:Definition|null;change:(p:Definition|null)=>void}) {
  const [kind,setKind]=useState('damageDice');
  if(value && value.trigger!=='held') return <p className="text-xs text-slate-300">Profilo {value.trigger==='teach' ? 'MT/DT · compatibilità nella progressione' : 'Poké Ball · sigillo strutturato'} preservato.</p>;
  const rows=value?.effects ?? [];
  const update=(effects:HeldEffect[])=>change(effects.length ? {...value,version:1,trigger:'held',effects} : null);
  const parameter=(index:number,key:string,v:string|number|boolean|string[]|number[])=>{
    const title=heldParameterNames[key] ?? 'Vincolo esistente';
    const replace=(next:string|number)=>update(rows.map((row,n)=>n===index ? {...row,[key]:next} : row));
    if (typeof v==='number' && !['maxPerRound','minDamage'].includes(key)) return <EditorField key={key} label={title}><input className={editorField} type="number" step={1} value={v} onChange={event=>replace(Number(event.target.value))} /></EditorField>;
    if (key==='moveType') return <EditorField key={key} label={title}><select className={editorField} value={String(v)} onChange={event=>replace(event.target.value)}>{Object.entries(typeNames).map(([type,name])=><option key={type} value={type}>{name}</option>)}</select></EditorField>;
    if (key==='stat') return <EditorField key={key} label={title}><select className={editorField} value={String(v)} onChange={event=>replace(event.target.value)}>{Object.entries(traits).filter(([stat])=>!['baseHp','willMax'].includes(stat)).map(([stat,name])=><option key={stat} value={stat}>{name}</option>)}</select></EditorField>;
    return <EditorField key={key} label={title}>{typeof v==='boolean' ? <span className="mt-1 flex min-h-9 items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-2.5"><input type="checkbox" aria-label={title} className={editorCheck} checked={v} disabled readOnly />{heldValue(key,v)}</span> : <input className={editorField+' text-slate-300'} readOnly value={heldValue(key,v)} />}</EditorField>;
  };
  return <fieldset className={silphPanel+' min-w-0 space-y-4 p-3 sm:p-4'}>
    <legend className="px-2 font-mono text-sm font-bold text-cyan-200">Effetti mentre tenuto</legend>
    {rows.map((effect,i)=><section key={i} aria-label={`Effetto tenuto ${i+1}`} className="min-w-0 rounded-xl border border-slate-700 bg-slate-900 p-3 sm:p-4">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-bold text-cyan-200">{i+1} · {heldNames[effect.kind] ?? 'Effetto esistente'}</h4>
        <button type="button" className={editorRemove} aria-label={`Rimuovi effetto tenuto ${i+1}`} onClick={()=>{
          if (rows.length===1 && !window.confirm('Rimuovere l’ultimo effetto ed eliminare il profilo mentre tenuto?')) return;
          update(rows.filter((_,n)=>n!==i));
        }}><Trash2 size={14} /> Rimuovi</button></header>
      {Object.keys(effect).some(key=>key!=='kind') ? <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">{Object.entries(effect).filter(([key])=>key!=='kind').map(([key,v])=>parameter(i,key,v))}</div> : <p className="text-xs text-slate-300">Questo effetto non richiede altri parametri.</p>}
    </section>)}
    <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
      <EditorField label="Effetto mentre tenuto"><select className={editorField} value={kind} onChange={event=>setKind(event.target.value)}>{heldGroups.map(group=><optgroup key={group.label} label={group.label}>{group.kinds.map(key=><option key={key} value={key}>{heldNames[key]}</option>)}</optgroup>)}</select></EditorField>
      <button type="button" className={silphMasterAction} onClick={()=>update([...rows,{...heldDefaults[kind]}])}><Plus size={14} /> Aggiungi effetto tenuto</button>
    </div>
    <p className="text-xs leading-5 text-slate-300">Le scelte di mossa e parametro si risolvono sul portatore nel pannello Combattimenti. Nessun consumo per i bonus passivi. I vincoli non modificabili sono preservati.</p>
  </fieldset>;
}
