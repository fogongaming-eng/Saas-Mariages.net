/**
 * Passerelle du portail dev : Open WebUI (le portail, comme ChatGPT) parle à l'équipe d'agents de Paperclip comme à des
 * modèles compatibles OpenAI. Ici, un vrai serveur HTTP et de vraies requêtes (flux SSE compris) ; Paperclip est une API
 * en mémoire dont l'agent répond comme on le demande.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { creerPasserelle, intentionEquipe, tacheDeFond } from '../scripts/agents/passerelle.mjs';

const JETON = 'jeton-de-test';
const SOCIETE = 'societe-equipe';
const PROJET = 'projet-produit';

type Commentaire = { id: string; issueId: string; authorAgentId: string | null; authorUserId: string | null; body: string; createdAt: string; deletedAt: null };

/** Paperclip en mémoire : le Décisionnaire, une développeuse web et une QA ; `repondre` dit ce que fait l'agent. */
function fauxPaperclip(horloge: { t: number }) {
  const agents = [
    { id: 'ceo', companyId: SOCIETE, name: 'Décisionnaire', status: 'idle', metadata: { aumatlySlug: 'decisionnaire' } },
    { id: 'web', companyId: SOCIETE, name: 'Développeuse web', status: 'running', metadata: { aumatlySlug: 'dev-web' } },
    { id: 'qa', companyId: SOCIETE, name: 'QA & recette', status: 'error', metadata: { aumatlySlug: 'qa-recette' } },
    { id: 'vieux', companyId: SOCIETE, name: 'Ancien agent', status: 'terminated', metadata: { aumatlySlug: 'ancien' } },
  ];
  const issues: any[] = [{ id: 'i-web', identifier: 'AUMA-9', companyId: SOCIETE, title: 'Corriger la page de connexion', status: 'in_progress', assigneeAgentId: 'web' }];
  const commentaires: Commentaire[] = [];
  const runs: Record<string, any[]> = {};
  const journaux: Record<string, string> = {};
  const ecritures: { method: string; route: string; body: any }[] = [];
  const appels = { n: 0 };
  /**
   * Ce que fera l'agent : répondre après `apresMs` (null : ne répond pas) ; `intermediaire` : un premier commentaire
   * pendant que sa séance continue ; `collegue` : un commentaire d'un autre agent sur la tâche ; `journalLong` : un journal
   * de séance de plusieurs pages, dont un morceau qui contient deux évènements.
   */
  const agent = {
    apresMs: 60_000 as number | null, texte: 'Feuille de route prête : 3 étapes, détail dans AUMA-1.',
    intermediaire: null as null | { apresMs: number, texte: string }, collegue: null as null | { apresMs: number, texte: string },
    journalLong: false,
  };
  /** Lectures du journal : Paperclip en rend au plus `limitBytes` octets à partir de `offset`. */
  const lecturesJournal: { offset: number }[] = [];
  let n = 0;
  const iso = (t: number) => new Date(t).toISOString();
  /** L'agent travaille : une séance s'ouvre, lit un fichier, puis il commente la tâche. */
  const avancer = () => {
    for (const issue of issues) {
      if (!issue.attenteDepuis || issue.assigneeAgentId === 'web') continue;
      const ecoule = horloge.t - issue.attenteDepuis;
      if (ecoule >= 10_000 && !runs[issue.id]?.some((r) => r.status === 'running')) {
        const runId = `run-${++n}`;
        runs[issue.id] = [{ runId, status: 'running', startedAt: iso(horloge.t), finishedAt: null, errorCode: null }, ...(runs[issue.id] ?? [])];
        const outil = (tool: string, input: Record<string, string>) => JSON.stringify({ type: 'tool_use', part: { tool, state: { status: 'completed', input } } });
        journaux[runId] = [
          { ts: iso(horloge.t), stream: 'stderr', chunk: '[aumatly] Créneau obtenu (1/1).\n' },
          ...(agent.journalLong ? [
            ...Array.from({ length: 30 }, (_, i) => ({ ts: iso(horloge.t + i), stream: 'stdout', chunk: JSON.stringify({ type: 'step_start', part: { id: `etape-${i}` } }) + '\n' })),
            { ts: iso(horloge.t + 500), stream: 'stdout', chunk: `${outil('glob', { pattern: 'app/**/*.tsx' })}\n${outil('bash', { command: 'npm test' })}\n` },
          ] : []),
          { ts: iso(horloge.t + 1000), stream: 'stdout', chunk: outil('read', { filePath: '/depot/docs/ROADMAP.md' }) + '\n' },
        ].map((ligne) => JSON.stringify(ligne)).join('\n');
      }
      for (const [cle, etape, auteur] of [['intermediaire', agent.intermediaire, issue.assigneeAgentId], ['collegue', agent.collegue, 'web']] as const) {
        if (etape && ecoule >= etape.apresMs && !issue[`${cle}Poste`]) {
          issue[`${cle}Poste`] = true;
          commentaires.push({ id: `c-${++n}`, issueId: issue.id, authorAgentId: auteur, authorUserId: null, body: etape.texte, createdAt: iso(horloge.t), deletedAt: null });
        }
      }
      if (agent.apresMs !== null && ecoule >= agent.apresMs) {
        commentaires.push({ id: `c-${++n}`, issueId: issue.id, authorAgentId: issue.assigneeAgentId, authorUserId: null, body: agent.texte, createdAt: iso(horloge.t), deletedAt: null });
        for (const run of runs[issue.id] ?? []) if (run.status === 'running') { run.status = 'succeeded'; run.finishedAt = iso(horloge.t); }
        issue.attenteDepuis = null;
        issue.intermediairePoste = false;
        issue.colleguePoste = false;
      }
    }
  };
  async function call(method: string, adresse: string, body?: any) {
    if (method !== 'GET') ecritures.push({ method, route: adresse, body });
    appels.n += 1;
    const [route, requete = ''] = adresse.split('?');
    const params = new URLSearchParams(requete);
    let m: RegExpExecArray | null;
    if ((m = /^\/api\/companies\/([^/]+)\/agents$/.exec(route!))) return agents.filter((a) => a.companyId === m![1]);
    if ((m = /^\/api\/companies\/([^/]+)\/issues$/.exec(route!))) {
      const statuts = params.get('status')?.split(',');
      if (method === 'GET') return issues.filter((i) => i.companyId === m![1] && (!statuts || statuts.includes(i.status)));
      const issue = { id: `issue-${++n}`, identifier: `AUMA-${n}`, companyId: m[1], createdAt: iso(horloge.t), ...body, attenteDepuis: horloge.t };
      issues.push(issue);
      return issue;
    }
    if ((m = /^\/api\/issues\/([^/]+)\/comments$/.exec(route!))) {
      if (method === 'GET') return commentaires.filter((c) => c.issueId === m![1]);
      const issue = issues.find((i) => i.id === m![1]);
      const commentaire = { id: `c-${++n}`, issueId: m[1]!, authorAgentId: null, authorUserId: 'local-board', body: body.body, createdAt: iso(horloge.t), deletedAt: null };
      commentaires.push(commentaire);
      if (body.reopen && ['done', 'blocked'].includes(issue.status)) issue.status = 'todo';
      issue.attenteDepuis = horloge.t;
      return commentaire;
    }
    if ((m = /^\/api\/issues\/([^/]+)\/runs$/.exec(route!))) return runs[m[1]!] ?? [];
    if ((m = /^\/api\/issues\/([^/]+)$/.exec(route!))) return issues.find((i) => i.id === m![1]);
    if ((m = /^\/api\/heartbeat-runs\/([^/]+)\/log$/.exec(route!))) {
      const octets = Buffer.from(journaux[m[1]!] ?? '', 'utf8');
      const offset = Number(params.get('offset') ?? 0);
      lecturesJournal.push({ offset });
      // Comme Paperclip (256 Ko par défaut, 1 Mo au plus), en plus petit : 256 octets par défaut, 1 024 au plus.
      const fin = Math.min(octets.length, offset + Math.min(1024, Number(params.get('limitBytes') ?? 256)));
      return { runId: m[1], content: octets.subarray(offset, fin).toString('utf8'), ...(fin < octets.length ? { nextOffset: fin } : {}) };
    }
    if ((m = /^\/api\/companies\/([^/]+)\/heartbeat-runs$/.exec(route!))) {
      const seances = [{ id: 'run-web', status: 'running', agentId: 'web', issueId: 'i-web', startedAt: iso(horloge.t - 120_000), finishedAt: null }];
      return seances.filter((seance) => !params.get('agentId') || seance.agentId === params.get('agentId'));
    }
    if ((m = /^\/api\/agents\/([^/]+)\/(pause|resume)$/.exec(route!))) {
      const cible = agents.find((a) => a.id === m![1])!;
      cible.status = m[2] === 'pause' ? 'paused' : 'idle';
      return cible;
    }
    if (/^\/api\/heartbeat-runs\/[^/]+\/cancel$/.test(route!)) return {};
    throw new Error(`route inconnue ${method} ${route}`);
  }
  return { call, agents, issues, commentaires, runs, ecritures, agent, avancer, lecturesJournal, appels };
}

async function demarrer(options: { horloge: { t: number }; paperclip: ReturnType<typeof fauxPaperclip>; reponseMs?: number; attenteReelle?: boolean }) {
  const memoire: { etat: any } = { etat: {} };
  const traiter = creerPasserelle({
    call: options.paperclip.call, societeId: SOCIETE, projetId: PROJET, jeton: JETON,
    etat: { lire: () => memoire.etat, ecrire: (etat: any) => { memoire.etat = etat; } },
    attendre: async (ms: number) => {
      options.horloge.t += ms;
      options.paperclip.avancer();
      if (options.attenteReelle) await new Promise((done) => setTimeout(done, 5));
    },
    maintenant: () => options.horloge.t,
    delais: { sondage: 5_000, reponse: options.reponseMs ?? 30 * 60_000, signe: 20_000 },
    lienTache: (identifiant: string) => `http://localhost:3100/AUMA/issues/${identifiant}`,
  });
  const serveur = createServer((req, res) => { void traiter(req, res); });
  await new Promise<void>((done) => serveur.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
  return { base, memoire, fermer: () => new Promise((done) => serveur.close(done)) };
}

const entetes = (chat?: string) => ({ authorization: `Bearer ${JETON}`, 'content-type': 'application/json', ...(chat ? { 'x-openwebui-chat-id': chat } : {}) });

/** Lit un flux SSE d'OpenAI : réflexion (reasoning_content) et contenu, séparés. */
async function lireFlux(reponse: Response) {
  const texte = await reponse.text();
  let reflexion = '';
  let contenu = '';
  let fini = false;
  for (const ligne of texte.split('\n')) {
    if (!ligne.startsWith('data: ')) continue;
    const donnee = ligne.slice(6);
    if (donnee === '[DONE]') { fini = true; continue; }
    const delta = JSON.parse(donnee).choices[0].delta;
    reflexion += delta.reasoning_content ?? '';
    contenu += delta.content ?? '';
  }
  return { reflexion, contenu, fini };
}

test('modèles : le Décisionnaire d’abord, puis l’Équipe, puis chaque agent ; rien sans le jeton', async (t) => {
  const horloge = { t: Date.parse('2026-11-21T10:00:00.000Z') };
  const portail = await demarrer({ horloge, paperclip: fauxPaperclip(horloge) });
  t.after(portail.fermer);
  assert.equal((await fetch(`${portail.base}/v1/models`)).status, 401);
  const reponse = await fetch(`${portail.base}/v1/models`, { headers: entetes() });
  const { data } = await reponse.json() as { data: { id: string; name: string }[] };
  assert.deepEqual(data.map((m) => m.id), ['decisionnaire', 'equipe', 'agent-dev-web', 'agent-qa-recette']);
  assert.match(data[0]!.name, /Décisionnaire/);
});

test('première demande au Décisionnaire : une vraie tâche Paperclip, l’avancement en direct, puis sa réponse', async (t) => {
  const horloge = { t: Date.parse('2026-11-21T10:00:00.000Z') };
  const paperclip = fauxPaperclip(horloge);
  const portail = await demarrer({ horloge, paperclip });
  t.after(portail.fermer);
  const reponse = await fetch(`${portail.base}/v1/chat/completions`, {
    method: 'POST', headers: entetes('chat-1'),
    body: JSON.stringify({ model: 'decisionnaire', stream: true, messages: [{ role: 'user', content: 'Prépare la feuille de route du lancement.\nPriorité : le tri des e-mails.' }] }),
  });
  assert.equal(reponse.status, 200);
  assert.match(reponse.headers.get('content-type') ?? '', /text\/event-stream/);
  const flux = await lireFlux(reponse);
  const creation = paperclip.ecritures.find((e) => e.method === 'POST' && e.route === `/api/companies/${SOCIETE}/issues`)!;
  assert.equal(creation.body.assigneeAgentId, 'ceo');
  assert.equal(creation.body.projectId, PROJET);
  assert.match(creation.body.title, /^Portail — Prépare la feuille de route du lancement\./);
  assert.ok(creation.body.description.includes('Priorité : le tri des e-mails.'));
  assert.match(creation.body.description, /commentaire/);
  assert.match(flux.reflexion, /AUMA-\d+/);
  assert.match(flux.reflexion, /commencé à travailler/);
  assert.match(flux.reflexion, /read.*ROADMAP\.md/);
  assert.equal(flux.contenu.trim(), 'Feuille de route prête : 3 étapes, détail dans AUMA-1.');
  assert.equal(flux.fini, true);
});

test('message suivant de la même discussion : un commentaire sur la même tâche, rouverte si elle était fermée', async (t) => {
  const horloge = { t: Date.parse('2026-11-21T10:00:00.000Z') };
  const paperclip = fauxPaperclip(horloge);
  const portail = await demarrer({ horloge, paperclip });
  t.after(portail.fermer);
  const envoyer = (messages: unknown[]) => fetch(`${portail.base}/v1/chat/completions`, {
    method: 'POST', headers: entetes('chat-2'), body: JSON.stringify({ model: 'decisionnaire', stream: false, messages }),
  }).then((r) => r.json() as Promise<any>);
  const premier = await envoyer([{ role: 'user', content: 'Fais le point sur la sécurité.' }]);
  assert.equal(premier.choices[0].message.content.trim(), paperclip.agent.texte);
  const tache = paperclip.issues.find((i) => i.title?.startsWith('Portail — '))!;
  tache.status = 'done';
  paperclip.agent.texte = 'Deux points à corriger, détaillés dans la tâche.';
  const second = await envoyer([
    { role: 'user', content: 'Fais le point sur la sécurité.' }, { role: 'assistant', content: premier.choices[0].message.content },
    { role: 'user', content: [{ type: 'text', text: 'Et les dépendances ?' }] },
  ]);
  assert.equal(second.choices[0].message.content.trim(), 'Deux points à corriger, détaillés dans la tâche.');
  assert.equal(paperclip.issues.filter((i) => i.title?.startsWith('Portail — ')).length, 1, 'une seule tâche par discussion');
  const commentaire = paperclip.ecritures.find((e) => e.method === 'POST' && e.route === `/api/issues/${tache.id}/comments`)!;
  assert.deepEqual(commentaire.body, { body: 'Et les dépendances ?', reopen: true });
});

test('sans en-tête de discussion, la discussion est reconnue par son premier message', async (t) => {
  const horloge = { t: Date.parse('2026-11-21T10:00:00.000Z') };
  const paperclip = fauxPaperclip(horloge);
  const portail = await demarrer({ horloge, paperclip });
  t.after(portail.fermer);
  const envoyer = (messages: unknown[]) => fetch(`${portail.base}/v1/chat/completions`, {
    method: 'POST', headers: entetes(), body: JSON.stringify({ model: 'agent-dev-web', stream: false, messages }),
  }).then((r) => r.json());
  paperclip.agents.find((a) => a.id === 'web')!.status = 'idle';
  const premier = await envoyer([{ role: 'user', content: 'Ajoute un bouton Exporter.' }]);
  await envoyer([{ role: 'user', content: 'Ajoute un bouton Exporter.' }, { role: 'assistant', content: (premier as any).choices[0].message.content }, { role: 'user', content: 'En CSV.' }]);
  assert.equal(paperclip.issues.filter((i) => i.title?.startsWith('Portail — ')).length, 1);
});

test('pas de réponse dans le délai : la discussion le dit, et la réponse arrivée entre-temps vient au message suivant', async (t) => {
  const horloge = { t: Date.parse('2026-11-21T10:00:00.000Z') };
  const paperclip = fauxPaperclip(horloge);
  paperclip.agent.apresMs = null;
  const portail = await demarrer({ horloge, paperclip, reponseMs: 2 * 60_000 });
  t.after(portail.fermer);
  const envoyer = (messages: unknown[]) => fetch(`${portail.base}/v1/chat/completions`, {
    method: 'POST', headers: entetes('chat-3'), body: JSON.stringify({ model: 'decisionnaire', stream: false, messages }),
  }).then((r) => r.json() as Promise<any>);
  const premier = await envoyer([{ role: 'user', content: 'Analyse les retours des prestataires.' }]);
  assert.match(premier.choices[0].message.content, /travaille encore sur AUMA-\d+/);
  assert.match(premier.choices[0].message.content, /http:\/\/localhost:3100\/AUMA\/issues\/AUMA-\d+/);
  const tache = paperclip.issues.find((i) => i.title?.startsWith('Portail — '))!;
  paperclip.commentaires.push({ id: 'tardif', issueId: tache.id, authorAgentId: 'ceo', authorUserId: null, body: 'Analyse finie : 4 retours à traiter.', createdAt: new Date(horloge.t).toISOString(), deletedAt: null });
  paperclip.agent.apresMs = 30_000;
  paperclip.agent.texte = 'Le plus urgent : le retour de Lyon.';
  const second = await envoyer([{ role: 'user', content: 'Analyse les retours des prestataires.' }, { role: 'assistant', content: premier.choices[0].message.content }, { role: 'user', content: 'Lequel est le plus urgent ?' }]);
  assert.match(second.choices[0].message.content, /Analyse finie : 4 retours à traiter\.[\s\S]*Le plus urgent : le retour de Lyon\./);
});

test('Open WebUI demande un titre ou des suggestions : réponse locale, aucune tâche créée', async (t) => {
  const horloge = { t: Date.parse('2026-11-21T10:00:00.000Z') };
  const paperclip = fauxPaperclip(horloge);
  const portail = await demarrer({ horloge, paperclip });
  t.after(portail.fermer);
  const reponse = await fetch(`${portail.base}/v1/chat/completions`, {
    method: 'POST', headers: entetes('chat-4'),
    body: JSON.stringify({ model: 'decisionnaire', stream: false, messages: [{ role: 'user', content: '### Task:\nGenerate a concise, 3-5 word title with an emoji summarizing the chat history.\n### Chat History:\n<chat_history>\nUSER: Bonjour\n</chat_history>' }] }),
  }).then((r) => r.json() as Promise<any>);
  assert.deepEqual(JSON.parse(reponse.choices[0].message.content), { title: 'Bonjour' }, 'titre tiré du premier message, sans IA');
  assert.equal(paperclip.ecritures.length, 0);
});

test('Équipe : l’état sans IA (qui travaille sur quoi), et une pause seulement après « oui »', async (t) => {
  const horloge = { t: Date.parse('2026-11-21T10:00:00.000Z') };
  const paperclip = fauxPaperclip(horloge);
  const portail = await demarrer({ horloge, paperclip });
  t.after(portail.fermer);
  const envoyer = (contenu: string) => fetch(`${portail.base}/v1/chat/completions`, {
    method: 'POST', headers: entetes('chat-5'), body: JSON.stringify({ model: 'equipe', stream: false, messages: [{ role: 'user', content: contenu }] }),
  }).then((r) => r.json() as Promise<any>).then((r) => r.choices[0].message.content as string);
  const etat = await envoyer('Qui travaille sur quoi ?');
  assert.match(etat, /Développeuse web.*au travail.*AUMA-9.*Corriger la page de connexion.*séance depuis 2 min/);
  assert.match(etat, /QA & recette.*en erreur/);
  assert.doesNotMatch(etat, /Ancien agent/);
  const proposition = await envoyer('Mets la développeuse web en pause');
  assert.match(proposition, /Développeuse web/);
  assert.match(proposition, /« oui »/);
  assert.equal(paperclip.ecritures.filter((e) => e.route.endsWith('/pause')).length, 0, 'rien avant la confirmation');
  const fait = await envoyer('oui');
  assert.deepEqual(paperclip.ecritures.filter((e) => e.route.endsWith('/pause')).map((e) => e.route), ['/api/agents/web/pause']);
  assert.match(fait, /en pause/);
  assert.equal(await envoyer('oui').then((texte) => /rien à confirmer/i.test(texte)), true, 'une confirmation ne sert qu’une fois');
});

test('intentions de l’Équipe : état, pause, reprise, arrêt, confirmation', () => {
  const noms = [{ id: 'web', name: 'Développeuse web', slug: 'dev-web' }, { id: 'qa', name: 'QA & recette', slug: 'qa-recette' }];
  assert.deepEqual(intentionEquipe('état de l’équipe', noms), { type: 'etat' });
  assert.deepEqual(intentionEquipe('Mets la QA en pause', noms), { type: 'pause', agentId: 'qa', nom: 'QA & recette' });
  assert.deepEqual(intentionEquipe('reprends dev-web', noms), { type: 'reprise', agentId: 'web', nom: 'Développeuse web' });
  assert.deepEqual(intentionEquipe('Arrête la séance de la développeuse web', noms), { type: 'arret', agentId: 'web', nom: 'Développeuse web' });
  assert.deepEqual(intentionEquipe('Oui', noms), { type: 'oui' });
  assert.deepEqual(intentionEquipe('pause', noms), { type: 'inconnu', raison: 'Quel agent ? Donne son nom.' });
});

test('un agent qui répond en plusieurs commentaires : tout arrive dans l’ordre, et la réponse se termine avec sa séance', async (t) => {
  const horloge = { t: Date.parse('2026-11-21T10:00:00.000Z') };
  const paperclip = fauxPaperclip(horloge);
  paperclip.agent.intermediaire = { apresMs: 20_000, texte: 'Je m’en occupe : je lis la feuille de route.' };
  paperclip.agent.collegue = { apresMs: 40_000, texte: 'La page de connexion est prête de mon côté.' };
  const portail = await demarrer({ horloge, paperclip });
  t.after(portail.fermer);
  const flux = await lireFlux(await fetch(`${portail.base}/v1/chat/completions`, {
    method: 'POST', headers: entetes('chat-6'),
    body: JSON.stringify({ model: 'decisionnaire', stream: true, messages: [{ role: 'user', content: 'Où en est le lancement ?' }] }),
  }));
  assert.match(flux.contenu, /^Je m’en occupe : je lis la feuille de route\.\n\n\*\*Développeuse web\*\* : La page de connexion est prête de mon côté\.\n\nFeuille de route prête : 3 étapes, détail dans AUMA-1\.$/);
  assert.equal(flux.fini, true);
});

test('journal de séance de plusieurs pages : lu par morceaux, chaque action montrée une fois', async (t) => {
  const horloge = { t: Date.parse('2026-11-21T10:00:00.000Z') };
  const paperclip = fauxPaperclip(horloge);
  paperclip.agent.journalLong = true;
  const portail = await demarrer({ horloge, paperclip });
  t.after(portail.fermer);
  const flux = await lireFlux(await fetch(`${portail.base}/v1/chat/completions`, {
    method: 'POST', headers: entetes('chat-7'),
    body: JSON.stringify({ model: 'decisionnaire', stream: true, messages: [{ role: 'user', content: 'Lance les tests.' }] }),
  }));
  const compte = (motif: RegExp) => (flux.reflexion.match(new RegExp(motif, 'g')) ?? []).length;
  assert.equal(compte(/glob app\/\*\*\/\*\.tsx/), 1);
  assert.equal(compte(/bash npm test/), 1);
  assert.equal(compte(/read \/depot\/docs\/ROADMAP\.md/), 1);
  assert.ok(paperclip.lecturesJournal.some((lecture) => lecture.offset > 0), 'pages suivantes demandées à partir de leur position');
});

test('fichier joint dans le portail : son contenu part avec la demande, le titre vient de la question', async (t) => {
  const horloge = { t: Date.parse('2026-11-21T10:00:00.000Z') };
  const paperclip = fauxPaperclip(horloge);
  const portail = await demarrer({ horloge, paperclip });
  t.after(portail.fermer);
  const gabarit = '### Task:\nRespond to the user query using the provided context.\n\n<context>\n<source id="1" name="cahier.txt">Le client veut un export CSV.</source>\n</context>\n';
  // Fichier joint dans le message (réglage par défaut d'Open WebUI), puis dans le message système (RAG_SYSTEM_CONTEXT).
  for (const [chat, messages] of [
    ['chat-8', [{ role: 'user', content: `${gabarit}\nRésume le cahier des charges joint.` }]],
    ['chat-9', [{ role: 'system', content: gabarit }, { role: 'user', content: 'Résume le cahier des charges joint.' }]],
  ] as const) {
    const reponse = await fetch(`${portail.base}/v1/chat/completions`, {
      method: 'POST', headers: entetes(chat), body: JSON.stringify({ model: 'decisionnaire', stream: false, messages }),
    }).then((r) => r.json() as Promise<any>);
    assert.equal(reponse.choices[0].message.content.trim(), paperclip.agent.texte);
    const creation = paperclip.ecritures.filter((e) => e.route === `/api/companies/${SOCIETE}/issues`).at(-1)!;
    assert.equal(creation.body.title, 'Portail — Résume le cahier des charges joint.');
    assert.ok(creation.body.description.includes('Le client veut un export CSV.'), creation.body.description);
    assert.ok(creation.body.description.includes('cahier.txt'));
    assert.doesNotMatch(creation.body.description, /### Task/);
  }
});

test('régénérer la réponse dans le portail : rien n’est envoyé deux fois à l’agent', async (t) => {
  const horloge = { t: Date.parse('2026-11-21T10:00:00.000Z') };
  const paperclip = fauxPaperclip(horloge);
  const portail = await demarrer({ horloge, paperclip });
  t.after(portail.fermer);
  const envoyer = () => fetch(`${portail.base}/v1/chat/completions`, {
    method: 'POST', headers: entetes('chat-10'), body: JSON.stringify({ model: 'decisionnaire', stream: false, messages: [{ role: 'user', content: 'Fais le point.' }] }),
  }).then((r) => r.json() as Promise<any>);
  const premier = await envoyer();
  const ecrituresAvant = paperclip.ecritures.length;
  const second = await envoyer();
  assert.equal(paperclip.ecritures.length, ecrituresAvant, 'ni nouvelle tâche ni commentaire en double');
  assert.equal(second.choices[0].message.content, premier.choices[0].message.content);
});

test('agent en pause : la discussion le dit tout de suite, avec la façon de le relancer', async (t) => {
  const horloge = { t: Date.parse('2026-11-21T10:00:00.000Z') };
  const paperclip = fauxPaperclip(horloge);
  paperclip.agents.find((a) => a.id === 'ceo')!.status = 'paused';
  paperclip.agent.apresMs = null;
  const portail = await demarrer({ horloge, paperclip, reponseMs: 60_000 });
  t.after(portail.fermer);
  const flux = await lireFlux(await fetch(`${portail.base}/v1/chat/completions`, {
    method: 'POST', headers: entetes('chat-11'),
    body: JSON.stringify({ model: 'decisionnaire', stream: true, messages: [{ role: 'user', content: 'Prépare la démo.' }] }),
  }));
  assert.match(flux.reflexion, /Décisionnaire est en pause/);
  assert.match(flux.reflexion, /« reprends Décisionnaire »/);
});

test('discussion arrêtée dans le portail (bouton stop) : la passerelle cesse de suivre la tâche', async (t) => {
  const horloge = { t: Date.parse('2026-11-21T10:00:00.000Z') };
  const paperclip = fauxPaperclip(horloge);
  paperclip.agent.apresMs = null;
  const portail = await demarrer({ horloge, paperclip, attenteReelle: true });
  t.after(portail.fermer);
  const arret = new AbortController();
  const reponse = await fetch(`${portail.base}/v1/chat/completions`, {
    method: 'POST', headers: entetes('chat-12'), signal: arret.signal,
    body: JSON.stringify({ model: 'decisionnaire', stream: true, messages: [{ role: 'user', content: 'Surveille la file.' }] }),
  });
  const lecteur = reponse.body!.getReader();
  await lecteur.read();
  arret.abort();
  await new Promise((done) => setTimeout(done, 150));
  const apresArret = paperclip.appels.n;
  await new Promise((done) => setTimeout(done, 300));
  assert.ok(paperclip.appels.n - apresArret <= 4, `encore ${paperclip.appels.n - apresArret} appels à Paperclip après l’arrêt`);
});

test('titre des discussions : la première phrase du fondateur, coupée proprement, sans IA', () => {
  const titre = (texte: string) => JSON.parse(tacheDeFond(
    `### Task:\nGenerate a concise, 3-5 word title with an emoji summarizing the chat history.\n### Output:\nJSON format: { "title": "your concise title here" }\n### Chat History:\n<chat_history>\nUSER: ${texte}\nASSISTANT: D’accord.\n</chat_history>`,
  )!).title;
  assert.equal(titre('Prépare la feuille de route du lancement.'), 'Prépare la feuille de route du lancement');
  assert.equal(titre('Peux-tu vérifier que la page de connexion fonctionne sur téléphone et sur ordinateur avec un compte Google ?'), 'Peux-tu vérifier que la page de connexion fonctionne');
  assert.equal(titre('« bonjour »'), 'Bonjour');
});
