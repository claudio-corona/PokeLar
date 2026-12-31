import {getBackendSessionToken,getCampaignClient} from './googleAuth';

// Only the canonical local asset route may receive a PokéLar session token.
export function isProtectedLocationAsset(url: string): boolean {
  return /^\/api\/media\/(?:(?:asset|item|camera|portrait|admin\/portrait|screensaver)\/[1-9]\d*|portrait\/self|cover\/[1-9]\d*\/[1-9]\d*)$/.test(url);
}

export async function fetchLocationMedia(url: string, session: string, signal: AbortSignal): Promise<{url:string; owned:boolean}> {
  if (!session || session !== getBackendSessionToken()) throw new Error('Sessione non disponibile.');
  if (!isProtectedLocationAsset(url)) {
    // Legacy external media cannot be made private by PokéLar. No token, redirect or proxy to external origins.
    if (/^https?:\/\//i.test(url)) return {url, owned:false};
    throw new Error('Riferimento immagine da verificare con il Master.');
  }
  const client=getCampaignClient();
  const result=await client.media(url);
  if(signal.aborted||session!==getBackendSessionToken()){
    client.releaseMedia(result);throw new Error('Sessione cambiata.');
  }
  return {url:result,owned:true};
}
