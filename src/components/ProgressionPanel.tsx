import { useEffect, useRef, useState } from 'react';
import { Dices, X } from 'lucide-react';
import { apiRequest } from '../services/apiClient';
import { fetchMasterBootstrapFromCloudDb } from '../services/cloudDbClient';
import { pokemonSkillGroups, skillLabel, trainerSkillGroups } from '../data/pokeroleSkills';
import { silphPrimary, silphSurface } from './silphTheme';

import type { DerivedStats, ProgressionPending } from '../types/pokelar';

type PointSources = Record<string, Record<string, {rank?: number; age?: number; master?: number}>>;
type Traits = Record<keyof ProgressionPending, Record<string, number>>;
type Rank = ProgressionPending & { name: string; skillCap: number; targets: number; rankCost: number | null; retrainCost: number };
type Option = { id: number; name: string; cost: number | null; reason: string | null };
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
  freeMoveRank?: number | null;
  ownerRank?: string | null;
  canRankUp?: boolean;
  happiness?: number | null;
  loyalty?: number | null;
  disobedience?: 'none' | 'low' | 'high' | null;
  knownMoves?: Array<{ id: number; move_name: string; learning_source?: string }>;
  moves?: Array<Option & { rank: string; source: string }>;
  technicalMoves?: Array<Option & { moveId: number; itemName: string; type: 'MT' | 'TR' }>;
  evolutions?: Array<Option & { items: { id: number; name: string }[]; requiresMaster: boolean; conditions: string }>;
  readyEvolution?: number | null;
  history?: Array<{ action: string; delta: number; balance: number; createdAt: string }>;
  training?: { phase: string; activity: string; difficulty: number; earned?: number; rolls: Array<{ dice: number[]; successes: number; bonus?: number }> };
};

const labels: Record<string, string> = {
  str: 'Forza', dex: 'Destrezza', vit: 'Vitalità', spe: 'Speciale', ins: 'Intuizione',
  tough: 'Grinta', cool: 'Classe', beauty: 'Bellezza', cute: 'Grazia', clever: 'Acume',
};
const buckets = { attributes: 'Attributi', social: 'Sociali', skills: 'Skill' } as const;
const field = 'rounded-lg border border-slate-700 bg-slate-950 p-2 text-sm text-slate-100';
const secondary = 'rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm hover:border-rose-500 disabled:cursor-not-allowed disabled:opacity-50';

export function DerivedStatsPanel({ stats, rolls = false }: { stats?: DerivedStats; rolls?: boolean }) {
  const [result, setResult] = useState('');
  const [opposed, setOpposed] = useState('');
  const [ownMove, setOwnMove] = useState<'physical' | 'special'>('physical');
  if (!stats) return null;
  const roll = (label: string, value: number, initiative = false) => {
    const dice = new Uint32Array(initiative ? 1 : value);
    const faces = Array.from(crypto.getRandomValues(dice), (number) => number % 6 + 1);
    const successes = faces.filter((face) => face >= 4).length;
    setResult(initiative ? `${label} · ${faces[0]} + ${value} = ${faces[0] + value}` :
      `${label} · ${faces.join(', ')} · ${successes} successi${opposed === '' ? '' : ` contro ${opposed} avversari`}`);
  };
  const statsToShow = [
    ['Difesa', stats.defense], ['Difesa speciale', stats.specialDefense], ['PS massimi', stats.maxHp],
    ['Volontà massima', stats.maxWill], ['Bersagli massimi', stats.targetLimit],
    ['Evasione', stats.evasion], ['Contrasto fisico', stats.physicalClash], ['Contrasto speciale', stats.specialClash],
    ['Iniziativa base', stats.initiative],
  ] as const;
  return <section className="space-y-2 rounded-2xl border border-slate-800 bg-slate-950 p-3">
    <h4 className="font-mono font-bold text-cyan-200">Valori derivati</h4>
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {statsToShow.filter(([,value]) => value != null).map(([label,value]) =>
        <div key={label} className="flex justify-between gap-1 rounded-lg bg-slate-900 p-2 text-xs"><dt>{label}</dt><dd className="font-mono text-cyan-200">{value}</dd></div>)}
    </dl>
    {rolls && <div className="flex flex-wrap items-end gap-2">
      <label className="text-xs">Successi avversari<input type="number" min={0} value={opposed} className={`ml-2 w-16 ${field}`} onChange={(e) => setOpposed(e.target.value)} /></label>
      <label className="text-xs">Categoria della propria mossa<select className={`ml-2 ${field}`} value={ownMove} onChange={(e) => setOwnMove(e.target.value as typeof ownMove)}><option value="physical">Fisica</option><option value="special">Speciale</option></select></label>
      {([['Evasione',stats.evasion], ['Contrasto fisico',ownMove === 'physical' ? stats.physicalClash : null],
        ['Contrasto speciale',ownMove === 'special' ? stats.specialClash : null], ['Iniziativa',stats.initiative]] as const).map(([label,value]) =>
        <button type="button" key={label} className={secondary} disabled={value == null || (label !== 'Iniziativa' && value < 1)}
          onClick={() => roll(label,value!,label === 'Iniziativa')}><Dices size={15} className="mr-1 inline" />{label}{label === 'Iniziativa' && value != null ? ` · 1d6 + ${value}` : ''}</button>)}
      {result && <p className="w-full font-mono text-sm text-cyan-200" role="status">{result}</p>}
    </div>}
  </section>;
}

interface ProgressionProps {
  title: string;
  pokemonId?: number;
  trainerId?: number;
  master?: boolean;
  tutorMoves?: { id: number; name: string }[];
  onClose: () => void;
  onChanged?: () => void | Promise<void>;
}

export function ProgressionPanel({ title, pokemonId, trainerId, master, tutorMoves = [], onClose, onChanged }: ProgressionProps) {
  const endpoint = pokemonId ? `/api/progression/pokemon/${pokemonId}` : trainerId ? `/api/progression/trainer/${trainerId}` : '/api/progression/me';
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
  const [evolution,setEvolution] = useState(0);
  const [item,setItem] = useState(0);
  const [confirmed,setConfirmed] = useState(false);
  const [activity,setActivity] = useState('');
  const [difficulty,setDifficulty] = useState(1);
  const [attribute,setAttribute] = useState('dex');
  const [skill,setSkill] = useState('alert');
  const [tutor,setTutor] = useState(0);
  const [sources,setSources] = useState<PointSources>({});
  const [limits,setLimits] = useState<Record<string,number>>({});
  const request = useRef<{ key: string; id: string } | undefined>(undefined);
  const inFlight = useRef(false);
  const load = async () => {
    const response = await apiRequest<{progression:Progression}>(endpoint);
    setData(response.progression);
    setHappy(String(response.progression.happiness ?? ''));
    setLoyal(String(response.progression.loyalty ?? ''));
    setLimits(response.progression.limits);
    const { allocated, baseBreakdown, values } = response.progression;
    setSources(Object.fromEntries(Object.entries(values).map(([field, entries]) => [field,
      Object.fromEntries(Object.keys(entries).map((key) => [key, {
        ...baseBreakdown[field]?.[key], rank:allocated[field as keyof ProgressionPending]?.[key] ?? 0,
      }]))])));
  };
  useEffect(() => { void load().catch((error) => setStatus(String(error))); }, [endpoint]);
  const act = async (action: string, body: Record<string, unknown> = {}) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setStatus('');
    const key = JSON.stringify([endpoint,action,body]);
    if (request.current?.key !== key) request.current = {key,id:crypto.randomUUID()};
    try {
      await apiRequest(endpoint, {method:'POST',body:{...body,action,requestId:request.current.id}});
      request.current = undefined;
      setAllocation({ attributes:{},social:{},skills:{} }); setPreview(false); setRetrain(false);
      await load();
      await onChanged?.();
      setStatus('Modifica salvata.');
    } catch (error) {
      setStatus(String(error));
    } finally { inFlight.current = false; setBusy(false); }
  };
  const skills = (pokemonId ? pokemonSkillGroups : trainerSkillGroups).flatMap((g) => g.keys);
  const selectableMoves = data?.moves?.filter((move) => (move.source === 'over_rank') === (moveMode === 'over')) ?? [];
  const selectedMove = selectableMoves.find((move) => move.id === moveId);
  const selectedTech = data?.technicalMoves?.find((choice) => `${choice.id}/${choice.moveId}` === technical);
  const selectedEvolution = data?.evolutions?.find((choice) => choice.id === evolution);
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
  return <div className="fixed inset-0 z-[65] grid place-items-center bg-black/80 p-3">
    <section role="dialog" aria-modal="true" aria-label={title} className={`${silphSurface} max-h-[92dvh] w-full max-w-4xl overflow-y-auto`}>
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-800 bg-slate-950 p-4">
        <h2 className="font-display text-lg font-bold">{title}</h2><button type="button" aria-label="Chiudi" onClick={onClose}><X /></button>
      </header>
      <div className="space-y-4 p-4">
        {status && <p role="status" className="rounded-lg bg-slate-950 p-2 text-amber-200">{status}</p>}
        {data && <>
          <div className="flex flex-wrap gap-4 rounded-xl border border-rose-500/30 bg-rose-950/20 p-3 font-mono">
            <span>Rango <strong>{data.rank?.name ?? 'Da verificare'}</strong></span>
            {pokemonId && <><span>TP <strong>{data.points}</strong></span><span>Rango allenatore <strong>{data.ownerRank ?? '—'}</strong></span>
              <span>Mosse <strong>{known.length}/{data.derived.moveLimit ?? '—'}</strong></span></>}
          </div>
          {pokemonId && <p className="text-sm text-slate-300">Felicità {data.happiness ?? '—'}/5 · Lealtà {data.loyalty ?? '—'}/5 · Disobbedienza {{
            none:'nessuna',low:'bassa',high:'alta',
          }[data.disobedience ?? 'none']}{data.disobedience == null ? ' (rango da verificare)' : ''} · Battle Bond in verifica</p>}
          <DerivedStatsPanel stats={data.derived} />
          {(!pokemonId && master || pokemonId) && <section className="space-y-2 rounded-xl border border-slate-800 p-3">
            <h3 className="font-bold text-cyan-200">Salita di rango</h3>
            {data.promotion && <>
              <p>{data.promotion.current} → {data.promotion.next.name} · {Object.entries(buckets).map(([key,label]) =>
                `${label} +${data.promotion!.gains[key as keyof ProgressionPending]}`).join(' · ')}</p>
              <p className="text-sm text-slate-400">Skill max {data.promotion.next.skillCap} · Bersagli max {data.promotion.next.targets}
                {['Master','Champion'].includes(data.promotion.next.name) && ' · +2 dadi Skill e +3 PS, WP, Iniziativa e difese'}
                {data.promotion.next.name === 'Champion' && ' · +2 ai limiti degli attributi'}</p>
              {pokemonId && <p>{balance(data.promotion.next.rankCost)}</p>}
            </>}
            <button type="button" disabled={busy || Boolean(rankReason)} className={silphPrimary}
              onClick={() => { if (window.confirm(`Confermi la salita a ${data.promotion?.next.name}?`)) void act(pokemonId ? 'rank_up' : 'trainer_promote',{fromRank:data.rank?.name}); }}>Salita di rango</button>
            {rankReason && <p className="text-sm text-slate-400">{rankReason}</p>}
          </section>}
          {!pokemonId && master && <details className="rounded-xl border border-slate-800 p-3">
            <summary className="cursor-pointer font-bold">Limiti degli attributi dalla scheda</summary>
            <div className="mt-2 flex flex-wrap gap-2">
              {Object.keys(data.values.attributes).map((key) => <label key={key}>{labels[key]} <input type="number" min={1} className={`w-20 ${field}`}
                value={limits[key] || ''} onChange={(event) => setLimits({...limits,[key]:Number(event.target.value)})} /></label>)}
              <button type="button" className={secondary} disabled={busy} onClick={() => void act('limits',{limits:Object.fromEntries(Object.entries(limits).filter(([,value]) => value>0).map(([key,value]) => [key,value-(data.rank?.name==='Champion' ? 2 : 0)]))})}>Salva limiti</button>
            </div>
          </details>}
          {master && <details className="space-y-2 rounded-xl border border-slate-800 p-3">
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
          <section className="space-y-2 rounded-xl border border-slate-800 p-3">
            <h3 className="font-bold text-cyan-200">Punti da distribuire</h3>
            <p>{Object.entries(buckets).map(([key,label]) => `${label} ${data.pending[key as keyof ProgressionPending]}`).join(' · ')}</p>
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
                return <fieldset key={name} className="rounded-xl border border-slate-800 p-3">
                  <legend className="px-1 text-sm">{label} · residui {max-spent}</legend>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{keys.map((key) => {
                    const start = (data.values[bucket][key] ?? 0) - (retrain ? data.allocated[bucket]?.[key] ?? 0 : 0);
                    const cap = bucket === 'attributes' ? data.limits[key] : bucket === 'skills' ? data.rank?.skillCap : undefined;
                    return <label key={key} className="text-xs">
                      {labels[key] ?? (skills.includes(key as typeof skills[number]) ? skillLabel(key as typeof skills[number]) : key)} · {start} → {start+(allocation[bucket][key] ?? 0)}{cap != null && ` / ${cap}`}
                      <input className={`${field} block w-full`} type="number" min={0} max={cap == null ? max : Math.max(0,cap-start)} disabled={preview || bucket==='attributes' && cap==null}
                        value={allocation[bucket][key] ?? 0} onChange={(event) => setAllocation({...allocation,[bucket]:{...allocation[bucket],[key]:Number(event.target.value)}})} />
                    </label>;
                  })}</div>
                </fieldset>;
              })}
              {retrain && !preview ? <button type="button" className={secondary} onClick={() => setPreview(true)}>Anteprima Re-Training</button> :
                <button type="button" disabled={busy || !Object.values(allocation).some((values) => Object.values(values).some(Boolean))}
                  className={silphPrimary} onClick={() => void act(retrain ? 'retrain' : 'allocate',{allocation})}>{retrain ? 'Conferma Re-Training' : 'Assegna punti'}</button>}
            </>}
          </section>
          {pokemonId && <>
            <section className="space-y-2 rounded-xl border border-slate-800 p-3">
              <h3 className="font-bold text-cyan-200">Apprendimento e Over-Ranking</h3>
              <p className="text-sm text-slate-300">{known.map((entry) => entry.move_name + (entry.learning_source==='over_rank' ? ' (Over-Ranking)' : '')).join(', ') || 'Nessuna mossa conosciuta'}</p>
              <select className={field} aria-label="Modalità di apprendimento" value={moveMode} onChange={(e) => { setMoveMode(e.target.value as typeof moveMode); setMoveId(0); }}>
                <option value="learn">Impara mossa</option><option value="over">Over-Ranking</option>
              </select>
              <select className={field} aria-label="Mossa apprendibile" value={moveId} onChange={(e) => setMoveId(Number(e.target.value))}>
                <option value={0}>Seleziona mossa</option>
                {selectableMoves.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} · {entry.rank} · {entry.cost ?? '—'} TP</option>)}
              </select>
              <select className={field} aria-label="Mossa da dimenticare" value={forget} onChange={(e) => setForget(Number(e.target.value))}>
                <option value={0}>Mossa da dimenticare</option>{known.map((entry) => <option key={entry.id} value={entry.id}>{entry.move_name}</option>)}
              </select>
              {moveMode==='over' && previousOver && <p className="text-sm">Sostituisce {previousOver.move_name}.</p>}
              {data.freeMoveRank != null && <button type="button" className={secondary} disabled={busy}
                onClick={() => { if (window.confirm('Terminare l’apprendimento gratuito di questo Rank Up?')) void act('finish_rank_up'); }}>Chiudi apprendimento del rango</button>}
              <p className="text-sm text-slate-400">{balance(selectedMove?.cost)}{missing(selectedMove) && ` · ${missing(selectedMove)}`}</p>
              <button type="button" className={silphPrimary} disabled={busy || Boolean(missing(selectedMove)) || needsForget && !forget && !(moveMode==='over' && previousOver)}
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
            <section className="space-y-2 rounded-xl border border-slate-800 p-3">
              <h3 className="font-bold text-cyan-200">Evoluzione</h3>
              {data.evolutions?.length ? <select className={field} aria-label="Evoluzione disponibile" value={evolution || data.readyEvolution || 0}
                onChange={(e) => {setEvolution(Number(e.target.value));setItem(0);setConfirmed(false);}}>
                <option value={0}>Seleziona evoluzione</option>{data.evolutions.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
              </select> : <p className="text-slate-400">Nessuna evoluzione verificata nel catalogo.</p>}
              {(selectedEvolution ?? data.evolutions?.find((entry) => entry.id===data.readyEvolution)) && (() => {
                const option = (selectedEvolution ?? data.evolutions?.find((entry) => entry.id===data.readyEvolution))!;
                const ready = data.readyEvolution === option.id;
                return <>
                  <p className="text-sm">{option.conditions} · {ready ? 'Pronto per l’autorizzazione Master' : balance(option.cost)} {option.reason}</p>
                  {!ready && <button type="button" className={secondary} disabled={busy || Boolean(missing(option)) || Boolean(data.readyEvolution)}
                    onClick={() => void act('prepare_evolution',{speciesId:option.id})}>Prepara evoluzione</button>}
                  {ready && master && <>
                    {option.items.length>0 && <select className={field} aria-label="Strumento evolutivo" value={item} onChange={(e) => setItem(Number(e.target.value))}>
                      <option value={0}>Seleziona strumento</option>{option.items.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                    </select>}
                    <label className="ml-2 text-sm"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> Condizioni narrative verificate</label>
                    <button type="button" className={silphPrimary} disabled={busy || !confirmed || option.items.length>0 && !item || Boolean(option.reason)}
                      onClick={() => void act('evolve',{speciesId:option.id,inventoryId:item,conditionsConfirmed:true})}>Autorizza evoluzione</button>
                  </>}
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
              <h4 className="font-bold">Allena Pokémon · 2 ore di gioco</h4>
              {!activeTraining && <div className="flex flex-wrap items-center gap-2">
                <input className={field} aria-label="Attività" placeholder="Attività" value={activity} onChange={(e) => setActivity(e.target.value)} />
                <label>Difficoltà <input className={`w-20 ${field}`} type="number" min={1} max={50} value={difficulty} onChange={(e) => setDifficulty(Number(e.target.value))} /></label>
                {data.disobedience!=='none' && <label><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> Disobbedienza risolta</label>}
                <button type="button" className={secondary} disabled={busy || !activity.trim()} onClick={() => void act('train_start',{activity,difficulty,conditionsConfirmed:confirmed})}>Avvia sessione</button>
              </div>}
              {activeTraining && <div className="flex flex-wrap items-center gap-2">
                <p>{data.training?.activity} · Prova {data.training?.phase==='trainer' ? 'allenatore' : 'Pokémon'} · Difficoltà {data.training?.difficulty}</p>
                <select className={field} aria-label="Attributo di allenamento" value={attribute} onChange={(e) => setAttribute(e.target.value)}>
                  {Object.entries(labels).slice(0,5).filter(([key]) => data.training?.phase!=='trainer' || key!=='spe').map(([key,label]) => <option key={key} value={key}>{label}</option>)}
                </select>
                <select className={field} aria-label="Skill di allenamento" value={skill} onChange={(e) => setSkill(e.target.value)}>
                  {(data.training?.phase==='trainer' ? trainerSkillGroups : pokemonSkillGroups).flatMap((group) => group.keys).map((key) => <option key={key} value={key}>{skillLabel(key)}</option>)}
                </select>
                <button type="button" className={silphPrimary} disabled={busy}
                  onClick={() => void act('train_roll',{phase:data.training?.phase,attempt:data.training?.rolls.length,attribute,skill})}>Tira la prova</button>
              </div>}
              {data.training?.rolls.map((entry,index) => <p key={index} className="font-mono text-sm">Prova {index+1} · {entry.dice.join(', ')} · {entry.successes} successi {entry.bonus ? `+ ${entry.bonus} bonus` : ''}</p>)}
              {data.training?.phase==='complete' && <p>Sessione conclusa · {data.training.earned} TP</p>}
              {data.training?.phase==='failed' && <p>Sessione conclusa dopo due tentativi.</p>}
            </section>}
            {Boolean(data.history?.length) && <details className="rounded-xl border border-slate-800 p-3">
              <summary className="cursor-pointer">Storico TP</summary>
              {data.history?.map((entry,index) => <p key={index} className="py-1 text-sm">{entry.createdAt} · {entry.action} · {entry.delta} TP · saldo {entry.balance}</p>)}
            </details>}
          </>}
        </>}
      </div>
    </section>
  </div>;
}

type TechnicalRule = { speciesId: number; itemId: number; moveId: number; type: 'MT' | 'TR' };
const emptyRule: TechnicalRule = { speciesId:0,itemId:0,moveId:0,type:'MT' };

export function ProgressionRulesPanel() {
  const [mode,setMode] = useState('tabletop');
  const [status,setStatus] = useState('');
  const [busy,setBusy] = useState(true);
  const [catalog,setCatalog] = useState<Awaited<ReturnType<typeof fetchMasterBootstrapFromCloudDb>>>();
  const [technical,setTechnical] = useState<TechnicalRule[]>([]);
  const [draft,setDraft] = useState<TechnicalRule>(emptyRule);
  useEffect(() => {
    Promise.all([apiRequest<{defenseMode:string;technicalMoves:TechnicalRule[]}>('/api/progression/rules'),fetchMasterBootstrapFromCloudDb()])
      .then(([data,bootstrap]) => {setMode(data.defenseMode);setTechnical(data.technicalMoves);setCatalog(bootstrap);})
      .catch((error) => setStatus(String(error))).finally(() => setBusy(false));
  }, []);
  const species = catalog?.encyclopedias.species ?? [];
  const moves = catalog?.encyclopedias.moves as Array<{dbId?:number;name:string}> | undefined;
  const items = catalog?.encyclopedias.items as Array<{dbId?:number;name:string;category?:string}> | undefined;
  const options = {
    speciesId: species.map((entry) => ({id:entry.id,name:entry.catalogName ?? entry.name})),
    itemId: (items ?? []).filter((entry) => entry.dbId).map((entry) => ({id:entry.dbId!,name:entry.name})),
    moveId: (moves ?? []).filter((entry) => entry.dbId).map((entry) => ({id:entry.dbId!,name:entry.name})),
  };
  const describe = (rule: TechnicalRule) => [rule.type,...(['speciesId','itemId','moveId'] as const).map((key) =>
    options[key].find((entry) => entry.id===rule[key])?.name ?? 'Voce assente')].join(' · ');
  return <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
    <label className="block">Difese della campagna <select className={field} value={mode} onChange={(e) => setMode(e.target.value)}>
      <option value="tabletop">Tabletop · entrambe da Vitalità</option><option value="separate">Separata · Difesa speciale da Intuizione</option>
    </select></label>
    <details className="rounded-xl border border-slate-800 p-3">
      <summary className="cursor-pointer">Compatibilità MT e TR verificata dal Master</summary>
      <div className="mt-2 flex flex-wrap gap-2">
        <select className={field} aria-label="Supporto" value={draft.type} onChange={(e) => setDraft({...draft,type:e.target.value as TechnicalRule['type']})}>
          <option>MT</option><option>TR</option>
        </select>
        {([['speciesId','Specie'],['itemId','Strumento'],['moveId','Mossa']] as const).map(([key,label]) => <select key={key} className={field}
          aria-label={label} value={draft[key]} onChange={(e) => setDraft({...draft,[key]:Number(e.target.value)})}>
          <option value={0}>{label}</option>{options[key].map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>)}
        <button type="button" className={secondary} disabled={!draft.speciesId || !draft.moveId || !draft.itemId ||
          technical.some((rule) => rule.speciesId===draft.speciesId && rule.moveId===draft.moveId && rule.itemId===draft.itemId)}
          onClick={() => {setTechnical([...technical,draft]);setDraft(emptyRule);}}>Aggiungi compatibilità</button>
      </div>
      {technical.map((rule,index) => <p key={index} className="mt-2 text-sm">{describe(rule)} <button type="button" className={secondary}
        onClick={() => setTechnical(technical.filter((_,i) => i!==index))}>Rimuovi</button></p>)}
    </details>
    <button type="button" className={silphPrimary} disabled={busy} onClick={async () => {
      setBusy(true);
      try { await apiRequest('/api/progression/rules',{method:'PUT',body:{defenseMode:mode,technicalMoves:technical}});setStatus('Regole salvate.'); }
      catch (error) {setStatus(String(error));} finally {setBusy(false);}
    }}>Salva regole</button>
    {status && <p role="status">{status}</p>}
  </div>;
}
