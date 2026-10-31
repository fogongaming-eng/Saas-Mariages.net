import { spawn, spawnSync } from 'node:child_process';
import { relative, resolve, sep } from 'node:path';
import { rmSync } from 'node:fs';

const root = resolve('.data');
const database = resolve(process.env.PGLITE_DIR || './.data/e2e');
const relativeDatabase = relative(root, database);
if (!relativeDatabase || relativeDatabase === '..' || relativeDatabase.startsWith(`..${sep}`)) {
  throw new Error('E2E_PGLITE_DIR doit rester dans .data pour protéger les données locales.');
}

rmSync(database, { recursive: true, force: true });
for (const script of ['lib/db/migrate.ts', 'lib/db/seed.ts']) {
  const setup = spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', script], { stdio: 'inherit' });
  if (setup.status !== 0) process.exit(setup.status ?? 1);
}

const next = 'node_modules/next/dist/bin/next';
const port = process.env.E2E_PORT || '3217';
// Par défaut, on teste la version de production (construite puis servie), comme en ligne : elle révèle les
// erreurs de construction et consomme peu de mémoire. E2E_MODE=dev reprend le serveur de développement
// (Turbopack, comme « npm run demarrer »), plus rapide à relancer pendant qu'on corrige une page.
const production = process.env.E2E_MODE !== 'dev';
if (production) {
  const build = spawnSync(process.execPath, [next, 'build'], { stdio: 'inherit', env: process.env });
  if (build.status !== 0) process.exit(build.status ?? 1);
}

const server = spawn(process.execPath, production ? [next, 'start', '-p', port] : [next, 'dev', '--turbopack', '-p', port], {
  stdio: 'inherit',
  env: process.env,
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal));
server.on('exit', (code) => process.exit(code ?? 1));
