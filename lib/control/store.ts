/** Stockage du plan de contrôle dans Postgres (ou PGlite en local). */
import { and, eq, lt, sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { agentBudget, agentRuns, agents, agentSteps, constitutionViolations, escalations } from '../db/schema';
import type { AgentRecord, ControlStore } from './runner';

// Toute base Drizzle Postgres convient (postgres-js en production, PGlite en local et en test).
type Db = PgDatabase<PgQueryResultHKT, Record<string, unknown>>;

export function drizzleControlStore(db: Db): ControlStore {
  return {
    async ensureAgent(definition) {
      await db.insert(agents).values({
        name: definition.name, role: definition.role, maxAutonomy: definition.maxAutonomy, promptVersion: definition.promptVersion,
      }).onConflictDoNothing({ target: agents.name });
      const [row] = await db.select().from(agents).where(eq(agents.name, definition.name)).limit(1);
      if (!row) throw new Error(`Agent introuvable : ${definition.name}`);
      // Une nouvelle version de consignes dans le code est enregistrée (traçabilité) ; le reste reste réglé en base.
      if (row.promptVersion < definition.promptVersion) {
        await db.update(agents).set({ promptVersion: definition.promptVersion, updatedAt: new Date() }).where(eq(agents.id, row.id));
        row.promptVersion = definition.promptVersion;
      }
      return row satisfies AgentRecord;
    },

    async findRun(teamId, idempotencyKey) {
      const [row] = await db
        .select({ id: agentRuns.id, status: agentRuns.status, outcome: agentRuns.outcome })
        .from(agentRuns)
        .where(and(eq(agentRuns.teamId, teamId), eq(agentRuns.idempotencyKey, idempotencyKey)))
        .limit(1);
      return row ?? null;
    },

    async reserveCall(agent, teamId, day) {
      await db.insert(agentBudget).values({ agentId: agent.id, teamId, day }).onConflictDoNothing();
      const where = and(eq(agentBudget.agentId, agent.id), eq(agentBudget.teamId, teamId), eq(agentBudget.day, day));
      const updated = await db
        .update(agentBudget)
        .set({ calls: sql`${agentBudget.calls} + 1` })
        .where(and(where, lt(agentBudget.calls, agent.dailyCallCap), lt(agentBudget.spentCents, agent.dailyBudgetCents)))
        .returning({ id: agentBudget.id });
      if (updated.length) return 'ok';
      const [row] = await db.select().from(agentBudget).where(where).limit(1);
      return row && row.spentCents >= agent.dailyBudgetCents ? 'budget' : 'call_cap';
    },

    async addSpend(agentId, teamId, day, cents) {
      await db
        .update(agentBudget)
        .set({ spentCents: sql`${agentBudget.spentCents} + ${cents}` })
        .where(and(eq(agentBudget.agentId, agentId), eq(agentBudget.teamId, teamId), eq(agentBudget.day, day)));
    },

    async createRun(run) {
      const inserted = await db.insert(agentRuns).values(run).onConflictDoNothing().returning({ id: agentRuns.id });
      return inserted[0]?.id ?? null;
    },

    async addStep(runId, step) {
      await db.insert(agentSteps).values({ runId, ...step });
    },

    async finishRun(runId, result) {
      await db.update(agentRuns).set({ ...result, finishedAt: new Date() }).where(eq(agentRuns.id, runId));
    },

    async recordViolation(violation) {
      await db.insert(constitutionViolations).values(violation);
    },

    async createEscalation(escalation) {
      await db.insert(escalations).values(escalation);
    },
  };
}
