import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';

export const VAULT_ROOT = process.env.OBSIDIAN_VAULT || process.cwd();

export type Frontmatter = Record<string, string | string[] | number | boolean>;
export type Note = { path: string; data: Frontmatter; body: string };

/** Parse un frontmatter YAML minimal (cle: valeur, listes avec -). */
export function parseFrontmatter(content: string): { data: Frontmatter; body: string } {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { data: {}, body: content };
  const raw = match[1];
  const body = match[2];
  const data: Frontmatter = {};
  let currentKey: string | null = null;
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const listMatch = line.match(/^\s*-\s+(.*)$/);
    if (listMatch && currentKey) {
      const arr = (data[currentKey] as string[]) || [];
      arr.push(listMatch[1].trim().replace(/^['"]|['"]$/g, ''));
      data[currentKey] = arr;
      continue;
    }
    const kv = line.match(/^([A-Za-z0-9_\-]+):\s*(.*)$/);
    if (kv) {
      currentKey = kv[1];
      const val = kv[2].trim();
      if (val === '') { data[currentKey] = []; continue; }
      if (val === 'true') { data[currentKey] = true; continue; }
      if (val === 'false') { data[currentKey] = false; continue; }
      if (/^-?\d+(\.\d+)?$/.test(val)) { data[currentKey] = Number(val); continue; }
      data[currentKey] = val.replace(/^['"]|['"]$/g, '');
    }
  }
  return { data, body };
}

export function stringifyFrontmatter(data: Frontmatter, body: string): string {
  const lines: string[] = ['---'];
  for (const [k, v] of Object.entries(data)) {
    if (Array.isArray(v)) {
      lines.push(`${k}:`);
      for (const item of v) lines.push(`  - ${item}`);
    } else {
      lines.push(`${k}: ${v}`);
    }
  }
  lines.push('---');
  lines.push('');
  lines.push(body.trimStart());
  return lines.join('\n');
}

export function readNote(absPath: string): Note {
  const content = readFileSync(absPath, 'utf8');
  const { data, body } = parseFrontmatter(content);
  return { path: absPath, data, body };
}

export function writeNote(absPath: string, data: Frontmatter, body: string): void {
  const dir = path.dirname(absPath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(absPath, stringifyFrontmatter(data, body), 'utf8');
}

export function listNotes(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...listNotes(full));
    else if (name.endsWith('.md')) out.push(full);
  }
  return out;
}

export function findNotesByMeta(dir: string, key: string, value: unknown): Note[] {
  return listNotes(dir)
    .map(readNote)
    .filter((n) => n.data[key] === value);
}

export function vaultPath(...parts: string[]): string {
  return path.join(VAULT_ROOT, ...parts);
}
