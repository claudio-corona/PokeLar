import { useEffect, useState } from 'react';
import { detectionStates, type SynergyPair } from '../data/synergies';
import { fetchAuthorizedMediaBlobUrl } from '../services/cloudDbClient';
import type { SynergyResult as Result } from '../services/synergyClient';

function EvidenceImage({ id, master }: { id: number; master: boolean }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let ownedUrl = '';
    let active = true;
    setUrl('');
    setFailed(false);
    void fetchAuthorizedMediaBlobUrl(`/api/media/${master ? 'admin/' : ''}archive/${id}`).then(image => {
      if (!active) URL.revokeObjectURL(image);
      else {
        ownedUrl = image;
        setUrl(image);
      }
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; if (ownedUrl) URL.revokeObjectURL(ownedUrl); };
  }, [id,master]);
  return url ? <img src={url} alt="Evidenza visiva autorizzata" className="max-h-56 max-w-full rounded object-contain" />
    : <p className="text-xs text-slate-400">{failed ? 'Immagine non disponibile in ARCHIVE.' : 'Caricamento immagine…'}</p>;
}

export function SynergyResult({ pair, result, master = false }: { pair: SynergyPair; result: Result; master?: boolean }) {
  return <div className="space-y-2 break-words">
    <h5 className="text-sm font-semibold text-slate-100">{result.title}</h5>
    {result.description && <p className="whitespace-pre-wrap text-xs text-slate-200">{result.description}</p>}
    <dl className="grid gap-1.5 sm:grid-cols-2">
      {pair.fields.map(({ key, label }) => {
        const value = result.fields[key];
        if (!value) return null;
        return <div key={key} className={key === 'imageDocumentId' ? 'sm:col-span-2' : undefined}>
          <dt className="text-xs text-slate-400">{label}</dt>
          <dd className="whitespace-pre-wrap text-xs text-slate-100">
            {key === 'imageDocumentId' ? <EvidenceImage id={Number(value)} master={master} /> :
              key === 'detection' ? detectionStates[value as keyof typeof detectionStates] : value}
          </dd>
        </div>;
      })}
    </dl>
  </div>;
}
