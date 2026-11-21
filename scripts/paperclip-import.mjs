#!/usr/bin/env node
// Installe et tient à jour l'équipe d'agents d'Aumatly (dossier paperclip/aumatly) dans Paperclip.
//
//   npm run agents:paperclip -- --activer        met l'équipe en route : import la première fois, mise à jour en place
//                                                quand le paquet change (consignes, compétences, agents manquants),
//                                                réveils et droits de recrutement selon le paquet. « Démarrer Aumatly »
//                                                le fait à chaque lancement.
//   npm run agents:paperclip                     importe une nouvelle société « Aumatly », sans autre réglage
//   npm run agents:paperclip -- --apercu         montre ce qui serait créé, sans rien créer
//   npm run agents:paperclip -- --brancher       fait travailler la société existante (PAPERCLIP_COMPANY_ID) sur la
//                                                branche du paquet (plan-de-controle), sans rien recréer
//   npm run agents:paperclip -- --json > x.json  écrit la demande d'import (pour un autre outil)
//
// Paperclip doit tourner sur ce poste (http://localhost:3100) ou à l'adresse PAPERCLIP_API_URL.
// PAPERCLIP_API_KEY n'est utile que pour un Paperclip en mode authentifié.

// Réglages Paperclip du .env d'Aumatly (PAPERCLIP_API_URL, PAPERCLIP_API_KEY, PAPERCLIP_COMPANY_ID), s'il existe.
import 'dotenv/config';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENV_OPENCODE, SOCIETE_BANC, classeDuModele, reglagesDifferent } from './agents/moteurs.mjs';
import { PROTOCOLE_PAPERCLIP } from './agents/protocole.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'paperclip', 'aumatly');
/** Ce que la dernière mise en route a laissé (société, version du paquet) : propre à cet ordinateur. */
export const ETAT_EQUIPE = path.join(homedir(), '.aumatly', 'equipe.json');

async function listFiles(dir, prefix = '') {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...(await listFiles(path.join(dir, entry.name), relative)));
    else if (entry.isFile()) files.push(relative);
  }
  return files;
}

/**
 * Les fichiers du paquet, chemin relatif → contenu texte.
 * @returns {Promise<Record<string, string>>}
 */
export async function packageFiles(root = ROOT) {
  /** @type {Record<string, string>} */
  const files = {};
  for (const relative of await listFiles(root)) files[relative] = await readFile(path.join(root, relative), 'utf8');
  return files;
}

/**
 * Branche sur laquelle travaille le projet « Produit Aumatly » (réglage `repoRef` du paquet).
 * @param {Record<string, string>} files
 */
export function packageRef(files) {
  const match = /^\s*repoRef:\s*"([^"]+)"/m.exec(files['.paperclip.yaml'] ?? '');
  if (!match) throw new Error('paperclip/aumatly/.paperclip.yaml ne précise pas la branche (repoRef).');
  return match[1];
}

/**
 * Lit le YAML du paquet : tables, listes, textes entre guillemets (échappements JSON), nombres, booléens. C'est le
 * sous-ensemble qu'écrit le paquet ; une ligne hors de ce sous-ensemble est une erreur, jamais une devinette.
 * @param {string} text
 * @returns {Record<string, unknown>}
 */
export function lireYaml(text) {
  const lines = [];
  for (const raw of text.split('\n')) {
    const content = raw.trim();
    if (!content || content.startsWith('#')) continue;
    lines.push({ indent: raw.length - raw.trimStart().length, text: content });
  }
  let i = 0;
  const KEY = /^("(?:[^"\\]|\\.)*"|[^":]+):(?:\s+(.*))?$/;
  const scalar = (value) => {
    if (value.startsWith('"')) return JSON.parse(value);
    if (value === 'true') return true;
    if (value === 'false') return false;
    if (value === 'null' || value === '~') return null;
    if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
    return value;
  };
  const block = (indent) => (lines[i]?.text.startsWith('- ') ? list(indent) : map(indent));
  function map(indent) {
    const out = {};
    while (i < lines.length && lines[i].indent === indent && !lines[i].text.startsWith('- ')) {
      const match = KEY.exec(lines[i].text);
      if (!match) throw new Error(`YAML du paquet illisible : « ${lines[i].text} »`);
      const key = match[1].startsWith('"') ? JSON.parse(match[1]) : match[1].trim();
      i += 1;
      if (match[2]) out[key] = scalar(match[2]);
      else out[key] = i < lines.length && lines[i].indent > indent ? block(lines[i].indent) : null;
    }
    if (i < lines.length && lines[i].indent > indent) throw new Error(`YAML du paquet mal aligné : « ${lines[i].text} »`);
    return out;
  }
  function list(indent) {
    const out = [];
    while (i < lines.length && lines[i].indent === indent && lines[i].text.startsWith('- ')) {
      const rest = lines[i].text.slice(2).trim();
      if (KEY.test(rest) && !rest.startsWith('"')) {
        lines[i] = { indent: indent + 2, text: rest };
        out.push(map(indent + 2));
      } else {
        out.push(scalar(rest));
        i += 1;
      }
    }
    return out;
  }
  return map(0);
}

/**
 * En-tête YAML et corps d'un fichier Markdown du paquet ; le corps est ce que Paperclip garde comme consignes.
 * @param {string} text
 */
export function separerEntete(text) {
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (!match) return { entete: {}, corps: text };
  return { entete: lireYaml(match[1]), corps: text.slice(match[0].length).replace(/^\s+/, '') };
}

/**
 * Les agents du paquet, avec ce qu'il faut pour les créer ou les mettre à jour dans Paperclip.
 * @param {Record<string, string>} files
 */
export function agentsDuPaquet(files) {
  const reglages = /** @type {{ agents?: Record<string, any> }} */ (lireYaml(files['.paperclip.yaml'] ?? ''));
  const agents = [];
  for (const [chemin, contenu] of Object.entries(files)) {
    const match = /^agents\/([^/]+)\/AGENTS\.md$/.exec(chemin);
    if (!match) continue;
    const slug = match[1];
    const { entete, corps } = separerEntete(contenu);
    const r = reglages.agents?.[slug] ?? {};
    agents.push({
      slug,
      nom: String(entete.name ?? slug),
      titre: typeof entete.title === 'string' ? entete.title : null,
      responsable: typeof entete.reportsTo === 'string' ? entete.reportsTo : null,
      competences: Array.isArray(entete.skills) ? entete.skills.map(String) : [],
      role: r.role ?? 'general',
      icone: r.icon ?? null,
      capacites: r.capabilities ?? null,
      adaptateur: r.adapter?.type ?? null,
      config: r.adapter?.config ?? {},
      reveil: r.runtime?.heartbeat ?? null,
      recrute: (r.permissionGrants ?? []).some((grant) => grant?.permissionKey === 'agents:create'),
      // Le protocole Paperclip concret, à la fin des consignes de chaque agent (scripts/agents/protocole.mjs).
      instructions: `${corps.trimEnd()}\n\n${PROTOCOLE_PAPERCLIP}`,
    });
  }
  return agents.sort((a, b) => a.slug.localeCompare(b.slug));
}

/**
 * Empreinte du paquet : elle ne change qu'avec son contenu (protocole Paperclip compris), et décide s'il faut mettre
 * l'équipe à jour.
 * @param {Record<string, string>} files
 * @param {string} [protocole]
 */
export function versionPaquet(files, protocole = PROTOCOLE_PAPERCLIP) {
  const hash = createHash('sha256');
  for (const name of Object.keys(files).sort()) hash.update(`${name}\0${files[name]}\0`);
  hash.update(`protocole\0${protocole}`);
  return hash.digest('hex').slice(0, 16);
}

// Compétences de fonctionnement fournies par Paperclip (API des tâches, tableau de bord, plans, mémoire).
// Paperclip ne les donne qu'aux agents qui les demandent ; elles ne font pas partie du paquet.
const PAPERCLIP_SKILLS = {
  equipe: ['paperclipai/paperclip/paperclip', 'paperclipai/paperclip/para-memory-files'],
  responsables: [
    'paperclipai/paperclip/paperclip',
    'paperclipai/paperclip/paperclip-board',
    'paperclipai/paperclip/paperclip-converting-plans-to-tasks',
    'paperclipai/paperclip/para-memory-files',
  ],
};
const RESPONSABLES = new Set(['decisionnaire', 'directrice-technique', 'produit-ux', 'qa-recette', 'croissance', 'securite-conformite']);

/** @param {string} slug */
export function paperclipSkillsFor(slug) {
  return RESPONSABLES.has(slug) ? PAPERCLIP_SKILLS.responsables : PAPERCLIP_SKILLS.equipe;
}

/**
 * Demande d'import Paperclip (format agentcompanies/v1 en ligne).
 * @param {Record<string, string>} files
 */
export function importRequest(files, { companyName = 'Aumatly' } = {}) {
  return {
    source: { type: 'inline', files, expectedFileCount: Object.keys(files).length },
    include: { company: true, agents: true, projects: true, issues: true, skills: true },
    target: { mode: 'new_company', newCompanyName: companyName },
    collisionStrategy: 'rename',
    // Équipe ouverte (décision du fondateur, 14 nov. 2026) : les routines tournent dès l'import.
    pauseAutomations: false,
  };
}

/**
 * Accès à l'API de Paperclip.
 * @param {{ api?: string, apiKey?: string }} [options]
 */
export function client({ api = process.env.PAPERCLIP_API_URL || 'http://localhost:3100', apiKey = process.env.PAPERCLIP_API_KEY } = {}) {
  const base = api.replace(/\/+$/, '');
  const headers = { 'content-type': 'application/json', accept: 'application/json' };
  if (apiKey) headers.authorization = `Bearer ${apiKey}`;
  async function call(method, route, body) {
    let response;
    try {
      response = await fetch(`${base}${route}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch {
      throw Object.assign(new Error(`Paperclip ne répond pas sur ${base}. Lancez-le (npx paperclipai run) puis recommencez.`), { code: 'paperclip_injoignable' });
    }
    const result = await response.json().catch(() => null);
    if ((response.status === 401 || response.status === 403) && !apiKey) {
      throw new Error(`Paperclip demande une clé (${response.status}) : créez une clé Board (pcp_board_…) dans Paperclip et mettez-la dans PAPERCLIP_API_KEY (.env).`);
    }
    if (!response.ok) throw new Error(`Paperclip a refusé ${method} ${route} (${response.status}) : ${result?.error ?? result?.message ?? 'réponse illisible'}`);
    return result;
  }
  return { api: base, call };
}

const list = (value, key) => (Array.isArray(value) ? value : Array.isArray(value?.[key]) ? value[key] : []);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const enc = encodeURIComponent;
/** Noms de secret où Paperclip cherche le jeton GitHub qui lui permet de cloner un dépôt privé. */
const GITHUB_TOKEN_NAMES = ['GITHUB_TOKEN', 'GH_TOKEN', 'PAPERCLIP_GITHUB_TOKEN'];
/** Ajouts propres au lancement : vérification patiente (modèle local lent au premier appel). */
const LANCEMENT = { helloProbeTimeoutSec: 300 };
// Agent de l'équipe ouverte : marqué par la mise en route (aumatlySlug), quel que soit son moteur ; ou, avant ce marquage,
// sous OpenCode avec un modèle du routeur d'Aumatly.
const isOpenTeamAgent = (agent) => Boolean(agent.metadata?.aumatlySlug)
  || (agent.adapterType === 'opencode_local' && String(agent.adapterConfig?.model ?? '').startsWith('aumatly/'));
const skillsFor = (member, companyId) => [...member.competences.map((skill) => `company/${companyId}/${skill}`), ...paperclipSkillsFor(member.slug)];

/**
 * Compétences du paquet : celles qui ont changé (ou manquent) sont réimportées en place. Paperclip garde les
 * compétences importées en lecture seule ; seul un import « replace » vers la société existante les remplace, sans
 * toucher aux agents, aux projets ni aux tâches, et en gardant leur identifiant (les agents les gardent).
 */
async function syncSkills({ call, files, companyId, log }) {
  const existing = list(await call('GET', `/api/companies/${enc(companyId)}/skills`), 'skills');
  const changed = new Set();
  for (const [chemin, contenu] of Object.entries(files)) {
    const match = /^skills\/([^/]+)\/(.+)$/.exec(chemin);
    if (!match || changed.has(match[1])) continue;
    const [, slug, file] = match;
    const skill = existing.find((item) => item.slug === slug && String(item.key ?? '').startsWith('company/'));
    const current = skill
      ? await call('GET', `/api/companies/${enc(companyId)}/skills/${enc(skill.id)}/files?path=${enc(file)}`).catch(() => null)
      : null;
    if ((current?.content ?? '').trimEnd() !== contenu.trimEnd()) changed.add(slug);
  }
  if (!changed.size) return;
  const picked = Object.fromEntries(Object.entries(files).filter(([chemin]) => chemin === 'COMPANY.md' || [...changed].some((slug) => chemin.startsWith(`skills/${slug}/`))));
  await call('POST', '/api/companies/import', {
    source: { type: 'inline', files: picked, expectedFileCount: Object.keys(picked).length },
    include: { company: false, agents: false, projects: false, issues: false, skills: true },
    target: { mode: 'existing_company', companyId },
    collisionStrategy: 'replace',
  });
  log(`↻ Compétences mises à jour : ${[...changed].join(', ')}.`);
}

/** Agents du paquet déjà dans Paperclip : consignes et compétences à jour ; les manquants sont recréés, responsables d'abord. */
async function syncAgents({ call, team, companyId, bySlug, opencode, log }) {
  for (const member of team) {
    const agent = bySlug.get(member.slug);
    if (!agent) continue;
    const current = await call('GET', `/api/agents/${enc(agent.id)}/instructions-bundle/file?path=AGENTS.md`).catch(() => null);
    if ((current?.content ?? '').trimEnd() !== member.instructions.trimEnd()) {
      await call('PUT', `/api/agents/${enc(agent.id)}/instructions-bundle/file`, { path: 'AGENTS.md', content: member.instructions });
      log(`↻ Consignes de ${member.nom} mises à jour.`);
    }
    const assigned = await call('GET', `/api/agents/${enc(agent.id)}/skills`).catch(() => null);
    const missing = skillsFor(member, companyId).filter((skill) => !(assigned?.desiredSkills ?? []).includes(skill));
    if (missing.length) await call('POST', `/api/agents/${enc(agent.id)}/skills/sync`, { mode: 'add', desiredSkills: missing }).catch(() => {});
  }
  let pending = team.filter((member) => !bySlug.has(member.slug));
  while (pending.length) {
    const ready = pending.filter((member) => !member.responsable || bySlug.has(member.responsable) || !team.some((m) => m.slug === member.responsable));
    if (!ready.length) break;
    for (const member of ready) {
      const created = await call('POST', `/api/companies/${enc(companyId)}/agents`, {
        name: member.nom, role: member.role, title: member.titre, icon: member.icone,
        reportsTo: member.responsable ? bySlug.get(member.responsable)?.id ?? null : null,
        capabilities: member.capacites, adapterType: member.adaptateur,
        adapterConfig: { ...member.config, ...LANCEMENT, ...(opencode ? { command: opencode } : {}) },
        runtimeConfig: member.reveil ? { heartbeat: member.reveil } : {},
        instructionsBundle: { entryFile: 'AGENTS.md', files: { 'AGENTS.md': member.instructions } },
        desiredSkills: skillsFor(member, companyId),
        permissions: { canCreateAgents: member.recrute },
        metadata: { aumatlySlug: member.slug },
      });
      bySlug.set(member.slug, created);
      log(`+ ${member.nom} ajouté(e) à l’équipe.`);
    }
    pending = pending.filter((member) => !ready.includes(member));
  }
}

/**
 * Met l'équipe en route dans Paperclip et rend le nouvel état à garder (ETAT_EQUIPE).
 * - Première fois : import de la société ouverte, puis archivage des anciennes équipes « Aumatly » sous Claude.
 * - Paquet modifié : mise à jour en place (consignes, compétences, agents manquants) ; la société, ses tâches et ses
 *   échanges restent. Le dépôt fait foi : une consigne changée dans le dépôt remplace celle de Paperclip.
 * - Paquet inchangé : aucune écriture (une pause décidée dans Paperclip est respectée).
 * - `pause` (EQUIPE_AGENTS=pause) : société en pause ; relancée quand la consigne disparaît, si c'est Aumatly qui
 *   l'avait mise en pause.
 */
/**
 * Modèle d'OpenCode pour un agent, d'après ce qu'OpenCode voit vraiment (`GET …/adapters/opencode_local/models`) :
 * le modèle du paquet (routeur d'Aumatly) s'il est listé ; sinon le modèle préparé d'Ollama (OpenCode 2 ignore les
 * fournisseurs déclarés à l'ancienne, 15 nov. 2026) ; liste indisponible : le dernier réglage valable.
 * @param {string | undefined} voulu
 * @param {string[] | null} disponibles
 * @param {string | undefined} actuel
 */
export function modeleOpencode(voulu, disponibles, actuel) {
  if (!disponibles?.length) return actuel ?? voulu;
  if (voulu && disponibles.includes(voulu)) return voulu;
  const local = ['ollama/aumatly-local:latest', 'ollama/aumatly-local'].find((id) => disponibles.includes(id));
  return local ?? voulu;
}

/**
 * État de vie d'un agent. Paperclip 2026.1106.0 garde `lifecycleState` en base sans le renvoyer par l'API des agents :
 * on le déduit alors de `status` (« idle » ou « running » : prêt).
 * @param {any} agent
 */
export function etatAgent(agent) {
  if (!agent) return 'absent';
  if (agent.lifecycleState) return agent.lifecycleState;
  if (['paused', 'error', 'terminated', 'pending_approval'].includes(agent.status)) return agent.status;
  return 'ready';
}

/**
 * `moteurs` (scripts/agents/moteurs.mjs) : moteur choisi par classe de travail d'après le banc d'essai, et réglages
 * Paperclip de chaque moteur. Absent : toute l'équipe sous OpenCode, comme le paquet.
 * @param {{ call: (method: string, route: string, body?: unknown) => Promise<any>, files: Record<string, string>,
 *   etat?: Record<string, any>, pause?: boolean, opencode?: string | null, jetonGithub?: string | null,
 *   log?: (line: string) => void, companyName?: string,
 *   moteurs?: { choix: Record<string, string>, reglages: Record<string, { adapterType: string, adapterConfig: Record<string, unknown> }> } | null }} options
 */
export async function activerEquipe({ call, files, etat = {}, pause = false, opencode = null, jetonGithub = null, log = () => {}, companyName = 'Aumatly', moteurs = null }) {
  const version = versionPaquet(files);
  const team = agentsDuPaquet(files);
  const companies = list(await call('GET', '/api/companies'), 'companies');
  const alive = companies.filter((company) => company.status !== 'archived' && company.name !== SOCIETE_BANC);
  const agentsOf = async (id) => list(await call('GET', `/api/companies/${enc(id)}/agents`), 'agents');

  let company = alive.find((item) => item.id === etat.societe) ?? null;
  if (!company) {
    for (const candidate of alive.filter((item) => /^aumatly/i.test(item.name ?? ''))) {
      if ((await agentsOf(candidate.id)).some(isOpenTeamAgent)) { company = candidate; break; }
    }
  }
  const next = { ...etat };
  let importe = false;
  if (!company) {
    const result = await call('POST', '/api/companies/import', importRequest(files, { companyName }));
    for (const message of result?.errors ?? []) log(`! Paperclip : ${message}`);
    if (!result?.company?.id) throw new Error('Paperclip n’a pas créé la société de l’équipe.');
    company = { id: result.company.id, name: result.company.name ?? companyName, status: 'active' };
    importe = true;
    log(`✓ Équipe « ${company.name} » créée dans Paperclip (${team.length} agents).`);
    for (const agent of result.agents ?? []) {
      if (!agent.id || agent.action === 'skipped') continue;
      await call('POST', `/api/agents/${enc(agent.id)}/skills/sync`, { mode: 'add', desiredSkills: paperclipSkillsFor(agent.slug) })
        .catch(() => log(`! ${agent.slug} : compétences Paperclip à ajouter à la main.`));
    }
  }

  let agents = await agentsOf(company.id);
  const indexBySlug = () => {
    const bySlug = new Map();
    for (const member of team) {
      const agent = agents.find((item) => item.metadata?.aumatlySlug === member.slug)
        ?? agents.find((item) => item.name === member.nom && item.status !== 'terminated' && !item.metadata?.aumatlySlug);
      if (agent) bySlug.set(member.slug, agent);
    }
    return bySlug;
  };
  let bySlug = indexBySlug();
  // Ce qu'OpenCode voit vraiment décide du modèle de chaque agent (voir modeleOpencode) : un changement relance la mise à jour.
  const disponibles = await call('GET', `/api/companies/${enc(company.id)}/adapters/opencode_local/models`)
    .then((list) => (Array.isArray(list) ? list.map((item) => String(item?.id ?? item)) : null))
    .catch(() => null);
  const modeleDe = (member) => {
    if ((member.adaptateur ?? 'opencode_local') !== 'opencode_local') return member.config?.model;
    const agent = bySlug.get(member.slug);
    return modeleOpencode(member.config?.model, disponibles, agent?.adapterType === 'opencode_local' ? agent.adapterConfig?.model : undefined);
  };
  // Moteur et réglages voulus pour chaque agent : le moteur que le banc d'essai a choisi pour sa classe de travail,
  // sinon OpenCode avec les réglages du paquet.
  const voulu = (member) => {
    const classe = classeDuModele(member.config?.model);
    const choisi = classe ? moteurs?.choix?.[classe] : null;
    const reglage = choisi && choisi !== 'opencode' ? moteurs?.reglages?.[choisi] : null;
    if (reglage) return { adapterType: reglage.adapterType, adapterConfig: { ...reglage.adapterConfig, ...LANCEMENT } };
    const model = modeleDe(member);
    const adapterType = member.adaptateur ?? 'opencode_local';
    // Variables du paquet, plus celles de tout agent OpenCode d'Aumatly (patience face au modèle local, comme au banc).
    const env = adapterType === 'opencode_local' ? { ...(member.config?.env ?? {}), ...ENV_OPENCODE } : member.config?.env;
    return {
      adapterType,
      adapterConfig: { ...member.config, ...(model ? { model } : {}), ...(env ? { env } : {}), ...LANCEMENT, ...(opencode ? { command: opencode } : {}) },
    };
  };
  const empreinteReglages = createHash('sha256').update(JSON.stringify(team.map((member) => [member.slug, voulu(member)]))).digest('hex').slice(0, 16);
  const moteursAJour = team.every((member) => {
    const agent = bySlug.get(member.slug);
    if (!agent) return true;
    const { adapterType, adapterConfig } = voulu(member);
    return agent.adapterType === adapterType && agent.adapterConfig?.model === adapterConfig.model;
  });
  const upToDate = !importe && etat.version === version && etat.societe === company.id
    && (etat.opencode ?? null) === (opencode ?? null) && moteursAJour && (etat.empreinteReglages ?? null) === empreinteReglages;
  let misAJour = false;
  if (!upToDate) {
    if (!importe) {
      await syncSkills({ call, files, companyId: company.id, log });
      await syncAgents({ call, team, companyId: company.id, bySlug, opencode, log });
      agents = await agentsOf(company.id);
      bySlug = indexBySlug();
      misAJour = etat.version !== version;
    }
    for (const member of team) {
      const agent = bySlug.get(member.slug);
      if (!agent) continue;
      const patch = {};
      const heartbeat = { ...(agent.runtimeConfig?.heartbeat ?? {}), ...(member.reveil ?? {}) };
      if (member.reveil && !same(heartbeat, agent.runtimeConfig?.heartbeat)) patch.runtimeConfig = { ...(agent.runtimeConfig ?? {}), heartbeat };
      const { adapterType, adapterConfig } = voulu(member);
      if (agent.adapterType !== adapterType) {
        patch.adapterType = adapterType;
        patch.adapterConfig = adapterConfig;
      } else if (reglagesDifferent(agent.adapterConfig, adapterConfig)) patch.adapterConfig = adapterConfig;
      if (agent.metadata?.aumatlySlug !== member.slug) patch.metadata = { ...(agent.metadata ?? {}), aumatlySlug: member.slug };
      if (Object.keys(patch).length) await call('PATCH', `/api/agents/${enc(agent.id)}`, patch);
      if (agent.permissions?.canCreateAgents !== member.recrute || agent.permissions?.canAssignTasks !== true) {
        await call('PATCH', `/api/agents/${enc(agent.id)}/permissions`, { canCreateAgents: member.recrute, canAssignTasks: true });
      }
      if (importe && etatAgent(agent) === 'paused') await call('POST', `/api/agents/${enc(agent.id)}/resume`).catch(() => {});
    }
    // Anciennes équipes sous Claude : archivées (récupérables dans Paperclip), seulement une fois l'équipe ouverte en place.
    for (const old of alive.filter((item) => item.id !== company.id && /^aumatly/i.test(item.name ?? ''))) {
      const members = await agentsOf(old.id);
      if (members.length && members.every((member) => member.adapterType === 'claude_local' || member.status === 'terminated')) {
        await call('POST', `/api/companies/${enc(old.id)}/archive`);
        log(`↺ Ancienne équipe sous Claude « ${old.name} » archivée (récupérable dans Paperclip).`);
      }
    }
    next.version = version;
    next.societe = company.id;
    next.opencode = opencode ?? null;
    next.empreinteReglages = empreinteReglages;
  }

  const status = importe ? 'active' : company.status;
  if (pause && status !== 'paused') {
    await call('PATCH', `/api/companies/${enc(company.id)}`, { status: 'paused' });
    next.pauseAumatly = true;
    log('Équipe mise en pause dans Paperclip (EQUIPE_AGENTS=pause).');
  } else if (!pause && status === 'paused' && etat.pauseAumatly) {
    await call('PATCH', `/api/companies/${enc(company.id)}`, { status: 'active' });
    next.pauseAumatly = false;
    log('Équipe relancée (EQUIPE_AGENTS=pause retiré).');
  } else if (!pause && status !== 'paused' && next.pauseAumatly) {
    next.pauseAumatly = false;
  }

  // Le Décisionnaire est réveillé une fois par version du paquet, dès qu'il est prêt : il reprend le cap seul. « error »
  // n'est que l'issue de sa dernière séance (la cause a pu être corrigée depuis) : il est réveillé quand même.
  const ceo = bySlug.get('decisionnaire');
  if (!pause && ['ready', 'error'].includes(etatAgent(ceo)) && next.reveil !== version) {
    // Réveillé dans sa tâche ouverte du projet : Paperclip lui donne alors le dépôt cloné, pas un dossier de secours vide.
    const ouvertes = list(await call('GET', `/api/companies/${enc(company.id)}/issues?assigneeAgentId=${enc(ceo.id)}`).catch(() => []), 'issues')
      .filter((issue) => issue.assigneeAgentId === ceo.id && ['in_progress', 'todo'].includes(issue.status));
    const tache = ouvertes.find((issue) => issue.status === 'in_progress' && issue.projectId)
      ?? ouvertes.find((issue) => issue.projectId) ?? ouvertes[0];
    await call('POST', `/api/agents/${enc(ceo.id)}/wakeup`, {
      source: 'on_demand', triggerDetail: 'manual', idempotencyKey: `aumatly-equipe-${version}`,
      reason: 'Équipe mise en route depuis le dépôt Aumatly : lis les signaux et la mémoire de l’équipe, puis reprends le cap.',
      ...(tache ? { payload: { issueId: tache.id } } : {}),
    });
    next.reveil = version;
    log('Décisionnaire réveillé : l’équipe reprend le travail.');
  }

  // Dépôt privé : Paperclip ne clone qu'avec un jeton GitHub rangé dans les secrets de la société. Le jeton de .env
  // (AGENTS_GITHUB_TOKEN, posé par « Configurer l'équipe d'agents ») y est rangé, puis remplacé s'il change ; un secret
  // posé à la main dans Paperclip n'est jamais touché. L'état ne garde qu'une empreinte du jeton.
  let secrets = await call('GET', `/api/companies/${enc(company.id)}/secrets`).catch(() => null);
  const githubSecret = () => (Array.isArray(secrets) ? secrets.find((secret) => GITHUB_TOKEN_NAMES.includes(secret?.name) || GITHUB_TOKEN_NAMES.includes(secret?.key)) : undefined);
  if (jetonGithub && Array.isArray(secrets)) {
    const empreinte = createHash('sha256').update(jetonGithub).digest('hex').slice(0, 16);
    const existing = githubSecret();
    if (!existing) {
      const created = await call('POST', `/api/companies/${enc(company.id)}/secrets`, {
        name: 'GITHUB_TOKEN', value: jetonGithub,
        description: 'Jeton GitHub de l’équipe (dépôt Saas-Mariages.net), rangé par « Démarrer Aumatly » depuis .env.',
      });
      next.secretGithubId = created?.id ?? null;
      next.secretGithubEmpreinte = empreinte;
      secrets = [...secrets, { id: created?.id, name: 'GITHUB_TOKEN' }];
      log('✓ Jeton GitHub rangé dans les secrets de Paperclip : les agents peuvent cloner le dépôt.');
    } else if (existing.id === etat.secretGithubId && etat.secretGithubEmpreinte !== empreinte) {
      await call('POST', `/api/secrets/${enc(existing.id)}/rotate`, { value: jetonGithub });
      next.secretGithubEmpreinte = empreinte;
      log('↻ Jeton GitHub remplacé dans Paperclip.');
    }
  }
  const hasGithubToken = Array.isArray(secrets) ? Boolean(githubSecret()) : null;

  const members = team.map((member) => ({ slug: member.slug, nom: member.nom, agent: bySlug.get(member.slug) ?? null }));
  return {
    societe: { id: company.id, name: company.name },
    jetonGithub: hasGithubToken,
    importe,
    misAJour,
    version,
    etat: next,
    total: team.length,
    prets: members.filter((member) => etatAgent(member.agent) === 'ready').length,
    agents: members.map((member) => ({ slug: member.slug, nom: member.nom, id: member.agent?.id ?? null, etat: etatAgent(member.agent), erreur: member.agent?.lifecycleError ?? member.agent?.errorReason ?? null })),
  };
}

export const JETON_GITHUB_MANQUANT = '! Jeton GitHub absent : les agents ne peuvent pas cloner le dépôt privé. Double-clique sur « Configurer l’équipe d’agents » (dossier d’Aumatly, étape GitHub), puis relance Aumatly.';

export function lireEtat(chemin = ETAT_EQUIPE) {
  try { return JSON.parse(readFileSync(chemin, 'utf8')); } catch { return {}; }
}

export function ecrireEtat(etat, chemin = ETAT_EQUIPE) {
  mkdirSync(path.dirname(chemin), { recursive: true });
  writeFileSync(chemin, `${JSON.stringify(etat, null, 2)}\n`);
}

/** Société existante : le projet « Produit Aumatly » et ses dépôts git travaillent sur la branche du paquet. */
async function brancher(files) {
  const companyId = process.env.PAPERCLIP_COMPANY_ID?.trim();
  if (!companyId) throw new Error('PAPERCLIP_COMPANY_ID est requis pour --brancher (identifiant affiché lors de l’import).');
  const ref = packageRef(files);
  const { api, call } = client();
  const projects = list(await call('GET', `/api/companies/${enc(companyId)}/projects`), 'projects');
  const project = projects.find((item) => item.slug === 'produit-aumatly' || item.name === 'Produit Aumatly');
  if (!project) throw new Error(`Aucun projet « Produit Aumatly » dans la société ${companyId}.`);
  const workspaces = list(await call('GET', `/api/projects/${enc(project.id)}/workspaces`), 'workspaces')
    .filter((workspace) => typeof workspace.repoUrl === 'string' && /Saas-Mariages\.net/i.test(workspace.repoUrl));
  if (!workspaces.length) throw new Error('Le projet « Produit Aumatly » n’a pas de dépôt git Aumatly à rebrancher.');
  for (const workspace of workspaces) {
    const route = `/api/projects/${enc(project.id)}/workspaces/${enc(workspace.id)}`;
    await call('PATCH', route, { repoRef: ref, defaultRef: ref });
    const after = list(await call('GET', `/api/projects/${enc(project.id)}/workspaces`), 'workspaces')
      .find((item) => item.id === workspace.id);
    if (after?.repoRef !== ref) throw new Error(`Paperclip n’a pas confirmé la branche ${ref} pour « ${workspace.name ?? workspace.id} ».`);
    console.log(`✓ ${workspace.name ?? 'Dépôt'} : ${workspace.repoRef ?? '(sans branche)'} → ${ref}`);
  }
  console.log(`Le projet « ${project.name} » travaille maintenant sur ${ref}. Ouvrez ${api} pour le vérifier.`);
}

async function main() {
  const args = process.argv.slice(2);
  const files = await packageFiles();
  if (args.includes('--json')) {
    process.stdout.write(`${JSON.stringify(importRequest(files))}\n`);
    return;
  }
  if (args.includes('--brancher')) return brancher(files);
  if (args.includes('--activer')) {
    const { api, call } = client();
    const pause = process.env.EQUIPE_AGENTS?.trim().toLowerCase() === 'pause';
    const result = await activerEquipe({
      call, files, etat: lireEtat(), pause, opencode: process.env.AUMATLY_OPENCODE?.trim() || null,
      jetonGithub: process.env.AGENTS_GITHUB_TOKEN?.trim() || null, log: console.log,
    });
    ecrireEtat(result.etat);
    console.log(`Équipe « ${result.societe.name} » : ${result.prets}/${result.total} agents prêts${result.misAJour ? ', mise à jour depuis le dépôt' : ''}. ${api}`);
    for (const agent of result.agents.filter((item) => item.erreur)) console.log(`  ! ${agent.nom} : ${agent.erreur}`);
    if (result.jetonGithub === false) console.log(JETON_GITHUB_MANQUANT);
    console.log(`Identifiant de la société (PAPERCLIP_COMPANY_ID) : ${result.societe.id}`);
    return;
  }

  const { api, call } = client();
  const preview = args.includes('--apercu');
  const result = await call('POST', `/api/companies/import${preview ? '/preview' : ''}`, importRequest(files));
  for (const warning of result.warnings ?? []) console.warn(`Attention : ${warning}`);
  for (const error of result.errors ?? []) console.error(`Erreur : ${error}`);
  if (preview) {
    const plan = result.plan ?? {};
    console.log(`Aperçu : ${(plan.agentPlans ?? result.manifest?.agents ?? []).length} agents, ${(plan.projectPlans ?? []).length} projet(s), ${(plan.issuePlans ?? []).length} tâche(s).`);
    return;
  }
  console.log(`Société « ${result.company?.name} » ${result.company?.action === 'created' ? 'créée' : 'mise à jour'} (identifiant ${result.company?.id}).`);
  for (const agent of result.agents ?? []) {
    if (!agent.id || agent.action === 'skipped') {
      console.log(`  – ${agent.slug}`);
      continue;
    }
    const synced = await call('POST', `/api/agents/${agent.id}/skills/sync`, { mode: 'add', desiredSkills: paperclipSkillsFor(agent.slug) })
      .then(() => true, () => false);
    console.log(`  ${synced ? '✓' : '!'} ${agent.slug}${synced ? '' : ' (compétences Paperclip à ajouter à la main)'}`);
  }
  console.log(`Ouvrez ${api} pour la voir. Réveils et droits de recrutement : « npm run agents:paperclip -- --activer ».`);
  console.log(`Identifiant à mettre dans PAPERCLIP_COMPANY_ID : ${result.company?.id}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
