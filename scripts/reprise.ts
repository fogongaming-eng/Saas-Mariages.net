#!/usr/bin/env tsx
/**
 * « npm run reprise » (lancé aussi par « npm run demarrer », juste après les migrations) : reprend dans la base
 * d'Aumatly chaque fichier déposé dans .data/reprise/ (export d'une ancienne base, par exemple Supabase).
 * Un fichier repris est ensuite supprimé : il contient les empreintes des mots de passe.
 */
import 'dotenv/config';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import postgres from 'postgres';
import { importReprise, isRepriseFile, type Exec } from '../lib/db/reprise';

const DIR = '.data/reprise';
const LABELS: Record<string, string> = {
  users: 'compte(s)', teams: 'équipe(s)', leads: 'demande(s)', lead_messages: 'message(s)', templates: 'modèle(s)',
  business_profiles: 'profil(s)', notifications: 'notification(s)', reports: 'bilan(s)', blocked_dates: 'date(s) bloquée(s)',
};

async function main() {
  const files = existsSync(DIR) ? readdirSync(DIR).filter((name) => name.endsWith('.json')) : [];
  if (files.length === 0) return;
  if (!process.env.POSTGRES_URL) {
    console.log('  ○ Reprise en attente : la base PostgreSQL n’est pas configurée (lancez « npm run demarrer »).');
    return;
  }
  const sql = postgres(process.env.POSTGRES_URL, { prepare: false, max: 1, onnotice: () => {} });
  try {
    for (const name of files) {
      const path = join(DIR, name);
      let data: unknown;
      try { data = JSON.parse(readFileSync(path, 'utf8')); } catch { data = null; }
      if (!isRepriseFile(data)) { console.log(`  ○ ${name} : ce n’est pas un fichier de reprise, ignoré.`); continue; }
      const file = data;
      const result = await sql.begin((tx) => {
        const exec: Exec = async (query, params) => [...await tx.unsafe(query, (params ?? []) as never[])] as Record<string, unknown>[];
        return importReprise(exec, file);
      });
      if (result.status === 'conflit') {
        console.log(`  ✗ Reprise de ${name} refusée : ${result.detail}. Rien n’a été modifié ; le fichier est conservé.`);
        continue;
      }
      rmSync(path, { force: true });
      if (result.status === 'deja_fait') {
        console.log(`  ✓ ${name} : ces données sont déjà dans la base (fichier retiré).`);
        continue;
      }
      const summary = Object.entries(LABELS)
        .filter(([table]) => result.counts[table])
        .map(([table, label]) => `${result.counts[table]} ${label}`)
        .join(', ');
      console.log(`  ✓ Données reprises depuis « ${file.source} » : ${summary || 'rien de nouveau'} (fichier retiré).`);
    }
  } finally {
    await sql.end({ timeout: 2 });
  }
}

main().catch((error) => {
  console.error('  ✗ Reprise impossible :', error instanceof Error ? error.message : error);
  process.exit(1);
});
