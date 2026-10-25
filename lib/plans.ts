import type { Team } from '@/lib/db/schema';
import { arePaidPlansEnabled } from '@/lib/config';

// Forfaits. Le nom Stripe du produit (« Essentiel », « Pro ») sélectionne le forfait :
// le script de seed crée ces produits avec ces noms.
export type PlanKey = 'decouverte' | 'essentiel' | 'pro';

export type Plan = {
  key: PlanKey;
  name: string;
  priceEur: number;
  description: string;
  aiDraftsPerMonth: number;
  autoFollowUp: boolean;
  maxMembers: number;
  features: string[];
};

export const PLANS: Record<PlanKey, Plan> = {
  decouverte: {
    key: 'decouverte',
    name: 'Découverte',
    priceEur: 0,
    description: 'Pour tester Aumatly sur vos premières demandes.',
    aiDraftsPerMonth: 15,
    autoFollowUp: false,
    maxMembers: 1,
    features: ['Demandes illimitées', '15 réponses IA par mois', 'Capture automatique des demandes', 'Modèles, agenda et statistiques', 'Rappels de relance'],
  },
  essentiel: {
    key: 'essentiel',
    name: 'Essentiel',
    priceEur: 29,
    description: 'Pour les indépendants qui veulent répondre vite, à chaque demande.',
    aiDraftsPerMonth: 300,
    autoFollowUp: true,
    maxMembers: 2,
    features: ['Tout Découverte', '300 réponses IA par mois', 'Relances envoyées automatiquement', '2 utilisateurs'],
  },
  pro: {
    key: 'pro',
    name: 'Pro',
    priceEur: 59,
    description: 'Pour les lieux, agences et équipes qui gèrent un fort volume.',
    aiDraftsPerMonth: 1500,
    autoFollowUp: true,
    maxMembers: 10,
    features: ['Tout Essentiel', '1 500 réponses IA par mois', 'Jusqu’à 10 utilisateurs'],
  },
};

/** Offre de lancement : les fonctions Essentiel, gratuitement, tant que le paiement n'est pas ouvert. */
export const LAUNCH_PLAN: Plan = {
  ...PLANS.essentiel,
  name: 'Lancement',
  priceEur: 0,
  description: 'Toutes les fonctions Essentiel, offertes pendant le lancement.',
  features: ['Demandes illimitées, reçues depuis Gmail', '300 réponses IA par mois', 'Agenda et tableur Google tenus à jour', 'Devis Word et relances automatiques', 'Nom du couple affiché quand il appelle (Android)', '2 utilisateurs'],
};

const ACTIVE = ['active', 'trialing', 'past_due'];

export function planForTeam(team: Pick<Team, 'planName' | 'subscriptionStatus'> | null | undefined): Plan {
  if (!arePaidPlansEnabled()) return LAUNCH_PLAN;
  if (!team?.planName || !ACTIVE.includes(team.subscriptionStatus ?? '')) return PLANS.decouverte;
  const name = team.planName.toLowerCase();
  if (name.includes('pro')) return PLANS.pro;
  if (name.includes('essentiel')) return PLANS.essentiel;
  return PLANS.decouverte;
}

export function currentMonth(date = new Date()): string {
  return date.toISOString().slice(0, 7);
}
