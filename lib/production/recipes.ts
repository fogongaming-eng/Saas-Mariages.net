import 'server-only';

import { and, eq, inArray } from 'drizzle-orm';

import { db } from '@/lib/db/drizzle';
import { leads, priceItems, quotes } from '@/lib/db/schema';
import { runAgent, type ControlStore } from '@/lib/control/runner';
import { drizzleControlStore } from '@/lib/control/store';
import { generateProductionPlan, type ProductionPlanResult } from '@/lib/ai/production-plan';
import { checkPlan, productionSources, tasksFromLines, type PlanTask } from '@/lib/production/plan-sources';

export type ProductionProposal =
  | { ok: true; tasks: PlanTask[]; source: 'ia' | 'devis'; checks: string[]; lead: { id: number; coupleName: string; weddingDate: string | null }; quoteId: number }
  | { ok: false; error: string };

const REASONS: Record<string, string> = {
  not_configured: 'aucune IA n’est configurée',
  unavailable: 'l’IA ne répond pas',
  invalid: 'la réponse de l’IA était illisible',
  refused: 'l’IA a refusé',
};

/**
 * Liste des recettes et préparations d'un événement, établie par l'IA à partir du devis (sous contrôle : `runAgent`,
 * trace, plafonds, arrêt d'urgence). Rien n'est créé : la coordination relit, confie et envoie. Sans IA (ou en cas
 * d'échec), une tâche par ligne du devis, en le disant.
 */
export async function proposeProduction(
  teamId: number,
  quoteId: number,
  idempotencyKey: string,
  options: { store?: ControlStore; generate?: (sources: string) => Promise<ProductionPlanResult> } = {},
): Promise<ProductionProposal> {
  const [quote] = await db.select().from(quotes).where(and(eq(quotes.teamId, teamId), eq(quotes.id, quoteId))).limit(1);
  if (!quote) return { ok: false, error: 'Ce devis n’existe pas dans votre espace.' };
  if (!quote.lines.length) return { ok: false, error: 'Ce devis n’a aucune ligne : rien à préparer.' };
  const [lead] = await db.select({ id: leads.id, coupleName: leads.coupleName, weddingDate: leads.weddingDate, guests: leads.guests, location: leads.location })
    .from(leads).where(and(eq(leads.teamId, teamId), eq(leads.id, quote.leadId))).limit(1);
  if (!lead) return { ok: false, error: 'Le couple de ce devis n’existe plus.' };
  const ids = [...new Set(quote.lines.map((line) => line.priceItemId))];
  const catalog = ids.length ? await db.select({ id: priceItems.id, name: priceItems.name, description: priceItems.description }).from(priceItems)
    .where(and(eq(priceItems.teamId, teamId), inArray(priceItems.id, ids))) : [];
  const sources = productionSources({ lead, quote, catalog });
  const fallback = (why: string): ProductionProposal => ({
    ok: true, tasks: tasksFromLines(quote.lines, catalog), source: 'devis', quoteId: quote.id,
    checks: [`Liste faite à partir des lignes du devis (${why}) : décomposez les menus si besoin.`], lead,
  });

  const generate = options.generate ?? generateProductionPlan;
  type Inner = { ok: true; tasks: PlanTask[]; checks: string[] } | { ok: false; reason: string };
  const run = await runAgent<Inner>(options.store ?? drizzleControlStore(db), {
    agent: 'production',
    teamId,
    trigger: 'production.liste',
    idempotencyKey,
    summarize: (value) => value.ok ? { ok: true, tasks: value.tasks.length, checks: value.checks.length } : { ok: false, reason: value.reason },
  }, async (ctx) => {
    const result = await ctx.llm('lister_recettes', { sources }, () => generate(sources), (value) => value.ok ? value.usage ?? null : null);
    if (!result.ok) return { ok: false, reason: result.reason };
    const checked = checkPlan(result.plan.tasks, quote.lines);
    await ctx.guard('taches_du_devis', checked.checks.map((message) => ({ ruleId: 'ARTICLE 4', severity: 'warn' as const, message })), 'retire');
    await ctx.decision('liste_proposee', { tasks: checked.tasks.length, humanApprovalRequired: true });
    return { ok: true, tasks: checked.tasks, checks: checked.checks };
  });
  if (run.status !== 'succeeded' && run.status !== 'escalated') {
    return fallback(run.status === 'blocked' ? 'l’IA est en pause ou a atteint son plafond du jour' : 'l’IA n’a pas abouti');
  }
  if (!run.value.ok) return fallback(REASONS[run.value.reason] ?? 'l’IA n’a pas abouti');
  if (!run.value.tasks.length) return fallback('l’IA n’a trouvé aucune recette dans le devis');
  return { ok: true, tasks: run.value.tasks, source: 'ia', checks: run.value.checks, lead, quoteId: quote.id };
}
