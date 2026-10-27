import { getDb } from './drizzle';
import Stripe from 'stripe';

// Aucune donnée de démonstration n'est injectée : les comptes et données viennent
// uniquement de l'authentification Google réelle et de l'activité de l'utilisateur.
async function createStripeProducts() {
  if (!process.env.STRIPE_SECRET_KEY) {
    console.log('STRIPE_SECRET_KEY absente : produits Stripe non créés (le paiement reste désactivé).');
    return;
  }
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: '2025-08-27.basil' });
  const existing = await stripe.products.list({ active: true, limit: 100 });
  for (const [name, amount] of [['Essentiel', 2900], ['Pro', 5900]] as const) {
    if (existing.data.some((product) => product.name === name)) { console.log(`Produit Stripe « ${name} » déjà présent.`); continue; }
    const product = await stripe.products.create({ name, description: `Forfait ${name} Aumatly` });
    await stripe.prices.create({ product: product.id, unit_amount: amount, currency: 'eur', recurring: { interval: 'month' }, tax_behavior: 'inclusive' });
    console.log(`Produit Stripe « ${name} » créé (${amount / 100} €/mois).`);
  }
}

async function seed() {
  getDb();
  await createStripeProducts();
  console.log('Seed terminé : aucune donnée de démonstration injectée.');
}

seed()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Échec du seed :', error);
    process.exit(1);
  });

