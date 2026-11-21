/**
 * Banc d'essai des moteurs : chaque moteur reçoit, dans une société Paperclip à part, de vraies tâches vérifiables
 * (code, analyse, rédaction). Réussir, c'est faire le travail ET fermer la tâche dans Paperclip. Les vérifications
 * tournent pour de vrai (tests Node, lecture des fichiers) ; Paperclip est ici une API en mémoire dont les « agents »
 * se comportent comme on le demande.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SOCIETE_BANC, TACHES, avecReprise, lancerBanc, planBanc } from '../scripts/agents/banc-moteurs.mjs';
import { configMoteur } from '../scripts/agents/moteurs.mjs';
import { PROTOCOLE_PAPERCLIP } from '../scripts/agents/protocole.mjs';

const MODELE = 'aumatly-local:latest';
const SOLUTIONS: Record<string, Record<string, string>> = {
  code: {
    'devis.mjs': [
      'export function totalTTC(lignes, tauxTVA) {',
      '  let ht = 0;',
      '  for (const { quantite, prixUnitaireHT } of lignes) {',
      '    if (quantite < 0) throw new Error("quantité négative");',
      '    ht += quantite * prixUnitaireHT;',
      '  }',
      '  return Math.round(ht * (1 + tauxTVA) * 100) / 100;',
      '}',
      '',
    ].join('\n'),
  },
  analyse: { 'reponse.json': '{"aRelancer": ["D-101", "D-104", "D-107"], "budgetAccepte": 8750}\n' },
  redaction: {
    'message.md': [
      'Bonjour,',
      '',
      'Merci pour votre demande pour votre mariage du 12 septembre 2027 à Lyon, avec 120 invités. Nous serions ravis de vous',
      'accompagner pour cette belle journée. Pour vous proposer une prestation qui vous ressemble, nous aimerions mieux connaître',
      'vos envies : le style de la réception, le déroulé de la journée et vos priorités. Seriez-vous disponibles pour un appel',
      'cette semaine ? Indiquez-nous le créneau qui vous convient le mieux, et nous vous enverrons ensuite un devis détaillé,',
      'établi selon notre catalogue.',
      '',
      'Au plaisir d’échanger avec vous,',
      '',
      'L’équipe Aumatly',
      '',
    ].join('\n'),
  },
};

function dossierAvec(tache: string, fichiers: Record<string, string> = {}) {
  const dossier = mkdtempSync(join(tmpdir(), `banc-${tache}-`));
  for (const [nom, contenu] of Object.entries({ ...TACHES[tache]!.fichiers, ...fichiers })) writeFileSync(join(dossier, nom), contenu);
  return dossier;
}

test('code : réussi seulement si les vrais tests passent sans que le fichier de tests ait été touché', () => {
  assert.deepEqual(TACHES.code!.verifier(dossierAvec('code', SOLUTIONS.code)), { reussi: true, detail: 'tests verts' });
  assert.match(TACHES.code!.verifier(dossierAvec('code')).detail, /tests rouges/);
  const triche = dossierAvec('code', { ...SOLUTIONS.code, 'devis.test.mjs': 'import test from "node:test"; test("ok", () => {});\n' });
  assert.deepEqual(TACHES.code!.verifier(triche), { reussi: false, detail: 'le fichier de tests a été modifié' });
});

test('analyse : la réponse doit être exacte, au bon format', () => {
  assert.equal(TACHES.analyse!.verifier(dossierAvec('analyse', SOLUTIONS.analyse)).reussi, true);
  const faux = TACHES.analyse!.verifier(dossierAvec('analyse', { 'reponse.json': '{"aRelancer": ["D-101", "D-107"], "budgetAccepte": 8750}' }));
  assert.equal(faux.reussi, false);
  assert.match(faux.detail, /aRelancer/);
  assert.match(TACHES.analyse!.verifier(dossierAvec('analyse')).detail, /reponse\.json absent/);
});

test('rédaction : longueur, vouvoiement, date, invités, appel, aucun prix, aucun point d’exclamation, signature', () => {
  assert.equal(TACHES.redaction!.verifier(dossierAvec('redaction', SOLUTIONS.redaction)).reussi, true);
  const avec = (remplace: [string, string]) => TACHES.redaction!.verifier(dossierAvec('redaction', {
    'message.md': SOLUTIONS.redaction!['message.md']!.replace(...remplace),
  }));
  assert.match(avec(['belle journée.', 'belle journée !']).detail, /point d’exclamation/);
  assert.match(avec(['devis détaillé', 'devis de 1 500 €']).detail, /prix/);
  assert.match(avec(['120 invités', 'cent personnes']).detail, /120 invités/);
  assert.match(avec(['L’équipe Aumatly', 'Cordialement']).detail, /signature/);
  const court = TACHES.redaction!.verifier(dossierAvec('redaction', { 'message.md': 'Bonjour, merci.\n\nL’équipe Aumatly\n' }));
  assert.match(court.detail, /mots/);
});

const essai = (moteur: string, tache: string, fin: string, extra = {}) => ({
  moteur, tache, classe: TACHES[tache]!.classe, reussi: true, dureeSec: 60, fin, modele: MODELE, contexte: 65536, detail: '', ...extra,
});

test('plan : chaque moteur passe chaque tâche, sauf un essai de moins de 7 jours avec ce modèle et ce contexte', () => {
  const maintenant = new Date('2026-11-15T18:00:00.000Z');
  assert.deepEqual(planBanc({ essais: [], disponibles: ['opencode', 'hermes'], modele: MODELE, contexte: 65536, maintenant }), [
    { moteur: 'opencode', tache: 'code' }, { moteur: 'hermes', tache: 'code' },
    { moteur: 'opencode', tache: 'analyse' }, { moteur: 'hermes', tache: 'analyse' },
    { moteur: 'opencode', tache: 'redaction' }, { moteur: 'hermes', tache: 'redaction' },
  ]);
  const essais = [
    essai('opencode', 'code', '2026-11-14T10:00:00.000Z'),
    essai('opencode', 'analyse', '2026-11-01T10:00:00.000Z'),
    essai('opencode', 'redaction', '2026-11-15T10:00:00.000Z', { modele: 'qwen3:14b' }),
  ];
  assert.deepEqual(planBanc({ essais, disponibles: ['opencode'], modele: MODELE, contexte: 65536, maintenant }), [
    { moteur: 'opencode', tache: 'analyse' }, { moteur: 'opencode', tache: 'redaction' },
  ]);
});

type Issue = { id: string; identifier: string; companyId: string; status: string; assigneeAgentId: string; assigneeAdapterOverrides?: { adapterConfig?: { cwd?: string } } };
// Comme la liste des séances d'une tâche dans Paperclip : `runId` et `errorCode`, le message dans le détail de la séance.
type Run = { runId: string; status: string; startedAt: string; finishedAt: string | null; errorCode: string | null };

/**
 * Paperclip en mémoire ; chaque moteur se comporte selon `comportements` quand une tâche lui est confiée : « bon » fait
 * le travail et ferme la tâche, « oublie » fait le travail sans la fermer, « faux » se trompe et la ferme, « casse » ne
 * démarre jamais (moteur introuvable), « plante » échoue dès le début de sa séance, « reessaie » échoue puis réussit
 * quand Paperclip relance la séance 5 minutes plus tard, « bloque » travaille puis bloque lui-même sa tâche, « refuse » :
 * Paperclip refuse de créer son agent, « retenu » : Paperclip garde l'agent en vérification (test de son moteur en échec),
 * ses séances restent en file d'attente. Comme le vrai Paperclip : une tâche dont le titre est celui d'une tâche ouverte
 * de moins de 48 h est dédoublonnée (la tâche existante est rendue), et un agent Codex qui garde sa commande et ses
 * options n'est accepté qu'avec l'exécution classique (« runner: legacy »).
 */
function fauxPaperclip(comportements: Record<string, 'bon' | 'oublie' | 'faux' | 'casse' | 'plante' | 'reessaie' | 'bloque' | 'refuse' | 'retenu'>, horloge: { t: number }) {
  const societes: { id: string; name: string; status: string }[] = [];
  const agents: { id: string; companyId: string; name: string; status: string; adapterType: string; adapterConfig: Record<string, unknown>; metadata: Record<string, unknown> }[] = [];
  const issues: Issue[] = [];
  const runs: Record<string, Run[]> = {};
  const journaux: Record<string, string> = {};
  const ecritures: { method: string; route: string; body: any }[] = [];
  let n = 0;
  const travailler = (issue: Issue) => {
    const agent = agents.find((item) => item.id === issue.assigneeAgentId)!;
    const moteur = String(agent.metadata.aumatlyBanc);
    const tache = Object.keys(TACHES).find((cle) => String((issue as any).title).startsWith(TACHES[cle]!.titre))!;
    const cwd = issue.assigneeAdapterOverrides!.adapterConfig!.cwd!;
    const comportement = comportements[moteur];
    if (comportement === 'casse') return;
    if (comportement === 'retenu') {
      runs[issue.id] = [{ runId: `run-${++n}`, status: 'queued', startedAt: '', finishedAt: null, errorCode: null }];
      return;
    }
    const fichiers = comportement === 'faux' ? { 'reponse.json': '{"aRelancer": [], "budgetAccepte": 0}', 'message.md': 'Salut !', 'devis.mjs': 'export const totalTTC = () => 0;\n' } : SOLUTIONS[tache]!;
    for (const [nom, contenu] of Object.entries(fichiers)) writeFileSync(join(cwd, nom), contenu);
    const debut = new Date(horloge.t).toISOString();
    if (comportement === 'reessaie' && !(issue as any).relanceA) {
      (issue as any).relanceA = horloge.t + 5 * 60_000;
      runs[issue.id] = [
        { runId: `run-${++n}`, status: 'scheduled_retry', startedAt: '', finishedAt: null, errorCode: null },
        { runId: `run-${++n}`, status: 'failed', startedAt: debut, finishedAt: debut, errorCode: 'adapter_failed' },
      ];
      issue.status = 'in_progress';
      return;
    }
    if (comportement === 'plante') {
      runs[issue.id] = [{ runId: `run-${++n}`, status: 'failed', startedAt: debut, finishedAt: debut, errorCode: 'adapter_failed' }];
      issue.status = 'in_progress';
      return;
    }
    const runId = `run-${++n}`;
    runs[issue.id] = [{ runId, status: 'succeeded', startedAt: debut, finishedAt: new Date(horloge.t + 240_000).toISOString(), errorCode: null }];
    // 100 s d'attente du créneau (un autre agent travaillait) avant que le moteur ne démarre vraiment.
    journaux[runId] = [
      { ts: debut, stream: 'stdout', chunk: '[paperclip] No project or prior session workspace was available.\n' },
      { ts: new Date(horloge.t + 100_000).toISOString(), stream: 'stderr', chunk: '[aumatly] Créneau obtenu (1/1).\n' },
    ].map((ligne) => JSON.stringify(ligne)).join('\n');
    if (comportement === 'bloque') issue.status = 'blocked';
    else if (comportement !== 'oublie') issue.status = 'done';
    else issue.status = 'in_progress';
  };
  async function call(method: string, route: string, body?: any) {
    if (method !== 'GET') ecritures.push({ method, route, body });
    let m: RegExpExecArray | null;
    if (method === 'GET' && route === '/api/companies') return societes;
    if (method === 'POST' && route === '/api/companies') {
      const societe = { id: `societe-${++n}`, name: body.name, status: 'active' };
      societes.push(societe);
      return societe;
    }
    if (method === 'PATCH' && /^\/api\/companies\/[^/]+$/.test(route)) return {};
    if ((m = /^\/api\/companies\/([^/]+)\/agents$/.exec(route))) {
      if (method === 'GET') return agents.filter((agent) => agent.companyId === m![1]);
      if (comportements[String(body.metadata?.aumatlyBanc)] === 'refuse') {
        throw new Error(`Paperclip a refusé POST ${route} (422) : agent impossible à créer`);
      }
      const reglages = body.adapterConfig ?? {};
      if (body.adapterType === 'codex_local' && body.runner !== 'legacy' && (reglages.extraArgs || reglages.command)) {
        throw new Error(`Paperclip a refusé POST ${route} (422) : Paperclip Runner cannot honor these settings: extraArgs, command. Remove them or select Legacy runner in Advanced.`);
      }
      const casse = comportements[String(body.metadata?.aumatlyBanc)] === 'casse';
      const retenu = comportements[String(body.metadata?.aumatlyBanc)] === 'retenu';
      const agent = {
        id: `agent-${++n}`, companyId: m[1]!, name: body.name, status: casse ? 'error' : retenu ? 'paused' : 'idle', adapterType: body.adapterType,
        adapterConfig: body.adapterConfig, metadata: body.metadata, ...(casse ? { errorReason: 'hermes: command not found' } : {}),
        ...(retenu ? { lifecycleState: 'verifying', lifecycleError: 'Execution configuration check failed. The execution test did not pass. Open Configuration and run the agent test to inspect the failed checks.' } : {}),
      };
      agents.push(agent);
      return agent;
    }
    if ((m = /^\/api\/agents\/([^/]+)(\/.*)?$/.exec(route))) {
      const agent = agents.find((item) => item.id === m![1])!;
      if (method === 'GET' && !m[2]) return agent;
      if (method === 'PATCH') { Object.assign(agent, body); return agent; }
      return {};
    }
    if ((m = /^\/api\/companies\/([^/]+)\/issues$/.exec(route))) {
      if (method === 'GET') return issues.filter((issue) => issue.companyId === m![1]);
      const normal = (titre: unknown) => String(titre ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
      const ouverte = issues.find((item) => item.companyId === m![1] && !['done', 'cancelled'].includes(item.status) && normal((item as any).title) === normal(body.title));
      if (ouverte) return { ...ouverte, deduplicated: true, deduplicationReason: 'recent_open_title' };
      const issue = { id: `issue-${++n}`, identifier: `BANC-${n}`, companyId: m[1]!, ...body };
      issues.push(issue);
      return issue;
    }
    if ((m = /^\/api\/issues\/([^/]+)\/runs$/.exec(route))) return runs[m[1]!] ?? [];
    if ((m = /^\/api\/issues\/([^/]+)$/.exec(route))) {
      const issue = issues.find((item) => item.id === m![1])!;
      if (method === 'PATCH') { Object.assign(issue, body); return issue; }
      if (!runs[issue.id] && issue.status === 'todo') travailler(issue);
      else if ((issue as any).relanceA && horloge.t >= (issue as any).relanceA && issue.status === 'in_progress') {
        (issue as any).relanceA = Number.POSITIVE_INFINITY;
        const comportement = comportements[String(agents.find((item) => item.id === issue.assigneeAgentId)!.metadata.aumatlyBanc)];
        comportements[String(agents.find((item) => item.id === issue.assigneeAgentId)!.metadata.aumatlyBanc)] = 'bon';
        delete runs[issue.id];
        travailler(issue);
        comportements[String(agents.find((item) => item.id === issue.assigneeAgentId)!.metadata.aumatlyBanc)] = comportement!;
      }
      return issue;
    }
    if (/^\/api\/heartbeat-runs\/[^/]+\/cancel$/.test(route)) return {};
    if ((m = /^\/api\/heartbeat-runs\/([^/]+)\/log$/.exec(route))) return { runId: m[1], content: journaux[m[1]!] ?? '' };
    if ((m = /^\/api\/heartbeat-runs\/([^/]+)$/.exec(route))) return { id: m[1], status: 'failed', error: 'Model unavailable: aumatly-local:latest' };
    throw new Error(`route inconnue ${method} ${route}`);
  }
  return { call, societes, agents, issues, runs, ecritures };
}

test('banc complet : un agent par moteur dans une société à part, de vraies vérifications, un résultat par essai', async () => {
  const horloge = { t: Date.parse('2026-11-15T18:00:00.000Z') };
  const paperclip = fauxPaperclip({ opencode: 'bon', hermes: 'oublie', codex: 'faux' }, horloge);
  const dossier = mkdtempSync(join(tmpdir(), 'banc-'));
  const moteurs = Object.fromEntries(['opencode', 'hermes', 'codex'].map((id) => [id, configMoteur(id, {
    modele: MODELE, commande: `/b/${id}-equipe`, contexte: 65536, hermesHome: '/a/hermes',
  })]));
  // Une tâche ouverte d'un banc interrompu (Aumatly fermé en pleine séance) est annulée avant de recommencer.
  paperclip.societes.push({ id: 'ancienne', name: SOCIETE_BANC, status: 'active' });
  paperclip.issues.push({ id: 'vieille', identifier: 'BANC-0', companyId: 'ancienne', status: 'in_progress', assigneeAgentId: 'x' });
  paperclip.runs.vieille = [{ runId: 'seance-orpheline', status: 'running', startedAt: '2026-11-15T17:00:00.000Z', finishedAt: null, errorCode: null }];
  const sauvegardes: unknown[] = [];
  const plan = planBanc({ essais: [], disponibles: Object.keys(moteurs), modele: MODELE, contexte: 65536, maintenant: new Date(horloge.t) });
  const essais = await lancerBanc({
    call: paperclip.call, plan, moteurs, modele: MODELE, contexte: 65536, dossier,
    ecrire: (resultat: unknown) => sauvegardes.push(resultat),
    attendre: async (ms: number) => { horloge.t += ms; }, maintenant: () => horloge.t, log: () => {},
  });

  assert.equal(paperclip.societes.length, 1, 'la société du banc est réutilisée');
  assert.equal(paperclip.issues.find((issue) => issue.id === 'vieille')!.status, 'cancelled');
  assert.ok(paperclip.ecritures.some((e) => e.route === '/api/heartbeat-runs/seance-orpheline/cancel'), 'sa séance encore en cours est arrêtée');
  const creations = paperclip.ecritures.filter((e) => e.method === 'POST' && e.route.endsWith('/agents'));
  assert.ok(creations.every((e) => e.body.instructionsBundle.files['AGENTS.md'].includes(PROTOCOLE_PAPERCLIP)), 'même protocole Paperclip que l’équipe');
  // 21 nov. 2026 : Paperclip refusait l'agent Codex (« Paperclip Runner cannot honor these settings: extraArgs, command ») ;
  // le garde-fou des créneaux et le fournisseur local imposé demandent l'exécution classique, pour chaque moteur.
  assert.ok(creations.every((e) => e.body.runner === 'legacy'), 'exécution classique de Paperclip');
  assert.deepEqual(paperclip.agents.map((agent) => [agent.metadata.aumatlyBanc, agent.adapterType]), [
    ['opencode', 'opencode_local'], ['hermes', 'hermes_local'], ['codex', 'codex_local'],
  ]);
  const creees = paperclip.ecritures.filter((e) => e.method === 'POST' && e.route.endsWith('/issues'));
  assert.equal(creees.length, 9);
  assert.ok(creees.every((e) => e.body.assigneeAdapterOverrides.adapterConfig.cwd.startsWith(dossier)), 'chaque tâche dans son propre dossier');
  assert.ok(creees.every((e) => e.body.description.includes(e.body.assigneeAdapterOverrides.adapterConfig.cwd)));
  // Premier banc réel : la séance n'avait pas le contexte de la tâche et travaillait dans le dossier de secours de
  // l'agent. Le dossier de travail est donc aussi posé sur l'agent, juste avant chaque tâche.
  for (const [index, ecriture] of paperclip.ecritures.entries()) {
    if (ecriture.method !== 'POST' || !ecriture.route.endsWith('/issues')) continue;
    const avant = paperclip.ecritures.slice(0, index).reverse().find((e) => e.method === 'PATCH' && e.route === `/api/agents/${ecriture.body.assigneeAgentId}`);
    assert.equal(avant?.body.adapterConfig.cwd, ecriture.body.assigneeAdapterOverrides.adapterConfig.cwd);
  }

  const resume = Object.fromEntries(essais.map((e: any) => [`${e.moteur}/${e.tache}`, e.reussi]));
  assert.deepEqual(resume, {
    'opencode/code': true, 'hermes/code': false, 'codex/code': false,
    'opencode/analyse': true, 'hermes/analyse': false, 'codex/analyse': false,
    'opencode/redaction': true, 'hermes/redaction': false, 'codex/redaction': false,
  });
  const hermes = essais.find((e: any) => e.moteur === 'hermes' && e.tache === 'code')!;
  assert.equal(hermes.detail, 'séance terminée sans fermer la tâche');
  const codex = essais.find((e: any) => e.moteur === 'codex' && e.tache === 'code')!;
  assert.match(codex.detail, /tests rouges/);
  assert.equal(essais.find((e: any) => e.moteur === 'opencode')!.dureeSec, 140, 'durée du travail, sans l’attente du créneau');
  assert.equal(sauvegardes.length, 9, 'enregistré après chaque essai : un banc coupé reprend où il en était');
  const oubliees = paperclip.issues.filter((issue) => issue.status === 'in_progress');
  assert.deepEqual(oubliees, [], 'les tâches non fermées sont annulées');
  assert.deepEqual(planBanc({ essais, disponibles: Object.keys(moteurs), modele: MODELE, contexte: 65536, maintenant: new Date(horloge.t) }), []);
});

test('une séance que Paperclip va relancer (« scheduled_retry ») est attendue, pas comptée comme un échec', async () => {
  // 15 nov. 2026, premier banc réel : modèle recréé à 64K, première séance d'OpenCode en échec passager, relancée seule.
  const horloge = { t: Date.parse('2026-11-15T18:00:00.000Z') };
  const paperclip = fauxPaperclip({ opencode: 'reessaie' }, horloge);
  const moteurs = { opencode: configMoteur('opencode', { modele: MODELE, commande: '/b/opencode-equipe', contexte: 65536 }) };
  const [essai] = await lancerBanc({
    call: paperclip.call, plan: [{ moteur: 'opencode', tache: 'analyse' }], moteurs, modele: MODELE, contexte: 65536,
    dossier: mkdtempSync(join(tmpdir(), 'banc-')), ecrire: () => {}, attendre: async (ms: number) => { horloge.t += ms; },
    maintenant: () => horloge.t, log: () => {},
  });
  assert.equal(essai.reussi, true, essai.detail);
});

test('un agent du banc déjà créé reçoit les consignes à jour (protocole Paperclip compris)', async () => {
  const horloge = { t: Date.parse('2026-11-15T18:00:00.000Z') };
  const paperclip = fauxPaperclip({ opencode: 'bon' }, horloge);
  const moteurs = { opencode: configMoteur('opencode', { modele: MODELE, commande: '/b/opencode-equipe', contexte: 65536 }) };
  paperclip.societes.push({ id: 'banc', name: SOCIETE_BANC, status: 'active' });
  paperclip.agents.push({ id: 'ancien', companyId: 'banc', name: 'Banc — OpenCode', status: 'idle', adapterType: 'opencode_local', adapterConfig: moteurs.opencode.adapterConfig, metadata: { aumatlyBanc: 'opencode' } });
  await lancerBanc({
    call: paperclip.call, plan: [{ moteur: 'opencode', tache: 'analyse' }], moteurs, modele: MODELE, contexte: 65536,
    dossier: mkdtempSync(join(tmpdir(), 'banc-')), ecrire: () => {}, attendre: async (ms: number) => { horloge.t += ms; },
    maintenant: () => horloge.t, log: () => {},
  });
  const consignes = paperclip.ecritures.find((e) => e.method === 'PUT' && e.route === '/api/agents/ancien/instructions-bundle/file');
  assert.equal(consignes?.body.path, 'AGENTS.md');
  assert.ok(consignes?.body.content.includes(PROTOCOLE_PAPERCLIP));
});

test('un agent du banc aux réglages changés est remis à jour, même quand Paperclip masque les valeurs d’env', async () => {
  // Paperclip rend « ***REDACTED*** » pour chaque valeur d'env : sans empreinte, un délai changé dans
  // OPENCODE_CONFIG_CONTENT ne serait jamais réécrit sur l'agent du banc.
  const horloge = { t: Date.parse('2026-11-15T18:00:00.000Z') };
  const paperclip = fauxPaperclip({ opencode: 'bon' }, horloge);
  const moteurs = { opencode: configMoteur('opencode', { modele: MODELE, commande: '/b/opencode-equipe', contexte: 65536 }) };
  const masque = { type: 'plain', value: '***REDACTED***' };
  const commeLeRendPaperclip = (config: Record<string, unknown>) => ({ ...config, env: Object.fromEntries(Object.keys((config.env ?? {}) as object).map((nom) => [nom, masque])) });
  paperclip.societes.push({ id: 'banc', name: SOCIETE_BANC, status: 'active' });
  paperclip.agents.push({
    id: 'ancien', companyId: 'banc', name: 'Banc — OpenCode', status: 'idle', adapterType: 'opencode_local',
    adapterConfig: commeLeRendPaperclip({ ...moteurs.opencode.adapterConfig, helloProbeTimeoutSec: 300 }), metadata: { aumatlyBanc: 'opencode' },
  });
  const lancer = () => lancerBanc({
    call: paperclip.call, plan: [{ moteur: 'opencode', tache: 'analyse' }], moteurs, modele: MODELE, contexte: 65536,
    dossier: mkdtempSync(join(tmpdir(), 'banc-')), ecrire: () => {}, attendre: async (ms: number) => { horloge.t += ms; },
    maintenant: () => horloge.t, log: () => {},
  });
  const reglages = () => paperclip.ecritures.filter((e) => e.method === 'PATCH' && e.route === '/api/agents/ancien' && e.body.adapterType);

  await lancer();
  const [reecriture] = reglages();
  assert.ok(reecriture, 'réglages réécrits : l’agent n’en porte pas l’empreinte');
  assert.equal(reecriture!.body.adapterConfig.env.OPENCODE_CONFIG_CONTENT, (moteurs.opencode.adapterConfig.env as Record<string, string>).OPENCODE_CONFIG_CONTENT);
  assert.equal(reecriture!.body.metadata.aumatlyBanc, 'opencode', 'le moteur du banc reste noté sur l’agent');
  assert.match(String(reecriture!.body.metadata.aumatlyReglages), /^[0-9a-f]{16}$/);

  // Lancement suivant : Paperclip masque de nouveau les valeurs, l'empreinte est la même, rien n'est réécrit.
  const agent = paperclip.agents.find((item) => item.id === 'ancien')!;
  agent.adapterConfig = commeLeRendPaperclip({ ...moteurs.opencode.adapterConfig, helloProbeTimeoutSec: 300 });
  await lancer();
  assert.equal(reglages().length, 1);
});

test('une séance en échec est notée avec le message d’erreur de Paperclip', async () => {
  const horloge = { t: Date.parse('2026-11-15T18:00:00.000Z') };
  const paperclip = fauxPaperclip({ codex: 'plante' }, horloge);
  const moteurs = { codex: configMoteur('codex', { modele: MODELE, commande: '/b/codex-equipe', contexte: 65536 }) };
  const [essai] = await lancerBanc({
    call: paperclip.call, plan: [{ moteur: 'codex', tache: 'analyse' }], moteurs, modele: MODELE, contexte: 65536,
    dossier: mkdtempSync(join(tmpdir(), 'banc-')), ecrire: () => {}, attendre: async (ms: number) => { horloge.t += ms; },
    maintenant: () => horloge.t, log: () => {},
  });
  assert.equal(essai.reussi, false);
  assert.equal(essai.detail, 'séance en échec : Model unavailable: aumatly-local:latest');
  assert.equal(essai.compte, false, 'le moteur n’a pas pu travailler : rien à juger');
});

test('un moteur qui ne démarre jamais compte comme un échec expliqué, relancé une fois, sans bloquer les autres', async () => {
  const horloge = { t: Date.parse('2026-11-15T18:00:00.000Z') };
  const paperclip = fauxPaperclip({ opencode: 'bon', hermes: 'casse' }, horloge);
  const moteurs = Object.fromEntries(['opencode', 'hermes'].map((id) => [id, configMoteur(id, {
    modele: MODELE, commande: `/b/${id}-equipe`, contexte: 65536, hermesHome: '/a/hermes',
  })]));
  const essais = await lancerBanc({
    call: paperclip.call, plan: [{ moteur: 'hermes', tache: 'code' }, { moteur: 'opencode', tache: 'code' }], moteurs,
    modele: MODELE, contexte: 65536, dossier: mkdtempSync(join(tmpdir(), 'banc-')), ecrire: () => {},
    attendre: async (ms: number) => { horloge.t += ms; }, maintenant: () => horloge.t, log: () => {},
  });
  assert.equal(essais[0].reussi, false);
  assert.equal(essais[0].compte, false, 'moteur introuvable : rien à juger, essai refait au prochain lancement');
  assert.match(essais[0].detail, /aucune séance lancée.*hermes: command not found/);
  const hermes = paperclip.agents.find((agent) => agent.metadata.aumatlyBanc === 'hermes')!;
  assert.equal(paperclip.ecritures.filter((e) => e.route === `/api/agents/${hermes.id}/wakeup`).length, 1, 'un seul réveil de secours');
  assert.equal(essais[1].reussi, true);
  const tache = paperclip.ecritures.filter((e) => e.route.endsWith('/issues'))[1]!;
  assert.equal(readFileSync(join(tache.body.assigneeAdapterOverrides.adapterConfig.cwd, 'devis.mjs'), 'utf8'), SOLUTIONS.code!['devis.mjs']);
});

test('21 nov. 2026 : un essai que le moteur n’a pas pu faire n’est pas compté, et ses autres essais de ce banc attendent', async () => {
  // OpenCode, mis à jour, refusait l'option --dir : séances en échec en une seconde, puis Paperclip bloquait la tâche.
  // Le banc avait noté « tâche bloquée par l'agent » : un faux résultat qui aurait écarté OpenCode pendant 7 jours.
  const horloge = { t: Date.parse('2026-11-21T09:00:00.000Z') };
  const paperclip = fauxPaperclip({ codex: 'plante', opencode: 'bon' }, horloge);
  const moteurs = Object.fromEntries(['codex', 'opencode'].map((id) => [id, configMoteur(id, { modele: MODELE, commande: `/b/${id}-equipe`, contexte: 65536 })]));
  const lignes: string[] = [];
  const plan = [{ moteur: 'codex', tache: 'analyse' }, { moteur: 'opencode', tache: 'analyse' }, { moteur: 'codex', tache: 'redaction' }];
  const essais = await lancerBanc({
    call: paperclip.call, plan, moteurs, modele: MODELE, contexte: 65536, dossier: mkdtempSync(join(tmpdir(), 'banc-')),
    ecrire: () => {}, attendre: async (ms: number) => { horloge.t += ms; }, maintenant: () => horloge.t, log: (ligne: string) => lignes.push(ligne),
  });
  assert.deepEqual(essais.map((e: any) => [e.moteur, e.tache, e.reussi, e.compte !== false]), [
    ['codex', 'analyse', false, false], ['opencode', 'analyse', true, true],
  ]);
  assert.ok(lignes.some((ligne) => /Codex.*non compté/.test(ligne)), lignes.join('\n'));
  assert.deepEqual(planBanc({ essais, disponibles: ['codex', 'opencode'], modele: MODELE, contexte: 65536, maintenant: new Date(horloge.t) })
    .filter((etape) => etape.moteur === 'codex'), [
    { moteur: 'codex', tache: 'code' }, { moteur: 'codex', tache: 'analyse' }, { moteur: 'codex', tache: 'redaction' },
  ], 'refait au prochain lancement');
});

test('chaque essai a sa propre tâche : Paperclip rend la tâche ouverte qui porte le même titre', async () => {
  // 21 nov. 2026 : la tâche « code » d'OpenCode était restée bloquée ; celle d'Hermes, de même titre, a été dédoublonnée
  // et Hermes a été jugé sur la tâche d'OpenCode.
  const horloge = { t: Date.parse('2026-11-21T09:00:00.000Z') };
  const paperclip = fauxPaperclip({ opencode: 'bloque', hermes: 'bon' }, horloge);
  const moteurs = Object.fromEntries(['opencode', 'hermes'].map((id) => [id, configMoteur(id, { modele: MODELE, commande: `/b/${id}-equipe`, contexte: 65536, hermesHome: '/a/hermes' })]));
  const essais = await lancerBanc({
    call: paperclip.call, plan: [{ moteur: 'opencode', tache: 'code' }, { moteur: 'hermes', tache: 'code' }], moteurs, modele: MODELE, contexte: 65536,
    dossier: mkdtempSync(join(tmpdir(), 'banc-')), ecrire: () => {}, attendre: async (ms: number) => { horloge.t += ms; }, maintenant: () => horloge.t, log: () => {},
  });
  assert.equal(essais[0].reussi, false);
  assert.match(essais[0].detail, /bloquée par l’agent/);
  assert.notEqual(essais[1].compte, false);
  assert.equal(essais[1].reussi, true, essais[1].detail);
  assert.notEqual(essais[1].tacheId, essais[0].tacheId, 'une tâche par essai');
});

test('un moteur dont Paperclip refuse l’agent n’arrête pas le banc : ses essais attendent le prochain lancement', async () => {
  const horloge = { t: Date.parse('2026-11-21T09:00:00.000Z') };
  const paperclip = fauxPaperclip({ hermes: 'refuse', opencode: 'bon' }, horloge);
  const moteurs = Object.fromEntries(['hermes', 'opencode'].map((id) => [id, configMoteur(id, { modele: MODELE, commande: `/b/${id}-equipe`, contexte: 65536, hermesHome: '/a/hermes' })]));
  const lignes: string[] = [];
  const essais = await lancerBanc({
    call: paperclip.call, plan: [{ moteur: 'hermes', tache: 'analyse' }, { moteur: 'opencode', tache: 'analyse' }, { moteur: 'hermes', tache: 'code' }], moteurs,
    modele: MODELE, contexte: 65536, dossier: mkdtempSync(join(tmpdir(), 'banc-')), ecrire: () => {},
    attendre: async (ms: number) => { horloge.t += ms; }, maintenant: () => horloge.t, log: (ligne: string) => lignes.push(ligne),
  });
  assert.deepEqual(essais.map((e: any) => [e.moteur, e.reussi]), [['opencode', true]]);
  assert.ok(lignes.some((ligne) => /Hermes Agent.*agent impossible à préparer.*422/.test(ligne)), lignes.join('\n'));
});

test('21 nov. 2026 : un agent que Paperclip retient (vérification de son moteur en échec) n’est pas attendu 90 minutes', async () => {
  // L'agent Hermes du banc restait « en vérification » (test de son moteur en échec) : sa séance est restée en file
  // d'attente plus d'une heure pendant que le banc attendait.
  const horloge = { t: Date.parse('2026-11-21T09:18:54.000Z') };
  const paperclip = fauxPaperclip({ hermes: 'retenu', opencode: 'bon' }, horloge);
  const moteurs = Object.fromEntries(['hermes', 'opencode'].map((id) => [id, configMoteur(id, { modele: MODELE, commande: `/b/${id}-equipe`, contexte: 65536, hermesHome: '/a/hermes' })]));
  const lignes: string[] = [];
  const debut = horloge.t;
  const fins: Record<string, number> = {};
  const essais = await lancerBanc({
    call: paperclip.call, plan: [{ moteur: 'hermes', tache: 'code' }, { moteur: 'opencode', tache: 'code' }, { moteur: 'hermes', tache: 'analyse' }], moteurs,
    modele: MODELE, contexte: 65536, dossier: mkdtempSync(join(tmpdir(), 'banc-')), ecrire: (essai: any) => { fins[essai.moteur] = horloge.t; },
    attendre: async (ms: number) => { horloge.t += ms; }, maintenant: () => horloge.t, log: (ligne: string) => lignes.push(ligne),
  });
  assert.deepEqual(essais.map((e: any) => [e.moteur, e.compte !== false]), [['hermes', false], ['opencode', true]]);
  assert.match(essais[0].detail, /Paperclip retient l’agent.*execution test did not pass/);
  assert.ok(fins.hermes! - debut <= 15 * 60_000, `abandonné au bout de ${Math.round((fins.hermes! - debut) / 60_000)} min`);
  const hermes = paperclip.agents.find((agent) => agent.metadata.aumatlyBanc === 'hermes')!;
  assert.equal(paperclip.ecritures.filter((e) => e.route === `/api/agents/${hermes.id}/lifecycle/retry`).length, 1, 'vérification relancée une fois');
  const tache = paperclip.issues.find((issue) => issue.identifier === essais[0].tacheId)!;
  assert.ok(paperclip.ecritures.some((e) => e.route === `/api/heartbeat-runs/${paperclip.runs[tache.id]![0]!.runId}/cancel`), 'séance en file arrêtée');
  assert.ok(lignes.some((ligne) => /Hermes Agent.*non compté.*Paperclip retient l’agent/.test(ligne)), lignes.join('\n'));
  assert.equal(essais[1].reussi, true);
});

test('Paperclip redémarre pendant le banc : les lectures attendent son retour, une écriture n’est jamais rejouée', async () => {
  const horloge = { t: 0 };
  const injoignable = () => Object.assign(new Error('Paperclip ne répond pas sur http://localhost:3100.'), { code: 'paperclip_injoignable' });
  let echecs = 3;
  const appels: string[] = [];
  const call = async (method: string, route: string) => {
    appels.push(`${method} ${route}`);
    if (echecs > 0) { echecs -= 1; throw injoignable(); }
    return { ok: route };
  };
  const repris = avecReprise(call, { attendre: async (ms: number) => { horloge.t += ms; }, maintenant: () => horloge.t });
  assert.deepEqual(await repris('GET', '/api/issues/1'), { ok: '/api/issues/1' });
  assert.equal(appels.length, 4);
  echecs = 1;
  await assert.rejects(repris('POST', '/api/companies/x/issues', {}), /ne répond pas/, 'une création n’est pas rejouée');
  echecs = 1000;
  horloge.t = 0;
  await assert.rejects(repris('GET', '/api/issues/1'), /ne répond pas/);
  assert.ok(horloge.t >= 5 * 60_000 && horloge.t <= 6 * 60_000, `abandon après ${horloge.t / 60_000} min`);
});
