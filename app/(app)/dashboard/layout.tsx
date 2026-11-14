import { Suspense } from 'react';
import { after } from 'next/server';
import { and, count, eq, isNull, ne, or } from 'drizzle-orm';
import { AlertTriangle } from 'lucide-react';
import { Sidebar } from '@/components/app/sidebar';
import { AccountMenu } from '@/components/app/account-menu';
import { WelcomeSheet } from '@/components/app/welcome-sheet';
import { SectionTabs } from '@/components/app/section-tabs';
import { MainFrame } from '@/components/app/main-frame';
import { IncomingCall } from '@/components/app/appel-entrant';
import { EditorBrowserNotice } from '@/components/app/environment-notices';
import { FluxBell, TeamFluxProvider } from '@/components/app/team-flux';
import { ToasterProvider } from '@/components/ui/toaster';
import { unreadCount } from '@/lib/production/service';
import { db } from '@/lib/db/drizzle';
import { businessProfiles, destinations, deviceTokens, leads, mailItems, notifications, workTasks } from '@/lib/db/schema';
import { googleLinkComplete, isOAuthGoogle } from '@/lib/google/destination';
import { requireTeam } from '@/lib/team';
import { hiddenSettingsFor } from '@/components/app/settings-index';
import { NavigationProgress } from '@/components/app/navigation-progress';
import { isAdminEmail } from '@/lib/admin/service';
import { feedbackForTeam } from '@/lib/feedback';
import { ensureGoogleProfile } from '@/lib/google/profile';
import { googleDestinationsForTeam } from '@/lib/google/connection';
import { prefillProfile, profileSuggestionFor } from '@/lib/onboarding-ai/prefill';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, team, plan, role } = await requireTeam();
  const owner = role === 'owner' && user.kind !== 'profil';
  // Chaque chiffre affiché autour des pages vient de la base de l'équipe : aucune valeur d'exemple.
  const [[{ value: newLeads }], [{ value: todo }], [{ value: mailsToReview }], googleRows, feedback, [{ value: phones }], teamUnread, [{ value: tasks }]] = await Promise.all([
    db.select({ value: count() }).from(leads).where(and(eq(leads.teamId, team.id), eq(leads.status, 'nouveau'))),
    db.select({ value: count() }).from(notifications).where(and(eq(notifications.teamId, team.id), eq(notifications.status, 'open'))),
    db.select({ value: count() }).from(mailItems).where(and(eq(mailItems.teamId, team.id), or(eq(mailItems.decidedBy, 'defaut'), eq(mailItems.labeled, false)))),
    db.select({ kind: destinations.kind, config: destinations.config }).from(destinations)
      .where(and(eq(destinations.teamId, team.id), eq(destinations.kind, 'google'), eq(destinations.enabled, true))),
    feedbackForTeam(db, team.id, 5),
    db.select({ value: count() }).from(deviceTokens).where(eq(deviceTokens.teamId, team.id)),
    unreadCount(team.id, user.id),
    db.select({ value: count() }).from(workTasks).where(and(eq(workTasks.teamId, team.id), eq(workTasks.assigneeId, user.id), ne(workTasks.status, 'terminee'), isNull(workTasks.deletedAt))),
  ]);
  // Fiche de l'entreprise : rassemblée pendant le chargement, validée en une fois dans une fenêtre (propriétaire seulement).
  const [[profile], suggestion, gmail] = await Promise.all([
    owner ? db.select().from(businessProfiles).where(eq(businessProfiles.teamId, team.id)).limit(1) : Promise.resolve([]),
    owner ? profileSuggestionFor(team.id) : Promise.resolve(null),
    owner ? googleDestinationsForTeam(team.id, 'gmail') : Promise.resolve([]),
  ]);
  const profileEmpty = !profile?.trade?.trim() && !profile?.offers?.trim() && !profile?.description?.trim();
  const collecting = owner && !suggestion && profileEmpty && gmail.some((row) => row.config.reconnect !== 'true');
  if (collecting) after(() => prefillProfile(team.id, team.name, `auto:mise-en-place:${team.id}`).then(() => undefined));
  const review = collecting || suggestion?.status === 'en_cours' ? 'en_cours' as const : suggestion?.status === 'pret' ? 'pret' as const : null;
  const fictional = process.env.SEED_DEMO === '1' || process.env.E2E_FIXTURES === '1';
  const google = googleRows.filter((row) => isOAuthGoogle(row.kind, row.config) && row.config.refreshTokenEnc);
  const googleToRenew = google.some((row) => row.config.reconnect === 'true');
  // Liaison d'avant « tout en une fois » (un ou deux services) : un clic relie le reste.
  const googleToComplete = !googleToRenew && google.length > 0 && !google.some((row) => googleLinkComplete(row.config));
  // Photo du compte Google en bas du menu : récupérée une fois, après l'affichage, pour un compte relié avant cette fonction.
  if (!user.image && google.length > 0) after(() => ensureGoogleProfile(user, team.id));
  const account = (
    <AccountMenu
      userLabel={user.name || user.email}
      userEmail={user.email}
      userImage={user.image}
      planName={plan.name}
      recentFeedback={feedback}
      hideAccount={user.kind === 'profil'}
    />
  );

  return (
    <TeamFluxProvider initialUnread={teamUnread}>
    <ToasterProvider>
    <div className="min-h-dvh">
      <Sidebar
        mobileExtra={<><FluxBell />{account}</>}
        hiddenSettings={hiddenSettingsFor(user, role)}
        counters={{ newLeads, todo, mailsToReview, tasks }}
        isAdmin={isAdminEmail(user.email)}
      />
      <div className="lg:pl-64">
        {/* Barre du haut (ordinateur) : la cloche de l'équipe, puis le compte. Sur téléphone, la barre du menu les porte. */}
        <header className="bg-background/80 sticky top-0 z-20 hidden h-14 items-center gap-4 border-b px-8 backdrop-blur lg:flex">
          <div className="ml-auto flex items-center gap-3">
            <FluxBell />
            {account}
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
        <Suspense fallback={null}><NavigationProgress /></Suspense>
      </div>
      {/* Alerte d'appel seulement quand un téléphone est relié : aucune interrogation inutile sinon. */}
      {phones > 0 && <IncomingCall since={new Date().toISOString()} />}
      {/* Toujours montée pour le propriétaire : la confirmation reste visible après l'enregistrement de la fiche. */}
      {owner && (
        <WelcomeSheet
          teamId={team.id}
          teamName={team.name}
          firstName={user.name?.trim().split(/\s+/)[0] || null}
          status={review}
          profile={profile ? {
            trade: profile.trade, city: profile.city, serviceArea: profile.serviceArea, description: profile.description, offers: profile.offers,
            pricing: profile.pricing, tone: profile.tone, signature: profile.signature, replyEmail: profile.replyEmail, phone: profile.phone, website: profile.website,
          } : null}
          suggestion={suggestion && review === 'pret' ? {
            data: suggestion.data, origins: suggestion.origins, sources: suggestion.sources, checks: suggestion.checks, collectedAt: suggestion.collectedAt?.toISOString() ?? null,
          } : null}
        />
      )}
    </div>
    </ToasterProvider>
    </TeamFluxProvider>
  );
}
