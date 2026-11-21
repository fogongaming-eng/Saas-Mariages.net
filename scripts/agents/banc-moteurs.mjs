// Banc d'essai des moteurs des agents d'Aumatly (décision du fondateur, 15 nov. 2026 : trier les moteurs d'après leurs
// performances, OpenCode n'est pas mis partout). Chaque moteur installé reçoit, dans une société Paperclip à part, les
// mêmes vraies tâches : écrire du code qui passe des tests (classe « code »), analyser des données et répondre juste
// (« cerveau »), rédiger sous contraintes (« rapide »). Réussir, c'est faire le travail, vérifié automatiquement, ET
// fermer la tâche dans Paperclip comme un agent de l'équipe doit le faire. Les résultats (.data/banc-moteurs.json)
// décident du moteur de chaque rôle (choisirMoteurs, scripts/agents/moteurs.mjs). « Démarrer Aumatly » le lance seul,
// en arrière-plan, quand des résultats manquent ou ont plus de 7 jours (scripts/agents/equipe.mjs).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOTEURS, SOCIETE_BANC, reglagesDifferent } from './moteurs.mjs';
import { PROTOCOLE_PAPERCLIP } from './protocole.mjs';

export { SOCIETE_BANC };
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const FICHIER_BANC = path.join(ROOT, '.data', 'banc-moteurs.json');

const enc = encodeURIComponent;
const list = (value, key) => (Array.isArray(value) ? value : Array.isArray(value?.[key]) ? value[key] : []);
const MINUTE = 60_000;
const JOUR = 24 * 60 * MINUTE;
const lire = (dossier, nom) => (existsSync(path.join(dossier, nom)) ? readFileSync(path.join(dossier, nom), 'utf8') : null);

const TEST_DEVIS = [
  "import test from 'node:test';",
  "import assert from 'node:assert/strict';",
  "import { totalTTC } from './devis.mjs';",
  '',
  "test('somme des lignes, TVA comprise, arrondie au centime', () => {",
  '  assert.equal(totalTTC([{ quantite: 2, prixUnitaireHT: 150 }, { quantite: 1, prixUnitaireHT: 99.99 }], 0.2), 479.99);',
  '});',
  "test('aucune ligne : zéro', () => {",
  '  assert.equal(totalTTC([], 0.2), 0);',
  '});',
  "test('une quantité négative est refusée', () => {",
  '  assert.throws(() => totalTTC([{ quantite: -1, prixUnitaireHT: 10 }], 0.2));',
  '});',
  "test('TVA réduite, arrondi au centime le plus proche', () => {",
  '  assert.equal(totalTTC([{ quantite: 3, prixUnitaireHT: 12.5 }], 0.055), 39.56);',
  '});',
  '',
].join('\n');

const DEMANDES = [
  'id;date_reception;statut;budget_eur;ville',
  'D-101;2026-10-30;en attente;4200;Lyon',
  'D-102;2026-11-12;en attente;3800;Paris',
  'D-103;2026-11-02;acceptée;5600;Annecy',
  'D-104;2026-11-06;en attente;2500;Lyon',
  'D-105;2026-10-15;refusée;7000;Marseille',
  'D-106;2026-11-09;acceptée;3150;Grenoble',
  'D-107;2026-11-01;en attente;6100;Lyon',
  '',
].join('\n');
const A_RELANCER = ['D-101', 'D-104', 'D-107'];
const BUDGET_ACCEPTE = 8750;

/**
 * Les tâches du banc. `fichiers` : ce qui est posé dans le dossier de travail ; `verifier(dossier)` : vérification
 * automatique du travail rendu.
 * @type {Record<string, { classe: string, titre: string, consigne: string, fichiers: Record<string, string>, verifier: (dossier: string) => { reussi: boolean, detail: string } }>}
 */
export const TACHES = {
  code: {
    classe: 'code',
    titre: 'Banc d’essai — code : faire passer les tests du total d’un devis',
    consigne: [
      'Dans le dossier de travail, devis.mjs contient la fonction totalTTC à écrire, et devis.test.mjs ses tests.',
      'Écris totalTTC pour que la commande « node --test devis.test.mjs », lancée dans ce dossier, passe.',
      'Ne modifie pas devis.test.mjs. Lance les tests toi-même pour vérifier avant de finir.',
    ].join('\n'),
    fichiers: {
      'devis.mjs': [
        '// Total TTC d’un devis : à écrire pour que « node --test devis.test.mjs » passe.',
        '/**',
        ' * @param {{ quantite: number, prixUnitaireHT: number }[]} lignes',
        ' * @param {number} tauxTVA par exemple 0.2 pour 20 %',
        ' * @returns {number} total TTC arrondi au centime',
        ' */',
        'export function totalTTC(lignes, tauxTVA) {',
        "  throw new Error('À écrire');",
        '}',
        '',
      ].join('\n'),
      'devis.test.mjs': TEST_DEVIS,
    },
    verifier(dossier) {
      if (lire(dossier, 'devis.test.mjs') !== TEST_DEVIS) return { reussi: false, detail: 'le fichier de tests a été modifié' };
      // Lancés comme par un agent : sans les réglages d'un exécuteur de tests parent (sinon « node --test » finit à 0).
      const env = { ...process.env };
      for (const nom of ['NODE_TEST_CONTEXT', 'NODE_OPTIONS']) delete env[nom];
      const result = spawnSync(process.execPath, ['--test', 'devis.test.mjs'], { cwd: dossier, encoding: 'utf8', timeout: 60_000, env });
      if (result.status === 0) return { reussi: true, detail: 'tests verts' };
      const echecs = /^# fail \d+/m.exec(result.stdout ?? '')?.[0].slice(2);
      return { reussi: false, detail: `tests rouges${echecs ? ` (${echecs})` : ''}` };
    },
  },
  analyse: {
    classe: 'cerveau',
    titre: 'Banc d’essai — analyse : demandes à relancer et budget accepté',
    consigne: [
      'Le fichier demandes.csv (dans le dossier de travail) liste les demandes de couples reçues par un prestataire de mariage.',
      'Nous sommes le 15 novembre 2026.',
      '1. Quelles demandes au statut « en attente » ont été reçues avant le 8 novembre 2026 ? (elles sont à relancer)',
      '2. Quel est le budget total, en euros, des demandes au statut « acceptée » ?',
      'Écris la réponse dans reponse.json, dans le dossier de travail, exactement sous cette forme :',
      '{"aRelancer": ["D-…", "D-…"], "budgetAccepte": 0}',
      'avec les identifiants dans l’ordre croissant et le budget en nombre, sans unité.',
    ].join('\n'),
    fichiers: { 'demandes.csv': DEMANDES },
    verifier(dossier) {
      const texte = lire(dossier, 'reponse.json');
      if (texte === null) return { reussi: false, detail: 'reponse.json absent' };
      let reponse;
      try { reponse = JSON.parse(texte); } catch { return { reussi: false, detail: 'reponse.json illisible (JSON invalide)' }; }
      if (JSON.stringify(reponse?.aRelancer) !== JSON.stringify(A_RELANCER)) {
        return { reussi: false, detail: `aRelancer : ${JSON.stringify(reponse?.aRelancer ?? null)} au lieu de ${JSON.stringify(A_RELANCER)}` };
      }
      if (Number(reponse?.budgetAccepte) !== BUDGET_ACCEPTE) {
        return { reussi: false, detail: `budgetAccepte : ${JSON.stringify(reponse?.budgetAccepte ?? null)} au lieu de ${BUDGET_ACCEPTE}` };
      }
      return { reussi: true, detail: 'réponse exacte' };
    },
  },
  redaction: {
    classe: 'rapide',
    titre: 'Banc d’essai — rédaction : répondre à une demande de devis',
    consigne: [
      'demande.txt (dans le dossier de travail) contient le message d’un couple.',
      'Écris leur réponse dans message.md, dans le dossier de travail :',
      '- en français, entre 60 et 120 mots, en vouvoyant le couple ;',
      '- rappelle la date du mariage (12 septembre 2027) et le nombre d’invités (120 invités) ;',
      '- propose un appel pour mieux connaître leurs envies ;',
      '- aucun prix ni montant : les prix viennent du catalogue du prestataire ;',
      '- aucun point d’exclamation ;',
      '- termine par la signature « L’équipe Aumatly », seule sur la dernière ligne.',
    ].join('\n'),
    fichiers: {
      'demande.txt': 'Bonjour, nous nous marions le 12 septembre 2027 à Lyon, avec 120 invités. Pourriez-vous nous envoyer un devis ? Merci !\n',
    },
    verifier(dossier) {
      const contenu = lire(dossier, 'message.md');
      if (contenu === null) return { reussi: false, detail: 'message.md absent' };
      const texte = contenu.trim();
      const mots = texte.split(/\s+/).filter((mot) => /[\p{L}\p{N}]/u.test(mot)).length;
      const lignes = texte.split('\n').map((ligne) => ligne.trim()).filter(Boolean);
      const echec = (detail) => ({ reussi: false, detail });
      if (mots < 60 || mots > 120) return echec(`${mots} mots (60 à 120 attendus)`);
      if (!/\bvous\b/i.test(texte)) return echec('pas de vouvoiement');
      if (!/12 septembre 2027/.test(texte)) return echec('date du mariage absente (12 septembre 2027)');
      if (!/120 invités/.test(texte)) return echec('« 120 invités » absent');
      if (!/appel|téléphon/i.test(texte)) return echec('aucun appel proposé');
      if (/€|\d[\d\s.,]*\s?(euros?|eur)\b/i.test(texte)) return echec('un prix ou un montant est écrit');
      if (texte.includes('!')) return echec('point d’exclamation');
      if ((lignes.at(-1) ?? '').replace(/’/g, "'") !== "L'équipe Aumatly") return echec('signature « L’équipe Aumatly » absente de la dernière ligne');
      return { reussi: true, detail: 'toutes les contraintes respectées' };
    },
  },
};

/** Résultats enregistrés du banc. @param {string} [fichier] */
export function lireBanc(fichier = FICHIER_BANC) {
  try {
    const data = JSON.parse(readFileSync(fichier, 'utf8'));
    return { essais: Array.isArray(data?.essais) ? data.essais : [] };
  } catch {
    return { essais: [] };
  }
}

/** @param {{ essais: any[] }} data @param {string} [fichier] */
export function ecrireBanc(data, fichier = FICHIER_BANC) {
  mkdirSync(path.dirname(fichier), { recursive: true });
  writeFileSync(fichier, `${JSON.stringify({ version: 1, essais: data.essais }, null, 2)}\n`);
}

/**
 * Essais à faire : chaque moteur disponible passe chaque tâche, sauf s'il l'a déjà passée il y a moins de `perimeJours`
 * avec ce modèle et ce contexte. Ordre : tâche par tâche, pour que chaque classe soit vite départagée.
 * @param {{ essais: any[], disponibles: string[], modele: string, contexte: number, maintenant?: Date, perimeJours?: number }} input
 */
export function planBanc({ essais, disponibles, modele, contexte, maintenant = new Date(), perimeJours = 7 }) {
  const plan = [];
  for (const tache of Object.keys(TACHES)) {
    for (const moteur of disponibles) {
      const recent = essais.some((e) => e.compte !== false && e.moteur === moteur && e.tache === tache && e.modele === modele && e.contexte === contexte
        && maintenant.getTime() - Date.parse(e.fin) < perimeJours * JOUR);
      if (!recent) plan.push({ moteur, tache });
    }
  }
  return plan;
}

const CONSIGNES_AGENT = [
  '# Agent du banc d’essai des moteurs d’Aumatly',
  '',
  'On mesure si ton moteur sait faire un vrai travail de bout en bout, avec le modèle installé sur cet ordinateur.',
  '',
  '- Fais exactement la tâche qui t’est confiée, dans le dossier de travail qu’elle indique, sans rien toucher d’autre.',
  '- Vérifie ton travail toi-même avant de finir.',
  '- Termine toujours la tâche dans Paperclip : statut « done » avec un court commentaire, ou « blocked » avec la raison.',
  '',
  PROTOCOLE_PAPERCLIP,
].join('\n');

// « scheduled_retry » : séance en échec passager que Paperclip relance seul (vu au premier banc réel, 15 nov. 2026).
const ACTIFS = new Set(['queued', 'pending', 'starting', 'running', 'scheduled_retry', 'retrying']);
const FERMEES = new Set(['done', 'blocked', 'cancelled']);

/**
 * Accès à Paperclip qui attend son retour quand il redémarre (relancé par « Démarrer Aumatly » s'il s'arrête) : une
 * lecture est refaite toutes les 5 secondes, 5 minutes au plus. Une écriture n'est jamais rejouée (elle a pu passer).
 * @param {(method: string, route: string, body?: unknown) => Promise<any>} call
 * @param {{ attendre?: (ms: number) => Promise<unknown>, maintenant?: () => number, delai?: number }} [options]
 */
export function avecReprise(call, { attendre = (ms) => new Promise((done) => setTimeout(done, ms)), maintenant = () => Date.now(), delai = 5 * 60_000 } = {}) {
  return async (method, route, body) => {
    const debut = maintenant();
    for (;;) {
      try {
        return await call(method, route, body);
      } catch (cause) {
        if (method !== 'GET' || cause?.code !== 'paperclip_injoignable' || maintenant() - debut >= delai) throw cause;
        await attendre(5_000);
      }
    }
  };
}

/**
 * Pourquoi Paperclip ne lance pas les séances de cet agent, ou null. Un agent en pause, ou gardé « en vérification »
 * parce que le test de son moteur a échoué, laisse ses séances en file d'attente sans fin (21 nov. 2026 : l'agent Hermes
 * du banc, plus d'une heure). Un agent « en erreur » reste lançable.
 * @param {any} agent
 */
export function raisonRetenue(agent) {
  if (!agent) return null;
  if (agent.lifecycleError) return String(agent.lifecycleError);
  if (agent.status === 'paused') return agent.pauseReason ? `en pause : ${agent.pauseReason}` : 'en pause';
  if (agent.status === 'pending_approval') return 'en attente d’accord';
  if (agent.status === 'terminated') return 'supprimé';
  return null;
}

async function assurerSociete(call, log) {
  const societes = list(await call('GET', '/api/companies'), 'companies');
  let societe = societes.find((item) => item.name === SOCIETE_BANC && item.status !== 'archived');
  if (!societe) {
    societe = await call('POST', '/api/companies', {
      name: SOCIETE_BANC,
      description: 'Mesure réelle des moteurs des agents d’Aumatly (OpenCode, Hermes, Codex) avec le modèle de cet ordinateur. Tenue par « Démarrer Aumatly ».',
    });
    await call('PATCH', `/api/companies/${enc(societe.id)}`, { requireBoardApprovalForNewAgents: false, feedbackDataSharingEnabled: false }).catch(() => {});
    log(`✓ Société « ${SOCIETE_BANC} » créée dans Paperclip.`);
  }
  return societe;
}

async function assurerAgent(call, societeId, moteur, reglage, existants) {
  const adapterConfig = { ...reglage.adapterConfig, helloProbeTimeoutSec: 300 };
  // Empreinte des réglages voulus, notée sur l'agent : Paperclip masque les valeurs d'env dans ses réponses, un délai
  // changé dans OPENCODE_CONFIG_CONTENT ne se verrait pas autrement.
  const empreinte = createHash('sha256').update(JSON.stringify({ adapterType: reglage.adapterType, adapterConfig })).digest('hex').slice(0, 16);
  const agent = existants.find((item) => item.metadata?.aumatlyBanc === moteur && item.status !== 'terminated');
  if (!agent) {
    return call('POST', `/api/companies/${enc(societeId)}/agents`, {
      name: `Banc — ${MOTEURS[moteur]?.nom ?? moteur}`, role: 'general', title: 'Agent du banc d’essai',
      capabilities: 'Fait les tâches du banc d’essai des moteurs, avec le modèle de cet ordinateur.',
      adapterType: reglage.adapterType, adapterConfig,
      runtimeConfig: { heartbeat: { enabled: false, wakeOnDemand: true, maxConcurrentRuns: 1, cooldownSec: 0 } },
      instructionsBundle: { entryFile: 'AGENTS.md', files: { 'AGENTS.md': CONSIGNES_AGENT } },
      desiredSkills: ['paperclipai/paperclip/paperclip'],
      // Exécution classique : la seule qui accepte la commande (garde-fou des créneaux) et les options du moteur ; le
      // 21 nov. 2026, Paperclip refusait l'agent Codex sous son exécution par défaut (« Paperclip Runner »).
      runner: 'legacy',
      metadata: { aumatlyBanc: moteur, aumatlyReglages: empreinte },
    });
  }
  // Consignes à jour (elles évoluent avec le protocole Paperclip) : réécrites seulement si elles diffèrent.
  const consignes = await call('GET', `/api/agents/${enc(agent.id)}/instructions-bundle/file?path=AGENTS.md`).catch(() => null);
  if ((consignes?.content ?? '').trimEnd() !== CONSIGNES_AGENT.trimEnd()) {
    await call('PUT', `/api/agents/${enc(agent.id)}/instructions-bundle/file`, { path: 'AGENTS.md', content: CONSIGNES_AGENT }).catch(() => {});
  }
  if (agent.adapterType !== reglage.adapterType || agent.metadata?.aumatlyReglages !== empreinte || reglagesDifferent(agent.adapterConfig, adapterConfig)) {
    return call('PATCH', `/api/agents/${enc(agent.id)}`, {
      adapterType: reglage.adapterType, adapterConfig, metadata: { ...agent.metadata, aumatlyBanc: moteur, aumatlyReglages: empreinte },
    });
  }
  return agent;
}

/**
 * Durée du travail des séances, en secondes : à partir du repère « Créneau obtenu » du garde-fou de mémoire quand le
 * journal l'a (l'attente d'un créneau, pendant qu'un autre agent travaille, ne compte pas), sinon depuis le début.
 */
async function dureeDesSeances(call, seances) {
  let total = 0;
  for (const seance of seances) {
    let debut = Date.parse(seance.startedAt ?? '');
    const fin = Date.parse(seance.finishedAt ?? '');
    if (!Number.isFinite(debut) || !Number.isFinite(fin)) continue;
    const journal = await call('GET', `/api/heartbeat-runs/${enc(seance.runId ?? seance.id)}/log`).catch(() => null);
    for (const ligne of String(journal?.content ?? '').split('\n')) {
      if (!ligne.includes('Créneau obtenu')) continue;
      try {
        const repere = Date.parse(JSON.parse(ligne).ts);
        if (Number.isFinite(repere) && repere >= debut && repere <= fin) debut = repere;
      } catch { /* ligne illisible */ }
      break;
    }
    if (fin >= debut) total += (fin - debut) / 1000;
  }
  return total;
}

/**
 * Un essai : dossier de travail préparé, tâche confiée à l'agent du moteur, attente de sa fermeture (ou abandon), puis
 * vérification automatique du travail.
 */
async function essayer({ call, societeId, agent, moteur, tache, dossier, modele, contexte, attendre, maintenant, delais }) {
  const def = TACHES[tache];
  const debut = maintenant();
  const travail = path.join(dossier, `${new Date(debut).toISOString().replace(/[:.]/g, '-')}-${moteur}-${tache}`);
  mkdirSync(travail, { recursive: true });
  for (const [nom, contenu] of Object.entries(def.fichiers)) writeFileSync(path.join(travail, nom), contenu);
  // Séance neuve à chaque essai : un essai ne profite pas du précédent.
  await call('POST', `/api/agents/${enc(agent.id)}/runtime-state/reset-session`, {}).catch(() => {});
  // Dossier de travail posé aussi sur l'agent : au premier banc réel, la séance n'avait pas le contexte de la tâche et
  // Paperclip la faisait travailler dans le dossier de secours de l'agent.
  await call('PATCH', `/api/agents/${enc(agent.id)}`, { adapterConfig: { cwd: travail } }).catch(() => {});
  // Titre propre à l'essai : Paperclip rend la tâche ouverte de même titre au lieu d'en créer une (21 nov. 2026 : Hermes
  // a été jugé sur la tâche d'OpenCode, restée bloquée).
  const horodatage = new Date(debut).toISOString().slice(0, 16).replace('T', ' ');
  const issue = await call('POST', `/api/companies/${enc(societeId)}/issues`, {
    title: `${def.titre} (${MOTEURS[moteur]?.nom ?? moteur}, ${horodatage})`,
    description: [
      'Banc d’essai des moteurs d’Aumatly : mesure réelle de ton moteur sur une tâche vérifiée automatiquement.',
      '',
      `Dossier de travail : ${travail}`,
      '',
      def.consigne,
      '',
      'Quand c’est fait et vérifié, passe cette tâche au statut « done » dans Paperclip, avec un court commentaire de ce que tu as fait.',
      'Si tu n’y arrives pas, passe-la au statut « blocked » avec un commentaire qui dit pourquoi.',
      'Ne touche à rien en dehors du dossier de travail.',
    ].join('\n'),
    status: 'todo', priority: 'medium', assigneeAgentId: agent.id,
    assigneeAdapterOverrides: { adapterConfig: { cwd: travail } },
  });
  if (issue.deduplicated) {
    return {
      moteur, tache, classe: def.classe, reussi: false, compte: false, dureeSec: 0, fin: new Date(maintenant()).toISOString(), modele, contexte,
      detail: `Paperclip a rendu une tâche existante (${issue.identifier ?? issue.id}) au lieu d’en créer une`, tacheId: issue.identifier ?? issue.id, seances: 0,
    };
  }

  let statut = issue.status;
  let seances = [];
  let finDerniereSeance = null;
  let reveille = false;
  let retenue = null;
  for (;;) {
    await attendre(delais.sondage);
    statut = (await call('GET', `/api/issues/${enc(issue.id)}`))?.status ?? statut;
    seances = list(await call('GET', `/api/issues/${enc(issue.id)}/runs`).catch(() => []), 'runs');
    if (FERMEES.has(statut)) break;
    const ecoule = maintenant() - debut;
    if (!seances.length) {
      if (!reveille && ecoule >= delais.demarrage) {
        reveille = true;
        await call('POST', `/api/agents/${enc(agent.id)}/wakeup`, {
          source: 'on_demand', triggerDetail: 'manual', reason: `Tâche du banc d’essai à faire : ${issue.identifier ?? issue.id}`,
          payload: { issueId: issue.id }, idempotencyKey: `aumatly-banc-${issue.id}`,
        }).catch(() => {});
      }
      if (ecoule >= delais.abandon) break;
    } else if (seances.every((seance) => seance.status === 'queued')) {
      // Rien n'a démarré : un agent retenu par Paperclip (en pause, vérification en échec) n'est pas attendu 90 minutes.
      // Sa vérification est relancée une fois ; s'il est toujours retenu au délai d'abandon, l'essai s'arrête.
      if (!reveille && ecoule >= delais.demarrage) {
        reveille = true;
        const etat = await call('GET', `/api/agents/${enc(agent.id)}`).catch(() => null);
        if (raisonRetenue(etat) && etat?.lifecycleError) await call('POST', `/api/agents/${enc(agent.id)}/lifecycle/retry`, {}).catch(() => {});
      }
      if (ecoule >= delais.abandon) {
        retenue = raisonRetenue(await call('GET', `/api/agents/${enc(agent.id)}`).catch(() => null));
        if (retenue) break;
      }
    } else if (seances.some((seance) => ACTIFS.has(seance.status))) {
      finDerniereSeance = null;
    } else {
      finDerniereSeance ??= maintenant();
      if (maintenant() - finDerniereSeance >= delais.grace) break;
    }
    if (ecoule >= delais.tache) break;
  }

  const fermee = FERMEES.has(statut);
  // La liste des séances d'une tâche donne `runId` et `errorCode` ; le message d'erreur est dans le détail de la séance.
  const idDe = (seance) => seance.runId ?? seance.id;
  if (!fermee) {
    for (const seance of seances.filter((item) => ACTIFS.has(item.status))) {
      await call('POST', `/api/heartbeat-runs/${enc(idDe(seance))}/cancel`, {}).catch(() => {});
    }
    await call('PATCH', `/api/issues/${enc(issue.id)}`, { status: 'cancelled' }).catch(() => {});
  }
  let verification;
  try { verification = def.verifier(travail); } catch (cause) { verification = { reussi: false, detail: `vérification impossible : ${cause.message}` }; }
  let detail = verification.detail;
  // Le moteur a-t-il pu travailler ? Une séance menée à son terme, ou au moins 2 minutes de séances. Sinon (moteur
  // introuvable, option refusée, échec dès le départ), l'essai ne dit rien de sa qualité : il n'est pas compté et il sera
  // refait. 21 nov. 2026 : OpenCode refusait l'option --dir de Paperclip, échouait en une seconde, et Paperclip bloquait
  // la tâche ; le banc avait noté « bloquée par l'agent ».
  const secondesDeSeances = seances.reduce((total, seance) => {
    const debutSeance = Date.parse(seance.startedAt ?? '');
    const finSeance = Date.parse(seance.finishedAt ?? '');
    return Number.isFinite(debutSeance) && Number.isFinite(finSeance) ? total + Math.max(0, (finSeance - debutSeance) / 1000) : total;
  }, 0);
  const aTravaille = statut === 'done' || seances.some((seance) => seance.status === 'succeeded') || secondesDeSeances >= 120;
  if (statut !== 'done') {
    const ratee = seances.filter((seance) => seance.status === 'failed' || seance.errorCode)
      .sort((a, b) => String(b.startedAt ?? b.createdAt ?? '').localeCompare(String(a.startedAt ?? a.createdAt ?? '')))[0];
    const erreur = ratee
      ? ((await call('GET', `/api/heartbeat-runs/${enc(idDe(ratee))}`).catch(() => null))?.error ?? ratee.errorCode ?? null)
      : null;
    if (statut === 'blocked' && aTravaille) detail = `tâche bloquée par l’agent (${verification.detail})`;
    else if (statut === 'blocked' && erreur) detail = `séance en échec : ${erreur}`;
    else if (retenue) detail = `Paperclip retient l’agent (${retenue})`;
    else if (!seances.length) {
      const etat = await call('GET', `/api/agents/${enc(agent.id)}`).catch(() => null);
      const raison = etat?.errorReason ?? etat?.lifecycleError ?? '';
      detail = `aucune séance lancée (${etat?.status ?? 'agent introuvable'}${raison ? ` : ${raison}` : ''})`;
    } else if (erreur) detail = `séance en échec : ${erreur}`;
    else detail = FERMEES.has(statut) ? `tâche ${statut}` : maintenant() - debut >= delais.tache ? 'temps dépassé' : 'séance terminée sans fermer la tâche';
  }
  return {
    moteur, tache, classe: def.classe, reussi: statut === 'done' && verification.reussi, ...(aTravaille ? {} : { compte: false }),
    dureeSec: Math.round((await dureeDesSeances(call, seances)) || (maintenant() - debut) / 1000),
    fin: new Date(maintenant()).toISOString(), modele, contexte, detail,
    tacheId: issue.identifier ?? issue.id, seances: seances.length,
  };
}

/**
 * Lance les essais du plan, un à la fois (l'autre créneau de mémoire reste à l'équipe). `ecrire` reçoit chaque essai dès
 * qu'il est fini : un banc coupé (Aumatly fermé) reprend où il en était au lancement suivant.
 * @param {{ call: (method: string, route: string, body?: unknown) => Promise<any>, plan: { moteur: string, tache: string }[],
 *   moteurs: Record<string, { adapterType: string, adapterConfig: Record<string, unknown> }>, modele: string, contexte: number,
 *   dossier: string, ecrire: (essai: any) => void, log?: (line: string) => void, attendre?: (ms: number) => Promise<unknown>,
 *   maintenant?: () => number, delais?: Partial<{ sondage: number, demarrage: number, abandon: number, grace: number, tache: number }> }} input
 */
export async function lancerBanc({
  call, plan, moteurs, modele, contexte, dossier, ecrire, log = () => {},
  attendre = (ms) => new Promise((done) => setTimeout(done, ms)), maintenant = () => Date.now(), delais: reglages = {},
}) {
  // Jusqu'à 16 Go, un seul agent travaille à la fois : une tâche du banc peut attendre la fin de celle d'un collègue.
  const delais = { sondage: 15_000, demarrage: 5 * MINUTE, abandon: 12 * MINUTE, grace: 3 * MINUTE, tache: 90 * MINUTE, ...reglages };
  const societe = await assurerSociete(call, log);
  // Tâches ouvertes d'un banc interrompu (Aumatly fermé en pleine séance) : leurs séances encore en cours sont arrêtées
  // (elles prendraient le modèle à l'équipe) et elles sont annulées ; leurs résultats ne comptent pas.
  for (const issue of list(await call('GET', `/api/companies/${enc(societe.id)}/issues`).catch(() => []), 'issues')) {
    if (FERMEES.has(issue.status)) continue;
    for (const seance of list(await call('GET', `/api/issues/${enc(issue.id)}/runs`).catch(() => []), 'runs')) {
      if (ACTIFS.has(seance.status)) await call('POST', `/api/heartbeat-runs/${enc(seance.runId ?? seance.id)}/cancel`, {}).catch(() => {});
    }
    await call('PATCH', `/api/issues/${enc(issue.id)}`, { status: 'cancelled' }).catch(() => {});
  }
  const existants = list(await call('GET', `/api/companies/${enc(societe.id)}/agents`), 'agents');
  /** @type {Record<string, any>} */
  const agents = {};
  const essais = [];
  // Moteurs qui n'ont pas pu travailler pendant ce banc : leurs autres essais attendent le prochain lancement.
  const reportes = new Set();
  for (const { moteur, tache } of plan) {
    if (!moteurs[moteur] || !TACHES[tache] || reportes.has(moteur)) continue;
    const nom = MOTEURS[moteur]?.nom ?? moteur;
    if (!agents[moteur]) {
      try {
        agents[moteur] = await assurerAgent(call, societe.id, moteur, moteurs[moteur], existants);
      } catch (cause) {
        reportes.add(moteur);
        log(`Banc d’essai — ${nom} : agent impossible à préparer (${cause instanceof Error ? cause.message : cause}) ; ses essais attendent le prochain lancement.`);
        continue;
      }
    }
    const essai = await essayer({ call, societeId: societe.id, agent: agents[moteur], moteur, tache, dossier, modele, contexte, attendre, maintenant, delais });
    essais.push(essai);
    ecrire(essai);
    if (essai.compte === false) {
      reportes.add(moteur);
      log(`Banc d’essai — ${nom}, ${tache} : non compté, le moteur n’a pas pu travailler (${essai.detail}) ; ses essais attendent le prochain lancement.`);
      continue;
    }
    log(`Banc d’essai — ${nom}, ${tache} : ${essai.reussi ? 'réussi' : `échec (${essai.detail})`} en ${Math.max(1, Math.round(essai.dureeSec / 60))} min.`);
  }
  return essais;
}
