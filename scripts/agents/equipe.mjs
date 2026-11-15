// Équipe d'agents au lancement d'Aumatly : routeur de modèles, modèle local d'Ollama, Paperclip, puis mise en route
// de l'équipe (scripts/paperclip-import.mjs). Appelé par « Démarrer Aumatly » ; rien ici ne bloque l'application :
// ce qui manque est dit en clair et l'application démarre quand même.
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, openSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { homedir, platform, totalmem } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CONFIG, MODELE_PREPARE, keyFor, loadConfig } from './routeur.mjs';
import { creneauxPour, modeleLocalPour } from './creneau.mjs';
import { JETON_GITHUB_MANQUANT, activerEquipe, client, ecrireEtat, lireEtat, packageFiles } from '../paperclip-import.mjs';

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
export const MODELE_LOCAL_BASE = 'qwen3.5:9b';
/** Contexte du modèle préparé : les consignes d'un agent et ses outils dépassent le contexte par défaut d'Ollama. */
export const CONTEXTE_LOCAL = 32768;
const OLLAMA = 'http://127.0.0.1:11434';
const GIB = 2 ** 30;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const shQuote = (text) => `'${String(text).replace(/'/g, `'\\''`)}'`;

/**
 * Commande que Paperclip lance pour chaque agent : OpenCode derrière le garde-fou de mémoire (scripts/agents/creneau.mjs),
 * écrite dans ~/.aumatly/bin avec des chemins absolus (le dossier d'Aumatly contient une espace).
 */
/** @param {{ dossier?: string, racine?: string, node?: string, opencode?: string | null, simultanes?: number }} [options] */
export function preparerCommandeAgents({ dossier = join(homedir(), '.aumatly', 'bin'), racine = ROOT, node = process.execPath, opencode = null, simultanes = creneauxPour() } = {}) {
  mkdirSync(dossier, { recursive: true });
  const chemin = join(dossier, 'opencode-equipe');
  const script = [
    '#!/bin/sh',
    '# Commande des agents d’Aumatly, écrite par « Démarrer Aumatly » : OpenCode derrière le garde-fou de mémoire.',
    `AUMATLY_AGENTS_SIMULTANES=${shQuote(simultanes)} exec ${shQuote(node)} ${shQuote(join(racine, 'scripts', 'agents', 'creneau.mjs'))} ${shQuote(opencode ?? 'opencode')} "$@"`,
    '',
  ].join('\n');
  writeFileSync(chemin, script, { mode: 0o755 });
  chmodSync(chemin, 0o755);
  return chemin;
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
 * Ce que le lancement fait pour l'équipe, et les phrases qui le disent.
 * @param {{ env: Record<string, string | undefined>, cles: string[], ollama: { installe: boolean, joignable: boolean, modeles: string[] }, paperclip: { joignable: boolean }, modeleBase?: string }} input
 */
export function decisionLancement({ env, cles, ollama, paperclip, modeleBase = MODELE_LOCAL_BASE }) {
  const phrases = [];
  const decision = { lancer: true, pause: false, telecharger: false, creerModele: false, demarrerPaperclip: false, phrases };
  if (equipeEnPause(env)) {
    phrases.push('Équipe d’agents en pause (EQUIPE_AGENTS=pause dans .env) : elle ne travaille pas pendant ce lancement.');
    return { ...decision, lancer: false, pause: true };
  }
  phrases.push(cles.length
    ? `Modèles gratuits en ligne : ${cles.join(', ')}.`
    : 'Aucune clé gratuite pour l’équipe : elle n’utilisera que le modèle local, plus lent. Double-clique sur « Configurer l’équipe d’agents » (dossier d’Aumatly) pour les créer en cinq minutes.');
  if (!ollama.installe && !ollama.joignable) {
    if (!cles.length) {
      phrases.push('Ni clé gratuite ni Ollama : l’équipe ne peut pas travailler. Double-clique sur « Configurer l’équipe d’agents » (dossier d’Aumatly) ou installe Ollama (https://ollama.com/download), puis relance Aumatly.');
      return { ...decision, lancer: false };
    }
    phrases.push('Ollama n’est pas installé : sans modèle local, l’équipe s’arrête quand les quotas gratuits du jour sont épuisés. Installez-le (https://ollama.com/download), puis relancez Aumatly.');
  } else if (!ollama.joignable) {
    phrases.push('Ollama ne répond pas : l’équipe utilise les modèles en ligne en attendant. Ouvrez l’application Ollama pour qu’elle ne s’arrête jamais.');
  } else {
    const has = (name) => ollama.modeles.some((model) => model === name || model === `${name}:latest`);
    decision.telecharger = !has(modeleBase);
    decision.creerModele = !has(MODELE_PREPARE);
    if (decision.telecharger) phrases.push(`Modèle local ${modeleBase} absent : téléchargement en arrière-plan (environ 7 Go, une seule fois).`);
  }
  if (!paperclip.joignable) {
    decision.demarrerPaperclip = true;
    phrases.push('Paperclip ne répond pas : démarrage (premier lancement : quelques minutes).');
  }
  return decision;
}

/** Commande qui lance Paperclip ; il demande Node 24.11 ou plus, téléchargé à part si l'ordinateur a plus ancien. */
export function commandePaperclip({ versionNode = process.versions.node, plateforme = platform(), paquet = PAPERCLIP_PAQUET } = {}) {
  const [major, minor] = versionNode.split('.').map(Number);
  const recent = major > 24 || (major === 24 && minor >= 11);
  return {
    commande: plateforme === 'win32' ? 'npx.cmd' : 'npx',
    args: ['--yes', ...(recent ? [] : ['-p', 'node@24']), '-p', paquet, 'paperclipai', 'run'],
  };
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

/** Télécharge le modèle de base (progression tous les 10 %) puis prépare « aumatly-local » avec un grand contexte. */
async function prepareLocalModel({ base, download, say }) {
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
    body: JSON.stringify({ model: MODELE_PREPARE, from: base, parameters: { num_ctx: CONTEXTE_LOCAL }, stream: false }),
  });
  if (!created.ok) throw new Error(`Ollama n’a pas préparé ${MODELE_PREPARE} (${created.status}).`);
  say(`Modèle local prêt pour l’équipe (${MODELE_PREPARE}, à partir de ${base}).`);
}

/** Un processus de fond qui s'arrête avec le lanceur ; sa sortie va dans un journal, pas dans le Terminal. */
function background(name, command, args, { env, journal, garder, group = false }) {
  mkdirSync(dirname(journal), { recursive: true });
  const out = openSync(journal, 'a');
  const child = spawn(command, args, { stdio: ['ignore', out, out], env, detached: group });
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
  // Réglé d'après la mémoire vive : agents simultanés (garde-fou de mémoire) et modèle local.
  const memoire = totalmem();
  const simultanes = creneauxPour(memoire, env.AUMATLY_AGENTS_SIMULTANES);
  const base = env.AUMATLY_MODELE_LOCAL?.trim() || modeleLocalPour(memoire);
  const commandeAgents = () => (platform() === 'win32'
    ? trouverOpencode(env)
    : preparerCommandeAgents({ opencode: trouverOpencode(env), simultanes }));

  if (equipeEnPause(env)) {
    say('En pause (EQUIPE_AGENTS=pause dans .env) : elle ne travaille pas pendant ce lancement.');
    if (paperclipUp) {
      const result = await activerEquipe({ call, files: await packageFiles(), etat: lireEtat(), pause: true, opencode: commandeAgents(), jetonGithub: env.AGENTS_GITHUB_TOKEN?.trim() || null, log: say });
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
  const decision = decisionLancement({
    env, cles: clesGratuites(env), modeleBase: base,
    ollama: { installe: Boolean(ollamaBin), joignable: ollamaUp, modeles: ollamaUp ? await localModels() : [] },
    paperclip: { joignable: paperclipUp },
  });
  for (const line of decision.phrases) say(line);
  if (!decision.lancer) return { lancee: false };
  if (decision.telecharger || decision.creerModele) {
    prepareLocalModel({ base, download: decision.telecharger, say }).catch((cause) => say(`! ${cause.message}`));
  }

  // 3. Paperclip : démarré avec la version vérifiée s'il ne répond pas ; journal dans .data/paperclip.log.
  if (decision.demarrerPaperclip) {
    const { commande, args } = commandePaperclip();
    const opencodeDir = join(homedir(), '.opencode', 'bin');
    const child = background('paperclip', commande, args, {
      env: { ...env, PATH: [env.PATH, existsSync(opencodeDir) ? opencodeDir : null].filter(Boolean).join(platform() === 'win32' ? ';' : ':') },
      journal: join(journaux, 'paperclip.log'), garder, group: platform() !== 'win32',
    });
    let exited = false;
    child.on('exit', () => { exited = true; });
    child.on('error', () => { exited = true; });
    for (let i = 0; i < 200 && !paperclipUp && !exited; i++) { await wait(3000); paperclipUp = await answers(`${paperclipUrl}/api/health`); }
    if (!paperclipUp) {
      say(`! Paperclip n’a pas démarré (détail : ${join(journaux, 'paperclip.log')}). Aumatly continue sans l’équipe ; relancez pour réessayer.`);
      return { lancee: false };
    }
    say(`Paperclip prêt : ${paperclipUrl}`);
  }

  // 4. Mise en route : import ou mise à jour depuis le dépôt, réveils, droits ; puis suivi jusqu'à ce que l'équipe soit prête.
  const files = await packageFiles();
  const opencode = commandeAgents();
  const jetonGithub = env.AGENTS_GITHUB_TOKEN?.trim() || null;
  let result = await activerEquipe({ call, files, etat: lireEtat(), opencode, jetonGithub, log: say });
  ecrireEtat(result.etat);
  onSociete(result.societe.id);
  say(`« ${result.societe.name} » : ${result.prets}/${result.total} agents prêts (${paperclipUrl}).`);
  if (result.jetonGithub === false) say(JETON_GITHUB_MANQUANT);
  void (async () => {
    let shown = result.prets;
    const errors = new Set();
    for (let i = 0; i < suivreMinutes * 2 && (result.prets < result.total || result.etat.reveil !== result.version); i++) {
      await wait(30_000);
      try {
        result = await activerEquipe({ call, files, etat: result.etat, opencode, jetonGithub, log: say });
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
