import type { Metadata } from 'next';
import { CreditCard, ExternalLink } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/app/page-header';
import { PlanLimits } from '@/components/app/plan-limits';
import { PricingTable } from '@/components/pricing-table';
import { SubmitButton } from '@/components/submit-button';
import { customerPortalAction } from '@/lib/payments/actions';
import { count, eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { teamMembers } from '@/lib/db/schema';
import { getUsage } from '@/lib/leads/service';
import { requireTeam } from '@/lib/team';
import { paidPlansEnabled } from '@/lib/config';

export const metadata: Metadata = { title: 'Facturation et abonnement' };
export const dynamic = 'force-dynamic';

const STATUS: Record<string, string> = { active: 'Actif', trialing: 'Période d’essai', past_due: 'Paiement en attente', canceled: 'Résilié', unpaid: 'Impayé' };
const NOTICES: Record<string, string> = { confirme: 'Merci ! Votre abonnement est actif.', erreur: 'Le paiement n’a pas pu être confirmé. Si vous avez été débité, contactez-nous.' };

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ paiement?: string }> }) {
  const { team, plan, role } = await requireTeam();
  const { paiement } = await searchParams;
  const [usage, [{ value: members }]] = await Promise.all([
    getUsage(team.id),
    db.select({ value: count() }).from(teamMembers).where(eq(teamMembers.teamId, team.id)),
  ]);
  // L'offre en cours, ses limites et où en est le mois : tout vient des compteurs de l'équipe.
  const limits = [
    { label: 'Réponses rédigées par l’IA', used: usage.aiDrafts, max: plan.aiDraftsPerMonth, hint: 'Ce mois-ci ; le compteur repart à zéro le 1er.' },
    { label: 'Demandes reçues ce mois-ci', used: usage.leads, max: null },
    { label: 'Profils', used: members, max: plan.maxMembers },
  ];
  return (
    <>
      <PageHeader title="Facturation et abonnement" description="Votre forfait, votre consommation et vos factures." />
      {paiement && NOTICES[paiement] && <p className={`mb-6 rounded-lg px-4 py-3 text-sm ${paiement === 'confirme' ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive'}`}>{NOTICES[paiement]}</p>}
      <Card className="mb-10">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="flex items-center gap-2"><CreditCard className="text-primary size-4" /> Forfait {plan.name}</CardTitle>
          {team.subscriptionStatus && <Badge variant={team.subscriptionStatus === 'past_due' ? 'warning' : 'success'}>{STATUS[team.subscriptionStatus] ?? team.subscriptionStatus}</Badge>}
        </CardHeader>
        <CardContent className="grid gap-6 sm:grid-cols-[1fr_auto] sm:items-end">
          <div className="max-w-md">
            <PlanLimits limits={limits} />
          </div>
          {team.stripeCustomerId && role === 'owner' && (
            <form action={customerPortalAction}><SubmitButton variant="outline"><ExternalLink /> Gérer l’abonnement et les factures</SubmitButton></form>
          )}
        </CardContent>
      </Card>
      <h2 className="mb-3 text-base font-semibold">{paidPlansEnabled ? 'Changer de forfait' : 'Les offres'}</h2>
      <PricingTable inApp />
    </>
  );
}
