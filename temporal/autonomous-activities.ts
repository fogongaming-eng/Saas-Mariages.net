import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

export type ValidationResult = { ok: boolean; output: string };

export async function readRoadmapActivity(relativePath = 'docs/ROADMAP.md'): Promise<string> {
  return readFileSync(path.join(ROOT, relativePath), 'utf8');
}

export async function findNextTaskActivity(content: string): Promise<string | null> {
  const match = content.match(/^- \[ \] (.+)$/m);
  return match ? match[1].trim() : null;
}

export async function runValidationActivity(): Promise<ValidationResult> {
  let output = '';
  try {
    const env = { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --max-old-space-size=4096`.trim() };
    output += execSync('npm run typecheck', { cwd: ROOT, encoding: 'utf8', stdio: 'pipe', env });
    output += '\n--- TESTS ---\n';
    output += execSync('npm test', { cwd: ROOT, encoding: 'utf8', stdio: 'pipe', timeout: 600_000, env });
    return { ok: true, output };
  } catch (error) {
    const err = error as { stdout?: string; stderr?: string; message?: string };
    output += (err.stdout ?? '') + '\n' + (err.stderr ?? '') + '\n' + (err.message ?? '');
    return { ok: false, output };
  }
}

export async function markTaskDoneActivity(task: string, relativePath = 'docs/ROADMAP.md'): Promise<boolean> {
  const fullPath = path.join(ROOT, relativePath);
  const content = readFileSync(fullPath, 'utf8');
  const updated = content.replace(`- [ ] ${task}`, `- [x] ${task}`);
  if (updated === content) return false;
  writeFileSync(fullPath, updated, 'utf8');
  return true;
}

export async function appendProgressActivity(line: string, relativePath = 'docs/PROGRESS.md'): Promise<void> {
  const fullPath = path.join(ROOT, relativePath);
  const entry = `\n- ${new Date().toISOString().slice(0, 10)} — ${line}\n`;
  if (!existsSync(fullPath)) writeFileSync(fullPath, '# Progression\n', 'utf8');
  appendFileSync(fullPath, entry, 'utf8');
}
