import {hasCampaignPush,subscribePoll} from '../../services/visiblePoll';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type DragEvent } from 'react';
import {
  Music2,
  Volume2,
  VolumeX,
  Play,
  Pause,
  Square,
  SkipBack,
  SkipForward,
  RadioTower,
  CloudRain,
  Zap,
  SlidersHorizontal,
  Users,
  Headphones,
  FolderOpen,
  FolderPlus,
  Pencil,
  Upload,
  Star,
  Trash2,
  ArrowUp,
  ArrowDown,
  Plus,
  ListMusic,
  Grid2X2,
  Disc3,
  Bell,
  DoorOpen,
  Radio,
  Footprints,
  Power,
  Repeat,
  Shuffle,
  Swords,
  MapPin,
  X,
} from 'lucide-react';
import { relinkAudioTrack } from '../../services/relinkAudioTrack';
import type { BoundCampaignClient } from '../../services/campaignSession';
import { silphAction, silphCompactAction as btn, silphSecondary } from '../silphTheme';
import { masterField as field } from '../MasterRecordFields';
import {
  AudioDesk,
  channels,
  normalize,
  type Channel,
  type State,
  type Snapshot,
  type Routing,
  type Track,
  type List,
  type Pad,
  type Row,
  type Scene,
  type Rule,
} from './engine';

const names = { music: 'Musica', ambient: 'Ambiente', fx: 'Effetti', master: 'Generale' };
const icons = { music: Music2, ambient: CloudRain, fx: Zap };
const colors = {
  music: 'text-cyan-300 accent-cyan-400',
  ambient: 'text-emerald-300 accent-emerald-400',
  fx: 'text-amber-300 accent-amber-400',
  master: 'text-cyan-200 accent-cyan-400',
};
const categories = [
  'Ambientale',
  'Esplorazione',
  'Combattimento',
  'Boss',
  'Tensione',
  'Horror',
  'Emotiva',
  'Città',
  'Natura',
  'Macchinari',
  'Effetti sonori',
];
// A master-only cue follows this console across refreshes, never another Master.
const device = (() => {
  const id = crypto.getRandomValues(new Uint32Array(4)).join('-');
  try {
    const key = 'silph.audio.console';
    const current = sessionStorage.getItem(key) || id;
    sessionStorage.setItem(key, current);
    return current;
  } catch {
    return id;
  }
})();
const initial: Routing = { target: 'all', ids: [] };
const menu = (active: boolean) => 'silph-tasto-menu ' + (active ? 'silph-tasto-menu-attivo' : '');
const duration = (ms: number) => Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0');
type Model = {
  data: Snapshot;
  save: (edit: (state: State) => void, reportError?: boolean) => Promise<boolean>;
  client: BoundCampaignClient;
  desk: AudioDesk;
  busy: boolean;
  error: string;
  warn: (s: string) => void;
  clock: () => number;
  route: Routing;
  routeTo: (v: Routing) => void;
  enabled: boolean;
  enable: () => void;
  toggleMonitor: () => void;
  personal: number;
  volume: (n: number) => void;
};
const Context = createContext<Model | null>(null);
const useAudio = () => useContext(Context)!;
export function AudioProvider({
  children,
  client,
  readOnly = false,
}: {
  children: ReactNode;
  client?: BoundCampaignClient;
  readOnly?: boolean;
}) {
  const [data, set] = useState<Snapshot>(),
    [busy, lock] = useState(false),
    [error, warn] = useState(''),
    [route, routeTo] = useState(initial);
  const [enabled, on] = useState(false),
    [personal, personalSet] = useState(80);
  const ref = useRef<Snapshot | undefined>(undefined),
    seq = useRef(0),
    delta = useRef(0),
    saving = useRef(false);
  const desk = useRef<AudioDesk | undefined>(undefined);
  const clock = () => Math.round(Date.now() + delta.current);
  function accept(raw: Snapshot, t: number) {
    const next = normalize(raw);
    warn((previous) => (previous.startsWith('Sincronizzazione audio') ? '' : previous));
    for (const ch of channels) {
      const cue = next.state.channels[ch];
      if (cue?.target === 'master' && cue.device !== device) delete next.play[ch];
    }
    delta.current = raw.now - Date.now() + (performance.now() - t) / 2;
    ref.current = next;
    // The audio engine needs every clock sample. Only the mixer displays elapsed time.
    set(old => old && !old.people && !next.people && old.ready === next.ready ? old : next);
    desk.current?.update(next, t + (performance.now() - t) / 2);
  }
  useEffect(() => {
    if (!client) return;
    const clearPlayError = (message: string) => warn((previous) => (previous === message ? '' : previous));
    const engine = new AudioDesk(client, warn, clearPlayError);
    desk.current = engine;
    let live = true;
    async function poll() {
      if (!live) return;
      const id = seq.current,
        t = performance.now();

      try {
        if (!saving.current) {
          const previous = ref.current;
          const query = previous?.people ? '?knownRevision=' + previous.revision : '';
          const result = await client!.scoped<Snapshot & { sameConfig?: boolean }>('/api/audio/state' + query);
          if (live && seq.current === id) {
            if (previous && result.sameConfig && result.revision === previous.revision) result.state = previous.state;
            accept(result, t);
          }
        }
      } catch {
        if (live && seq.current === id) {
          engine.silence();
          warn('Sincronizzazione audio interrotta. Nuovo tentativo in corso.');
        }
      }
    }
    const subscription = subscribePoll(poll, () => {
      if (ref.current?.ready === false) return 30000;
      if (engine.active) {
        if (!hasCampaignPush()) return 1100;
        const remaining = Object.values(ref.current?.play ?? {}).filter(p => !p.paused && !p.loop)
          .map(p => p.duration - p.offset);
        return Math.max(250, Math.min(30000, ...remaining));
      }
      return ref.current?.ready && !ref.current.people ? Infinity : 12000;
    }, () => engine.active, 0, 'audio');
    engine.refresh = subscription.refresh;
    return () => {
      live = false;
      seq.current++;
      subscription.stop();
      engine.dispose();
    };
  }, [client]);
  const enable = () => {
    warn('');
    if (!enabled) {
      desk.current?.silence();
      desk.current?.refresh?.();
    }
    desk.current?.setVolume(personal / 100);
    desk.current?.unlock();
    on(true);
  };
  const volume = (n: number) => {
    personalSet(n);
    desk.current?.setVolume(n / 100);
  };
  async function save(edit: (s: State) => void, reportError = false) {
    const old = ref.current;
    if (!client || !old?.ready || readOnly || saving.current) return false;
    const state = structuredClone(old.state);
    edit(state);
    const id = ++seq.current,
      t = performance.now();
    saving.current = true;
    lock(true);
    warn('');
    try {
      const next = await client.scoped<Snapshot>('/api/audio/save', 'POST', { revision: old.revision, state });
      if (id === seq.current) accept(next, t);
      return true;
    } catch (e) {
      if (reportError) throw e;
      warn(String(e));
      return false;
    } finally {
      lock(false);
      saving.current = false;
    }
  }
  return (
    <Context.Provider
      value={
        data?.ready && client && desk.current
          ? {
              data,
              desk: desk.current,
              client,
              busy: busy || readOnly,
              error,
              warn,
              save,
              clock,
              route,
              routeTo,
              enabled,
              enable,
              toggleMonitor: () => {
                if (!enabled) return enable();
                desk.current?.muteMonitor();
                on(false);
              },
              personal,
              volume,
            }
          : null
      }
    >
      {children}
    </Context.Provider>
  );
}

function Range({ name, value, change }: { name: string; value: number; change: (n: number) => void }) {
  const [local, set] = useState(value);
  useEffect(() => set(value), [value]);
  return (
    <label className="flex items-center gap-2 text-xs">
      <span className="min-w-16 truncate">{name}</span>
      <input
        type="range"
        className="h-1.5 min-w-12 flex-1"
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        value={local}
        onChange={(e) => set(+e.target.value)}
        onPointerUp={(e) => change(+e.currentTarget.value)}
        onKeyUp={(e) => change(+e.currentTarget.value)}
      />
      <span className="w-9 text-right font-mono">{local}%</span>
    </label>
  );
}
export function PersonalAudio() {
  const a = useContext(Context),
    [open, toggle] = useState(false);
  if (!a) return null;
  return (
    <>
      <button
        className="silph-tasto-pokelar"
        title="Audio campagna"
        aria-label="Audio campagna"
        onClick={() => {
          toggle(!open);
          // Opening the mixer must respect the Master's monitor switch.
          if (!open && !a.data.people) a.enable();
        }}
      >
        <Music2 size={16} />
      </button>
      {open && (
        <div className="silph-container fixed right-2 top-16 z-[110] w-72 space-y-3 text-xs">
          <div className="silph-titolo-container flex justify-between">
            Audio campagna
            <button onClick={() => toggle(false)} aria-label="Chiudi">
              <X size={15} />
            </button>
          </div>
          <Range name="Volume" value={a.personal} change={a.volume} />
          <button
            className={btn}
            onClick={() => {
              if (a.enabled && a.personal) {
                a.volume(0);
              } else {
                a.enable();
                if (!a.personal) a.volume(80);
              }
            }}
          >
            {a.enabled && a.personal ? 'Silenzia campagna' : 'Riattiva audio'}
          </button>
          {a.error}
        </div>
      )}
    </>
  );
}
function Section({ title, icon: Icon, children }: { title: string; icon: typeof Music2; children: ReactNode }) {
  return (
    <section className="silph-container min-w-0 space-y-3">
      <h4 className="silph-titolo-container">
        <span className="flex items-center gap-2 font-mono font-semibold uppercase tracking-wide text-cyan-300">
          <Icon size={16} />
          {title}
        </span>
      </h4>
      {children}
    </section>
  );
}
function Source({
  value,
  change,
  label = 'Traccia o playlist',
  files = false,
}: {
  value: string;
  change: (v: string) => void;
  label?: string;
  files?: boolean;
}) {
  const { state: { tracks, lists }, missingTracks } = useAudio().data;
  return (
    <label className="block min-w-0 text-xs text-slate-300">
      {label}
      <select className={field} value={value} onChange={(e) => change(e.target.value)}>
        <option value="">Nessuna</option>
        {!files &&
          Object.entries(lists).map(([k, l]) => (
            <option key={k} value={k}>
              ♫ {l.name}
            </option>
          ))}
        {Object.entries(tracks).map(([k, l]) => (
          <option key={k} value={k} disabled={missingTracks?.includes(k)}>
            {l.name}{missingTracks?.includes(k) ? ' · file mancante' : ''}
          </option>
        ))}
      </select>
    </label>
  );
}
function Choice({
  rows,
  value,
  change,
  label,
}: {
  rows: Row[];
  value?: number;
  change: (id: number) => void;
  label: string;
}) {
  return (
    <select className={field} aria-label={label} value={value || ''} onChange={(e) => change(+e.target.value)}>
      <option value="">Seleziona {label}</option>
      {rows.map((r) => (
        <option key={r.id} value={r.id}>
          {r.name}{' '}
          {r.status
            ? '· ' +
              ({ draft: 'Preparato', active: 'In corso', paused: 'In pausa', ended: 'Concluso' }[r.status] || r.status)
            : ''}
        </option>
      ))}
    </select>
  );
}
function start(a: Model, ch: Channel, source: string, opts?: { volume: number; loop: boolean }) {
  const r = a.route;
  if (!source) return;
  if (
    (r.target === 'pg' && !r.ids.length) ||
    (r.target === 'place' && !r.place) ||
    (r.target === 'battle' && !r.battle)
  )
    return a.warn('Seleziona i destinatari.');
  void a.save((s) => {
    s.channels[ch] = {
      ...r,
      device,
      source,
      seed: a.clock(),
      start: a.clock(),
      ...(opts ? { loop: opts.loop, volume: opts.volume } : {}),
    };
  });
}
function Transport({ ch, source }: { ch: Channel; source: string }) {
  const a = useAudio(),
    p = a.data.play[ch],
    cue = a.data.state.channels[ch];
  function press(action: string) {
    if (action === 'play' && (!p?.paused || cue?.source !== source)) return start(a, ch, source);
    void a.save((s) => {
      const c = s.channels[ch];
      if (!c) return;
      if (action === 'stop') {
        delete s.channels[ch];
        return;
      }
      if (action === 'pause') {
        c.paused = Math.max(0, a.clock() - c.start);
        return;
      }
      let at = c.paused || 0;
      if (action === 'prev' || action === 'next') {
        const list = s.lists[c.source];
        if (list && p) at = (action === 'prev' ? p.previous : p.next) % p.total;
        else {
          const ids = Object.keys(s.tracks);
          if (ids.length)
            c.source = ids[(ids.indexOf(c.source) + (action === 'prev' ? -1 : 1) + ids.length) % ids.length];
          at = 0;
        }
      }
      c.start = a.clock() - at;
      delete c.paused;
    });
  }
  return (
    <div className="grid grid-cols-5 gap-1">
      {(
        [
          ['prev', 'Precedente', SkipBack, !cue],
          ['play', 'Riproduci', Play, !source],
          ['pause', 'Pausa', Pause, !p || p.paused],
          ['stop', 'Stop', Square, !cue],
          ['next', 'Successiva', SkipForward, !cue],
        ] as const
      ).map(([id, title, Icon, disabled]) => (
        <button
          type="button"
          className={(id === 'play' ? btn : silphSecondary) + ' h-8 w-full min-w-0 justify-center px-0!'}
          title={title}
          aria-label={title}
          key={id}
          disabled={disabled || a.busy}
          onClick={() => press(id)}
        >
          <Icon size={14} />
        </button>
      ))}
    </div>
  );
}
function Fader({ ch }: { ch: Channel | 'master' }) {
  const a = useAudio();
  return (
    <div className={colors[ch]}>
      <Range
        name={names[ch]}
        value={a.data.state.mix[ch]}
        change={(n) =>
          void a.save((s) => {
            s.mix[ch] = n;
          })
        }
      />
    </div>
  );
}
function Title({ ch }: { ch: Channel }) {
  const {
      data: { state, play },
    } = useAudio(),
    p = play[ch];
  return <strong className="block truncate text-sm">{p ? state.tracks[p.id]?.name : 'Nessuna traccia'}</strong>;
}
export function QuickMusic({ open }: { open: () => void }) {
  const [shown, set] = useState(false),
    a = useContext(Context);
  return (
    <>
      <button
        title="Regia audio"
        aria-label="Regia audio"
        className={menu(shown)}
        onClick={() => {
          if (!a) return open();
          set(!shown);
        }}
      >
        <Music2 size={16} />
      </button>
      {shown && a && (
        <>
          <div className="fixed inset-0 z-[110]" onClick={() => set(false)} />
          <div className="silph-container fixed right-3 top-14 z-[111] w-80 max-w-[94vw] space-y-3 text-xs normal-case shadow-xl">
            <Title ch="music" />
            <Transport
              ch="music"
              source={a.data.state.channels.music?.source || Object.keys(a.data.state.tracks)[0] || ''}
            />
            <Fader ch="master" />
            {channels.map((ch) => (
              <Fader key={ch} ch={ch} />
            ))}
            <button
              className={btn}
              onClick={() => {
                set(false);
                open();
              }}
            >
              Regia → Musica
            </button>
          </div>
        </>
      )}
    </>
  );
}
function Strip({ ch }: { ch: Channel }) {
  const a = useAudio(),
    p = a.data.play[ch],
    cue = a.data.state.channels[ch],
    Icon = icons[ch];
  const [draft, set] = useState<string>();
  const source = draft ?? cue?.source ?? '';
  return (
    <div className="min-w-0 space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
      <h5 className={'flex items-center gap-2 font-mono text-xs uppercase ' + colors[ch]}>
        <Icon size={16} />
        {names[ch]}
        <span className="ml-auto text-[10px]">{p ? (p.paused ? 'PAUSA' : 'IN ONDA') : 'STOP'}</span>
      </h5>
      <Title ch={ch} />
      <div className={colors[ch]}>
        <div className="h-1 overflow-hidden rounded bg-slate-700">
          <div className="h-full bg-current" style={{ width: p ? (100 * p.offset) / p.duration + '%' : 0 }} />
        </div>
        <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-400">
          <span>{duration(p?.offset || 0)}</span>
          {duration(p?.duration || 0)}
        </div>
      </div>
      <Source value={source} change={set} />
      <Transport ch={ch} source={source} />
      <Fader ch={ch} />
      {cue && <p className="text-[11px] text-slate-400">{routeName(a, cue)}</p>}
    </div>
  );
}
function routeName(a: Model, r: Routing) {
  return r.target === 'pg'
    ? a.data.people
        .filter((p) => r.ids.includes(+p.id))
        .map((p) => p.name)
        .join(', ')
    : r.target === 'place'
      ? a.data.locations.find((l) => +l.id === r.place)?.name
      : r.target === 'battle'
        ? a.data.encounters.find((b) => +b.id === r.battle)?.name
        : r.target === 'master'
          ? 'Solo Master'
          : 'Tutti i PG';
}
function Audience() {
  const a = useAudio(),
    r = a.route,
    set = (next: Partial<Routing>) => a.routeTo({ ...r, ...next });
  return (
    <Section title="Destinatari" icon={Users}>
      <div className="flex flex-wrap gap-1">
        {Object.entries({
          all: 'Tutti i PG',
          pg: 'Selezione',
          place: 'Luogo',
          battle: 'Combattimento',
          master: 'Solo Master',
        }).map(([v, label]) => (
          <button className={menu(r.target === v)} key={v} onClick={() => set({ target: v })}>
            {label}
          </button>
        ))}
      </div>
      {r.target === 'place' && (
        <Choice rows={a.data.locations} value={r.place} label="luogo" change={(place) => set({ place })} />
      )}
      {r.target === 'battle' && (
        <Choice rows={a.data.encounters} value={r.battle} label="combattimento" change={(battle) => set({ battle })} />
      )}
      {r.target === 'pg' && (
        <div className="flex flex-wrap gap-1">
          {a.data.people.map((p) => (
            <button
              className={menu(r.ids.includes(+p.id))}
              key={p.id}
              onClick={() =>
                set({ ids: r.ids.includes(+p.id) ? r.ids.filter((id) => id !== +p.id) : [...r.ids, +p.id] })
              }
            >
              {p.name}
            </button>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-400">La selezione vale per i prossimi avvii, inclusa la soundboard.</p>
    </Section>
  );
}
function Fades({
  v,
  change,
}: {
  v: Pick<List, 'loop' | 'fadeIn' | 'fadeOut'>;
  change: (patch: Partial<Pick<List, 'loop' | 'fadeIn' | 'fadeOut'>>) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3 text-xs">
      {(['fadeIn', 'fadeOut'] as const).map((k) => (
        <label key={k} className="w-24">
          {k === 'fadeIn' ? 'Entrata (s)' : 'Uscita (s)'}
          <input
            type="number"
            min={0}
            step={0.5}
            max={60}
            className={field}
            value={v[k]}
            onChange={(e) => change({ [k]: Math.min(60, Math.max(0, +e.target.value)) })}
          />
        </label>
      ))}
      <button className={menu(v.loop)} onClick={() => change({ loop: !v.loop })}>
        <Repeat size={14} /> Loop
      </button>
    </div>
  );
}
const fades = { loop: true, fadeIn: 1, fadeOut: 1 };
export function LocationAudio({ id }: { id: number }) {
  const a = useContext(Context);
  const [draft, set] = useState<Scene>();
  if (!a) return null;
  const v = draft ?? a.data.state.places[id] ?? { ...fades, mode: 'inherit', music: '', ambient: '', volume: 100 };
  const change = (x: Partial<Scene>) => set({ ...v, ...x });
  return (
    <Section title="Audio ambientale" icon={MapPin}>
      <div className="flex flex-wrap gap-1">
        {Object.entries({ inherit: 'Eredita dal luogo superiore', custom: 'Personalizzato', silent: 'Silenzio' }).map(
          ([k, l]) => (
            <button key={k} className={menu(v.mode === k)} onClick={() => change({ mode: k })}>
              {l}
            </button>
          ),
        )}
      </div>
      {v.mode === 'custom' && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Source value={v.music} change={(music) => change({ music })} />
            <Source files label="Ambiente" value={v.ambient} change={(ambient) => change({ ambient })} />
          </div>
          <Fades v={v} change={change} />
          <Range name="Volume" value={v.volume} change={(volume) => change({ volume })} />
        </>
      )}
      <button
        disabled={!draft || a.busy}
        className={btn}
        onClick={async () => {
          if (
            await a.save((s) => {
              s.places[id] = v;
            })
          )
            set(undefined);
        }}
      >
        Salva audio
      </button>
      {a.error}
    </Section>
  );
}
function BattleAudio() {
  const a = useAudio(),
    [id, select] = useState(0),
    [draft, set] = useState<Rule>();
  const v = draft ?? a.data.state.battles[id] ?? { enabled: true, music: '', victory: '', defeat: '' };
  const change = (x: Partial<Rule>) => set({ ...v, ...x });
  return (
    <Section title="Combattimenti" icon={Swords}>
      <Choice
        label="incontro"
        rows={a.data.encounters}
        value={id}
        change={(id) => {
          select(id);
          set(undefined);
        }}
      />
      {!!id && (
        <>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={v.enabled} onChange={() => change({ enabled: !v.enabled })} />
            Avvio automatico e jingle finale
          </label>
          <Source value={v.music} change={(music) => change({ music })} />
          <div className="grid grid-cols-2 gap-2">
            <Source files label="Vittoria" value={v.victory} change={(victory) => change({ victory })} />
            <Source files label="Sconfitta" value={v.defeat} change={(defeat) => change({ defeat })} />
          </div>
          <button
            className={btn}
            disabled={a.busy || !draft}
            onClick={async () => {
              if (
                await a.save((s) => {
                  s.battles[id] = v;
                })
              )
                set(undefined);
            }}
          >
            Salva associazione
          </button>
        </>
      )}
      <p className="text-xs text-slate-400">
        La musica manuale ha precedenza. Alla chiusura scegli il jingle, poi riprende la scena.
      </p>
    </Section>
  );
}
function cleanup(s: State, id: string) {
  delete s.tracks[id];
  delete s.lists[id];
  for (const l of Object.values(s.lists)) l.items = l.items.filter((i) => i !== id);
  for (const ch of channels) if (s.channels[ch]?.source === id) delete s.channels[ch];
  for (const [k, p] of Object.entries(s.pads)) if (p.source === id) delete s.pads[k];
  for (const v of Object.values(s.places)) for (const k of ['music', 'ambient'] as const) if (v[k] === id) v[k] = '';
  for (const v of Object.values(s.battles))
    for (const k of ['music', 'victory', 'defeat'] as const) if (v[k] === id) v[k] = '';
}
async function upload(client: BoundCampaignClient, file: File) {
  if (file.size > 64 * 1024 * 1024 || !file.size) throw Error('Dimensione non valida (massimo 64 MB)');
  const url = URL.createObjectURL(file),
    audio = new Audio();
  let duration: number;
  try {
    duration = await new Promise<number>((ok, fail) => {
      audio.onloadedmetadata = () => ok(Math.round(audio.duration * 1000));
      audio.onerror = () => fail(Error('Formato non riproducibile'));
      audio.preload = 'metadata';
      audio.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
  if (!Number.isFinite(duration) || duration < 1) throw Error('Durata non disponibile');
  let id: string | undefined,
    parts = 0;
  if (import.meta.env?.VITE_CF_SYNC === '1') {
    id = (await client.scoped<{id:string}>('/api/audio/upload','POST',file)).id;
    parts = 1;
  } else for (let i = 0; i < file.size; i += 524288) {
    const data = await new Promise<string>((ok, fail) => {
      const reader = new FileReader();
      reader.onload = () => ok(String(reader.result).split(',')[1]);
      reader.onerror = fail;
      reader.readAsDataURL(file.slice(i, i + 524288));
    });
    const result: { id: string } = await client.scoped('/api/audio/chunk', 'POST', { id, part: parts++, data });
    id = result.id;
  }
  return {
    id: id!,
    track: {
      ...fades,
      loop: false,
      name: file.name.replace(/\.[^.]+$/, ''),
      category: categories[0],
      tags: '',
      duration,
      volume: 100,
      favorite: false,
      parts,
    },
  };
}
const ALL_FOLDERS = '*';
const TRACK_DRAG = 'application/x-pokelar-audio-tracks';

function folderRows(folders: State['folders']) {
  const rows: { id: string; name: string; path: string; depth: number }[] = [];
  const children = new Map<string, string[]>();
  for (const [id, folder] of Object.entries(folders)) {
    const parent = folders[folder.parent] ? folder.parent : '';
    children.set(parent, [...(children.get(parent) ?? []), id]);
  }
  const seen = new Set<string>();
  function visit(parent: string, prefix: string, depth: number) {
    for (const id of (children.get(parent) ?? []).sort((a, b) => folders[a].name.localeCompare(folders[b].name, 'it'))) {
      if (seen.has(id)) continue;
      seen.add(id);
      const name = folders[id].name, path = prefix ? prefix + ' / ' + name : name;
      rows.push({ id, name, path, depth });
      visit(id, path, depth + 1);
    }
  }
  visit('', '', 0);
  return rows;
}

function Library() {
  const a = useAudio(),
    s = a.data.state;
  const [q, query] = useState(''),
    [category, filter] = useState(''),
    [fav, star] = useState(false),
    [loading, progress] = useState('');
  const [folder, chooseFolder] = useState(ALL_FOLDERS);
  const [folderEdit, editFolder] = useState<'new' | 'rename' | null>(null);
  const [folderName, nameFolder] = useState('');
  const [selected, selectTracks] = useState<string[]>([]);
  const [destination, setDestination] = useState('');
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [id, select] = useState(''),
    [v, set] = useState<Track>();
  const change = (x: Partial<Track>) => set({ ...v!, ...x });
  const options = [...new Set([...categories, ...Object.values(s.tracks).map((t) => t.category)])];
  const rows = folderRows(s.folders);
  const active = folder === ALL_FOLDERS || s.folders[folder] ? folder : '';
  const global = !!q.trim();
  const locked = a.busy || !!loading;
  const entries = Object.entries(s.tracks);
  const counts = new Map<string, number>();
  for (const [, track] of entries) {
    const key = track.folderId || '';
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const visible = entries.filter(([, t]) =>
    (global || active === ALL_FOLDERS || (t.folderId || '') === active) &&
    (!fav || t.favorite) && (!category || t.category === category) &&
    (t.name + ' ' + t.tags).toLowerCase().includes(q.trim().toLowerCase())
  );
  const checked = visible.filter(([k]) => selected.includes(k)).map(([k]) => k);
  const folderPath = (key?: string) => rows.find(r => r.id === key)?.path ?? 'Senza cartella';
  const resetSelection = () => selectTracks([]);
  useEffect(() => () => a.desk.preview(''), [a.desk]);

  function openFolder(key: string) {
    chooseFolder(key);
    query('');
    resetSelection();
    editFolder(null);
  }
  async function saveFolder() {
    const name = folderName.trim();
    if (!name || locked) return;
    if (folderEdit === 'rename' && s.folders[active]) {
      if (await a.save(doc => { if (doc.folders[active]) doc.folders[active].name = name; })) editFolder(null);
    } else if (folderEdit === 'new') {
      const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, '0')).join('');
      if (await a.save(doc => { doc.folders[key] = { name, parent: doc.folders[active] ? active : '' }; })) openFolder(key);
    }
  }
  async function removeFolder() {
    if (!s.folders[active] || locked) return;
    const parent = s.folders[active].parent;
    if (!confirm('Eliminare la cartella? Le tracce e le sottocartelle saranno spostate al livello superiore. Nessun file audio verrà cancellato.')) return;
    if (await a.save(doc => {
      const current = doc.folders[active];
      if (!current) return;
      for (const child of Object.values(doc.folders)) if (child.parent === active) child.parent = current.parent;
      for (const t of Object.values(doc.tracks)) if (t.folderId === active) t.folderId = current.parent;
      delete doc.folders[active];
    })) openFolder(parent);
  }
  async function moveTracks(ids: string[], to: string) {
    if (locked || !ids.length || (to && !s.folders[to])) return;
    if (await a.save(doc => {
      if (to && !doc.folders[to]) return;
      for (const key of ids) if (doc.tracks[key]) doc.tracks[key].folderId = to;
    })) resetSelection();
  }
  function dragOver(e: DragEvent, key: string) {
    if (locked || !e.dataTransfer.types.includes(TRACK_DRAG)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDropTarget(key);
  }
  function drop(e: DragEvent, key: string) {
    e.preventDefault();
    setDropTarget(null);
    if (locked) return;
    try {
      const ids: unknown = JSON.parse(e.dataTransfer.getData(TRACK_DRAG));
      if (Array.isArray(ids) && ids.every(x => typeof x === 'string')) void moveTracks(ids, key);
    } catch { /* Ignore external or invalid drag data. */ }
  }
  async function files(batch: File[], missingId?: string) {
    const errors: string[] = [];
    const target = active === ALL_FOLDERS ? '' : active;
    for (const [i, file] of batch.entries()) {
      progress(i + 1 + '/' + batch.length + ' · ' + file.name);
      try {
        const added = await upload(a.client, file);
        if (!(await a.save(doc => {
          if (missingId) {
            relinkAudioTrack(doc, missingId, added);
          } else doc.tracks[added.id] = { ...added.track, folderId: doc.folders[target] ? target : '' };
        }, true))) throw Error('Regia occupata o in sola lettura. Riprova.');
        if (missingId) resetSelection();
      } catch (e) {
        errors.push(file.name + ' · ' + (e instanceof Error ? e.message : String(e)));
      }
    }
    progress('');
    if (errors.length) a.warn(errors.join(' · '));
  }
  function folderButton(key: string, title: string, count: number, depth = 0) {
    const selected = active === key && !global;
    return (
      <button key={key} type="button" aria-pressed={selected}
        className={menu(selected) + ' w-full min-w-0 justify-start text-left ' + (dropTarget === key ? ' ring-2 ring-cyan-400' : '')}
        style={{ paddingLeft: 8 + Math.min(depth, 5) * 10 }}
        title={key && key !== ALL_FOLDERS ? folderPath(key) : title}
        onClick={() => openFolder(key)}
        onDragOver={key === ALL_FOLDERS ? undefined : e => dragOver(e, key)}
        onDragLeave={() => setDropTarget(null)}
        onDrop={key === ALL_FOLDERS ? undefined : e => drop(e, key)}>
        <FolderOpen size={14} className="shrink-0" />
        <span className="min-w-0 flex-1 truncate">{title}</span>
        <span className="ml-auto shrink-0 text-[10px]">{count}</span>
      </button>
    );
  }
  return (
    <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,3fr)_minmax(260px,1fr)]">
      <Section title={'Libreria · ' + entries.length} icon={Headphones}>
        <div className="flex flex-wrap items-center gap-2">
          <input type="search" aria-label="Cerca in tutta la libreria" className={field + ' w-full sm:min-w-36 sm:w-auto sm:flex-1'}
            placeholder="Cerca in tutta la libreria" value={q}
            onChange={e => { query(e.target.value); resetSelection(); }} />
          <select aria-label="Categoria" className={field + ' max-w-44'} value={category}
            onChange={e => { filter(e.target.value); resetSelection(); }}>
            <option value="">Tutte le categorie</option>
            {options.map(x => <option key={x}>{x}</option>)}
          </select>
          <button className={menu(fav)} onClick={() => { star(!fav); resetSelection(); }}>
            <Star size={14} /> Preferiti
          </button>
          <label className={silphAction + ' cursor-pointer'} title={'Destinazione: ' + folderPath(active)}>
            <Upload size={15} /> Carica file
            <input hidden type="file" multiple accept=".wav,.mp3,.ogg" disabled={locked}
              aria-label="Carica file audio"
              onChange={e => { void files(Array.from(e.target.files || [])); e.target.value = ''; }} />
          </label>
        </div>
        <p className="font-mono text-xs text-slate-400">{loading || 'MP3 · WAV · OGG · fino a 64 MB per file'}</p>
        <div className="grid min-w-0 items-start gap-3 md:grid-cols-[minmax(155px,0.65fr)_minmax(0,2fr)]">
          <nav aria-label="Cartelle musicali" className="min-w-0 space-y-2 rounded-xl border border-slate-800 bg-slate-900/70 p-2">
            <div className="flex flex-wrap gap-1">
              <button className={btn} disabled={locked || rows.length >= 1000}
                onClick={() => { editFolder('new'); nameFolder(''); }}>
                <FolderPlus size={14} /> Nuova cartella
              </button>
              {!!s.folders[active] && <>
                <button className={silphSecondary} title="Rinomina cartella" aria-label="Rinomina cartella" disabled={locked}
                  onClick={() => { editFolder('rename'); nameFolder(s.folders[active].name); }}><Pencil size={14} /></button>
                <button className={silphSecondary} title="Elimina cartella" aria-label="Elimina cartella" disabled={locked}
                  onClick={() => void removeFolder()}><Trash2 size={14} /></button>
              </>}
            </div>
            {folderEdit && <form className="space-y-2" onSubmit={e => { e.preventDefault(); void saveFolder(); }}>
              <label className="block text-slate-300">{folderEdit === 'new' ? (s.folders[active] ? 'Nuova sottocartella' : 'Nome nuova cartella') : 'Nuovo nome'}
                <input autoFocus aria-label="Nome cartella" className={field} maxLength={100} value={folderName} onChange={e => nameFolder(e.target.value)} />
              </label>
              <div className="flex flex-wrap gap-1">
                <button className={btn} type="submit" disabled={locked || !folderName.trim()}>Salva cartella</button>
                <button className={silphSecondary} type="button" onClick={() => editFolder(null)}>Annulla</button>
              </div>
            </form>}
            <div className="space-y-1 max-h-[50vh] overflow-y-auto">
              {folderButton(ALL_FOLDERS, 'Tutte le tracce', entries.length)}
              {folderButton('', 'Senza cartella', counts.get('') || 0)}
              {rows.map(r => folderButton(r.id, r.name, counts.get(r.id) || 0, r.depth))}
            </div>
          </nav>
          <div className="min-w-0 space-y-2">
            <p className="break-words font-mono text-cyan-300">{global ? 'Risultati in tutta la libreria' : active === ALL_FOLDERS ? 'Tutte le tracce' : folderPath(active)} · {visible.length}</p>
            {!!visible.length && <label className="flex items-center gap-2 text-slate-300">
              <input type="checkbox" checked={checked.length === visible.length}
                onChange={e => selectTracks(e.target.checked ? visible.map(([k]) => k) : [])} />
              Seleziona tutte le tracce visibili
            </label>}
            {!!checked.length && <div className="flex flex-wrap items-center gap-2">
              <span>{checked.length} selezionate</span>
              <select aria-label="Cartella di destinazione" className={field + ' min-w-0 flex-1'}
                value={s.folders[destination] ? destination : ''} onChange={e => setDestination(e.target.value)}>
                <option value="">Senza cartella</option>
                {rows.map(r => <option key={r.id} value={r.id}>{r.path}</option>)}
              </select>
              <button className={btn} disabled={locked} onClick={() => void moveTracks(checked, s.folders[destination] ? destination : '')}>Sposta</button>
            </div>}
            {!visible.length && <p className="text-slate-400">Nessuna traccia.</p>}
            {visible.map(([k, t]) => (
              <div key={k} className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-2"
                draggable={!locked} onDragStart={e => {
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData(TRACK_DRAG, JSON.stringify(checked.includes(k) ? checked : [k]));
                }} onDragEnd={() => setDropTarget(null)}>
                <input type="checkbox" aria-label={'Seleziona ' + t.name} checked={checked.includes(k)}
                  onChange={e => selectTracks(prev => e.target.checked ? [...prev, k] : prev.filter(x => x !== k))} />
                <button className={menu(t.favorite)} aria-label={'Preferito: ' + t.name} disabled={locked}
                  onClick={async () => {
                    if (await a.save(doc => { if (doc.tracks[k]) doc.tracks[k].favorite = !t.favorite; }) && k === id && v)
                      set(prev => prev ? { ...prev, favorite: !t.favorite } : prev);
                  }}><Star size={14} /></button>
                <button className="min-w-0 flex-1 text-left" onClick={() => { select(k); set(t); }}>
                  <b className="block break-words">{t.name}</b>
                  <span className="text-slate-400 break-words">{t.category} · {duration(t.duration)}{t.tags && ' · ' + t.tags}</span>
                  {(global || active === ALL_FOLDERS) && <span className="block break-words text-slate-400">{folderPath(t.folderId)}</span>}
                </button>
                {a.data.missingTracks?.includes(k) ? (
                  <label className={btn + ' cursor-pointer text-amber-300'} title="File mancante. Mantieni playlist, luoghi e impostazioni.">
                    <Upload size={14} /> Ricollega file
                    <input hidden type="file" accept=".wav,.mp3,.ogg" disabled={locked} aria-label={'Ricollega file a ' + t.name}
                      onChange={e => { if (e.target.files?.[0]) void files([e.target.files[0]], k); e.target.value = ''; }} />
                  </label>
                ) : <button className={btn} onClick={() => a.desk.preview(k)}><Headphones size={14} /> Anteprima</button>}
                <button className={silphSecondary} onClick={() => { select(k); set(t); }}>Modifica</button>
              </div>
            ))}
            <button className={silphSecondary} onClick={() => a.desk.preview('')}><Square size={13} /> Ferma anteprima locale</button>
          </div>
        </div>
      </Section>
      <Section title="Dettagli traccia" icon={Disc3}>
        {v && s.tracks[id] ? (
          <>
            {(['name', 'category', 'tags'] as const).map((k) => (
              <label key={k} className="block">
                {{ name: 'Nome', category: 'Categoria', tags: 'Tag' }[k]}
                <input
                  className={field}
                  value={v[k]}
                  list={k === 'category' ? 'categories' : undefined}
                  onChange={(e) => change({ [k]: e.target.value })}
                />
              </label>
            ))}
            <datalist id="categories">
              {options.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </datalist>
            <Range name="Volume" value={v.volume} change={(volume) => change({ volume })} />
            <Fades v={v} change={change} />
            <div className="flex gap-2">
              <button
                className={btn}
                disabled={!v.name.trim() || !v.category.trim() || locked}
                onClick={async () => {
                  if (
                    await a.save((doc) => {
                      if (doc.tracks[id]) doc.tracks[id] = {
                        ...doc.tracks[id], name: v.name, category: v.category, tags: v.tags,
                        volume: v.volume, loop: v.loop, fadeIn: v.fadeIn, fadeOut: v.fadeOut,
                      };
                    })
                  )
                    set(undefined);
                }}
              >
                Salva traccia
              </button>
              <button
                className={silphSecondary}
                disabled={locked}
                onClick={async () => {
                  if (
                    confirm('Eliminare la traccia e rimuoverla da tutte le associazioni?') &&
                    (await a.save((doc) => cleanup(doc, id)))
                  ) {
                    a.desk.preview('');
                    set(undefined);
                  }
                }}
              >
                <Trash2 size={14} /> Elimina
              </button>
            </div>
          </>
        ) : (
          <p>Seleziona una traccia per modificarla.</p>
        )}
      </Section>
    </div>
  );
}
function Playlists() {
  const a = useAudio(),
    s = a.data.state;
  const empty = { ...fades, name: '', items: [], shuffle: false };
  const [id, select] = useState(''),
    [v, set] = useState<List>(empty);
  const change = (x: Partial<List>) => set({ ...v, ...x });
  function move(i: number, to: number) {
    const items = v.items.slice();
    const item = items.splice(i, 1)[0];
    if (to >= 0) items.splice(to, 0, item);
    change({ items });
  }
  return (
    <div className="grid items-start gap-3 md:grid-cols-2">
      <Section title="Raccolte" icon={ListMusic}>
        <button
          className={btn}
          onClick={() => {
            select('');
            set(empty);
          }}
        >
          <Plus size={14} /> Nuova playlist
        </button>
        {Object.entries(s.lists).map(([k, l]) => (
          <div key={k} className="flex items-center gap-2">
            <button
              className={menu(id === k) + ' flex-1'}
              onClick={() => {
                select(k);
                set(l);
              }}
            >
              {l.name} · {l.items.length}
            </button>
            <button className={btn} disabled={!l.items.length} onClick={() => start(a, 'music', k)}>
              <Play size={14} /> Avvia
            </button>
          </div>
        ))}
        <p>Destinatari · {routeName(a, a.route)}</p>
      </Section>
      <Section title={id ? 'Modifica playlist' : 'Nuova playlist'} icon={Music2}>
        <input
          className={field}
          placeholder="Nome playlist"
          value={v.name}
          onChange={(e) => change({ name: e.target.value })}
        />
        <Source files label="Aggiungi traccia" value="" change={(k) => k && change({ items: [...v.items, k] })} />
        {v.items.map((k, i) => (
          <div key={i} className="flex items-center gap-1">
            <span className="flex-1">
              {i + 1} · {s.tracks[k]?.name}
            </span>
            <button aria-label="Sposta su" disabled={!i} className={btn} onClick={() => move(i, i - 1)}>
              <ArrowUp size={14} />
            </button>
            <button
              aria-label="Sposta giù"
              disabled={i === v.items.length - 1}
              className={btn}
              onClick={() => move(i, i + 1)}
            >
              <ArrowDown size={14} />
            </button>
            <button aria-label="Rimuovi" className={silphSecondary} onClick={() => move(i, -1)}>
              <X size={14} />
            </button>
          </div>
        ))}
        <Fades v={v} change={change} />
        <button className={menu(v.shuffle)} onClick={() => change({ shuffle: !v.shuffle })}>
          <Shuffle size={14} /> Casuale
        </button>
        <div className="flex gap-2">
          <button
            className={btn}
            disabled={!v.items.length || !v.name.trim()}
            onClick={async () => {
              const key = id || crypto.randomUUID();
              if (
                await a.save((doc) => {
                  doc.lists[key] = v;
                })
              )
                select(key);
            }}
          >
            Salva playlist
          </button>
          {id && (
            <button
              className={silphSecondary}
              onClick={async () => {
                if (confirm('Eliminare la playlist?') && (await a.save((doc) => cleanup(doc, id)))) {
                  select('');
                  set(empty);
                }
              }}
            >
              Elimina
            </button>
          )}
        </div>
      </Section>
    </div>
  );
}
const symbols = {
  Allarme: Bell,
  Porta: DoorOpen,
  Radio,
  Passi: Footprints,
  Energia: Power,
  Impulso: Zap,
  Ambiente: CloudRain,
};
function Soundboard() {
  const a = useAudio(),
    s = a.data.state;
  const empty = { name: '', source: '', icon: 'Allarme', volume: 100, loop: false };
  const [id, select] = useState(''),
    [v, set] = useState<Pad>(empty);
  return (
    <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
      <div className="space-y-3">
        <Audience />
        <Section title="Effetti rapidi" icon={Grid2X2}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
            {Object.entries(s.pads).map(([k, p]) => {
              const Icon = symbols[p.icon as keyof typeof symbols] || Zap;
              return (
                <div key={k} className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-center">
                  <button
                    className="flex w-full flex-col items-center gap-2 py-3 text-cyan-200 hover:text-white"
                    onClick={() => start(a, 'fx', p.source, p)}
                  >
                    <Icon size={24} />
                    <b>{p.name}</b>
                    {p.loop && <Repeat size={13} />}
                  </button>
                  <button
                    className={menu(k === id)}
                    onClick={() => {
                      select(k);
                      set(p);
                    }}
                  >
                    Modifica
                  </button>
                </div>
              );
            })}
          </div>
          <button
            className={silphSecondary}
            onClick={() =>
              void a.save((doc) => {
                delete doc.channels.fx;
              })
            }
          >
            <Square size={14} /> Ferma effetti
          </button>
        </Section>
      </div>
      <Section title="Pulsante soundboard" icon={Zap}>
        <button
          className={btn}
          onClick={() => {
            select('');
            set(empty);
          }}
        >
          <Plus size={14} /> Nuovo
        </button>
        <input
          className={field}
          placeholder="Nome pulsante"
          value={v.name}
          onChange={(e) => set({ ...v, name: e.target.value })}
        />
        <div className="flex flex-wrap gap-1">
          {Object.entries(symbols).map(([icon, Icon]) => (
            <button className={menu(icon === v.icon)} title={icon} key={icon} onClick={() => set({ ...v, icon })}>
              <Icon size={18} />
            </button>
          ))}
        </div>
        <Source files label="Effetto" value={v.source} change={(source) => set({ ...v, source })} />
        <Range name="Volume" value={v.volume} change={(volume) => set({ ...v, volume })} />
        <button className={menu(v.loop)} onClick={() => set({ ...v, loop: !v.loop })}>
          Riproduzione continua
        </button>
        <div className="flex gap-2">
          <button
            className={btn}
            disabled={!v.name.trim() || !v.source}
            onClick={async () => {
              const k = id || crypto.randomUUID();
              if (
                await a.save((doc) => {
                  doc.pads[k] = v;
                })
              )
                select(k);
            }}
          >
            Salva pulsante
          </button>
          {id && (
            <button
              className={silphSecondary}
              onClick={async () => {
                if (
                  await a.save((doc) => {
                    delete doc.pads[id];
                  })
                ) {
                  select('');
                  set(empty);
                }
              }}
            >
              Elimina
            </button>
          )}
        </div>
      </Section>
    </div>
  );
}
export function RegiaAudio() {
  const a = useContext(Context),
    [tab, show] = useState('Riproduzione');
  if (!a)
    return (
      <p className="text-sm text-slate-400">
        Regia Audio non disponibile. Verifica la connessione e la migrazione 2026_12_13_regia_audio.sql.
      </p>
    );
  const s = a.data.state;
  return (
    <div className="space-y-3 text-xs text-slate-100">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['Riproduzione', RadioTower],
            ['Libreria', Headphones],
            ['Playlist', ListMusic],
            ['Soundboard', Grid2X2],
          ] as const
        ).map(([name, Icon]) => (
          <button key={name} className={menu(name === tab)} onClick={() => show(name)}>
            <Icon size={15} />
            {name}
          </button>
        ))}
        <button
          type="button"
          className={btn + ' ml-auto'}
          aria-pressed={a.enabled}
          title={a.enabled ? 'Silenzia solo questo dispositivo' : 'Attiva ascolto locale'}
          onClick={a.toggleMonitor}
        >
          {a.enabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
          {a.enabled ? 'Monitor attivo' : 'Monitor disattivato'}
        </button>
      </div>
      {a.error && (
        <p role="alert" className="text-amber-300">
          {a.error}
        </p>
      )}
      {tab === 'Libreria' ? (
        <Library />
      ) : tab === 'Playlist' ? (
        <Playlists />
      ) : tab === 'Soundboard' ? (
        <Soundboard />
      ) : (
        <>
          <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,2fr)_minmax(270px,1fr)]">
            <div className="space-y-3">
              <Section title="Mixer" icon={SlidersHorizontal}>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {channels.map((ch) => (
                    <Strip key={ch} ch={ch} />
                  ))}
                </div>
                <Fader ch="master" />
              </Section>
              <Audience />
              <Section title="Volumi individuali" icon={Volume2}>
                <div className="grid gap-3 accent-cyan-400 sm:grid-cols-2">
                  {a.data.people.map((p) => (
                    <Range
                      key={p.id}
                      name={p.name}
                      value={s.levels[p.id] ?? 100}
                      change={(n) =>
                        void a.save((doc) => {
                          doc.levels[p.id] = n;
                        })
                      }
                    />
                  ))}
                </div>
              </Section>
            </div>
            <div className="space-y-3">
              <Section title="Modalità" icon={RadioTower}>
                <div className="flex gap-1">
                  {['manual', 'place'].map((mode) => (
                    <button
                      key={mode}
                      className={menu(s.mode === mode)}
                      disabled={s.mode === mode}
                      onClick={() =>
                        void a.save((doc) => {
                          doc.mode = mode;
                          delete doc.channels.music;
                          delete doc.channels.ambient;
                        })
                      }
                    >
                      {mode === 'manual' ? 'Manuale' : 'Per luogo'}
                    </button>
                  ))}
                </div>
                <p className="text-slate-400">
                  {s.mode === 'place'
                    ? 'Ogni PG segue il proprio luogo fisico. Avvia un brano per sostituirlo sui dispositivi selezionati.'
                    : 'Avvia una traccia o una playlist dal mixer.'}
                </p>
                {s.mode === 'place' && (
                  <button
                    className={btn}
                    onClick={() =>
                      void a.save((doc) => {
                        delete doc.channels.music;
                        delete doc.channels.ambient;
                      })
                    }
                  >
                    Ripristina audio dei luoghi
                  </button>
                )}
              </Section>
              <BattleAudio />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
