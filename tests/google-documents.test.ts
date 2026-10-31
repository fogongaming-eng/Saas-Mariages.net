import test from 'node:test';
import assert from 'node:assert/strict';
import { GoogleDocsApiError, readGoogleDocument, replaceGoogleDocumentText } from '../lib/google/documents-api';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('lecture Docs : extrait les paragraphes et les cellules du document lié', async () => {
  const result = await readGoogleDocument('token', 'doc-1', async (url, init) => {
    assert.equal(String(url), 'https://docs.googleapis.com/v1/documents/doc-1');
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer token');
    return json({
      documentId: 'doc-1',
      title: 'Compte rendu',
      body: { content: [
        { paragraph: { elements: [{ textRun: { content: 'Introduction\n' } }] } },
        { table: { tableRows: [{ tableCells: [{ content: [{ paragraph: { elements: [{ textRun: { content: 'Cellule\n' } }] } }] }] }] } },
      ] },
    });
  });
  assert.deepEqual(result, { documentId: 'doc-1', title: 'Compte rendu', content: 'Introduction\nCellule' });
});

test('enregistrement Docs : remplace le texte tout en conservant le dernier saut de paragraphe', async () => {
  const calls: { url: string; method: string; body?: string }[] = [];
  await replaceGoogleDocumentText('token', 'doc-1', 'Version corrigée\r\n', async (url, init) => {
    calls.push({ url: String(url), method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? init.body : undefined });
    if (!init?.method) return json({ documentId: 'doc-1', body: { content: [{ endIndex: 14 }] } });
    return json({ documentId: 'doc-1' });
  });
  assert.equal(calls.length, 2);
  const update = JSON.parse(calls[1]!.body!) as { requests: Record<string, unknown>[] };
  assert.deepEqual(update.requests, [
    { deleteContentRange: { range: { startIndex: 1, endIndex: 13 } } },
    { insertText: { location: { index: 1 }, text: 'Version corrigée\n' } },
  ]);
});

test('erreur Docs : expose le statut sans inclure le jeton', async () => {
  await assert.rejects(
    readGoogleDocument('private-token', 'doc-1', async () => json({ error: { message: 'refused' } }, 403)),
    (error: unknown) => error instanceof GoogleDocsApiError && error.status === 403 && !error.message.includes('private-token'),
  );
});