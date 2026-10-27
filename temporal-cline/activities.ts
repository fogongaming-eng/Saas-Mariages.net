import { Context, ApplicationFailure } from '@temporalio/activity';
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

function run(cmd: string, cwd: string): Promise<{ code: number; log: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, { cwd, shell: true });
    let log = '';
    child.stdout.on('data', (d: Buffer) => { log = (log + d.toString()).slice(-8000); });
    child.stderr.on('data', (d: Buffer) => { log = (log + d.toString()).slice(-8000); });
    child.on('error', (e) => reject(e));
    child.on('close', (code) => resolve({ code: code ?? 1, log }));
  });
}

export async function prepareBranch(repoPath: string): Promise<string> {
  if (git(repoPath, 'status', '--porcelain')) {
    throw ApplicationFailure.nonRetryable(
      'Working tree non propre : fais un commit avant de lancer le workflow.'
    );
  }
  const branchName = `cline/agenda-fix-${Date.now()}`;
  git(repoPath, 'checkout', '-B', branchName);
  return git(repoPath, 'rev-parse', 'HEAD');
}

export async function runCline(
  repoPath: string,
  promptFile: string,
  checkpoint: string,
  lastError: string
): Promise<void> {
  git(repoPath, 'reset', '--hard', checkpoint);
  git(repoPath, 'clean', '-fd');

  const ctx = Context.current();
  const basePrompt = readFileSync(promptFile, 'utf8');

  const compPath = join(repoPath, 'components', 'app', 'google-agenda.tsx');
  const pagePath = join(repoPath, 'app', '(app)', 'dashboard', 'agenda', 'page.tsx');

  let fileContext = '';
  if (existsSync(compPath)) fileContext += `\n--- FICHIER: components/app/google-agenda.tsx ---\n` + readFileSync(compPath, 'utf8');
  if (existsSync(pagePath)) fileContext += `\n--- FICHIER: app/(app)/dashboard/agenda/page.tsx ---\n` + readFileSync(pagePath, 'utf8');

  const errorContext = lastError
    ? `\n\n---\nLe build précédent a échoué avec l'erreur suivante :\n${lastError}\nCorrige ces erreurs.`
    : '';

  // Heartbeat toutes les 15s pendant qu'Ollama génère
  const hb = setInterval(() => ctx.heartbeat(), 15_000);

  try {
    const res = await fetch('http://localhost:11434/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'qwen2.5-coder:7b',
        messages: [
          {
            role: 'system',
            content: `Tu es un développeur expert TypeScript/Next.js. Tu dois exécuter strictement les consignes de correction.
RÈGLE DE SYNTAXE : Pour chaque fichier à créer ou modifier, utilise obligatoirement ce format :
<<<FILE: chemin/du/fichier.tsx>>>
// Code complet du fichier ici
<<<END_FILE>>>
N'écris aucun blabla en dehors de ces balises.`
          },
          {
            role: 'user',
            content: `${basePrompt}\n${errorContext}\n\nFichiers cibles actuels :\n${fileContext}`
          }
        ],
        stream: false,
        options: { num_ctx: 16384, temperature: 0.1 }
      })
    });

    if (!res.ok) throw new Error(`Ollama HTTP ${res.status}: ${await res.text()}`);
    const data = await res.json();
    const aiOutput = data.message?.content ?? '';

    const regex = /<<<FILE:\s*([^\n>]+)>>>([\s\S]*?)<<<END_FILE>>>/g;
    let match;
    let modified = 0;
    while ((match = regex.exec(aiOutput)) !== null) {
      const relPath = match[1].trim();
      const content = match[2].trimStart();
      const fullPath = join(repoPath, relPath);
      mkdirSync(dirname(fullPath), { recursive: true });
      writeFileSync(fullPath, content, 'utf8');
      modified++;
    }

    if (modified === 0) {
      throw ApplicationFailure.nonRetryable(`Aucun fichier au format FILE (done_reason=${data.done_reason}, prompt=${data.prompt_eval_count} tokens, sortie=${data.eval_count} tokens). Debut de la reponse : ${aiOutput.slice(0, 400)}`);
    }
  } finally {
    clearInterval(hb);
  }
}

export async function runBuild(repoPath: string): Promise<{ ok: boolean; log: string }> {
  const { code, log } = await run('npm run build', repoPath);
  return { ok: code === 0, log };
}

export async function commitResult(repoPath: string): Promise<string> {
  git(repoPath, 'add', '-A');
  git(repoPath, 'commit', '-m', 'fix(agenda): correctifs appliques par Ollama via Temporal');
  return git(repoPath, 'rev-parse', 'HEAD');
}
