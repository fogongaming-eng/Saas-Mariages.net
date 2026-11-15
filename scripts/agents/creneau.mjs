#!/usr/bin/env node
// Garde-fou de mémoire de l'équipe d'agents. Chaque agent qui travaille lance un OpenCode (plusieurs centaines de Mo),
// et le modèle local d'Ollama prend à lui seul environ 8 Go : au plus N agents travaillent en même temps sur cet
// ordinateur, N choisi d'après sa mémoire vive (AUMATLY_AGENTS_SIMULTANES pour forcer).
// Paperclip lance ce script à la place d'OpenCode : il attend un créneau libre, lance OpenCode avec les mêmes
// arguments, rend sa sortie et son code de fin, puis libère le créneau.
//   node creneau.mjs <opencode> [arguments d'OpenCode…]
import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readFileSync, statSync, unlinkSync, writeSync } from 'node:fs';
import { homedir, totalmem } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const GIB = 2 ** 30;

/**
 * Agents simultanés pour cette mémoire vive : un seul jusqu'à 16 Go. Mesuré le 15 nov. 2026 sur le Mac de 16 Go : à
 * deux, les agents se partagent le modèle local, chaque requête attend plus de 5 minutes et OpenCode l'abandonne puis
 * recommence, sans fin ; seul, un agent attend 2 min 30 sa première réponse puis quelques secondes les suivantes.
 * @param {number} [memoire] octets de mémoire vive
 * @param {string | number | null} [force] valeur de AUMATLY_AGENTS_SIMULTANES
 */
export function creneauxPour(memoire = totalmem(), force = undefined) {
  const forced = Number.parseInt(String(force ?? ''), 10);
  if (Number.isInteger(forced) && forced >= 1) return Math.min(forced, 50);
  const go = memoire / GIB;
  if (go <= 16.5) return 1;
  if (go <= 24.5) return 2;
  if (go <= 32.5) return 3;
  return 4;
}

/** Modèle local d'Ollama pour cette mémoire vive : le 9B (environ 8,4 Go chargé) dès 16 Go, le 4B en dessous. */
export function modeleLocalPour(memoire = totalmem()) {
  return memoire / GIB >= 14 ? 'qwen3.5:9b' : 'qwen3.5:4b';
}

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (error) { return error?.code === 'EPERM'; }
}

const lockFile = (dossier, creneau) => path.join(dossier, `creneau-${creneau}.lock`);

/**
 * Prend un créneau libre (fichier verrou créé de façon exclusive) et rend son numéro, ou null si tout est pris.
 * Un verrou laissé par un programme arrêté (plantage, coupure) est repris.
 */
export function prendreCreneau({ dossier, total, pid = process.pid, estVivant = alive }) {
  mkdirSync(dossier, { recursive: true });
  for (let creneau = 0; creneau < total; creneau++) {
    const fichier = lockFile(dossier, creneau);
    for (let essai = 0; essai < 2; essai++) {
      try {
        const fd = openSync(fichier, 'wx');
        writeSync(fd, `${pid}\n`);
        closeSync(fd);
        return creneau;
      } catch (error) {
        if (error?.code !== 'EEXIST') throw error;
        let owner = Number.NaN;
        let age = 0;
        try {
          owner = Number.parseInt(readFileSync(fichier, 'utf8'), 10);
          age = Date.now() - statSync(fichier).mtimeMs;
        } catch { continue; } // libéré entre-temps : on réessaie
        // Verrou vide : en cours d'écriture par un autre, sauf s'il traîne depuis longtemps.
        const abandoned = Number.isInteger(owner) ? !estVivant(owner) : age > 10_000;
        if (!abandoned) break;
        try { unlinkSync(fichier); } catch { /* repris par un autre */ }
      }
    }
  }
  return null;
}

/** Libère un créneau, seulement s'il appartient à ce programme. */
export function libererCreneau({ dossier, creneau, pid = process.pid }) {
  const fichier = lockFile(dossier, creneau);
  try {
    if (Number.parseInt(readFileSync(fichier, 'utf8'), 10) === pid) unlinkSync(fichier);
  } catch { /* déjà libéré */ }
}

/**
 * Le routeur de modèles doit répondre avant qu'un agent travaille : Paperclip peut tourner sans « Démarrer Aumatly »
 * (15 nov. 2026 : deux séances ont échoué en « ECONNREFUSED »). S'il ne répond pas, il est relancé une fois.
 * @param {{ verifier: () => Promise<boolean>, demarrer: () => void, attendre?: (ms: number) => Promise<unknown>,
 *   essais?: number }} options
 * @returns {Promise<'deja' | 'relance' | 'injoignable'>}
 */
export async function assurerRouteur({ verifier, demarrer, attendre = (ms) => new Promise((done) => setTimeout(done, ms)), essais = 20 }) {
  if (await verifier()) return 'deja';
  demarrer();
  for (let essai = 0; essai < essais; essai++) {
    await attendre(500);
    if (await verifier()) return 'relance';
  }
  return 'injoignable';
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** N'importe quelle réponse HTTP (même 401 si un jeton est réglé) veut dire que le routeur est là. */
async function routeurRepond(port) {
  try {
    await fetch(`http://127.0.0.1:${port}/sante`, { signal: AbortSignal.timeout(1500) });
    return true;
  } catch {
    return false;
  }
}

function demarrerRouteur() {
  let sortie = 'ignore';
  try {
    mkdirSync(path.join(ROOT, '.data'), { recursive: true });
    sortie = openSync(path.join(ROOT, '.data', 'routeur.log'), 'a');
  } catch { /* sans journal */ }
  const enfant = spawn(process.execPath, [path.join(ROOT, 'scripts', 'agents', 'routeur.mjs')], {
    cwd: ROOT,
    detached: true,
    stdio: ['ignore', sortie, sortie],
    env: { ...process.env, AUMATLY_MODELE_LOCAL: process.env.AUMATLY_MODELE_LOCAL || modeleLocalPour() },
  });
  enfant.unref();
}

// Appels courts de vérification (liste des modèles, version, aide) : pas de file d'attente.
const QUICK = new Set(['models', 'version', '--version', '-v', '--help', '-h']);
const SIGNALS = ['SIGTERM', 'SIGINT', 'SIGHUP'];

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command) {
    console.error('Usage : creneau.mjs <opencode> [arguments d’OpenCode…]');
    process.exit(2);
  }
  const dossier = process.env.AUMATLY_CRENEAUX_DIR || path.join(homedir(), '.aumatly', 'creneaux');
  const total = creneauxPour(totalmem(), process.env.AUMATLY_AGENTS_SIMULTANES);
  let creneau = null;
  let child = null;
  for (const signal of SIGNALS) {
    process.on(signal, () => {
      if (child) { try { child.kill(signal); } catch { /* déjà arrêté */ } return; }
      process.exit(128 + (signal === 'SIGINT' ? 2 : signal === 'SIGHUP' ? 1 : 15)); // arrêté pendant l'attente
    });
  }
  if (!QUICK.has(args[0])) {
    while ((creneau = prendreCreneau({ dossier, total })) === null) await new Promise((done) => setTimeout(done, 2000));
    // Repère horodaté dans le journal de la séance : le banc d'essai mesure le travail à partir d'ici, sans l'attente.
    console.error(`[aumatly] Créneau obtenu (${creneau + 1}/${total}).`);
    const port = Number(process.env.AUMATLY_ROUTEUR_PORT || 4141);
    // AUMATLY_ROUTEUR_AUTO=0 : ne jamais relancer le routeur (tests, ou routeur géré ailleurs).
    const routeur = process.env.AUMATLY_ROUTEUR_AUTO === '0'
      ? 'deja'
      : await assurerRouteur({ verifier: () => routeurRepond(port), demarrer: demarrerRouteur });
    if (routeur === 'relance') console.error('[aumatly] Routeur de modèles relancé (Aumatly n’était pas démarré).');
    if (routeur === 'injoignable') console.error('[aumatly] Routeur de modèles injoignable : lancez « Démarrer Aumatly ».');
  }
  const release = () => { if (creneau !== null) { libererCreneau({ dossier, creneau }); creneau = null; } };
  child = spawn(command, args, { stdio: 'inherit' });
  child.on('error', (error) => {
    release();
    console.error(`OpenCode introuvable ou impossible à lancer (${command}) : ${error.message}`);
    process.exit(127);
  });
  child.on('exit', (code, signal) => {
    release();
    if (signal) {
      for (const name of SIGNALS) process.removeAllListeners(name);
      process.kill(process.pid, signal);
      return;
    }
    process.exit(code ?? 1);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
