#!/usr/bin/env node
// Réglage de l'équipe d'agents en quelques minutes, sans ouvrir .env : chaque page s'ouvre dans le navigateur ; la clé
// copiée est prise dans le presse-papiers (ou collée ici, masquée), vérifiée auprès du service, puis rangée dans .env.
// Elle n'est jamais affichée, et le presse-papiers est vidé après coup.
// Usage : double-clic sur « Configurer l'équipe d'agents.command », ou « npm run agents:configurer ».
import { execFile, execFileSync } from 'node:child_process';
import { chmodSync, existsSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ENV = path.join(ROOT, '.env');
const DEPOT = { proprietaire: 'fogongaming-eng', nom: 'Saas-Mariages.net' };
// Mode guidé : Claude crée les clés dans le navigateur de l'application Claude et écrit ici la clé attendue
// (AGENTS_…), puis « FIN ». L'assistant écrit à côté (« .etat ») ce qui est réglé, sans jamais la clé.
const GUIDE = path.join(ROOT, '.data', 'assistant-guide');
const HEURE = 3600_000;

/** Valeurs des lignes « CLE=valeur » de .env (les lignes commentées sont ignorées). */
export function lireValeurs(texte) {
  const valeurs = {};
  for (const ligne of texte.split('\n')) {
    const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(ligne);
    if (match) valeurs[match[1]] = match[2];
  }
  return valeurs;
}

/** .env avec `cle` réglée à `valeur` : sa ligne est remplacée, sinon ajoutée à la fin ; tout le reste est gardé tel quel. */
export function ecrireValeur(texte, cle, valeur) {
  const ligne = `${cle}=${valeur}`;
  const motif = new RegExp(`^${cle}=.*$`, 'm');
  if (motif.test(texte)) return texte.replace(motif, () => ligne);
  return `${texte}${texte && !texte.endsWith('\n') ? '\n' : ''}${ligne}\n`;
}

/** Les quatre derniers caractères seulement : de quoi reconnaître une clé sans la montrer. */
export function masquer(valeur) {
  return `…${String(valeur).slice(-4)}`;
}

/** Formulaire GitHub prérempli : propriétaire du dépôt, un an, contenu et demandes de fusion en écriture. */
export function pageJetonGithub(depot = DEPOT) {
  const params = new URLSearchParams({
    name: 'Aumatly equipe d agents',
    description: `Equipe d'agents Aumatly (Paperclip) : cloner ${depot.nom}, pousser ses branches, ouvrir les demandes de fusion.`,
    target_name: depot.proprietaire,
    expires_in: '366',
    contents: 'write',
    pull_requests: 'write',
  });
  return `https://github.com/settings/personal-access-tokens/new?${params}`;
}

const dateFr = (texte) => {
  const date = new Date(String(texte).replace(' UTC', 'Z').replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? texte : date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
};

/** Vérification par la liste des modèles du service (Groq, Mistral) : un appel gratuit, sans rien générer. */
const verifierListe = (url, service) => async (valeur, { fetch }) => {
  const reponse = await fetch(url, { headers: { authorization: `Bearer ${valeur}` } });
  return reponse.ok ? { ok: true } : { ok: false, raison: `${service} refuse cette clé (${reponse.status}) : recopie-la depuis sa page.` };
};

/**
 * Les réglages de base, tous gratuits et sans carte bancaire : Gemini, Ollama Cloud, Groq et Mistral se relaient pour
 * que l'équipe ne dépende d'aucun quota en particulier ; GitHub donne accès au dépôt.
 */
export function etapes({ depot = DEPOT } = {}) {
  return [
    {
      cle: 'AGENTS_GEMINI_API_KEY',
      titre: 'Google AI Studio : Gemini gratuit',
      page: 'https://aistudio.google.com/app/apikey',
      consignes: [
        'Connecte-toi avec ton compte Google si la page le demande.',
        'Clique « Create API key » (« Créer une clé API »).',
        'Crée-la dans un NOUVEAU projet (« Create API key in new project », ou « Créer un projet ») : un projet neuf n’a pas de facturation, la clé reste gratuite. Ne prends pas le projet de la clé Gemini du produit.',
        'Copie la clé (elle commence par AIza).',
      ],
      format: /^AIza[0-9A-Za-z_-]{35}$/,
      // La clé du produit vit dans un projet facturé : l'équipe ne doit jamais dépenser avec.
      interdites: ['GEMINI_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY'],
      async verifier(valeur, { fetch }) {
        const reponse = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': valeur } });
        return reponse.ok ? { ok: true } : { ok: false, raison: `Google refuse cette clé (${reponse.status}) : recopie-la depuis AI Studio.` };
      },
    },
    {
      cle: 'AGENTS_OLLAMA_API_KEY',
      titre: 'Ollama Cloud : grands modèles gratuits (gpt-oss 120B et d’autres)',
      page: 'https://ollama.com/settings/keys',
      consignes: [
        'Connecte-toi à ton compte Ollama, ou crée-le : gratuit, sans carte bancaire.',
        'Clique « Add API Key » (« Ajouter une clé »), nom : Aumatly équipe.',
        'Copie la clé affichée.',
      ],
      format: /^[A-Za-z0-9._-]{20,}$/,
      async verifier(valeur, { fetch }) {
        // Un seul mot demandé, sur l'adresse même que l'équipe utilisera : la clé et le chemin sont vérifiés ensemble.
        const reponse = await fetch('https://ollama.com/v1/chat/completions', {
          method: 'POST',
          headers: { authorization: `Bearer ${valeur}`, 'content-type': 'application/json' },
          body: JSON.stringify({ model: 'gpt-oss:20b', messages: [{ role: 'user', content: 'ok' }], max_tokens: 1 }),
        });
        if (reponse.ok) return { ok: true };
        if (reponse.status === 429) return { ok: true, detail: 'quota de la session déjà atteint, la clé est bonne (il revient toutes les 5 h)' };
        return { ok: false, raison: reponse.status === 401 || reponse.status === 403
          ? 'Ollama refuse cette clé : recopie-la depuis ollama.com/settings/keys.'
          : `Ollama Cloud ne répond pas comme prévu (${reponse.status}) : réessaie dans un instant.` };
      },
    },
    {
      cle: 'AGENTS_GROQ_API_KEY',
      titre: 'Groq : environ 1 000 requêtes gratuites par jour',
      page: 'https://console.groq.com/keys',
      consignes: [
        'Connecte-toi (le plus simple : avec Google).',
        'Clique « Create API Key », nom : Aumatly équipe, puis « Submit ».',
        'Copie la clé (elle commence par gsk_).',
      ],
      format: /^gsk_[A-Za-z0-9]{20,}$/,
      verifier: verifierListe('https://api.groq.com/openai/v1/models', 'Groq'),
    },
    {
      cle: 'AGENTS_MISTRAL_API_KEY',
      titre: 'Mistral : crédits gratuits chaque mois',
      page: 'https://console.mistral.ai/api-keys',
      consignes: [
        'Connecte-toi. Si on te le demande, choisis l’offre gratuite : pas de carte bancaire (un numéro de téléphone peut être demandé).',
        'Clique « Create new key » (« Créer une clé »), nom : Aumatly équipe.',
        'Copie la clé (32 lettres et chiffres).',
      ],
      format: /^[A-Za-z0-9]{32}$/,
      verifier: verifierListe('https://api.mistral.ai/v1/models', 'Mistral'),
    },
    {
      cle: 'AGENTS_GITHUB_TOKEN',
      titre: `GitHub : accès de l’équipe au dépôt ${depot.nom}`,
      page: pageJetonGithub(depot),
      consignes: [
        'Le formulaire est déjà rempli : nom, durée d’un an, droits sur le contenu et les demandes de fusion.',
        `Dans « Repository access », choisis « Only select repositories », puis ${depot.nom}.`,
        'En bas, clique « Generate token », puis confirme.',
        'Copie le jeton (il commence par github_pat_).',
      ],
      format: /^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/,
      async verifier(valeur, { fetch }) {
        const headers = { authorization: `Bearer ${valeur}`, accept: 'application/vnd.github+json', 'user-agent': 'aumatly-equipe' };
        const reponse = await fetch(`https://api.github.com/repos/${depot.proprietaire}/${depot.nom}`, { headers });
        if (!reponse.ok) {
          return { ok: false, raison: reponse.status === 404
            ? `Ce jeton ne voit pas ${depot.nom} : dans « Repository access », choisis « Only select repositories » puis ${depot.nom}.`
            : `GitHub refuse ce jeton (${reponse.status}) : recopie-le, ou crée-en un nouveau.` };
        }
        const echeance = reponse.headers.get('github-authentication-token-expiration');
        return { ok: true, detail: echeance ? `valable jusqu’au ${dateFr(echeance)}` : null };
      },
    },
  ];
}

/** En option : OpenRouter (50 requêtes gratuites par jour sans crédit), utile en appoint seulement. */
export function etapesFacultatives() {
  return [
    {
      cle: 'AGENTS_OPENROUTER_API_KEY',
      titre: 'OpenRouter : 50 requêtes gratuites de plus par jour',
      page: 'https://openrouter.ai/settings/keys',
      consignes: [
        'Connecte-toi (« Sign in ») : le plus simple est « Continue with Google ».',
        'Clique « Create API Key ». Nom : Aumatly équipe. Laisse « Credit limit » vide, puis « Create ».',
        'Copie la clé affichée (elle commence par sk-or-) avec le bouton de copie.',
      ],
      format: /^sk-or-[A-Za-z0-9_-]{20,}$/,
      async verifier(valeur, { fetch }) {
        const reponse = await fetch('https://openrouter.ai/api/v1/key', { headers: { authorization: `Bearer ${valeur}` } });
        if (!reponse.ok) return { ok: false, raison: `OpenRouter refuse cette clé (${reponse.status}) : recopie-la depuis la page des clés.` };
        const quota = (await reponse.json().catch(() => ({})))?.data?.free_model_daily_requests;
        return { ok: true, detail: quota?.limit ? `${quota.remaining ?? quota.limit} requêtes gratuites sur ${quota.limit} aujourd’hui` : null };
      },
    },
  ];
}

/**
 * Format, clé interdite, puis vérification auprès du service.
 * @param {any} etape
 * @param {string} valeur
 * @param {{ env?: Record<string, string | undefined>, fetch?: (url: string, init?: any) => Promise<Response> }} [options]
 * @returns {Promise<{ ok: boolean, raison?: string, detail?: string | null, aussi?: Record<string, string> }>}
 */
export async function verifierEtape(etape, valeur, { env = {}, fetch = globalThis.fetch } = {}) {
  if (!etape.format.test(valeur)) return { ok: false, raison: 'Ce n’est pas une clé de ce service (vérifie ce que tu as copié).' };
  for (const cle of etape.interdites ?? []) {
    if (env[cle] && env[cle] === valeur) {
      return { ok: false, raison: 'C’est la clé Gemini du produit, dont le projet est facturé : crée une nouvelle clé dans un NOUVEAU projet.' };
    }
  }
  try {
    return { aussi: {}, ...(await etape.verifier(valeur, { fetch })) };
  } catch {
    return { ok: false, raison: 'Service injoignable : vérifie ta connexion à Internet, puis réessaie.' };
  }
}

// ── Mode guidé ─────────────────────────────────────────────────────────────────────────────────

/** Clé attendue par Claude (ou « FIN »), ou null si Claude ne guide pas : fichier absent, ou oublié depuis plus de 3 h. */
export function lireGuide({ fichier = GUIDE, maintenant = Date.now() } = {}) {
  try {
    if (maintenant - statSync(fichier).mtimeMs > 3 * HEURE) return null;
    return readFileSync(fichier, 'utf8').trim();
  } catch {
    return null;
  }
}

/**
 * Claude prépare chaque clé dans son navigateur ; le fondateur clique « Copier ». Seule une valeur copiée APRÈS le début
 * de l'étape attendue, et au format de cette étape, est envoyée au service pour vérification : rien d'autre du
 * presse-papiers ne sort de l'ordinateur. Rend l'état de chaque clé (« ok » ou « refusée : … »), jamais la clé.
 * @param {{ etapes: any[], lireGuide: () => string | null, lire: () => string, vider: () => void,
 *   enregistrer: (valeurs: Record<string, string>) => void, lireEnv: () => Record<string, string>,
 *   ecrireEtat: (etat: Record<string, string>) => void, log: (ligne: string) => void,
 *   attendre: (ms: number) => Promise<unknown>, fetch?: any, maintenant?: () => number, delaiMax?: number }} options
 * @returns {Promise<Record<string, string>>}
 */
export async function guider({
  etapes: liste, lireGuide: guide, lire, vider, enregistrer: ranger, lireEnv, ecrireEtat, log, attendre,
  fetch = globalThis.fetch, maintenant = Date.now, delaiMax = 2 * HEURE,
}) {
  /** @type {Record<string, string>} */
  const etat = {};
  ecrireEtat(etat);
  const fin = maintenant() + delaiMax;
  let attendue = null;
  let deja = '';
  while (maintenant() < fin) {
    const cle = guide();
    if (cle === null || cle === 'FIN') break;
    const etape = liste.find((item) => item.cle === cle);
    if (cle !== attendue) {
      attendue = cle;
      deja = lire();
      if (etape) log(`\n— ${etape.titre}\n  Claude prépare la clé. Quand elle s’affiche, clique « Copier ».`);
    }
    const valeur = etape ? lire() : '';
    if (etape && valeur && valeur !== deja && etape.format.test(valeur)) {
      deja = valeur;
      const resultat = await verifierEtape(etape, valeur, { env: lireEnv(), fetch });
      if (resultat.ok) {
        ranger({ [etape.cle]: valeur, ...resultat.aussi });
        vider();
        etat[etape.cle] = 'ok';
        log(`  ✓ Vérifiée et rangée dans .env (${masquer(valeur)})${resultat.detail ? ` : ${resultat.detail}` : ''}. Presse-papiers vidé.`);
      } else {
        etat[etape.cle] = `refusée : ${resultat.raison}`;
        log(`  ✗ ${resultat.raison}`);
      }
      ecrireEtat(etat);
    }
    await attendre(700);
  }
  return etat;
}

// ── Assistant interactif ───────────────────────────────────────────────────────────────────────

/**
 * Une seule saisie pour toute la séance : une réponse tapée ou collée d'avance n'est jamais perdue entre deux questions.
 * En mode masqué, seule la question s'affiche, même quand le Terminal réécrit la ligne (retour arrière).
 * `demander` rend null quand l'entrée est fermée.
 */
function creerSaisie() {
  const tty = Boolean(process.stdin.isTTY);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: tty });
  const ecrire = rl._writeToOutput.bind(rl);
  let masque = false;
  let invite = '';
  rl._writeToOutput = (texte) => {
    if (!masque) return ecrire(texte);
    const fin = invite ? texte.indexOf(invite) : -1;
    if (fin >= 0) ecrire(texte.slice(0, fin + invite.length));
  };
  const lignes = rl[Symbol.asyncIterator]();
  return {
    async demander(question, { cache = false } = {}) {
      invite = question;
      masque = cache;
      rl.setPrompt(question);
      rl.prompt();
      const { value, done } = await lignes.next();
      masque = false;
      if (cache || !tty) process.stdout.write('\n');
      return done ? null : String(value).trim();
    },
    fermer: () => rl.close(),
  };
}

const ouvrir = (url) => execFile(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], () => {});
const lirePressePapiers = () => { try { return execFileSync('pbpaste', { encoding: 'utf8' }).trim(); } catch { return ''; } };
const viderPressePapiers = () => { try { execFileSync('pbcopy', { input: '' }); } catch { /* pas de presse-papiers */ } };
const portOuvert = (port) => new Promise((resolve) => {
  const socket = createConnection({ port, host: '127.0.0.1' });
  socket.once('connect', () => { socket.end(); resolve(true); });
  socket.once('error', () => resolve(false));
});

function enregistrer(cles) {
  let texte = existsSync(ENV) ? readFileSync(ENV, 'utf8') : '';
  for (const [cle, valeur] of Object.entries(cles)) texte = ecrireValeur(texte, cle, valeur);
  const temporaire = `${ENV}.equipe-${process.pid}`;
  writeFileSync(temporaire, texte, { mode: 0o600 });
  renameSync(temporaire, ENV);
  try { chmodSync(ENV, 0o600); } catch { /* Windows */ }
}

async function main() {
  if (lireGuide() !== null) {
    await modeGuide();
    return;
  }
  const saisie = creerSaisie();
  try {
    await assistant(saisie.demander);
  } finally {
    saisie.fermer();
  }
}

const lireEnvFichier = () => (existsSync(ENV) ? lireValeurs(readFileSync(ENV, 'utf8')) : {});

async function modeGuide() {
  console.log('\nRéglage de l’équipe d’agents d’Aumatly, avec Claude.');
  console.log('Claude crée tes clés dans le navigateur de l’application Claude. Quand une clé s’affiche, clique « Copier » :');
  console.log('elle est vérifiée puis rangée dans .env, sans jamais s’afficher, et le presse-papiers est vidé. Rien à taper ici.');
  const nettoyer = () => { for (const fichier of [GUIDE, `${GUIDE}.etat`]) { try { unlinkSync(fichier); } catch { /* déjà retiré */ } } };
  for (const signal of ['SIGINT', 'SIGHUP', 'SIGTERM']) process.on(signal, () => { nettoyer(); process.exit(130); });
  await guider({
    etapes: [...etapes(), ...etapesFacultatives()],
    lireGuide: () => lireGuide(),
    lire: lirePressePapiers,
    vider: viderPressePapiers,
    enregistrer,
    lireEnv: lireEnvFichier,
    ecrireEtat: (etat) => writeFileSync(`${GUIDE}.etat`, `${JSON.stringify(etat, null, 2)}\n`),
    log: (ligne) => console.log(ligne),
    attendre: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });
  nettoyer();
  const env = lireEnvFichier();
  console.log('\nBilan :');
  for (const etape of etapes()) console.log(`  • ${etape.titre} : ${env[etape.cle] ? 'réglée' : 'à faire'}`);
  if (await portOuvert(Number(process.env.PORT || 3000))) {
    console.log('\nAumatly tourne déjà : dans sa fenêtre du Terminal, fais Ctrl+C, puis double-clique sur « Démarrer Aumatly » pour que l’équipe démarre.');
  } else {
    ouvrir(path.join(ROOT, 'Démarrer Aumatly.command'));
    console.log('\nAumatly démarre dans une nouvelle fenêtre : les lignes [équipe] disent où en est l’équipe. Tu peux fermer celle-ci.');
  }
}

async function assistant(demander) {
  const bilan = [];
  const fin = await regler(demander, etapes(), bilan);
  if (fin === null) return;
  const plus = await demander('\nFacultatif : ajouter aussi OpenRouter (50 requêtes gratuites de plus par jour), deux minutes ? (o/N) ');
  if (plus === null) return;
  if (plus.toLowerCase() === 'o') {
    console.log('');
    if ((await regler(demander, etapesFacultatives(), bilan)) === null) return;
  }
  await conclure(demander, bilan);
}

/** Règle une liste d'étapes ; rend null si l'entrée est fermée. */
async function regler(demander, liste, bilan) {
  if (!bilan.length) {
    console.log('\nRéglage de l’équipe d’agents d’Aumatly : cinq réglages gratuits, sans carte bancaire, environ dix minutes.');
    console.log('Pour chacune, la page s’ouvre dans ton navigateur. Crée la clé, copie-la, reviens ici et appuie sur Entrée :');
    console.log('elle est vérifiée puis rangée dans .env. Elle ne s’affiche jamais et le presse-papiers est vidé ensuite.\n');
  }
  for (const [index, etape] of liste.entries()) {
    const env = existsSync(ENV) ? lireValeurs(readFileSync(ENV, 'utf8')) : {};
    console.log(`— ${index + 1}/${liste.length} · ${etape.titre}`);
    if (env[etape.cle]) {
      const choix = await demander(`  Déjà réglée (${masquer(env[etape.cle])}). Entrée pour la garder, « r » pour la remplacer : `);
      if (choix === null) return null;
      if (choix.toLowerCase() !== 'r') { bilan.push(`${etape.titre} : gardée`); console.log(''); continue; }
    }
    etape.consignes.forEach((ligne, i) => console.log(`  ${i + 1}. ${ligne}`));
    ouvrir(etape.page);
    console.log('  La page vient de s’ouvrir dans ton navigateur.');
    let fait = false;
    for (let essai = 1; essai <= 3 && !fait; essai++) {
      const saisie = await demander('  Quand la clé est copiée, appuie sur Entrée (ou colle-la puis Entrée ; « p » pour passer) : ', { cache: true });
      if (saisie === null) return null;
      if (saisie.toLowerCase() === 'p') break;
      const depuisPressePapiers = !saisie;
      const valeur = saisie || lirePressePapiers();
      if (!valeur) { console.log('  Rien dans le presse-papiers : copie la clé, puis appuie sur Entrée.'); continue; }
      const resultat = await verifierEtape(etape, valeur, { env });
      if (!resultat.ok) { console.log(`  ✗ ${resultat.raison}`); continue; }
      enregistrer({ [etape.cle]: valeur, ...resultat.aussi });
      if (depuisPressePapiers) viderPressePapiers();
      console.log(`  ✓ Vérifiée et rangée dans .env (${masquer(valeur)})${resultat.detail ? ` : ${resultat.detail}` : ''}.${depuisPressePapiers ? ' Presse-papiers vidé.' : ''}`);
      bilan.push(`${etape.titre} : réglée`);
      fait = true;
    }
    if (!fait && !bilan.some((ligne) => ligne.startsWith(etape.titre))) bilan.push(`${etape.titre} : à faire`);
    console.log('');
  }
  return true;
}

async function conclure(demander, bilan) {
  console.log('\nBilan :');
  for (const ligne of bilan) console.log(`  • ${ligne}`);
  if (bilan.some((ligne) => ligne.endsWith('à faire'))) console.log('\nRelance ce fichier quand tu veux pour finir les réglages restants.');
  if (await portOuvert(Number(process.env.PORT || 3000))) {
    console.log('\nAumatly tourne déjà : dans sa fenêtre du Terminal, fais Ctrl+C, puis double-clique sur « Démarrer Aumatly » pour que l’équipe démarre.');
  } else if (((await demander('\nLancer Aumatly maintenant ? (O/n) ')) ?? 'n').toLowerCase() !== 'n') {
    ouvrir(path.join(ROOT, 'Démarrer Aumatly.command'));
    console.log('Aumatly démarre dans une nouvelle fenêtre : les lignes [équipe] disent où en est l’équipe.');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
