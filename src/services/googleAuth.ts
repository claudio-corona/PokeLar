import type { AuthGateState, AuthUser, CloudTrainerBundle } from '../types/pokelar';
import { CampaignSessionClient, CampaignSessionError, type BoundCampaignClient, type Membership, type SessionState } from './campaignSession';

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            hint?: string;
            prompt?: string;
            callback: (response: {
              access_token?: string;
              expires_in?: number | string;
              error?: string;
              error_description?: string;
            }) => void;
            error_callback?: (err: { type?: string; message?: string }) => void;
          }) => {
            requestAccessToken: (overrideConfig?: { prompt?: string; hint?: string }) => void;
          };
        };
      };
    };
  }
}

export type { AuthUser, AuthGateState };

export const MASTER_ADMIN_EMAIL = 'claudio.corona.1@gmail.com';

// Google OAuth è usato esclusivamente per l'autenticazione identità
export const SCOPES = ['openid', 'email', 'profile'];

const CLOUDWAYS_OAUTH_CLIENT_ID =
  '939731658661-f3d40bqfs54jnsra14bahg7cbs9naals.apps.googleusercontent.com';
const PREVIEW_OAUTH_CLIENT_ID =
  '939731658661-v6dgnrcjgueae90ii4p3gfve0uv2999q.apps.googleusercontent.com';

function resolveGoogleOAuthClientId(): string {
  const envClientId = (import.meta as any)?.env?.VITE_GOOGLE_OAUTH_CLIENT_ID;
  if (typeof envClientId === 'string' && envClientId.trim() !== '') {
    return envClientId.trim();
  }
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (host === 'pokelar.coronaclaudio.com' || host.endsWith('.coronaclaudio.com')) {
      return CLOUDWAYS_OAUTH_CLIENT_ID;
    }
    if (host.endsWith('.run.app') || host === 'localhost' || host === '127.0.0.1') {
      return PREVIEW_OAUTH_CLIENT_ID;
    }
  }
  return CLOUDWAYS_OAUTH_CLIENT_ID;
}

export const GOOGLE_OAUTH_CLIENT_ID = resolveGoogleOAuthClientId();

const API_BASE = ((import.meta as any)?.env?.VITE_API_BASE_URL || '').replace(/\/+$/, '');

// Sessione mantenuta esclusivamente in memoria JS (nessun token o dato sensibile in localStorage)
let isSigningIn = false;

// A PWA reload would discard both a pending OAuth callback and the in-memory
// session, including the interval before the user selects a campaign.
export function canReloadForUpdate(): boolean {
  return !isSigningIn && !campaignSession.snapshot().session;
}
let currentAuthUser: AuthUser | null = null;
let currentAuthGate: AuthGateState | null = null;
let cachedGoogleAccessToken: string | null = null;
let tokenExpiresAt = 0;
// One immutable campaign binding for the lifetime of this document. Old
// service callbacks can never be redirected to another campaign.
export const campaignSession = new CampaignSessionClient((path,init)=>fetch(
  typeof path==='string'?API_BASE+path:path,init));
let boundClient: BoundCampaignClient | null = null;
let boundMembership: Membership | null = null;
let boundEpoch: number | null = null;
let backendSessionToken: string | null = null; // in-memory cache identity, not a bearer credential
export function getCampaignClient(): BoundCampaignClient {
  if(!boundClient||!backendSessionToken)throw new Error('Seleziona una campagna autorizzata.');
  return boundClient;
}
export function getCampaignMembership(): Membership | null { return boundMembership; }
export function activateCampaign(state:SessionState): void {
  const {session,selected,selectionEpoch}=state;
  if(!session||!selected)return;
  if(boundEpoch!==null){
    if(boundEpoch!==selectionEpoch)throw new Error('Ricarica PokéLar per cambiare contesto.');
    return;
  }
  boundEpoch=selectionEpoch;
  boundMembership=selected;
  boundClient=campaignSession.bindSelection(selectionEpoch);
  backendSessionToken='campaign:'+session.account.id+':'+selected.campaignId+':'+selected.revision+':'+selectionEpoch;
  currentAuthUser={uid:session.account.id,dbId:Number(session.account.id),email:session.account.email,
    displayName:session.account.displayName,photoURL:null,emailVerified:true,role:selected.role,
    status:'active',trainerId:selected.trainerId===null?null:Number(selected.trainerId)};
  currentAuthGate=null;
  notifyAuthListeners(currentAuthUser,getCachedAccessToken(),null);
}
campaignSession.subscribe(state=>{
  if(boundEpoch!==null&&(!state.selected||state.selectionEpoch!==boundEpoch)){
    boundClient=null;boundMembership=null;backendSessionToken=null;currentAuthUser=null;
    notifyAuthListeners(null,null,null);
  }
});
let initialAssignedTrainerBundle: CloudTrainerBundle | null = null;

type TokenListener = (token: string | null) => void;
type AuthListener = (user: AuthUser | null, token: string | null, gate: AuthGateState | null) => void;

const tokenListeners = new Set<TokenListener>();
const authListeners = new Set<AuthListener>();

// Pulizia eventuali vecchi residui legacy in browser storage
if (typeof window !== 'undefined') {
  try {
    [
      'pokelar_cached_access_token',
      'pokelar_cached_slots',
      'pokelar_cached_squad',
      'pokelar_cached_pokedex',
      'pokelar_cached_borsa',
      'pokelar_cached_trainer_status',
      'pokelar_master_encyclopedias_cache_v1',
      'pokelar_custom_trainer_avatar',
      'pokelar_screensaver_img',
      'pokelar_google_user_hint_v2'
    ].forEach((k) => {
      localStorage.removeItem(k);
    });
    sessionStorage.removeItem('pokelar_cached_access_token');
  } catch {
    // ignore
  }
}

function notifyTokenListeners(token: string | null) {
  tokenListeners.forEach((listener) => {
    try {
      listener(token);
    } catch (e) {
      console.warn('Token listener error:', e);
    }
  });
}

function notifyAuthListeners(user: AuthUser | null, token: string | null, gate: AuthGateState | null) {
  authListeners.forEach((listener) => {
    try {
      listener(user, token, gate);
    } catch (e) {
      console.warn('Auth listener error:', e);
    }
  });
}

export const subscribeAccessToken = (listener: TokenListener): (() => void) => {
  tokenListeners.add(listener);
  return () => {
    tokenListeners.delete(listener);
  };
};

export const getCurrentAuthUser = (): AuthUser | null => currentAuthUser;
export const getAuthGateState = (): AuthGateState | null => currentAuthGate;
export const getBackendSessionToken = (): string | null => backendSessionToken;
export const getInitialAssignedTrainerBundle = (): CloudTrainerBundle | null => initialAssignedTrainerBundle;

export const isCurrentUserMaster = (): boolean => {
  if (!currentAuthUser || !currentAuthUser.emailVerified || !currentAuthUser.email) return false;
  if (currentAuthUser.status !== 'active') return false;
  return currentAuthUser.role === 'master';
};

export const getCachedAccessToken = (): string | null => {
  if (!cachedGoogleAccessToken) return null;
  if (tokenExpiresAt > 0 && Date.now() > tokenExpiresAt) {
    cachedGoogleAccessToken = null;
    tokenExpiresAt = 0;
    notifyTokenListeners(null);
    return null;
  }
  return cachedGoogleAccessToken;
};

function setCachedGoogleAccessToken(token: string | null, expiresInSeconds: number = 3500) {
  cachedGoogleAccessToken = token;
  tokenExpiresAt = token ? Date.now() + expiresInSeconds * 1000 : 0;
  notifyTokenListeners(cachedGoogleAccessToken);
}

function getGsiOAuthSync() {
  return typeof window !== 'undefined' && window.google?.accounts?.oauth2?.initTokenClient
    ? window.google.accounts.oauth2
    : null;
}

async function waitForGsiOAuth(timeoutMs: number = 5000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const oauth2 = getGsiOAuthSync();
    if (oauth2) return oauth2;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Servizio Google Identity Services non ancora caricato. Ricarica la pagina e riprova.');
}

function invokeGsiTokenClient(
  oauth2: NonNullable<NonNullable<NonNullable<Window['google']>['accounts']>['oauth2']>,
  options: { prompt?: string; hint?: string; timeoutMs?: number }
): Promise<{ accessToken: string; expiresIn: number }> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timeout = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('Timeout durante la finestra di accesso Google.'));
      }
    }, options.timeoutMs ?? 60000);

    try {
      const client = oauth2.initTokenClient({
        client_id: GOOGLE_OAUTH_CLIENT_ID,
        scope: SCOPES.join(' '),
        hint: options.hint,
        prompt: options.prompt ?? '',
        callback: (resp) => {
          window.clearTimeout(timeout);
          if (settled) return;
          if (resp?.access_token) {
            settled = true;
            resolve({
              accessToken: resp.access_token,
              expiresIn: Number(resp.expires_in) || 3500
            });
          } else {
            settled = true;
            reject(
              new Error(resp?.error_description || resp?.error || 'Autorizzazione Google annullata.')
            );
          }
        },
        error_callback: (err) => {
          window.clearTimeout(timeout);
          if (settled) return;
          settled = true;
          if (err?.type === 'popup_failed_to_open') {
            reject(
              new Error(
                'Popup Google bloccato dal browser. Consenti i popup per questo sito e clicca di nuovo su Accedi.'
              )
            );
            return;
          }
          if (err?.type === 'popup_closed') {
            reject(new Error('Finestra di accesso Google chiusa prima del completamento.'));
            return;
          }
          reject(new Error(err?.message || err?.type || 'Finestra accesso Google chiusa.'));
        }
      });

      client.requestAccessToken({
        prompt: options.prompt ?? '',
        hint: options.hint
      });
    } catch (e: any) {
      window.clearTimeout(timeout);
      if (!settled) {
        settled = true;
        reject(e instanceof Error ? e : new Error('Errore avvio Google OAuth'));
      }
    }
  });
}

export function requestGsiAccessToken(options: {
  prompt?: string;
  hint?: string;
  timeoutMs?: number;
}): Promise<{ accessToken: string; expiresIn: number }> {
  const oauth2 = getGsiOAuthSync();
  if (oauth2) return invokeGsiTokenClient(oauth2, options);
  return waitForGsiOAuth().then((loaded) => invokeGsiTokenClient(loaded, options));
}

export const initAuth = (
  onAuthSuccess?: (user: AuthUser, token: string | null) => void,
  onAuthFailure?: (gate: AuthGateState | null) => void
) => {
  const listener: AuthListener = (user, token, gate) => {
    if(user)onAuthSuccess?.(user,token);
    else if(!isSigningIn)onAuthFailure?.(gate);
  };
  authListeners.add(listener);
  listener(currentAuthUser,getCachedAccessToken(),currentAuthGate);
  return ()=>{authListeners.delete(listener);};
};

export const googleSignIn = async (forceAccountSelect=false):Promise<{user:AuthUser|null;gate:AuthGateState|null;accessToken:string}> => {
  if(boundEpoch!==null)throw new Error('Esci e riaccedi per cambiare account.');
  isSigningIn=true;
  let accessToken='';
  try{
    await campaignSession.login(async()=>{
      const v=await requestGsiAccessToken({prompt:forceAccountSelect?'select_account':'select_account'});
      accessToken=v.accessToken;
      setCachedGoogleAccessToken(accessToken,v.expiresIn);
      return accessToken;
    });
    currentAuthGate=null;
    return {user:currentAuthUser,gate:null,accessToken};
  }catch(e){
    if(e instanceof CampaignSessionError&&['ACCOUNT_PENDING','ACCOUNT_DISABLED','ACCOUNT_REVOKED'].includes(e.code)){
      currentAuthGate={status:e.code==='ACCOUNT_DISABLED'?'disabled':e.code==='ACCOUNT_REVOKED'?'revoked':'pending',code:e.code,message:e.message};
      return {user:null,gate:currentAuthGate,accessToken};
    }
    throw e;
  }finally{isSigningIn=false;}
};
export const recheckPendingAuth=async()=>googleSignIn(false);
export const refreshSessionMe=async():Promise<{user:AuthUser|null;trainer:CloudTrainerBundle|null}>=>{
  await campaignSession.refresh();
  return {user:currentAuthUser,trainer:null};
};
export const logout=async()=>{
  const revocation=campaignSession.signOut();
  currentAuthUser=null;currentAuthGate=null;backendSessionToken=null;
  initialAssignedTrainerBundle=null;boundClient=null;boundMembership=null;
  setCachedGoogleAccessToken(null);notifyAuthListeners(null,null,null);
  // A new document prevents an old, delayed UI callback from writing under a
  // new membership. The bearer and all campaign data remain memory-only.
  if(boundEpoch!==null&&typeof window!=='undefined')window.location.reload();
  await revocation;
};
