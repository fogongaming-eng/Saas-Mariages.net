#!/usr/bin/env node
// Passerelle du portail dev d'Aumatly : présente l'équipe d'agents de Paperclip comme des modèles compatibles OpenAI,
// pour qu'Open WebUI (le portail, comme ChatGPT) parle au Décisionnaire et à chaque agent.
// - Une discussion devient une vraie tâche Paperclip pour l'agent choisi ; chaque message suivant, un commentaire sur
//   cette tâche (rouverte si besoin). Les commentaires des agents sur la tâche reviennent dans la discussion, dans
//   l'ordre, jusqu'à la fin de la séance de l'agent ; ce qu'il fait pendant ce temps (fichiers lus, commandes) s'affiche
//   comme sa réflexion.
// - L'interlocuteur « Équipe » répond sans IA, en lisant Paperclip : qui travaille sur quoi, et, après « oui », mise en
//   pause, reprise ou arrêt de la séance d'un agent.
// Écoute seulement cet ordinateur (127.0.0.1) et demande le jeton du portail à chaque requête.
//   node scripts/agents/passerelle.mjs
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PORT_PASSERELLE = 4320;
export const ETAT_PORTAIL = path.join(homedir(), '.aumatly', 'portail.json');
const ACTIFS = new Set(['queued', 'pending', 'starting', 'running', 'scheduled_retry', 'retrying']);
const STATUTS = { idle: 'disponible', running: 'au travail', paused: 'en pause', error: 'en erreur', pending_approval: 'en attente d’accord' };
/** Contenu joint (fichiers) envoyé à un agent : borné, l'agent n'a qu'un contexte de 64K jetons. */
const BORNE_JOINT = 30_000;
/** Pages de journal lues à chaque tour (1 Mo au plus chacune, le maximum de Paperclip) : un retard se rattrape vite. */
const PAGES_JOURNAL = 4;
const PAGE_JOURNAL = 1024 * 1024;
const enc = encodeURIComponent;
const list = (value, key) => (Array.isArray(value) ? value : value?.[key] ?? value?.items ?? []);
const sansAccents = (texte) => String(texte).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Texte d'un message d'OpenAI : une chaîne, ou les parties « text » d'un message en plusieurs parties. */
function texteDe(message) {
  if (typeof message?.content === 'string') return message.content;
  if (Array.isArray(message?.content)) return message.content.filter((partie) => partie?.type === 'text').map((partie) => partie.text).join('\n');
  return '';
}

const contexteDe = (texte) => /<context>\s*([\s\S]*?)\s*<\/context>/.exec(texte)?.[1]?.trim() ?? '';

/**
 * La demande d'Open WebUI : texte du dernier message de l'utilisateur et contenu joint (fichiers). Open WebUI met les
 * fichiers dans son gabarit « ### Task: … <context>…</context> », devant la question ou dans le message système.
 * @param {any[]} messages
 */
export function lireDemande(messages) {
  const utilisateur = messages.filter((message) => message?.role === 'user');
  const dernier = texteDe(utilisateur.at(-1));
  let texte = dernier;
  let joint = '';
  if (/^\s*###\s*Task:/i.test(dernier) && dernier.includes('</context>')) {
    joint = contexteDe(dernier);
    texte = dernier.slice(dernier.lastIndexOf('</context>') + '</context>'.length);
    texte = /<user_query>\s*([\s\S]*?)\s*<\/user_query>/.exec(texte)?.[1] ?? texte;
  }
  if (!joint) joint = contexteDe(messages.filter((message) => message?.role === 'system').map(texteDe).join('\n'));
  if (joint.length > BORNE_JOINT) joint = `${joint.slice(0, BORNE_JOINT)}\n[… contenu joint tronqué]`;
  return { texte: texte.trim(), joint, nbUtilisateur: utilisateur.length, premier: texteDe(utilisateur[0]).trim(), dernier };
}

/**
 * Tâches de fond d'Open WebUI (titre, étiquettes, suggestions, recherches) : leur consigne commence par « ### Task: » et
 * contient l'historique dans <chat_history>. Réponse locale, sans IA ; jamais envoyées aux agents. null sinon.
 * @param {string} texte
 */
export function tacheDeFond(texte) {
  if (!/^\s*###\s*Task:/i.test(texte) || !texte.includes('<chat_history>')) return null;
  const consigne = texte.slice(0, texte.indexOf('<chat_history>'));
  if (/follow_ups/.test(consigne)) return '{"follow_ups": []}';
  if (/"tags"/.test(consigne)) return '{"tags": []}';
  if (/"queries"/.test(consigne)) return '{"queries": []}';
  if (/title/i.test(consigne)) {
    const historique = /<chat_history>([\s\S]*?)<\/chat_history>/.exec(texte)?.[1] ?? '';
    return JSON.stringify({ title: titreDe(/^\s*USER:\s*(.+)$/m.exec(historique)?.[1] ?? '') });
  }
  return '';
}

const MOTS_DE_LIAISON = /\s+(?:le|la|les|l[’']|un|une|des|du|de|d[’']|et|ou|à|au|aux|en|pour|sur|par|avec|dans|que|qui)$/i;

/** Titre d'une discussion : la première phrase du fondateur, 60 caractères au plus, coupée entre deux mots. */
function titreDe(phrase) {
  let titre = phrase.replace(/[«»"“”]/g, '').trim().replace(/[\s.,;:!?…]+$/, '');
  if (titre.length > 60) {
    titre = titre.slice(0, 61);
    const espace = titre.lastIndexOf(' ');
    titre = titre.slice(0, espace > 20 ? espace : 60);
    while (MOTS_DE_LIAISON.test(titre)) titre = titre.replace(MOTS_DE_LIAISON, '');
    titre = titre.replace(/[\s,;:]+$/, '');
  }
  return titre ? titre[0].toUpperCase() + titre.slice(1) : 'Discussion avec l’équipe';
}

/**
 * Ce que demande un message à l'interlocuteur « Équipe » (règles, sans IA). `agents` : { id, name, slug }.
 * @returns {{ type: 'etat' } | { type: 'oui' } | { type: 'non' } | { type: 'pause' | 'reprise' | 'arret', agentId: string, nom: string } | { type: 'inconnu', raison: string }}
 */
export function intentionEquipe(texte, agents) {
  const t = sansAccents(texte).trim();
  if (/^(oui|ok|confirme|vas-y|go)\b/.test(t)) return { type: 'oui' };
  if (/^(non|annule)\b/.test(t)) return { type: 'non' };
  const type = /\b(pause|suspend)/.test(t) ? 'pause'
    : /\b(reprend|reprends|relance|reactive|redemarre)/.test(t) ? 'reprise'
      : /\b(arrete|stoppe|stop)\b/.test(t) ? 'arret'
        : null;
  if (!type) return { type: 'etat' };
  const candidats = agents
    .map((agent) => {
      const formes = [sansAccents(agent.name), agent.slug, sansAccents(agent.name).replace(/\s*&\s*/g, ' '), sansAccents(agent.name).split(/\s+/)[0]].filter(Boolean);
      const trouvee = formes.find((forme) => forme.length >= 2 && t.includes(forme));
      return trouvee ? { agent, longueur: trouvee.length } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.longueur - a.longueur);
  if (!candidats.length) return { type: 'inconnu', raison: 'Quel agent ? Donne son nom.' };
  return { type, agentId: candidats[0].agent.id, nom: candidats[0].agent.name };
}

/** Pourquoi un agent ne prendra pas la demande (en pause, retenu par Paperclip), ou null. */
function empechement(agent) {
  if (agent.status === 'paused') return `${agent.name} est en pause : il ne prendra pas cette demande tant qu’il n’est pas relancé (interlocuteur « Équipe » : « reprends ${agent.name} »).`;
  if (agent.lifecycleError) return `Paperclip retient ${agent.name} : ${agent.lifecycleError}`;
  return null;
}

/** Une ligne lisible pour une ligne de sortie d'un moteur (OpenCode et Codex en JSON), ou null. */
function ligneLisible(ligne, suivi) {
  if (ligne.startsWith('[aumatly] Créneau obtenu')) { suivi.creneau = true; return '▶ L’agent a commencé à travailler.'; }
  let evenement;
  try { evenement = JSON.parse(ligne); } catch { return null; }
  const court = (texte, borne = 160) => String(texte).replace(/\s+/g, ' ').trim().slice(0, borne);
  // OpenCode : { type: 'tool_use', part: { tool, state: { input } } }, { type: 'text', part: { text } }.
  if (evenement?.type === 'tool_use' && evenement.part?.tool) {
    const entree = evenement.part.state?.input ?? {};
    const detail = entree.filePath ?? entree.path ?? entree.command ?? entree.pattern ?? entree.url ?? entree.description ?? '';
    return `🔧 ${evenement.part.tool}${detail ? ` ${court(detail)}` : ''}`;
  }
  if (evenement?.type === 'text' && evenement.part?.text?.trim()) return `💬 ${court(evenement.part.text, 240)}`;
  if (evenement?.type === 'error') return `⚠️ ${court(evenement.error?.data?.message ?? evenement.error?.message ?? evenement.message ?? 'erreur', 240)}`;
  // Codex (exec --json) : { type: 'item.completed', item: { type: 'command_execution' | 'file_change' | … } }.
  const element = evenement?.type === 'item.completed' ? evenement.item : null;
  if (element?.type === 'command_execution' && element.command) return `🔧 commande ${court(element.command)}`;
  if (element?.type === 'file_change') return `✏️ ${court((element.changes ?? []).map((change) => change.path).join(', '))}`;
  if (element?.type === 'mcp_tool_call') return `🔧 ${court(`${element.server ?? ''} ${element.tool ?? ''}`)}`;
  return null;
}

/**
 * Crée le traitement des requêtes HTTP de la passerelle.
 * @param {{ call: (method: string, route: string, body?: unknown) => Promise<any>, societeId: string, projetId?: string | null,
 *   jeton: string, etat: { lire: () => any, ecrire: (etat: any) => void }, attendre?: (ms: number) => Promise<unknown>,
 *   maintenant?: () => number, delais?: { sondage?: number, reponse?: number, signe?: number },
 *   lienTache?: (identifiant: string) => string }} options
 */
export function creerPasserelle({
  call, societeId, projetId = null, jeton, etat: stockage,
  attendre = (ms) => new Promise((done) => setTimeout(done, ms)), maintenant = () => Date.now(), delais: reglages = {},
  lienTache = (identifiant) => `http://localhost:3100/issues/${identifiant}`,
}) {
  const delais = { sondage: 5_000, reponse: 25 * 60_000, signe: 20_000, ...reglages };

  async function equipe() {
    return list(await call('GET', `/api/companies/${enc(societeId)}/agents`), 'agents')
      .filter((agent) => agent.metadata?.aumatlySlug && agent.status !== 'terminated');
  }

  function modeles(agents) {
    const chef = agents.find((agent) => agent.metadata.aumatlySlug === 'decisionnaire');
    return [
      ...(chef ? [{ id: 'decisionnaire', name: 'Décisionnaire (chef de l’équipe)', agent: chef }] : []),
      { id: 'equipe', name: 'Équipe — qui fait quoi, pause et reprise' },
      ...agents.filter((agent) => agent !== chef).map((agent) => ({ id: `agent-${agent.metadata.aumatlySlug}`, name: agent.name, agent })),
    ];
  }

  const lire = () => ({ discussions: {}, actions: {}, ...(stockage.lire() ?? {}) });
  const garderDiscussion = (cle, discussion) => {
    const etat = lire();
    etat.discussions[cle] = discussion;
    stockage.ecrire(etat);
  };
  const libelle = (commentaire, discussion, noms) => (commentaire.authorAgentId === discussion.agentId
    ? commentaire.body
    : `**${noms.get(commentaire.authorAgentId) ?? 'Un autre agent'}** : ${commentaire.body}`);

  /** Commentaires des agents sur la tâche qui ne sont pas encore passés dans la discussion, du plus ancien au plus récent. */
  async function nouveaux(discussion) {
    const vus = new Set(discussion.vus);
    return list(await call('GET', `/api/issues/${enc(discussion.issueId)}/comments`), 'comments')
      .filter((commentaire) => commentaire.authorAgentId && !commentaire.deletedAt && !vus.has(commentaire.id))
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  }

  /** Nouvelles lignes du journal d'une séance, page par page à partir de la position déjà lue. */
  async function* journal(seance, suivi) {
    const runId = seance.runId ?? seance.id;
    if (suivi.runId !== runId) Object.assign(suivi, { runId, offset: 0, reste: {} });
    for (let page = 0; page < PAGES_JOURNAL; page++) {
      const lu = await call('GET', `/api/heartbeat-runs/${enc(runId)}/log?offset=${suivi.offset}&limitBytes=${PAGE_JOURNAL}`).catch(() => null);
      const contenu = String(lu?.content ?? '');
      if (!contenu) return;
      // Entrées complètes seulement : la dernière, coupée par la limite de la page, est relue au tour suivant ; une ligne
      // illisible (morceau d'une entrée plus longue qu'une page) est sautée.
      let pris = 0;
      for (const brute of contenu.split(/(?<=\n)/)) {
        let entree;
        try {
          entree = JSON.parse(brute);
        } catch {
          if (!brute.endsWith('\n')) break;
          pris += Buffer.byteLength(brute);
          continue;
        }
        pris += Buffer.byteLength(brute);
        const flux = String(entree.stream ?? 'stdout');
        const morceaux = `${suivi.reste[flux] ?? ''}${String(entree.chunk ?? '')}`.split('\n');
        suivi.reste[flux] = morceaux.pop() ?? '';
        for (const ligne of morceaux) {
          const lisible = ligneLisible(ligne.trim(), suivi);
          if (lisible) yield lisible;
        }
      }
      if (!pris && lu?.nextOffset !== undefined) pris = Buffer.byteLength(contenu);
      suivi.offset += pris;
      if (lu?.nextOffset === undefined || !pris) return;
    }
  }

  /**
   * Suit la tâche jusqu'à la réponse de l'agent : évènements { reflexion } (ce qu'il fait) et { contenu } (ses
   * commentaires, et ceux des collègues qui interviennent sur la tâche).
   */
  async function* suivre({ cle, discussion, agent, noms, arret, dejaEcrit }) {
    const debut = maintenant();
    let dernierSigne = maintenant();
    let aRepondu = false;
    let ecrit = dejaEcrit;
    const suivi = { runId: null, offset: 0, reste: {}, creneau: false };
    for (;;) {
      if (arret.demande) return;
      const recus = await nouveaux(discussion);
      if (recus.length) {
        const texte = recus.map((commentaire) => libelle(commentaire, discussion, noms)).join('\n\n');
        discussion.vus = [...discussion.vus, ...recus.map((commentaire) => commentaire.id)].slice(-500);
        discussion.dernierContenu = aRepondu ? `${discussion.dernierContenu}\n\n${texte}` : texte;
        discussion.enAttente = false;
        garderDiscussion(cle, discussion);
        yield { contenu: `${ecrit ? '\n\n' : ''}${texte}` };
        aRepondu = true;
        ecrit = true;
      }
      const seances = list(await call('GET', `/api/issues/${enc(discussion.issueId)}/runs`).catch(() => []), 'runs');
      const active = seances.find((seance) => ACTIFS.has(seance.status));
      if (active) {
        for await (const ligne of journal(active, suivi)) { dernierSigne = maintenant(); yield { reflexion: ligne }; }
      }
      if (aRepondu && !active) return;
      const issue = await call('GET', `/api/issues/${enc(discussion.issueId)}`).catch(() => null);
      if (!active && issue && ['done', 'cancelled', 'blocked'].includes(issue.status) && maintenant() - debut > delais.sondage) {
        const ratee = seances.find((seance) => seance.status === 'failed' || seance.errorCode);
        const pourquoi = ratee ? ` Sa dernière séance a échoué (${ratee.error ?? ratee.errorCode}).` : '';
        const statut = { done: 'terminée', cancelled: 'annulée', blocked: 'bloquée' }[issue.status];
        discussion.enAttente = false;
        garderDiscussion(cle, discussion);
        yield { contenu: `${ecrit ? '\n\n' : ''}${agent.name} a laissé la tâche ${discussion.identifier} ${statut}, sans commentaire.${pourquoi} Détail dans Paperclip : ${lienTache(discussion.identifier)}.` };
        return;
      }
      if (maintenant() - debut >= delais.reponse) break;
      if (maintenant() - dernierSigne >= delais.signe) {
        dernierSigne = maintenant();
        const minutes = Math.round((maintenant() - debut) / 60_000);
        const demarre = suivi.creneau && suivi.runId === (active?.runId ?? active?.id);
        yield {
          reflexion: !active ? `… ${agent.name} n’a pas encore commencé (${minutes} min).`
            : demarre ? `… ${agent.name} travaille (${minutes} min).`
              : `… ${agent.name} attend son tour : un agent à la fois sur ce Mac (${minutes} min).`,
        };
      }
      await attendre(delais.sondage);
    }
    discussion.enAttente = !aRepondu;
    garderDiscussion(cle, discussion);
    yield {
      contenu: aRepondu
        ? `\n\n(${agent.name} continue de travailler sur ${discussion.identifier} ; la suite s’affichera à ton prochain message.)`
        : `${ecrit ? '\n\n' : ''}${agent.name} travaille encore sur ${discussion.identifier}. Sa réponse s’affichera à ton prochain message ; elle est aussi dans Paperclip : ${lienTache(discussion.identifier)}.`,
    };
  }

  /** Discussion avec un agent : la tâche et ses commentaires dans Paperclip. */
  async function* discuter({ modele, cle, demande, agents, arret }) {
    const agent = modele.agent;
    const noms = new Map(agents.map((item) => [item.id, item.name]));
    const avecJoint = (texte) => (demande.joint ? `${texte}\n\n---\nContenu joint depuis le portail :\n${demande.joint}` : texte);
    let discussion = lire().discussions[cle];
    let dejaEcrit = false;
    const retenu = empechement(agent);
    if (retenu) yield { reflexion: `⏸ ${retenu}` };

    if (discussion && demande.nbUtilisateur === discussion.nbUtilisateur && demande.texte === discussion.dernierTexte) {
      // « Régénérer » dans le portail : rien n'est renvoyé à l'agent. Sa réponse si elle est là, sinon on attend encore.
      if (!discussion.enAttente && !(await nouveaux(discussion)).length) { yield { contenu: discussion.dernierContenu ?? '' }; return; }
    } else if (discussion) {
      discussion = { ...discussion, nbUtilisateur: demande.nbUtilisateur, dernierTexte: demande.texte };
      // Réponses arrivées après une attente coupée : montrées avant la suite.
      const tardives = await nouveaux(discussion);
      if (tardives.length) {
        discussion.vus = [...discussion.vus, ...tardives.map((commentaire) => commentaire.id)].slice(-500);
        yield { contenu: tardives.map((commentaire) => libelle(commentaire, discussion, noms)).join('\n\n') };
        dejaEcrit = true;
      }
      await call('POST', `/api/issues/${enc(discussion.issueId)}/comments`, { body: avecJoint(demande.texte), reopen: true });
      discussion.enAttente = true;
      garderDiscussion(cle, discussion);
      yield { reflexion: `Message ajouté à la tâche ${discussion.identifier} de ${agent.name}.` };
    } else {
      const premiereLigne = demande.texte.split('\n').map((ligne) => ligne.trim()).find(Boolean) ?? 'Demande';
      const titre = `Portail — ${premiereLigne.length > 90 ? `${premiereLigne.slice(0, 89)}…` : premiereLigne}`;
      const corps = {
        title: titre,
        description: [
          avecJoint(demande.texte),
          '',
          '---',
          'Demande du fondateur depuis le portail dev d’Aumatly. Réponds-lui en commentaire sur cette tâche : ton commentaire',
          's’affiche dans sa discussion. Passe la tâche à « done » quand le travail est fait, « blocked » avec la raison sinon.',
        ].join('\n'),
        status: 'todo', priority: 'high', assigneeAgentId: agent.id, ...(projetId ? { projectId: projetId } : {}),
      };
      let issue = await call('POST', `/api/companies/${enc(societeId)}/issues`, corps);
      // Paperclip rend la tâche ouverte de même titre au lieu d'en créer une : titre rendu unique.
      if (issue?.deduplicated) issue = await call('POST', `/api/companies/${enc(societeId)}/issues`, { ...corps, title: `${titre} (${new Date(maintenant()).toISOString().slice(0, 16).replace('T', ' ')})` });
      discussion = {
        issueId: issue.id, identifier: issue.identifier ?? issue.id, agentId: agent.id, vus: [],
        nbUtilisateur: demande.nbUtilisateur, dernierTexte: demande.texte, dernierContenu: '', enAttente: true,
      };
      garderDiscussion(cle, discussion);
      yield { reflexion: `Tâche ${discussion.identifier} créée pour ${agent.name} (${lienTache(discussion.identifier)}).` };
    }
    yield* suivre({ cle, discussion, agent, noms, arret, dejaEcrit });
  }

  /** Interlocuteur « Équipe » : réponses sans IA. */
  async function* controler({ cle, texte, agents }) {
    const noms = agents.map((agent) => ({ id: agent.id, name: agent.name, slug: agent.metadata.aumatlySlug }));
    const intention = intentionEquipe(texte, noms);
    const etat = lire();
    if (intention.type === 'oui' || intention.type === 'non') {
      const action = etat.actions[cle];
      delete etat.actions[cle];
      stockage.ecrire(etat);
      if (!action || maintenant() - action.le > 10 * 60_000) { yield { contenu: 'Rien à confirmer. Dis par exemple « mets la développeuse web en pause ».' }; return; }
      if (intention.type === 'non') { yield { contenu: `D’accord, rien n’est changé pour « ${action.nom} ».` }; return; }
      if (action.type === 'pause') {
        await call('POST', `/api/agents/${enc(action.agentId)}/pause`, {});
        yield { contenu: `« ${action.nom} » est en pause : il ne prend plus de travail jusqu’à ce que tu dises « reprends ${action.nom} ».` };
      } else if (action.type === 'reprise') {
        await call('POST', `/api/agents/${enc(action.agentId)}/resume`, {});
        yield { contenu: `« ${action.nom} » reprend le travail.` };
      } else {
        const seances = list(await call('GET', `/api/companies/${enc(societeId)}/heartbeat-runs?agentId=${enc(action.agentId)}&limit=20&summary=true`), 'runs')
          .filter((seance) => ACTIFS.has(seance.status));
        for (const seance of seances) await call('POST', `/api/heartbeat-runs/${enc(seance.id ?? seance.runId)}/cancel`, {});
        yield { contenu: seances.length ? `Séance de « ${action.nom} » arrêtée.` : `« ${action.nom} » n’avait pas de séance en cours.` };
      }
      return;
    }
    if (intention.type === 'inconnu') { yield { contenu: intention.raison }; return; }
    if (intention.type !== 'etat') {
      etat.actions[cle] = { ...intention, le: maintenant() };
      stockage.ecrire(etat);
      const quoi = { pause: 'mettre en pause', reprise: 'faire reprendre', arret: 'arrêter la séance en cours de' }[intention.type];
      yield { contenu: `Je vais ${quoi} « ${intention.nom} ». Réponds « oui » pour confirmer, « non » pour annuler.` };
      return;
    }
    const [taches, seances] = await Promise.all([
      call('GET', `/api/companies/${enc(societeId)}/issues?status=in_progress,blocked`).then((reponse) => list(reponse, 'issues')),
      call('GET', `/api/companies/${enc(societeId)}/heartbeat-runs?limit=50&summary=true`).then((reponse) => list(reponse, 'runs')).catch(() => []),
    ]);
    const lignes = agents.map((agent) => {
      const enCours = taches.find((tache) => tache.assigneeAgentId === agent.id && tache.status === 'in_progress');
      const seance = seances.find((item) => item.agentId === agent.id && ACTIFS.has(item.status) && item.startedAt);
      const depuis = seance ? Math.max(0, Math.round((maintenant() - Date.parse(seance.startedAt)) / 60_000)) : null;
      return `- ${agent.name} — ${STATUTS[agent.status] ?? agent.status}${enCours ? ` — ${enCours.identifier} « ${enCours.title} »` : ''}`
        + `${depuis !== null ? ` — séance depuis ${depuis} min` : ''}${agent.lifecycleError ? ` — retenu par Paperclip : ${agent.lifecycleError}` : ''}`;
    });
    const bloquees = taches.filter((tache) => tache.status === 'blocked').map((tache) => tache.identifier);
    yield {
      contenu: [
        `**Équipe Aumatly — ${agents.length} agents**`,
        '',
        ...lignes,
        ...(bloquees.length ? ['', `Tâches bloquées : ${bloquees.join(', ')}.`] : []),
        '',
        'Tu peux dire : « mets <agent> en pause », « reprends <agent> », « arrête la séance de <agent> ».',
      ].join('\n'),
    };
  }

  return async function traiter(req, res) {
    // Discussion arrêtée dans le portail (bouton stop, onglet fermé) : on cesse de suivre la tâche.
    const arret = { demande: false };
    res.on('close', () => { if (!res.writableFinished) arret.demande = true; });
    try {
      if (req.headers.authorization !== `Bearer ${jeton}`) {
        res.writeHead(401, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Jeton du portail manquant ou faux.' } }));
        return;
      }
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (req.method === 'GET' && url.pathname === '/v1/models') {
        const liste = modeles(await equipe());
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ object: 'list', data: liste.map((m) => ({ id: m.id, object: 'model', created: 0, owned_by: 'aumatly', name: m.name })) }));
        return;
      }
      if (req.method !== 'POST' || url.pathname !== '/v1/chat/completions') {
        res.writeHead(404, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Route inconnue.' } }));
        return;
      }
      let brut = '';
      for await (const morceau of req) brut += morceau;
      const requete = JSON.parse(brut || '{}');
      const demande = lireDemande(Array.isArray(requete.messages) ? requete.messages : []);
      const cle = String(req.headers['x-openwebui-chat-id'] ?? '') || createHash('sha256').update(`${requete.model}\n${demande.premier}`).digest('hex').slice(0, 24);
      const enFlux = requete.stream === true;
      const id = `chatcmpl-${randomBytes(8).toString('hex')}`;
      const cree = Math.floor(maintenant() / 1000);
      const morceauSse = (delta, fin = null) => `data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created: cree, model: requete.model, choices: [{ index: 0, delta, finish_reason: fin }] })}\n\n`;

      let evenements;
      const fond = tacheDeFond(demande.dernier);
      if (fond !== null) {
        evenements = (async function* () { yield { contenu: fond }; })();
      } else {
        const agents = await equipe();
        if (requete.model === 'equipe') {
          evenements = controler({ cle, texte: demande.texte, agents });
        } else {
          const modele = modeles(agents).find((m) => m.id === requete.model && m.agent);
          if (!modele) {
            res.writeHead(404, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ error: { message: `Agent inconnu : ${requete.model}` } }));
            return;
          }
          evenements = discuter({ modele, cle: `${requete.model}:${cle}`, demande, agents, arret });
        }
      }

      if (enFlux) {
        res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', connection: 'keep-alive' });
        res.write(morceauSse({ role: 'assistant' }));
        for await (const evenement of evenements) {
          if (arret.demande) return;
          if (evenement.reflexion) res.write(morceauSse({ reasoning_content: `${evenement.reflexion}\n` }));
          if (evenement.contenu) res.write(morceauSse({ content: evenement.contenu }));
        }
        res.write(morceauSse({}, 'stop'));
        res.end('data: [DONE]\n\n');
        return;
      }
      let contenu = '';
      for await (const evenement of evenements) if (evenement.contenu) contenu += evenement.contenu;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ id, object: 'chat.completion', created: cree, model: requete.model, choices: [{ index: 0, message: { role: 'assistant', content: contenu }, finish_reason: 'stop' }] }));
    } catch (cause) {
      if (!res.headersSent) {
        res.writeHead(502, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: `Paperclip ne répond pas comme prévu : ${cause instanceof Error ? cause.message : cause}` } }));
      } else {
        res.end();
      }
    }
  };
}

/** État du portail (jeton, discussions) : ~/.aumatly/portail.json, lisible par le seul utilisateur du Mac. */
export function lireEtatPortail(chemin = ETAT_PORTAIL) {
  try { return JSON.parse(readFileSync(chemin, 'utf8')); } catch { return {}; }
}

export function ecrireEtatPortail(etat, chemin = ETAT_PORTAIL) {
  mkdirSync(path.dirname(chemin), { recursive: true });
  const provisoire = `${chemin}.${process.pid}.tmp`;
  writeFileSync(provisoire, `${JSON.stringify(etat, null, 2)}\n`, { mode: 0o600 });
  renameSync(provisoire, chemin);
}

/** Jeton du portail : créé une fois, gardé dans l'état du portail ; Open WebUI le présente à chaque requête. */
export function jetonPortail(chemin = ETAT_PORTAIL) {
  const etat = lireEtatPortail(chemin);
  if (typeof etat.jeton === 'string' && etat.jeton.length >= 32) return etat.jeton;
  const jeton = randomBytes(24).toString('hex');
  ecrireEtatPortail({ ...etat, jeton }, chemin);
  return jeton;
}

async function main() {
  const { client, lireEtat } = await import('../paperclip-import.mjs');
  const { avecReprise } = await import('./banc-moteurs.mjs');
  const api = (process.env.PAPERCLIP_API_URL || 'http://127.0.0.1:3100').replace(/\/+$/, '');
  // Paperclip relancé par « Démarrer Aumatly » s'il s'arrête : les lectures attendent son retour (5 minutes au plus).
  const call = avecReprise(client({ api, apiKey: process.env.PAPERCLIP_API_KEY }).call);
  const societeId = lireEtat().societe;
  if (!societeId) throw new Error('Équipe introuvable : lancez d’abord « Démarrer Aumatly ».');
  const projets = list(await call('GET', `/api/companies/${enc(societeId)}/projects`).catch(() => []), 'projects');
  const projet = projets.find((item) => item.name === 'Produit Aumatly') ?? null;
  const societe = list(await call('GET', '/api/companies'), 'companies').find((item) => item.id === societeId);
  const prefixe = societe?.issuePrefix ?? 'AUMA';
  const port = Number(process.env.AUMATLY_PORTAIL_PORT || PORT_PASSERELLE);
  const jeton = jetonPortail();
  const traiter = creerPasserelle({
    call, societeId, projetId: projet?.id ?? null, jeton,
    // Le jeton reste dans le fichier : seules les discussions et les confirmations en attente sont réécrites.
    etat: { lire: () => lireEtatPortail(), ecrire: ({ discussions, actions }) => ecrireEtatPortail({ ...lireEtatPortail(), discussions, actions }) },
    lienTache: (identifiant) => `${api.replace('127.0.0.1', 'localhost')}/${prefixe}/issues/${identifiant}`,
  });
  createServer((req, res) => { void traiter(req, res); }).listen(port, '127.0.0.1', () => {
    console.log(`Passerelle du portail prête : http://127.0.0.1:${port}/v1 (équipe ${prefixe}).`);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((cause) => {
    console.error(cause instanceof Error ? cause.message : cause);
    process.exit(1);
  });
}
