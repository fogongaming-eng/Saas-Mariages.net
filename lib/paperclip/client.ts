import 'server-only';

import { z } from 'zod';

type Env = Record<string, string | undefined>;
export type PaperclipConfig = { baseUrl: string; apiKey: string; companyId: string };

export class PaperclipError extends Error {
  constructor(message: string, public readonly status?: number) { super(message); }
}

export function paperclipConfig(env: Env = process.env): PaperclipConfig | null {
  const base = env.PAPERCLIP_API_URL?.trim();
  const apiKey = env.PAPERCLIP_API_KEY?.trim();
  const companyId = env.PAPERCLIP_COMPANY_ID?.trim();
  if (!base || !apiKey || !companyId) return null;
  let parsed: URL;
  try { parsed = new URL(base); } catch { return null; }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
  if ((parsed.protocol !== 'https:' && !(loopback && parsed.protocol === 'http:')) || parsed.username || parsed.password || parsed.search || parsed.hash) return null;
  return { baseUrl: parsed.toString().replace(/\/$/, ''), apiKey, companyId };
}

async function request<T>(config: PaperclipConfig, path: string, schema: z.ZodType<T>, fetchImpl: typeof fetch = fetch): Promise<T> {
  let response: Response;
  try {
    response = await fetchImpl(new URL(path, `${config.baseUrl}/`), {
      headers: { authorization: `Bearer ${config.apiKey}`, accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new PaperclipError('Paperclip est injoignable. Vérifiez son adresse et son état.');
  }
  if (!response.ok) throw new PaperclipError(`Paperclip a répondu ${response.status}.`, response.status);
  let body: unknown;
  try { body = await response.json(); } catch { throw new PaperclipError('Paperclip a renvoyé une réponse invalide.'); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new PaperclipError('La réponse Paperclip ne correspond pas au contrat attendu.');
  return parsed.data;
}

const HealthSchema = z.object({ status: z.string().optional() }).passthrough();
const CompanySchema = z.object({ id: z.string().min(1), name: z.string().min(1) }).passthrough();
const AgentSchema = z.object({ id: z.string().min(1), name: z.string().min(1), title: z.string().nullable().optional(), status: z.string().nullable().optional() }).passthrough();
const IssueSchema = z.object({ id: z.string().min(1), title: z.string().min(1), status: z.string().min(1), identifier: z.string().optional(), parentId: z.string().nullable().optional() }).passthrough();
const IssueInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(12000).optional().default(''),
  parentId: z.string().trim().min(1).optional(),
  assigneeAgentId: z.string().trim().min(1).optional(),
  priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
  blockedByIssueIds: z.array(z.string().trim().min(1)).max(30).optional().default([]),
  idempotencyKey: z.string().trim().min(1).max(200),
});

export async function verifyPaperclip(config: PaperclipConfig, fetchImpl: typeof fetch = fetch) {
  await request(config, '/api/health', HealthSchema, fetchImpl);
  const company = await request(config, `/api/companies/${encodeURIComponent(config.companyId)}`, CompanySchema, fetchImpl);
  if (company.id !== config.companyId) throw new PaperclipError('L’identifiant d’entreprise Paperclip ne correspond pas.');
  return company;
}

export async function listPaperclipAgents(config: PaperclipConfig, fetchImpl: typeof fetch = fetch) {
  const schema = z.union([z.array(AgentSchema), z.object({ agents: z.array(AgentSchema) })])
    .transform((value) => Array.isArray(value) ? value : value.agents);
  return request(config, `/api/companies/${encodeURIComponent(config.companyId)}/agents`, schema, fetchImpl);
}

export async function listPaperclipIssues(config: PaperclipConfig, fetchImpl: typeof fetch = fetch) {
  const schema = z.union([z.array(IssueSchema), z.object({ issues: z.array(IssueSchema) })])
    .transform((value) => Array.isArray(value) ? value : value.issues);
  const issues = await request(config, `/api/companies/${encodeURIComponent(config.companyId)}/issues?limit=100`, schema, fetchImpl);
  return issues;
}

export async function createPaperclipIssue(input: unknown, env: Env = process.env, fetchImpl: typeof fetch = fetch) {
  const config = paperclipConfig(env);
  if (!config) throw new PaperclipError('Paperclip n’est pas configuré côté serveur.');
  const parsed = IssueInputSchema.safeParse(input);
  if (!parsed.success) throw new PaperclipError(parsed.error.issues[0]?.message ?? 'Tâche Paperclip invalide.');
  const response = await fetchImpl(new URL(`/api/companies/${encodeURIComponent(config.companyId)}/issues`, `${config.baseUrl}/`), {
    method: 'POST',
    headers: { authorization: `Bearer ${config.apiKey}`, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      title: parsed.data.title,
      description: parsed.data.description,
      status: 'todo',
      priority: parsed.data.priority,
      idempotencyKey: parsed.data.idempotencyKey,
      ...(parsed.data.parentId ? { parentId: parsed.data.parentId } : {}),
      ...(parsed.data.assigneeAgentId ? { assigneeAgentId: parsed.data.assigneeAgentId } : {}),
      blockedByIssueIds: parsed.data.blockedByIssueIds,
    }),
    signal: AbortSignal.timeout(10000),
  }).catch(() => { throw new PaperclipError('Paperclip est injoignable. La tâche n’a pas été confirmée.'); });
  if (!response.ok) throw new PaperclipError(`Paperclip a refusé la tâche (${response.status}).`, response.status);
  let body: unknown;
  try { body = await response.json(); } catch { throw new PaperclipError('Paperclip n’a pas confirmé la création de la tâche.'); }
  const created = IssueSchema.safeParse(body);
  if (!created.success) throw new PaperclipError('Paperclip a renvoyé une tâche invalide.');
  return created.data;
}
