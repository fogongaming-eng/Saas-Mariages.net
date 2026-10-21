import type { Metadata } from 'next';
import { PricingTable } from '@/components/pricing-table';
import { paidPlansEnabled } from '@/lib/config';

export const metadata: Metadata = { title: 'Tarifs', description: 'Aumatly est gratuit pendant le lancement : toutes les fonctions offertes, sans carte bancaire.' };

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ paiement?: string }> }) {
  const { paiement } = await searchParams;
  return (
    <section className="bg-grain">
      <div className="mx-auto max-w-6xl px-5 py-20">
        <div className="mx-auto max-w-2xl text-center">
          <h1 className="text-5xl font-semibold text-balance">{paidPlansEnabled ? 'Des tarifs simples, sans engagement.' : 'Gratuit pendant le lancement.'}</h1>
          <p className="text-muted-foreground mt-4 text-lg">{paidPlansEnabled ? 'Tous les forfaits incluent la capture automatique des demandes. Résiliable à tout moment.' : 'Toutes les fonctions sont offertes aux premiers prestataires, sans carte bancaire.'}</p>
          {paiement === 'indisponible' && <p className="bg-accent text-accent-foreground mt-6 rounded-xl px-4 py-3 text-sm">Le paiement en ligne n’est pas encore ouvert. Vous pouvez commencer avec le forfait Découverte.</p>}
        </div>
        <div className="mt-14"><PricingTable /></div>
        {paidPlansEnabled && <p className="text-muted-foreground mt-8 text-center text-sm">Prix TTC. Paiement sécurisé par Stripe, factures disponibles dans votre espace.</p>}
      </div>
    </section>
  );
}
