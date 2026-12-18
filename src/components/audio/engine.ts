import type { BoundCampaignClient } from '../../services/campaignSession';

export const channels = ['music', 'ambient', 'fx'] as const;
export type Channel = (typeof channels)[number];
export type Routing = { target: string; ids: number[]; place?: number; battle?: number };
export type Folder = { name: string; parent: string };
export type Track = {
  folderId?: string;
  name: string;
  category: string;
  tags: string;
  duration: number;
  volume: number;
  loop: boolean;
  favorite: boolean;
  fadeIn: number;
  fadeOut: number;
  parts: number;
};
export type List = { name: string; items: string[]; shuffle: boolean; loop: boolean; fadeIn: number; fadeOut: number };
export type Pad = { name: string; icon: string; source: string; volume: number; loop: boolean };
export type Scene = {
  mode: string;
  music: string;
  ambient: string;
  volume: number;
  loop: boolean;
  fadeIn: number;
  fadeOut: number;
};
export type Rule = { enabled: boolean; music: string; victory: string; defeat: string };
export type Cue = Routing & {
  device?: string;
  seed?: number;
  source: string;
  start: number;
  paused?: number;
  volume?: number;
  loop?: boolean;
};
export type State = {
  mode: string;
  epoch: number;
  tracks: Record<string, Track>;
  folders: Record<string, Folder>;
  lists: Record<string, List>;
  pads: Record<string, Pad>;
  places: Record<string, Scene>;
  battles: Record<string, Rule>;
  mix: Record<string, number>;
  levels: Record<string, number>;
  channels: Partial<Record<Channel, Cue>>;
};
export type Playing = {
  event?: boolean;
  id: string;
  start: number;
  offset: number;
  duration: number;
  paused: boolean;
  volume: number;
  fadeIn: number;
  fadeOut: number;
  loop: boolean;
  elapsed: number;
  previous: number;
  next: number;
  total: number;
};
export type Row = { id: number; name: string; status?: string };
export type Snapshot = {
  ready: boolean;
  revision: number;
  now: number;
  play: Partial<Record<Channel, Playing>>;
  state: State;
  people: Row[];
  locations: Row[];
  encounters: Row[];
};
export function normalize(data: Snapshot) {
  const s = data.state;
  const map = (v: object) => Object.assign({}, v);
  return {
    ...data,
    play: data.play || {},
    state: {
      mode: s?.mode || 'manual',
      epoch: s?.epoch || data.now,
      tracks: map(s?.tracks),
      folders: map(s?.folders),
      lists: map(s?.lists),
      pads: map(s?.pads),
      places: map(s?.places),
      battles: map(s?.battles),
      channels: map(s?.channels),
      levels: map(s?.levels),
      mix: { master: 80, music: 100, ambient: 100, fx: 100, ...s?.mix },
    },
  } as Snapshot;
}
type Voice = { node: AudioBufferSourceNode; gain: GainNode; key: string; started: number; fade: number; level: number };
export class AudioDesk {
  private ctx?: AudioContext;
  private monitor?: GainNode;

  muteMonitor() {
    this.monitor?.disconnect();
    this.monitor = undefined;
    this.silence();
  }

  refresh?: () => void;
  get active() {
    return !!this.ctx;
  }
  silence() {
    this.latest = undefined;
    for (const ch of channels) this.stop(ch, true);
  }
  private voices = new Map<string, Voice>();
  private events = new Map<string, string>();
  private pending = new Map<string, string>();
  private buffers = new Map<string, Promise<AudioBuffer>>();
  private latest?: Snapshot;
  private received = 0;
  private volume = 1;
  private closed = false;
  constructor(
    private client: BoundCampaignClient,
    private warn: (message: string) => void,
  ) {}
  unlock(previewOnly = false) {
    if (!this.ctx) this.ctx = new AudioContext();
    if (!previewOnly && !this.monitor) {
      this.monitor = this.ctx.createGain();
      this.monitor.connect(this.ctx.destination);
    }
    void this.ctx
      .resume()
      .then(() => this.sync())
      .catch(() => this.warn('Tocca di nuovo per abilitare l’audio.'));
  }
  dispose() {
    this.closed = true;
    this.buffers.clear();
    this.pending.clear();
    this.voices.clear();
    void this.ctx?.close();
  }
  private load(id: string) {
    const found = this.buffers.get(id);
    if (found) return found;
    const task = this.client
      .media('/api/audio/file/' + id)
      .then(async (url) => {
        try {
          const bytes = await (await fetch(url)).arrayBuffer();
          return await this.ctx!.decodeAudioData(bytes);
        } finally {
          this.client.releaseMedia(url);
        }
      })
      .catch((e) => {
        this.buffers.delete(id);
        throw e;
      });
    this.buffers.set(id, task);
    if (this.buffers.size > 4) this.buffers.delete(this.buffers.keys().next().value!);
    return task;
  }
  private stop(ch: string, instant = false) {
    this.pending.delete(ch);
    const old = this.voices.get(ch);
    if (!old) return;
    this.voices.delete(ch);
    const t = this.ctx!.currentTime,
      fade = instant ? 0 : old.fade;
    old.gain.gain.cancelScheduledValues(t);
    old.gain.gain.setValueAtTime(old.gain.gain.value, t);
    old.gain.gain.linearRampToValueAtTime(0, t + fade);
    old.node.stop(t + fade + 0.01);
  }
  preview(id: string) {
    this.stop('preview', true);
    if (!id) return;
    this.unlock(true);
    void this.play('preview', {
      id,
      start: Date.now(),
      offset: 0,
      volume: (this.latest?.state.tracks[id]?.volume ?? 100) / 100,
      loop: false,
      fadeIn: 0,
      fadeOut: 0,
    } as Playing);
  }
  setVolume(value: number) {
    this.volume = value;
    this.sync();
  }
  update(data: Snapshot, at: number) {
    this.latest = data;
    this.received = at;
    this.sync();
  }
  private sync() {
    if (!this.monitor || !this.ctx || !this.latest || this.closed) return;
    for (const ch of channels) {
      const p = this.latest.play[ch];
      if (!p || p.paused || !this.volume) this.stop(ch, !this.volume || !!p?.paused);
      else void this.play(ch, p);
    }
  }
  private async play(ch: string, p: Playing) {
    const ctx = this.ctx!,
      key = p.id + ':' + p.start;
    const received = this.received;
    if (p.event && this.events.get(ch) === key) {
      this.pending.delete(ch);
      return;
    }
    const offset = () => (ch === 'preview' || p.event ? 0 : (p.offset + performance.now() - received) / 1000);
    const voice = this.voices.get(ch);
    const level = p.volume * this.volume;
    const drift = voice ? Math.abs(ctx.currentTime - voice.started - offset()) : Infinity;
    const length = voice?.node.buffer?.duration || 1;
    if (
      voice?.key === key &&
      voice.node.loop === p.loop &&
      (p.loop ? Math.min(drift % length, length - (drift % length)) : drift) < 1.2
    ) {
      this.pending.delete(ch);
      if (voice.level !== level) {
        voice.level = level;
        voice.gain.gain.cancelScheduledValues(ctx.currentTime);
        voice.gain.gain.setTargetAtTime(level, ctx.currentTime, 0.035);
        this.fadeEnd(voice, p.loop);
      }
      return;
    }
    if (this.pending.get(ch) === key) return;
    this.pending.set(ch, key);
    try {
      const buffer = await this.load(p.id);
      if (this.closed || this.pending.get(ch) !== key) return;
      this.stop(ch);
      const pos = offset();
      if (pos >= buffer.duration && !p.loop) return;
      const node = ctx.createBufferSource(),
        gain = ctx.createGain(),
        t = ctx.currentTime;
      node.buffer = buffer;
      node.loop = p.loop;
      node.connect(gain).connect(ch === 'preview' ? ctx.destination : this.monitor!);
      gain.gain.setValueAtTime(p.fadeIn ? 0 : level, t);
      gain.gain.linearRampToValueAtTime(level, t + Math.min(p.fadeIn, Math.max(0, buffer.duration - pos)));
      const next = { node, gain, key, started: t - pos, fade: p.fadeOut, level };
      this.voices.set(ch, next);
      this.fadeEnd(next, p.loop);
      node.start(0, pos % buffer.duration);
      if (p.event) this.events.set(ch, key);
      node.onended = () => {
        if (this.voices.get(ch) === next) this.voices.delete(ch);
        node.disconnect();
        gain.disconnect();
      };
    } catch {
      if (this.pending.get(ch) === key) {
        this.pending.delete(ch);
        this.stop(ch);
        this.warn('Audio non disponibile o formato non supportato.');
      }
    }
  }
  private fadeEnd(v: Voice, loop: boolean) {
    if (v.fade && !loop) {
      const end = v.started + v.node.buffer!.duration;
      v.gain.gain.setValueAtTime(v.level, Math.max(this.ctx!.currentTime, end - v.fade));
      v.gain.gain.linearRampToValueAtTime(0, end);
    }
  }
}
