// Met à jour l'application Android téléchargeable (public/android/aumatly.apk) avec la dernière
// version construite et testée par GitHub (branche ci/android). Vérifie d'abord que le scénario
// d'appel dans l'émulateur est passé en entier.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const git = (...args) => execFileSync('git', args, { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 });
git('fetch', '-q', 'origin', '+refs/heads/ci/android:refs/remotes/origin/ci/android');
const version = git('show', 'origin/ci/android:version.txt').toString().trim();
let bilan = '';
try { bilan = git('show', 'origin/ci/android:bilan.txt').toString(); } catch { /* émulateur non lancé */ }
const failures = bilan.split('\n').filter((line) => line.startsWith('ÉCHEC'));
if (!bilan || failures.length) {
  console.error(`Version ${version} non validée : ${bilan ? failures.join(' ; ') : 'scénario émulateur absent'}. Rien n'a été changé.`);
  process.exit(1);
}
writeFileSync('public/android/aumatly.apk', git('show', 'origin/ci/android:aumatly.apk'));
console.log(`public/android/aumatly.apk mis à jour : ${version}`);
