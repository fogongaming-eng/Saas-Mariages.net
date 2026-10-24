// Liaison Google en un clic : flux « code d'autorisation » avec PKCE, état signé et lié à la session.
// Aucun secret n'est écrit dans les messages d'erreur ni renvoyé au navigateur.
import { createHash, randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { oauthSigningKey } from './crypto';
import { SHEET_HEADERS, SHEET_TAB } from './api';
import { GOOGLE_SERVICES, SERVICE_KEYS, scopesFor, type GoogleService } from './services';

export { GOOGLE_SERVICES, SERVICE_KEYS, type GoogleService };

const IDENTITY_SCOPES = ['openid', 'email'];
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';

export class GoogleOAuthError extends Error {
  constructor(public code: 'exchange_failed' | 'no_refresh_token' | 'bad_response') {
    super(`Liaison Google : ${code}`);
  }
}

export type Fetch = typeof fetch;

/** Garde uniquement les services connus, sans doublon, dans l'ordre du catalogue. */
export function parseServices(values: string[]): GoogleService[] {
  const wanted = new Set(values.flatMap((value) => value.split(/[\s,]+/)));
  return SERVICE_KEYS.filter((key) => wanted.has(key));
}

export function googleCredentials(env: Record<string, string | undefined> = process.env): { clientId: string; clientSecret: string } | null {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function redirectUri(baseUrl: string): string {
  return `${baseUrl.replace(/\/$/, '')}/api/google/callback`;
}

export function createPkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(48).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

export function newNonce(): string {
  return randomBytes(24).toString('base64url');
}

export function buildAuthUrl(p: { clientId: string; redirectUri: string; services: GoogleService[]; state: string; challenge: string; loginHint?: string | null }): string {
  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    client_id: p.clientId,
    redirect_uri: p.redirectUri,
    response_type: 'code',
    scope: [...IDENTITY_SCOPES, ...scopesFor(p.services)].join(' '),
    // Compte déjà connu (connexion avec Google) : Google le présélectionne, un clic de moins.
    ...(p.loginHint ? { login_hint: p.loginHint } : {}),
    state: p.state,
    code_challenge: p.challenge,
    code_challenge_method: 'S256',
    access_type: 'offline',
    prompt: 'consent', // sans cela Google ne renvoie le jeton durable qu'à la première autorisation
    include_granted_scopes: 'true', // ajouter un service plus tard sans tout refaire
  }).toString();
  return url.toString();
}

// ── État de l'autorisation, gardé dans un cookie signé (10 min) ──────────────────────────────

export type OAuthCookie = { uid: number; tid: number; services: GoogleService[]; nonce: string; verifier: string; next?: string };

export async function signOAuthCookie(payload: OAuthCookie, secret?: string): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('10 minutes')
    .sign(oauthSigningKey(secret ?? process.env.AUTH_SECRET));
}

export async function verifyOAuthCookie(token: string, secret?: string): Promise<OAuthCookie | null> {
  try {
    const { payload } = await jwtVerify(token, oauthSigningKey(secret ?? process.env.AUTH_SECRET), { algorithms: ['HS256'] });
    const { uid, tid, services, nonce, verifier, next } = payload as Partial<OAuthCookie>;
    if (typeof uid !== 'number' || typeof tid !== 'number' || typeof nonce !== 'string' || typeof verifier !== 'string' || !Array.isArray(services)) return null;
    return { uid, tid, nonce, verifier, services: parseServices(services.map(String)), ...(typeof next === 'string' && safeReturnPath(next) ? { next } : {}) };
  } catch {
    return null;
  }
}

// ── Échange du code, services accordés, révocation ──────────────────────────────────────────

export type TokenResult = { refreshToken: string | null; accessToken: string; scope: string; email: string | null };

function emailFromIdToken(idToken: unknown): string | null {
  if (typeof idToken !== 'string') return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8')) as { email?: unknown };
    return typeof payload.email === 'string' ? payload.email.slice(0, 200) : null;
  } catch {
    return null;
  }
}

export async function exchangeCode(
  p: { code: string; verifier: string; clientId: string; clientSecret: string; redirectUri: string },
  fetchImpl: Fetch = fetch,
): Promise<TokenResult> {
  let response: Response;
  try {
    response = await fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: p.code, code_verifier: p.verifier, client_id: p.clientId, client_secret: p.clientSecret,
        redirect_uri: p.redirectUri, grant_type: 'authorization_code',
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new GoogleOAuthError('exchange_failed');
  }
  if (!response.ok) throw new GoogleOAuthError('exchange_failed');
  let data: { access_token?: unknown; refresh_token?: unknown; scope?: unknown; id_token?: unknown };
  try { data = await response.json(); } catch { throw new GoogleOAuthError('bad_response'); }
  if (typeof data.access_token !== 'string' || typeof data.scope !== 'string') throw new GoogleOAuthError('bad_response');
  return {
    accessToken: data.access_token,
    refreshToken: typeof data.refresh_token === 'string' ? data.refresh_token : null,
    scope: data.scope,
    email: emailFromIdToken(data.id_token),
  };
}

/** Les services réellement accordés, relus depuis la réponse de Google (jamais supposés). */
export function grantedServices(scope: string): GoogleService[] {
  const granted = new Set(scope.split(/\s+/));
  return SERVICE_KEYS.filter((key) => (GOOGLE_SERVICES[key].accepts as readonly string[]).some((accepted) => granted.has(accepted)));
}

/** Retire l'accès côté Google. Ne lève jamais ; renvoie false si Google n'a pas confirmé. */
export async function revokeToken(token: string, fetchImpl: Fetch = fetch): Promise<boolean> {
  try {
    const response = await fetchImpl(REVOKE_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token }),
      signal: AbortSignal.timeout(10000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

// ── Fichiers créés au nom du prestataire (le prestataire n'a rien à copier) ────────────────────


export type Provisioned = { calendarId?: string; spreadsheetId?: string; documentId?: string; errors: string[] };

async function postJson(url: string, accessToken: string, body: unknown, fetchImpl: Fetch, method = 'POST'): Promise<Response | null> {
  try {
    return await fetchImpl(url, {
      method,
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    return null;
  }
}

/** Agenda principal ; tableur et document créés une seule fois (réutilisés si déjà connus). */
export async function provisionFiles(
  accessToken: string,
  services: GoogleService[],
  existing: { spreadsheetId?: string; documentId?: string } = {},
  fetchImpl: Fetch = fetch,
): Promise<Provisioned> {
  const out: Provisioned = { errors: [] };
  if (services.includes('calendar')) out.calendarId = 'primary';

  if (services.includes('sheets')) {
    if (existing.spreadsheetId) out.spreadsheetId = existing.spreadsheetId;
    else {
      const response = await postJson('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
        properties: { title: 'Aumatly — Demandes' }, sheets: [{ properties: { title: SHEET_TAB } }],
      }, fetchImpl);
      const created = response?.ok ? ((await response.json().catch(() => null)) as { spreadsheetId?: unknown } | null) : null;
      if (typeof created?.spreadsheetId === 'string') {
        out.spreadsheetId = created.spreadsheetId;
        await postJson(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(created.spreadsheetId)}/values/${encodeURIComponent(`${SHEET_TAB}!A1`)}?valueInputOption=RAW`, accessToken, { values: [SHEET_HEADERS] }, fetchImpl, 'PUT');
      } else out.errors.push('Sheets');
    }
  }

  if (services.includes('docs')) {
    if (existing.documentId) out.documentId = existing.documentId;
    else {
      const response = await postJson('https://docs.googleapis.com/v1/documents', accessToken, { title: 'Aumatly — Comptes rendus' }, fetchImpl);
      const created = response?.ok ? ((await response.json().catch(() => null)) as { documentId?: unknown } | null) : null;
      if (typeof created?.documentId === 'string') out.documentId = created.documentId;
      else out.errors.push('Docs');
    }
  }
  return out;
}

/** Page de retour après Google : uniquement une page de l'espace client (jamais un autre site). */
export function safeReturnPath(path: string | null | undefined): string | null {
  return path && /^\/dashboard(\/[\w\-/]*)?(\?[\w=&%-]*)?$/.test(path) ? path : null;
}
