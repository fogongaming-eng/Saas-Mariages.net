import { Context } from '@temporalio/activity';
import { execFileSync, exec } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { callLLM } from './llm';

const pexec = promisify(exec);
const DS = 'C:/Users/axelc/Tools/open-design/design-systems/apple';
const ROOT = process.cwd();
const read = (p: string) => fs.readFileSync(p, 'utf-8').replace(/^\uFEFF/, '');
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf-8', cwd: ROOT }).trim();

export async function prepare(): Promise<string> {
  const dirty = git('status', '--porcelain', '--untracked-files=no');
  if (dirty) throw new Error('Fichiers modifies non commites :\n' + dirty);
  try { git('switch', '-c', 'refonte-apple'); } catch { git('switch', 'refonte-apple'); }
  return git('branch', '--show-current');
}

export async function loadBrief(): Promise<string> {
  const parts: string[] = [];
  for (const f of ['DESIGN.md', 'tokens.css']) {
    const p = DS + '/' + f;
    if (!fs.existsSync(p)) throw new Error('Introuvable : ' + p);
    parts.push('=== ' + f + ' ===\n' + (f === 'tokens.css' ? read(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n\s*\n/g, '\n').trim() : read(p).slice(0, 4500)));
  }
  const brief = parts.join('\n\n');
  if (brief.length > 9000) return brief.slice(0, 9000);
  return brief;
}

async function ask(sys: string, user: string): Promise<string> {
  const ctx = Context.current();
  const hb = setInterval(() => ctx.heartbeat(), 15000);
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), 8 * 60 * 1000);
  try { for (let i = 1; ; i++) { try { return await callLLM(sys, user, ctl.signal); } catch (e: any) { const m = String(e?.message || ''); if (i >= 4 || m.indexOf('429') < 0) throw e; await new Promise((r) => setTimeout(r, 65000)); } } } finally { clearInterval(hb); clearTimeout(to); }
}

const REQUIRED = ['background','foreground','card','card-foreground','popover','popover-foreground','primary','primary-foreground','secondary','secondary-foreground','muted','muted-foreground','accent','accent-foreground','success','warning','destructive','border','input','ring','sidebar','radius'];

export async function applyTokens(brief: string): Promise<string> {
  const sys = [
    'You are a design-token engineer. Map the DESIGN BRIEF onto the shadcn/ui CSS variables.',
    'Produce TWO blocks: ":root { ... }" (light theme) and ".dark { ... }" (dark theme). If the brief only defines one theme, derive the other consistently with the same brand.',
    'Each block must define exactly these variables: ' + REQUIRED.map((n) => '--' + n).join(', ') + '.',
    '--radius is a rem value. Other values are hex or rgba colors taken from the brief. Do not invent a brand color that is not in the brief.',
    'Reply ONLY with the CSS between the markers:',
    '<<<CSS>>>', '...', '<<<END>>>'
  ].join('\n');
  const out = await ask(sys, brief);
  const m = /<<<CSS>{2,3}([\s\S]*?)<<<END>{2,3}/.exec(out) || /<<<CSS>{2,3}([\s\S]*?)$/.exec(out);
  if (!m) throw new Error('Reponse sans marqueurs : ' + out.slice(0, 300));
  const css = m[1].trim();
  if (css.indexOf(':root') < 0 || css.indexOf('.dark') < 0) throw new Error('Il manque :root ou .dark');
  for (const n of REQUIRED) {
    const count = (css.match(new RegExp('--' + n + '\\s*:', 'g')) || []).length;
    if (count < 2) throw new Error('Variable manquante dans un des deux blocs : --' + n);
  }
  const gp = path.resolve(ROOT, 'app/globals.css');
  let g = read(gp).replace(/\n?\/\* APPLE-START \*\/[\s\S]*?\/\* APPLE-END \*\/\n?/, '\n');
  g = g.replace(/\s*$/, '\n') + '\n/* APPLE-START */\n' + css + '\n/* APPLE-END */\n';
  fs.writeFileSync(gp, g, 'utf-8');
  const lp = path.resolve(ROOT, 'app/layout.tsx');
  let l = read(lp);
  l = l.replace('bg-black bg-fixed', 'bg-background bg-fixed');
  l = l.replace('const d=true;', "const d=t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches;");
  fs.writeFileSync(lp, l, 'utf-8');
  git('add', '--', 'app/globals.css', 'app/layout.tsx');
  git('commit', '-m', 'ui(apple): jetons design system apple', '--', 'app/globals.css', 'app/layout.tsx');
  return 'Jetons appliques, commit ' + git('rev-parse', '--short', 'HEAD');
}

function walk(dir: string, out: string[]) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.next', 'ui'].includes(e.name)) continue;
    const p = dir + '/' + e.name;
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.tsx')) out.push(p);
  }
}

export async function listTargets(max: number): Promise<string[]> {
  const all: string[] = [];
  for (const d of ['components', 'app']) if (fs.existsSync(path.resolve(ROOT, d))) walk(d, all);
  const keep = all.filter((f) => {
    if (f === 'app/layout.tsx') return false;
    const code = read(path.resolve(ROOT, f));
    const lines = code.split('\n').length;
    if (lines < 15 || lines > 140) return false;
    if (/['"]use server['"]/.test(code) || code.indexOf('dangerouslySetInnerHTML') >= 0) return false;
    let last = '';
    try { last = git('log', '-1', '--format=%s', '--', f); } catch {}
    return !last.startsWith('ui(apple)');
  });
  keep.sort((a, b) => Number(b.startsWith('components')) - Number(a.startsWith('components')) || a.localeCompare(b));
  return keep.slice(0, max);
}

const modsOf = (s: string) => new Set(Array.from(s.matchAll(/from\s+['"]([^'"]+)['"]/g)).map((m) => m[1]));
const logicNames = (s: string) => {
  const names: string[] = [];
  for (const m of s.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]/g)) {
    if (/^(@\/lib|\.{1,2}\/)/.test(m[2])) for (const n of m[1].split(',')) { const x = n.trim().split(/\s+as\s+/).pop(); if (x) names.push(x); }
  }
  return names;
};
const hardColors = (s: string) => (s.match(/#[0-9a-fA-F]{6}\b|\b(?:zinc|slate|gray|neutral)-\d{2,3}\b|text-(?:black|white)\b/g) || []).length;

export async function refactorFile(file: string, brief: string, lastError: string): Promise<void> {
  const full = path.resolve(ROOT, file);
  const cur = read(full);
  const sys = [
    'You are a senior frontend engineer (Next.js 15, React 19, TypeScript, Tailwind 4, shadcn/ui).',
    'Restyle the given file to follow the DESIGN BRIEF (Apple style: generous whitespace, large radii, restrained color, clear typographic hierarchy).',
    'RULES:',
    '- Change ONLY layout markup and Tailwind classes. Never change logic, props, state, data fetching, server actions, routes, text content or exports.',
    '- Colors ONLY through shadcn tokens: bg-background, bg-card, bg-muted, bg-primary, text-foreground, text-muted-foreground, text-primary-foreground, border-border, ring-ring. No hex, no zinc/slate/gray/neutral, no text-white/text-black.',
    '- Keep the use client directive if present. Allowed NEW imports: react and lucide-react only.',
    'Reply ONLY with the complete file between these markers, no other text:',
    '<<<FILE: ' + file + '>>>', '...full file...', '<<<END_FILE>>>'
  ].join('\n');
  const user = [
    'DESIGN BRIEF:\n' + brief.slice(0, 5000),
    lastError ? 'PREVIOUS ATTEMPT FAILED, FIX THIS:\n' + lastError : '',
    'CURRENT FILE ' + file + ':\n' + cur
  ].join('\n\n');
  const out = await ask(sys, user);
  const t = /<<<FILE:[^\n>]*>{2,3}([\s\S]*?)<<<END_FILE>{2,3}/.exec(out);
  const code = (t ? t[1] : '').trim();
  if (!code) throw new Error('Aucun fichier exploitable : ' + out.slice(0, 300));
  if (code.length < cur.length * 0.6) throw new Error('Fichier genere trop court (' + code.length + ' vs ' + cur.length + ')');
  if (/use client/.test(cur) && !/use client/.test(code)) throw new Error('La directive use client a disparu.');
  for (const m of cur.matchAll(/export\s+(?:default\s+)?(?:async\s+)?(?:function|const|class)\s+([A-Za-z0-9_]+)/g)) {
    if (code.indexOf(m[1]) < 0) throw new Error('Export manquant : ' + m[1]);
  }
  const orig = modsOf(cur);
  for (const m of modsOf(code)) if (!orig.has(m) && m !== 'react' && m !== 'lucide-react') throw new Error('Import non autorise : ' + m);
  for (const n of logicNames(cur)) if (code.indexOf(n) < 0) throw new Error('Import de logique supprime : ' + n);
  if (hardColors(code) > hardColors(cur)) throw new Error('Couleur en dur ajoutee (hex, zinc, slate, gray, text-white, text-black). Utiliser les jetons.');
  fs.writeFileSync(full, code + '\n', 'utf-8');
}

export async function typecheck(file: string): Promise<{ ok: boolean; log: string }> {
  const ctx = Context.current();
  const hb = setInterval(() => ctx.heartbeat(), 15000);
  try {
    await pexec('npx tsc --noEmit', { cwd: ROOT, maxBuffer: 50 * 1024 * 1024 });
    return { ok: true, log: '' };
  } catch (err: any) {
    const out: string = (err.stdout || '') + '\n' + (err.stderr || '');
    if (out.indexOf('error TS') < 0) return { ok: false, log: 'tsc a echoue sans erreur TS : ' + out.slice(0, 400) };
    const mine = out.split('\n').filter((l) => l.replace(/\\/g, '/').indexOf(file) >= 0);
    return mine.length ? { ok: false, log: mine.slice(0, 15).join('\n') } : { ok: true, log: '' };
  } finally { clearInterval(hb); }
}

export async function commitFile(file: string): Promise<string> {
  git('add', '--', file);
  git('commit', '-m', 'ui(apple): ' + file, '--', file);
  return git('rev-parse', '--short', 'HEAD');
}

export async function rollbackFile(file: string): Promise<void> {
  git('checkout', 'HEAD', '--', file);
  if (git('status', '--porcelain', '--untracked-files=no', '--', file)) throw new Error('Rollback incomplet : ' + file);
}