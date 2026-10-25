import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import { toE164 } from '@/lib/phone';
import Stripe from 'stripe';
import { getDb } from './drizzle';
import { accounts, blockedDates, priceItems, businessProfiles, leadMessages, leads, notifications, teamMembers, teams, templates, users } from './schema';
import { hash } from 'bcryptjs';

// Compte de démonstration + produits Stripe (si STRIPE_SECRET_KEY est définie).
const DEMO_EMAIL = 'demo@aumatly.fr';
const DEMO_PASSWORD = 'demo-aumatly-2026';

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

const days = (n: number) => new Date(Date.now() + n * 24 * 60 * 60 * 1000);

async function seed() {
  const db = getDb();
  const existing = await db.select().from(users).where(eq(users.email, DEMO_EMAIL)).limit(1);
  if (process.env.NODE_ENV === 'production' && process.env.SEED_DEMO !== '1') {
    console.log('Production : compte de démonstration non créé (identifiants publics). SEED_DEMO=1 pour forcer.');
  } else if (existing.length > 0) {
    console.log(`Compte de démonstration déjà présent : ${DEMO_EMAIL}`);
    // Remise à niveau : une démo créée avant la boîte « À traiter » reçoit ses notifications.
    const [membership] = await db.select().from(teamMembers).where(eq(teamMembers.userId, existing[0].id)).limit(1);
    if (membership) {
      const has = await db.select().from(notifications).where(eq(notifications.teamId, membership.teamId)).limit(1);
      if (has.length === 0) {
        const fresh = await db.select().from(leads).where(eq(leads.teamId, membership.teamId));
        for (const lead of fresh.filter((l) => l.status === 'nouveau')) {
          await db.insert(notifications).values({ teamId: membership.teamId, leadId: lead.id, type: 'lead', title: `Nouvelle demande — ${lead.coupleName}`, body: `${lead.weddingDate ?? 'Date à préciser'} · ${lead.location ?? 'Lieu à préciser'}${lead.dateConflict ? ' · ⚠ date déjà réservée' : ''}`, createdAt: lead.createdAt });
        }
        console.log('Notifications de démonstration ajoutées.');
      }
    }
  } else {
    const [user] = await db.insert(users).values({ email: DEMO_EMAIL, name: 'Camille Martin', emailVerified: true, role: 'owner' }).returning();
    await db.insert(accounts).values({ userId: user.id, providerId: 'credential', accountId: String(user.id), password: await hash(DEMO_PASSWORD, 12) });
    const [team] = await db.insert(teams).values({ name: 'Atelier Lumière', inboundToken: 'a1b2c3d4e5f6a7b8c9d0e1f2', autoDraft: true }).returning();
    await db.insert(teamMembers).values({ teamId: team.id, userId: user.id, role: 'owner' });
    await db.insert(businessProfiles).values({
      teamId: team.id,
      trade: 'Photographe de mariage',
      city: 'Lyon',
      serviceArea: 'Auvergne-Rhône-Alpes, déplacements dans toute la France',
      description: 'Photographie de reportage, naturelle et lumineuse. Je reste discrète et je raconte la journée comme elle s’est vécue.',
      offers: 'Formule Essentielle : préparatifs, cérémonie et séance couple (6 h)\nFormule Signature : journée complète jusqu’à la première danse, galerie en ligne et album 30×30',
      pricing: 'Essentielle : à partir de 1 600 €\nSignature : à partir de 2 400 €\nDéplacement offert dans un rayon de 80 km autour de Lyon',
      tone: 'chaleureux',
      signature: 'Camille Martin\nAtelier Lumière — 06 12 34 56 78',
      replyEmail: DEMO_EMAIL,
    });
    await db.insert(templates).values([
      { teamId: team.id, name: 'Première réponse', kind: 'reponse', subject: 'Votre mariage du {{date}} — {{entreprise}}', body: 'Bonjour {{prenoms}},\n\nMerci pour votre message et félicitations !\n\nJe serais ravie d’échanger avec vous sur votre journée. Seriez-vous disponibles pour un appel de 15 minutes cette semaine ?\n\nBelle journée,\n{{signature}}' },
      { teamId: team.id, name: 'Relance douce', kind: 'relance', subject: 'Suite à votre demande — {{entreprise}}', body: 'Bonjour {{prenoms}},\n\nJe reviens vers vous au sujet de votre mariage du {{date}}. Avez-vous pu avancer sur votre projet ?\n\nJe reste disponible pour en parler.\n\n{{signature}}' },
    ]);
    await db.insert(blockedDates).values({ teamId: team.id, day: '2027-06-19', note: 'Mariage Durand' });
    await db.insert(priceItems).values([
      { teamId: team.id, name: 'Formule Essentielle', description: 'Préparatifs, cérémonie et séance couple (6 h)', unit: 'forfait', priceCents: 160000, vatRate: 2000, position: 0 },
      { teamId: team.id, name: 'Formule Signature', description: 'Journée complète jusqu’à la première danse, galerie en ligne', unit: 'forfait', priceCents: 240000, vatRate: 2000, position: 1 },
      { teamId: team.id, name: 'Album 30×30', description: '40 pages, papier mat', unit: 'unité', priceCents: 45000, vatRate: 2000, position: 2 },
      { teamId: team.id, name: 'Heure supplémentaire', unit: 'heure', priceCents: 15000, vatRate: 2000, position: 3 },
    ]);

    const demo = [
      { coupleName: 'Léa & Thomas', email: 'lea.thomas@exemple.fr', phone: '06 12 34 56 78', phoneE164: '+33612345678', weddingDate: '2027-06-14', location: 'Domaine de Rochevieille', guests: 120, budget: 2500, source: 'mariages_net', status: 'nouveau' as const, message: 'Bonjour, nous nous marions le 14 juin 2027 au Domaine de Rochevieille, avec environ 120 invités. Nous adorons votre style naturel. Seriez-vous disponible et quels sont vos tarifs pour une journée complète ?', createdAt: days(-0.2) },
      { coupleName: 'Sarah & Nicolas', email: 'sarah.n@exemple.fr', weddingDate: '2027-06-19', location: 'Annecy', guests: 80, source: 'mariages_net', status: 'nouveau' as const, message: 'Bonjour, êtes-vous libre le 19 juin 2027 à Annecy ? Mariage intimiste, 80 personnes.', createdAt: days(-1), dateConflict: true },
      { coupleName: 'Inès & Karim', email: 'ines.karim@exemple.fr', weddingDate: '2027-09-06', location: 'Lyon', guests: 150, source: 'mariages_net', status: 'repondu' as const, message: 'Bonjour, nous cherchons un photographe pour le 6 septembre 2027 à Lyon.', createdAt: days(-6), firstResponseAt: days(-5.8), nextFollowUpAt: days(-1) },
      { coupleName: 'Chloé & Marc', email: 'chloe.marc@exemple.fr', weddingDate: '2027-05-23', location: 'Château de Pizay', guests: 100, source: 'email', status: 'devis' as const, message: 'Bonjour, pourriez-vous nous envoyer un devis pour la formule Signature ?', createdAt: days(-12), firstResponseAt: days(-11.9), nextFollowUpAt: days(2), followUpCount: 1 },
      { coupleName: 'Emma & Julien', email: 'emma.j@exemple.fr', weddingDate: '2026-08-22', location: 'Beaujolais', guests: 90, source: 'mariages_net', status: 'gagne' as const, signedAmount: 2400, message: 'Bonjour, nous avons adoré votre portfolio !', createdAt: days(-40), firstResponseAt: days(-39.9) },
      { coupleName: 'Manon & Hugo', email: 'manon.h@exemple.fr', weddingDate: '2026-10-03', location: 'Grenoble', source: 'mariages_net', status: 'perdu' as const, message: 'Bonjour, quels sont vos tarifs ?', createdAt: days(-30), firstResponseAt: days(-29) },
    ];
    for (const { createdAt, ...lead } of demo) {
      const [row] = await db.insert(leads).values({ ...lead, teamId: team.id, createdAt, updatedAt: createdAt, lastContactAt: createdAt }).returning();
      await db.insert(leadMessages).values({ teamId: team.id, leadId: row.id, kind: 'received', body: lead.message, createdAt });
      if (lead.status !== 'nouveau') {
        await db.insert(leadMessages).values({ teamId: team.id, leadId: row.id, kind: 'sent', subject: `Votre mariage — Atelier Lumière`, body: `Bonjour ${lead.coupleName.split(' ')[0]},\n\nMerci pour votre message ! Je serais ravie d’échanger avec vous. Seriez-vous disponibles pour un appel cette semaine ?\n\nCamille Martin\nAtelier Lumière`, createdAt: new Date(createdAt.getTime() + 3 * 60 * 60 * 1000) });
      }
      if (lead.status === 'nouveau' || lead.nextFollowUpAt && lead.nextFollowUpAt < new Date()) {
        const relance = lead.status !== 'nouveau';
        await db.insert(notifications).values({
          teamId: team.id, leadId: row.id, type: relance ? 'followup' : 'lead',
          title: relance ? `Relance à faire — ${lead.coupleName}` : `Nouvelle demande — ${lead.coupleName}`,
          body: relance ? 'Sans réponse depuis plusieurs jours : une relance est prévue.' : `${lead.weddingDate ?? 'Date à préciser'} · ${lead.location ?? 'Lieu à préciser'}${lead.dateConflict ? ' · ⚠ date déjà réservée' : ''}`,
          createdAt,
        });
      }
    }
    console.log(`Compte de démonstration créé : ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
  }
  await backfillPhones();
  await createStripeProducts();
}

/** Demandes créées avant l'identification des appels : leur numéro est mis au format international. */
async function backfillPhones() {
  const db = getDb();
  const rows = await db.select({ id: leads.id, phone: leads.phone }).from(leads).where(and(isNotNull(leads.phone), isNull(leads.phoneE164)));
  let updated = 0;
  for (const row of rows) {
    const phoneE164 = toE164(row.phone);
    if (phoneE164) { await db.update(leads).set({ phoneE164 }).where(eq(leads.id, row.id)); updated++; }
  }
  if (updated) console.log(`${updated} numéro(s) de téléphone mis au format international.`);
}

seed()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Échec du seed :', error);
    process.exit(1);
  });
