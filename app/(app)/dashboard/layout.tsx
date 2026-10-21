import { and, count, eq } from 'drizzle-orm';
import { Sidebar } from '@/components/app/sidebar';
import { db } from '@/lib/db/drizzle';
import { leads, notifications } from '@/lib/db/schema';
import { ollamaConfig } from '@/lib/ai/ollama';
import { getUsage } from '@/lib/leads/service';
import { requireTeam } from '@/lib/team';
import { siteConfig } from '@/lib/config';
import { SetupGuide } from '@/components/app/setup-guide';
import { loadSetupSteps } from '@/lib/onboarding-data';
import { isAdminEmail } from '@/lib/admin/service';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, team, plan } = await requireTeam();
  const [[{ value: newLeads }], [{ value: todo }], usage, setupSteps] = await Promise.all([
    db.select({ value: count() }).from(leads).where(and(eq(leads.teamId, team.id), eq(leads.status, 'nouveau'))),
    db.select({ value: count() }).from(notifications).where(and(eq(notifications.teamId, team.id), eq(notifications.status, 'open'))),
    getUsage(team.id),
    loadSetupSteps(team.id),
  ]);
  return (
    <div className="min-h-dvh">
      <Sidebar teamName={team.name} userLabel={user.name || user.email} planName={plan.name} newLeads={newLeads} todo={todo} usage={{ used: usage.aiDrafts, limit: plan.aiDraftsPerMonth }} localAi={Boolean(ollamaConfig())} supportEmail={siteConfig.supportEmail} isAdmin={isAdminEmail(user.email)} />
      <div className="lg:pl-64">
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8 lg:py-10">{children}</main>
      </div>
      <SetupGuide teamId={team.id} firstName={user.name?.split(' ')[0] ?? null} steps={setupSteps} />
    </div>
  );
}
