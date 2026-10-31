/**
 * API Gmail du prestataire, avec le jeton de SA connexion Google (jamais une boîte partagée).
 * Seulement ce qu'il faut pour trier : lire les nouveaux messages, créer les libellés Aumatly, les poser.
 * Aucun envoi, aucune suppression.
 */
type Fetch = typeof fetch;
const API = 'https://gmail.googleapis.com/gmail/v1/users/me';

export class GmailAuthError extends Error {
  constructor() { super('Accès Gmail refusé : autorisation retirée ou expirée.'); }
}
export class GmailApiError extends Error {
  constructor(public status: number, what: string) { super(`Gmail ${what} : ${status}`); }
}

/** Jeton d'accès (1 heure) à partir du jeton durable. `invalid_grant` = le pro doit reconnecter Google. */
export async function accessTokenFor(
  p: { refreshToken: string; clientId: string; clientSecret: string },
  fetchFn: Fetch = fetch,
  tokenUrl = process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token',
): Promise<string> {
  const response = await fetchFn(tokenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: p.refreshToken, client_id: p.clientId, client_secret: p.clientSecret }),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await response.json().catch(() => ({}))) as { access_token?: string; error?: string };
  if (data.error === 'invalid_grant' || response.status === 401) throw new GmailAuthError();
  if (!response.ok || !data.access_token) throw new GmailApiError(response.status, 'jeton');
  return data.access_token;
}

export type GmailMessage = {
  id: string;
  threadId: string | null;
  from: string | null;
  replyTo: string | null;
  to: string;
  subject: string | null;
  messageId: string | null;
  date: Date | null;
  text: string | null;
  html: string | null;
  /** En-têtes utiles au tri déterministe (listes de diffusion, envois automatiques). */
  listUnsubscribe: boolean;
  bulk: boolean;
  listId: string | null;
  /** `Auto-Submitted` présent et différent de « no » : réponse automatique, notification système. */
  autoSubmitted: boolean;
  labelIds: string[];
};

type Part = { mimeType?: string; body?: { data?: string }; parts?: Part[]; headers?: { name: string; value: string }[] };

const decode = (data?: string) => (data ? Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8') : '');

function findPart(part: Part, mime: string): string | null {
  if (part.mimeType === mime && part.body?.data) return decode(part.body.data);
  for (const child of part.parts ?? []) {
    const found = findPart(child, mime);
    if (found) return found;
  }
  return null;
}

export function parseGmailMessage(raw: { id: string; threadId?: string; labelIds?: string[]; internalDate?: string; payload?: Part }): GmailMessage {
  const headers = new Map((raw.payload?.headers ?? []).map((h) => [h.name.toLowerCase(), h.value]));
  const precedence = (headers.get('precedence') ?? '').toLowerCase();
  const date = raw.internalDate ? new Date(Number(raw.internalDate)) : headers.get('date') ? new Date(headers.get('date')!) : null;
  return {
    id: raw.id,
    threadId: raw.threadId ?? null,
    from: headers.get('from') ?? null,
    replyTo: headers.get('reply-to') ?? null,
    to: [headers.get('to'), headers.get('cc'), headers.get('delivered-to')].filter(Boolean).join(' '),
    subject: headers.get('subject') ?? null,
    messageId: headers.get('message-id') ?? null,
    date: date && !Number.isNaN(date.getTime()) ? date : null,
    text: raw.payload ? findPart(raw.payload, 'text/plain') : null,
    html: raw.payload ? findPart(raw.payload, 'text/html') : null,
    listUnsubscribe: headers.has('list-unsubscribe'),
    bulk: ['bulk', 'list', 'junk'].includes(precedence) || headers.has('list-id'),
    listId: headers.get('list-id') ?? null,
    autoSubmitted: headers.has('auto-submitted') && (headers.get('auto-submitted') ?? '').trim().toLowerCase() !== 'no',
    labelIds: raw.labelIds ?? [],
  };
}

export function gmailClient(accessToken: string, fetchFn: Fetch = fetch) {
  async function call<T>(what: string, path: string, init?: RequestInit): Promise<T> {
    const response = await fetchFn(`${API}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json', ...(init?.headers ?? {}) },
      signal: AbortSignal.timeout(15_000),
    });
    if (response.status === 401) throw new GmailAuthError();
    if (!response.ok) throw new GmailApiError(response.status, what);
    return (await response.json()) as T;
  }
  async function listPage(q: string, max = 100, pageToken?: string): Promise<{ ids: string[]; nextPageToken: string | null }> {
    const params = new URLSearchParams({ q, maxResults: String(Math.max(1, Math.min(100, max))) });
    if (pageToken) params.set('pageToken', pageToken);
    const page = await call<{ messages?: { id: string }[]; nextPageToken?: string }>('liste', `/messages?${params}`);
    return {
      ids: (page.messages ?? []).map((message) => message.id),
      nextPageToken: page.nextPageToken ?? null,
    };
  }
  return {
    async profile() {
      return call<{ emailAddress: string; historyId: string }>('profil', '/profile');
    },
    /** Identifiants d'une page de résultats Gmail ; la pagination est reprise par le workflow. */
    listPage,
    /** Identifiants jusqu'à la limite demandée, en paginant les résultats. */
    async list(q: string, max = 100): Promise<string[]> {
      const ids: string[] = [];
      let pageToken: string | undefined;
      do {
        const page = await listPage(q, max - ids.length, pageToken);
        ids.push(...page.ids);
        pageToken = page.nextPageToken ?? undefined;
      } while (pageToken && ids.length < max);
      return ids;
    },
    /** Messages ajoutés depuis un point de reprise. `null` = point trop ancien (Gmail l'a oublié) : relire la liste. */
    async history(startHistoryId: string): Promise<{ ids: string[]; historyId: string } | null> {
      const ids = new Set<string>();
      let pageToken: string | undefined;
      let latest = startHistoryId;
      do {
        const params = new URLSearchParams({ startHistoryId, historyTypes: 'messageAdded', labelId: 'INBOX' });
        if (pageToken) params.set('pageToken', pageToken);
        let page: { history?: { messagesAdded?: { message: { id: string } }[] }[]; historyId?: string; nextPageToken?: string };
        try {
          page = await call('historique', `/history?${params}`);
        } catch (error) {
          if (error instanceof GmailApiError && error.status === 404) return null;
          throw error;
        }
        for (const entry of page.history ?? []) for (const added of entry.messagesAdded ?? []) ids.add(added.message.id);
        latest = page.historyId ?? latest;
        pageToken = page.nextPageToken;
      } while (pageToken);
      return { ids: [...ids], historyId: latest };
    },
    async get(id: string): Promise<GmailMessage> {
      return parseGmailMessage(await call('message', `/messages/${encodeURIComponent(id)}?format=full`));
    },
    async labels(): Promise<{ id: string; name: string }[]> {
      return (await call<{ labels?: { id: string; name: string }[] }>('libellés', '/labels')).labels ?? [];
    },
    async createLabel(name: string): Promise<{ id: string; name: string }> {
      return call('libellé', '/labels', { method: 'POST', body: JSON.stringify({ name, labelListVisibility: 'labelShow', messageListVisibility: 'show' }) });
    },
    /** Ajoute des libellés : le message reste dans la boîte de réception, rien n'est supprimé ni archivé. */
    async addLabels(id: string, labelIds: string[]) {
      await call('classement', `/messages/${encodeURIComponent(id)}/modify`, { method: 'POST', body: JSON.stringify({ addLabelIds: labelIds }) });
    },
  };
}

export type GmailClient = ReturnType<typeof gmailClient>;


export type SendGmailArgs = {
  accessToken: string;
  to: string;
  subject: string;
  body: string;
  threadId?: string | null;
  inReplyTo?: string | null;
  references?: string | null;
  fetchFn?: Fetch;
};

export async function sendGmailMessage(args: SendGmailArgs): Promise<{ ok: true; id: string | null; threadId: string | null } | { ok: false; error: string }> {
  const fetchFn = args.fetchFn ?? fetch;
  try {
    const headers = [
      `To: ${args.to}`,
      `Subject: ${args.subject.replace(/[\r\n]/g, ' ').slice(0, 255)}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: 8bit',
    ];
    if (args.inReplyTo) headers.push(`In-Reply-To: ${args.inReplyTo}`);
    if (args.references) headers.push(`References: ${args.references}`);
    const raw = Buffer.from(`${headers.join('\r\n')}\r\n\r\n${args.body}`, 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
    const payload: Record<string, unknown> = { raw };
    if (args.threadId) payload.threadId = args.threadId;
    const response = await fetchFn('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: { authorization: `Bearer ${args.accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await response.json().catch(() => ({}))) as { id?: string; threadId?: string; error?: { message?: string } };
    if (!response.ok || !data.id) {
      return { ok: false, error: data.error?.message ?? `Gmail ${response.status}` };
    }
    return { ok: true, id: data.id, threadId: data.threadId ?? args.threadId ?? null };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'gmail_unreachable' };
  }
}
