import { Context, ApplicationFailure } from '@temporalio/activity';
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

// Tue le process ET ses enfants (sous Windows, avec shell: true, child.kill() ne tue que cmd.exe).
function killTree(pid: number | undefined, fallback: () => void) {
  if (process.platform === 'win32' && pid) {
    spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    fallback();
  }
}

// Lance une commande, envoie un heartbeat toutes les 30 s, tue l'arbre de process si l'activity est annulée
// (Ctrl+C sur le worker, timeout, annulation du workflow).
function run(cmd: string, cwd: string): Promise<{ code: number; log: string }> {
  return new Promise((resolve, reject) => {
    const ctx = Context.current();
    const child = spawn(cmd, { cwd, shell: true });
    let log = '';
    const onData = (d: Buffer) => {
      log = (log + d.toString()).slice(-8000);
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);

    const hb = setInterval(() => ctx.heartbeat(), 30_000);
    const onCancel = () => killTree(child.pid, () => child.kill());
    ctx.cancellationSignal.addEventListener('abort', onCancel);

    child.on('error', (e) => {
      clearInterval(hb);
      ctx.cancellationSignal.removeEventListener('abort', onCancel);
      reject(e);
    });
    child.on('close', (code) => {
      clearInterval(hb);
      ctx.cancellationSignal.removeEventListener('abort', onCancel);
      // Annulation : on fait échouer l'activity au lieu de renvoyer un code,
      // pour que Temporal la relance proprement (et plus vite) ailleurs.
      if (ctx.cancellationSignal.aborted) return reject(ctx.cancellationSignal.reason);
      resolve({ code: code ?? 1, log });
    });
  });
}

// Branche dédiée + point de reprise.
// Refuse de partir si l'arbre de travail n'est pas propre (fichiers suivis modifiés OU non suivis),
// car le reset --hard + clean -fd de runCline détruirait ces fichiers.
// Pense à commiter temporal/ avant de lancer.
export async function prepareBranch(repoPath: string): Promise<string> {
  if (git(repoPath, 'status', '--porcelain')) {
    throw ApplicationFailure.nonRetryable(
      'Working tree non propre : fais un commit ou un stash avant (y compris le dossier temporal/).',
    );
  }
  git(repoPath, 'checkout', '-B', `cline/agenda-fix-${Date.now()}`);
  return git(repoPath, 'rev-parse', 'HEAD');
}

// Repart toujours d'un état propre : un retry (Temporal ou boucle du workflow)
// ne s'applique jamais sur un état à moitié modifié.
export async function runCline(
  repoPath: string,
  promptFile: string,
  checkpoint: string,
  lastError: string,
): Promise<void> {
  git(repoPath, 'reset', '--hard', checkpoint);
  // Supprime les fichiers créés par une tentative précédente.
  // Sans -x : node_modules, .env, .next et autres fichiers ignorés sont préservés.
  git(repoPath, 'clean', '-fd');

  const base = readFileSync(promptFile, 'utf8');
  const extra = lastError
    ? `\n\n---\nLa tentative précédente a échoué au build. Fin du log :\n${lastError}\nCorrige ces erreurs.`
    : '';
  const taskFile = join(repoPath, '.cline-task.md');
  writeFileSync(taskFile, base + extra, 'utf8');

  try {
    const bin = process.env.CLINE_BIN ?? 'cline';
    const task =
      'Execute strictement les instructions du fichier .cline-task.md a la racine du projet.';
    // CLINE_ARGS = tableau JSON des arguments, avec __TASK__ pour la consigne. À ajuster selon `cline --help`.
    const args: string[] = JSON.parse(process.env.CLINE_ARGS ?? '["__TASK__"]').map((a: string) =>
      a.replace('__TASK__', task),
    );
    const cmd = [bin, ...args.map((a) => JSON.stringify(a))].join(' ');

    const { code, log } = await run(cmd, repoPath);
    if (code !== 0) throw new Error(`Cline a quitté avec le code ${code}\n${log.slice(-2000)}`);
  } finally {
    rmSync(taskFile, { force: true });
  }
}

// Renvoie ok:false au lieu de lever une exception : un build cassé n'est pas une panne d'infra.
export async function runBuild(repoPath: string): Promise<{ ok: boolean; log: string }> {
  const { code, log } = await run('npm run build', repoPath);
  return { ok: code === 0, log };
}

export async function commitResult(repoPath: string): Promise<string> {
  git(repoPath, 'add', '-A');
  git(repoPath, 'commit', '-m', 'fix(agenda): correctifs appliqués par Cline via Temporal');
  return git(repoPath, 'rev-parse', 'HEAD');
}
