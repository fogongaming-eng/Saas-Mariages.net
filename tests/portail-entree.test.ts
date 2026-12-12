import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer, request, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { aiguiller, creerPorte, entetesTransmis, redirectionMigree, verificateurSession } from '../scripts/portail/entree.mjs';

const ecouter = (serveur: Server) => new Promise<number>((done) => serveur.listen(0, '127.0.0.1', () => done((serveur.address() as AddressInfo).port)));
const fermer = (serveur: Server) => new Promise<void>((done) => {
  serveur.closeAllConnections();
  serveur.close(() => done());
});

type Reponse = { statut: number; entetes: IncomingHttpHeaders; corps: string };
function appeler(port: number, chemin: string, options: { methode?: string; entetes?: Record<string, string> } = {}) {
  return new Promise<Reponse>((done, echec) => {
    const req = request({ host: '127.0.0.1', port, path: chemin, method: options.methode ?? 'GET', headers: options.entetes ?? {}, agent: false }, (res) => {
      let corps = '';
      res.on('data', (morceau) => { corps += morceau; });
      res.on('end', () => done({ statut: res.statusCode ?? 0, entetes: res.headers, corps }));
    });
    req.on('error', echec);
    req.end();
  });
}

test('porte d’entrée : aiguillage des adresses', () => {
  assert.equal(aiguiller('/api/auth/sign-in/email'), 'next');
  assert.equal(aiguiller('/api/aumatly/v1/demandes'), 'next');
  assert.equal(aiguiller('/api/google/start'), 'next');
  assert.equal(aiguiller('/dashboard/agenda'), 'next');
  assert.equal(aiguiller('/connexion'), 'next');
  assert.equal(aiguiller('/_next/static/chunks/main.js'), 'next');
  assert.equal(aiguiller('/api/v1/auths/signin'), 'openwebui', 'les routes d’OpenWebUI ne croisent pas celles de Next.js');
  assert.equal(aiguiller('/api/config'), 'openwebui');
  assert.equal(aiguiller('/ws/socket.io/'), 'openwebui');
  assert.equal(aiguiller('/accueil'), 'openwebui');
  assert.equal(aiguiller('/'), 'openwebui');
  assert.equal(aiguiller('/api/authentifier'), 'openwebui', 'préfixe exact, pas un début de mot');
  assert.equal(aiguiller('/_app/immutable/entry/start.js'), 'libre');
  assert.equal(aiguiller('/health'), 'libre');
  assert.equal(aiguiller('/static/favicon.png'), 'libre');
});

test('porte d’entrée : l’ancien accueil mène au nouveau, rien d’autre n’est redirigé', () => {
  assert.equal(redirectionMigree('/dashboard'), '/accueil');
  assert.equal(redirectionMigree('/dashboard/?bienvenue=1'), '/accueil?bienvenue=1');
  assert.equal(redirectionMigree('/dashboard?_rsc=abc12'), '/accueil');
  assert.equal(redirectionMigree('/dashboard/demandes'), '/demandes');
  assert.equal(redirectionMigree('/dashboard/demandes/nouvelle'), '/demandes/nouvelle');
  assert.equal(redirectionMigree('/dashboard/demandes/42?_rsc=x1'), '/demandes/42');
  assert.equal(redirectionMigree('/dashboard/taches?portee=equipe&tache=7'), '/taches?portee=equipe&tache=7');
  assert.equal(redirectionMigree('/dashboard/agenda/taches'), '/taches');
  assert.equal(redirectionMigree('/dashboard/demandes/42/devis'), null, 'sous-page inconnue : pas de redirection devinée');
  assert.equal(redirectionMigree('/dashboard/clients'), '/clients');
  assert.equal(redirectionMigree('/dashboard/clients/12'), '/demandes/12', 'un client s’ouvre dans sa fiche');
  assert.equal(redirectionMigree('/dashboard/couples/12'), '/demandes/12');
  assert.equal(redirectionMigree('/dashboard/emails?categorie=demande&jour=2026-12-08'), '/emails?categorie=demande&jour=2026-12-08');
  assert.equal(redirectionMigree('/dashboard/fichiers'), '/fichiers');
  assert.equal(redirectionMigree('/dashboard/bibliotheque'), '/fichiers');
  assert.equal(redirectionMigree('/dashboard/documents'), '/documents');
  assert.equal(redirectionMigree('/dashboard/fichiers/doc/1AbCdEfGhIjK_-9'), '/documents/1AbCdEfGhIjK_-9');
  assert.equal(redirectionMigree('/dashboard/fichiers/doc/abc'), null, 'identifiant invalide : pas de redirection');
  assert.equal(redirectionMigree('/dashboard/fichiers/sheet/1AbCdEfGhIjK_-9'), '/tableur/1AbCdEfGhIjK_-9');
  assert.equal(redirectionMigree('/dashboard/tableur'), '/tableur', 'la liste, plus de tableau ouvert d’office');
  assert.equal(redirectionMigree('/dashboard/tableur?liste=1'), '/tableur');
  assert.equal(redirectionMigree('/dashboard/tableur?id=1AbCdEfGhIjK_-9'), '/tableur/1AbCdEfGhIjK_-9');
  assert.equal(redirectionMigree('/dashboard/tableur?id=../x'), '/tableur', 'identifiant invalide : la liste');
  assert.equal(redirectionMigree('/dashboard/agenda?mois=2027-06&vue=semaine&date=2027-06-12'), '/agenda?mois=2027-06&vue=semaine&date=2027-06-12');
  assert.equal(redirectionMigree('/dashboard/agenda/taches'), '/taches', 'les tâches restent à leur page');
  assert.equal(redirectionMigree('/dashboard/tarifs'), '/devis');
  assert.equal(redirectionMigree('/dashboard/contrats'), '/devis?onglet=contrats');
  assert.equal(redirectionMigree('/dashboard/contrats?_rsc=1&tri=date'), '/devis?onglet=contrats&tri=date');
  assert.equal(redirectionMigree('/accueil'), null);
});

test('porte d’entrée : un en-tête de confiance venu du navigateur est toujours retiré', () => {
  const forge = { host: 'localhost:8080', 'x-aumatly-email': 'fondateur@aumatly.fr', 'X-Aumatly-Name': 'Pirate', connection: 'keep-alive', cookie: 'a=b' };
  const sans = entetesTransmis(forge, {});
  assert.equal(sans['x-aumatly-email'], undefined);
  assert.equal(sans['x-aumatly-name'], undefined);
  assert.equal(sans.connection, undefined);
  assert.equal(sans.cookie, 'a=b');
  const avec = entetesTransmis(forge, { session: { email: 'camille@studio-a.fr', nom: 'Camille Martin' } });
  assert.equal(avec['x-aumatly-email'], 'camille@studio-a.fr');
  assert.equal(avec['x-aumatly-name'], 'Camille%20Martin', 'nom encodé : OpenWebUI le décode');
});

test('porte d’entrée : la session est vérifiée auprès d’Aumatly, gardée 30 s, et refusée en cas de doute', async () => {
  let appels = 0;
  let instant = 0;
  const recuperer = (async (_url: string, init: { headers: Record<string, string> }) => {
    appels++;
    if (init.headers.cookie === 'jeton=bon') return new Response(JSON.stringify({ utilisateur: { email: 'Camille@Studio-A.fr', nom: 'Camille' }, fondateur: false }), { status: 200 });
    if (init.headers.cookie === 'jeton=panne') throw new Error('Next.js arrêté');
    return new Response('{}', { status: 401 });
  }) as unknown as typeof fetch;
  const lire = verificateurSession({ urlNext: 'http://aumatly.test', recuperer, maintenant: () => instant });
  assert.deepEqual(await lire('jeton=bon'), { email: 'camille@studio-a.fr', nom: 'Camille', fondateur: false });
  assert.deepEqual(await lire('jeton=bon'), { email: 'camille@studio-a.fr', nom: 'Camille', fondateur: false });
  assert.equal(appels, 1, 'deuxième lecture servie par le cache');
  instant = 31_000;
  await lire('jeton=bon');
  assert.equal(appels, 2, 'relue après 30 s');
  assert.equal(await lire('jeton=mauvais'), null);
  assert.equal(await lire('jeton=panne'), null);
  assert.equal(await lire(''), null);
});

test('porte d’entrée : de bout en bout avec un faux Aumatly et un faux OpenWebUI', async (t) => {
  const recuNext: IncomingHttpHeaders[] = [];
  const recuOwui: { url: string; entetes: IncomingHttpHeaders }[] = [];
  const next = createServer((req, res) => {
    if (req.url === '/api/aumatly/v1/session') {
      if (String(req.headers.cookie).includes('better-auth.session_token=ok')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ utilisateur: { email: 'camille@studio-a.fr', nom: 'Camille Martin' }, fondateur: false }));
      } else {
        res.writeHead(401);
        res.end('{}');
      }
      return;
    }
    recuNext.push(req.headers);
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end(`next:${req.url}`);
  });
  const owui = createServer((req, res) => {
    recuOwui.push({ url: req.url ?? '', entetes: req.headers });
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end(`owui:${req.url}`);
  });
  owui.on('upgrade', (req, socket) => {
    recuOwui.push({ url: req.url ?? '', entetes: req.headers });
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
    socket.on('data', (donnees) => socket.write(donnees));
    socket.on('end', () => socket.destroy());
  });
  const portNext = await ecouter(next);
  const portOwui = await ecouter(owui);
  const porte = creerPorte({ urlNext: `http://127.0.0.1:${portNext}`, urlOpenwebui: `http://127.0.0.1:${portOwui}` });
  const port = await ecouter(porte);
  t.after(async () => { await Promise.all([fermer(porte), fermer(next), fermer(owui)]); });
  const bon = { cookie: 'better-auth.session_token=ok' };

  await t.test('sans session : page → connexion, API → 401, fichiers publics servis', async () => {
    const page = await appeler(port, '/accueil', { entetes: { accept: 'text/html' } });
    assert.equal(page.statut, 302);
    assert.equal(page.entetes.location, '/connexion');
    const api = await appeler(port, '/api/v1/models');
    assert.equal(api.statut, 401);
    const fichier = await appeler(port, '/_app/version.json');
    assert.equal(fichier.corps, 'owui:/_app/version.json');
    assert.equal(recuOwui.at(-1)?.entetes['x-aumatly-email'], undefined);
  });

  await t.test('avec session : OpenWebUI reçoit l’adresse de la personne, pas celle forgée', async () => {
    const reponse = await appeler(port, '/api/v1/models', { entetes: { ...bon, 'x-aumatly-email': 'fondateur@aumatly.fr' } });
    assert.equal(reponse.corps, 'owui:/api/v1/models');
    assert.equal(recuOwui.at(-1)?.entetes['x-aumatly-email'], 'camille@studio-a.fr');
    assert.equal(recuOwui.at(-1)?.entetes['x-aumatly-name'], 'Camille%20Martin');
  });

  await t.test('un en-tête forgé sans session ne passe nulle part', async () => {
    const versOwui = await appeler(port, '/api/v1/auths/signin', { methode: 'POST', entetes: { 'x-aumatly-email': 'fondateur@aumatly.fr' } });
    assert.equal(versOwui.statut, 401, 'OpenWebUI n’est même pas appelé');
    await appeler(port, '/api/auth/get-session', { entetes: { 'x-aumatly-email': 'fondateur@aumatly.fr' } });
    assert.equal(recuNext.at(-1)?.['x-aumatly-email'], undefined, 'retiré aussi vers Aumatly');
  });

  await t.test('comptes, API métier et anciennes pages vont à Aumatly ; l’ancien accueil au nouveau', async () => {
    assert.equal((await appeler(port, '/api/aumatly/v1/demandes', { entetes: bon })).corps, 'next:/api/aumatly/v1/demandes');
    assert.equal((await appeler(port, '/dashboard/parametres', { entetes: bon })).corps, 'next:/dashboard/parametres');
    const accueil = await appeler(port, '/dashboard', { entetes: bon });
    assert.equal(accueil.statut, 302);
    assert.equal(accueil.entetes.location, '/accueil');
  });

  await t.test('WebSocket : relayé avec la session, refusé sans', async () => {
    const ouvrir = (entetes: Record<string, string>) => new Promise<string>((done) => {
      const req = request({ host: '127.0.0.1', port, agent: false, path: '/ws/socket.io/?EIO=4&transport=websocket', headers: { connection: 'Upgrade', upgrade: 'websocket', ...entetes } });
      req.on('upgrade', (_res, socket) => {
        socket.write('bonjour');
        socket.once('data', (donnees) => { socket.destroy(); done(`ouvert:${donnees}`); });
      });
      req.on('response', (res) => { res.resume(); res.socket?.destroy(); done(`refuse:${res.statusCode}`); });
      req.on('error', () => done('refuse:erreur'));
      req.end();
    });
    assert.equal(await ouvrir({}), 'refuse:401');
    assert.equal(await ouvrir(bon), 'ouvert:bonjour');
    assert.equal(recuOwui.at(-1)?.entetes['x-aumatly-email'], 'camille@studio-a.fr');
  });

  await t.test('service arrêté : message clair, pas de plantage', async () => {
    const porteSeule = creerPorte({ urlNext: 'http://127.0.0.1:9', urlOpenwebui: 'http://127.0.0.1:9', lireSession: async () => ({ email: 'a@b.fr', nom: 'A' }) });
    const portSeul = await ecouter(porteSeule);
    t.after(() => fermer(porteSeule));
    const reponse = await appeler(portSeul, '/accueil');
    assert.equal(reponse.statut, 502);
    assert.match(reponse.corps, /réessayez/);
  });
});
