import { after } from 'next/server';
import { and, count, eq, ne, or } from 'drizzle-orm';
import { AlertTriangle, Search } from 'lucide-react';
import { Sidebar } from '@/components/app/sidebar';
import { PlanButton, type PlanSummary } from '@/components/app/plan-button';
import { SetupGuide } from '@/components/app/setup-guide';
import { SectionTabs } from '@/components/app/section-tabs';
import { MainFrame } from '@/components/app/main-frame';
import { IncomingCall } from '@/components/app/appel-entrant';
import { EditorBrowserNotice } from '@/components/app/environment-notices';
import { FluxBell, TeamFluxProvider } from '@/components/app/team-flux';
import { unreadCount } from '@/lib/production/service';
import { db } from '@/lib/db/drizzle';
import { destinations, deviceTokens, leads, mailItems, notifications, teamMembers, workTasks } from '@/lib/db/schema';
import { googleLinkComplete, isOAuthGoogle } from '@/lib/google/destination';
import { requireTeam } from '@/lib/team';
import { siteConfig } from '@/lib/config';
import { loadSetupSteps } from '@/lib/onboarding-data';
import { isAdminEmail } from '@/lib/admin/service';
import { feedbackForTeam } from '@/lib/feedback';
import { getUsage } from '@/lib/leads/service';
import { ensureGoogleProfile } from '@/lib/google/profile';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, team, plan } = await requireTeam();
  // Chaque chiffre affiché autour des pages vient de la base de l'équipe : aucune valeur d'exemple.
  const [[{ value: newLeads }], [{ value: todo }], [{ value: mailsToReview }], googleRows, setupSteps, feedback, [{ value: phones }], usage, [{ value: members }], teamUnread, [{ value: tasks }]] = await Promise.all([
    db.select({ value: count() }).from(leads).where(and(eq(leads.teamId, team.id), eq(leads.status, 'nouveau'))),
    db.select({ value: count() }).from(notifications).where(and(eq(notifications.teamId, team.id), eq(notifications.status, 'open'))),
    db.select({ value: count() }).from(mailItems).where(and(eq(mailItems.teamId, team.id), or(eq(mailItems.decidedBy, 'defaut'), eq(mailItems.labeled, false)))),
    db.select({ kind: destinations.kind, config: destinations.config }).from(destinations)
      .where(and(eq(destinations.teamId, team.id), eq(destinations.kind, 'google'), eq(destinations.enabled, true))),
    loadSetupSteps(team.id),
    feedbackForTeam(db, team.id, 5),
    db.select({ value: count() }).from(deviceTokens).where(eq(deviceTokens.teamId, team.id)),
    getUsage(team.id),
    db.select({ value: count() }).from(teamMembers).where(eq(teamMembers.teamId, team.id)),
    unreadCount(team.id, user.id),
    db.select({ value: count() }).from(workTasks).where(and(eq(workTasks.teamId, team.id), eq(workTasks.assigneeId, user.id), ne(workTasks.status, 'terminee'))),
  ]);
  const fictional = process.env.SEED_DEMO === '1' || process.env.E2E_FIXTURES === '1';
  const google = googleRows.filter((row) => isOAuthGoogle(row.kind, row.config) && row.config.refreshTokenEnc);
  const googleToRenew = google.some((row) => row.config.reconnect === 'true');
  // Liaison d'avant « tout en une fois » (un ou deux services) : un clic relie le reste.
  const googleToComplete = !googleToRenew && google.length > 0 && !google.some((row) => googleLinkComplete(row.config));
  // Photo du compte Google en bas du menu : récupérée une fois, après l'affichage, pour un compte relié avant cette fonction.
  if (!user.image && google.length > 0) after(() => ensureGoogleProfile(user, team.id));
  // L'offre en cours, ses limites et où en est le mois : tout vient des compteurs de l'équipe.
  const planSummary: PlanSummary = {
    name: plan.name,
    priceEur: plan.priceEur,
    note: plan.description,
    limits: [
      { label: 'Réponses rédigées par l’IA', used: usage.aiDrafts, max: plan.aiDraftsPerMonth, hint: 'Ce mois-ci ; le compteur repart à zéro le 1er.' },
      { label: 'Demandes reçues ce mois-ci', used: usage.leads, max: null },
      { label: 'Utilisateurs', used: members, max: plan.maxMembers },
    ],
    top: plan.key === 'pro' && plan.priceEur > 0,
  };

  return (
    <TeamFluxProvider initialUnread={teamUnread}>
    <div className="min-h-dvh">
      <Sidebar
        mobileExtra={<FluxBell />}
        teamName={team.name}
        userLabel={user.name || user.email}
        userImage={user.image}
        planName={plan.name}
        upgrade={!planSummary.top}
        counters={{ newLeads, todo, mailsToReview, tasks }}
        supportEmail={siteConfig.supportEmail}
        isAdmin={isAdminEmail(user.email)}
        feedback={feedback}
      />
      <div className="lg:pl-64">
        <header className="bg-background/80 sticky top-0 z-20 hidden h-14 items-center gap-4 border-b px-6 backdrop-blur sm:flex lg:px-8">
          <form action="/dashboard/demandes" method="get" role="search" className="relative w-full max-w-sm">
            <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden />
            <input
              name="q"
              type="search"
              placeholder="Rechercher un couple, un e-mail, un lieu…"
              aria-label="Rechercher dans les demandes"
              className="border-input bg-card h-9 w-full rounded-xl border pr-3 pl-9 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </form>
          <div className="ml-auto flex items-center gap-3">
            <FluxBell />
            <PlanButton plan={planSummary} />
          </div>
        </header>
        <MainFrame top={<>
          {/* Données fictives (présentation, tests) : impossible de confondre cette version avec la vraie. */}
          {fictional && (
            <div role="note" className="bg-warning/10 mb-6 rounded-lg px-4 py-3 text-sm">
              <span className="font-medium">Version d’essai, données fictives.</span> Ce n’est pas votre version réelle : celle-ci
              s’ouvre avec « Démarrer Aumatly », reliée à vos comptes.
            </div>
          )}
          <EditorBrowserNotice />
          {/* Seulement quand Google demande une action : le lien part directement chez Google (jamais préchargé). */}
          {(googleToRenew || googleToComplete) && (
            <div role="status" className="bg-warning/10 mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-4 py-3 text-sm">
              <AlertTriangle className="text-warning size-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">
                {googleToRenew
                  ? 'Google doit être reconnecté : le tri des e-mails et vos applications Google sont en pause.'
                  : 'Votre liaison Google est incomplète : un clic relie toutes vos applications Google.'}
              </span>
              <a href="/api/google/start" className="font-medium whitespace-nowrap underline-offset-4 hover:underline">{googleToRenew ? 'Reconnecter Google' : 'Compléter la liaison'}</a>
            </div>
          )}
          <SectionTabs />
        </>}>
          {children}
        </MainFrame>
      </div>
      {/* Alerte d'appel seulement quand un téléphone est relié : aucune interrogation inutile sinon. */}
      {phones > 0 && <IncomingCall />}
      <SetupGuide teamId={team.id} firstName={user.name?.split(' ')[0] ?? null} steps={setupSteps} />
    </div>
    </TeamFluxProvider>
  );
}
