// Équipe d'agents au lancement d'Aumatly : routeur de modèles, modèle local d'Ollama, Paperclip, puis mise en route
// de l'équipe (scripts/paperclip-import.mjs). Appelé par « Démarrer Aumatly » ; rien ici ne bloque l'application :
// ce qui manque est dit en clair et l'application démarre quand même.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { homedir, platform, totalmem } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CONFIG, MODELE_PREPARE, keyFor, loadConfig } from './routeur.mjs';
import { creneauxPour, modeleLocalPour } from './creneau.mjs';
import {
  MODELE_EQUIPE, MOTEURS, choisirMoteurs, configHermes, configMoteur, contextePour, moteursAutorises, moteursDisponibles,
  preparerCommandesMoteurs,
} from './moteurs.mjs';
import { avecReprise, ecrireBanc, lancerBanc, lireBanc, planBanc } from './banc-moteurs.mjs';
import { JETON_GITHUB_MANQUANT, activerEquipe, client, ecrireEtat, lireEtat, packageFiles } from '../paperclip-import.mjs';
import { lancerPortail } from './portail.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
/** Version de Paperclip vérifiée avec ce paquet (import, réveils, vérification des agents). */
export const PAPERCLIP_PAQUET = 'paperclipai@2026.1106.0';

/**
 * Vrai si le paquet (« nom@AAAA.MMJJ.N ») est au moins à cette version. 2026.1106.0 est le plancher : avant, le
 * commentaire d'un agent pouvait le réveiller lui-même en boucle (paperclipai/paperclip#13513).
 * @param {string} paquet
 * @param {string} minimum
 */
export function versionAuMoins(paquet, minimum) {
  const nombres = (texte) => String(texte).replace(/^.*@/, '').split('.').map((part) => Number.parseInt(part, 10) || 0);
  const [a, b] = [nombres(paquet), nombres(minimum)];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return true;
}
/** Modèle local par défaut (Mac de 16 Go et plus) ; choisi d'après la mémoire vive, AUMATLY_MODELE_LOCAL en impose un. */
export const MODELE_LOCAL_BASE = 'qwen3.5:9b-q4_K_M';
// Contexte du modèle préparé : contextePour (scripts/agents/moteurs.mjs), 64K dès 16 Go (Hermes refuse les outils en
// dessous), 32K sinon ; AUMATLY_CONTEXTE_LOCAL en impose un.
const OLLAMA = 'http://127.0.0.1:11434';
const GIB = 2 ** 30;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// Commande que Paperclip lance pour chaque moteur : preparerCommandesMoteurs (scripts/agents/moteurs.mjs), le moteur
// derrière le garde-fou de mémoire, écrite dans ~/.aumatly/bin avec des chemins absolus.

/**
 * Place le dépôt de l'équipe (clone géré par Paperclip) sur la branche du projet : Paperclip le laissait sur « main »
 * (15 nov. 2026), une vieille version du produit. Rien n'est touché si un fichier suivi y est modifié (travail d'un
 * agent en cours). Une récupération réseau ratée (dépôt privé) n'empêche pas de passer sur la branche déjà connue.
 * @param {{ dossier: string, ref: string, git?: (args: string[]) => { status: number | null, stdout: string } }} input
 * @returns {'absent' | 'deja' | 'basculee' | 'modifie' | 'echec'}
 */
export function alignerBrancheDepot({ dossier, ref, git = (args) => spawnSync('git', ['-C', dossier, ...args], {
  encoding: 'utf8', timeout: 60_000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
}) }) {
  if (!dossier || !ref || !existsSync(join(dossier, '.git'))) return 'absent';
  const actuelle = (git(['rev-parse', '--abbrev-ref', 'HEAD']).stdout ?? '').trim();
  if (actuelle === ref) return 'deja';
  if ((git(['status', '--porcelain', '--untracked-files=no']).stdout ?? '').trim()) return 'modifie';
  git(['fetch', '--quiet', 'origin', ref]);
  const locale = git(['rev-parse', '--verify', '--quiet', `refs/heads/${ref}`]).status === 0;
  const bascule = locale ? git(['checkout', '--quiet', ref]) : git(['checkout', '--quiet', '-b', ref, '--track', `origin/${ref}`]);
  if (bascule.status !== 0) return 'echec';
  git(['merge', '--ff-only', '--quiet', `origin/${ref}`]);
  return 'basculee';
}

export function equipeEnPause(env) {
  return String(env.EQUIPE_AGENTS ?? '').trim().toLowerCase() === 'pause';
}

/** Fournisseurs gratuits en ligne dont une clé est dans .env (noms seulement, jamais les clés). */
export function clesGratuites(env, config = loadConfig(DEFAULT_CONFIG)) {
  return Object.values(config.fournisseurs)
    .filter((provider) => !provider.local && provider.actif !== false && keyFor(provider, env))
    .map((provider) => provider.nom);
}

/**
 * Ce que le lancement fait pour l'équipe, et les phrases qui le disent. `contexte` : contexte voulu pour le modèle de
 * l'équipe (ollama.contexte : celui qu'il a, null s'il est illisible) ; absent, le contexte n'est pas vérifié.
 * `ollama.prepare` et `ollama.base` : format des poids du modèle de l'équipe et de sa base (lireModele) ; s'ils
 * diffèrent, le modèle de l'équipe a été fait à partir d'une autre base et il est refait.
 * @param {{ env: Record<string, string | undefined>, cles: string[], ollama: { installe: boolean, joignable: boolean, modeles: string[], contexte?: number | null, prepare?: PoidsModele | null, base?: PoidsModele | null }, paperclip: { joignable: boolean }, modeleBase?: string, contexte?: number | null }} input
 */
export function decisionLancement({ env, cles, ollama, paperclip, modeleBase = MODELE_LOCAL_BASE, contexte = null }) {
  const phrases = [];
  const decision = { lancer: true, pause: false, telecharger: false, creerModele: false, demarrerPaperclip: false, phrases };
  if (equipeEnPause(env)) {
    phrases.push('Équipe d’agents en pause (EQUIPE_AGENTS=pause dans .env) : elle ne travaille pas pendant ce lancement.');
    return { ...decision, lancer: false, pause: true };
  }
  phrases.push(cles.length
    ? `L’équipe pense avec le modèle installé sur ce Mac ; accélérateurs gratuits facultatifs : ${cles.join(', ')}.`
    : 'L’équipe pense avec le modèle installé sur ce Mac : aucune clé n’est requise.');
  if (!ollama.installe && !ollama.joignable) {
    if (!cles.length) {
      phrases.push('Ollama n’est pas installé : l’équipe ne peut pas travailler sans le modèle de ce Mac. Installe Ollama (https://ollama.com/download), puis relance Aumatly.');
      return { ...decision, lancer: false };
    }
    phrases.push('Ollama n’est pas installé : sans modèle local, l’équipe s’arrête quand les quotas gratuits du jour sont épuisés. Installez-le (https://ollama.com/download), puis relancez Aumatly.');
  } else if (!ollama.joignable) {
    phrases.push('Ollama ne répond pas : l’équipe utilise les modèles en ligne en attendant. Ouvrez l’application Ollama pour qu’elle ne s’arrête jamais.');
  } else {
    const has = (name) => ollama.modeles.some((model) => model === name || model === `${name}:latest`);
    decision.telecharger = !has(modeleBase);
    // Une base téléchargée est toujours suivie du modèle de l'équipe refait à partir d'elle.
    decision.creerModele = !has(MODELE_PREPARE) || decision.telecharger;
    if (decision.telecharger) phrases.push(`Modèle local ${modeleBase} absent : téléchargement en arrière-plan (environ 7 Go, une seule fois).`);
    const poids = (modele) => `${modele.format} ${modele.quantization}`;
    if (!decision.creerModele && ollama.prepare && ollama.base && poids(ollama.prepare) !== poids(ollama.base)) {
      decision.creerModele = true;
      phrases.push(`Modèle de l’équipe refait à partir de ${modeleBase} (${poids(ollama.base)}, était ${poids(ollama.prepare)}), sans rien retélécharger.`);
    }
    if (!decision.creerModele && contexte && ollama.contexte !== contexte) {
      decision.creerModele = true;
      phrases.push(`Modèle de l’équipe : contexte porté à ${contexte} jetons (était ${ollama.contexte ?? 'illisible'}), sans rien retélécharger.`);
    }
  }
  if (!paperclip.joignable) {
    decision.demarrerPaperclip = true;
    phrases.push('Paperclip ne répond pas : démarrage (premier lancement : quelques minutes).');
  }
  return decision;
}

/**
 * Commande qui lance Paperclip ; il demande Node 24.11 ou plus, téléchargé à part si l'ordinateur a plus ancien.
 * Aumatly le lance lui-même, au premier plan : PAPERCLIP_SERVICE_MANAGED écarte les vérifications d'un service macOS
 * (launchd) laissé par une autre installation de Paperclip. Le 21 nov. 2026, une définition périmée et jamais chargée
 * de ce service faisait refuser le démarrage (« Doctor found blocking issues ») et l'équipe ne démarrait plus.
 */
export function commandePaperclip({ versionNode = process.versions.node, plateforme = platform(), paquet = PAPERCLIP_PAQUET } = {}) {
  const [major, minor] = versionNode.split('.').map(Number);
  const recent = major > 24 || (major === 24 && minor >= 11);
  return {
    commande: plateforme === 'win32' ? 'npx.cmd' : 'npx',
    args: ['--yes', ...(recent ? [] : ['-p', 'node@24']), '-p', paquet, 'paperclipai', 'run'],
    // Mode production : Paperclip écrit son journal directement. Hors production, un fil à part le met en forme ; ce fil
    // a disparu le 21 nov. 2026 (« the worker has exited ») et l'erreur suivante a arrêté Paperclip.
    env: { PAPERCLIP_SERVICE_MANAGED: '1', NODE_ENV: 'production' },
  };
}

/**
 * Relance un processus qui s'arrête en cours de route (Paperclip), cinq fois par heure au plus. Rend la fonction qui
 * suit un processus lancé. À l'arrêt d'Aumatly, le lanceur quitte aussitôt : rien n'est relancé.
 * @param {{ lancer: () => import('node:events').EventEmitter, nom: string, say: (ligne: string) => void, maintenant?: () => number, max?: number }} options
 */
export function surveiller({ lancer, nom, say, maintenant = () => Date.now(), max = 5 }) {
  /** @type {number[]} */
  const arrets = [];
  const suivre = (enfant) => {
    enfant.once('exit', (code, signal) => {
      const t = maintenant();
      while (arrets.length && t - arrets[0] > 3_600_000) arrets.shift();
      if (arrets.length >= max) {
        say(`! ${nom} s’est arrêté ${max} fois en une heure : il n’est plus relancé (détail dans son journal). Relancez Aumatly.`);
        return;
      }
      arrets.push(t);
      say(`! ${nom} s’est arrêté (${signal ?? `code ${code}`}) : redémarrage.`);
      suivre(lancer());
    });
    return enfant;
  };
  return suivre;
}

const which = (name) => {
  const found = spawnSync(platform() === 'win32' ? 'where' : 'which', [name], { encoding: 'utf8' });
  return found.status === 0 ? found.stdout.split('\n')[0].trim() || null : null;
};

export function trouverOllama() {
  return [which('ollama'), '/usr/local/bin/ollama', '/opt/homebrew/bin/ollama', '/Applications/Ollama.app/Contents/Resources/ollama']
    .find((candidate) => candidate && existsSync(candidate)) ?? null;
}

/** OpenCode, le moteur des agents : celui de l'ordinateur s'il existe (sinon Paperclip utilise le sien). */
export function trouverOpencode(env = process.env) {
  return [env.AUMATLY_OPENCODE?.trim(), which('opencode'), join(homedir(), '.opencode', 'bin', 'opencode')]
    .find((candidate) => candidate && existsSync(candidate)) ?? null;
}

/**
 * Commandes des moteurs libres installés (scripts/agents/moteurs.mjs) : réglage de .env (AUMATLY_OPENCODE,
 * AUMATLY_HERMES, AUMATLY_CODEX), puis le PATH, puis les emplacements d'installation habituels. OpenCode est toujours là :
 * Paperclip a le sien.
 * @param {Record<string, string | undefined>} [env]
 * @param {{ home?: string, quiCherche?: (nom: string) => string | null, existe?: (chemin: string) => boolean }} [outils]
 */
export function trouverCommandes(env = process.env, { home = homedir(), quiCherche = which, existe = existsSync } = {}) {
  const premier = (...candidats) => candidats.find((candidat) => candidat && existe(candidat)) ?? null;
  return {
    opencode: premier(env.AUMATLY_OPENCODE?.trim(), quiCherche('opencode'), join(home, '.opencode', 'bin', 'opencode')) ?? 'opencode',
    hermes: premier(env.AUMATLY_HERMES?.trim(), quiCherche('hermes'), join(home, '.local', 'bin', 'hermes'), join(home, '.hermes', 'hermes-agent', 'venv', 'bin', 'hermes')),
    codex: premier(env.AUMATLY_CODEX?.trim(), quiCherche('codex'), '/opt/homebrew/bin/codex', '/usr/local/bin/codex'),
  };
}

const portOpen = (port, host = '127.0.0.1') => new Promise((done) => {
  const socket = createConnection({ port, host });
  socket.once('connect', () => { socket.end(); done(true); });
  socket.once('error', () => done(false));
});

async function answers(url) {
  try { return (await fetch(url, { signal: AbortSignal.timeout(4000) })).ok; } catch { return false; }
}

async function localModels() {
  try {
    const body = await (await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(4000) })).json();
    return (body.models ?? []).map((model) => String(model.name ?? model.model ?? ''));
  } catch { return []; }
}

/** @typedef {{ contexte: number | null, format: string | null, quantization: string | null }} PoidsModele */

/**
 * Contexte (num_ctx) et format des poids d'un modèle, lus chez Ollama ; null s'il est absent ou illisible.
 * @param {string} nom
 * @returns {Promise<PoidsModele | null>}
 */
async function lireModele(nom) {
  try {
    const response = await fetch(`${OLLAMA}/api/show`, { method: 'POST', body: JSON.stringify({ model: nom }), signal: AbortSignal.timeout(4000) });
    if (!response.ok) return null;
    const body = await response.json();
    const match = /num_ctx\s+(\d+)/.exec(String(body.parameters ?? ''));
    return { contexte: match ? Number(match[1]) : null, format: body.details?.format ?? null, quantization: body.details?.quantization_level ?? null };
  } catch { return null; }
}

/** Télécharge le modèle de base (progression tous les 10 %) puis prépare « aumatly-local » avec un grand contexte. */
async function prepareLocalModel({ base, download, say, contexte }) {
  if (download) {
    const response = await fetch(`${OLLAMA}/api/pull`, { method: 'POST', body: JSON.stringify({ model: base, stream: true }) });
    if (!response.ok || !response.body) throw new Error(`Ollama refuse le téléchargement de ${base} (${response.status}).`);
    let shown = -10;
    let buffer = '';
    for await (const chunk of response.body) {
      buffer += Buffer.from(chunk).toString('utf8');
      let cut;
      while ((cut = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, cut).trim();
        buffer = buffer.slice(cut + 1);
        if (!line) continue;
        const event = JSON.parse(line);
        if (event.error) throw new Error(`Téléchargement de ${base} : ${event.error}`);
        if (event.total && event.completed) {
          const percent = Math.floor((event.completed / event.total) * 100);
          if (percent >= shown + 10) { shown = percent - (percent % 10); say(`Modèle local ${base} : ${shown} %`); }
        }
      }
    }
    say(`Modèle local ${base} téléchargé.`);
  }
  const created = await fetch(`${OLLAMA}/api/create`, {
    method: 'POST',
    body: JSON.stringify({ model: MODELE_PREPARE, from: base, parameters: { num_ctx: contexte }, stream: false }),
  });
  if (!created.ok) throw new Error(`Ollama n’a pas préparé ${MODELE_PREPARE} (${created.status}).`);
  say(`Modèle local prêt pour l’équipe (${MODELE_PREPARE}, à partir de ${base}, contexte de ${contexte} jetons).`);
}

/** Un processus de fond qui s'arrête avec le lanceur ; sa sortie va dans un journal, pas dans le Terminal. */
function background(name, command, args, { env, journal, garder, group = false, cwd = undefined }) {
  mkdirSync(dirname(journal), { recursive: true });
  const out = openSync(journal, 'a');
  const child = spawn(command, args, { stdio: ['ignore', out, out], env, detached: group, ...(cwd ? { cwd } : {}) });
  child.on('error', () => {});
  garder({
    kill: () => {
      try { if (group && child.pid) process.kill(-child.pid, 'SIGTERM'); else child.kill(); } catch { /* déjà arrêté */ }
    },
  });
  return child;
}

/**
 * Met l'équipe en route au lancement. `garder` reçoit chaque processus lancé ici pour qu'il s'arrête avec Aumatly.
 * `onSociete` reçoit l'identifiant de la société de l'équipe (pour garder PAPERCLIP_COMPANY_ID à jour).
 * @param {{ env?: Record<string, string | undefined>, log?: (line: string) => void, garder?: (child: { kill: () => void }) => void, journaux?: string, suivreMinutes?: number, onSociete?: (id: string) => void }} options
 */
export async function lancerEquipe({ env = process.env, log = console.log, garder = () => {}, journaux = join(ROOT, '.data'), suivreMinutes = 20, onSociete = () => {} } = {}) {
  const say = (line) => log(`[équipe] ${line}`);
  const paperclipUrl = (env.PAPERCLIP_API_URL || 'http://localhost:3100').replace(/\/+$/, '');
  const { call } = client({ api: paperclipUrl, apiKey: env.PAPERCLIP_API_KEY });
  let paperclipUp = await answers(`${paperclipUrl}/api/health`);
  // Réglé d'après la mémoire vive : agents simultanés (garde-fou de mémoire), modèle local et son contexte.
  const memoire = totalmem();
  const simultanes = creneauxPour(memoire, env.AUMATLY_AGENTS_SIMULTANES);
  const base = env.AUMATLY_MODELE_LOCAL?.trim() || modeleLocalPour(memoire);
  const contexte = contextePour(memoire, env.AUMATLY_CONTEXTE_LOCAL);

  // Moteurs libres installés (OpenCode, Hermes, Codex), chacun derrière le garde-fou de mémoire ; le banc d'essai décide
  // du moteur de chaque classe de travail (scripts/agents/moteurs.mjs). Windows : OpenCode seul.
  const commandes = trouverCommandes(env);
  const disponibles = platform() === 'win32' ? ['opencode'] : moteursAutorises(env, moteursDisponibles({ commandes, contexte }));
  const chemins = platform() === 'win32'
    ? { opencode: trouverOpencode(env) ?? 'opencode' }
    : preparerCommandesMoteurs({
      dossier: join(homedir(), '.aumatly', 'bin'), racine: ROOT, node: process.execPath, simultanes,
      commandes: Object.fromEntries(disponibles.map((id) => [id, commandes[id]])),
    });
  const hermesHome = join(homedir(), '.aumatly', 'hermes');
  if (disponibles.includes('hermes')) {
    mkdirSync(hermesHome, { recursive: true });
    writeFileSync(join(hermesHome, 'config.yaml'), configHermes({ modele: MODELE_EQUIPE, contexte }));
  }
  const reglages = Object.fromEntries(disponibles.map((id) => [id, configMoteur(id, { modele: MODELE_EQUIPE, commande: chemins[id] ?? commandes[id] ?? id, contexte, hermesHome })]));
  // Les essais du banc valent pour un modèle de base et un contexte : un autre modèle se mesure de nouveau.
  const moteursDuBanc = () => ({ ...choisirMoteurs({ essais: lireBanc().essais, disponibles, modele: base, contexte }), reglages });
  let moteurs = moteursDuBanc();
  const direMoteurs = () => say(`Moteur de chaque classe — ${Object.entries(moteurs.raisons).map(([classe, raison]) => `${classe} : ${raison}`).join(' ; ')}.`);
  const opencode = chemins.opencode ?? null;

  if (equipeEnPause(env)) {
    say('En pause (EQUIPE_AGENTS=pause dans .env) : elle ne travaille pas pendant ce lancement.');
    if (paperclipUp) {
      const result = await activerEquipe({ call, files: await packageFiles(), etat: lireEtat(), pause: true, opencode, jetonGithub: env.AGENTS_GITHUB_TOKEN?.trim() || null, log: say, moteurs });
      ecrireEtat(result.etat);
    }
    return { lancee: false };
  }

  // 1. Routeur de modèles (127.0.0.1 seulement) : les agents n'ont pas d'autre accès aux modèles.
  const routerPort = Number(env.AUMATLY_ROUTEUR_PORT || 4141);
  if (!(await portOpen(routerPort))) {
    background('routeur', process.execPath, [join(ROOT, 'scripts', 'agents', 'routeur.mjs')], { env: { ...env, AUMATLY_MODELE_LOCAL: base }, journal: join(journaux, 'routeur.log'), garder });
  }

  // 2. Ollama : démarré s'il est installé et éteint.
  const ollamaBin = trouverOllama();
  let ollamaUp = await answers(`${OLLAMA}/api/tags`);
  if (!ollamaUp && ollamaBin) {
    // Lancé par Aumatly : un seul modèle chargé, une requête à la fois, attention rapide (réglages de .env prioritaires).
    background('ollama', ollamaBin, ['serve'], {
      env: { OLLAMA_MAX_LOADED_MODELS: '1', OLLAMA_NUM_PARALLEL: '1', OLLAMA_FLASH_ATTENTION: '1', ...env },
      journal: join(journaux, 'ollama.log'), garder,
    });
    for (let i = 0; i < 20 && !ollamaUp; i++) { await wait(1000); ollamaUp = await answers(`${OLLAMA}/api/tags`); }
  }
  say(`Mémoire vive : ${Math.round(memoire / GIB)} Go → ${simultanes} agent${simultanes > 1 ? 's' : ''} à la fois au plus, modèle local ${base}.`);
  const prepare = ollamaUp ? await lireModele(MODELE_PREPARE) : null;
  const decision = decisionLancement({
    env, cles: clesGratuites(env), modeleBase: base, contexte,
    ollama: {
      installe: Boolean(ollamaBin), joignable: ollamaUp, modeles: ollamaUp ? await localModels() : [],
      contexte: prepare?.contexte ?? null, prepare, base: ollamaUp ? await lireModele(base) : null,
    },
    paperclip: { joignable: paperclipUp },
  });
  for (const line of decision.phrases) say(line);
  if (!decision.lancer) return { lancee: false };
  // Le banc d'essai attend que le modèle soit prêt (téléchargé, contexte à jour) : sinon il mesurerait une panne.
  let modelePret = Promise.resolve();
  if (decision.telecharger || decision.creerModele) {
    modelePret = prepareLocalModel({ base, download: decision.telecharger, say, contexte }).catch((cause) => say(`! ${cause.message}`));
  }
  say(`Moteurs des agents sur ce Mac : ${disponibles.map((id) => MOTEURS[id].nom).join(', ')} (contexte du modèle : ${contexte} jetons).`);

  // 3. Paperclip : démarré avec la version vérifiée s'il ne répond pas ; journal dans .data/paperclip.log.
  if (decision.demarrerPaperclip) {
    const { commande, args, env: envPaperclip } = commandePaperclip();
    const opencodeDir = join(homedir(), '.opencode', 'bin');
    const lancerPaperclip = () => background('paperclip', commande, args, {
      env: { ...env, ...envPaperclip, PATH: [env.PATH, existsSync(opencodeDir) ? opencodeDir : null].filter(Boolean).join(platform() === 'win32' ? ';' : ':') },
      journal: join(journaux, 'paperclip.log'), garder, group: platform() !== 'win32',
    });
    const child = lancerPaperclip();
    let exited = false;
    child.on('exit', () => { exited = true; });
    child.on('error', () => { exited = true; });
    for (let i = 0; i < 200 && !paperclipUp && !exited; i++) { await wait(3000); paperclipUp = await answers(`${paperclipUrl}/api/health`); }
    if (!paperclipUp) {
      say(`! Paperclip n’a pas démarré (détail : ${join(journaux, 'paperclip.log')}). Aumatly continue sans l’équipe ; relancez pour réessayer.`);
      return { lancee: false };
    }
    // Arrêté en cours de route (21 nov. 2026 : arrêt net sur une erreur de son journal) : relancé, l'équipe reprend.
    surveiller({ lancer: lancerPaperclip, nom: 'Paperclip', say })(child);
    say(`Paperclip prêt : ${paperclipUrl}`);
  }

  // 4. Mise en route : import ou mise à jour depuis le dépôt, moteur de chaque agent, réveils, droits ; puis suivi
  // jusqu'à ce que l'équipe soit prête.
  const files = await packageFiles();
  const jetonGithub = env.AGENTS_GITHUB_TOKEN?.trim() || null;
  direMoteurs();
  let result = await activerEquipe({ call, files, etat: lireEtat(), opencode, jetonGithub, log: say, moteurs });
  ecrireEtat(result.etat);
  onSociete(result.societe.id);
  say(`« ${result.societe.name} » : ${result.prets}/${result.total} agents prêts (${paperclipUrl}).`);
  if (result.jetonGithub === false) say(JETON_GITHUB_MANQUANT);
  // Portail dev (Open WebUI) : travailler avec l'équipe comme avec ChatGPT, le Décisionnaire par défaut. Installé une
  // fois, en arrière-plan ; AUMATLY_PORTAIL=0 dans .env le coupe.
  if (env.AUMATLY_PORTAIL !== '0') {
    void lancerPortail({
      env: { ...env, PAPERCLIP_API_URL: paperclipUrl, AUMATLY_ROUTEUR_PORT: String(routerPort) },
      say: (ligne) => log(`[portail] ${ligne}`), journaux,
      lancer: (nom, commande, args, options) => background(`portail-${nom}`, commande, args, { ...options, garder }),
    }).catch((cause) => log(`[portail] ! ${cause instanceof Error ? cause.message : cause} (Aumatly continue sans le portail).`));
  }
  // Dépôt de l'équipe sur la branche de son projet (Paperclip laissait le clone sur « main »).
  try {
    const reponse = await call('GET', `/api/companies/${encodeURIComponent(result.societe.id)}/projects`);
    for (const projet of Array.isArray(reponse) ? reponse : reponse?.projects ?? []) {
      const { effectiveLocalFolder: dossier, repoRef: ref } = projet.codebase ?? {};
      const etatDepot = alignerBrancheDepot({ dossier, ref });
      if (etatDepot === 'basculee') say(`Dépôt de l’équipe placé sur ${ref} (il était sur une autre branche).`);
      if (etatDepot === 'modifie') say(`! Le dépôt de l’équipe n’est pas sur ${ref} et un agent y a des modifications : laissé tel quel.`);
      if (etatDepot === 'echec') say(`! Le dépôt de l’équipe n’a pas pu passer sur ${ref}.`);
    }
  } catch (cause) { say(`! Branche du dépôt de l’équipe non vérifiée : ${cause.message}`); }

  // 5. Banc d'essai des moteurs, en arrière-plan et un essai à la fois, quand des résultats manquent ou ont plus de
  // 7 jours ; à la fin, chaque agent passe au moteur qui a le mieux réussi sa classe. AUMATLY_BANC=0 le coupe.
  const plan = planBanc({ essais: lireBanc().essais, disponibles, modele: base, contexte });
  if (plan.length && disponibles.length > 1 && env.AUMATLY_BANC !== '0') {
    say(`Banc d’essai des moteurs : ${plan.length} essai${plan.length > 1 ? 's' : ''} en arrière-plan, un à la fois (résultats : .data/banc-moteurs.json).`);
    const banc = lireBanc();
    void modelePret.then(() => lancerBanc({
      call: avecReprise(call), plan, moteurs: reglages, modele: base, contexte, dossier: join(homedir(), '.aumatly', 'banc'), log: say,
      ecrire: (essai) => { banc.essais = [...banc.essais, essai].slice(-300); ecrireBanc(banc); },
    })).then(async () => {
      moteurs = moteursDuBanc();
      say('Banc d’essai terminé.');
      direMoteurs();
      result = await activerEquipe({ call, files, etat: result.etat, opencode, jetonGithub, log: say, moteurs });
      ecrireEtat(result.etat);
    }).catch((cause) => say(`! Banc d’essai interrompu : ${cause.message}`));
  }

  void (async () => {
    let shown = result.prets;
    const errors = new Set();
    for (let i = 0; i < suivreMinutes * 2 && (result.prets < result.total || result.etat.reveil !== result.version); i++) {
      await wait(30_000);
      try {
        result = await activerEquipe({ call, files, etat: result.etat, opencode, jetonGithub, log: say, moteurs });
        ecrireEtat(result.etat);
      } catch (cause) { say(`! ${cause.message}`); return; }
      if (result.prets !== shown) { shown = result.prets; say(`${result.prets}/${result.total} agents prêts.`); }
      for (const agent of result.agents) {
        if (agent.erreur && !errors.has(agent.erreur)) { errors.add(agent.erreur); say(`! Vérification de ${agent.nom} : ${agent.erreur}`); }
      }
    }
  })();
  return { lancee: true, societe: result.societe };
}
