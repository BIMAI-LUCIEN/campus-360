import { expoClient } from '@better-auth/expo/client';
import { emailOTPClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';

import { publicEnv } from '../../config/env';
import { mapServerPaymentStatus, type PaymentStatus } from '../wallet/paymentStatus';

export type StudentSession = {
  user: {
    id: string;
    email?: string;
    name?: string;
    role?: string;
    phone?: string;
    whatsappPhone?: string;
    university?: string;
    faculty?: string;
    level?: string;
    skills?: string[];
  };
};

export type StudentProfile = {
  id: string;
  email?: string;
  name: string;
  role: string;
  phone?: string;
  whatsappPhone?: string;
  university?: string;
  faculty?: string;
  level?: string;
  skills?: string[];
};

/** Partial update: omitted or empty fields keep their current server value. */
export type StudentProfileUpdateInput = {
  name?: string;
  phone?: string;
  whatsappPhone?: string;
  university?: string;
  faculty?: string;
  level?: string;
  skills?: string[];
};

export type StudentAccount = {
  user: StudentProfile;
  wallet: { balanceCoins: number; /** Part that only pays for applications. */ bonusCoins?: number; iaCredits: number; reportCredits: number; freeLaunch?: boolean; freeLaunchUntil?: string | null };
  purchasedDocumentIds: string[];
  purchasedPackIds: string[];
  transactions: Array<{
    id: string;
    amount_coins: number;
    type: 'topup' | 'purchase' | 'withdrawal' | 'commission' | 'report' | 'contribution_reward' | 'pack_purchase' | 'pass_purchase' | 'bonus';
    status: 'success' | 'pending' | 'failed';
    reference_id?: string | null;
    reference_title?: string | null;
    reference_kind?: 'document' | 'pack' | null;
    created_at: string;
  }>;
};

export type AuthCapabilities = {
  passwordReset: boolean;
  /** Email OTP verification at sign-up (only when the server can send emails). */
  emailOtp?: boolean;
  google: boolean;
};

const IPV4_RE = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/;

// Builds the dev backend URL for a given host. Plain LAN IPv4 hosts talk
// directly to admin-app on port 3001. Anything else (a tunnel hostname like
// `xxxx.exp.direct`, used when the phone can't reach the dev machine's LAN
// IP directly — e.g. mobile-hotspot client isolation) has no reachable
// :3001 port from the client's perspective, so we instead reuse the SAME
// origin: Metro's dev server (metro.config.js) proxies /api and /auth
// through to localhost:3001 for us, so a single tunneled port covers both
// the JS bundle and the backend.
const resolveDevBackendUrl = (host: string) => {
  if (!host) return null;
  if (host === 'localhost' || host === '127.0.0.1') return null;
  if (IPV4_RE.test(host)) return `http://${host}:3001`;
  return `https://${host}`;
};

const getDevBackendUrl = () => {
  try {
    const hostUri =
      Constants.expoConfig?.hostUri ||
      (Constants as any).manifest2?.extra?.expoGoLaunchQueryParams?.hostUri;
    if (hostUri) {
      const host = hostUri.split(':')[0];
      const resolved = resolveDevBackendUrl(host);
      if (resolved) return resolved;
    }
  } catch (e) {
    console.warn('[auth] Failed to detect dev backend URL via Constants:', e);
  }

  try {
    const url = Linking.createURL('/');
    if (url) {
      const parsed = Linking.parse(url);
      const resolved = resolveDevBackendUrl(parsed.hostname ?? '');
      if (resolved) return resolved;
    }
  } catch (e) {
    console.warn('[auth] Failed to detect dev backend URL via Linking:', e);
  }

  return null;
};

const getAuthBaseUrl = () => {
  if (typeof __DEV__ !== 'undefined' && __DEV__ && Platform.OS !== 'web') {
    const devUrl = getDevBackendUrl();
    if (devUrl) {
      console.log('[auth] Detected local dev backend URL:', devUrl);
      return devUrl;
    }
  }

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      const current = window.location;
      // If we are running the frontend locally, we should default to the local backend on port 3001
      const isLocalhost = current.hostname === 'localhost' || current.hostname === '127.0.0.1';
      const isLocalLan = current.hostname.startsWith('192.168.') || 
                         current.hostname.startsWith('10.') || 
                         current.hostname.startsWith('172.');
      
      const baseUrlString = (isLocalhost || isLocalLan)
        ? `http://${current.hostname}:3001`
        : (publicEnv.authWebUrl || publicEnv.authUrl);

      const base = new URL(baseUrlString);

      // Only rewrite the host when the configured base is a loopback address.
      // Otherwise the URL might legitimately be production (e.g. campus-360.fr)
      // and we must NOT swap its host.
      if ((base.hostname === 'localhost' || base.hostname === '127.0.0.1') &&
          current.hostname !== 'localhost' && current.hostname !== '127.0.0.1') {
        base.hostname = current.hostname;
        base.protocol = current.protocol;
        if (current.port) {
          base.port = current.port === '8081' ? '3001' : current.port;
        }
      }
      return base.toString().replace(/\/$/, '');
    } catch {
      // Fall through to the static env value.
    }
  }
  return (Platform.OS === 'web' ? publicEnv.authWebUrl : publicEnv.authUrl).replace(/\/$/, '');
};

export const authBaseUrl = getAuthBaseUrl();

// Base URL that actually serves the static web assets bundled with admin-app
// (notably `pdf-viewer.html`, the PDF.js shell used by the in-app reader).
// On native production builds `authBaseUrl` resolves to mobile-api
// (api.campus360b.site) which does NOT host these files — using it there makes
// the reader WebView 404 and stay blank. This always resolves to the admin-app
// origin (authWebUrl) so the viewer works on real devices.
const getAuthWebBaseUrl = () => {
  // In dev on a physical device, the detected dev backend (port 3001) IS
  // admin-app, which serves pdf-viewer.html — reuse it.
  if (typeof __DEV__ !== 'undefined' && __DEV__ && Platform.OS !== 'web') {
    const devUrl = getDevBackendUrl();
    if (devUrl) {
      return devUrl;
    }
  }

  // On web, the existing base-url logic already resolves to the admin-app
  // origin (authWebUrl / localhost:3001), so reuse it verbatim.
  if (Platform.OS === 'web') {
    return authBaseUrl;
  }

  // Native production: always point at the admin-app web origin.
  return (publicEnv.authWebUrl || publicEnv.authUrl).replace(/\/$/, '');
};

export const authWebBaseUrl = getAuthWebBaseUrl();

// The document files, sources and cited-assistant routes only exist in mobile-api.
// In development the default backend is recruiter-web (:3001), so these calls go
// to the local mobile-api (:3002); in production api.campus360b.site is mobile-api.
const getMobileApiBaseUrl = () => {
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    const devUrl = Platform.OS === 'web' ? authBaseUrl : getDevBackendUrl();
    if (devUrl) {
      try {
        const url = new URL(devUrl);
        if (url.port === '3001') {
          url.port = '3002';
          return url.toString().replace(/\/$/, '');
        }
      } catch {
        // Fall through to production.
      }
    }
  }
  return publicEnv.authUrl.replace(/\/$/, '');
};

export const mobileApiBaseUrl = getMobileApiBaseUrl();

// Uploads go to the files host (the VPS). In development, the local mobile-api stores them.
export const filesBaseUrl =
  typeof __DEV__ !== 'undefined' && __DEV__ && mobileApiBaseUrl !== publicEnv.authUrl.replace(/\/$/, '')
    ? mobileApiBaseUrl
    : publicEnv.filesUrl.replace(/\/$/, '');

const memoryStore: Record<string, string> = {};

// Pre-hydrate memory store from SecureStore asynchronously
const hydratePromise = (async () => {
  if (Platform.OS === 'web') return;
  try {
    const [token, user, cookie] = await Promise.all([
      SecureStore.getItemAsync('campus-bordes_session_token').catch(() => null),
      SecureStore.getItemAsync('campus-bordes_user').catch(() => null),
      SecureStore.getItemAsync('campus-bordes_better-auth.session_token').catch(() => null),
    ]);
    if (token) memoryStore['campus-bordes_session_token'] = token;
    if (user) memoryStore['campus-bordes_user'] = user;
    if (cookie) memoryStore['campus-bordes_better-auth.session_token'] = cookie;
  } catch (err) {
    console.warn('[auth] storage hydration warning:', err);
  }
})();

export const authStorage = {
  getItem: (key: string): string | null => {
    if (Platform.OS === 'web') {
      try {
        return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
      } catch {
        return null;
      }
    }
    return memoryStore[key] ?? null;
  },
  setItem: (key: string, value: string): void => {
    memoryStore[key] = value;
    if (Platform.OS === 'web') {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(key, value);
        }
      } catch {}
      return;
    }
    SecureStore.setItemAsync(key, value).catch(() => {});
  },
  getItemAsync: async (key: string): Promise<string | null> => {
    if (memoryStore[key]) return memoryStore[key];
    if (Platform.OS === 'web') {
      try {
        return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
      } catch {
        return null;
      }
    }
    const val = await SecureStore.getItemAsync(key).catch(() => null);
    if (val) memoryStore[key] = val;
    return val;
  },
  setItemAsync: async (key: string, value: string): Promise<void> => {
    memoryStore[key] = value;
    if (Platform.OS === 'web') {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(key, value);
        }
      } catch {}
      return;
    }
    await SecureStore.setItemAsync(key, value).catch(() => {});
  },
  deleteItemAsync: async (key: string): Promise<void> => {
    delete memoryStore[key];
    if (Platform.OS === 'web') {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem(key);
        }
      } catch {}
      return;
    }
    await SecureStore.deleteItemAsync(key).catch(() => {});
  },
};

export const authClient = createAuthClient({
  baseURL: authBaseUrl,
  plugins: [
    emailOTPClient(),
    ...(Platform.OS === 'web'
      ? []
      : [
          expoClient({
            scheme: 'campus360',
            storagePrefix: 'campus-bordes',
            storage: authStorage,
          }),
        ]),
  ],
});

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'E-mail ou mot de passe incorrect.',
  INVALID_EMAIL: 'Adresse e-mail invalide.',
  USER_ALREADY_EXISTS: 'Un compte existe déjà avec cet e-mail.',
  PASSWORD_TOO_SHORT: 'Mot de passe trop court.',
};

const errorMessage = (error: { message?: string; code?: string } | null | undefined) =>
  (error?.code && AUTH_ERROR_MESSAGES[error.code])
  || (error?.message === 'Invalid email or password' ? AUTH_ERROR_MESSAGES.INVALID_EMAIL_OR_PASSWORD : '')
  || error?.message || error?.code || 'Connexion impossible.';

/** Thrown when the account exists but its email must first be confirmed with an OTP. */
export class EmailVerificationRequiredError extends Error {
  constructor(readonly email: string) {
    super('Confirme ton adresse email avec le code reçu.');
    this.name = 'EmailVerificationRequiredError';
  }
}

const OTP_ERROR_MESSAGES: Record<string, string> = {
  INVALID_OTP: 'Code incorrect. Vérifie les 6 chiffres reçus par email.',
  OTP_EXPIRED: 'Ce code a expiré. Demande un nouveau code.',
  TOO_MANY_ATTEMPTS: 'Trop de tentatives. Demande un nouveau code.',
  USER_NOT_FOUND: 'Aucun compte ne correspond à cet email.',
};

const otpErrorMessage = (error: { message?: string; code?: string; status?: number } | null | undefined) => {
  if (error?.status === 429) return 'Trop de demandes. Patiente une minute avant de réessayer.';
  return (error?.code && OTP_ERROR_MESSAGES[error.code]) || errorMessage(error);
};

const persistSessionPayload = async (payload: { token?: string | null; session?: { token?: string } | null; user?: unknown }) => {
  const token = payload.token || payload.session?.token;
  if (token) await authStorage.setItemAsync('campus-bordes_session_token', token);
  if (payload.user) await authStorage.setItemAsync('campus-bordes_user', JSON.stringify(payload.user));
};

const SERVICE_UNAVAILABLE_MESSAGE = 'Service momentanément indisponible. Vérifie ta connexion et réessaie.';

// A 5xx / network failure must surface as an error: never open a fake local session.
const isServiceUnavailable = (message: string) => {
  const text = message.toLowerCase();
  return text.includes('momentan') || text.includes('indisponible') || text.includes('500') || text.includes('network');
};

const loadSession = async (): Promise<StudentSession | null> => {
  await hydratePromise.catch(() => {});
  try {
    const result = await authClient.getSession();
    if (!result.error && result.data?.user) {
      const sessionData = result.data as any;
      if (sessionData.session?.token) {
        await authStorage.setItemAsync('campus-bordes_session_token', sessionData.session.token);
      }
      await authStorage.setItemAsync('campus-bordes_user', JSON.stringify(result.data.user));
      return { user: result.data.user as StudentSession['user'] };
    }
  } catch (err) {
    // Network failure: the cached session keeps the app usable offline.
    console.warn('[auth] getSession fetch failed, checking local storage cache:', err);
  }

  // The API (Bearer token) says whether the stored session is still valid: a 401
  // (expired, revoked, account deleted) drops the cached identity and the student
  // signs in again. A network failure keeps the cached session for offline use.
  const probe = await authFetchRaw('/api/mobile/account').catch(() => null);
  if (probe && probe.status === 401) {
    await authStorage.deleteItemAsync('campus-bordes_session_token').catch(() => {});
    await authStorage.deleteItemAsync('campus-bordes_user').catch(() => {});
    await authStorage.deleteItemAsync('campus-bordes_better-auth.session_token').catch(() => {});
    return null;
  }

  return loadCachedStudentSession();
};

/** Session saved on the phone, without any network call: opens the app at once at launch. */
export const loadCachedStudentSession = async (): Promise<StudentSession | null> => {
  await hydratePromise.catch(() => {});
  const storedUser = (await authStorage.getItemAsync('campus-bordes_user')) || authStorage.getItem('campus-bordes_user');
  const storedToken = (await authStorage.getItemAsync('campus-bordes_session_token')) || authStorage.getItem('campus-bordes_session_token');
  if (storedUser && storedToken) {
    try {
      const user = JSON.parse(storedUser);
      return { user: user as StudentSession['user'] };
    } catch {}
  }

  return null;
};

export const loadStudentSession = loadSession;

export const signInStudent = async (email: string, password: string) => {
  try {
    const result = await authClient.signIn.email({ email, password });
    if (!result.error && result.data?.user) {
      const payload = result.data as any;
      if (payload.token) {
        await authStorage.setItemAsync('campus-bordes_session_token', payload.token);
      } else if (payload.session?.token) {
        await authStorage.setItemAsync('campus-bordes_session_token', payload.session.token);
      }
      await authStorage.setItemAsync('campus-bordes_user', JSON.stringify(result.data.user));
      return { user: result.data.user as StudentSession['user'] };
    }
    if (result.error) {
      // Unverified account: the server has just emailed a fresh OTP (sendOnSignIn).
      if (result.error.code === 'EMAIL_NOT_VERIFIED') {
        // The server does not send a code on this blocked attempt, so request one now.
        await authClient.emailOtp.sendVerificationOtp({ email, type: 'email-verification' }).catch(() => undefined);
        throw new EmailVerificationRequiredError(email);
      }
      const msg = errorMessage(result.error);
      throw new Error(isServiceUnavailable(msg) ? SERVICE_UNAVAILABLE_MESSAGE : msg);
    }
  } catch (err) {
    if (err instanceof EmailVerificationRequiredError) throw err;
    const errText = err instanceof Error ? err.message : String(err);
    throw new Error(isServiceUnavailable(errText) ? SERVICE_UNAVAILABLE_MESSAGE : errText);
  }
  throw new Error('Connexion impossible.');
};

export const signInWithGoogle = async () => {
  const result = await authClient.signIn.social({
    provider: 'google',
    callbackURL: 'campus360://',
  });
  if (result?.error) throw new Error(errorMessage(result.error));
  return loadSession();
};

export const signUpStudent = async (
  email: string,
  password: string,
  name: string,
  extra?: {
    phone?: string;
    whatsappPhone?: string;
    university?: string;
    faculty?: string;
    level?: string;
  },
  options?: { requireEmailVerification?: boolean },
) => {
  try {
    const result = await authClient.signUp.email({
      email,
      password,
      name,
      ...extra,
      callbackURL: 'campus360://',
    } as any);
    if (!result.error && result.data?.user) {
      const payload = result.data as any;
      // A 6-digit code has been emailed: the session only starts once it is confirmed.
      if (options?.requireEmailVerification && !payload.user?.emailVerified) {
        return null;
      }
      await persistSessionPayload(payload);
      return { user: result.data.user as StudentSession['user'] };
    }
    if (result.error) {
      const msg = errorMessage(result.error);
      throw new Error(isServiceUnavailable(msg) ? SERVICE_UNAVAILABLE_MESSAGE : msg);
    }
  } catch (err) {
    const errText = err instanceof Error ? err.message : String(err);
    throw new Error(isServiceUnavailable(errText) ? SERVICE_UNAVAILABLE_MESSAGE : errText);
  }
  throw new Error('Création du compte impossible.');
};

const normalizeOtp = (otp: string) => otp.replace(/\D/g, '').slice(0, 6);

/** Confirms the email with the 6-digit code and opens the session. */
export const verifyStudentEmailOtp = async (email: string, otp: string) => {
  const result = await authClient.emailOtp.verifyEmail({ email, otp: normalizeOtp(otp) });
  if (result.error) throw new Error(otpErrorMessage(result.error));
  const payload = result.data as { token?: string | null; user?: StudentSession['user'] } | null;
  if (payload) await persistSessionPayload(payload);
  if (payload?.token && payload.user) return { user: payload.user };
  // Verified but no auto sign-in: fall back to whatever session the client now holds.
  return loadSession();
};

/** Sends a new email verification code. */
export const resendStudentEmailOtp = async (email: string) => {
  const result = await authClient.emailOtp.sendVerificationOtp({ email, type: 'email-verification' });
  if (result.error) throw new Error(otpErrorMessage(result.error));
};

/** Step 1 of password reset: emails a 6-digit code (same response whether or not the account exists). */
export const requestStudentPasswordReset = async (email: string) => {
  const result = await authClient.emailOtp.requestPasswordReset({ email });
  if (result.error) throw new Error(otpErrorMessage(result.error));
};

/** Step 2 of password reset: checks the emailed code WITHOUT consuming it (it is needed again in step 3). */
export const checkStudentPasswordResetOtp = async (email: string, otp: string) => {
  const result = await authClient.emailOtp.checkVerificationOtp({ email, type: 'forget-password', otp: normalizeOtp(otp) });
  if (result.error) throw new Error(otpErrorMessage(result.error));
};

/** Step 3 of password reset: code + new password. */
export const resetStudentPassword = async (email: string, otp: string, newPassword: string) => {
  const result = await authClient.emailOtp.resetPassword({ email, otp: normalizeOtp(otp), password: newPassword });
  if (result.error) throw new Error(otpErrorMessage(result.error));
};

export const changeStudentPassword = async (currentPassword: string, newPassword: string) => {
  const result = await authClient.changePassword({
    newPassword,
    currentPassword,
    revokeOtherSessions: false,
  });
  if (result.error) throw new Error(errorMessage(result.error));
};

export const getAuthCapabilities = async (): Promise<AuthCapabilities> =>
  (await fetch(`${mobileApiBaseUrl}/api/mobile/auth-capabilities`)).json() as Promise<AuthCapabilities>;

export const deleteStudentAccount = async (): Promise<void> => {
  await mobileApiFetch('/api/mobile/account', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: 'SUPPRIMER' }),
  });
};

export const clearStudentSession = async () => {
  await authStorage.deleteItemAsync('campus-bordes_session_token');
  await authStorage.deleteItemAsync('campus-bordes_user');
  await authStorage.deleteItemAsync('campus-bordes_better-auth.session_token');
  const result = await authClient.signOut().catch(() => null);
  if (result?.error) throw new Error(errorMessage(result.error));
};

// Raw variant that never throws on a non-2xx response — callers that need to
// branch on the actual status code (e.g. 403 CREDITS_EXHAUSTED vs a generic
// failure) should use this instead of `authFetch`, which always throws.
// Session headers (Bearer + cookie) for any backend that shares the auth database.
const buildAuthHeaders = async (base?: HeadersInit, json = true): Promise<Headers> => {
  const headers = new Headers(base);
  if (json) headers.set('Content-Type', headers.get('Content-Type') ?? 'application/json');

  let token = authStorage.getItem('campus-bordes_session_token');
  if (!token && Platform.OS !== 'web') {
    token = (await authStorage.getItemAsync('campus-bordes_session_token')) || (await authStorage.getItemAsync('campus-bordes_better-auth.session_token'));
  }

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (Platform.OS !== 'web') {
    const cookie = await authClient.getCookie();
    if (cookie) {
      headers.set('Cookie', cookie);
    } else if (token) {
      headers.set('Cookie', `better-auth.session_token=${token}; __Secure-better-auth.session_token=${token}`);
    }
    headers.set('Expo-Origin', 'campus360://');
  } else if (token) {
    headers.set('Cookie', `better-auth.session_token=${token}; __Secure-better-auth.session_token=${token}`);
  }
  return headers;
};

export const getAuthHeaders = async (): Promise<Record<string, string>> => {
  const record: Record<string, string> = {};
  (await buildAuthHeaders(undefined, false)).forEach((value, key) => {
    record[key] = value;
  });
  return record;
};

// Like authFetchRaw, against an explicit backend. Multipart bodies keep their own content type.
// Reads give up after this delay so screens show an error and a retry instead of an endless spinner.
// Writes and AI generations are left without a limit: they can legitimately take longer.
const READ_TIMEOUT_MS = 45_000;

export const authFetchRawAt = async (baseUrl: string, path: string, init: RequestInit = {}) => {
  const isMultipart = typeof FormData !== 'undefined' && init.body instanceof FormData;
  const isRead = !init.method || init.method.toUpperCase() === 'GET';
  const controller = isRead && !init.signal && typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), READ_TIMEOUT_MS) : null;
  try {
    return await fetch(`${baseUrl}${path}`, {
      ...init,
      ...(controller ? { signal: controller.signal } : {}),
      headers: await buildAuthHeaders(init.headers, !isMultipart),
      credentials: 'include',
    });
  } catch (error) {
    if (controller?.signal.aborted) throw new Error('Le serveur met trop de temps à répondre. Réessaie dans un instant.');
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
};

export const baseUrlFor = (path: string): string => {
  if (path.startsWith('/api/mobile/') || path.startsWith('/api/ai/')) {
    return mobileApiBaseUrl;
  }
  return authBaseUrl;
};

export const authFetchRaw = async (path: string, init: RequestInit = {}) =>
  authFetchRawAt(baseUrlFor(path), path, init);

// authFetch against mobile-api (documents editor: sections, exports, files, sources).
export const mobileApiFetch = async (path: string, init: RequestInit = {}) => {
  const response = await authFetchRawAt(mobileApiBaseUrl, path, init);
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(payload?.error || `Erreur serveur (${response.status}).`);
  }
  return response;
};

export const authFetch = async (path: string, init: RequestInit = {}) => {
  const response = await authFetchRaw(path, init);
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(payload?.error || `Erreur serveur (${response.status}).`);
  }
  return response;
};

// Errors propagate: the caller keeps the last known state instead of showing a fake account.
export const getStudentAccount = async (): Promise<StudentAccount> => {
  const res = await authFetch('/api/mobile/account');
  return (await res.json()) as StudentAccount;
};

export const updateStudentProfile = async (input: StudentProfileUpdateInput): Promise<StudentProfile> => {
  let res: Response;
  try {
    res = await authFetchRaw('/api/mobile/account', {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  } catch (err) {
    console.warn('[auth] updateStudentProfile fallback to local cache:', err);
    // Offline: merge the provided fields into the cached profile. Never invent an identity.
    let cached: StudentProfile | null = null;
    try {
      const raw = authStorage.getItem('campus-bordes_user');
      cached = raw ? (JSON.parse(raw) as StudentProfile) : null;
    } catch {
      cached = null;
    }
    if (!cached) throw err;
    const provided = Object.fromEntries(
      Object.entries(input).filter(([, value]) => value !== undefined && value !== ''),
    ) as Partial<StudentProfile>;
    const updated: StudentProfile = { ...cached, ...provided };
    await authStorage.setItemAsync('campus-bordes_user', JSON.stringify(updated));
    return updated;
  }
  // The server answered: a refusal (invalid field, expired session…) is an error, not a
  // local save the student would believe was sent.
  if (!res.ok) {
    const payload = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error || `Erreur serveur (${res.status}).`);
  }
  const updated = (await res.json()) as StudentProfile;
  await authStorage.setItemAsync('campus-bordes_user', JSON.stringify(updated)).catch(() => {});
  return updated;
};

/** Ends the onboarding server-side: stores skills for job alerts and triggers the welcome message. */
export const completeStudentOnboarding = async (skills: string[]) => {
  await authFetch('/api/mobile/onboarding/complete', {
    method: 'POST',
    body: JSON.stringify({ skills }),
  });
};

export const topUpStudentWallet = async (amountCoins: number, providerName: string, phoneNumber?: string) =>
  (await authFetch('/api/mobile/wallet/topup', {
    method: 'POST',
    body: JSON.stringify({ amountCoins, providerName, phoneNumber }),
  })).json() as Promise<{ reference: string; status: string; paymentUrl?: string; debitedAmount?: number }>;

export const checkTopUpStatus = async (reference: string): Promise<{ status: PaymentStatus; balanceCoins?: number; failureMessage?: string }> => {
  const data = (await (await authFetch(`/api/mobile/wallet/topup/${encodeURIComponent(reference)}`, {
    method: 'GET',
  })).json()) as { status?: unknown; balanceCoins?: number; failureMessage?: string };
  return { status: mapServerPaymentStatus(data.status), balanceCoins: data.balanceCoins, failureMessage: data.failureMessage };
};

export const purchaseIaPack = async (packId: 'micro' | 'standard' | 'boost') =>
  (await authFetch('/api/mobile/ia-packs/purchase', {
    method: 'POST',
    body: JSON.stringify({ packId }),
  })).json() as Promise<{ ok: boolean; balanceCoins: number; iaCredits: number }>;

export type InboxNotification = {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  createdAt: string;
  read: boolean;
};

/** The student's notifications kept by the server (survive a restart, shown even without push). */
export const fetchNotificationsInbox = async (): Promise<{ notifications: InboxNotification[]; unread: number }> => {
  const response = await authFetch('/api/mobile/notifications');
  return (await response.json()) as { notifications: InboxNotification[]; unread: number };
};

export const markNotificationsRead = async (ids?: string[]) => {
  await authFetchRaw('/api/mobile/notifications', {
    method: 'PATCH',
    body: JSON.stringify(ids?.length ? { ids } : { all: true }),
  }).catch(() => undefined);
};

export const clearNotificationsInbox = async () => {
  await authFetchRaw('/api/mobile/notifications', { method: 'DELETE' }).catch(() => undefined);
};

/** Sign-out: this device stops receiving the account's notifications (best effort). */
export const unregisterPushToken = async (pushToken: string) => {
  await authFetchRaw('/api/mobile/notifications/register', {
    method: 'DELETE',
    body: JSON.stringify({ pushToken }),
  }).catch(() => undefined);
};

export const registerPushToken = async (
  pushToken: string,
  deviceName?: string,
  deviceType?: 'ios' | 'android' | 'web'
) =>
  (await authFetch('/api/mobile/notifications/register', {
    method: 'POST',
    body: JSON.stringify({ pushToken, deviceName, deviceType }),
  })).json() as Promise<{ ok: boolean }>;

export const fetchRemindersEnabled = async (): Promise<boolean> =>
  ((await (await authFetch('/api/mobile/notifications/preferences')).json()) as { reminders: boolean }).reminders;

export const saveRemindersEnabled = async (reminders: boolean): Promise<void> => {
  await authFetch('/api/mobile/notifications/preferences', { method: 'PATCH', body: JSON.stringify({ reminders }) });
};

export type PushTestResult = {
  ok: boolean;
  tokenCount: number;
  delivered: number;
  removedInvalid: number;
  errors: string[];
  error?: string;
};

export const sendTestPushNotification = async (): Promise<PushTestResult> => {
  const res = await authFetchRaw('/api/mobile/notifications/test', { method: 'POST' });
  const data = (await res.json().catch(() => null)) as Partial<PushTestResult> | null;
  if (!res.ok) {
    throw new Error(data?.error || `Impossible d’envoyer la notification test (HTTP ${res.status}).`);
  }
  return {
    ok: Boolean(data?.ok),
    tokenCount: Number(data?.tokenCount ?? 0),
    delivered: Number(data?.delivered ?? 0),
    removedInvalid: Number(data?.removedInvalid ?? 0),
    errors: Array.isArray(data?.errors) ? data.errors.map(String) : [],
  };
};
