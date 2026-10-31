#!/usr/bin/env tsx
/**
 * Remettre une sauvegarde (Aumatly arrêté) :
 *   npm run restauration                          liste les sauvegardes disponibles
 *   npm run restauration -- <fichier>             remet cette sauvegarde (demande confirmation)
 * La base actuelle n'est pas effacée : elle est gardée sous le nom « aumatly_avant_<date> ».
 */
import 'dotenv/config';
import { existsSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { backupPaths, listBackups, readJournal, runRestore } from '../lib/db/sauvegarde-locale';

const when = (date: Date) => date.toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' });

async function main() {
  const args = process.argv.slice(2);
  const paths = backupPaths();
  const name = args.find((arg) => !arg.startsWith('--'));

  if (!name) {
    const verified = new Set(readJournal(paths.dir).filter((entry) => entry.verified && !entry.error).map((entry) => entry.file));
    const files = listBackups(paths.dir).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    if (files.length === 0) { console.log(`Aucune sauvegarde dans ${paths.dir}.`); return; }
    console.log(`Sauvegardes dans ${paths.dir} :\n`);
    for (const file of files) console.log(`  ${file.name}  —  ${when(file.createdAt)}${verified.has(file.name) ? '  (vérifiée)' : ''}`);
    console.log('\nPour en remettre une (Aumatly arrêté) : npm run restauration -- <nom du fichier>');
    return;
  }

  const file = isAbsolute(name) || existsSync(name) ? name : join(paths.dir, name);
  if (!existsSync(file)) { console.error(`Sauvegarde introuvable : ${file}`); process.exit(1); }
  const url = process.env.POSTGRES_URL;
  if (!url) { console.error('POSTGRES_URL absent : la base d’Aumatly n’a pas encore été créée sur cet ordinateur.'); process.exit(1); }

  if (!args.includes('--oui')) {
    if (!process.stdin.isTTY) { console.error('Confirmation requise : relancez dans le Terminal, ou ajoutez --oui.'); process.exit(1); }
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question(`Remettre « ${name} » à la place des données actuelles ? Elles seront gardées sous un autre nom. Tapez « oui » : `);
    rl.close();
    if (answer.trim().toLowerCase() !== 'oui') { console.log('Rien n’a été changé.'); return; }
  }

  const appPort = Number(new URL(process.env.BASE_URL || 'http://localhost:3000').port || 80);
  const result = await runRestore({ url, file, appPort });
  console.log(`✓ Sauvegarde remise en place (${result.rows} lignes), vérifiée table par table.`);
  console.log(`  L’ancienne base est gardée sous le nom ${result.previous}.`);
  console.log('  Relancez Aumatly : double-clic sur « Démarrer Aumatly ».');
}

main().catch((error) => {
  console.error('Restauration :', error instanceof Error ? error.message : error);
  process.exit(1);
});
