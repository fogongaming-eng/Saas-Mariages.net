// Liaison Google en un clic : flux « code d'autorisation » avec PKCE, état signé et lié à la session.
// Aucun secret n'est écrit dans les messages d'erreur ni renvoyé au navigateur.
import { createHash, randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';
import { oauthSigningKey } from './crypto';
import { GOOGLE_SERVICES, SERVICE_KEYS, type GoogleService } from './services';
import { DATA_TABS, LEAD_HEADERS, MAIL_HEADERS } from './data-tabs';

export { GOOGLE_SERVICES, SERVICE_KEYS, type GoogleService };

const IDENTITY_SCOPES = ['openid', 'email'];
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';

export class GoogleOAuthError extends Error {
  constructor(public code: 'exchange_failed' | 'identity_failed' | 'no_refresh_token' | 'bad_response') {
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

export function buildAuthUrl(p: {
  clientId: string; redirectUri: string; services: GoogleService[]; state: string; challenge: string;
  /** Compte Google déjà choisi (liaison enchaînée après la connexion) : Google ne redemande pas lequel. */
  loginHint?: string;
}): string {
  const url = new URL(AUTH_URL);
  const params = new URLSearchParams({
    client_id: p.clientId,
    redirect_uri: p.redirectUri,
    response_type: 'code',
    scope: [...IDENTITY_SCOPES, ...p.services.map((service) => GOOGLE_SERVICES[service].scope)].join(' '),
    state: p.state,
    code_challenge: p.challenge,
    code_challenge_method: 'S256',
  });
  if (p.services.length === 0) {
    // Simple connexion : l'identité seule. Redemander les services déjà accordés (Gmail, Agenda…) ferait afficher
    // par Google l'écran « application non validée » à chaque connexion. Chacun choisit son propre compte.
    params.set('prompt', 'select_account');
  } else {
    params.set('access_type', 'offline');
    params.set('prompt', 'consent'); // sans cela Google ne renvoie le jeton durable qu'à la première autorisation
    params.set('include_granted_scopes', 'true'); // ajouter un service plus tard sans tout refaire
  }
  if (p.loginHint) params.set('login_hint', p.loginHint);
  url.search = params.toString();
  return url.toString();
}

// ── État de l'autorisation, gardé dans un cookie signé (10 min) ──────────────────────────────

export type OAuthCookie = {
  uid: number;
  tid: number;
  services: GoogleService[];
  nonce: string;
  verifier: string;
  gmailHistory?: 'recent' | 'all';
};

export type GoogleSignInCookie = {
  nonce: string;
  verifier: string;
  services: GoogleService[];
  gmailHistory: 'recent' | 'all';
  /** Portail unifié : origine de la porte d'entrée d'où part la connexion, revérifiée au retour (lib/network.ts). */
  retour?: string;
};

export async function signOAuthCookie(payload: OAuthCookie, secret?: string): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('10 minutes')
    .sign(oauthSigningKey(secret ?? process.env.AUTH_SECRET));
}

export async function signGoogleSignInCookie(payload: GoogleSignInCookie, secret?: string): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('10 minutes')
    .sign(oauthSigningKey(secret ?? process.env.AUTH_SECRET));
}

export async function verifyGoogleSignInCookie(token: string, secret?: string): Promise<GoogleSignInCookie | null> {
  try {
    const { payload } = await jwtVerify(token, oauthSigningKey(secret ?? process.env.AUTH_SECRET), { algorithms: ['HS256'] });
    const { nonce, verifier, services, gmailHistory, retour } = payload as Partial<GoogleSignInCookie>;
    if (typeof nonce !== 'string' || typeof verifier !== 'string' || !Array.isArray(services)) return null;
    if (gmailHistory !== 'recent' && gmailHistory !== 'all') return null;
    const parsedServices = parseServices(services.map(String));
    // Accept any combination of the 5 supported Google services (not just gmail)
    const validServices: GoogleService[] = ['gmail', 'calendar', 'sheets', 'docs', 'drive'];
    if (parsedServices.length !== services.length || parsedServices.some((service) => !validServices.includes(service))) return null;
    return { nonce, verifier, services: parsedServices, gmailHistory, ...(typeof retour === 'string' ? { retour } : {}) };
  } catch {
    return null;
  }
}

export async function verifyOAuthCookie(token: string, secret?: string): Promise<OAuthCookie | null> {
  try {
    const { payload } = await jwtVerify(token, oauthSigningKey(secret ?? process.env.AUTH_SECRET), { algorithms: ['HS256'] });
    const { uid, tid, services, nonce, verifier, gmailHistory } = payload as Partial<OAuthCookie>;
    if (typeof uid !== 'number' || typeof tid !== 'number' || typeof nonce !== 'string' || typeof verifier !== 'string' || !Array.isArray(services)) return null;
    if (gmailHistory !== undefined && gmailHistory !== 'recent' && gmailHistory !== 'all') return null;
    return { uid, tid, nonce, verifier, services: parseServices(services.map(String)), ...(gmailHistory ? { gmailHistory } : {}) };
  } catch {
    return null;
  }
}

// ── Échange du code, services accordés, révocation ──────────────────────────────────────────

export type TokenResult = { refreshToken: string | null; accessToken: string; scope: string; email: string | null };

export type GoogleIdentity = { email: string; emailVerified: true; subject: string };

/** Charge l'identité depuis l'API Google authentifiée, sans faire confiance aux claims non vérifiés d'un JWT. */
export async function fetchGoogleIdentity(accessToken: string, fetchImpl: Fetch = fetch): Promise<GoogleIdentity> {
  let response: Response;
  try {
    response = await fetchImpl('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new GoogleOAuthError('identity_failed');
  }
  if (!response.ok) throw new GoogleOAuthError('identity_failed');
  let body: unknown;
  try { body = await response.json(); } catch { throw new GoogleOAuthError('bad_response'); }
  const data = z.object({
    sub: z.string().min(1).max(255),
    email: z.string().email().max(255),
    email_verified: z.literal(true),
  }).safeParse(body);
  if (!data.success) throw new GoogleOAuthError('bad_response');
  return { subject: data.data.sub, email: data.data.email.trim().toLowerCase(), emailVerified: true };
}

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
  return SERVICE_KEYS.filter((key) => granted.has(GOOGLE_SERVICES[key].scope));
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

// Onglets remplis par Aumatly : leurs en-têtes sont ceux de la mise à jour automatique (lib/google/data-tabs.ts).
const DATA_SHEET_HEADERS: Record<string, readonly string[]> = { [DATA_TABS.leads]: LEAD_HEADERS, [DATA_TABS.mails]: MAIL_HEADERS };
export const QUOTE_SHEET_HEADERS = {
  Tarifs: ['Prestation', 'Description', 'Prix HT (€)', 'Unité', 'TVA (%)'],
  Devis: ['N° devis', 'Créé le', 'Client', 'Date du mariage', 'Total TTC (€)', 'Valable jusqu’au'],
} as const;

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
        properties: { title: 'Aumatly — Entreprise' },
        sheets: [...Object.keys(DATA_SHEET_HEADERS), ...Object.keys(QUOTE_SHEET_HEADERS)].map((title) => ({ properties: { title } })),
      }, fetchImpl);
      const created = response?.ok ? ((await response.json().catch(() => null)) as { spreadsheetId?: unknown } | null) : null;
      if (typeof created?.spreadsheetId === 'string') {
        const spreadsheetId = created.spreadsheetId;
        out.spreadsheetId = spreadsheetId;
        const headerWrites = await Promise.all([
          ...Object.entries({ ...DATA_SHEET_HEADERS, ...QUOTE_SHEET_HEADERS }).map(([tab, headers]: [string, readonly string[]]) =>
            postJson(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`'${tab.replace(/'/g, "''")}'!A1`)}?valueInputOption=RAW`, accessToken, { values: [headers] }, fetchImpl, 'PUT')),
        ]);
        if (headerWrites.some((written) => !written?.ok)) {
          out.errors.push('En-têtes Sheets (tarifs et devis)');
        }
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
