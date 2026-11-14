#!/usr/bin/env node
// Installe l'équipe d'agents d'Aumatly (dossier paperclip/aumatly) dans Paperclip.
//
//   npm run agents:paperclip                     crée la société « Aumatly » dans Paperclip (agents et routines en pause)
//   npm run agents:paperclip -- --apercu         montre ce qui serait créé, sans rien créer
//   npm run agents:paperclip -- --brancher       fait travailler la société existante (PAPERCLIP_COMPANY_ID) sur la
//                                                branche du paquet (plan-de-controle), sans rien recréer
//   npm run agents:paperclip -- --json > x.json  écrit la demande d'import (pour un autre outil)
//
// Paperclip doit tourner sur ce poste (http://localhost:3100) ou à l'adresse PAPERCLIP_API_URL.
// PAPERCLIP_API_KEY n'est utile que pour un Paperclip en mode authentifié.

// Réglages Paperclip du .env d'Aumatly (PAPERCLIP_API_URL, PAPERCLIP_API_KEY, PAPERCLIP_COMPANY_ID), s'il existe.
import 'dotenv/config';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'paperclip', 'aumatly');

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

function client() {
  const api = (process.env.PAPERCLIP_API_URL || 'http://localhost:3100').replace(/\/+$/, '');
  const headers = { 'content-type': 'application/json', accept: 'application/json' };
  if (process.env.PAPERCLIP_API_KEY) headers.authorization = `Bearer ${process.env.PAPERCLIP_API_KEY}`;
  async function call(method, route, body) {
    let response;
    try {
      response = await fetch(`${api}${route}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch {
      throw new Error(`Paperclip ne répond pas sur ${api}. Lancez-le (npx paperclipai run) puis recommencez.`);
    }
    const result = await response.json().catch(() => null);
    if (!response.ok) throw new Error(`Paperclip a refusé ${method} ${route} (${response.status}) : ${result?.error ?? result?.message ?? 'réponse illisible'}`);
    return result;
  }
  return { api, call };
}

const list = (value, key) => (Array.isArray(value) ? value : Array.isArray(value?.[key]) ? value[key] : []);

/** Société existante : le projet « Produit Aumatly » et ses dépôts git travaillent sur la branche du paquet. */
async function brancher(files) {
  const companyId = process.env.PAPERCLIP_COMPANY_ID?.trim();
  if (!companyId) throw new Error('PAPERCLIP_COMPANY_ID est requis pour --brancher (identifiant affiché lors de l’import).');
  const ref = packageRef(files);
  const { api, call } = client();
  const projects = list(await call('GET', `/api/companies/${encodeURIComponent(companyId)}/projects`), 'projects');
  const project = projects.find((item) => item.slug === 'produit-aumatly' || item.name === 'Produit Aumatly');
  if (!project) throw new Error(`Aucun projet « Produit Aumatly » dans la société ${companyId}.`);
  const workspaces = list(await call('GET', `/api/projects/${encodeURIComponent(project.id)}/workspaces`), 'workspaces')
    .filter((workspace) => typeof workspace.repoUrl === 'string' && /Saas-Mariages\.net/i.test(workspace.repoUrl));
  if (!workspaces.length) throw new Error('Le projet « Produit Aumatly » n’a pas de dépôt git Aumatly à rebrancher.');
  for (const workspace of workspaces) {
    const route = `/api/projects/${encodeURIComponent(project.id)}/workspaces/${encodeURIComponent(workspace.id)}`;
    await call('PATCH', route, { repoRef: ref, defaultRef: ref });
    const after = list(await call('GET', `/api/projects/${encodeURIComponent(project.id)}/workspaces`), 'workspaces')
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
  console.log(`Ouvrez ${api} pour la voir. Les agents et les routines sont en pause : à vous de les lancer.`);
  console.log(`Identifiant à mettre dans PAPERCLIP_COMPANY_ID : ${result.company?.id}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
