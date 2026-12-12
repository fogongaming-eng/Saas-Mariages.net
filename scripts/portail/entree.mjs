#!/usr/bin/env node
// Porte d'entrée du portail unifié d'Aumatly (docs/ARCHITECTURE_MIGRATION_AUMATLY.md, partie 7) : une seule adresse
// et un seul compte pour l'interface OpenWebUI et le SaaS.
// - Les comptes, l'API métier, les liaisons (Google…) et les pages pas encore migrées vont à l'application Next.js.
// - Tout le reste va à OpenWebUI, avec l'adresse de la personne connectée dans un en-tête de confiance
//   (WEBUI_AUTH_TRUSTED_EMAIL_HEADER) : OpenWebUI ouvre sa session sans mot de passe propre.
// - La session est celle d'Aumatly (Better Auth ou témoin historique), vérifiée auprès de Next.js et gardée 30 s.
// - Les en-têtes de confiance venus du navigateur sont TOUJOURS retirés avant d'être posés : personne ne se fait passer
//   pour un autre. OpenWebUI n'écoute que sur 127.0.0.1, derrière cette porte.
// Sans dépendance ; écoute seulement cet ordinateur (127.0.0.1) par défaut.
//   node scripts/portail/entree.mjs
import { createHash } from 'node:crypto';
import { createServer, request as requeteHttp } from 'node:http';
import { connect } from 'node:net';
import { fileURLToPath } from 'node:url';

export const PORT_ENTREE = 8080;
export const PORT_OPENWEBUI = 8081;
export const ENTETE_EMAIL = 'x-aumatly-email';
export const ENTETE_NOM = 'x-aumatly-name';
/** Durée pendant laquelle une session vérifiée est réutilisée sans redemander à Next.js. */
export const DUREE_SESSION_MS = 30_000;
const CACHE_MAX = 500;

/** API de l'application Next.js (app/api/*) : aucune ne croise une route d'OpenWebUI (/api/v1, /api/config…). */
const API_NEXT = ['agents', 'appels', 'aumatly', 'auth', 'cron', 'discord', 'documents', 'drive', 'emails', 'export', 'flux', 'google', 'inbound', 'quotes', 'stripe', 'team', 'telegram', 'user'];
const VERS_NEXT = [
  new RegExp(`^/api/(${API_NEXT.join('|')})(/|$)`),
  // Ancienne interface (modules pas encore migrés), comptes, site public, appairage d'appareil, fichiers de Next.js.
  /^\/dashboard(\/|$)/, /^\/(connexion|inscription|mot-de-passe-oublie|nouveau-mot-de-passe)(\/|$)/,
  /^\/(tarifs|cgv|confidentialite|mentions-legales|appareil)(\/|$)/,
  /^\/_next\//, /^\/(icon|apple-icon)(\.\w+)?$/, /^\/favicon\.ico$/,
];
/** Fichiers publics de l'interface OpenWebUI : servis sans session (la page de connexion n'en a pas besoin). */
const OPENWEBUI_LIBRE = [
  /^\/health$/, /^\/_app\//, /^\/static\//, /^\/assets\//, /^\/audio\//, /^\/pyodide\//, /^\/wasm\//, /^\/visualizations\//,
  /^\/licenses\//, /^\/sql\.js\//, /^\/(favicon\.png|manifest\.json|opensearch\.xml|robots\.txt|user\.png|image-placeholder\.png|marker-[\w-]+\.png)$/,
];
/** En-têtes propres à une connexion, à ne pas transmettre tels quels. */
const SAUT = new Set(['connection', 'keep-alive', 'proxy-connection', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade']);

/** Où va une adresse : `next`, `libre` (fichier public d'OpenWebUI) ou `openwebui` (session exigée). */
export function aiguiller(chemin) {
  if (VERS_NEXT.some((motif) => motif.test(chemin))) return 'next';
  if (OPENWEBUI_LIBRE.some((motif) => motif.test(chemin))) return 'libre';
  return 'openwebui';
}

/**
 * Pages de l'ancienne interface déjà migrées dans la nouvelle (refonte du 8 déc. 2026) : leur ancienne adresse mène à
 * la nouvelle page, jamais à l'ancienne. Une page s'ajoute ici quand sa version nouvelle fait tout ce que faisait
 * l'ancienne. Les envois de formulaires (POST des actions serveur) ne sont pas concernés.
 */
const PAGES_MIGREES = [
  [/^\/dashboard\/?$/, '/accueil'],
  [/^\/dashboard\/demandes\/?$/, '/demandes'],
  [/^\/dashboard\/demandes\/nouvelle\/?$/, '/demandes/nouvelle'],
  [/^\/dashboard\/demandes\/(\d+)\/?$/, '/demandes/$1'],
  [/^\/dashboard\/(?:agenda\/)?taches\/?$/, '/taches'],
  [/^\/dashboard\/(?:clients|couples)\/?$/, '/clients'],
  [/^\/dashboard\/(?:clients|couples)\/(\d+)\/?$/, '/demandes/$1'],
  [/^\/dashboard\/emails\/?$/, '/emails'],
  [/^\/dashboard\/(?:fichiers|files|bibliotheque|librairie|drive|documents-drive)\/?$/, '/fichiers'],
  [/^\/dashboard\/documents\/?$/, '/documents'],
  [/^\/dashboard\/fichiers\/doc\/([A-Za-z0-9_-]{10,200})\/?$/, '/documents/$1'],
  [/^\/dashboard\/tableur\/?$/, '/tableur'],
  [/^\/dashboard\/fichiers\/sheet\/([A-Za-z0-9_-]{10,200})\/?$/, '/tableur/$1'],
  [/^\/dashboard\/agenda\/?$/, '/agenda'],
  [/^\/dashboard\/tarifs\/?$/, '/devis'],
  [/^\/dashboard\/contrats\/?$/, '/devis?onglet=contrats'],
];
// L'ancien Tableur ouvrait un tableau par `?id=` (et la liste par `?liste=1`) : la nouvelle page a une adresse par tableau.
const ID_TABLEAU = /^[A-Za-z0-9_-]{10,200}$/;

/** Nouvelle adresse d'une page migrée (requête gardée, sans le marqueur `_rsc` de Next.js), sinon `null`. */
export function redirectionMigree(url) {
  const adresse = new URL(url, 'http://porte.local');
  const migration = PAGES_MIGREES.find(([motif]) => motif.test(adresse.pathname));
  if (!migration) return null;
  adresse.searchParams.delete('_rsc');
  let chemin = adresse.pathname.replace(migration[0], migration[1]);
  if (migration[1] === '/tableur') {
    const tableau = adresse.searchParams.get('id');
    adresse.searchParams.delete('id');
    adresse.searchParams.delete('liste');
    if (tableau && ID_TABLEAU.test(tableau)) chemin = `/tableur/${tableau}`;
  }
  const requete = adresse.searchParams.toString();
  return `${chemin}${requete ? `${chemin.includes('?') ? '&' : '?'}${requete}` : ''}`;
}

/** Une navigation de page (on peut rediriger vers la connexion), par opposition à un appel d'API ou à un fichier. */
function estNavigation(req) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const dest = String(req.headers['sec-fetch-dest'] ?? '');
  if (dest) return dest === 'document';
  const chemin = (req.url ?? '/').split('?')[0];
  return String(req.headers.accept ?? '').includes('text/html') && !/^\/(api|ws|ollama|openai|oauth)\//.test(chemin);
}

/**
 * En-têtes à transmettre : sans ceux de la connexion, sans en-tête de confiance venu de l'extérieur.
 * @param {Record<string, string | string[] | undefined>} entetes
 * @param {{ session?: { email: string, nom: string } | null, adresseClient?: string }} [options]
 * @returns {Record<string, string | string[] | undefined>}
 */
export function entetesTransmis(entetes, { session = null, adresseClient = '' } = {}) {
  /** @type {Record<string, string | string[] | undefined>} */
  const sortie = {};
  for (const [nom, valeur] of Object.entries(entetes)) {
    const cle = nom.toLowerCase();
    if (SAUT.has(cle) || cle === ENTETE_EMAIL || cle === ENTETE_NOM) continue;
    sortie[cle] = valeur;
  }
  if (session) {
    sortie[ENTETE_EMAIL] = session.email;
    sortie[ENTETE_NOM] = encodeURIComponent(session.nom || session.email);
  }
  if (adresseClient) sortie['x-forwarded-for'] = entetes['x-forwarded-for'] ? `${entetes['x-forwarded-for']}, ${adresseClient}` : adresseClient;
  if (entetes.host && !entetes['x-forwarded-host']) sortie['x-forwarded-host'] = entetes.host;
  if (!entetes['x-forwarded-proto']) sortie['x-forwarded-proto'] = 'http';
  return sortie;
}

/**
 * Vérifie la session d'Aumatly à partir des cookies, auprès de Next.js (`/api/aumatly/v1/session`). Le résultat est
 * gardé `DUREE_SESSION_MS` par empreinte des cookies (jamais les cookies eux-mêmes). Toute erreur vaut « pas de
 * session » : la porte ne s'ouvre pas en cas de doute.
 * @param {{ urlNext: string, duree?: number, maintenant?: () => number, recuperer?: typeof fetch }} options
 * @returns {(cookies: string) => Promise<{ email: string, nom: string, fondateur: boolean } | null>}
 */
export function verificateurSession({ urlNext, duree = DUREE_SESSION_MS, maintenant = () => Date.now(), recuperer = fetch }) {
  /** @type {Map<string, { session: { email: string, nom: string, fondateur: boolean } | null, expire: number }>} */
  const cache = new Map();
  return async function lireSession(cookies) {
    if (!cookies) return null;
    const cle = createHash('sha256').update(cookies).digest('hex');
    const garde = cache.get(cle);
    if (garde && garde.expire > maintenant()) return garde.session;
    let session = null;
    try {
      const reponse = await recuperer(`${urlNext}/api/aumatly/v1/session`, {
        headers: { cookie: cookies, accept: 'application/json' },
        signal: AbortSignal.timeout(5000),
      });
      if (reponse.ok) {
        const donnees = await reponse.json();
        const email = String(donnees?.utilisateur?.email ?? '').trim().toLowerCase();
        if (email.includes('@')) session = { email, nom: String(donnees.utilisateur.nom ?? email), fondateur: donnees.fondateur === true };
      }
    } catch {
      session = null;
    }
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(cle, { session, expire: maintenant() + duree });
    return session;
  };
}

function cible(url) {
  const adresse = new URL(url);
  return { hostname: adresse.hostname, port: Number(adresse.port || 80) };
}

function repondre(res, statut, corps, entetes = {}) {
  res.writeHead(statut, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...entetes });
  res.end(JSON.stringify(corps));
}

/**
 * Crée la porte (sans l'ouvrir) : `creerPorte({ urlNext, urlOpenwebui }).listen(8080, '127.0.0.1')`.
 * @param {{ urlNext: string, urlOpenwebui: string, lireSession?: (cookies: string) => Promise<{ email: string, nom: string } | null>, journal?: (ligne: string) => void }} options
 */
export function creerPorte({ urlNext, urlOpenwebui, lireSession = verificateurSession({ urlNext }), journal = () => {} }) {
  const amont = { next: cible(urlNext), openwebui: cible(urlOpenwebui) };

  async function sessionPour(req, destination) {
    if (destination !== 'openwebui') return null;
    return lireSession(String(req.headers.cookie ?? ''));
  }

  const serveur = createServer(async (req, res) => {
    const url = req.url ?? '/';
    const chemin = url.split('?')[0];
    const redirection = req.method === 'GET' || req.method === 'HEAD' ? redirectionMigree(url) : null;
    if (redirection) {
      res.writeHead(302, { location: redirection, 'cache-control': 'no-store' });
      res.end();
      return;
    }
    const destination = aiguiller(chemin);
    const session = await sessionPour(req, destination);
    if (destination === 'openwebui' && !session) {
      if (estNavigation(req)) {
        res.writeHead(302, { location: '/connexion', 'cache-control': 'no-store' });
        res.end();
      } else {
        repondre(res, 401, { detail: 'Session Aumatly requise : reconnectez-vous.' });
      }
      return;
    }
    const serveurAmont = destination === 'next' ? amont.next : amont.openwebui;
    const sortie = requeteHttp({
      ...serveurAmont,
      method: req.method,
      path: url,
      headers: entetesTransmis(req.headers, { session, adresseClient: req.socket.remoteAddress ?? '' }),
    }, (reponse) => {
      const entetes = { ...reponse.headers };
      for (const nom of SAUT) delete entetes[nom];
      res.writeHead(reponse.statusCode ?? 502, entetes);
      reponse.pipe(res);
    });
    sortie.on('error', (cause) => {
      journal(`! ${destination} injoignable pour ${req.method} ${chemin} : ${cause.message}`);
      if (!res.headersSent) {
        repondre(res, 502, { detail: destination === 'next' ? 'Aumatly démarre ou s’est arrêté : réessayez dans un instant.' : 'L’interface démarre ou s’est arrêtée : réessayez dans un instant.' });
      } else {
        res.destroy();
      }
    });
    req.pipe(sortie);
  });

  // WebSocket (socket.io d'OpenWebUI, rechargement à chaud de Next.js en développement) : même aiguillage, même session.
  serveur.on('upgrade', async (req, socket, tete) => {
    const chemin = (req.url ?? '/').split('?')[0];
    const destination = aiguiller(chemin);
    const session = await sessionPour(req, destination);
    if (destination === 'openwebui' && !session) {
      socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    const serveurAmont = destination === 'next' ? amont.next : amont.openwebui;
    const entetes = entetesTransmis(req.headers, { session, adresseClient: req.socket.remoteAddress ?? '' });
    entetes.connection = 'Upgrade';
    entetes.upgrade = String(req.headers.upgrade ?? 'websocket');
    const vers = connect(serveurAmont.port, serveurAmont.hostname, () => {
      const lignes = [`${req.method} ${req.url} HTTP/1.1`];
      for (const [nom, valeur] of Object.entries(entetes)) {
        for (const unique of Array.isArray(valeur) ? valeur : [valeur]) lignes.push(`${nom}: ${unique}`);
      }
      vers.write(`${lignes.join('\r\n')}\r\n\r\n`);
      if (tete?.length) vers.write(tete);
      vers.pipe(socket);
      socket.pipe(vers);
    });
    // Un côté qui se ferme ferme l'autre : pas de connexion orpheline. Les sockets d'un serveur HTTP acceptent la
    // demi-fermeture : sans `end`, une fin côté navigateur laisserait les deux connexions ouvertes indéfiniment.
    const fermer = () => { vers.destroy(); socket.destroy(); };
    vers.on('error', (cause) => { journal(`! WebSocket ${destination} : ${cause.message}`); fermer(); });
    socket.on('error', fermer);
    for (const evenement of ['end', 'close']) {
      vers.on(evenement, fermer);
      socket.on(evenement, fermer);
    }
  });

  return serveur;
}

// Lancement direct (« Démarrer Aumatly » avec AUMATLY_PORTAIL_UNIFIE=1, voir scripts/agents/portail.mjs).
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.AUMATLY_PORTAIL_WEB_PORT || PORT_ENTREE);
  const urlNext = (process.env.AUMATLY_NEXT_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
  const urlOpenwebui = (process.env.AUMATLY_OPENWEBUI_URL || `http://127.0.0.1:${PORT_OPENWEBUI}`).replace(/\/$/, '');
  const hote = process.env.AUMATLY_PORTAIL_HOTE || '127.0.0.1';
  const journal = (ligne) => console.log(`[porte] ${new Date().toISOString()} ${ligne}`);
  creerPorte({ urlNext, urlOpenwebui, journal }).listen(port, hote, () => {
    journal(`Portail Aumatly sur http://${hote === '127.0.0.1' ? 'localhost' : hote}:${port} (Aumatly : ${urlNext}, interface : ${urlOpenwebui})`);
  });
}
