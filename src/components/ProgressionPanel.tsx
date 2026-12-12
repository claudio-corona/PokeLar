import {SceneSync,sameScene} from '../services/sceneSync';
import {DeviceHeaderButton} from './DeviceHeader';
import type {BoundCampaignClient} from '../services/campaignSession';
import { MegaSheetRequirements } from './MegaRequirements';
import { getPokemonSpriteUrl } from '../utils/pokemonHelpers';
import { useEffect, useMemo, useRef, useState } from 'react';
import { TrendingUp, Zap, Award, BrainCircuit, Heart, Swords, Sparkles, Dices, Clock, CheckCircle2, XCircle, Archive, ShieldCheck } from 'lucide-react';
import { ApiError, apiRequest } from '../services/apiClient';
import { fetchMasterBootstrapFromCloudDb } from '../services/cloudDbClient';
import { pokemonSkillGroups, skillLabel, trainerSkillGroups } from '../data/pokeroleSkills';
import { silphAction, silphDialogSurface, silphMasterAction, silphOverlay, silphPanel, silphSecondary } from './silphTheme';
import { SilphDialogHeader } from './SilphTransferDialog';
import { NumberStepper, masterField } from './MasterRecordFields';

import type { DerivedStats, MegaSummary, PokemonMember, ProgressionPending } from '../types/pokelar';

type PointSources = Record<string, Record<string, {rank?: number; age?: number; master?: number}>>;
type Traits = Record<keyof ProgressionPending, Record<string, number>>;
type Rank = ProgressionPending & { name: string; skillCap: number; targets: number; rankCost: number | null; retrainCost: number };
type Option = { id: number; name: string; cost: number | null; reason: string | null };
type EvolutionPreview = {
  from: string; to: string; form: string | null; typesBefore: string; typesAfter: string;
  attributes: Record<string, { before: number | null; after: number; beforeLimit: number | null; afterLimit: number | null }>;
  vitals: Record<'hp' | 'will', { before: number; beforeMax: number; after: number; afterMax: number }>;
  abilities: { retained: string[]; added: string[]; removed: string[] };
  knownMoves: string[]; moveLimitBefore: number | null; moveLimitAfter: number | null; newLearnset: string[];
};
type EvolutionOption = Option & {
  items: { id: number; name: string; consume: boolean }[]; requiresMaster: boolean; conditions: string; checks: string[]; masterChecks: string[];
  branch: string; form: string | null; ready: boolean; costPaid: boolean; consumeItem: boolean; itemMode: 'bag' | 'held' | 'possess' | null;
  preview: EvolutionPreview; previewToken: string;
};
type MegaPreview = Pick<PokemonMember,'name'|'species'|'dexNumber'|'spriteUrl'|'types'|'stats'|'socialStats'|'skills'|'hpMax'|'willMax'|'abilities'|'moves'>;

type MegaForm = {
  id: number; name: string; rank: string; stoneName: string; types: string[];
  base: Traits; limits: Traits; budget: ProgressionPending; reason: string | null;
  abilities: { id: number; name: string }[]; moves: { id: number; name: string }[];
  preview?: MegaPreview | null;
  profileError?: string;
  saved?: { allocation: Traits; abilityId: number; moveIds: number[]; rank: string } | null;
};
type Progression = {
  rank: Rank | null;
  promotion: { current: string; next: Rank; gains: ProgressionPending } | null;
  pending: ProgressionPending;
  limits: Record<string, number>;
  allocated: Partial<Traits>;
  baseBreakdown: PointSources;
  values: Traits;
  derived: DerivedStats;
  points?: number;
  skillCleanupRequired?: boolean;
  freeMoveRank?: number | null;
  ownerRank?: string | null;
  canRankUp?: boolean;
  happiness?: number | null;
  loyalty?: number | null;
  disobedience?: 'none' | 'low' | 'high' | null;
  knownMoves?: Array<{ id: number; move_name: string; learning_source?: string }>;
  moves?: Array<Option & { rank: string | null; source: string }>;
  technicalMoves?: Array<Option & { moveId: number; itemName: string; type: 'MT' | 'TR' }>;
  evolutions?: EvolutionOption[];
  readyEvolution?: number | null;
  megaForms?: MegaForm[];
  megaNormal?: MegaPreview | null;
  megaSaveBlock?: string | null;
  megaSummary?: MegaSummary | null;
  megaDevices?: { id: number; name: string }[];
  megaDevice?: number | null;
  megaTrainerId?: number;
  history?: Array<{ wp?:{spent:number;recovered:number};action: string; delta: number; balance: number; createdAt: string }>;
  trainingWill?:{pokemon:number;trainer:number};
  trainingPreview?:{phase:string;pool:number;attribute:number;skill:number;rankBonus:number}|null;
  activityDay?:number|null;
  trainingRequest?:{activity:string};
  training?: { masterDecision?:string; tpAward?:number|null; willRecovery?:{pokemon?:{recovered:number};trainer?:{recovered:number}};gameDay?: number; pokemonTest?: [string, string]; trainerTest?: [string,string]; phase: string; activity: string; difficulty: number; earned?: number; rolls: Array<{ dice: number[]; successes: number; bonus?: number;willFate?:boolean }> };
};

const labels: Record<string, string> = {
  str: 'Forza', dex: 'Destrezza', vit: 'Vitalità', spe: 'Speciale', ins: 'Intuizione',
  tough: 'Grinta', cool: 'Classe', beauty: 'Bellezza', cute: 'Grazia', clever: 'Acume',
};
const buckets = { attributes: 'Attributi', social: 'Sociali', skills: 'Skill' } as const;
const evolutionHistory: Record<string, string> = {
  prepare_evolution: 'Richiesta di evoluzione', evolve: 'Evoluzione autorizzata', cancel_evolution: 'Richiesta di evoluzione chiusa',
};
const field = masterField.replace('w-full ', '');
const playerField='min-w-0 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-slate-100 focus:border-cyan-400 focus:outline-none focus-visible:outline-2 focus-visible:outline-cyan-400 disabled:opacity-50';
const playerStat='p-2.5 rounded-lg bg-slate-900 border border-slate-800/80 text-center relative font-mono';
const progressionSkillPalette:Record<string,{card:string;title:string;value:string}>={
 FIGHT:{card:'border-rose-500/30',title:'text-rose-400',value:'text-rose-400'},
 SURVIVE:{card:'border-emerald-500/30',title:'text-emerald-400',value:'text-emerald-400'},
 SOCIAL:{card:'border-amber-500/30',title:'text-amber-400',value:'text-amber-400'},
 KNOW:{card:'border-sky-500/30',title:'text-sky-400',value:'text-sky-400'},
 EXTRA:{card:'border-purple-500/30',title:'text-purple-400',value:'text-purple-400'}
};
function ProgressionStat({label,value,color='text-slate-100'}:{label:string;value:string|number;color?:string}){
 return <div className={playerStat}><p className="text-[10px] text-slate-400 font-bold uppercase">{label}</p><p className={'text-lg font-extrabold mt-0.5 '+color}>{value}</p></div>;
}
function ProgressionTitle({label,kind}:{label:string;kind:'primary'|'social'|'skills'|'rank'|'moves'|'evolution'|'mega'|'bonds'}){
 const map={primary:[Zap,'text-cyan-400'],social:[Award,'text-amber-400'],skills:[BrainCircuit,'text-slate-100'],rank:[Award,'text-amber-400'],moves:[Swords,'text-rose-400'],evolution:[TrendingUp,'text-cyan-300'],mega:[Sparkles,'text-purple-400'],bonds:[Heart,'text-amber-400']} as const;
 const [Icon,color]=map[kind];
 return <div className="silph-titolo-container"><h3 className={'text-xs font-mono font-bold uppercase flex items-center gap-2 '+color}><Icon className="h-4 w-4"/>{label}</h3></div>;
}

function EvolutionChanges({ preview }: { preview: EvolutionPreview }) {
  const format = (value: number | null) => value ?? '—';
  return <section aria-label="Anteprima evoluzione" className="space-y-2 rounded-lg border border-cyan-500/30 p-2 text-sm">
    <h4 className="font-bold text-cyan-200">Anteprima · {preview.from} → {preview.to}</h4>
    <p>Tipo · {preview.typesBefore} → {preview.typesAfter || '—'}</p>
    <div className="grid gap-1 sm:grid-cols-2">
      {Object.entries(preview.vitals).map(([key,value]) => <p key={key}>{key==='hp' ? 'PS' : 'Volontà'} · {value.before}/{value.beforeMax} → {value.after}/{value.afterMax}</p>)}
      {Object.entries(preview.attributes).map(([key,value]) => <p key={key}>
        {labels[key]} · {format(value.before)} → {value.after} · limite {format(value.beforeLimit)} → {format(value.afterLimit)}
        {value.afterLimit != null && value.after>value.afterLimit && <span className="block text-amber-200">Valore acquisito sopra il nuovo limite</span>}
      </p>)}
    </div>
    {preview.abilities.retained.length>0 && <p>Abilità mantenute · {preview.abilities.retained.join(', ')}</p>}
    {preview.abilities.added.length>0 && <p>Abilità ottenute · {preview.abilities.added.join(', ')}</p>}
    {preview.abilities.removed.length>0 && <p>Abilità sostituite · {preview.abilities.removed.join(', ')}</p>}
    <p>Mosse conosciute ({preview.knownMoves.length}) · {preview.knownMoves.join(', ') || 'Nessuna'}</p>
    <p>Limite mosse · {format(preview.moveLimitBefore)} → {format(preview.moveLimitAfter)}</p>
    {preview.newLearnset.length>0 && <details>
      <summary className="cursor-pointer text-cyan-200">Nuove mosse nel repertorio della specie</summary>
      <p>{preview.newLearnset.join(', ')}</p>
    </details>}
  </section>;
}

function MegaPreviewCard({ title, profile }: {title: string; profile: MegaPreview}) {
  const sprite = getPokemonSpriteUrl(profile.dexNumber,profile.species,profile.spriteUrl);
  return <div className="space-y-1 rounded border border-slate-700 bg-slate-950 p-2">
    <div className="flex items-center gap-2">
      {sprite && <img src={sprite} alt="" className="size-14 object-contain" />}
      <div><h5 className="font-bold text-cyan-200">{title}</h5><p>{profile.species ?? profile.name} · {profile.types}</p></div>
    </div>
    <p>PS massimi · {profile.hpMax ?? '—'} · Volontà massima · {profile.willMax ?? '—'}</p>
    <p>Abilità · {profile.abilities?.filter(a=>a.isActive!==false).map(a=>a.name).join(', ') || '—'}</p>
    <p>Mosse · {profile.moves?.filter(m=>m.isLearned!==false).map(m=>m.name).join(', ') || '—'}</p>
    <dl className="grid grid-cols-2 gap-1">
      {Object.entries({...profile.stats,...profile.socialStats}).map(([key,value]) => <div key={key}><dt className="inline">{labels[key] ?? key} </dt><dd className="inline">{value}</dd></div>)}
    </dl>
    <details><summary className="cursor-pointer">Skill</summary><p>{Object.entries(profile.skills ?? {}).map(([key,value])=>
      `${skillLabel(key as Parameters<typeof skillLabel>[0])} ${value}`).join(' · ') || '—'}</p></details>
  </div>;
}

function MegaProgression({ data, busy, act, initialForm, endpoint, master }: {
  data: Progression; initialForm?: number; master?: boolean; endpoint: string; busy: boolean; act: (action: string, body: Record<string, unknown>) => Promise<void>;
}) {
  const primary = master ? silphMasterAction : silphAction;
  const secondary = master ? silphMasterAction : silphSecondary;
  const field = master ? masterField.replace('w-full ', '') : playerField;
  const first = data.megaForms?.find(form=>form.id===initialForm);
  const [formId,setFormId] = useState(initialForm ?? 0);
  const [draft,setDraft] = useState<Traits>(first?.saved?.allocation ?? { attributes:{},social:{},skills:{} });
  const [ability,setAbility] = useState(first?.saved?.abilityId ?? 0);
  const [moves,setMoves] = useState<number[]>(first?.saved?.moveIds ?? []);
  const [device,setDevice] = useState<number>();
  const [preview,setMegaPreview] = useState<{key: string; card?: MegaPreview | null; error?: string}>();
  const [previewBusy,setPreviewBusy] = useState(false);
  const form = data.megaForms?.find((entry) => entry.id===formId);
  const remaining = (bucket: keyof Traits) => (form?.budget[bucket] ?? 0)-Object.values(draft[bucket]).reduce((a,b) => a+b,0);
  const moveLimit = (form?.base.attributes.ins ?? 0)+(draft.attributes.ins ?? 0)+3;
  const equipped = device ?? data.megaDevice ?? 0;
  const saveIssues = form ? [
    ...(Object.keys(buckets) as Array<keyof Traits>).filter(bucket => remaining(bucket)!==0).map(bucket =>
      `${buckets[bucket]} · ${remaining(bucket)>0 ? `${remaining(bucket)} punti da distribuire` : `${-remaining(bucket)} punti da rimuovere`}`),
    ...(form.abilities.some(entry=>entry.id===ability) ? [] : ['Scegli un’abilità disponibile']),
    ...(!moves.length || moves.some(id=>!form.moves.some(move=>move.id===id)) ? ['Scegli le mosse disponibili'] : []),
    ...(moves.length>moveLimit ? [`Riduci le mosse a ${moveLimit}`] : []),
    ...(Object.entries(draft).some(([bucket,values]) => Object.entries(values).some(([key,amount]) =>
      amount>0 && (form.base[bucket as keyof Traits][key] ?? Infinity)+amount>(form.limits[bucket as keyof Traits][key] ?? 0))) ? ['Correggi i valori sopra i limiti'] : []),
  ] : [];
  const previewDraft = {speciesId:formId,allocation:draft,abilityId:ability,moveIds:moves};
  const previewKey = JSON.stringify(previewDraft);
  const draftPreview = preview?.key===previewKey ? preview : undefined;
  async function loadMegaPreview() {
    setPreviewBusy(true);
    try {
      const result = await apiRequest<{preview: MegaPreview | null}>(endpoint,{method:'POST',body:{...previewDraft,action:'preview_mega'}});
      setMegaPreview({key:previewKey,card:result.preview});
    } catch (error) {
      setMegaPreview({key:previewKey,error:String(error)});
    } finally { setPreviewBusy(false); }
  }
  if (!data.megaForms?.length && !data.megaDevices?.length && !data.megaDevice) return null;
  return <section className={master?`${silphPanel} space-y-2 p-3`:"silph-container @container"}>
    {!data.megaSummary && (master?<h3 className="font-bold text-cyan-200">Megaevoluzione</h3>:<ProgressionTitle label="Megaevoluzione" kind="mega"/>)}
    {data.megaSummary && <MegaSheetRequirements summary={data.megaSummary} />}
    {(Boolean(data.megaDevices?.length) || Boolean(data.megaDevice)) && <div className="flex flex-wrap gap-2">
      <select className={field} aria-label="Dispositivo Mega dell’Allenatore" value={equipped}
        onChange={(event) => setDevice(Number(event.target.value))}>
        <option value={0}>Nessun dispositivo indossato</option>
        {data.megaDevices?.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
      </select>
      <button type="button" disabled={busy || equipped===(data.megaDevice ?? 0)} className={secondary}
        onClick={() => void act('equip_mega_device',{inventoryId:equipped || null})}>Salva equipaggiamento</button>
    </div>}
    {!!data.megaForms?.length && <select className={field} aria-label="Forma Mega" value={formId} onChange={(event) => {
      const id = Number(event.target.value);
      const selected = data.megaForms?.find((entry) => entry.id===id);
      setFormId(id);
      setDraft(selected?.saved?.allocation ?? {attributes:{},social:{},skills:{}});
      setAbility(selected?.saved?.abilityId ?? 0);
      setMoves(selected?.saved?.moveIds ?? []);
    }}>
      <option value={0}>1 · Scegli la forma Mega</option>
      {data.megaForms.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}{entry.saved ? ' · scheda salvata' : ''}</option>)}
    </select>}
    {form && <>
      <p className="text-sm">{form.name} · {form.types.join(' / ')} · Rango {form.rank} · {form.stoneName}</p>
      <p className="text-sm font-semibold">2 · Equipaggiamento richiesto</p>
      {form.reason ? <p className="text-amber-200">{form.reason}</p> : <>
        {form.saved && form.saved.rank!==form.rank && <p className="text-amber-200">Redistribuisci i punti per il nuovo Rango.</p>}
        <p className="text-sm font-semibold">3 · Distribuzione dei punti</p>
        {(Object.keys(buckets) as Array<keyof Traits>).map((bucket) => <details key={bucket} open={bucket==='attributes'}>
          <summary className="cursor-pointer text-cyan-200">{buckets[bucket]} · {remaining(bucket)} punti da distribuire</summary>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 md:grid-cols-3">
            {Object.entries(form.base[bucket]).map(([key,base]) => {
              const amount = draft[bucket][key] ?? 0;
              const cap = form.limits[bucket][key];
              const max = Math.max(0,Math.min(cap-base,remaining(bucket)+amount));
              return <label className="text-xs" key={key}>{labels[key] ?? skillLabel(key as Parameters<typeof skillLabel>[0])} · {base+amount}/{cap}
                <input type="number" className={masterField} value={amount} min={0} max={max} disabled={busy}
                  onChange={(event) => {
                    const value=Math.max(0,Math.min(max,Math.trunc(Number(event.target.value))));
                    setDraft((current) => ({...current,[bucket]:{...current[bucket],[key]:value}}));
                  }} />
              </label>;
            })}
          </div>
        </details>)}
        <select className={field} aria-label="Abilità Mega" value={ability} onChange={(event) => setAbility(Number(event.target.value))}>
          <option value={0}>4 · Scegli abilità Mega</option>{form.abilities.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
        <details>
          <summary className="cursor-pointer text-cyan-200">5 · Mosse Mega · {moves.length}/{moveLimit}</summary>
          <div className="grid gap-1 py-2 sm:grid-cols-2">
            {form.moves.map((move) => <label key={move.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={moves.includes(move.id)} disabled={busy || moves.length>=moveLimit && !moves.includes(move.id)}
                onChange={(event) => setMoves((current) => event.target.checked ? [...current,move.id] : current.filter((id) => id!==move.id))} />
              {move.name}
            </label>)}
          </div>
        </details>
        <h4 className="text-sm font-semibold">6 · Riepilogo e salvataggio</h4>
        <button type="button" className={secondary} disabled={busy || previewBusy || saveIssues.length>0}
          onClick={() => void loadMegaPreview()}>{previewBusy ? 'Caricamento anteprima…' : 'Confronta la configurazione'}</button>
        {draftPreview?.error && <p role="status" className="text-xs text-amber-200">{draftPreview.error}</p>}
        {(draftPreview?.card || form.preview) && data.megaNormal ? <div className="grid gap-2 text-xs sm:grid-cols-2">
          <MegaPreviewCard title="Forma normale" profile={data.megaNormal} />
          <MegaPreviewCard title={draftPreview?.card ? "Anteprima forma Mega" : "Forma Mega salvata"} profile={(draftPreview?.card ?? form.preview)!} />
        </div> : <p className="text-xs text-slate-300">{form.profileError ?? 'Completa la configurazione per confrontare le forme.'}</p>}
        {saveIssues.length>0 && <ul className="space-y-1 text-xs text-amber-200">{saveIssues.map(issue=><li key={issue}>{issue}</li>)}</ul>}
        {data.megaSaveBlock && <p className="text-xs text-amber-200">{data.megaSaveBlock}</p>}
        <button type="button" className={primary}
          disabled={busy || Boolean(data.megaSaveBlock) || saveIssues.length>0}
          onClick={() => void act('configure_mega',{speciesId:form.id,allocation:draft,abilityId:ability,moveIds:moves})}>Salva scheda Mega</button>
      </>}
    </>}
  </section>;
}

interface ProgressionProps {
  title: string;
  trainingRevision?:string;
  trainingOnly?:boolean;
  onDismissTraining?:()=>void;
  client?:BoundCampaignClient;
  pokemonId?: number;
  trainerId?: number;
  master?: boolean;
  tutorMoves?: { id: number; name: string }[];
  initialMegaForm?: number;
  onClose?: () => void;
  onChanged?: () => void | Promise<void>;
}

export function ProgressionPanel({ title, pokemonId, trainerId, master, tutorMoves = [], initialMegaForm, onClose, onChanged, trainingOnly=false, trainingRevision, client, onDismissTraining }: ProgressionProps) {
  const requestApi=<T,>(path:string,options:Parameters<typeof apiRequest>[1]={})=>client?client.scoped<T>(path,options.method??'GET',options.body):apiRequest<T>(path,options);
  const primary = master ? silphMasterAction : silphAction;
  const secondary = master ? silphMasterAction : silphSecondary;
  const player=!master;
  const field=player?playerField:masterField.replace('w-full ', '');
  const sectionClass=player?'silph-container @container':`${silphPanel} space-y-2 p-3`;
  const endpoint = pokemonId ? `/api/progression/pokemon/${pokemonId}` : trainerId ? `/api/progression/trainer/${trainerId}` : '/api/progression/me';
  const trainingReads=useMemo(()=>new SceneSync(),[endpoint,client]);
  const [data,setData] = useState<Progression>();
  const [busy,setBusy] = useState(false);
  const [status,setStatus] = useState('');
  const [allocation,setAllocation] = useState<Traits>({ attributes:{},social:{},skills:{} });
  const [retrain,setRetrain] = useState(false);
  const [preview,setPreview] = useState(false);
  const [points,setPoints] = useState(1);
  const [happy,setHappy] = useState('');
  const [loyal,setLoyal] = useState('');
  const [forget,setForget] = useState(0);
  const [moveMode,setMoveMode] = useState<'learn'|'over'>('learn');
  const [moveId,setMoveId] = useState(0);
  const [technical,setTechnical] = useState('');
  const [evolution,setEvolution] = useState('');
  const [item,setItem] = useState(0);
  const [confirmed,setConfirmed] = useState(false);
  const [activity,setActivity] = useState('');
  const [gameDay,setGameDay] = useState(1);
  const [tpAward,setTpAward]=useState('');
  const [difficulty,setDifficulty] = useState(1);
  const [attribute,setAttribute] = useState('dex');
  const [pushFate,setPushFate]=useState(false);
  const [skill,setSkill] = useState('alert');
  const [trainerAttribute,setTrainerAttribute] = useState('dex');
  const [trainerSkill,setTrainerSkill] = useState('alert');
  const [tutor,setTutor] = useState(0);
  const [sources,setSources] = useState<PointSources>({});
  const [limits,setLimits] = useState<Record<string,number>>({});
  const request = useRef<{ key: string; id: string } | undefined>(undefined);
  const inFlight = useRef(false);
  const load = async () => {
    await trainingReads.read(()=>requestApi<{progression:Progression}>(endpoint),response=>{
    setData(response.progression);
    setTpAward(response.progression.training?.tpAward==null?'':String(response.progression.training.tpAward));
    if(response.progression.trainingRequest)setActivity(response.progression.trainingRequest.activity);
    if(response.progression.activityDay!=null)setGameDay(response.progression.activityDay);
    else if (response.progression.training?.gameDay) setGameDay(response.progression.training.gameDay);
    setHappy(String(response.progression.happiness ?? ''));
    setLoyal(String(response.progression.loyalty ?? ''));
    setLimits(response.progression.limits);
    const { allocated, baseBreakdown, values } = response.progression;
    setSources(Object.fromEntries(Object.entries(values).map(([field, entries]) => [field,
      Object.fromEntries(Object.keys(entries).map((key) => [key, {
        ...baseBreakdown[field]?.[key], rank:allocated[field as keyof ProgressionPending]?.[key] ?? 0,
      }]))])));
    },error=>{throw error;});
  };
  useEffect(() => { trainingReads.activate();void load().catch((error) => setStatus(String(error)));return()=>trainingReads.dispose(); }, [endpoint,trainingReads]);
  useEffect(()=>{if(trainingOnly&&trainingRevision&&!inFlight.current)void trainingReads.read(()=>requestApi<{progression:Progression}>(endpoint),r=>setData(old=>sameScene(old,r.progression)),e=>setStatus(String(e)));},[trainingRevision,trainingReads]);
  const act = async (action: string, body: Record<string, unknown> = {}) => {
    if (inFlight.current) return;
    inFlight.current = true;
    trainingReads.invalidate();
    setBusy(true);
    setStatus('');
    const key = JSON.stringify([endpoint,action,body]);
    if (request.current?.key !== key) request.current = {key,id:crypto.randomUUID()};
    try {
      const actionEndpoint = action==='equip_mega_device' && data?.megaTrainerId ? `/api/progression/trainer/${data.megaTrainerId}` : endpoint;
      await requestApi(actionEndpoint, {method:'POST',body:{...body,action,requestId:request.current.id}});
      if(!trainingReads.isActive())return;
      if(action==='train_roll')setPushFate(false);
      request.current = undefined;
      setAllocation({ attributes:{},social:{},skills:{} }); setPreview(false); setRetrain(false);
      await load();
      await onChanged?.();
      if (['prepare_evolution','evolve','cancel_evolution'].includes(action)) {
        setEvolution(''); setItem(0); setConfirmed(false);
      }
      setStatus(action==='train_roll'?'':evolutionHistory[action] ? `${evolutionHistory[action]} registrata.` : 'Modifica salvata.');
    } catch (error) {
      if(!trainingReads.isActive())return;
      if (error instanceof ApiError && error.status===409 && ['prepare_evolution','evolve','cancel_evolution'].includes(action)) {
        setConfirmed(false);
        await load().catch(() => undefined);
      }
      setStatus(error instanceof Error ? error.message : String(error));
    } finally { inFlight.current = false; setBusy(false); }
  };
  const skills = (pokemonId ? pokemonSkillGroups : trainerSkillGroups).flatMap((g) => g.keys);
  const selectableMoves = data?.moves?.filter((move) => (move.source === 'over_rank') === (moveMode === 'over')) ?? [];
  const selectedMove = selectableMoves.find((move) => move.id === moveId);
  const selectedTech = data?.technicalMoves?.find((choice) => `${choice.id}/${choice.moveId}` === technical);
  const selectedEvolution = data?.evolutions?.find((choice) => choice.branch === evolution)
    ?? data?.evolutions?.find((choice) => choice.ready);
  const balance = (cost: number | null | undefined) => cost == null ? 'Costo da verificare' : `${cost} TP · saldo ${data?.points ?? 0} → ${Math.max(0,(data?.points ?? 0)-cost)}`;
  const missing = (option: Option | undefined) => !option ? 'Seleziona una voce.' : option.reason ??
    (option.cost == null ? 'Costo non verificato.' : option.cost > (data?.points ?? 0) ? 'TP insufficienti.' : null);
  const hasAllocated = Object.values(data?.allocated ?? {}).some((values) => Object.values(values).some(Boolean));
  const rankReason = !data?.promotion ? 'Nessun rango successivo disponibile.' : pokemonId && !data.canRankUp
    ? 'Serve un allenatore di rango superiore.' : pokemonId && (data.points ?? 0) < (data.promotion.next.rankCost ?? 0)
      ? 'TP insufficienti.' : null;
  const known = data?.knownMoves ?? [];
  const freeMove = selectedMove?.source === 'rank_up';
  const needsForget = data?.derived.moveLimit == null || known.length >= data.derived.moveLimit;
  const previousOver = known.find((entry) => entry.learning_source === 'over_rank');
  const activeTraining = data?.training?.phase === 'pokemon' || data?.training?.phase === 'trainer';
  const configuredTest=data?.training?.phase==='trainer'?data.training.trainerTest:data?.training?.pokemonTest;
  const testsReady=Boolean(data?.training?.pokemonTest&&data.training.trainerTest);
  const training=data?.training;
  const finishedTraining=training?.phase==='complete'||training?.phase==='failed';
  const trainerPhase=training?.phase==='trainer';
  const trainingPreview=data?.trainingPreview?.phase===training?.phase?data?.trainingPreview:null;
  const trainingWP=data?.trainingWill?.[trainerPhase?'trainer':'pokemon'];
  const playerTraining=training&&(activeTraining||finishedTraining)&&<section className="silph-container space-y-3">
    <header className="flex flex-wrap items-center gap-2"><span className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-950/30"><Swords className="size-6 text-amber-300"/></span><div className="min-w-0 flex-1"><p className="font-mono text-[10px] uppercase text-amber-300">Allenamento Pokémon</p><h4 className="font-bold break-words">{training.activity}</h4></div><span className="flex items-center gap-1 font-mono text-xs text-slate-400"><Clock className="size-4"/>2 UT</span></header>
    <div className="grid grid-cols-2 gap-2 text-xs font-mono">
      <div className={'rounded-lg border p-2 '+(activeTraining&&!trainerPhase?'border-amber-400/50 bg-amber-950/20':'border-slate-800 bg-slate-900')}><span className="block text-slate-400">01 · Pokémon</span><strong className="block mt-1 text-slate-100">{trainerPhase||training.phase==='complete'?'Superata':training.phase==='failed'?'Conclusa':'Tentativo '+(training.rolls.length+1)+'/2'}</strong></div>
      <div className={'rounded-lg border p-2 '+(activeTraining&&trainerPhase?'border-amber-400/50 bg-amber-950/20':'border-slate-800 bg-slate-900')}><span className="block text-slate-400">02 · Allenatore</span><strong className="block mt-1 text-slate-100">{training.phase==='complete'?'Conclusa':trainerPhase?'In corso':training.phase==='failed'?'Non raggiunta':'In attesa'}</strong></div>
    </div>
    {activeTraining&&(!testsReady?<p className="text-sm text-amber-200">In attesa delle prove configurate dal Master.</p>:<>
      <div className="rounded-xl border border-cyan-500/30 bg-slate-900 p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><h5 className="font-bold text-sm text-cyan-200">{trainerPhase?'Prova allenatore':'Prova Pokémon'}</h5><span className="font-mono text-xs text-slate-400">{trainerPhase?'Bonus difficoltà: +'+training.difficulty+' TP':'Difficoltà '+training.difficulty+' successi'}</span></div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono"><ProgressionStat label={labels[configuredTest?.[0]??'']??'Attributo'} value={trainingPreview?.attribute??'—'}/><ProgressionStat label={configuredTest?skillLabel(configuredTest[1] as Parameters<typeof skillLabel>[0]):'Skill'} value={trainingPreview?.skill??'—'}/><ProgressionStat label="Bonus rango" value={trainingPreview?('+'+trainingPreview.rankBonus):'—'}/><ProgressionStat label="WP disponibili" value={trainingWP??'—'} color="text-amber-200"/></div>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cyan-500/40 bg-cyan-950/30 p-3"><span className="flex items-center gap-2 text-xs font-mono text-cyan-200 uppercase"><Dices className="size-5"/>Riserva dadi</span><strong className="font-mono text-2xl text-cyan-100">{trainingPreview?trainingPreview.pool+' D6':'—'}</strong></div>
        {trainerPhase&&<p className="text-xs text-slate-400">I successi dell'allenatore contribuiscono ai TP. La difficoltà della sfida è un bonus al totale, non alla riserva dadi.</p>}
        <label className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-950/20 p-2.5 text-xs"><input type="checkbox" className="mt-1 accent-amber-400" checked={pushFate} disabled={busy||trainingPreview?.pool===0||(trainingWP??0)<1&&!pushFate} onChange={event=>setPushFate(event.target.checked)}/><ShieldCheck className="size-5 shrink-0 text-amber-300"/><span><strong className="block text-amber-200">Pushing Fate</strong><span className="text-slate-300">1 WP del soggetto della prova · +1 successo protetto, non un dado aggiuntivo.</span></span></label>
        <button type="button" className={primary+' w-full'} disabled={busy||!testsReady||pushFate&&((trainingWP??0)<1||trainingPreview?.pool===0)} onClick={()=>void act('train_roll',{pushFate,phase:training.phase,attempt:training.rolls.length,attribute:configuredTest?.[0]??attribute,skill:configuredTest?.[1]??skill})}><Dices className="size-4"/>{busy?'Tiro in corso…':trainingPreview?'Tira '+trainingPreview.pool+' D6':'Tira la prova'}</button>
      </div>
    </>)}
    {finishedTraining&&<div role="status" className={'rounded-xl border p-3 space-y-3 '+(training.phase==='complete'?'border-emerald-500/40 bg-emerald-950/20':'border-rose-500/40 bg-rose-950/20')}>
      <div className="flex items-center gap-2">{training.phase==='complete'?<CheckCircle2 className="size-6 text-emerald-300"/>:<XCircle className="size-6 text-rose-300"/>}<strong className="text-sm">{training.phase==='complete'?'Allenamento completato':'Allenamento fallito'}</strong></div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2"><ProgressionStat label="TP ottenuti" value={'+'+(training.earned??0)} color="text-emerald-300"/><ProgressionStat label="Saldo TP" value={data?.points??'—'}/><ProgressionStat label="WP Pokémon" value={'+'+(training.willRecovery?.pokemon?.recovered??0)} color="text-amber-200"/><ProgressionStat label="WP allenatore" value={'+'+(training.willRecovery?.trainer?.recovered??0)} color="text-amber-200"/></div>
      {training.phase==='failed'&&<p className="text-xs text-slate-300">{training.masterDecision==='failed'?'Sessione chiusa dal Master.':'Prova Pokémon non superata.'} Nessun TP o recupero WP.</p>}
      {onDismissTraining&&<button type="button" className={secondary} disabled={busy} onClick={onDismissTraining}><Archive className="size-4"/>Archivia esito</button>}
    </div>}
    {!!training.rolls.length&&<div className="space-y-2"><h5 className="font-mono text-xs uppercase text-cyan-200">Risultati delle prove</h5>{training.rolls.map((entry,index)=>{const trainer=entry.bonus!==undefined;return <article key={index} className="rounded-lg border border-slate-800 bg-slate-950 p-2.5 space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-xs">{trainer?'Allenatore':'Pokémon · tentativo '+(index+1)}</strong><span className="font-mono text-xs text-cyan-200">{entry.successes} successi</span></div><div className="flex flex-wrap gap-1.5">{entry.dice.map((die,i)=><span key={i} className={'flex size-8 items-center justify-center rounded-lg border font-mono text-base font-bold '+(die>=4?'border-emerald-500/40 bg-emerald-950/40 text-emerald-300':'border-slate-700 bg-slate-900 text-slate-400')}>{die}</span>)}</div>{entry.willFate&&<p className="text-xs text-amber-200">Pushing Fate · −1 WP · +1 successo protetto incluso</p>}{trainer&&<p className="text-xs text-slate-400">Bonus difficoltà: +{entry.bonus} TP prima di eventuali modifiche.</p>}</article>;})}</div>}
  </section>;
  const testConfiguration=<div className="grid gap-3 sm:grid-cols-2">
    {(['pokemon','trainer'] as const).map(subject=><fieldset key={subject} className="space-y-2 border border-slate-700 rounded p-2">
      <legend className="text-xs">{subject==='pokemon'?'Prova Pokémon':'Prova allenatore'}</legend>
      <label className="block text-xs">Attributo<select aria-label={subject+' attributo'} className={field} value={subject==='pokemon'&&activeTraining?data?.training?.pokemonTest?.[0]??attribute:subject==='pokemon'?attribute:trainerAttribute} disabled={busy||subject==='pokemon'&&activeTraining&&Boolean(data?.training?.pokemonTest)} onChange={e=>(subject==='pokemon'?setAttribute:setTrainerAttribute)(e.target.value)}>
        {Object.entries(labels).filter(([key])=>subject==='pokemon'||key!=='spe').map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select></label>
      <label className="block text-xs">Skill<select aria-label={subject+' skill'} className={field} value={subject==='pokemon'&&activeTraining?data?.training?.pokemonTest?.[1]??skill:subject==='pokemon'?skill:trainerSkill} disabled={busy||subject==='pokemon'&&activeTraining&&Boolean(data?.training?.pokemonTest)} onChange={e=>(subject==='pokemon'?setSkill:setTrainerSkill)(e.target.value)}>
        {(subject==='pokemon'?pokemonSkillGroups:trainerSkillGroups).flatMap(group=>group.keys).map(key=><option key={key} value={key}>{skillLabel(key)}</option>)}
      </select></label>
    </fieldset>)}
  </div>;
  const trainingControls=master?data&&pokemonId&&<section className="silph-container space-y-3">
    {master&&<div className="space-y-2">
      <label className="block text-xs">TP assegnati (vuoto = regolamento)<input className={field} type="number" min={0} max={10000} placeholder="Automatici" disabled={busy} value={tpAward} onChange={e=>setTpAward(e.target.value)}/></label>
      <p className="text-xs">Default: difficoltà + successi dell’allenatore; dimezzati con scarsa obbedienza. Il valore personalizzato è il totale finale. Fallimento: 0 TP.</p>
      {activeTraining&&<button type="button" className={secondary} disabled={busy} onClick={()=>void act('train_configure',{tpAward:tpAward===''?null:Number(tpAward),pokemonTest:data.training?.pokemonTest??[attribute,skill],trainerTest:data.training?.trainerTest??[trainerAttribute,trainerSkill]})}>Salva TP</button>}
      {(activeTraining||data.trainingRequest)&&<button type="button" className={secondary} disabled={busy} onClick={()=>{if(window.confirm('Chiudere come fallito? Costo totale: 2 UT, senza ulteriori addebiti se già avviato. Nessun TP o recupero WP.'))void act('train_fail',{gameDay});}}>Segna fallito · 2 UT totali · 0 TP</button>}
    </div>}
    {master&&(!activeTraining||!testsReady)&&<>
      {testConfiguration}
      {activeTraining&&<button type="button" className={secondary} disabled={busy} onClick={()=>void act('train_configure',{pokemonTest:data.training?.pokemonTest??[attribute,skill],trainerTest:[trainerAttribute,trainerSkill]})}>Autorizza le prove per il giocatore</button>}
    </>}
    {!master&&activeTraining&&!testsReady&&<p className="text-sm text-amber-200">In attesa delle prove configurate dal Master.</p>}
              <h4 className="font-bold">Allena Pokémon · 2 ore di gioco</h4>
              {master&&!activeTraining && <div className="flex flex-wrap items-center gap-2">
                <input className={field} aria-label="Attività" placeholder="Attività" value={activity} onChange={(e) => setActivity(e.target.value)} />
                <label>Difficoltà <input className={`w-20 ${field}`} type="number" min={1} max={50} value={difficulty} onChange={(e) => setDifficulty(Number(e.target.value))} /></label>
                <label>Giorno di gioco <input className={`w-24 ${field}`} type="number" min={1} max={100000} value={gameDay} onChange={(e) => setGameDay(Number(e.target.value))} /></label>
                {data.disobedience === 'low' && <p className="text-sm text-amber-200">Scarsa Obbedienza · TP dimezzati</p>}
                {data.disobedience === 'high' && <p className="text-sm text-amber-200">Disobbedienza estrema · il Pokémon rifiuta l’allenamento</p>}
                <button type="button" className={secondary} disabled={busy || !activity.trim() || gameDay <= (data.training?.gameDay ?? -1) || data.disobedience === 'high'} onClick={() => void act('train_start',{activity,difficulty,gameDay,tpAward:tpAward===''?null:Number(tpAward),pokemonTest:[attribute,skill],trainerTest:[trainerAttribute,trainerSkill]})}>Avvia sessione</button>
              </div>}
              {activeTraining && <div className="flex flex-wrap items-center gap-2">
                <p>WP disponibili · {data.trainingWill?.[data.training?.phase==='trainer'?'trainer':'pokemon']??'—'}</p><p>{data.training?.activity} · Prova {data.training?.phase==='trainer' ? 'allenatore' : 'Pokémon'} · Difficoltà {data.training?.difficulty}</p>
                <select className={field} aria-label="Attributo di allenamento" disabled={!master||Boolean(configuredTest)} value={configuredTest?.[0]??attribute} onChange={(e) => setAttribute(e.target.value)}>
                  {Object.entries(labels).filter(([key]) => data.training?.phase!=='trainer' || key!=='spe').map(([key,label]) => <option key={key} value={key}>{label}</option>)}
                </select>
                <select className={field} aria-label="Skill di allenamento" disabled={!master||Boolean(configuredTest)} value={configuredTest?.[1]??skill} onChange={(e) => setSkill(e.target.value)}>
                  {(data.training?.phase==='trainer' ? trainerSkillGroups : pokemonSkillGroups).flatMap((group) => group.keys).map((key) => <option key={key} value={key}>{skillLabel(key)}</option>)}
                </select>
                {master?<p className="text-xs text-cyan-200">In attesa dei tiri del giocatore. Può usare 1 WP per aggiungere un successo protetto.</p>:<>
                <label className="flex gap-2 text-xs"><input type="checkbox" checked={pushFate} disabled={busy||(data.trainingWill?.[data.training?.phase==='trainer'?'trainer':'pokemon']??0)<1&&!pushFate} onChange={event=>setPushFate(event.target.checked)}/>Pushing Fate · 1 WP del soggetto della prova · +1 successo protetto</label>
                <button type="button" className={primary} disabled={busy||!master&&!testsReady||pushFate&&(data.trainingWill?.[data.training?.phase==='trainer'?'trainer':'pokemon']??0)<1}
                  onClick={() => void act('train_roll',{pushFate,phase:data.training?.phase,attempt:data.training?.rolls.length,attribute:configuredTest?.[0]??attribute,skill:configuredTest?.[1]??skill})}>Tira la prova</button></>}
              </div>}
              {data.training?.rolls.map((entry,index) => <p key={index} className="font-mono text-sm">Prova {index+1} · {entry.dice.join(', ')} · {entry.successes} successi {entry.bonus ? `+ ${entry.bonus} bonus` : ''}{entry.willFate?' · Pushing Fate −1 WP, +1 successo protetto':''}</p>)}
              {data.training?.willRecovery&&<p className="text-xs">Recupero WP · Pokémon {data.training!.willRecovery!.pokemon?.recovered??0} · Allenatore {data.training!.willRecovery!.trainer?.recovered??0}</p>}
              {master&&['complete','failed'].includes(data.training?.phase??'')&&<button type="button" className={secondary} disabled={busy} onClick={()=>{if(window.confirm('Rimuovere la sessione conclusa dalla vista? Storico, TP, WP e UT rimangono invariati.'))void act('train_clear');}}>Elimina sessione conclusa</button>}
              {data.training?.phase==='complete' && <p>Sessione conclusa · {data.training.earned} TP</p>}
              {data.training?.phase==='failed' && <p>Sessione conclusa dopo due tentativi.</p>}
  </section>:playerTraining;
  if(trainingOnly&&!master&&data&&!activeTraining&&!finishedTraining)return status&&status!=='Modifica salvata.'?<p role="status">{status}</p>:null;
  if(trainingOnly)return <section className="silph-container space-y-3">
    <div className="flex flex-wrap justify-between gap-2"><h3 className="silph-titolo-container">{title}</h3><DeviceHeaderButton kind="refresh" type="button" className={secondary} disabled={busy} onClick={()=>void load().catch(error=>setStatus(String(error)))}>Aggiorna allenamento</DeviceHeaderButton></div>
    {status&&<p role="alert" className="text-sm text-amber-200">{status}</p>}
    {!data&&!status&&<p>Caricamento…</p>}
    {trainingControls}
    {!!data?.history?.some(entry=>entry.action.startsWith('train_'))&&<details><summary>Storico allenamento</summary>{data.history.filter(entry=>entry.action.startsWith('train_')).map((entry,index)=><p key={index} className="text-xs">{entry.createdAt} · {entry.action} · {entry.delta} TP · WP spesi {entry.wp?.spent??0}, recuperati {entry.wp?.recovered??0}</p>)}</details>}
  </section>;
  const content = <div className={onClose ? 'min-h-0 space-y-3 overflow-y-auto p-3 sm:p-4' : 'space-y-3'}>
        {status && <p role="status" className="rounded-lg bg-slate-950 p-2 text-amber-200">{status}</p>}
        {!onClose && !data && !status && <p role="status" className="text-xs text-slate-400">Caricamento…</p>}
        {data && <>
          {data.skillCleanupRequired&&<p role="status" className="text-xs text-amber-200">Competenze storiche da riconciliare: i punti non sono stati eliminati. Il Master deve verificare la bonifica MC02 prima di redistribuirli.</p>}
          {player?<div className={pokemonId?'@container grid grid-cols-2 gap-2 font-mono @min-[36rem]:grid-cols-4':'grid gap-2'} aria-label="Riepilogo progressione">
            <ProgressionStat label="Rango" value={data.rank?.name??'Da verificare'} color="text-amber-200"/>
            {pokemonId&&<><ProgressionStat label="TP" value={data.points??'—'} color="text-cyan-200"/><ProgressionStat label="Rango allenatore" value={data.ownerRank??'—'}/><ProgressionStat label="Mosse" value={known.length+'/'+(data.derived.moveLimit??'—')}/></>}
          </div>:<div className="flex flex-wrap gap-4 rounded-xl border border-cyan-500/30 bg-cyan-950/30 p-3 font-mono text-sm">
            <span>Rango <strong>{data.rank?.name ?? 'Da verificare'}</strong></span>
            {pokemonId && <><span>TP <strong>{data.points}</strong></span><span>Rango allenatore <strong>{data.ownerRank ?? '—'}</strong></span>
              <span>Mosse <strong>{known.length}/{data.derived.moveLimit ?? '—'}</strong></span></>}
          </div>}
          <MegaProgression master={master} key={endpoint} data={data} busy={busy} act={act} initialForm={initialMegaForm} endpoint={endpoint} />
          {pokemonId && <div className={player?"silph-container":undefined}>{player&&<ProgressionTitle label="Felicità e Affiatamento" kind="bonds"/>}<p className={player?"text-amber-400 font-bold text-xs":"text-sm text-slate-300"}>Felicità {data.happiness ?? '—'}/5 · Affiatamento {data.loyalty ?? '—'}/5 · Disobbedienza {{
            none:'nessuna',low:'bassa',high:'alta',
          }[data.disobedience ?? 'none']}{data.disobedience == null ? ' (rango da verificare)' : ''} · Battle Bond in verifica</p></div>}
          {(!pokemonId && master || pokemonId) && <section className={sectionClass}>
            {player?<ProgressionTitle label="Salita di rango" kind="rank"/>:<h3 className="font-bold text-cyan-200">Salita di rango</h3>}
            {data.promotion && <>
              <p>{data.promotion.current} → {data.promotion.next.name} · {Object.entries(buckets).map(([key,label]) =>
                `${label} +${data.promotion!.gains[key as keyof ProgressionPending]}`).join(' · ')}</p>
              <p className="text-sm text-slate-400">Skill max {data.promotion.next.skillCap} · Bersagli max {data.promotion.next.targets}
                {['Master','Champion'].includes(data.promotion.next.name) && ' · +2 dadi Skill e +3 PS, WP, Iniziativa e difese'}
                {data.promotion.next.name === 'Champion' && ' · +2 ai limiti degli attributi'}</p>
              {pokemonId && <p>{balance(data.promotion.next.rankCost)}</p>}
            </>}
            <button type="button" disabled={busy || Boolean(rankReason)} className={primary}
              onClick={() => { if (window.confirm(`Confermi la salita a ${data.promotion?.next.name}?`)) void act(pokemonId ? 'rank_up' : 'trainer_promote',{fromRank:data.rank?.name}); }}>Salita di rango</button>
            {rankReason && <p className="text-sm text-slate-400">{rankReason}</p>}
          </section>}
          {!pokemonId && master && <details className={`${silphPanel} p-3`}>
            <summary className="cursor-pointer font-bold">Limiti degli attributi dalla scheda</summary>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {Object.keys(data.values.attributes).map((key) => <NumberStepper key={key} label={`${labels[key]} max`} min={data.rank?.name === 'Champion' ? 3 : 1}
                disabled={busy} value={limits[key] ?? null} onChange={(value) => setLimits({ ...limits, [key]: value ?? 0 })} />)}
            </div>
            <button type="button" className={`${secondary} mt-3`} disabled={busy}
              onClick={() => void act('limits', {limits: Object.fromEntries(Object.entries(limits).filter(([, value]) => value > 0)
                .map(([key, value]) => [key, value - (data.rank?.name === 'Champion' ? 2 : 0)]))})}>Salva limiti</button>
          </details>}
          {master && <details className={`${silphPanel} space-y-2 p-3`}>
            <summary className="cursor-pointer font-bold">Origine dei punti già assegnati</summary>
            <p className="text-sm text-slate-400">Usa la scheda originale per distinguere rango, età e bonus Master. Il valore residuo della voce resta base iniziale.</p>
            {Object.entries(buckets).map(([bucket,label]) => <div key={bucket} className="space-y-1">
              <h4 className="font-bold text-cyan-200">{label}</h4>
              {Object.entries(data.values[bucket as keyof ProgressionPending]).map(([key,value]) => {
                const parts = sources[bucket]?.[key] ?? {};
                const initial = value - (parts.rank ?? 0) - (parts.age ?? 0) - (parts.master ?? 0);
                return <div key={key} className="flex flex-wrap gap-2 border-b border-slate-800 pb-1 text-xs">
                  <span className="min-w-28">{labels[key] ?? key} · base {initial}</span>
                  {([['rank','Rango'],['age','Età'],['master','Master']] as const).map(([source,name]) => <label key={source}>{name}
                    <input type="number" className={`ml-1 w-14 ${field}`} min={0} max={value} value={parts[source] ?? 0}
                      onChange={(e) => setSources({...sources,[bucket]:{...sources[bucket],[key]:{...parts,[source]:Number(e.target.value)}}})} /></label>)}
                </div>;
              })}
            </div>)}
            <button type="button" className={secondary} disabled={busy || !data.rank} onClick={() => {
              if (window.confirm('Registrare la provenienza verificata dei punti?')) void act('document_traits',{sources});
            }}>Registra provenienza</button>
          </details>}
          <section className={sectionClass}>
            {player?<><ProgressionTitle label="Punti da distribuire" kind="primary"/><div className="grid grid-cols-1 gap-2 sm:grid-cols-3 font-mono">
            {Object.entries(buckets).map(([key,label])=><ProgressionStat key={key} label={label} value={data.pending[key as keyof ProgressionPending]} color={key==='attributes'?'text-cyan-200':key==='social'?'text-amber-200':'text-emerald-200'}/>)}</div>
            {!Object.values(data.pending).some(Boolean)&&!retrain&&<p className="text-[10px] text-slate-400 font-mono">Nessun punto da distribuire.</p>}</>:<><h3 className="font-bold text-cyan-200">Punti da distribuire</h3><p>{Object.entries(buckets).map(([key,label]) => `${label} ${data.pending[key as keyof ProgressionPending]}`).join(' · ')}</p></>}
            {pokemonId && <button type="button" className={secondary} disabled={busy || !data.rank || !hasAllocated || (data.points ?? 0)<(data.rank?.retrainCost ?? 0)}
              onClick={() => { setRetrain(!retrain); setPreview(false); setAllocation({attributes:{},social:{},skills:{}}); }}>
              {retrain ? 'Annulla Re-Training' : `Re-Training · ${balance(data.rank?.retrainCost)}`}
            </button>}
            {pokemonId && !hasAllocated && <p className="text-sm text-slate-400">Il Re-Training richiede punti di rango tracciati.</p>}
            {(retrain || Object.values(data.pending).some(Boolean)) && <>
              {Object.entries(buckets).map(([name,label]) => {
                const bucket = name as keyof ProgressionPending;
                const max = data.pending[bucket] + (retrain ? Object.values(data.allocated[bucket] ?? {}).reduce((sum,n) => sum+n,0) : 0);
                if (!max) return null;
                const keys = bucket === 'skills' ? skills : bucket === 'social' ? ['tough','cool','beauty','cute','clever'] : Object.keys(data.values.attributes);
                const spent = Object.values(allocation[bucket]).reduce((sum,n) => sum+n,0);
                const renderKey=(key:string,palette?:{card:string;title:string;value:string})=>{
                    const start = (data.values[bucket][key] ?? 0) - (retrain ? data.allocated[bucket]?.[key] ?? 0 : 0);
                    const cap = bucket === 'attributes' ? data.limits[key] : bucket === 'skills' ? data.rank?.skillCap : undefined;
                    const added = allocation[bucket][key] ?? 0;
                    const limit = Math.max(0, Math.min(max - spent + added, cap == null ? max : cap - start));
                    const fieldLabel = labels[key] ?? (skills.includes(key as typeof skills[number]) ? skillLabel(key as typeof skills[number]) : key);
                    return <div key={key} className={!player?"min-w-0 rounded-xl border border-slate-800 bg-slate-900 p-2":bucket==="skills"?"grid min-w-0 grid-cols-1 items-start gap-1 rounded p-1.5 text-left @min-[24rem]:grid-cols-[minmax(0,1fr)_minmax(8rem,auto)]":bucket==="social"?"min-w-0 p-2 rounded-lg bg-slate-900 border border-slate-800/80 text-center font-mono":"min-w-0 p-2.5 rounded-lg bg-slate-900 border border-slate-800/80 text-center font-mono"}>
                      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-1 font-mono text-xs">
                        <span className="break-words text-slate-300">{fieldLabel}</span>
                        <span className={player?(palette?.value??(bucket==="social"?"text-amber-200":"text-cyan-200"))+" font-bold":"text-cyan-200"}>{added ? `${start} → ${start + added}` : start}{cap != null && ` / ${cap}`}</span>
                      </div>
                      {player&&bucket!=='skills'&&<div className="flex flex-wrap justify-center gap-0.5 mt-1.5 mb-2" aria-label={start+' punti correnti, '+added+' in bozza'}>
                        {Array.from({length:Math.min(50,Math.max(0,start))},(_,i)=><span key={'base'+i} className={'w-1.5 h-1.5 rounded-full '+(bucket==='social'?'bg-amber-400':'bg-cyan-400')}/>)}
                        {Array.from({length:Math.min(50,Math.max(0,added))},(_,i)=><span key={'draft'+i} className="w-1.5 h-1.5 rounded-full bg-emerald-300"/>)}
                      </div>}
                      <NumberStepper master={Boolean(master)} hideLabel label={`Punti per ${fieldLabel}`} value={added} min={0} max={limit}
                        disabled={busy || preview || (bucket === 'attributes' && cap == null)}
                        onChange={(value) => setAllocation({ ...allocation, [bucket]: { ...allocation[bucket], [key]: Math.trunc(value ?? 0) } })} />
                    </div>;
                  };
                if(!player)return <fieldset key={name} className={`${silphPanel} p-3`}><legend className="px-2 font-mono text-sm text-cyan-200">{label} · {max-spent} da assegnare</legend><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{keys.map(key=>renderKey(key))}</div></fieldset>;
                return <fieldset key={name} className="min-w-0 space-y-2 @container"><legend className="sr-only">{label}</legend>
                  <ProgressionTitle label={label+' · '+(max-spent)+' da assegnare'} kind={bucket==='skills'?'skills':bucket==='social'?'social':'primary'}/>
                  {bucket==='skills'?<div className="grid grid-cols-1 gap-3 text-xs font-mono @min-[38rem]:grid-cols-2 @min-[60rem]:grid-cols-3">{(pokemonId?pokemonSkillGroups:trainerSkillGroups).filter(g=>g.keys.some(k=>keys.includes(k))).map(g=>{const palette=progressionSkillPalette[g.category];return <div key={g.category} className={`@container min-w-0 rounded-xl border bg-slate-950 p-2 ${palette.card}`}><h4 className={`font-bold uppercase border-b border-slate-800 pb-1 ${palette.title}`}>{g.label}</h4>{g.keys.filter(k=>keys.includes(k)).map(k=>renderKey(k,palette))}</div>;})}</div>:<div className={bucket==='social'?'grid grid-cols-2 gap-1.5 font-mono @min-[32rem]:grid-cols-3 @min-[50rem]:grid-cols-5':pokemonId?'grid grid-cols-2 gap-2 font-mono @min-[30rem]:grid-cols-3':'grid grid-cols-2 gap-2 font-mono @min-[40rem]:grid-cols-4'}>{keys.map(key=>renderKey(key))}</div>}
                </fieldset>;
              })}
              {retrain && !preview ? <button type="button" className={secondary} onClick={() => setPreview(true)}>Anteprima Re-Training</button> :
                <button type="button" disabled={busy || !Object.values(allocation).some((values) => Object.values(values).some(Boolean))}
                  className={primary} onClick={() => void act(retrain ? 'retrain' : 'allocate',{allocation})}>{retrain ? 'Conferma Re-Training' : 'Assegna punti'}</button>}
            </>}
          </section>
          {pokemonId && <>
            <section className={sectionClass}>
              {player?<ProgressionTitle label="Apprendimento e Over-Ranking" kind="moves"/>:<h3 className="font-bold text-cyan-200">Apprendimento e Over-Ranking</h3>}
              <div className="flex flex-wrap gap-1" aria-label="Mosse conosciute">
                {known.map((entry) => <span key={entry.id} className="rounded-lg border border-emerald-500/30 bg-emerald-950/40 px-2 py-1 text-xs text-emerald-200">
                  {entry.move_name}{entry.learning_source === 'over_rank' && ' · Over-Ranking'}</span>)}
                {!known.length && <p className="text-sm text-slate-400">Nessuna mossa conosciuta</p>}
              </div>
              {data.freeMoveRank != null && <p className="text-sm text-cyan-200">{data.pending.attributes > 0
                ? 'Distribuisci i punti attributo del nuovo rango prima di scegliere le mosse gratuite.'
                : needsForget ? 'Limite raggiunto. Una sostituzione usa i costi in TP previsti.'
                : `Rank Up · ${(data.derived.moveLimit ?? 0) - known.length} posti disponibili per mosse gratuite.`}</p>}
              <select className={field} aria-label="Modalità di apprendimento" value={moveMode} onChange={(e) => { setMoveMode(e.target.value as typeof moveMode); setMoveId(0); }}>
                <option value="learn">Impara mossa</option><option value="over">Over-Ranking</option>
              </select>
              <select className={field} aria-label="Mossa apprendibile" value={moveId} onChange={(e) => setMoveId(Number(e.target.value))}>
                <option value={0}>Seleziona mossa</option>
                {(['Apprendibili', 'Bloccate'] as const).map((group) => <optgroup key={group} label={group}>
                  {selectableMoves.filter((entry) => Boolean(missing(entry)) === (group === 'Bloccate')).map((entry) =>
                    <option key={entry.id} value={entry.id}>{entry.name} · {entry.rank ?? 'Rango non documentato'} · {entry.cost == null ? '— TP' : `${entry.cost} TP`}</option>)}
                </optgroup>)}
              </select>
              <select className={field} aria-label="Mossa da dimenticare" value={forget} onChange={(e) => setForget(Number(e.target.value))}>
                <option value={0}>Mossa da dimenticare</option>{known.map((entry) => <option key={entry.id} value={entry.id}>{entry.move_name}</option>)}
              </select>
              {moveMode==='over' && previousOver && <p className="text-sm">Sostituisce {previousOver.move_name}.</p>}
              {data.freeMoveRank != null && <button type="button" className={secondary} disabled={busy}
                onClick={() => { if (window.confirm('Terminare l’apprendimento gratuito di questo Rank Up?')) void act('finish_rank_up'); }}>Chiudi apprendimento del rango</button>}
              {selectedMove && <p className={`rounded-lg border px-2 py-1 text-sm ${missing(selectedMove) ? 'border-amber-500/30 text-amber-200' : 'border-cyan-500/30 text-cyan-200'}`}>
                {missing(selectedMove) ? 'Bloccata' : 'Apprendibile'} · {selectedMove.rank ?? 'Rango non documentato'} · {balance(selectedMove.cost)}
                {missing(selectedMove) && ` · ${missing(selectedMove)}`}
              </p>}
              <button type="button" className={primary} disabled={busy || Boolean(missing(selectedMove)) || needsForget && !forget && !(moveMode==='over' && previousOver)}
                onClick={() => void act('learn',{moveId,forgetMoveId:freeMove ? 0 : forget,expectedCost:selectedMove?.cost})}>{moveMode==='over' ? 'Conferma Over-Ranking' : 'Impara mossa'}</button>
              {needsForget && !forget && !(moveMode==='over' && previousOver) && <p className="text-sm text-slate-400">Al limite delle mosse occorre liberare un posto.</p>}
              {Boolean(data.technicalMoves?.length) && <div className="flex flex-wrap gap-2">
                <select className={field} aria-label="MT o TR" value={technical} onChange={(e) => setTechnical(e.target.value)}>
                  <option value="">MT o TR compatibile</option>{data.technicalMoves?.map((entry) => <option key={`${entry.id}/${entry.moveId}`} value={`${entry.id}/${entry.moveId}`}>{entry.type} · {entry.itemName} · {entry.name}</option>)}
                </select>
                <button type="button" className={secondary} disabled={busy || !selectedTech || (data.points ?? 0)<5 || needsForget && !forget}
                  onClick={() => void act('technical',{moveId:selectedTech?.moveId,inventoryId:selectedTech?.id,forgetMoveId:forget})}>Usa strumento · {balance(5)}</button>
              </div>}
              {master && tutorMoves.length>0 && <div className="flex gap-2">
                <select className={field} aria-label="Mossa Move Tutor" value={tutor} onChange={(e) => setTutor(Number(e.target.value))}>
                  <option value={0}>Move Tutor</option>{tutorMoves.map((move) => <option key={move.id} value={move.id}>{move.name}</option>)}
                </select>
                <button type="button" className={secondary} disabled={busy || !tutor || needsForget && !forget} onClick={() => void act('tutor',{moveId:tutor,forgetMoveId:forget})}>Autorizza mossa</button>
              </div>}
            </section>
            <section className={sectionClass}>
              {player?<ProgressionTitle label="Evoluzione" kind="evolution"/>:<h3 className="font-bold text-cyan-200">Evoluzione</h3>}
              {data.evolutions?.length ? <select className={field} aria-label="Ramo evolutivo" value={selectedEvolution?.branch ?? ''}
                onChange={(e) => {setEvolution(e.target.value);setItem(0);setConfirmed(false);}}>
                <option value="">Seleziona evoluzione</option>{data.evolutions.map((entry) => <option key={entry.branch} value={entry.branch}>
                  {entry.name}{entry.form && entry.form!==entry.name ? ` · ${entry.form}` : ''}
                  {data.evolutions?.some((other) => other.id===entry.id && other.branch!==entry.branch) ? ` · ${entry.conditions}` : ''}
                </option>)}
              </select> : <p className="text-slate-400">Nessuna evoluzione verificata nel catalogo.</p>}
              {data.readyEvolution != null && <div className="flex flex-wrap items-center gap-2 text-sm">
                <span>Richiesta in attesa del Master</span>
                <button type="button" className={secondary} disabled={busy} onClick={() => void act('cancel_evolution')}>
                  {master ? 'Rifiuta richiesta' : 'Ritira richiesta'}
                </button>
              </div>}
              {selectedEvolution && (() => {
                const option = selectedEvolution;
                const change = { branch:option.branch,previewToken:option.previewToken };
                const reason = option.costPaid ? option.reason : missing(option);
                return <>
                  <EvolutionChanges preview={option.preview} />
                  <p className="text-sm">{option.costPaid ? 'TP già registrati' : balance(option.cost)}</p>
                  {option.checks.length>0 && <p className="text-sm text-slate-300">{option.checks.join(' · ')}</p>}
                  {option.itemMode && <p className="text-sm text-slate-300">{new Set(option.items.map((entry) => entry.consume)).size>1
                    ? 'L’uso dipende dallo strumento selezionato.'
                    : option.consumeItem ? 'Consuma 1 unità dello strumento alla conferma.' : 'Conserva lo strumento dopo la conferma.'}</p>}
                  {option.requiresMaster && <p className="text-sm text-amber-200">Da verificare al tavolo · {option.masterChecks.join(' · ')}</p>}
                  {reason && <p className="text-sm text-amber-200">{reason}</p>}
                  {!option.ready && <button type="button" className={secondary} disabled={busy || Boolean(reason) || data.readyEvolution != null}
                    onClick={() => void act('prepare_evolution',change)}>Richiedi evoluzione</button>}
                  {option.ready && master && <div className="flex flex-wrap items-center gap-2">
                    {option.items.length>0 && <select className={field} aria-label="Strumento evolutivo" value={item} onChange={(e) => setItem(Number(e.target.value))}>
                      <option value={0}>Seleziona strumento</option>{option.items.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}{entry.consume ? ' · monouso' : ''}</option>)}
                    </select>}
                    {option.requiresMaster && <label className="text-sm">
                      <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> Condizioni al tavolo verificate
                    </label>}
                    <button type="button" className={primary}
                      disabled={busy || Boolean(reason) || option.requiresMaster && !confirmed || option.items.length>0 && !option.items.some((entry) => entry.id===item)}
                      onClick={() => void act('evolve',{...change,inventoryId:item,conditionsConfirmed:confirmed})}>Autorizza evoluzione</button>
                  </div>}
                </>;
              })()}
            </section>
            {master && <section className="space-y-3 rounded-xl border border-slate-800 p-3">
              <h3 className="font-bold text-rose-200">Operazioni Master</h3>
              <div className="flex flex-wrap items-center gap-2">
                <label>Variazione TP <input type="number" className={`w-20 ${field}`} value={points} onChange={(e) => setPoints(Number(e.target.value))} /></label>
                <button type="button" className={secondary} disabled={busy || !points} onClick={() => void act('award',{points})}>Registra TP</button>
                {([['Felicità',happy,setHappy],['Lealtà',loyal,setLoyal]] as const).map(([label,value,set]) => <label key={label}>{label} <input type="number" min={0} max={5} className={`w-20 ${field}`} value={value} onChange={(e) => set(e.target.value)} /></label>)}
                <button type="button" className={secondary} disabled={busy || happy==='' || loyal===''} onClick={() => void act('bonds',{happiness:Number(happy),loyalty:Number(loyal)})}>Salva legami</button>
              </div>
            </section>}
            {!master&&trainingControls}
            {Boolean(data.history?.length) && <details className={player?"silph-container":`${silphPanel} p-3`}>
              <summary className={player?"cursor-pointer font-mono text-xs font-bold uppercase text-cyan-300":"cursor-pointer"}>Storico TP</summary>
              {data.history?.map((entry,index) => <p key={index} className="py-1 text-sm">{entry.createdAt} · {evolutionHistory[entry.action] ?? entry.action} · {entry.delta} TP · saldo {entry.balance}</p>)}
            </details>}
          </>}
        </>}
  </div>;

  if (!onClose) return <section className="silph-container">
    <div className="silph-titolo-container">
      <h3 className="flex items-center gap-2 font-mono text-xs font-bold uppercase text-cyan-300">
        <TrendingUp className="h-4 w-4" />{title}
      </h3>
    </div>
    {content}
  </section>;

  return <div className={`${silphOverlay} z-[65]`}>
    <section role="dialog" aria-modal="true" aria-label={title} className={`${silphDialogSurface} flex max-h-[92dvh] w-full max-w-4xl flex-col`}
      onKeyDown={(event) => { if (event.key === 'Escape' && !busy) { event.stopPropagation(); onClose(); } }}>
      <SilphDialogHeader master={master} icon={TrendingUp} title={title} busy={busy} onClose={onClose} />
      {content}
    </section>
  </div>;
}

type TechnicalRule = { speciesId: number; itemId: number; moveId: number; type: 'MT' | 'TR' };
const emptyRule: TechnicalRule = { speciesId:0,itemId:0,moveId:0,type:'MT' };

export function ProgressionRulesPanel() {
  const [rules,setRules]=useState({damageMode:'standard',actionLimit:5,autoRoll:false,autoPass:false});
  const [loaded,setLoaded]=useState(false);
  const [mode,setMode] = useState('tabletop');
  const [status,setStatus] = useState('');
  const [busy,setBusy] = useState(true);
  const [catalog,setCatalog] = useState<Awaited<ReturnType<typeof fetchMasterBootstrapFromCloudDb>>>();
  const [technical,setTechnical] = useState<TechnicalRule[]>([]);
  const [draft,setDraft] = useState<TechnicalRule>(emptyRule);
  useEffect(() => {
    Promise.all([apiRequest<{defenseMode:string;combatRules:typeof rules;technicalMoves:TechnicalRule[]}>('/api/progression/rules'),fetchMasterBootstrapFromCloudDb().catch(()=>undefined)])
      .then(([data,bootstrap]) => {setLoaded(true);setRules(data.combatRules??rules);setMode(data.defenseMode??'tabletop');setTechnical(Array.isArray(data.technicalMoves)?data.technicalMoves:[]);if(bootstrap)setCatalog(bootstrap);})
      .catch((error) => setStatus(String(error))).finally(() => setBusy(false));
  }, []);
  const species = catalog?.encyclopedias?.species ?? [];
  const moves = catalog?.encyclopedias?.moves as Array<{dbId?:number;name:string}> | undefined;
  const items = catalog?.encyclopedias?.items as Array<{dbId?:number;name:string;category?:string}> | undefined;
  const options = {
    speciesId: species.map((entry) => ({id:entry.id,name:entry.catalogName ?? entry.name})),
    itemId: (items ?? []).filter((entry) => entry.dbId).map((entry) => ({id:entry.dbId!,name:entry.name})),
    moveId: (moves ?? []).filter((entry) => entry.dbId).map((entry) => ({id:entry.dbId!,name:entry.name})),
  };
  const describe = (rule: TechnicalRule) => [rule.type,...(['speciesId','itemId','moveId'] as const).map((key) =>
    options[key].find((entry) => entry.id===rule[key])?.name ?? 'Voce assente')].join(' · ');
  return <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
    <fieldset disabled={busy||!loaded} className="grid gap-3 md:grid-cols-2">
      <section className={silphPanel+' space-y-3 p-3'}>
        <h3 className="silph-titolo-container">Regole alternative</h3>
    <label className="block">Difese della campagna <select className={field} value={mode} onChange={(e) => setMode(e.target.value)}>
      <option value="tabletop">Tabletop · entrambe da Vitalità</option><option value="separate">Separata · Difesa speciale da Intuizione</option>
      <option value="separate_hp_limit">Separata · PS Pokémon dall’attributo col limite più alto</option>
    </select></label>
        <label className="block">Modalità danno<select className={field} value={rules.damageMode} onChange={e=>setRules({...rules,damageMode:e.target.value})}>
          <option value="standard">Standard</option><option value="average">Danni Medi</option><option value="maximum">Danni Massimi</option><option value="lucky">Danno Lucky</option>
        </select></label>
        <p className="text-xs text-slate-400">{rules.damageMode==='lucky' ? 'Potenza fissa + successi del tiro − Difesa o Difesa Speciale. STAB e critico aggiungono 1 dado ciascuno. Debolezze e resistenze modificano il totale di 1 o 2 PS. Minimo 0 PS. Le formule speciali restano invariate.' : 'Senza tiro, i Danni Medi assegnano metà dei dadi finali come successi, arrotondando per eccesso. Con Danni Massimi ogni dado è un successo.'}</p>
        <label className="block">Limite Azioni per Round<select className={field} value={rules.actionLimit} onChange={e=>setRules({...rules,actionLimit:Number(e.target.value)})}>
          {[1,2,3,4,5].map(n=><option key={n} value={n}>{n} {n===1?'azione':'azioni'}{n===5?' (standard)':''}</option>)}
        </select></label>
      </section>
      <section className={silphPanel+' space-y-3 p-3'}>
        <h3 className="silph-titolo-container">Automazioni</h3>
        <label className="flex items-center gap-2"><input type="checkbox" checked={rules.autoRoll} onChange={e=>setRules({...rules,autoRoll:e.target.checked})}/>Tiri Automatici</label>
        <p className="text-xs text-slate-400">Il server esegue i tiri e risolve le reazioni scelte, le mosse ad area, i bersagli multipli e la fine round. Le decisioni restano ai partecipanti e al Master.</p>
        <label className="flex items-center gap-2"><input type="checkbox" checked={rules.autoPass} onChange={e=>setRules({...rules,autoPass:e.target.checked})}/>Passaggio Automatico delle Azioni</label>
        <p className="text-xs text-slate-400">Salta chi non può agire e consente di rinunciare alle azioni residue del round.</p>
        <p className="text-xs text-cyan-300">Le nuove opzioni si applicano agli incontri avviati dopo il salvataggio.</p>
      </section>
    </fieldset>
    <details className={`${silphPanel} p-3`}>
      <summary className="cursor-pointer">Compatibilità MT e DT (TR) verificata dal Master</summary>
      <div className="mt-2 flex flex-wrap gap-2">
        <select className={field} aria-label="Supporto" value={draft.type} onChange={(e) => setDraft({...draft,type:e.target.value as TechnicalRule['type']})}>
          <option>MT</option><option value="TR">DT (TR)</option>
        </select>
        {([['speciesId','Specie'],['itemId','Strumento'],['moveId','Mossa']] as const).map(([key,label]) => <select key={key} className={field}
          aria-label={label} value={draft[key]} onChange={(e) => setDraft({...draft,[key]:Number(e.target.value)})}>
          <option value={0}>{label}</option>{options[key].map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>)}
        <button type="button" className={silphMasterAction} disabled={!draft.speciesId || !draft.moveId || !draft.itemId ||
          technical.some((rule) => rule.speciesId===draft.speciesId && rule.moveId===draft.moveId && rule.itemId===draft.itemId)}
          onClick={() => {setTechnical([...technical,draft]);setDraft(emptyRule);}}>Aggiungi compatibilità</button>
      </div>
      {technical.map((rule,index) => <p key={index} className="mt-2 text-sm">{describe(rule)} <button type="button" className={silphMasterAction}
        onClick={() => setTechnical(technical.filter((_,i) => i!==index))}>Rimuovi</button></p>)}
    </details>
    <button type="button" className={silphMasterAction} disabled={busy||!loaded} onClick={async () => {
      setBusy(true);
      try { await apiRequest('/api/progression/rules',{method:'PUT',body:{combatRules:rules,defenseMode:mode,technicalMoves:technical}});setStatus('Regole salvate.'); }
      catch (error) {setStatus(String(error));} finally {setBusy(false);}
    }}>Salva regole</button>
    {status && <p role="status">{status}</p>}
  </div>;
}
