/**
 * Exécuteur des agents (CONSTITUTION.md, articles 2, 8, 9, 11 et 12).
 * Tout appel à l'IA passe par `runAgent` : arrêt d'urgence, plafonds journaliers,
 * idempotence, et trace complète (`agent_runs` + `agent_steps`).
 * Le stockage est injecté (`ControlStore`) : la base en production, une base en mémoire en test.
 */
import type { AutonomyLevel, RunStatus, Severity, StepType } from '../db/schema';
import type { Violation } from './guardrails';

export type AgentDefinition = { name: string; role: string; maxAutonomy: AutonomyLevel; promptVersion: number };

/** Agents connus du système. Changer `promptVersion` à chaque modification de leurs consignes. */
export const AGENT_DEFINITIONS = {
  redaction: { name: 'redaction', role: 'Rédige les réponses et relances aux couples ; le prestataire relit.', maxAutonomy: 'L0', promptVersion: 1 },
} as const satisfies Record<string, AgentDefinition>;
export type AgentName = keyof typeof AGENT_DEFINITIONS;

export type AgentRecord = {
  id: number; status: 'active' | 'paused'; killSwitch: boolean; maxAutonomy: AutonomyLevel;
  promptVersion: number; dailyCallCap: number; dailyBudgetCents: number;
};
export type StepRecord = {
  seq: number; type: StepType; name: string; input?: unknown; output?: unknown;
  model?: string | null; tokens?: number; costCents?: number; latencyMs?: number;
};

export interface ControlStore {
  ensureAgent(definition: AgentDefinition): Promise<AgentRecord>;
  findRun(teamId: number, idempotencyKey: string): Promise<{ id: number; status: RunStatus; outcome: Record<string, unknown> | null } | null>;
  /** Réserve un appel si les plafonds du jour le permettent (atomique). */
  reserveCall(agent: AgentRecord, teamId: number, day: string): Promise<'ok' | 'call_cap' | 'budget'>;
  addSpend(agentId: number, teamId: number, day: string, cents: number): Promise<void>;
  /** Crée l'exécution ; `null` si une autre exécution a pris la même clé entre-temps. */
  createRun(run: { agentId: number; teamId: number; promptVersion: number; trigger: string; idempotencyKey: string; entityType?: string; entityId?: number }): Promise<number | null>;
  addStep(runId: number, step: StepRecord): Promise<void>;
  finishRun(runId: number, result: { status: RunStatus; costCents: number; tokens: number; outcome?: Record<string, unknown> | null; error?: string | null }): Promise<void>;
  recordViolation(v: { teamId: number; agentId: number; runId: number; ruleId: string; severity: Severity; actionTaken: string; detail: Record<string, unknown> }): Promise<void>;
  createEscalation(e: { teamId: number; agentId: number; runId: number; reasonCode: string; priority: Severity; entityType?: string; entityId?: number; context: Record<string, unknown> }): Promise<void>;
}

export type LlmUsage = { provider: 'ollama' | 'anthropic' | 'none'; model: string; inputTokens?: number; outputTokens?: number };

export type RunContext = {
  runId: number;
  /** Appel au modèle, chronométré et compté. `usage` lit la consommation dans le résultat. */
  llm<T>(name: string, input: unknown, call: () => Promise<T>, usage: (result: T) => LlmUsage | null): Promise<T>;
  /** Contrôle déterministe : chaque violation est journalisée avec l'action prise. */
  guard(name: string, violations: Violation[], actionTaken: string): Promise<void>;
  decision(name: string, output: unknown): Promise<void>;
  escalate(reasonCode: string, priority: Severity, context: Record<string, unknown>): Promise<void>;
};

export type BlockReason = 'disabled' | 'paused' | 'kill_switch' | 'call_cap' | 'budget';
export type RunResult<T> =
  | { status: 'succeeded' | 'escalated'; runId: number; value: T }
  | { status: 'blocked'; reason: BlockReason }
  | { status: 'duplicate'; runId: number; previousStatus: RunStatus }
  | { status: 'failed'; runId: number; error: string };

/** Coût en centimes. Ollama est gratuit ; pour Claude, prix lus dans l'environnement (centimes par million de jetons), sinon 0 et seul le plafond d'appels s'applique. */
export function costCents(usage: LlmUsage | null, env: Record<string, string | undefined> = process.env): number {
  if (!usage || usage.provider !== 'anthropic') return 0;
  const inPrice = Number(env.ANTHROPIC_PRICE_INPUT_CENTS_PER_MTOK);
  const outPrice = Number(env.ANTHROPIC_PRICE_OUTPUT_CENTS_PER_MTOK);
  if (!Number.isFinite(inPrice) || !Number.isFinite(outPrice) || inPrice <= 0 || outPrice <= 0) return 0;
  return Math.ceil(((usage.inputTokens ?? 0) * inPrice + (usage.outputTokens ?? 0) * outPrice) / 1_000_000);
}

const MAX_TEXT = 4000;
/** Les entrées et sorties sont gardées pour pouvoir rejouer une décision, tronquées pour rester légères. */
function compact(value: unknown): unknown {
  if (typeof value === 'string') return value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT)}…` : value;
  if (Array.isArray(value)) return value.slice(0, 50).map(compact);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, compact(v)]));
  }
  return value;
}

export async function runAgent<T>(
  store: ControlStore,
  args: {
    agent: AgentName;
    teamId: number;
    trigger: string;
    idempotencyKey: string;
    entity?: { type: string; id: number };
    summarize?: (value: T) => Record<string, unknown>;
    now?: Date;
    env?: Record<string, string | undefined>;
  },
  execute: (ctx: RunContext) => Promise<T>,
): Promise<RunResult<T>> {
  const env = args.env ?? process.env;
  if (env.AGENTS_DISABLED === 'true') return { status: 'blocked', reason: 'disabled' };

  const agent = await store.ensureAgent(AGENT_DEFINITIONS[args.agent]);
  if (agent.killSwitch) return { status: 'blocked', reason: 'kill_switch' };
  if (agent.status !== 'active') return { status: 'blocked', reason: 'paused' };

  const existing = await store.findRun(args.teamId, args.idempotencyKey);
  if (existing) return { status: 'duplicate', runId: existing.id, previousStatus: existing.status };

  const day = (args.now ?? new Date()).toISOString().slice(0, 10);
  const reserved = await store.reserveCall(agent, args.teamId, day);
  if (reserved !== 'ok') return { status: 'blocked', reason: reserved };

  const runId = await store.createRun({
    agentId: agent.id, teamId: args.teamId, promptVersion: agent.promptVersion, trigger: args.trigger,
    idempotencyKey: args.idempotencyKey, entityType: args.entity?.type, entityId: args.entity?.id,
  });
  if (runId === null) {
    const winner = await store.findRun(args.teamId, args.idempotencyKey);
    return { status: 'duplicate', runId: winner?.id ?? 0, previousStatus: winner?.status ?? 'running' };
  }

  let seq = 0;
  let totalCost = 0;
  let totalTokens = 0;
  let escalated = false;

  const ctx: RunContext = {
    runId,
    async llm(name, input, call, usageOf) {
      const started = Date.now();
      const result = await call();
      const usage = usageOf(result);
      const cents = costCents(usage, env);
      const tokens = (usage?.inputTokens ?? 0) + (usage?.outputTokens ?? 0);
      totalCost += cents;
      totalTokens += tokens;
      if (cents > 0) await store.addSpend(agent.id, args.teamId, day, cents);
      await store.addStep(runId, {
        seq: ++seq, type: 'llm_call', name, input: compact(input), output: compact(result),
        model: usage ? `${usage.provider}:${usage.model}` : null, tokens, costCents: cents, latencyMs: Date.now() - started,
      });
      return result;
    },
    async guard(name, violations, actionTaken) {
      await store.addStep(runId, { seq: ++seq, type: 'guardrail_check', name, output: compact(violations) });
      for (const v of violations) {
        await store.recordViolation({
          teamId: args.teamId, agentId: agent.id, runId, ruleId: v.ruleId, severity: v.severity,
          actionTaken: v.severity === 'info' ? 'corrected' : actionTaken, detail: { message: v.message, ...(v.detail ?? {}) },
        });
      }
    },
    async decision(name, output) {
      await store.addStep(runId, { seq: ++seq, type: 'decision', name, output: compact(output) });
    },
    async escalate(reasonCode, priority, context) {
      escalated = true;
      await store.addStep(runId, { seq: ++seq, type: 'escalation', name: reasonCode, output: compact(context) });
      await store.createEscalation({
        teamId: args.teamId, agentId: agent.id, runId, reasonCode, priority,
        entityType: args.entity?.type, entityId: args.entity?.id, context: compact(context) as Record<string, unknown>,
      });
    },
  };

  try {
    const value = await execute(ctx);
    const status = escalated ? 'escalated' : 'succeeded';
    await store.finishRun(runId, { status, costCents: totalCost, tokens: totalTokens, outcome: args.summarize ? args.summarize(value) : null });
    return { status, runId, value };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await store.finishRun(runId, { status: 'failed', costCents: totalCost, tokens: totalTokens, error: message.slice(0, 1000) });
    return { status: 'failed', runId, error: message };
  }
}
