import Link from 'next/link';
import { and, count, eq, or, sum } from 'drizzle-orm';
import { Search } from 'lucide-react';
import { Sidebar } from '@/components/app/sidebar';
import { SetupGuide } from '@/components/app/setup-guide';
import { SectionTabs } from '@/components/app/section-tabs';
import { IncomingCall } from '@/components/app/appel-entrant';
import { db } from '@/lib/db/drizzle';
import { destinations, deviceTokens, leads, mailItems, notifications } from '@/lib/db/schema';
import { googleLinkComplete, isOAuthGoogle } from '@/lib/google/destination';
import { requireTeam } from '@/lib/team';
import { siteConfig } from '@/lib/config';
import { loadSetupSteps } from '@/lib/onboarding-data';
import { isAdminEmail } from '@/lib/admin/service';
import { feedbackForTeam } from '@/lib/feedback';

const money = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, team, plan } = await requireTeam();
  // Chaque chiffre affiché autour des pages vient de la base de l'équipe : aucune valeur d'exemple.
  const [[{ value: newLeads }], [{ value: todo }], [{ value: mailsToReview }], [{ value: signed }], googleRows, setupSteps, feedback, [{ value: phones }]] = await Promise.all([
    db.select({ value: count() }).from(leads).where(and(eq(leads.teamId, team.id), eq(leads.status, 'nouveau'))),
    db.select({ value: count() }).from(notifications).where(and(eq(notifications.teamId, team.id), eq(notifications.status, 'open'))),
    db.select({ value: count() }).from(mailItems).where(and(eq(mailItems.teamId, team.id), or(eq(mailItems.decidedBy, 'defaut'), eq(mailItems.labeled, false)))),
    db.select({ value: sum(leads.signedAmount) }).from(leads).where(and(eq(leads.teamId, team.id), eq(leads.status, 'gagne'))),
    db.select({ kind: destinations.kind, config: destinations.config }).from(destinations)
      .where(and(eq(destinations.teamId, team.id), eq(destinations.kind, 'google'), eq(destinations.enabled, true))),
    loadSetupSteps(team.id),
    feedbackForTeam(db, team.id, 5),
    db.select({ value: count() }).from(deviceTokens).where(eq(deviceTokens.teamId, team.id)),
  ]);
  const google = googleRows.filter((row) => isOAuthGoogle(row.kind, row.config) && row.config.refreshTokenEnc);
  const googleToRenew = google.some((row) => row.config.reconnect === 'true');
  // Liaison d'avant « tout en une fois » (un ou deux services) : un clic relie le reste.
  const googleToComplete = !googleToRenew && google.length > 0 && !google.some((row) => googleLinkComplete(row.config));
  const googleStatus = googleToRenew ? 'Google à reconnecter'
    : googleToComplete ? 'Google à compléter'
    : google.length ? `Google connecté${google.length > 1 ? ` (${google.length} comptes)` : ''}` : 'Connecter Google';

  return (
    <div className="min-h-dvh">
      <Sidebar
        teamName={team.name}
        userLabel={user.name || user.email}
        planName={plan.name}
        counters={{ newLeads, todo, mailsToReview }}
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
          <div className="ml-auto flex items-center gap-4 text-sm">
            {/* À compléter ou à relier : le clic part directement chez Google (lien simple, jamais préchargé). */}
            <a href={googleToComplete ? '/api/google/start' : '/dashboard/automatisations'} className="text-muted-foreground hover:text-foreground flex items-center gap-2 whitespace-nowrap">
              <span className={googleToRenew || googleToComplete ? 'bg-warning size-2 rounded-full' : google.length ? 'bg-success size-2 rounded-full' : 'bg-muted-foreground/40 size-2 rounded-full'} aria-hidden />
              {googleStatus}
            </a>
            <Link href="/dashboard/rapports" className="whitespace-nowrap font-medium tabular-nums" title="Montant des demandes gagnées">
              {money.format(Number(signed ?? 0))} signés
            </Link>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8 lg:py-10"><SectionTabs />{children}</main>
      </div>
      {/* Alerte d'appel seulement quand un téléphone est relié : aucune interrogation inutile sinon. */}
      {phones > 0 && <IncomingCall />}
      <SetupGuide teamId={team.id} firstName={user.name?.split(' ')[0] ?? null} steps={setupSteps} />
    </div>
  );
}
