import { and, count, eq } from 'drizzle-orm';
import { Sidebar } from '@/components/app/sidebar';
import { db } from '@/lib/db/drizzle';
import { leads, notifications } from '@/lib/db/schema';
import { ollamaConfig } from '@/lib/ai/ollama';
import { getUsage } from '@/lib/leads/service';
import { requireTeam } from '@/lib/team';
import { IncomingCall } from '@/components/app/incoming-call';
import { deviceTokens } from '@/lib/db/schema';
import { feedbackForTeam } from '@/lib/feedback';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, team, plan } = await requireTeam();
  const [[{ value: newLeads }], [{ value: todo }], usage, [{ value: phones }], feedback] = await Promise.all([
    db.select({ value: count() }).from(leads).where(and(eq(leads.teamId, team.id), eq(leads.status, 'nouveau'))),
    db.select({ value: count() }).from(notifications).where(and(eq(notifications.teamId, team.id), eq(notifications.status, 'open'))),
    getUsage(team.id),
    db.select({ value: count() }).from(deviceTokens).where(eq(deviceTokens.teamId, team.id)),
    // Les retours ne sont qu'un encart : s'ils sont indisponibles (base pas encore migrée), l'espace reste utilisable.
    feedbackForTeam(team.id).catch((error: unknown) => {
      console.error('Retours indisponibles :', error instanceof Error ? error.message : error);
      return [];
    }),
  ]);
  return (
    <div className="min-h-dvh">
      <Sidebar teamName={team.name} userLabel={user.name || user.email} planName={plan.name} newLeads={newLeads} todo={todo} usage={{ used: usage.aiDrafts, limit: plan.aiDraftsPerMonth }} localAi={Boolean(ollamaConfig())} feedback={feedback} />
      <div className="lg:pl-64">
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8 lg:py-10">{children}</main>
        {phones > 0 && <IncomingCall />}
      </div>
    </div>
  );
}
