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

// Même moteur que « npm run demarrer » sur le Mac (Turbopack) : beaucoup moins de mémoire que webpack en développement.
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--turbopack', '-p', process.env.E2E_PORT || '3217'], {
  stdio: 'inherit',
  env: process.env,
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal));
server.on('exit', (code) => process.exit(code ?? 1));