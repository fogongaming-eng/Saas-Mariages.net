/** Stockage du plan de contrôle dans Postgres (ou PGlite en local). */
import { and, eq, lt, sql, sum } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { agentBudget, agentRuns, agents, agentSteps, constitutionViolations, escalations, runtimeProfiles } from '../db/schema';
import type { AgentRecord, ControlStore } from './runner';

// Toute base Drizzle Postgres convient (postgres-js en production, PGlite en local et en test).
type Db = PgDatabase<PgQueryResultHKT, Record<string, unknown>>;

export function drizzleControlStore(db: Db): ControlStore {
  return {
    async ensureAgent(definition) {
      await db.insert(agents).values({
        name: definition.name, role: definition.role, promptVersion: definition.promptVersion,
      }).onConflictDoNothing({ target: agents.name });
      const [row] = await db
        .select({ agent: agents, profile: runtimeProfiles })
        .from(agents)
        .innerJoin(runtimeProfiles, eq(agents.profile, runtimeProfiles.name))
        .where(eq(agents.name, definition.name))
        .limit(1);
      if (!row) throw new Error(`Agent ou profil introuvable : ${definition.name}`);
      // Une nouvelle version de consignes dans le code est enregistrée (traçabilité) ; le reste reste réglé en base.
      if (row.agent.promptVersion < definition.promptVersion) {
        await db.update(agents).set({ promptVersion: definition.promptVersion, updatedAt: new Date() }).where(eq(agents.id, row.agent.id));
        row.agent.promptVersion = definition.promptVersion;
      }
      const { description: _description, ...profile } = row.profile;
      return {
        id: row.agent.id, status: row.agent.status, killSwitch: row.agent.killSwitch, promptVersion: row.agent.promptVersion, profile,
      } satisfies AgentRecord;
    },

    async setProfile(agentName, profile) {
      const updated = await db.update(agents).set({ profile, updatedAt: new Date() }).where(eq(agents.name, agentName)).returning({ id: agents.id });
      return updated.length > 0;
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
      const { dailyCallCap, dailyBudgetCents, globalDailyCapCents } = agent.profile;
      // Plafond global de la plateforme (tous agents, tous prestataires) : il ne se relâche jamais à zéro.
      const [global] = await db.select({ spent: sum(agentBudget.spentCents) }).from(agentBudget).where(eq(agentBudget.day, day));
      if (Number(global?.spent ?? 0) >= globalDailyCapCents) return 'global_budget';
      await db.insert(agentBudget).values({ agentId: agent.id, teamId, day }).onConflictDoNothing();
      const where = and(eq(agentBudget.agentId, agent.id), eq(agentBudget.teamId, teamId), eq(agentBudget.day, day));
      const updated = await db
        .update(agentBudget)
        .set({ calls: sql`${agentBudget.calls} + 1` })
        .where(and(where, lt(agentBudget.calls, dailyCallCap), lt(agentBudget.spentCents, dailyBudgetCents)))
        .returning({ id: agentBudget.id });
      if (updated.length) return 'ok';
      const [row] = await db.select().from(agentBudget).where(where).limit(1);
      return row && row.spentCents >= dailyBudgetCents ? 'budget' : 'call_cap';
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
