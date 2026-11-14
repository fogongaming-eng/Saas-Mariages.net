import Link from 'next/link';
import { cookies } from 'next/headers';
import { and, count, desc, eq } from 'drizzle-orm';
import { CheckCircle2, ChevronRight, Plus } from 'lucide-react';

import { db } from '@/lib/db/drizzle';
import { detectDateConflicts } from '@/lib/agenda-conflicts';
import { destinations, leads, leadMessages, MAIL_CATEGORIES, notifications } from '@/lib/db/schema';
import { googleLinkComplete, isOAuthGoogle } from '@/lib/google/destination';
import { GREETING_COOKIE, greetingMode } from '@/lib/greeting/mode';
import { greetingText, greetingWord } from '@/lib/greeting/words';
import { buildTodo } from '@/lib/home/todo';
import { mailActivity } from '@/lib/mailbox/activity';
import { CATEGORY_LABELS, LABELS } from '@/lib/mailbox/triage-labels';
import { requireTeam } from '@/lib/team';
import { listTasks } from '@/lib/production/service';
import { Button } from '@/components/ui/button';
import { HomeGreeting } from '@/components/app/home-greeting';
import { LeadKanban } from '@/components/app/lead-kanban';
import { ListRow } from '@/components/app/list-row';
import { PageHeader } from '@/components/app/page-header';
import { StatCard } from '@/components/app/stat-card';
import { TaskProposals } from '@/components/app/production/task-proposals';
import { TasksQuickCard } from '@/components/app/production/tasks-quick-card';
import { taskProposals } from '@/lib/production/proposals';
import { newTaskData } from '@/lib/production/new-task-data';

export const dynamic = 'force-dynamic';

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

  // Espace neuf : pas de chiffres vides ni de liste d'étapes. Une phrase, une action ; le reste arrive tout seul.
  if (allLeads.length === 0) {
    return (
      <div className="mx-auto max-w-xl py-10 sm:py-20">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{firstName ? `Bienvenue, ${firstName}` : 'Bienvenue'}</h1>
        <p className="text-muted-foreground mt-4 text-base leading-relaxed">
          {googleLinked
            ? 'Tout est prêt : vos prochaines demandes arriveront ici, avec une réponse préparée.'
            : 'Reliez votre compte Google : vos demandes, votre agenda et vos fichiers arrivent tout seuls.'}
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          {googleLinked ? (
            <Button asChild variant="outline"><Link href="/dashboard/demandes/nouvelle">Ajouter une demande</Link></Button>
          ) : (
            <>
              {/* La liaison part chez Google : lien simple, jamais préchargé par Next. */}
              <Button asChild><a href="/api/google/start">Connecter Google</a></Button>
              <Button asChild variant="ghost"><Link href="/dashboard/demandes/nouvelle">Ajouter une demande à la main</Link></Button>
            </>
          )}
        </div>
        {googleLinked && (
          <p className="text-muted-foreground mt-12 flex items-center gap-2 text-sm">
            <CheckCircle2 className="text-success size-4 shrink-0" aria-hidden /> Compte Google relié : Gmail, Agenda, Drive, Docs et Sheets.
          </p>
        )}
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

  const mailCategories = MAIL_CATEGORIES.map((key) => ({
    key,
    label: CATEGORY_LABELS[key],
    gmailLabel: LABELS[key],
    count: activity ? activity.months.reduce((sum, month) => sum + month.byCategory[key], 0) : 0,
    href: `/dashboard/emails?categorie=${key}`,
  }));

  return (
    <div className="mx-auto max-w-6xl">
      {activity && (
        <HomeGreeting
          activity={activity}
          categories={mailCategories}
          accountNew={accountNew}
          mode={greeting}
          firstName={firstName}
          serverWord={serverWord}
        />
      )}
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
