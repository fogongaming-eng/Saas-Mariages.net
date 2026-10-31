import { Context } from '@temporalio/activity';
import { callLLM } from './llm';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const OD_AIRTABLE = 'C:/Users/axelc/Tools/open-design/design-systems/dashboard';
let lastTarget = '';

const THEME_RULES = [
  'THEME RULES (mandatory, project uses shadcn tokens in light and dark mode):',
  '- Colors ONLY through tokens: bg-background, bg-card, bg-muted, text-foreground, text-muted-foreground, border-border, bg-primary, text-primary-foreground, ring-ring.',
  '- FORBIDDEN: raw hex values, zinc-*, slate-*, text-black, text-white, bg-white/xx, border-white/xx.',
  '- Radius: buttons rounded-xl, cards rounded-2xl, large panels rounded-3xl, grid cells rounded-none or rounded-sm.',
  '- Spacing on an 8px base (p-2, p-4, p-6, gap-2, gap-4). Borders 1px (border border-border).',
  '- Shadows light only (shadow-sm). Headings font-medium, never font-black. Body text with slight positive tracking (tracking-wide).',
  '- One single accent (bg-primary) for the main action and focus rings. Everything else neutral.',
  '- Allowed imports ONLY: react, lucide-react, framer-motion (import { motion } from "framer-motion"), and modules the file already imports.',
  '- Keep the existing props, exports, server action imports and the use client directive unchanged.'
].join('\n');

const KIND_HINTS: Record<string, string> = {
  doc: 'Document editor: centered column (max-w-3xl mx-auto), generous line height, sticky slim toolbar with lucide icons, discreet save status.',
  sheet: 'Spreadsheet: dense grid, header row bg-muted text-muted-foreground text-xs, row numbers column, cells h-9 border border-border, active cell ring-2 ring-ring, formula bar above.',
  explorer: 'Explorer: breadcrumb, rows or cards with border border-border rounded-2xl, hover:bg-muted, small type badges.'
};

export async function consultOpenUIDesign(targetKind: 'doc' | 'sheet' | 'explorer'): Promise<string> {
  let charter = '';
  try {
    const md = fs.readFileSync(OD_AIRTABLE + '/DESIGN.md', 'utf-8');
    const start = md.indexOf('## 4.');
    const end = md.indexOf('## 8.');
    if (start >= 0 && end > start) charter = md.slice(start, end);
  } catch {}
  return [
    'OPEN DESIGN REFERENCE (dashboard: layout, density and component structure; colors come from the shadcn tokens):',
    charter || '(DESIGN.md unavailable)',
    THEME_RULES,
    'SCREEN HINT: ' + (KIND_HINTS[targetKind] || '')
  ].join('\n\n');
}

function exportedNames(code: string): string[] {
  const re = /export\s+(?:default\s+)?(?:async\s+)?(?:function|const|class)\s+([A-Za-z0-9_]+)/g;
  const names: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(code)) !== null) names.push(m[1]);
  return names;
}

export async function generateCodeWithQwen(
  filePath: string,
  designSpec: string,
  lastError?: string,
  goal?: string
): Promise<string> {
  const ctx = Context.current();
  lastTarget = filePath.replace(/\\/g, '/');
  const fullPath = path.resolve(process.cwd(), filePath);
  const currentCode = fs.existsSync(fullPath) ? fs.readFileSync(fullPath, 'utf-8').replace(/^\uFEFF/, '') : '';
  const hb = setInterval(() => ctx.heartbeat(), 15000);

  const sysPrompt = [
    'You are a senior frontend engineer (Next.js 15, React 19, TypeScript, Tailwind 4).',
    'Rewrite the given file to achieve the GOAL, following the design rules.',
    'Reply ONLY with the complete file between these markers, no other text:',
    '<<<FILE: ' + filePath + '>>>',
    '...full file...',
    '<<<END_FILE>>>'
  ].join('\n');

  const userPrompt = [
    'GOAL: ' + (goal || 'Improve the visual design.'),
    designSpec,
    lastError ? 'PREVIOUS ATTEMPT FAILED WITH THIS ERROR, FIX IT:\n' + lastError : '',
    'CURRENT FILE ' + filePath + ':',
    currentCode
  ].join('\n\n');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8 * 60 * 1000);

  try {
    const content: string = await callLLM(sysPrompt, userPrompt, controller.signal);
const FENCE = String.fromCharCode(96).repeat(3);
    const fenceRe = new RegExp(FENCE + '[a-zA-Z]*\\r?\\n([\\s\\S]*?)' + FENCE, 'g');
    let code = '';
    const tagged = /<<<FILE:[^\n>]*>>>([\s\S]*?)<<<END_FILE>>>/.exec(content);
    if (tagged) {
      code = tagged[1];
    } else {
      const blocks = Array.from(content.matchAll(fenceRe)).map((m) => m[1]);
      blocks.sort((a, b) => b.length - a.length);
      if (blocks.length) code = blocks[0];
    }
    code = code.trim();
    if (!code) throw new Error('Aucun code exploitable. Debut de la reponse : ' + content.slice(0, 400));

    if (code.length < 200) throw new Error('Fichier genere trop court.');
    if (/use client/.test(currentCode) && !/use client/.test(code)) {
      throw new Error('La directive use client a disparu.');
    }
    for (const name of exportedNames(currentCode)) {
      if (code.indexOf(name) < 0) throw new Error('Export manquant par rapport a l original : ' + name);
    }

    const bad = (s: string) => (s.match(/#[0-9a-fA-F]{6}\b|\b(?:zinc|slate)-\d{2,3}\b|text-(?:black|white)\b/g) || []).length;
    if (bad(code) > bad(currentCode)) throw new Error('Regles de theme violees : couleur en dur (hex, zinc, slate, text-white ou text-black). Utiliser uniquement les jetons shadcn.');
    fs.writeFileSync(fullPath, code + '\n', 'utf-8');
    return code;
  } finally {
    clearInterval(hb);
    clearTimeout(timeout);
  }
}

// Meme nom que avant pour ne pas toucher au workflow : verifie maintenant avec tsc, sur le fichier cible.
export async function runBuildCheck(): Promise<{ ok: boolean; log: string }> {
  try {
    execSync('npx tsc --noEmit', { stdio: 'pipe', encoding: 'utf-8', maxBuffer: 50 * 1024 * 1024 });
    return { ok: true, log: '' };
  } catch (err: any) {
    const out: string = (err.stdout || '') + '\n' + (err.stderr || '');
    const mine = out.split('\n').filter((l) => lastTarget && l.indexOf(lastTarget) >= 0);
    if (mine.length === 0) return out.indexOf('error TS') < 0 ? { ok: false, log: 'tsc a echoue sans erreur TS : ' + out.slice(0, 400) } : { ok: true, log: '' };
    return { ok: false, log: mine.slice(0, 15).join('\n') };
  }
}

export async function commitSuccess(filePath: string, title: string): Promise<string> {
  execSync('git add "' + filePath + '"', { stdio: 'ignore' });
  execSync('git commit -m "feat(ui): ' + title.replace(/"/g, '') + '" -- "' + filePath + '"', { stdio: 'ignore' });
  const hash = execSync('git rev-parse --short HEAD', { encoding: 'utf-8' }).trim();
  const logPath = path.resolve(process.cwd(), 'EVOLUTION_LOG.md');
  fs.appendFileSync(logPath, '- [' + new Date().toLocaleTimeString('fr-FR') + '] OK ' + title + ' (' + hash + ')\n', 'utf-8');
  return hash;
}

export async function rollbackFile(filePath: string, backupContent: string): Promise<void> {
  const fullPath = path.resolve(process.cwd(), filePath);
  if (backupContent) fs.writeFileSync(fullPath, backupContent, 'utf-8');
}

export async function backupFileContent(filePath: string): Promise<string> {
  const fullPath = path.resolve(process.cwd(), filePath);
  if (!fs.existsSync(fullPath)) return '';
  return fs.readFileSync(fullPath, 'utf-8');
}