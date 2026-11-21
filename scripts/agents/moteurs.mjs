// Moteurs des agents d'Aumatly (décision du fondateur, 15 nov. 2026) : OpenCode n'est plus mis partout. Chaque moteur
// libre installé sur l'ordinateur (OpenCode, Hermes Agent, Codex CLI) travaille avec le modèle installé sur ce Mac, par
// Ollama, sans clé ; le banc d'essai (scripts/agents/banc-moteurs.mjs) les mesure sur de vraies tâches, et chaque rôle
// reçoit le moteur qui réussit le mieux sa classe de travail (cerveau, code, rapide).
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { totalmem } from 'node:os';
import { dirname, join } from 'node:path';

const GIB = 2 ** 30;
const shQuote = (text) => `'${String(text).replace(/'/g, `'\\''`)}'`;

/** API compatible OpenAI d'Ollama sur cet ordinateur : le seul fournisseur des moteurs. */
export const OLLAMA_OPENAI = 'http://127.0.0.1:11434/v1';
/** Nom, chez Ollama, du modèle préparé pour l'équipe (MODELE_PREPARE de routeur.mjs). */
export const MODELE_EQUIPE = 'aumatly-local:latest';
/** Société Paperclip à part où tourne le banc d'essai (jamais confondue avec l'équipe). */
export const SOCIETE_BANC = 'Aumatly — banc d’essai des moteurs';
/** Classes de travail des agents (modèle « aumatly/<classe> » du paquet). */
export const CLASSES = ['cerveau', 'code', 'rapide'];
export const MOTEUR_PAR_DEFAUT = 'opencode';

/**
 * Patience de chaque moteur avant la première réponse du modèle local : 30 minutes. Mesuré le 15 nov. 2026 sur le Mac
 * de 16 Go : la première requête d'un agent (≈ 15 000 jetons à lire avant de répondre) dépasse souvent les 5 minutes
 * qu'OpenCode et Codex accordent par défaut ; ils l'abandonnaient puis recommençaient. Même valeur pour tous : le banc
 * d'essai compare les moteurs, pas leurs délais d'attente.
 */
export const DELAI_MODELE_LOCAL_MS = 30 * 60_000;

/**
 * Variables de chaque agent OpenCode, du banc comme de l'équipe.
 * - OPENCODE_ALLOW_ALL_MODELS : pas de « opencode models » avant chaque séance ; c'est un OpenCode de plus en mémoire, et
 *   la découverte d'Ollama par OpenCode 2 abandonne au bout d'une seconde quand l'ordinateur est chargé.
 * - OPENCODE_CONFIG_CONTENT : OpenCode 2 attend 5 minutes les premiers octets d'une réponse (headerTimeout), puis
 *   abandonne et recommence. L'adaptateur opencode_local de Paperclip fusionne cette configuration dans celle qu'il
 *   prépare à chaque séance, sous la forme « provider » qu'OpenCode 2 convertit (options → settings).
 */
export const ENV_OPENCODE = Object.freeze({
  OPENCODE_ALLOW_ALL_MODELS: 'true',
  OPENCODE_CONFIG_CONTENT: JSON.stringify({ provider: { ollama: { options: { headerTimeout: DELAI_MODELE_LOCAL_MS } } } }),
});

/**
 * Registre des moteurs, dans l'ordre de préférence à résultats égaux. `contexteMin` : contexte du modèle local en dessous
 * duquel le moteur ne travaille pas correctement (Hermes refuse les outils sous 64 000 jetons avec Ollama).
 */
export const MOTEURS = {
  opencode: { nom: 'OpenCode', adaptateur: 'opencode_local', commande: 'opencode', licence: 'MIT', contexteMin: 0 },
  hermes: { nom: 'Hermes Agent', adaptateur: 'hermes_local', commande: 'hermes', licence: 'MIT', contexteMin: 64000 },
  codex: { nom: 'Codex CLI', adaptateur: 'codex_local', commande: 'codex', licence: 'Apache-2.0', contexteMin: 0 },
};

/**
 * Contexte du modèle local préparé (« aumatly-local ») : 64K dès 16 Go de mémoire vive, 32K en dessous.
 * @param {number} [memoire] octets de mémoire vive
 * @param {string | number | null} [force] valeur de AUMATLY_CONTEXTE_LOCAL
 */
export function contextePour(memoire = totalmem(), force = undefined) {
  const forced = Number.parseInt(String(force ?? ''), 10);
  if (Number.isInteger(forced) && forced >= 8192) return forced;
  return memoire / GIB >= 14 ? 65536 : 32768;
}

/**
 * Moteurs utilisables sur cet ordinateur : installés, et dont le contexte minimal est atteint.
 * @param {{ commandes: Record<string, string | null | undefined>, contexte: number }} input
 */
export function moteursDisponibles({ commandes, contexte }) {
  return Object.entries(MOTEURS)
    .filter(([id, moteur]) => commandes[id] && contexte >= moteur.contexteMin)
    .map(([id]) => id);
}

/**
 * Moteurs que le fondateur autorise (AUMATLY_MOTEURS=opencode,codex dans .env) ; absent, vide ou sans nom connu : tous.
 * @param {Record<string, string | undefined>} env
 * @param {string[]} disponibles
 */
export function moteursAutorises(env, disponibles) {
  const voulus = String(env.AUMATLY_MOTEURS ?? '').split(',').map((nom) => nom.trim().toLowerCase()).filter((nom) => nom in MOTEURS);
  return voulus.length ? disponibles.filter((id) => voulus.includes(id)) : disponibles;
}

/**
 * Réglages Hermes de l'équipe (~/.aumatly/hermes/config.yaml) : le modèle de l'ordinateur par Ollama, sans clé.
 * @param {{ modele: string, contexte: number, ollama?: string }} input
 */
export function configHermes({ modele, contexte, ollama = OLLAMA_OPENAI }) {
  return [
    '# Écrit par « Démarrer Aumatly » : Hermes des agents d’Aumatly, sur le modèle installé sur ce Mac (aucune clé).',
    '# Ce dossier est à part du ~/.hermes personnel ; il est réécrit à chaque lancement.',
    'model:',
    `  default: ${JSON.stringify(modele)}`,
    '  provider: "custom"',
    `  base_url: ${JSON.stringify(ollama)}`,
    `  context_length: ${contexte}`,
    'agent:',
    '  max_turns: 90',
    `  local_stream_stale_timeout: ${DELAI_MODELE_LOCAL_MS / 1000}`,
    '',
  ].join('\n');
}

/**
 * Type d'adaptateur et réglages Paperclip d'un moteur.
 * @param {string} id
 * @param {{ modele: string, commande: string, contexte: number, hermesHome?: string, ollama?: string }} input
 * @returns {{ adapterType: string, adapterConfig: Record<string, unknown> }}
 */
export function configMoteur(id, { modele, commande, contexte, hermesHome, ollama = OLLAMA_OPENAI }) {
  const commun = { timeoutSec: 0, graceSec: 15 };
  if (id === 'opencode') {
    return {
      adapterType: 'opencode_local',
      adapterConfig: { ...commun, model: `ollama/${modele}`, command: commande, dangerouslySkipPermissions: true, env: { ...ENV_OPENCODE } },
    };
  }
  if (id === 'hermes') {
    // Hermes coupe une séance à 30 minutes par défaut (timeoutSec 0) : trop court pour le modèle local.
    // Paperclip garde un agent Hermes « en vérification » tant que le test de son moteur signale quelque chose (21 nov.
    // 2026 : « aucune clé », « fournisseur indéterminé ») : la clé est le mot factice d'Ollama, qui n'en demande pas, et
    // le fournisseur « auto » ne passe aucune option --provider, Hermes suit son dossier à part (Ollama de ce Mac).
    return {
      adapterType: 'hermes_local',
      adapterConfig: {
        ...commun, timeoutSec: 7200, model: modele, provider: 'auto', hermesCommand: commande, persistSession: true,
        env: { HERMES_HOME: hermesHome, OPENAI_API_KEY: 'ollama' },
      },
    };
  }
  if (id === 'codex') {
    // Le fournisseur est imposé à chaque appel (-c) : Codex ne peut pas retomber sur le compte ChatGPT de l'ordinateur.
    const fournisseur = 'aumatly_local';
    return {
      adapterType: 'codex_local',
      adapterConfig: {
        ...commun, engine: 'cli', command: commande, model: modele,
        extraArgs: [
          '-c', `model_provider="${fournisseur}"`,
          '-c', `model_providers.${fournisseur}.name="Ollama sur cet ordinateur (Aumatly)"`,
          '-c', `model_providers.${fournisseur}.base_url="${ollama}"`,
          '-c', `model_providers.${fournisseur}.wire_api="responses"`,
          '-c', `model_providers.${fournisseur}.stream_idle_timeout_ms=${DELAI_MODELE_LOCAL_MS}`,
          '-c', `model_context_window=${contexte}`,
        ],
      },
    };
  }
  throw new Error(`Moteur inconnu : ${id}`);
}

/**
 * Commande que Paperclip lance pour chaque moteur installé : le moteur derrière le garde-fou de mémoire
 * (scripts/agents/creneau.mjs), écrite dans ~/.aumatly/bin avec des chemins absolus (le dossier d'Aumatly a une espace).
 * @param {{ dossier: string, racine: string, node: string, commandes: Record<string, string | null | undefined>, simultanes: number }} input
 * @returns {Record<string, string>}
 */
export function preparerCommandesMoteurs({ dossier, racine, node, commandes, simultanes }) {
  mkdirSync(dossier, { recursive: true });
  /** @type {Record<string, string>} */
  const chemins = {};
  for (const id of Object.keys(MOTEURS)) {
    const commande = commandes[id];
    if (!commande) continue;
    // Paperclip ne lance la sonde « hello » de Codex que si la commande s'appelle exactement « codex » ; sans sonde, sa
    // vérification échoue et il retient l'agent (21 nov. 2026). Les autres moteurs n'en dépendent pas.
    const chemin = id === 'codex' ? join(dossier, 'codex', 'codex') : join(dossier, `${id}-equipe`);
    mkdirSync(dirname(chemin), { recursive: true });
    writeFileSync(chemin, [
      '#!/bin/sh',
      `# Commande des agents d’Aumatly (${MOTEURS[id].nom}), écrite par « Démarrer Aumatly » : derrière le garde-fou de mémoire.`,
      `AUMATLY_AGENTS_SIMULTANES=${shQuote(simultanes)} exec ${shQuote(node)} ${shQuote(join(racine, 'scripts', 'agents', 'creneau.mjs'))} ${shQuote(commande)} "$@"`,
      '',
    ].join('\n'), { mode: 0o755 });
    chmodSync(chemin, 0o755);
    chemins[id] = chemin;
  }
  return chemins;
}

const REDACTE = '***REDACTED***';

/**
 * Vrai si les réglages d'un agent diffèrent de ceux voulus. Paperclip masque les valeurs de `env` dans ses réponses
 * ({ type: "plain", value: "***REDACTED***" }) : une valeur masquée compte comme identique, seuls les noms comparent.
 * @param {Record<string, any> | undefined} actuels
 * @param {Record<string, any>} voulus
 */
export function reglagesDifferent(actuels = {}, voulus = {}) {
  return Object.entries(voulus).some(([cle, valeur]) => {
    if (cle !== 'env') return JSON.stringify(actuels?.[cle] ?? null) !== JSON.stringify(valeur ?? null);
    const env = actuels?.env ?? {};
    if (Object.keys(valeur ?? {}).sort().join('\n') !== Object.keys(env).sort().join('\n')) return true;
    return Object.entries(valeur ?? {}).some(([nom, attendu]) => {
      const actuel = env[nom];
      const brut = actuel && typeof actuel === 'object' ? actuel.value : actuel;
      return brut !== REDACTE && brut !== attendu;
    });
  });
}

/** Classe de travail d'après le modèle du paquet (« aumatly/code » → « code »). @param {unknown} model */
export function classeDuModele(model) {
  const match = /^aumatly\/(cerveau|code|rapide)$/.exec(String(model ?? ''));
  return match ? match[1] : null;
}

const mediane = (valeurs) => {
  if (!valeurs.length) return Number.POSITIVE_INFINITY;
  const tri = [...valeurs].sort((a, b) => a - b);
  const milieu = Math.floor(tri.length / 2);
  return tri.length % 2 ? tri[milieu] : (tri[milieu - 1] + tri[milieu]) / 2;
};

/**
 * Moteur de chaque classe d'après le banc d'essai : le meilleur taux de réussite sur les derniers essais, puis le plus
 * rapide. Ne comptent que les essais faits avec ce modèle et ce contexte, par un moteur disponible ici. Aucun moteur
 * n'a réussi : le moteur par défaut, le temps que le banc trouve mieux.
 * @param {{ essais: any[], disponibles: string[], modele: string, contexte: number, parDefaut?: string, fenetre?: number }} input
 */
export function choisirMoteurs({ essais, disponibles, modele, contexte, parDefaut = MOTEUR_PAR_DEFAUT, fenetre = 5 }) {
  const ordre = Object.keys(MOTEURS);
  const repli = disponibles.includes(parDefaut) ? parDefaut : disponibles[0] ?? parDefaut;
  /** @type {Record<string, string>} */
  const choix = {};
  /** @type {Record<string, string>} */
  const raisons = {};
  for (const classe of CLASSES) {
    const scores = [];
    for (const moteur of disponibles) {
      const derniers = essais
        .filter((e) => e.compte !== false && e.moteur === moteur && e.classe === classe && e.modele === modele && e.contexte === contexte)
        .sort((a, b) => String(b.fin).localeCompare(String(a.fin)))
        .slice(0, fenetre);
      if (!derniers.length) continue;
      const reussis = derniers.filter((e) => e.reussi);
      scores.push({ moteur, reussis: reussis.length, total: derniers.length, taux: reussis.length / derniers.length, duree: mediane(reussis.map((e) => Number(e.dureeSec))) });
    }
    scores.sort((a, b) => b.taux - a.taux || a.duree - b.duree
      || Number(b.moteur === parDefaut) - Number(a.moteur === parDefaut) || ordre.indexOf(a.moteur) - ordre.indexOf(b.moteur));
    const meilleur = scores[0];
    if (!meilleur || meilleur.taux === 0) {
      choix[classe] = repli;
      raisons[classe] = `aucun moteur n’a encore réussi ce banc : ${MOTEURS[repli]?.nom ?? repli} par défaut`;
      continue;
    }
    choix[classe] = meilleur.moteur;
    raisons[classe] = `${MOTEURS[meilleur.moteur].nom} : ${meilleur.reussis}/${meilleur.total} réussi${meilleur.reussis > 1 ? 's' : ''}, ${Math.round(meilleur.duree / 60)} min`;
  }
  return { choix, raisons };
}
