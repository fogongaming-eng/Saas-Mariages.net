/**
 * Moteurs des agents (décision du fondateur, 15 nov. 2026) : OpenCode n'est plus partout. Hermes, Codex et OpenCode
 * tournent sur le modèle installé sur l'ordinateur, et chaque rôle reçoit le moteur qui réussit le mieux le banc d'essai.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DELAI_MODELE_LOCAL_MS, ENV_OPENCODE, MOTEURS, choisirMoteurs, classeDuModele, configHermes, configMoteur, contextePour, moteursAutorises,
  moteursDisponibles, preparerCommandesMoteurs, reglagesDifferent,
} from '../scripts/agents/moteurs.mjs';
import { trouverCommandes } from '../scripts/agents/equipe.mjs';

const GIB = 2 ** 30;
const MODELE = 'aumatly-local:latest';

test('contexte du modèle local : 64K dès 16 Go (Hermes en a besoin), 32K en dessous, AUMATLY_CONTEXTE_LOCAL l’impose', () => {
  assert.equal(contextePour(16 * GIB), 65536);
  assert.equal(contextePour(8 * GIB), 32768);
  assert.equal(contextePour(16 * GIB, '32768'), 32768);
  assert.equal(contextePour(16 * GIB, '1000'), 65536, 'valeur trop petite : calcul normal');
});

test('moteurs disponibles : installés sur l’ordinateur, et seulement si le contexte leur suffit', () => {
  const commandes = { opencode: '/o/opencode', hermes: '/h/hermes', codex: '/c/codex' };
  assert.deepEqual(moteursDisponibles({ commandes, contexte: 65536 }), ['opencode', 'hermes', 'codex']);
  assert.deepEqual(moteursDisponibles({ commandes, contexte: 32768 }), ['opencode', 'codex'], 'Hermes exige 64 000 jetons');
  assert.deepEqual(moteursDisponibles({ commandes: { opencode: '/o/opencode', hermes: null }, contexte: 65536 }), ['opencode']);
  assert.ok(Object.values(MOTEURS).every((moteur) => /MIT|Apache/.test(moteur.licence)), 'moteurs libres seulement');
});

test('AUMATLY_MOTEURS limite les moteurs essayés ; une liste vide ou fausse n’en retire aucun', () => {
  const tous = ['opencode', 'hermes', 'codex'];
  assert.deepEqual(moteursAutorises({ AUMATLY_MOTEURS: 'opencode, codex' }, tous), ['opencode', 'codex']);
  assert.deepEqual(moteursAutorises({}, tous), tous);
  assert.deepEqual(moteursAutorises({ AUMATLY_MOTEURS: 'claude' }, tous), tous, 'nom inconnu : rien n’est retiré');
});

test('commandes des moteurs : réglage .env d’abord, puis le PATH, puis les emplacements d’installation habituels', () => {
  const home = '/Users/axel';
  const existe = (chemin: string) => ['/opt/homebrew/bin/codex', `${home}/.local/bin/hermes`, '/forcé/opencode'].includes(chemin);
  const commandes = trouverCommandes({ AUMATLY_OPENCODE: '/forcé/opencode' }, { home, quiCherche: () => null, existe });
  assert.deepEqual(commandes, { opencode: '/forcé/opencode', hermes: `${home}/.local/bin/hermes`, codex: '/opt/homebrew/bin/codex' });
  const sansRien = trouverCommandes({}, { home, quiCherche: () => null, existe: () => false });
  assert.deepEqual(sansRien, { opencode: 'opencode', hermes: null, codex: null }, 'OpenCode : Paperclip a le sien');
});

test('Hermes : modèle de l’ordinateur par Ollama, dossier Hermes à part, aucune vraie clé', () => {
  const { adapterType, adapterConfig } = configMoteur('hermes', { modele: MODELE, commande: '/b/hermes-equipe', hermesHome: '/a/hermes', contexte: 65536 });
  assert.equal(adapterType, 'hermes_local');
  assert.equal(adapterConfig.model, MODELE);
  assert.equal(adapterConfig.hermesCommand, '/b/hermes-equipe');
  // 21 nov. 2026 : Paperclip garde un agent Hermes « en vérification » tant que le test de son moteur signale quelque
  // chose (aucune clé, fournisseur indéterminé). La clé est le mot factice d'Ollama, qui n'en demande pas ; le
  // fournisseur « auto » laisse Hermes suivre son dossier à part (Ollama de ce Mac), sans option --provider.
  assert.deepEqual(adapterConfig.env, { HERMES_HOME: '/a/hermes', OPENAI_API_KEY: 'ollama' }, 'jamais le ~/.hermes du fondateur');
  assert.equal(adapterConfig.provider, 'auto');
  assert.ok(Number(adapterConfig.timeoutSec) >= 3600, 'modèle local lent : pas de coupure à 30 minutes');
  assert.doesNotMatch(JSON.stringify(adapterConfig), /openrouter|anthropic|nous|sk-/i);

  const yaml = configHermes({ modele: MODELE, contexte: 65536 });
  assert.match(yaml, /^model:\n {2}default: "aumatly-local:latest"\n {2}provider: "custom"\n {2}base_url: "http:\/\/127\.0\.0\.1:11434\/v1"\n {2}context_length: 65536$/m);
});

test('Codex : moteur en ligne de commande, fournisseur local imposé à chaque appel, jamais le compte ChatGPT', () => {
  const { adapterType, adapterConfig } = configMoteur('codex', { modele: MODELE, commande: '/b/codex-equipe', contexte: 65536 });
  assert.equal(adapterType, 'codex_local');
  assert.equal(adapterConfig.engine, 'cli', 'le moteur ACP ne passe ni par le garde-fou de mémoire ni par le fournisseur local');
  assert.equal(adapterConfig.command, '/b/codex-equipe');
  assert.equal(adapterConfig.model, MODELE);
  const args = (adapterConfig.extraArgs as string[]).join(' ');
  assert.match(args, /-c model_provider="aumatly_local"/);
  assert.match(args, /-c model_providers\.aumatly_local\.base_url="http:\/\/127\.0\.0\.1:11434\/v1"/);
  assert.match(args, /-c model_providers\.aumatly_local\.wire_api="responses"/);
  assert.match(args, /-c model_context_window=65536/);
  // Une clé OpenAI dans env ferait isoler le dossier Codex par Paperclip et sauter le fournisseur local.
  assert.equal((adapterConfig.env as Record<string, string> | undefined)?.OPENAI_API_KEY, undefined);
});

test('même patience pour chaque moteur face au modèle local : 30 minutes avant la première réponse, pas 5', () => {
  // Mesuré le 15 nov. 2026 sur le Mac de 16 Go : la première requête d'un agent (≈ 15 000 jetons à lire avant de
  // répondre) dépasse souvent 5 minutes. OpenCode l'abandonnait à 5 minutes et recommençait (13 minutes pour son premier
  // pas), Codex aussi (stream_idle_timeout_ms : 300 000) ; Hermes patiente déjà 15 minutes. Une même patience pour tous :
  // le banc compare les moteurs, pas leurs délais d'attente.
  assert.equal(DELAI_MODELE_LOCAL_MS, 30 * 60_000);
  const opencode = configMoteur('opencode', { modele: MODELE, commande: '/b/opencode-equipe', contexte: 65536 }).adapterConfig;
  // OpenCode 2 attend 5 minutes les premiers octets (headerTimeout), puis jusqu'à 15 minutes entre deux morceaux ; sa
  // forme « provider » (celle que l'adaptateur de Paperclip fusionne) se convertit : options → settings.
  assert.deepEqual(JSON.parse((opencode.env as Record<string, string>).OPENCODE_CONFIG_CONTENT!), {
    provider: { ollama: { options: { headerTimeout: 1_800_000 } } },
  });
  // Pas de « opencode models » avant chaque séance : un OpenCode de plus en mémoire, et sa découverte d'Ollama abandonne
  // au bout d'une seconde quand l'ordinateur est chargé (« Unsupported package for ollama/… », vu le 15 nov.).
  assert.equal((opencode.env as Record<string, string>).OPENCODE_ALLOW_ALL_MODELS, 'true');
  assert.deepEqual(opencode.env, ENV_OPENCODE, 'mêmes variables pour le banc et pour l’équipe');
  const codex = (configMoteur('codex', { modele: MODELE, commande: '/b/codex-equipe', contexte: 65536 }).adapterConfig.extraArgs as string[]).join(' ');
  assert.match(codex, /-c model_providers\.aumatly_local\.stream_idle_timeout_ms=1800000/);
  assert.match(configHermes({ modele: MODELE, contexte: 65536 }), /^agent:\n(?: {2}.+\n)* {2}local_stream_stale_timeout: 1800$/m);
});

test('OpenCode : modèle préparé d’Ollama, derrière le garde-fou de mémoire', () => {
  const { adapterType, adapterConfig } = configMoteur('opencode', { modele: MODELE, commande: '/b/opencode-equipe', contexte: 65536 });
  assert.equal(adapterType, 'opencode_local');
  assert.equal(adapterConfig.model, 'ollama/aumatly-local:latest');
  assert.equal(adapterConfig.command, '/b/opencode-equipe');
  assert.equal(adapterConfig.dangerouslySkipPermissions, true);
});

test('une commande par moteur installé, derrière le garde-fou de mémoire, avec des chemins absolus', () => {
  const dossier = mkdtempSync(join(tmpdir(), 'moteurs-'));
  const chemins = preparerCommandesMoteurs({
    dossier, racine: '/Aumatly avec espace', node: '/usr/bin/node', simultanes: 2,
    commandes: { opencode: '/o/opencode', hermes: '/h/hermes', codex: null },
  });
  assert.deepEqual(Object.keys(chemins), ['opencode', 'hermes']);
  const hermes = readFileSync(chemins.hermes!, 'utf8');
  assert.match(hermes, /AUMATLY_AGENTS_SIMULTANES='2' exec '\/usr\/bin\/node' '\/Aumatly avec espace\/scripts\/agents\/creneau\.mjs' '\/h\/hermes' "\$@"/);
  assert.equal(statSync(chemins.hermes!).mode & 0o777, 0o755);
});

test('réglages comparés comme Paperclip les rend : valeurs d’env masquées comptent comme identiques', () => {
  const voulus = { model: MODELE, env: { HERMES_HOME: '/a/hermes' }, extraArgs: ['-c', 'x=1'] };
  const masques = { model: MODELE, env: { HERMES_HOME: { type: 'plain', value: '***REDACTED***' } }, extraArgs: ['-c', 'x=1'], instructionsFilePath: '/p' };
  assert.equal(reglagesDifferent(masques, voulus), false, 'clés gérées par Paperclip ignorées, valeur masquée acceptée');
  assert.equal(reglagesDifferent({ ...masques, model: 'autre' }, voulus), true);
  assert.equal(reglagesDifferent({ ...masques, env: {} }, voulus), true, 'variable manquante');
  assert.equal(reglagesDifferent({ ...masques, env: { HERMES_HOME: '/ailleurs' } }, voulus), true, 'valeur lisible différente');
});

test('classe d’un agent d’après le modèle du paquet', () => {
  assert.equal(classeDuModele('aumatly/cerveau'), 'cerveau');
  assert.equal(classeDuModele('aumatly/code'), 'code');
  assert.equal(classeDuModele('aumatly/rapide'), 'rapide');
  assert.equal(classeDuModele('ollama/aumatly-local:latest'), null);
});

const essai = (moteur: string, classe: string, reussi: boolean, dureeSec: number, fin = '2026-11-15T17:00:00.000Z', extra = {}) => ({
  moteur, tache: classe, classe, reussi, dureeSec, fin, modele: MODELE, contexte: 65536, detail: '', ...extra,
});

test('chaque classe reçoit le moteur qui réussit le mieux, puis le plus rapide ; OpenCode n’est plus partout', () => {
  const essais = [
    essai('opencode', 'code', true, 600), essai('hermes', 'code', true, 300), essai('codex', 'code', false, 200),
    essai('opencode', 'cerveau', true, 500), essai('hermes', 'cerveau', false, 400), essai('codex', 'cerveau', true, 450),
    essai('opencode', 'rapide', false, 100), essai('hermes', 'rapide', false, 100), essai('codex', 'rapide', false, 100),
  ];
  const { choix, raisons } = choisirMoteurs({ essais, disponibles: ['opencode', 'hermes', 'codex'], modele: MODELE, contexte: 65536 });
  assert.deepEqual(choix, { cerveau: 'codex', code: 'hermes', rapide: 'opencode' });
  assert.match(raisons.code!, /Hermes Agent : 1\/1 réussi/);
  assert.match(raisons.rapide!, /aucun moteur n’a encore réussi/);
});

test('le choix ne tient compte que des moteurs disponibles et des essais faits avec ce modèle et ce contexte', () => {
  const essais = [
    essai('hermes', 'code', true, 100),
    essai('codex', 'code', true, 100, '2026-11-15T17:00:00.000Z', { modele: 'qwen3:14b' }),
    essai('opencode', 'code', true, 900),
  ];
  assert.equal(choisirMoteurs({ essais, disponibles: ['opencode', 'codex'], modele: MODELE, contexte: 65536 }).choix.code, 'opencode');
  assert.equal(choisirMoteurs({ essais: [], disponibles: ['opencode'], modele: MODELE, contexte: 65536 }).choix.cerveau, 'opencode');
});

test('le taux de réussite se calcule sur les derniers essais : un moteur qui se dégrade perd sa place', () => {
  const essais = [
    essai('hermes', 'code', true, 100, '2026-11-01T10:00:00.000Z'),
    essai('hermes', 'code', false, 100, '2026-11-14T10:00:00.000Z'),
    essai('hermes', 'code', false, 100, '2026-11-15T10:00:00.000Z'),
    essai('opencode', 'code', true, 800, '2026-11-15T11:00:00.000Z'),
  ];
  assert.equal(choisirMoteurs({ essais, disponibles: ['opencode', 'hermes'], modele: MODELE, contexte: 65536 }).choix.code, 'opencode');
});

test('un essai non compté (le moteur n’a pas pu travailler) ne pèse ni pour ni contre un moteur', () => {
  // 21 nov. 2026 : OpenCode refusait une option de Paperclip et échouait en une seconde ; ce n'est pas sa qualité.
  const essais = [
    essai('opencode', 'code', false, 1, '2026-11-21T09:02:00.000Z', { compte: false }),
    essai('opencode', 'code', true, 300, '2026-11-15T10:00:00.000Z'),
    essai('codex', 'code', true, 100, '2026-11-21T09:05:00.000Z', { compte: false }),
  ];
  const { choix, raisons } = choisirMoteurs({ essais, disponibles: ['opencode', 'codex'], modele: MODELE, contexte: 65536 });
  assert.equal(choix.code, 'opencode');
  assert.match(raisons.code!, /OpenCode : 1\/1 réussi/);
});
