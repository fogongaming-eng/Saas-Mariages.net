// Identité du produit : tout le texte de marque vient d'ici. Changer le nom = changer ce fichier.
export const siteConfig = {
  name: 'Aumatly',
  tagline: 'Le copilote des pros du mariage',
  description:
    'Aumatly centralise vos demandes Mariages.net, prépare des réponses personnalisées avec l’IA et relance les clients au bon moment.',
  supportEmail: process.env.SUPPORT_EMAIL || 'contact@exemple.fr',
};

// Lancement gratuit : tant que PAID_PLANS_ENABLED n'est pas « true », aucun paiement n'est proposé
// et chaque espace reçoit gratuitement les fonctions du forfait Essentiel.
export const arePaidPlansEnabled = () => process.env.PAID_PLANS_ENABLED === 'true';
export const paidPlansEnabled = arePaidPlansEnabled();
