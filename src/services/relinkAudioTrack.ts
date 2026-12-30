import type {State, Track} from './audioTypes.ts';

// Keep the mixer settings and replace every reference in the same revision.
export function relinkAudioTrack(doc: State, missingId: string, added: {id: string; track: Pick<Track, 'duration' | 'parts'>}) {
  const previous = doc.tracks[missingId];
  if (!previous) throw Error('La traccia è stata modificata. Aggiorna la libreria.');
  doc.tracks[added.id] = { ...previous, duration: added.track.duration, parts: added.track.parts };
  delete doc.tracks[missingId];
  for (const list of Object.values(doc.lists)) list.items = list.items.map(k => k === missingId ? added.id : k);
  for (const cue of [...Object.values(doc.channels), ...Object.values(doc.pads)])
    if (cue?.source === missingId) cue.source = added.id;
  for (const place of Object.values(doc.places))
    for (const k of ['music','ambient'] as const) if (place[k] === missingId) place[k] = added.id;
  for (const battle of Object.values(doc.battles))
    for (const k of ['music','victory','defeat'] as const) if (battle[k] === missingId) battle[k] = added.id;
}
