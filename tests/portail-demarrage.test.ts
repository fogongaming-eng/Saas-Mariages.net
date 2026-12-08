/**
 * Portail unifié au lancement (« Démarrer Aumatly ») : la nouvelle interface démarre avec l'application, sans attendre
 * l'équipe d'agents, et c'est elle qui s'ouvre dans le navigateur ; l'ancienne reste le recours si elle échoue.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adressePortail, envEquipe, envPortailAuDemarrage, ouvrirAuBonEndroit, portailAuDemarrage,
} from '../scripts/portail/demarrage.mjs';

const APP = 'http://localhost:3000';

test('portail unifié : lancé au démarrage, à côté de l’application ; sinon rien ne change', () => {
  assert.equal(portailAuDemarrage({ AUMATLY_PORTAIL_UNIFIE: '1' }), true);
  assert.equal(portailAuDemarrage({ AUMATLY_PORTAIL_UNIFIE: ' 1 ' }), true);
  assert.equal(portailAuDemarrage({ AUMATLY_PORTAIL_UNIFIE: '1', AUMATLY_PORTAIL: '0' }), false, 'AUMATLY_PORTAIL=0 coupe tout portail');
  assert.equal(portailAuDemarrage({}), false, 'portail dev d’avant : toujours lancé par l’équipe');
  assert.equal(portailAuDemarrage({ AUMATLY_PORTAIL_UNIFIE: '0' }), false);
});

test('adresse de la nouvelle interface : la porte d’entrée, port 8080 ou celui de .env', () => {
  assert.equal(adressePortail({}), 'http://localhost:8080');
  assert.equal(adressePortail({ AUMATLY_PORTAIL_WEB_PORT: '8090' }), 'http://localhost:8090');
});

test('portail lancé sans l’équipe : les mêmes adresses de Paperclip et du routeur que l’équipe lui donnait', () => {
  const env = envPortailAuDemarrage({ AUMATLY_PORTAIL_UNIFIE: '1', ADMIN_EMAILS: 'fondateur@aumatly.test' });
  assert.equal(env.PAPERCLIP_API_URL, 'http://localhost:3100');
  assert.equal(env.AUMATLY_ROUTEUR_PORT, '4141');
  assert.equal(env.ADMIN_EMAILS, 'fondateur@aumatly.test', 'le reste de .env passe tel quel à lancerPortail');
  const perso = envPortailAuDemarrage({ PAPERCLIP_API_URL: 'http://127.0.0.1:3200//', AUMATLY_ROUTEUR_PORT: '4242' });
  assert.equal(perso.PAPERCLIP_API_URL, 'http://127.0.0.1:3200');
  assert.equal(perso.AUMATLY_ROUTEUR_PORT, '4242');
});

test('équipe d’agents : ne relance pas le portail unifié déjà démarré, le reste de ses réglages intact', () => {
  const source: Record<string, string | undefined> = { AUMATLY_PORTAIL_UNIFIE: '1', EQUIPE_AGENTS: 'pause', AGENTS_GITHUB_TOKEN: 'jeton' };
  const env = envEquipe(source);
  assert.equal(env.AUMATLY_PORTAIL, '0');
  assert.equal(env.EQUIPE_AGENTS, 'pause');
  assert.equal(env.AGENTS_GITHUB_TOKEN, 'jeton');
  assert.equal(source.AUMATLY_PORTAIL, undefined, 'le .env chargé n’est pas modifié');
  const avant = { EQUIPE_AGENTS: 'pause' };
  assert.equal(envEquipe(avant), avant, 'sans portail unifié : l’équipe lance le portail dev comme avant');
});

test('navigateur : la nouvelle interface quand elle et l’application répondent, une seule fois', async () => {
  const ouverts: string[] = [];
  let finApp = (_: boolean) => {};
  const appPrete = new Promise<boolean>((resolve) => { finApp = resolve; });
  const attente = ouvrirAuBonEndroit({
    appPrete, portail: Promise.resolve({ adresse: 'http://localhost:8080' }), app: APP, ouvrir: (a) => ouverts.push(a),
  });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(ouverts, [], 'portail prêt avant l’application : on attend l’application');
  finApp(true);
  assert.equal(await attente, 'http://localhost:8080/accueil', 'la nouvelle interface s’ouvre sur l’accueil, pas sur l’assistant');
  assert.deepEqual(ouverts, ['http://localhost:8080/accueil']);
});

test('navigateur : portail en échec ou refusé (ADMIN_EMAILS vide) → l’ancienne interface ; application muette → rien', async () => {
  const ouverts: string[] = [];
  const ouvrir = (a: string) => ouverts.push(a);
  assert.equal(await ouvrirAuBonEndroit({ appPrete: Promise.resolve(true), portail: Promise.resolve({ adresse: null }), app: APP, ouvrir }), APP);
  assert.equal(await ouvrirAuBonEndroit({ appPrete: Promise.resolve(true), portail: Promise.resolve(null), app: APP, ouvrir }), APP);
  assert.equal(await ouvrirAuBonEndroit({ appPrete: Promise.resolve(true), portail: Promise.reject(new Error('Open WebUI absent')), app: APP, ouvrir }), APP);
  assert.equal(await ouvrirAuBonEndroit({ appPrete: Promise.resolve(false), portail: Promise.resolve({ adresse: 'http://localhost:8080' }), app: APP, ouvrir }), null);
  assert.deepEqual(ouverts, [APP, APP, APP]);
});
