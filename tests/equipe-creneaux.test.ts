/**
 * Garde-fou de mémoire de l'équipe : au plus N agents travaillent en même temps sur l'ordinateur (chacun lance un
 * OpenCode), N et le modèle local choisis d'après la mémoire vive. Les créneaux sont de vrais fichiers verrous, et le
 * garde-fou lance un vrai programme dont il rend la sortie et le code de fin.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { creneauxPour, libererCreneau, modeleLocalPour, prendreCreneau } from '../scripts/agents/creneau.mjs';
import { preparerCommandesMoteurs } from '../scripts/agents/moteurs.mjs';

const GIB = 2 ** 30;

/** Un faux OpenCode exécutable, lancé directement comme le vrai. */
function fauxOpencode(dossier: string, code: string) {
  const chemin = join(dossier, 'opencode');
  writeFileSync(chemin, `#!${process.execPath}\n${code}\n`);
  chmodSync(chemin, 0o755);
  return chemin;
}

test('mémoire vive → agents simultanés et modèle local', () => {
  assert.equal(creneauxPour(8 * GIB), 1);
  // Mesuré le 15 nov. 2026 sur le Mac de 16 Go : à deux, les agents se partagent le modèle local, chaque requête attend
  // plus de 5 minutes et OpenCode l'abandonne puis recommence, sans fin. Un à la fois : 2 min 30 pour la première
  // requête, quelques secondes pour les suivantes.
  assert.equal(creneauxPour(16 * GIB), 1, 'Mac de 16 Go : un agent à la fois');
  assert.equal(creneauxPour(24 * GIB), 2);
  assert.equal(creneauxPour(32 * GIB), 3);
  assert.equal(creneauxPour(64 * GIB), 4);
  assert.equal(creneauxPour(16 * GIB, '5'), 5, 'AUMATLY_AGENTS_SIMULTANES force le nombre');
  assert.equal(creneauxPour(16 * GIB, 'abc'), 1, 'valeur illisible : calcul normal');
  // Mesuré le 15 nov. 2026 sur le Mac de 16 Go : « qwen3.5:9b » s'y installe en version MLX (nvfp4) qui occupe 17 Go
  // avec le contexte de 64K de l'équipe (11,7 Go d'échange disque, chaque réponse en minutes). La version GGUF, nommée
  // explicitement, garde la mémoire du contexte pour ses seules couches d'attention.
  assert.equal(modeleLocalPour(16 * GIB), 'qwen3.5:9b-q4_K_M');
  assert.equal(modeleLocalPour(8 * GIB), 'qwen3.5:4b-q4_K_M', 'petit Mac : modèle plus léger');
});

test('créneaux : N à la fois, un verrou laissé par un programme arrêté est repris, libérer rend la place', () => {
  const dossier = mkdtempSync(join(tmpdir(), 'creneaux-'));
  const vivants = new Set([101, 102]);
  const estVivant = (pid: number) => vivants.has(pid);
  assert.equal(prendreCreneau({ dossier, total: 2, pid: 101, estVivant }), 0);
  assert.equal(prendreCreneau({ dossier, total: 2, pid: 102, estVivant }), 1);
  assert.equal(prendreCreneau({ dossier, total: 2, pid: 103, estVivant }), null, 'complet : il faut attendre');
  vivants.delete(101); // arrêté sans libérer (plantage, coupure)
  assert.equal(prendreCreneau({ dossier, total: 2, pid: 103, estVivant }), 0, 'verrou abandonné repris');
  libererCreneau({ dossier, creneau: 1, pid: 102 });
  assert.equal(prendreCreneau({ dossier, total: 2, pid: 104, estVivant: (pid: number) => pid !== 102 }), 1);
  libererCreneau({ dossier, creneau: 0, pid: 999 });
  assert.equal(readFileSync(join(dossier, 'creneau-0.lock'), 'utf8').trim(), '103', 'on ne libère que son propre créneau');
});

test('le garde-fou lance le vrai programme avec ses arguments et rend sa sortie et son code de fin', () => {
  const dossier = mkdtempSync(join(tmpdir(), 'creneaux-'));
  const programme = fauxOpencode(dossier, 'console.log(JSON.stringify(process.argv.slice(2))); process.exit(3);');
  const result = spawnSync(process.execPath, [resolve('scripts/agents/creneau.mjs'), programme, 'run', '--format', 'json'], {
    encoding: 'utf8', env: { ...process.env, AUMATLY_CRENEAUX_DIR: dossier, AUMATLY_AGENTS_SIMULTANES: '1', AUMATLY_ROUTEUR_AUTO: '0' },
  });
  assert.equal(result.status, 3, 'code de fin transmis');
  assert.deepEqual(JSON.parse(result.stdout.trim()), ['run', '--format', 'json']);
  // Repère horodaté dans le journal de la séance : le banc d'essai compte la durée à partir d'ici, pas l'attente.
  assert.match(result.stderr, /^\[aumatly\] Créneau obtenu \(1\/1\)\.$/m);
  assert.equal(prendreCreneau({ dossier, total: 1, pid: process.pid, estVivant: () => true }), 0, 'créneau libéré à la fin');
});

test('OpenCode récent sans « --dir » : le dossier passé par Paperclip devient le dossier de travail', () => {
  // 21 nov. 2026 : OpenCode, mis à jour sur le Mac, refuse « Unrecognized flag: --dir in command opencode run » ; toutes
  // les séances (équipe et banc) échouaient en une seconde. L'adaptateur de Paperclip passe toujours --dir ; OpenCode
  // préfère de toute façon le PWD hérité, qui fait le même travail avec toutes ses versions.
  const dossier = mkdtempSync(join(tmpdir(), 'creneaux-'));
  const travail = mkdtempSync(join(tmpdir(), 'espace-agent-'));
  const programme = fauxOpencode(dossier, 'console.log(JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), pwd: process.env.PWD }));');
  const env = { ...process.env, AUMATLY_CRENEAUX_DIR: dossier, AUMATLY_AGENTS_SIMULTANES: '1' };
  for (const options of [['--dir', travail], [`--dir=${travail}`]]) {
    const result = spawnSync(process.execPath, [resolve('scripts/agents/creneau.mjs'), programme, 'run', '--format', 'json', ...options, '--model', 'ollama/aumatly-local:latest'], { encoding: 'utf8', env });
    assert.equal(result.status, 0, result.stderr);
    const vu = JSON.parse(result.stdout.trim());
    assert.deepEqual(vu.argv, ['run', '--format', 'json', '--model', 'ollama/aumatly-local:latest']);
    assert.equal(realpathSync(vu.cwd), realpathSync(travail));
    assert.equal(vu.pwd, travail);
  }
});

test('« opencode models » (vérification de Paperclip) ne fait pas la queue', () => {
  const dossier = mkdtempSync(join(tmpdir(), 'creneaux-'));
  writeFileSync(join(dossier, 'creneau-0.lock'), `${process.pid}\n`); // seul créneau déjà pris par un agent vivant
  const programme = fauxOpencode(dossier, "console.log('liste'); process.exit(0);");
  const result = spawnSync(process.execPath, [resolve('scripts/agents/creneau.mjs'), programme, 'models'], {
    encoding: 'utf8', timeout: 10_000, env: { ...process.env, AUMATLY_CRENEAUX_DIR: dossier, AUMATLY_AGENTS_SIMULTANES: '1', AUMATLY_ROUTEUR_AUTO: '0' },
  });
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), 'liste');
});

test('commande des agents : un petit script exécutable, chemins avec espaces et apostrophes bien protégés', () => {
  const dossier = mkdtempSync(join(tmpdir(), 'bin-'));
  const racine = "/Users/axel/saas-mariage-v2/saas-mariage-v2 2/l'équipe";
  const chemin = preparerCommandesMoteurs({ dossier, racine, node: '/usr/local/bin/node', commandes: { opencode: '/Users/axel/.opencode/bin/opencode' }, simultanes: 2 }).opencode!;
  assert.equal(chemin, join(dossier, 'opencode-equipe'));
  assert.equal(statSync(chemin).mode & 0o111, 0o111, 'exécutable');
  const script = readFileSync(chemin, 'utf8');
  assert.match(script, /^#!\/bin\/sh\n/);
  assert.ok(script.includes("AUMATLY_AGENTS_SIMULTANES='2'"));
  assert.ok(script.includes(`'/Users/axel/saas-mariage-v2/saas-mariage-v2 2/l'\\''équipe/scripts/agents/creneau.mjs'`));
  assert.ok(script.includes(`'/Users/axel/.opencode/bin/opencode' "$@"`));
  const sansOpencode = readFileSync(preparerCommandesMoteurs({ dossier, racine, node: '/usr/local/bin/node', commandes: { opencode: 'opencode' }, simultanes: 1 }).opencode!, 'utf8');
  assert.ok(sansOpencode.includes(`'opencode' "$@"`), 'sans OpenCode sur le Mac : celui de Paperclip');
});

test('commande de Codex : son nom reste « codex », sinon Paperclip ne la teste pas et retient ses agents', () => {
  // 21 nov. 2026 : Paperclip ne lance la sonde « hello » de Codex que si la commande s'appelle exactement « codex » ;
  // sans sonde, sa vérification échoue et l'agent reste « en vérification » (essai du banc dépassé au bout de 90 min).
  const dossier = mkdtempSync(join(tmpdir(), 'bin-'));
  const chemins = preparerCommandesMoteurs({ dossier, racine: '/r', node: '/usr/local/bin/node', commandes: { codex: '/usr/local/bin/codex', opencode: '/o/opencode' }, simultanes: 1 });
  assert.equal(chemins.codex, join(dossier, 'codex', 'codex'));
  assert.equal(statSync(chemins.codex!).mode & 0o111, 0o111, 'exécutable');
  assert.ok(readFileSync(chemins.codex!, 'utf8').includes(`'/usr/local/bin/codex' "$@"`));
  assert.equal(chemins.opencode, join(dossier, 'opencode-equipe'), 'les autres moteurs gardent leur commande');
});

test('tout est pris : l’agent attend, puis démarre dès qu’un créneau se libère', async () => {
  const { spawn } = await import('node:child_process');
  const dossier = mkdtempSync(join(tmpdir(), 'creneaux-'));
  writeFileSync(join(dossier, 'creneau-0.lock'), `${process.pid}\n`); // un autre agent travaille
  const programme = fauxOpencode(dossier, "console.log('au travail'); process.exit(0);");
  const started = Date.now();
  const child = spawn(process.execPath, [resolve('scripts/agents/creneau.mjs'), programme, 'run'], {
    env: { ...process.env, AUMATLY_CRENEAUX_DIR: dossier, AUMATLY_AGENTS_SIMULTANES: '1', AUMATLY_ROUTEUR_AUTO: '0' },
  });
  let out = '';
  child.stdout.on('data', (chunk) => { out += chunk; });
  await new Promise((done) => setTimeout(done, 2500));
  assert.equal(out, '', 'attend tant que le créneau est pris');
  libererCreneau({ dossier, creneau: 0, pid: process.pid });
  const code = await new Promise((done) => child.on('exit', done));
  assert.equal(code, 0);
  assert.equal(out.trim(), 'au travail');
  assert.ok(Date.now() - started >= 2500);
});

test('une séance d’agent ne lance jamais le routeur de modèles, qu’aucun moteur n’utilise plus', () => {
  // OpenCode, Hermes et Codex parlent directement à Ollama depuis le 15 nov. 2026. Du 15 au 21 nov., chaque séance du
  // Décisionnaire relançait pourtant le routeur (12 lancements notés dans .data/routeur.log), un processus de plus en
  // mémoire et jusqu'à 20 essais d'attente avant que l'agent travaille.
  const dossier = mkdtempSync(join(tmpdir(), 'creneaux-'));
  const programme = fauxOpencode(dossier, "console.log('au travail'); process.exit(0);");
  const { AUMATLY_ROUTEUR_AUTO: reglageRetire, ...sansReglage } = process.env;
  void reglageRetire;
  const env = { ...sansReglage, AUMATLY_CRENEAUX_DIR: dossier, AUMATLY_AGENTS_SIMULTANES: '1', AUMATLY_ROUTEUR_PORT: '9' };
  const result = spawnSync(process.execPath, [resolve('scripts/agents/creneau.mjs'), programme, 'run'], { encoding: 'utf8', timeout: 20_000, env });
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), 'au travail');
  assert.doesNotMatch(result.stderr, /[Rr]outeur/);
});
