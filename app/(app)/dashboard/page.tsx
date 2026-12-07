import Link from 'next/link';
import { cookies } from 'next/headers';
import { and, count, desc, eq } from 'drizzle-orm';
import { ChevronRight, Plus } from 'lucide-react';

import { db } from '@/lib/db/drizzle';
import { detectDateConflicts } from '@/lib/agenda-conflicts';
import { businessProfiles, destinations, leads, leadMessages, MAIL_CATEGORIES, mailItems, notifications } from '@/lib/db/schema';
import { googleLinkComplete, isOAuthGoogle } from '@/lib/google/destination';
import { GREETING_COOKIE, greetingMode } from '@/lib/greeting/mode';
import { greetingText, greetingWord } from '@/lib/greeting/words';
import { buildTodo } from '@/lib/home/todo';
import { mailActivity } from '@/lib/mailbox/activity';
import { profileSuggestionFor } from '@/lib/onboarding-ai/prefill';
import { CATEGORY_LABELS, LABELS } from '@/lib/mailbox/triage-labels';
import { requireTeam } from '@/lib/team';
import { listTasks } from '@/lib/production/service';
import { Button } from '@/components/ui/button';
import { HomeGreeting } from '@/components/app/home-greeting';
import { SetupSteps, type SetupProfile } from '@/components/app/setup-steps';
import { LeadKanban } from '@/components/app/lead-kanban';
import { ListRow } from '@/components/app/list-row';
import { PageHeader } from '@/components/app/page-header';
import { StatCard } from '@/components/app/stat-card';
import { TaskProposals } from '@/components/app/production/task-proposals';
import { TasksQuickCard } from '@/components/app/production/tasks-quick-card';
import { taskProposals } from '@/lib/production/proposals';
import { newTaskData } from '@/lib/production/new-task-data';
import { VersPortail } from '@/components/app/vers-portail';
import { portailOrigins } from '@/lib/network';

export const dynamic = 'force-dynamic';

const SETUP_PROFILES = ['en_cours', 'pret', 'applique', 'ecarte', 'echec'] as const;

const money = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const parisDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(iso));
const parisTime = (iso: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

function delayLabel(minutes: number | null) {
  if (minutes == null) return '—';
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))} min`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)} h`;
  return `${Math.round(minutes / 1440)} j`;
}

export default async function DashboardPage() {
  const { user, team, role } = await requireTeam();
  // Portail unifié : l'accueil a migré dans l'interface OpenWebUI d'Aumatly (docs/ARCHITECTURE_MIGRATION_AUMATLY.md).
  const portail = portailOrigins()[0];
  if (portail) return <VersPortail href={`${portail}/accueil`} />;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
  const yearStart = new Date(Date.UTC(Number(today.slice(0, 4)), 0, 1));
  const since30 = Date.now() - 30 * 86_400_000;

  const [allLeads, draftRows, [{ value: openCount }], googleRows, myTasks] = await Promise.all([
    db.select().from(leads).where(eq(leads.teamId, team.id)).orderBy(desc(leads.createdAt)),
    db.select({ leadId: leadMessages.leadId }).from(leadMessages).where(and(eq(leadMessages.teamId, team.id), eq(leadMessages.kind, 'draft'))),
    db.select({ value: count() }).from(notifications).where(and(eq(notifications.teamId, team.id), eq(notifications.status, 'open'))),
    db.select({ kind: destinations.kind, config: destinations.config }).from(destinations)
      .where(and(eq(destinations.teamId, team.id), eq(destinations.kind, 'google'), eq(destinations.enabled, true))),
    listTasks(team.id, { assigneeId: user.id }),
  ]);
  const [taskData, proposals, activity, cookieStore] = await Promise.all([
    newTaskData(team.id, user.id),
    role === 'owner' ? taskProposals(team.id) : Promise.resolve([]),
    role === 'owner' ? mailActivity(team.id) : Promise.resolve(null),
    cookies(),
  ]);

  const firstName = user.name?.trim().split(/\s+/)[0] || null;
  // Salutation (réglage de ce navigateur) : le mot du serveur sert au titre et au mode « texte » ; le calendrier, lui,
  // choisit le sien dans le navigateur (« Bienvenue » au tout premier passage, « Bon retour » après une semaine).
  const greeting = greetingMode(cookieStore.get(GREETING_COOKIE)?.value);
  const now = new Date();
  const accountNew = now.getTime() - new Date(user.createdAt).getTime() < 7 * 86_400_000;
  const serverWord = greetingWord({ now, firstVisit: accountNew, accountNew, lastVisit: null });

  const googleLinked = googleRows.some((row) => isOAuthGoogle(row.kind, row.config) && googleLinkComplete(row.config));

  // Un profil de l'équipe (cuisine, service…) : son accueil, ce sont ses tâches.
  if (role !== 'owner') {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title={greetingText(serverWord, firstName)} />
        <TasksQuickCard tasks={myTasks} data={taskData} me={user.id} now={new Date()} />
      </div>
    );
  }

  const mailCategories = MAIL_CATEGORIES.map((key) => ({
    key,
    label: CATEGORY_LABELS[key],
    gmailLabel: LABELS[key],
    count: activity ? activity.months.reduce((sum, month) => sum + month.byCategory[key], 0) : 0,
    href: `/dashboard/emails?categorie=${key}`,
  }));
  const greetingTop = activity && (
    <HomeGreeting
      activity={activity}
      categories={mailCategories}
      accountNew={accountNew}
      mode={greeting}
      firstName={firstName}
      serverWord={serverWord}
    />
  );

  // Espace neuf : pas de chiffres vides. Le calendrier écrit « Bienvenue », puis trois étapes disent où en est la mise
  // en route (Google relié, fiche validée, premier e-mail rangé), avec une seule action à la fois.
  if (allLeads.length === 0) {
    const [[profileRow], suggestion, [{ value: mails }]] = await Promise.all([
      db.select({ trade: businessProfiles.trade, offers: businessProfiles.offers, description: businessProfiles.description })
        .from(businessProfiles).where(eq(businessProfiles.teamId, team.id)).limit(1),
      profileSuggestionFor(team.id),
      db.select({ value: count() }).from(mailItems).where(eq(mailItems.teamId, team.id)),
    ]);
    const googleOk = googleLinked && !googleRows.some((row) => row.config.reconnect === 'true');
    const filled = Boolean(profileRow?.trade?.trim() || profileRow?.offers?.trim() || profileRow?.description?.trim());
    const status = SETUP_PROFILES.find((value) => value === suggestion?.status) ?? null;
    const profile: SetupProfile = filled ? 'applique' : status ?? (googleOk ? 'en_cours' : null);
    return (
      <div className="mx-auto max-w-6xl">
        {greetingTop}
        <section aria-label="Mise en route" className="bg-card rounded-xl border p-4 sm:p-5">
          <SetupSteps google={googleLinked} profile={profile} firstMail={mails > 0} />
        </section>
        <Button asChild variant="ghost" className="mt-4">
          <Link href="/dashboard/demandes/nouvelle">Ajouter une demande à la main</Link>
        </Button>
      </div>
    );
  }

  const newDemands = allLeads.filter((lead) => lead.status === 'nouveau');
  const closed = allLeads.filter((lead) => lead.status === 'gagne' || lead.status === 'perdu');
  const wonCount = allLeads.filter((lead) => lead.status === 'gagne').length;
  const signedThisYear = allLeads
    .filter((lead) => lead.status === 'gagne' && new Date(lead.updatedAt) >= yearStart)
    .reduce((sum, lead) => sum + (lead.signedAmount ?? 0), 0);
  const responses = allLeads
    .filter((lead) => lead.firstResponseAt && new Date(lead.createdAt).getTime() >= since30)
    .map((lead) => (new Date(lead.firstResponseAt!).getTime() - new Date(lead.createdAt).getTime()) / 60_000);
  const avgResponse = responses.length ? responses.reduce((sum, value) => sum + value, 0) / responses.length : null;

  // « À faire » : uniquement des actions réelles, chacune mène à ce qu'il faut ouvrir.
  const tasksToday = myTasks
    .filter((task) => task.status !== 'terminee' && [task.scheduledStart, task.deadlineAt].some((iso) => iso && parisDay(iso) === today))
    .map((task) => ({ id: task.id, title: task.title, time: task.scheduledStart && parisDay(task.scheduledStart) === today ? parisTime(task.scheduledStart) : null }));
  const todo = buildTodo({
    leads: allLeads.map((lead) => ({ ...lead, createdAt: new Date(lead.createdAt), nextFollowUpAt: lead.nextFollowUpAt ? new Date(lead.nextFollowUpAt) : null })),
    draftedLeadIds: new Set(draftRows.map((row) => row.leadId)),
    conflicts: detectDateConflicts(allLeads),
    tasksToday,
    now: new Date(),
  });

  return (
    <div className="mx-auto max-w-6xl">
      {greetingTop}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground text-sm">
          {newDemands.length
            ? `${newDemands.length} client${newDemands.length > 1 ? 's attendent' : ' attend'} une réponse.`
            : 'Aucun client n’attend de réponse.'}
        </p>
        <Button asChild className="self-start sm:self-auto">
          <Link href="/dashboard/demandes/nouvelle"><Plus aria-hidden /> Nouvelle demande</Link>
        </Button>
      </div>

      <section aria-labelledby="a-faire" className="bg-card overflow-hidden rounded-xl border">
        <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-2">
          <h2 id="a-faire" className="text-base font-semibold">À faire</h2>
          {(todo.total > todo.items.length || openCount > 0) && (
            <Link href="/dashboard/notifications" className="text-muted-foreground hover:text-foreground text-sm transition-colors">
              Tout voir
            </Link>
          )}
        </div>
        {todo.items.length === 0 ? (
          <p className="text-muted-foreground px-4 pb-5 text-sm">Rien à faire pour l’instant : les nouvelles demandes arriveront ici.</p>
        ) : (
          <ul className="divide-border-subtle divide-y pb-1">
            {todo.items.map((item) => (
              <ListRow key={item.key} href={item.href} title={item.title} meta={item.meta} trailing={<ChevronRight aria-hidden className="size-4" />} />
            ))}
          </ul>
        )}
        {proposals.length > 0 && (
          <div className="border-t px-4 py-4">
            <TaskProposals proposals={proposals} data={taskData} />
          </div>
        )}
      </section>

      <section aria-label="Chiffres clés" className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Nouvelles demandes" value={newDemands.length} />
        <StatCard label="Délai de réponse" value={delayLabel(avgResponse)} hint="Sur les 30 derniers jours" />
        <StatCard label="Taux de signature" value={closed.length ? `${Math.round((wonCount / closed.length) * 100)} %` : '—'} />
        <StatCard label="Signé cette année" value={money.format(signedThisYear)} hint="Depuis le 1er janvier" />
      </section>

      <section aria-labelledby="pipeline" className="mt-8 mb-8">
        <h2 id="pipeline" className="mb-3 text-base font-semibold">Pipeline</h2>
        <LeadKanban leads={allLeads.map(({ id, coupleName, status, weddingDate, location, guests }) => ({ id, coupleName, status, weddingDate, location, guests }))} />
      </section>
    </div>
  );
}
