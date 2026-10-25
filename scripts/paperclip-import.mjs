#!/usr/bin/env node
// Importe l'équipe d'agents d'Aumatly (dossier paperclip/aumatly) dans Paperclip.
//
//   npm run agents:paperclip                     crée la société « Aumatly » dans Paperclip
//   npm run agents:paperclip -- --apercu         montre ce qui serait créé, sans rien créer
//   npm run agents:paperclip -- --json > x.json  écrit la demande d'import (pour un autre outil)
//
// Paperclip doit tourner sur ce poste (http://localhost:3100) ou à l'adresse PAPERCLIP_API_URL.
// PAPERCLIP_API_KEY n'est utile que pour un Paperclip distant (mode authentifié).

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

/** Les fichiers du paquet, chemin relatif → contenu texte. */
export async function packageFiles(root = ROOT) {
  const files = {};
  for (const relative of await listFiles(root)) files[relative] = await readFile(path.join(root, relative), 'utf8');
  return files;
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
const RESPONSABLES = new Set(['decisionnaire', 'directrice-technique', 'produit-ux']);

export function paperclipSkillsFor(slug) {
  return RESPONSABLES.has(slug) ? PAPERCLIP_SKILLS.responsables : PAPERCLIP_SKILLS.equipe;
}

/** Demande d'import Paperclip (format agentcompanies/v1 en ligne). */
export function importRequest(files, { companyName = 'Aumatly' } = {}) {
  return {
    source: { type: 'inline', files, expectedFileCount: Object.keys(files).length },
    include: { company: true, agents: true, projects: true, issues: true, skills: true },
    target: { mode: 'new_company', newCompanyName: companyName },
    collisionStrategy: 'rename',
    // Les routines arrivent en pause : le fondateur décide quand l'équipe commence à travailler seule.
    pauseAutomations: true,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const files = await packageFiles();
  const body = importRequest(files);
  if (args.includes('--json')) {
    process.stdout.write(`${JSON.stringify(body)}\n`);
    return;
  }

  const api = (process.env.PAPERCLIP_API_URL || 'http://localhost:3100').replace(/\/+$/, '');
  const headers = { 'content-type': 'application/json' };
  if (process.env.PAPERCLIP_API_KEY) headers.authorization = `Bearer ${process.env.PAPERCLIP_API_KEY}`;
  const preview = args.includes('--apercu');

  let response;
  try {
    response = await fetch(`${api}/api/companies/import${preview ? '/preview' : ''}`, { method: 'POST', headers, body: JSON.stringify(body) });
  } catch {
    console.error(`Paperclip ne répond pas sur ${api}. Lancez-le (npx paperclipai run) puis recommencez.`);
    process.exit(1);
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    console.error(`Import refusé par Paperclip (${response.status}) : ${result?.error ?? result?.message ?? 'réponse illisible'}`);
    process.exit(1);
  }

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
    const sync = await fetch(`${api}/api/agents/${agent.id}/skills/sync`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ mode: 'add', desiredSkills: paperclipSkillsFor(agent.slug) }),
    }).catch(() => null);
    console.log(`  ${sync?.ok ? '✓' : '!'} ${agent.slug}${sync?.ok ? '' : ' (compétences Paperclip à ajouter à la main)'}`);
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
