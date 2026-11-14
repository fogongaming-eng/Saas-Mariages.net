import assert from 'node:assert/strict';
import test from 'node:test';
import { SUPPORT_TOPICS } from '@/lib/db/schema';
import { HELP_ARTICLES, HELP_TOPICS, articleBySlug, searchArticles, words } from '@/lib/support/articles';

test('centre d’aide : des articles complets, chacun relié à un sujet et à un endroit où agir', () => {
  const slugs = new Set(HELP_ARTICLES.map((article) => article.slug));
  assert.equal(slugs.size, HELP_ARTICLES.length, 'identifiants uniques');
  for (const article of HELP_ARTICLES) {
    assert.ok((SUPPORT_TOPICS as readonly string[]).includes(article.topic), article.slug);
    assert.ok(article.body.length && article.body.every((paragraph) => paragraph.length > 20), `${article.slug} : explication`);
    assert.ok(!article.action || article.action.href.startsWith('/dashboard/'), `${article.slug} : lien interne`);
    assert.ok(article.keywords.length >= 3, `${article.slug} : mots-clés`);
  }
  for (const topic of HELP_TOPICS) assert.ok(HELP_ARTICLES.some((article) => article.topic === topic.key), `sujet ${topic.key} non vide`);
  assert.equal(articleBySlug('qr-code-appareil')?.topic, 'equipe');
  assert.equal(articleBySlug('inconnu'), null);
});

test('recherche : la question du prestataire mène au bon article, sans accents ni mots vides', () => {
  assert.deepEqual(words('Comment je connecte mon téléphone ?'), ['connecte', 'telephone']);
  assert.equal(searchArticles('connecter un téléphone au profil')[0]?.slug, 'qr-code-appareil');
  assert.equal(searchArticles('relancer un client qui ne répond pas')[0]?.slug, 'relances');
  assert.equal(searchArticles('tableau prérempli avec mes clients')[0]?.slug, 'nouveau-tableau');
  assert.equal(searchArticles('ajouter une prestation avec une option')[0]?.slug, 'bibliotheque-prestations');
  assert.equal(searchArticles('GMAIL libellé')[0]?.slug, 'tri-gmail');
  assert.equal(searchArticles('changer le bonjour de l’accueil')[0]?.slug, 'salutation-accueil');
  assert.equal(searchArticles('enlever l’animation du calendrier')[0]?.slug, 'salutation-accueil');
  assert.deepEqual(searchArticles('   '), []);
  assert.deepEqual(searchArticles('xyzzy plugh'), []);
});

test('aide : le centre des automatisations a son article, et celui des relances y mène', () => {
  assert.equal(articleBySlug('automatisations')?.action?.href, '/dashboard/parametres/automatisations');
  assert.equal(articleBySlug('relances')?.action?.href, '/dashboard/parametres/automatisations');
  assert.equal(searchArticles('envoyer la première réponse automatiquement')[0]?.slug, 'automatisations');
  assert.equal(searchArticles('désactiver un envoi automatique')[0]?.slug, 'automatisations');
});
