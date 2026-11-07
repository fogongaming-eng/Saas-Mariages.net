import Link from 'next/link';
import { and, count, desc, eq } from 'drizzle-orm';
import { ArrowRight, Inbox, Plug, Tags } from 'lucide-react';

import { db } from '@/lib/db/drizzle';
import { detectDateConflicts } from '@/lib/agenda-conflicts';
import { destinations, leads, leadMessages, notifications } from '@/lib/db/schema';
import { googleLinkComplete, isOAuthGoogle } from '@/lib/google/destination';
import { formatWeddingDate } from '@/lib/leads/render';
import { requireTeam } from '@/lib/team';
import { listTasks } from '@/lib/production/service';
import { Button } from '@/components/ui/button';
import { SendReplyDialog } from '@/components/app/send-reply-dialog';
import { LeadKanban } from '@/components/app/lead-kanban';
import { NewTaskButton } from '@/components/app/production/new-task-dialog';
import { TasksQuickCard } from '@/components/app/production/tasks-quick-card';
import { taskProposals } from '@/lib/production/proposals';
import { newTaskData } from '@/lib/production/new-task-data';

import styles from './dashboard.module.css';

export const dynamic = 'force-dynamic';

const money = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

function delayLabel(minutes: number | null) {
  if (minutes == null) return '—';
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))} min`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)} h`;
  return `${Math.round(minutes / 1440)} j`;
}

type Task = { color: string; text: string; href: string };

export default async function DashboardPage() {
  const { user, team, role } = await requireTeam();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
  const yearStart = new Date(Date.UTC(Number(today.slice(0, 4)), 0, 1));
  const since30 = Date.now() - 30 * 86_400_000;

  const [allLeads, draftRows, [{ value: openCount }], googleRows, myTasks] = await Promise.all([
    db.select().from(leads).where(eq(leads.teamId, team.id)).orderBy(desc(leads.createdAt)),
    db.select({ body: leadMessages.body, coupleName: leads.coupleName, leadId: leadMessages.leadId })
      .from(leadMessages)
      .innerJoin(leads, and(eq(leads.id, leadMessages.leadId), eq(leads.teamId, team.id)))
      .where(and(eq(leadMessages.teamId, team.id), eq(leadMessages.kind, 'draft')))
      .orderBy(desc(leadMessages.createdAt)),
    db.select({ value: count() }).from(notifications).where(and(eq(notifications.teamId, team.id), eq(notifications.status, 'open'))),
    db.select({ kind: destinations.kind, config: destinations.config }).from(destinations)
      .where(and(eq(destinations.teamId, team.id), eq(destinations.kind, 'google'), eq(destinations.enabled, true))),
    listTasks(team.id, { assigneeId: user.id }),
  ]);
  const [taskData, proposals] = await Promise.all([newTaskData(team.id, user.id), role === 'owner' ? taskProposals(team.id) : Promise.resolve([])]);

  const firstName = user.name?.trim().split(/\s+/)[0] || null;

  const googleLinked = googleRows.some((row) => isOAuthGoogle(row.kind, row.config) && googleLinkComplete(row.config));

  // Un profil de l'équipe (cuisine, service…) : son accueil, ce sont ses tâches.
  if (role !== 'owner') {
    return (
      <div className="mx-auto max-w-3xl">
        <h1 className="mb-6 text-2xl font-semibold sm:text-3xl">{firstName ? `Bonjour ${firstName}` : 'Bonjour'}</h1>
        <TasksQuickCard tasks={myTasks} data={taskData} me={user.id} now={new Date()} />
      </div>
    );
  }

  // Espace neuf : pas de chiffres vides ni de demande d'exemple, seulement les vraies premières étapes.
  if (allLeads.length === 0) {
    return (
      <div className="mx-auto max-w-2xl py-6 sm:py-12">
        <h1 className="text-3xl font-semibold sm:text-4xl">{firstName ? `Bienvenue ${firstName}` : 'Bienvenue'}</h1>
        <p className="text-muted-foreground mt-3 text-base">Aumatly reçoit vos demandes Mariages.net, prépare les réponses et vous laisse valider chaque envoi. {googleLinked ? 'Deux étapes' : 'Trois étapes'} pour démarrer :</p>
        <ol className="mt-8 space-y-3">
          {[
            // Google déjà relié en entier (par exemple à la connexion avec Google) : l'étape disparaît.
            ...(googleLinked ? [] : [{ icon: Plug, title: 'Connecter Google', text: 'Une seule autorisation : Gmail trie vos e-mails et récupère les demandes ; Agenda, Drive, Docs et Sheets sont utilisables ici aussitôt.', href: '/api/google/start', cta: 'Connecter Google' }]),
            { icon: Tags, title: 'Renseigner vos tarifs', text: 'Les prix des devis viennent de votre catalogue, jamais de l’IA.', href: '/dashboard/tarifs', cta: 'Ajouter mes tarifs' },
            { icon: Inbox, title: 'Ajouter une demande', text: 'Collez un e-mail de Mariages.net ou d’un client : la réponse se prépare aussitôt.', href: '/dashboard/demandes/nouvelle', cta: 'Ajouter une demande' },
          ].map((step, index) => (
            <li key={step.href} className="bg-card flex flex-col gap-4 rounded-2xl border p-5 sm:flex-row sm:items-center">
              <span className="bg-muted flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold">{index + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{step.title}</p>
                <p className="text-muted-foreground mt-1 text-sm">{step.text}</p>
              </div>
              {/* La liaison Google part chez Google : lien simple, jamais préchargé par Next. */}
              <Button asChild variant={index === 0 ? 'default' : 'outline'}>{step.href.startsWith('/api/') ? <a href={step.href}>{step.cta} <ArrowRight /></a> : <Link href={step.href}>{step.cta} <ArrowRight /></Link>}</Button>
            </li>
          ))}
        </ol>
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
  const upcomingWeddings = allLeads.filter((lead) => lead.weddingDate && lead.weddingDate >= today && lead.status !== 'perdu').length;
  const quoting = allLeads.filter((lead) => lead.status === 'devis').length;

  // « À faire maintenant » : uniquement des actions réelles, chacune mène à la demande concernée.
  const drafted = new Set(draftRows.map((row) => row.leadId));
  const tasks: Task[] = [];
  for (const lead of newDemands.slice(0, 4)) {
    tasks.push({ color: 'var(--pk)', text: drafted.has(lead.id) ? `Relire la réponse prête pour ${lead.coupleName}` : `Répondre à ${lead.coupleName}`, href: `/dashboard/demandes/${lead.id}` });
  }
  for (const conflict of detectDateConflicts(allLeads).slice(0, 3)) {
    tasks.push({ color: 'var(--or)', text: `Date du ${formatWeddingDate(conflict.date)} demandée par ${conflict.couples.join(' et ')}`, href: '/dashboard/agenda' });
  }
  const now = new Date();
  for (const lead of allLeads.filter((item) => item.nextFollowUpAt && new Date(item.nextFollowUpAt) <= now && (item.status === 'repondu' || item.status === 'devis')).slice(0, 3)) {
    tasks.push({ color: 'var(--bl)', text: `Relance n°${lead.followUpCount + 1} à envoyer à ${lead.coupleName}`, href: `/dashboard/demandes/${lead.id}` });
  }

  const draft = draftRows[0];
  const dateLabel = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }).format(new Date());

  return (
    <div>
      <div className="refonte-top">
        <div>
          <p className="text-muted-foreground m-0 first-letter:uppercase">{dateLabel}</p>
          <h2>
            {firstName ? `Bonjour ${firstName}, ` : ''}
            {newDemands.length
              ? `${newDemands.length} client${newDemands.length > 1 ? 's attendent' : ' attend'} une réponse.`
              : 'aucun client n’attend de réponse.'}
          </h2>
        </div>
        <div className="refonte-row">
          <NewTaskButton data={taskData} variant="outline" />
          <Link href="/dashboard/demandes/nouvelle" className="refonte-btn prim">+ Nouvelle demande</Link>
        </div>
      </div>
      <TasksQuickCard tasks={myTasks} data={taskData} me={user.id} now={now} proposals={proposals} />

      {openCount > 0 && (
        <Link href="/dashboard/notifications" className="bg-card hover:bg-muted/60 mb-6 flex items-center justify-between gap-4 rounded-2xl border px-6 py-4 transition-colors">
          <span>
            <span className="block text-lg font-semibold">{openCount} élément{openCount > 1 ? 's' : ''} à traiter</span>
            <span className="text-muted-foreground text-sm">Réponses à préparer, relances et rappels : générez, répondez ou reportez en un clic.</span>
          </span>
          <span className="flex shrink-0 items-center gap-2 text-sm font-medium">Ouvrir <ArrowRight className="size-4" /></span>
        </Link>
      )}

      <div className={`refonte-kpis ${styles.kpis}`}>
        <div className={`refonte-card refonte-kpi ${styles.kpi}`}>
          <i className={`refonte-glow ${styles.glow}`} style={{ background: 'var(--bl)' }} />
          <small>Nouvelles demandes</small>
          <strong>{newDemands.length}</strong>
        </div>
        <div className={`refonte-card refonte-kpi ${styles.kpi}`}>
          <i className={`refonte-glow ${styles.glow}`} style={{ background: 'var(--vi)' }} />
          <small>Délai de réponse (30 jours)</small>
          <strong>{delayLabel(avgResponse)}</strong>
        </div>
        <div className={`refonte-card refonte-kpi ${styles.kpi}`}>
          <i className={`refonte-glow ${styles.glow}`} style={{ background: 'var(--pk)' }} />
          <small>Taux de signature</small>
          <strong>{closed.length ? `${Math.round((wonCount / closed.length) * 100)} %` : '—'}</strong>
        </div>
        <div className={`refonte-card refonte-kpi ${styles.kpi}`}>
          <i className={`refonte-glow ${styles.glow}`} style={{ background: 'var(--or)' }} />
          <small>Chiffre signé depuis le 1er janvier</small>
          <strong>{money.format(signedThisYear)}</strong>
        </div>
      </div>

      <div className="refonte-cols" style={{ marginBottom: 32 }}>
        <div className="refonte-card min-w-0">
          <h3>Pipeline</h3>
          <LeadKanban leads={allLeads.map(({ id, coupleName, status, weddingDate, location, guests }) => ({ id, coupleName, status, weddingDate, location, guests }))} />
        </div>

        <div className="refonte-card min-w-0">
          <h3>À faire maintenant</h3>
          {tasks.length === 0 ? (
            <div className="refonte-task"><span className="refonte-dot" style={{ background: 'var(--gr)' }} /><span>Rien d’urgent : les nouvelles demandes apparaîtront ici.</span></div>
          ) : tasks.map((task) => (
            <Link href={task.href} className="refonte-task hover:text-foreground" key={`${task.href}-${task.text}`}>
              <span className="refonte-dot" style={{ background: task.color }} />
              <span className="min-w-0 flex-1">{task.text}</span>
              <ArrowRight className="text-muted-foreground size-4 shrink-0" aria-hidden />
            </Link>
          ))}

          <div className="refonte-ai">
            {draft ? (
              <>
                <b>Brouillon IA prêt</b> · « {draft.body.slice(0, 90).replace(/\s+/g, ' ')}… »
                <span className="text-muted-foreground mt-1 block text-xs">Pour {draft.coupleName}</span>
                <div className="refonte-row" style={{ marginTop: 8 }}>
                  <SendReplyDialog leadId={draft.leadId} coupleName={draft.coupleName} draftText={draft.body} />
                  <Link href={`/dashboard/demandes/${draft.leadId}`} className="refonte-btn" style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}>Modifier</Link>
                </div>
              </>
            ) : (
              <><b>Aucun brouillon en attente</b> · ouvrez une demande pour préparer la réponse avec l’IA.</>
            )}
          </div>
        </div>
      </div>

      <div className={`refonte-fold ${styles.folder}`}>
        <Link href="/dashboard/demandes" className="refonte-folder" style={{ '--art': 'linear-gradient(130deg,#172033,#53657c 30%,#d8b7b8 48%,#26374e 70%)' } as React.CSSProperties}>
          <i className="s a" /><i className="s b" /><i className="s" />
          <div className="c" />
          <em>Demandes</em>
          <small>{newDemands.length} à traiter</small>
          <u>+</u>
        </Link>
        <Link href="/dashboard/clients" className="refonte-folder" style={{ '--art': 'linear-gradient(120deg,#e9d6f5,#875BFF55 50%,#f6e8ee)' } as React.CSSProperties}>
          <i className="s a" /><i className="s b" /><i className="s" />
          <div className="c" />
          <em>Clients</em>
          <small>{allLeads.length} dossier{allLeads.length > 1 ? 's' : ''}</small>
          <u>+</u>
        </Link>
        <Link href="/dashboard/agenda" className="refonte-folder dk" style={{ '--art': 'linear-gradient(130deg,#182b26,#2d4639 22%,#d6b8bc 36%,#a13d45 46%,#314765 62%,#17171c)' } as React.CSSProperties}>
          <i className="s a" /><i className="s b" /><i className="s" />
          <div className="c" />
          <em>Agenda</em>
          <small>{upcomingWeddings} mariage{upcomingWeddings > 1 ? 's' : ''} à venir</small>
        </Link>
        <Link href="/dashboard/tarifs" className="refonte-folder" style={{ '--art': 'linear-gradient(120deg,#d9f3ee,#39CDBB66 50%,#fff3d6)' } as React.CSSProperties}>
          <i className="s a" /><i className="s b" /><i className="s" />
          <div className="c" />
          <em>Devis</em>
          <small>{quoting} demande{quoting > 1 ? 's' : ''} au stade devis</small>
          <u>+</u>
        </Link>
      </div>
    </div>
  );
}
