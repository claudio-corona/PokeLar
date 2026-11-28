import firebaseConfig from '../../firebase-applet-config.json';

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

export const MASTER_ADMIN_EMAIL = 'claudio.corona.1@gmail.com';

export interface AuthUser {
  uid: string;
  dbId?: number;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  role: 'master' | 'trainer';
  trainerId: number | null;
}

export const SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/spreadsheets'
];

export const GOOGLE_OAUTH_CLIENT_ID =
  (import.meta as any)?.env?.VITE_GOOGLE_OAUTH_CLIENT_ID ||
  (firebaseConfig as { oAuthClientId?: string }).oAuthClientId ||
  '939731658661-v6dgnrcjgueae90ii4p3gfve0uv2999q.apps.googleusercontent.com';

const LAST_USER_HINT_KEY = 'pokelar_google_user_hint_v2';

let isSigningIn = false;
// Token mantenuti esclusivamente in memoria JS (mai in localStorage/sessionStorage)
let currentAuthUser: AuthUser | null = null;
let cachedAccessToken: string | null = null;
let tokenExpiresAt = 0;
let backendSessionToken: string | null = null;
let initialAssignedTrainerBundle: any = null;
let pendingRenewalPromise: Promise<string | null> | null = null;
let lastAutoRenewAttemptAt = 0;

type TokenListener = (token: string | null) => void;
type AuthListener = (user: AuthUser | null, token: string | null) => void;

const tokenListeners = new Set<TokenListener>();
const authListeners = new Set<AuthListener>();

// Rimuove eventuali vecchi token persistiti
if (typeof window !== 'undefined') {
  try {
    localStorage.removeItem('pokelar_cached_access_token');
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

function notifyAuthListeners(user: AuthUser | null, token: string | null) {
  authListeners.forEach((listener) => {
    try {
      listener(user, token);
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

export const getBackendSessionToken = (): string | null => backendSessionToken;

export const getInitialAssignedTrainerBundle = (): any => initialAssignedTrainerBundle;

export const isCurrentUserMaster = (): boolean => {
  if (!currentAuthUser || !currentAuthUser.emailVerified || !currentAuthUser.email) return false;
  if (currentAuthUser.role === 'master') return true;
  return currentAuthUser.email.trim().toLowerCase() === MASTER_ADMIN_EMAIL;
};

export const setCachedAccessToken = (token: string | null, expiresInSeconds: number = 3500) => {
  cachedAccessToken = token;
  tokenExpiresAt = token ? Date.now() + expiresInSeconds * 1000 : 0;
  notifyTokenListeners(cachedAccessToken);
};

export const invalidateAccessToken = () => {
  cachedAccessToken = null;
  tokenExpiresAt = 0;
  notifyTokenListeners(null);
};

export const getCachedAccessToken = (): string | null => {
  if (!cachedAccessToken) return null;
  if (tokenExpiresAt > 0 && Date.now() > tokenExpiresAt) {
    cachedAccessToken = null;
    tokenExpiresAt = 0;
    notifyTokenListeners(null);
    return null;
  }
  return cachedAccessToken;
};

export const needsTokenRenewal = (): boolean => {
  if (!currentAuthUser) return false;
  if (!cachedAccessToken) return true;
  if (tokenExpiresAt > 0 && Date.now() > tokenExpiresAt - 8 * 60 * 1000) {
    return true;
  }
  return false;
};

async function waitForGsiOAuth(timeoutMs: number = 5000): Promise<NonNullable<NonNullable<NonNullable<Window['google']>['accounts']>['oauth2']>> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const oauth2 = typeof window !== 'undefined' ? window.google?.accounts?.oauth2 : undefined;
    if (oauth2?.initTokenClient) {
      return oauth2;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Servizio Google Identity Services non ancora caricato. Ricarica la pagina e riprova.');
}

async function requestGsiAccessToken(options: {
  prompt?: string;
  hint?: string;
  timeoutMs?: number;
}): Promise<{ accessToken: string; expiresIn: number }> {
  const oauth2 = await waitForGsiOAuth();
  return new Promise((resolve, reject) => {
    let settled = false;
    const timeout = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('Timeout durante la finestra di accesso Google.'));
      }
    }, options.timeoutMs ?? 45000);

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
              new Error(
                resp?.error_description || resp?.error || 'Autorizzazione Google annullata.'
              )
            );
          }
        },
        error_callback: (err) => {
          window.clearTimeout(timeout);
          if (settled) return;
          settled = true;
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

async function exchangeGoogleTokenWithBackendOrProfile(accessToken: string): Promise<AuthUser> {
  // 1. Prova sempre a verificare con il backend PHP Cloudways (/api/auth/google)
  try {
    const res = await fetch('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken })
    });
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      const data = await res.json();
      if (res.ok && data?.ok && data?.user) {
        backendSessionToken = data.sessionToken || null;
        initialAssignedTrainerBundle = data.trainer || null;
        return data.user as AuthUser;
      }
      if (res.status === 401 || res.status === 403) {
        throw new Error(data?.error || 'Autenticazione Google rifiutata dal server.');
      }
    }
  } catch (err: any) {
    // Se il server ha risposto esplicitamente 401/403 rilanciamo l'errore
    if (err?.message && String(err.message).includes('rifiutata')) {
      throw err;
    }
    // Altrimenti il backend PHP non è attivo (es. anteprima statica AI Studio): fallback su Google UserInfo
  }

  backendSessionToken = null;
  initialAssignedTrainerBundle = null;

  // 2. Verifica profilo direttamente tramite Google OAuth2 UserInfo API
  const uiRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!uiRes.ok) {
    throw new Error('Impossibile verificare il profilo Google.');
  }
  const profile = await uiRes.json();
  const email = profile.email ? String(profile.email).trim().toLowerCase() : null;
  const emailVerified = Boolean(profile.email_verified);
  if (!email || !emailVerified) {
    throw new Error('Account Google privo di email verificata.');
  }

  return {
    uid: String(profile.sub || email),
    email,
    displayName: profile.name ? String(profile.name) : email,
    photoURL: profile.picture ? String(profile.picture) : null,
    emailVerified: true,
    role: email === MASTER_ADMIN_EMAIL ? 'master' : 'trainer',
    trainerId: null
  };
}

function saveUserHint(email: string | null) {
  if (typeof localStorage === 'undefined') return;
  try {
    if (email) {
      localStorage.setItem(LAST_USER_HINT_KEY, email);
    } else {
      localStorage.removeItem(LAST_USER_HINT_KEY);
    }
  } catch {
    // ignore
  }
}

function getSavedUserHint(): string | undefined {
  if (typeof localStorage === 'undefined') return undefined;
  try {
    return localStorage.getItem(LAST_USER_HINT_KEY) || undefined;
  } catch {
    return undefined;
  }
}

export const renewGoogleAccessToken = async (): Promise<string | null> => {
  if (pendingRenewalPromise) {
    return pendingRenewalPromise;
  }

  const hint = currentAuthUser?.email || getSavedUserHint();
  if (!hint && !currentAuthUser) {
    return null;
  }

  pendingRenewalPromise = (async () => {
    try {
      const res = await requestGsiAccessToken({
        prompt: '',
        hint,
        timeoutMs: 15000
      });
      setCachedAccessToken(res.accessToken, res.expiresIn);
      if (!currentAuthUser) {
        const user = await exchangeGoogleTokenWithBackendOrProfile(res.accessToken);
        currentAuthUser = user;
        saveUserHint(user.email);
        notifyAuthListeners(user, res.accessToken);
      }
      return res.accessToken;
    } catch {
      return null;
    }
  })();

  try {
    return await pendingRenewalPromise;
  } finally {
    pendingRenewalPromise = null;
  }
};

// Rinnova automaticamente un token in scadenza all'interazione utente
if (typeof window !== 'undefined') {
  const handleUserGestureAutoRenew = (ev: Event) => {
    if (!currentAuthUser || isSigningIn || pendingRenewalPromise) return;
    if (!needsTokenRenewal()) return;

    const target = ev.target as HTMLElement | null;
    if (target?.closest?.('[data-skip-auto-renew="true"]')) {
      return;
    }

    const now = Date.now();
    if (now - lastAutoRenewAttemptAt < 45_000) return;
    lastAutoRenewAttemptAt = now;

    renewGoogleAccessToken().catch(() => {});
  };

  window.addEventListener('click', handleUserGestureAutoRenew, { passive: true });
}

export const initAuth = (
  onAuthSuccess?: (user: AuthUser, token: string | null) => void,
  onAuthFailure?: () => void
) => {
  const listener: AuthListener = (user, token) => {
    if (user) {
      onAuthSuccess?.(user, token);
    } else if (!isSigningIn) {
      onAuthFailure?.();
    }
  };
  authListeners.add(listener);

  // Stato immediato se già loggato in memoria; altrimenti tentativo silenzioso se hint presente
  if (currentAuthUser) {
    onAuthSuccess?.(currentAuthUser, getCachedAccessToken());
  } else {
    const savedHint = getSavedUserHint();
    if (savedHint) {
      renewGoogleAccessToken().then((tk) => {
        if (!tk && !currentAuthUser) {
          onAuthFailure?.();
        }
      });
    } else {
      onAuthFailure?.();
    }
  }

  return () => {
    authListeners.delete(listener);
  };
};

export const googleSignIn = async (
  forceConsent: boolean = false
): Promise<{ user: AuthUser; accessToken: string } | null> => {
  try {
    isSigningIn = true;
    const hint = !forceConsent ? currentAuthUser?.email || getSavedUserHint() : undefined;
    const prompt = forceConsent ? 'consent select_account' : hint ? '' : 'select_account';

    const { accessToken, expiresIn } = await requestGsiAccessToken({
      prompt,
      hint,
      timeoutMs: 60000
    });

    const user = await exchangeGoogleTokenWithBackendOrProfile(accessToken);
    currentAuthUser = user;
    saveUserHint(user.email);
    setCachedAccessToken(accessToken, expiresIn);
    notifyAuthListeners(user, accessToken);

    return { user, accessToken };
  } catch (error: any) {
    console.error('Google Sign In error:', error);
    throw error;
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = async (allowInteractiveRenew: boolean = false): Promise<string | null> => {
  const valid = getCachedAccessToken();
  if (valid) return valid;
  if (allowInteractiveRenew && currentAuthUser) {
    return await renewGoogleAccessToken();
  }
  return null;
};

export const logout = async () => {
  lastAutoRenewAttemptAt = 0;
  currentAuthUser = null;
  backendSessionToken = null;
  initialAssignedTrainerBundle = null;
  saveUserHint(null);
  invalidateAccessToken();
  notifyAuthListeners(null, null);
};
