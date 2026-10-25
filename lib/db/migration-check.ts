// Garde-fou des migrations : une base qui a reçu des migrations d'une autre version du code
// (autre dossier, autre branche) ne doit pas être modifiée par celle-ci. Sinon drizzle sauterait
// en silence les migrations de ce code (classées par date) et l'application casserait en ligne.

export type MigrationCheck = { ok: true; pending: number } | { ok: false; foreign: number; message: string };

export function checkMigrationHistory(applied: string[], local: string[]): MigrationCheck {
  const known = new Set(local);
  const foreign = applied.filter((hash) => !known.has(hash));
  if (foreign.length) {
    return {
      ok: false,
      foreign: foreign.length,
      message: `Base incompatible : elle a reçu ${foreign.length} migration(s) d'une autre version d'Aumatly, absente de ce code. `
        + 'Rien n’a été modifié. Utilisez une base dédiée à cette version (POSTGRES_URL), ou fusionnez d’abord les deux versions du code.',
    };
  }
  const done = new Set(applied);
  return { ok: true, pending: local.filter((hash) => !done.has(hash)).length };
}
