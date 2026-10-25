// Dossier copié (Google Drive, archive .zip, clé USB, autre ordinateur) : les programmes de node_modules perdent
// leur droit d'exécution (« Permission denied » au démarrage), ou leurs liens de node_modules/.bin deviennent des
// copies. On rend les droits ici ; des liens devenus copies ne se réparent que par une réinstallation propre (npm ci).
// Utilisé par « npm run demarrer » ; lançable seul : node scripts/repare-executables.mjs
import { chmodSync, existsSync, lstatSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const list = (dir) => { try { return readdirSync(dir); } catch { return []; } };
const isDir = (path) => { try { return statSync(path).isDirectory(); } catch { return false; } };

/**
 * Rend le droit d'exécution aux cibles de node_modules/.bin et aux fichiers des dossiers bin/ des paquets
 * (dont le programme natif d'esbuild, utilisé par tsx).
 * @returns {{ fixed: number, brokenLinks: string[] }} brokenLinks : entrées de .bin qui ne sont plus des liens valides.
 */
export function repairExecutables(root = 'node_modules') {
  const report = { fixed: 0, brokenLinks: [] };
  if (process.platform === 'win32' || !isDir(root)) return report;

  const makeExecutable = (file) => {
    try {
      const real = realpathSync(file);
      const stats = statSync(real);
      if (!stats.isFile() || (stats.mode & 0o111) === 0o111) return;
      chmodSync(real, stats.mode | 0o111);
      report.fixed += 1;
    } catch { /* fichier illisible : ignoré */ }
  };
  const visitBin = (dir) => {
    for (const name of list(dir)) {
      const entry = join(dir, name);
      let link;
      try { link = lstatSync(entry); } catch { continue; }
      // npm crée toujours des liens symboliques hors Windows : un fichier ordinaire ici est une copie qui ne marche pas.
      if (!link.isSymbolicLink() || !existsSync(entry)) { report.brokenLinks.push(entry); continue; }
      makeExecutable(entry);
    }
  };
  const visitPackage = (pkg) => {
    const bin = join(pkg, 'bin');
    if (isDir(bin)) for (const name of list(bin)) makeExecutable(join(bin, name));
    const nested = join(pkg, 'node_modules');
    if (isDir(nested)) visitModules(nested);
  };
  const visitModules = (modules) => {
    for (const name of list(modules)) {
      const path = join(modules, name);
      if (name === '.bin') visitBin(path);
      else if (name.startsWith('.')) continue;
      else if (name.startsWith('@')) for (const scoped of list(path)) visitPackage(join(path, scoped));
      else visitPackage(path);
    }
  };
  visitModules(root);
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { fixed, brokenLinks } = repairExecutables();
  console.log(fixed ? `Droits d’exécution rendus à ${fixed} programme(s) de node_modules.` : 'Droits d’exécution : rien à réparer.');
  if (brokenLinks.length) {
    console.log(`${brokenLinks.length} lien(s) de node_modules/.bin remplacé(s) par des copies : lancez « npm ci ».`);
    process.exitCode = 1;
  }
}
