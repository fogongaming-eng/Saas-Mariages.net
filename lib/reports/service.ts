import 'server-only';

import { and, count, desc, eq, gte } from 'drizzle-orm';
import { z } from '@/lib/zod';
import { db } from '@/lib/db/drizzle';
import { businessProfiles, leads, reports, teams, type Report, type Team } from '@/lib/db/schema';
import { computeMetrics, diagnose, evaluate, normalizeTargets, renderPlainReport, suggestTargets, type ReportLead } from '@/lib/ai/report';
import { aiJson } from '@/lib/ai/provider';
import { emitReportEvent } from '@/lib/connector/notify';

const DAY = 24 * 60 * 60 * 1000;

const NarrativeSchema = z.object({ resume: z.string(), priorites: z.array(z.string()).default([]), criteres: z.array(z.string()).default([]) });

/** Commentaire de l'IA configurée : synthèse, priorités et critères supplémentaires proposés. Sans IA : rapport factuel seul. */
async function writeNarrative(plainReport: string, notes: string | undefined): Promise<string | null> {
  const result = await aiJson({
    system: [
      'Tu es l’analyste d’un prestataire de mariage. À partir du rapport chiffré, rédige en français une synthèse honnête et concrète.',
      'N’invente aucun chiffre : utilise uniquement ceux du rapport.',
      'Réponds UNIQUEMENT avec un objet JSON {"resume": "2 à 3 phrases", "priorites": ["3 actions maximum, concrètes"], "criteres": ["0 à 3 critères d’évaluation supplémentaires que tu recommandes de suivre"]}.',
      notes ? `Consignes du prestataire pour l’évaluation :\n${notes.slice(0, 1500)}` : '',
    ].filter(Boolean).join('\n'),
    user: plainReport,
    maxTokens: 700,
  });
  if (!result.ok) return null;
  const parsed = NarrativeSchema.safeParse(result.data);
  if (!parsed.success || !parsed.data.resume.trim()) return null;
  const { resume, priorites, criteres } = parsed.data;
  return [resume.trim(), priorites.length ? `Priorités :\n${priorites.map((item) => `- ${item}`).join('\n')}` : '', criteres.length ? `Critères à suivre en plus :\n${criteres.map((item) => `- ${item}`).join('\n')}` : ''].filter(Boolean).join('\n\n');
}

export async function generateReport(team: Team, days = 7): Promise<Report> {
  const end = new Date();
  const start = new Date(end.getTime() - days * DAY);
  const [rows, profile] = await Promise.all([
    db.select().from(leads).where(eq(leads.teamId, team.id)).orderBy(desc(leads.createdAt)).limit(2000),
    db.select({ evaluation: businessProfiles.evaluation }).from(businessProfiles).where(eq(businessProfiles.teamId, team.id)).limit(1),
  ]);
  const evaluation = profile[0]?.evaluation ?? {};
  const targets = normalizeTargets(evaluation.targets);
  const reportLeads: ReportLead[] = rows.map((row) => ({
    status: row.status, source: row.source, createdAt: row.createdAt, updatedAt: row.updatedAt, firstResponseAt: row.firstResponseAt,
    followUpCount: row.followUpCount, dateConflict: row.dateConflict, signedAmount: row.signedAmount,
  }));
  const metrics = computeMetrics(reportLeads, { start, end });
  const criteria = evaluate(metrics, targets);
  const diagnosis = diagnose(metrics, criteria);
  const suggested = suggestTargets(metrics, targets);
  const plain = renderPlainReport(metrics, criteria, diagnosis);
  const narrative = metrics.received + metrics.won + metrics.lost > 0 ? await writeNarrative(plain, evaluation.notes) : null;

  const [report] = await db.insert(reports).values({
    teamId: team.id, periodStart: metrics.periodStart, periodEnd: metrics.periodEnd,
    metrics: metrics as unknown as Record<string, unknown>, criteria: criteria as unknown as Record<string, unknown>[], diagnosis,
    suggestedTargets: suggested as unknown as Record<string, number>, narrative,
  }).returning();
  await emitReportEvent(team, [narrative, plain].filter(Boolean).join('\n\n'));
  return report;
}

export async function latestReport(teamId: number): Promise<Report | null> {
  return (await db.select().from(reports).where(eq(reports.teamId, teamId)).orderBy(desc(reports.createdAt)).limit(1))[0] ?? null;
}

/** Tâche planifiée : un rapport par semaine et par équipe. */
export async function generateDueReports(now = new Date()) {
  const all = await db.select().from(teams).limit(500);
  let created = 0;
  for (const team of all) {
    const last = await latestReport(team.id);
    if (last && now.getTime() - last.createdAt.getTime() < 6 * DAY) continue;
    // Pas de rapport vide envoyé chaque semaine : seulement s'il s'est passé quelque chose.
    const [{ value: active }] = await db.select({ value: count() }).from(leads).where(and(eq(leads.teamId, team.id), gte(leads.updatedAt, new Date(now.getTime() - 7 * DAY))));
    if (active === 0) continue;
    try { await generateReport(team); created++; } catch (error) { console.error('Rapport', team.id, error instanceof Error ? error.message : error); }
  }
  return created;
}
