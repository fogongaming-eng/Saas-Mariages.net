/**
 * Où sont les sauvegardes et ce que dit leur journal : lu par le bilan des connexions (aussi dans l'application),
 * sans rien charger d'autre que le système de fichiers.
 */
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

type Env = Record<string, string | undefined>;

export type BackupPaths = { dir: string; keyFile: string; copyDir: string | null };

export function backupPaths(env: Env = process.env, home = homedir()): BackupPaths {
  const base = join(home, '.aumatly');
  return {
    dir: env.AUMATLY_SAUVEGARDES_DIR || join(base, 'sauvegardes'),
    keyFile: env.AUMATLY_SAUVEGARDE_CLE_FICHIER || join(base, 'sauvegarde.cle'),
    copyDir: env.AUMATLY_SAUVEGARDE_COPIE?.trim() || null,
  };
}

export type JournalEntry = {
  file: string;
  createdAt: string;
  bytes: number;
  tables: number;
  rows: number;
  /** Restaurée dans une base jetable puis relue. */
  verified: boolean;
  copied: boolean;
  error?: string;
};

export const journalFile = (dir: string) => join(dir, 'journal.json');

export function readJournal(dir: string): JournalEntry[] {
  if (!existsSync(journalFile(dir))) return [];
  try {
    const entries = JSON.parse(readFileSync(journalFile(dir), 'utf8')) as JournalEntry[];
    return Array.isArray(entries) ? entries : [];
  } catch {
    return [];
  }
}

export const lastVerified = (entries: JournalEntry[]) => [...entries].reverse().find((entry) => entry.verified && !entry.error) ?? null;

/** Une sauvegarde est due si la dernière sauvegarde vérifiée a plus de `maxAgeHours` heures (ou n'existe pas). */
export function backupDue(entries: JournalEntry[], now = new Date(), maxAgeHours = 20) {
  const last = lastVerified(entries);
  return !last || now.getTime() - new Date(last.createdAt).getTime() > maxAgeHours * 3_600_000;
}
