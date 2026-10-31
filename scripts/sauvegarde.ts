#!/usr/bin/env tsx
/**
 * Sauvegardes de la base d'Aumatly (moteur PostgreSQL de cet ordinateur) :
 *   npm run sauvegarde                       sauvegarde chiffrée maintenant, vérifiée par une restauration de contrôle
 *   npm run sauvegarde -- --si-necessaire    seulement si la dernière sauvegarde vérifiée a plus de 20 heures
 *                                            (lancé chaque jour par « npm run demarrer »)
 *   npm run sauvegarde -- --montrer-la-cle   affiche la clé, à ranger dans un gestionnaire de mots de passe
 * Sans la clé, une sauvegarde est illisible : c'est ce qui protège une copie hors machine.
 */
import 'dotenv/config';
import { backupDue, backupPaths, loadOrCreateKey, readJournal, runBackup } from '../lib/db/sauvegarde-locale';

async function main() {
  const args = process.argv.slice(2);
  const paths = backupPaths();

  if (args.includes('--montrer-la-cle')) {
    // Jamais dans un journal ni dans une fenêtre partagée : seulement dans un vrai Terminal.
    if (!process.stdout.isTTY) {
      console.error('Par sécurité, la clé ne s’affiche que dans une fenêtre du Terminal, jamais dans un journal.');
      process.exit(1);
    }
    const { key, created } = loadOrCreateKey(paths.keyFile);
    console.log(created ? 'Clé de sauvegarde créée.' : 'Clé de sauvegarde actuelle :');
    console.log(`\n  ${key.toString('base64')}\n`);
    console.log('Rangez-la dans votre gestionnaire de mots de passe (ou sur papier, en lieu sûr).');
    console.log('Sur un autre ordinateur, copiez-la dans ~/.aumatly/sauvegarde.cle pour relire vos sauvegardes.');
    console.log('Quiconque a cette clé et une sauvegarde peut lire vos données : ne l’envoyez à personne.');
    return;
  }

  const url = process.env.POSTGRES_URL;
  if (!url) {
    console.error('POSTGRES_URL absent : lancez d’abord Aumatly avec « npm run demarrer » (il crée la base).');
    process.exit(1);
  }
  if (args.includes('--si-necessaire') && !backupDue(readJournal(paths.dir))) return;
  const entry = await runBackup({ url, log: (line) => console.log(line) });
  process.exit(entry.error ? 1 : 0);
}

main().catch((error) => {
  console.error('Sauvegarde :', error instanceof Error ? error.message : error);
  process.exit(1);
});
