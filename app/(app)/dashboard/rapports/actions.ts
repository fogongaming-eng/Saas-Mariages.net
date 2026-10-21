'use server';

import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db/drizzle';
import { businessProfiles } from '@/lib/db/schema';
import { normalizeTargets, type Targets } from '@/lib/ai/report';
import { generateReport, latestReport } from '@/lib/reports/service';
import { requireTeam } from '@/lib/team';

export type ReportState = { error?: string; success?: string };

async function saveEvaluation(teamId: number, targets: Targets | undefined, notes: string | undefined) {
  const [profile] = await db.select({ evaluation: businessProfiles.evaluation }).from(businessProfiles).where(eq(businessProfiles.teamId, teamId)).limit(1);
  const previous = profile?.evaluation ?? {};
  const evaluation = { targets: (targets ?? previous.targets) as Record<string, number> | undefined, notes: notes ?? previous.notes };
  await db.insert(businessProfiles).values({ teamId, evaluation }).onConflictDoUpdate({ target: businessProfiles.teamId, set: { evaluation, updatedAt: new Date() } });
}

export async function generateReportAction(_: ReportState): Promise<ReportState> {
  const { team } = await requireTeam();
  await generateReport(team);
  revalidatePath('/dashboard/rapports');
  return { success: 'Rapport généré.' };
}

export async function saveCriteriaAction(_: ReportState, formData: FormData): Promise<ReportState> {
  const { team, role } = await requireTeam();
  if (role !== 'owner') return { error: 'Seul un propriétaire peut modifier les critères.' };
  const targets = normalizeTargets({
    medianResponseHours: formData.get('medianResponseHours'), answeredWithin24hPct: formData.get('answeredWithin24hPct'),
    winRatePct: formData.get('winRatePct'), unansweredOver24h: formData.get('unansweredOver24h'),
  });
  await saveEvaluation(team.id, targets, String(formData.get('notes') ?? '').trim().slice(0, 2000));
  revalidatePath('/dashboard/rapports');
  return { success: 'Critères enregistrés : le prochain rapport les utilisera.' };
}

/** Adopte les objectifs que l'IA a déduits des résultats réels du dernier rapport. */
export async function adoptSuggestedAction(_: ReportState): Promise<ReportState> {
  const { team, role } = await requireTeam();
  if (role !== 'owner') return { error: 'Seul un propriétaire peut modifier les critères.' };
  const report = await latestReport(team.id);
  if (!report) return { error: 'Générez d’abord un rapport.' };
  await saveEvaluation(team.id, normalizeTargets(report.suggestedTargets), undefined);
  revalidatePath('/dashboard/rapports');
  return { success: 'Objectifs proposés adoptés.' };
}
