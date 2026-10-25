import assert from 'node:assert/strict';
import test from 'node:test';
import { createPaperclipIssue, paperclipConfig, PaperclipError, verifyPaperclip } from '@/lib/paperclip/client';

const env = { PAPERCLIP_API_URL: 'http://localhost:3100', PAPERCLIP_API_KEY: 'pcp_board_test', PAPERCLIP_COMPANY_ID: 'company-1' };

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

test('Paperclip refuse les transports distants en HTTP et une URL malformée', () => {
  assert.equal(paperclipConfig({ ...env, PAPERCLIP_API_URL: 'http://paperclip.example.com' }), null);
  assert.equal(paperclipConfig({ ...env, PAPERCLIP_API_URL: 'not-a-url' }), null);
  assert.equal(paperclipConfig({ ...env, PAPERCLIP_API_KEY: '' }), null);
  assert.equal(paperclipConfig(env)?.companyId, 'company-1');
});

test('Paperclip vérifie la santé et refuse une autre entreprise', async () => {
  const calls: string[] = [];
  await assert.rejects(verifyPaperclip(paperclipConfig(env)!, async (input, init) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith('/api/health')) return response({ status: 'ok' });
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer pcp_board_test');
    return response({ id: 'company-other', name: 'Autre' });
  }), (error: unknown) => error instanceof PaperclipError && /ne correspond pas/.test(error.message));
  assert.equal(calls.length, 2);
});

test('Paperclip crée une tâche idempotente avec sous-tâche et blocage via son API réelle', async () => {
  let sentUrl = '';
  let sentBody: Record<string, unknown> = {};
  let sentAuthorization = '';
  const issue = await createPaperclipIssue({
    title: 'Mettre à jour Google Agenda',
    description: 'Critère : les événements sont modifiables.',
    parentId: 'issue-parent',
    assigneeAgentId: 'agent-engineer',
    priority: 'high',
    blockedByIssueIds: ['issue-blocker'],
    idempotencyKey: 'aumatly:agenda:42',
  }, env, async (input, init) => {
    sentUrl = String(input);
    sentAuthorization = new Headers(init?.headers).get('authorization') ?? '';
    sentBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return response({ id: 'issue-42', identifier: 'AUM-42', title: 'Mettre à jour Google Agenda', status: 'todo', parentId: 'issue-parent' }, 201);
  });
  assert.equal(issue.id, 'issue-42');
  assert.equal(sentUrl, 'http://localhost:3100/api/companies/company-1/issues');
  assert.equal(sentAuthorization, 'Bearer pcp_board_test');
  assert.equal(sentBody.status, 'todo');
  assert.equal(sentBody.parentId, 'issue-parent');
  assert.deepEqual(sentBody.blockedByIssueIds, ['issue-blocker']);
  assert.equal(sentBody.idempotencyKey, 'aumatly:agenda:42');
});