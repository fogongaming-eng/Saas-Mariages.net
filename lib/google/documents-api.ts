import { z } from 'zod';

export class GoogleDocsApiError extends Error {
  constructor(message: string, public readonly status?: number) { super(message); }
}

const GoogleDocumentSchema = z.object({
  documentId: z.string().min(1),
  title: z.string().optional(),
  body: z.object({ content: z.array(z.unknown()).default([]) }).optional(),
}).passthrough();

type GoogleDocument = z.infer<typeof GoogleDocumentSchema>;

function paragraphText(block: unknown): string {
  if (!block || typeof block !== 'object') return '';
  const value = block as Record<string, unknown>;
  const paragraph = value.paragraph as { elements?: unknown[] } | undefined;
  if (paragraph?.elements) {
    return paragraph.elements.map((element) => {
      if (!element || typeof element !== 'object') return '';
      const textRun = (element as Record<string, unknown>).textRun as { content?: unknown } | undefined;
      return typeof textRun?.content === 'string' ? textRun.content : '';
    }).join('');
  }
  const table = value.table as { tableRows?: { tableCells?: { content?: unknown[] }[] }[] } | undefined;
  if (table?.tableRows) {
    return table.tableRows.map((row) => (row.tableCells ?? []).map((cell) =>
      (cell.content ?? []).map(paragraphText).join(''),
    ).join('\t')).join('\n');
  }
  return '';
}

export function googleDocumentText(document: GoogleDocument): string {
  return (document.body?.content ?? []).map(paragraphText).join('').replace(/\n+$/, '');
}

async function requestDocument(accessToken: string, documentId: string, fetchImpl: typeof fetch): Promise<GoogleDocument> {
  let response: Response;
  try {
    response = await fetchImpl(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}`, {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15000),
      cache: 'no-store',
    });
  } catch {
    throw new GoogleDocsApiError('Google Docs est injoignable.');
  }
  if (!response.ok) throw new GoogleDocsApiError(`Google Docs a répondu ${response.status}.`, response.status);
  const parsed = GoogleDocumentSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new GoogleDocsApiError('Google Docs a renvoyé un document invalide.');
  return parsed.data;
}

export async function readGoogleDocument(accessToken: string, documentId: string, fetchImpl: typeof fetch = fetch) {
  const document = await requestDocument(accessToken, documentId, fetchImpl);
  return { documentId: document.documentId, title: document.title ?? 'Document Google', content: googleDocumentText(document) };
}

export async function replaceGoogleDocumentText(
  accessToken: string,
  documentId: string,
  content: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const document = await requestDocument(accessToken, documentId, fetchImpl);
  const blocks = document.body?.content ?? [];
  const lastBlock = blocks.at(-1) as { endIndex?: number } | undefined;
  const endIndex = lastBlock?.endIndex ?? 1;
  const requests: Record<string, unknown>[] = [];
  if (endIndex > 2) requests.push({ deleteContentRange: { range: { startIndex: 1, endIndex: endIndex - 1 } } });
  const normalized = content.replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trimEnd();
  if (normalized) requests.push({ insertText: { location: { index: 1 }, text: `${normalized}\n` } });
  if (requests.length === 0) return;

  let response: Response;
  try {
    response = await fetchImpl(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`, {
      method: 'POST',
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ requests }),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new GoogleDocsApiError('Google Docs est injoignable.');
  }
  if (!response.ok) throw new GoogleDocsApiError(`Google Docs a répondu ${response.status}.`, response.status);
}

export function googleDocumentUrl(documentId: string): string {
  return `https://docs.google.com/document/d/${encodeURIComponent(documentId)}/edit`;
}