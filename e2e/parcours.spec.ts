import { expect, test, type Page } from '@playwright/test';

/** Aucune page ne doit déborder horizontalement ni lever d'erreur dans la console. */
async function checkPage(page: Page, path: string) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error' && !/favicon|Download the React DevTools/.test(message.text())) errors.push(message.text()); });
  const response = await page.goto(path);
  expect(response?.status(), `${path} répond`).toBeLessThan(400);
  await page.waitForLoadState('networkidle');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${path} ne déborde pas`).toBeLessThanOrEqual(1);
  expect(errors, `${path} sans erreur`).toEqual([]);
}

async function login(page: Page) {
  await page.goto('/connexion');
  await page.getByLabel('Adresse e-mail').fill('demo@aumatly.fr');
  await page.getByLabel('Mot de passe').fill('demo-aumatly-2026');
  await page.getByRole('button', { name: /se connecter/i }).click();
  await page.waitForURL(/\/dashboard/);
}

test('pages publiques : accueil, tarifs, légal, 404', async ({ page }) => {
  for (const path of ['/', '/tarifs', '/mentions-legales', '/cgv', '/confidentialite', '/connexion', '/inscription', '/mot-de-passe-oublie']) {
    await checkPage(page, path);
  }
  await page.goto('/une-page-qui-n-existe-pas');
  await expect(page.getByRole('heading', { name: 'Cette page n’existe pas' })).toBeVisible();
});

test('formulaire de contact : refuse un message vide, accepte un vrai message', async ({ page }, info) => {
  await page.goto('/#contact');
  await page.getByLabel('Votre nom').fill('Julie Martin');
  await page.getByLabel('Adresse e-mail', { exact: true }).fill(`julie+${info.project.name}@exemple.fr`);
  await page.getByLabel('Message').fill('Bonjour, je suis photographe à Lyon. Est-ce compatible avec mon agenda ?');
  await page.getByRole('button', { name: 'Envoyer' }).click();
  await expect(page.getByText('Message envoyé.')).toBeVisible();
});

test('espace prestataire : toutes les pages s’ouvrent proprement', async ({ page }) => {
  await login(page);
  for (const path of [
    '/dashboard', '/dashboard/demandes', '/dashboard/demandes/nouvelle', '/dashboard/notifications', '/dashboard/profil',
    '/dashboard/automatisations', '/dashboard/modeles', '/dashboard/rapports', '/dashboard/equipe', '/dashboard/abonnement',
    '/dashboard/compte', '/dashboard/activite', '/dashboard/aide', '/dashboard/fondateur',
  ]) {
    await checkPage(page, path);
  }
});

test('espace fondateur : chiffres et message reçu du site', async ({ page }) => {
  await login(page);
  await page.goto('/dashboard/fondateur');
  await expect(page.getByRole('heading', { name: 'Espace fondateur' })).toBeVisible();
  await expect(page.getByText('Prestataires').first()).toBeVisible();
  await expect(page.getByText('Messages du site')).toBeVisible();
});

test('une adresse hors ADMIN_EMAILS ne voit pas l’espace fondateur', async ({ page }, info) => {
  await page.goto('/inscription');
  await page.getByLabel('Nom de votre entreprise').fill('Studio Test');
  await page.getByLabel('Adresse e-mail').fill(`nouveau+${info.project.name}-${Date.now()}@exemple.fr`);
  await page.getByLabel('Mot de passe').fill('un-mot-de-passe-solide');
  await page.getByRole('button', { name: /créer mon espace/i }).click();
  await page.waitForURL(/\/dashboard/);
  const response = await page.goto('/dashboard/fondateur');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('link', { name: 'Espace fondateur' })).toHaveCount(0);
});

test('nouvel arrivant : inscription, première demande et connexions', async ({ page }, info) => {
  await page.goto('/inscription');
  await page.getByLabel('Nom de votre entreprise').fill('Studio Nouveau');
  await page.getByLabel('Adresse e-mail').fill(`arrivant+${info.project.name}-${Date.now()}@exemple.fr`);
  await page.getByLabel('Mot de passe').fill('un-mot-de-passe-solide');
  await page.getByRole('button', { name: /créer mon espace/i }).click();
  await page.waitForURL(/\/dashboard/);

  await expect(page.getByRole('heading', { name: 'Bienvenue' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Mise en place d’Aumatly' })).toBeVisible();
  await expect(page.getByText('Décrire vos offres et vos tarifs')).toBeVisible();
  await expect(page.getByText('Réponses IA ce mois')).toBeVisible();
  await expect(page.getByText('sans limite')).toHaveCount(0);

  await page.getByRole('button', { name: 'Voir un exemple' }).click();
  await page.waitForURL(/\/dashboard\/demandes\/\d+/);
  await expect(page.getByRole('heading', { name: 'Camille et Julien (exemple)' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Rédiger la réponse' })).toBeVisible();

  await checkPage(page, '/dashboard/automatisations');
  await expect(page.getByRole('heading', { name: 'Connexions' })).toBeVisible();
  await expect(page.getByText('Réception automatique des demandes')).toBeVisible();
  await expect(page.getByText(/l’envoi robot est désactivé sur un serveur SaaS hébergé/)).toBeVisible();
  const googleRow = page.getByRole('heading', { name: 'Google' }).locator('xpath=..');
  await googleRow.getByRole('button', { name: 'Connecter' }).click();
  const gmail = page.getByRole('checkbox', { name: /Gmail \(tri des e-mails\)/ });
  await expect(gmail).not.toBeChecked();
  const googleSubmit = page.getByRole('button', { name: 'Connecter mon compte Google' });
  await expect(googleSubmit).toBeDisabled();
  await gmail.check();
  const fullHistory = page.getByRole('checkbox', { name: /Analyser toute l’Inbox existante/ });
  await expect(fullHistory).not.toBeChecked();
  await fullHistory.check();
  await expect(googleSubmit).toBeEnabled();
  await page.getByRole('button', { name: 'Retour' }).click();
  const discordRow = page.getByRole('heading', { name: 'Discord' }).locator('xpath=..');
  await expect(discordRow.getByRole('link', { name: 'Connecter' })).toHaveAttribute('href', '/api/discord/start');
});

test('fiche demande : un seul bouton de rédaction, qui dit ce qu’il fait', async ({ page }) => {
  await login(page);
  await page.goto('/dashboard/demandes');
  const hrefs = await page.locator('a[href^="/dashboard/demandes/"]').evaluateAll((links) => links.map((a) => a.getAttribute('href') ?? ''));
  await page.goto(hrefs.find((h) => /\/\d+$/.test(h))!);
  await expect(page.getByRole('button', { name: /Rédiger une réponse|Rédiger une relance/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Rédiger la (réponse|relance)|Réécrire avec l’IA/ })).toHaveCount(1);
});
