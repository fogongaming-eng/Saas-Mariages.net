import type { Metadata } from 'next';
import { CreditCard, ExternalLink } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/app/page-header';
import { PricingTable } from '@/components/pricing-table';
import { SubmitButton } from '@/components/submit-button';
import { customerPortalAction } from '@/lib/payments/actions';
import { getUsage } from '@/lib/leads/service';
import { requireTeam } from '@/lib/team';
import { paidPlansEnabled } from '@/lib/config';

export const metadata: Metadata = { title: 'Abonnement' };
export const dynamic = 'force-dynamic';

const STATUS: Record<string, string> = { active: 'Actif', trialing: 'Période d’essai', past_due: 'Paiement en attente', canceled: 'Résilié', unpaid: 'Impayé' };
const NOTICES: Record<string, string> = { confirme: 'Merci ! Votre abonnement est actif.', erreur: 'Le paiement n’a pas pu être confirmé. Si vous avez été débité, contactez-nous.' };

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ paiement?: string }> }) {
  const { team, plan, role } = await requireTeam();
  const { paiement } = await searchParams;
  const usage = await getUsage(team.id);
  const ratio = Math.min(1, usage.aiDrafts / plan.aiDraftsPerMonth);
  return (
    <>
      <PageHeader title="Abonnement" description="Votre forfait, votre consommation et vos factures." />
      {paiement && NOTICES[paiement] && <p className={`mb-6 rounded-xl px-4 py-3 text-sm ${paiement === 'confirme' ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive'}`}>{NOTICES[paiement]}</p>}
      <Card className="mb-10">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="flex items-center gap-2"><CreditCard className="text-primary size-4" /> Forfait {plan.name}</CardTitle>
          {team.subscriptionStatus && <Badge variant={team.subscriptionStatus === 'past_due' ? 'warning' : 'success'}>{STATUS[team.subscriptionStatus] ?? team.subscriptionStatus}</Badge>}
        </CardHeader>
        <CardContent className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <div className="max-w-md">
            <div className="text-muted-foreground mb-1.5 flex justify-between text-sm"><span>Réponses IA ce mois-ci</span><span className="text-foreground font-medium">{usage.aiDrafts} / {plan.aiDraftsPerMonth}</span></div>
            <div className="bg-muted h-2 overflow-hidden rounded-full"><div className={ratio >= 1 ? 'bg-destructive h-full' : 'bg-primary h-full'} style={{ width: `${ratio * 100}%` }} /></div>
            <p className="text-muted-foreground mt-2 text-xs">{usage.leads} demande{usage.leads > 1 ? 's' : ''} reçue{usage.leads > 1 ? 's' : ''} ce mois. Compteurs remis à zéro le 1er de chaque mois.</p>
          </div>
          {team.stripeCustomerId && role === 'owner' && (
            <form action={customerPortalAction}><SubmitButton variant="outline"><ExternalLink /> Gérer l’abonnement et les factures</SubmitButton></form>
          )}
        </CardContent>
      </Card>
      {paidPlansEnabled ? <>
        <h2 className="mb-5 text-2xl font-semibold">Changer de forfait</h2>
        <PricingTable />
      </> : (
        <p className="bg-secondary/60 rounded-2xl p-5 text-sm">Aumatly est gratuit pendant le lancement : toutes les fonctions sont incluses. Des forfaits payants arriveront plus tard ; vous serez prévenu à l’avance et rien ne sera prélevé sans votre accord.</p>
      )}
    </>
  );
}
