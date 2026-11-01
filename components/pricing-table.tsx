import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SubmitButton } from '@/components/submit-button';
import { checkoutAction } from '@/lib/payments/actions';
import { getStripePrices, TRIAL_DAYS } from '@/lib/payments/stripe';
import { getUser } from '@/lib/db/queries';
import { LAUNCH_PLAN, PLANS, type Plan } from '@/lib/plans';
import { paidPlansEnabled } from '@/lib/config';
import { cn } from '@/lib/utils';

/** Pendant le lancement : une seule offre gratuite, et les futurs tarifs annoncés sans paiement possible. */
async function LaunchPricing({ inApp }: { inApp: boolean }) {
  const user = await getUser();
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1.15fr_1fr]">
      <div className="bg-card border-primary ring-primary relative flex flex-col rounded-lg border p-8 shadow-[0_20px_50px_-20px] shadow-primary/30 ring-1">
        <Badge variant="secondary" className="absolute -top-3 left-8">Offre de lancement</Badge>
        <h3 className="text-2xl font-semibold">Gratuit pendant le lancement</h3>
        <p className="text-muted-foreground mt-2">{LAUNCH_PLAN.description} Aucune carte bancaire demandée.</p>
        <p className="mt-6 flex items-baseline gap-2"><span className="font-display text-6xl font-semibold tracking-tight">0 €</span><span className="text-muted-foreground text-sm">sans engagement</span></p>
        <ul className="mt-7 grid gap-3 text-sm sm:grid-cols-2">
          {LAUNCH_PLAN.features.map((feature) => <li key={feature} className="flex gap-2.5"><Check className="text-success mt-0.5 size-4 shrink-0" />{feature}</li>)}
        </ul>
        {inApp
          ? <p className="text-success mt-8 flex items-center gap-2 text-sm font-medium"><Check className="size-4" /> Vous en profitez déjà : rien à payer, rien à faire.</p>
          : <Button asChild size="lg" className="mt-8"><Link href={user ? '/dashboard' : '/inscription'}>{user ? 'Accéder à mon espace' : 'Créer mon espace gratuitement'} <ArrowRight /></Link></Button>}
      </div>
      <div className="rounded-lg border border-dashed p-7">
        <p className="font-medium">Après le lancement</p>
        <p className="text-muted-foreground mt-1 text-sm">Les forfaits payants arriveront plus tard. Vous serez prévenu à l’avance, et rien ne sera jamais prélevé sans votre accord.</p>
        <ul className="mt-5 divide-y text-sm">
          {Object.values(PLANS).map((plan) => (
            <li key={plan.key} className="flex items-baseline justify-between gap-4 py-3">
              <span><span className="font-medium">{plan.name}</span><span className="text-muted-foreground block text-xs">{plan.description}</span></span>
              <span className="font-display shrink-0 text-lg font-semibold">{plan.priceEur === 0 ? 'Gratuit' : `${plan.priceEur} €/mois`}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Les offres. `inApp` : affichées dans l'espace du prestataire (page Abonnement), sans bouton d'inscription. */
export async function PricingTable({ inApp = false }: { inApp?: boolean } = {}) {
  if (!paidPlansEnabled) return <LaunchPricing inApp={inApp} />;
  const [prices, user] = await Promise.all([getStripePrices(), getUser()]);
  const priceFor = (plan: Plan) => prices.find((price) => price.productName.toLowerCase() === plan.name.toLowerCase() && price.interval === 'month');

  return (
    <div className="grid gap-5 md:grid-cols-3">
      {Object.values(PLANS).map((plan) => {
        const price = priceFor(plan);
        const featured = plan.key === 'essentiel';
        const amount = price?.unitAmount != null ? price.unitAmount / 100 : plan.priceEur;
        return (
          <div key={plan.key} className={cn('bg-card relative flex flex-col rounded-lg border p-7', featured && 'border-primary shadow-[0_20px_50px_-20px] shadow-primary/30 ring-primary ring-1')}>
            {featured && <Badge variant="secondary" className="absolute -top-3 left-7">Le plus choisi</Badge>}
            <h3 className="text-xl font-semibold">{plan.name}</h3>
            <p className="text-muted-foreground mt-1.5 min-h-10 text-sm">{plan.description}</p>
            <p className="mt-6 flex items-baseline gap-1">
              <span className="font-display text-5xl font-semibold tracking-tight">{amount.toLocaleString('fr-FR')} €</span>
              <span className="text-muted-foreground text-sm">{plan.priceEur === 0 ? 'pour toujours' : '/ mois'}</span>
            </p>
            <p className="text-muted-foreground mt-1 text-xs">{plan.priceEur === 0 ? 'Sans carte bancaire' : `${TRIAL_DAYS} jours d’essai gratuit · sans engagement`}</p>
            <ul className="mt-7 flex-1 space-y-3 text-sm">
              {plan.features.map((feature) => <li key={feature} className="flex gap-2.5"><Check className="text-success mt-0.5 size-4 shrink-0" />{feature}</li>)}
            </ul>
            <div className="mt-8">
              {plan.priceEur === 0 || !price ? (
                <Button asChild variant={featured ? 'default' : 'outline'} className="w-full" size="lg">
                  <Link href={user ? '/dashboard' : '/inscription'}>{plan.priceEur === 0 ? 'Commencer gratuitement' : 'Démarrer l’essai'} <ArrowRight /></Link>
                </Button>
              ) : user ? (
                <form action={checkoutAction}>
                  <input type="hidden" name="priceId" value={price.id} />
                  <SubmitButton className="w-full" size="lg" variant={featured ? 'default' : 'outline'}>Démarrer l’essai <ArrowRight /></SubmitButton>
                </form>
              ) : (
                <Button asChild variant={featured ? 'default' : 'outline'} className="w-full" size="lg">
                  <Link href={`/inscription?redirect=checkout&priceId=${encodeURIComponent(price.id)}`}>Démarrer l’essai <ArrowRight /></Link>
                </Button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
