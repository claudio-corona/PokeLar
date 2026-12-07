import {getBackendSessionToken} from './googleAuth';

// Only the canonical local asset route may receive a PokéLar session token.
export function isProtectedLocationAsset(url: string): boolean {
  return /^\/api\/media\/asset\/[1-9]\d*$/.test(url);
}

export async function fetchLocationMedia(url: string, session: string, signal: AbortSignal): Promise<{url:string; owned:boolean}> {
  if (!session || session !== getBackendSessionToken()) throw new Error('Sessione non disponibile.');
  if (!isProtectedLocationAsset(url)) {
    // Legacy external media cannot be made private by PokéLar. No token, redirect or proxy to external origins.
    if (/^https?:\/\//i.test(url)) return {url, owned:false};
    throw new Error('Riferimento immagine da verificare con il Master.');
  }
  const origin = (import.meta.env?.VITE_API_BASE_URL || '').replace(/\/+$/, '');
  const res = await fetch(`${origin}${url}`, {headers:{Authorization:`Bearer ${session}`}, redirect:'error', cache:'no-store',signal});
  if (!res.ok) throw new Error(`Immagine non disponibile (HTTP ${res.status}).`);
  if (!/^image\/(png|jpeg|webp|gif)(?:;|$)/i.test(res.headers.get('content-type') || '')) throw new Error('Formato immagine non valido.');
  const blob = await res.blob();
  if (signal.aborted || session !== getBackendSessionToken()) throw new Error('Sessione cambiata.');
  return {url:URL.createObjectURL(blob),owned:true};
}
