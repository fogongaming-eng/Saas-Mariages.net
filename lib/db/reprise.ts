/**
 * Reprise des données d'une ancienne base (fichier JSON exporté, par exemple depuis Supabase « Nuptia ») dans le
 * moteur PostgreSQL d'Aumatly. Tout ou rien (transaction de l'appelant) ; ordre des clés étrangères respecté ;
 * identifiants conservés puis compteurs remis à niveau ; colonnes inconnues ignorées, colonnes nouvelles à leur
 * valeur par défaut ; conversion des valeurs faite par PostgreSQL (jsonb_populate_recordset). Relancer ne crée
 * aucun doublon. Les e-mails triés et l'historique des agents ne sont pas repris : le tri Gmail les reconstruit.
 */
export type RepriseFile = {
  source: string;
  exportedAt: string;
  format: number;
  tables: Record<string, Record<string, unknown>[]>;
};

/** Exécute une requête paramétrée et rend ses lignes (postgres.js, PGlite…). */
export type Exec = (query: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;

export type RepriseResult =
  | { status: 'importe'; counts: Record<string, number> }
  | { status: 'deja_fait' }
  | { status: 'conflit'; detail: string };

/** Tables reprises, parents avant enfants. */
export const REPRISE_ORDER = [
  'runtime_profiles', 'teams', 'users', 'team_members', 'agents', 'agent_budget', 'business_profiles', 'templates',
  'usage_counters', 'reports', 'blocked_dates', 'leads', 'lead_messages', 'notifications', 'constitution_violations',
  'activity_logs',
] as const;

const ident = (name: string) => `"${name.replace(/"/g, '""')}"`;

/** Corrections pour le schéma actuel (mêmes règles que les migrations passées). */
function adapt(table: string, row: Record<string, unknown>): Record<string, unknown> {
  if (table === 'users') {
    const email = String(row.email ?? '');
    return { ...row, name: row.name ?? email.split('@')[0] ?? '', password_hash: row.password_hash ?? '' };
  }
  // L'historique des agents n'est pas repris : le lien vers une exécution disparue est retiré.
  if (table === 'constitution_violations') return { ...row, run_id: null };
  return row;
}

export const DEMO_EMAIL = 'demo@aumatly.fr';

/**
 * Le compte de démonstration (identifiants publics, couples inventés) n'est jamais repris dans la vraie base, ni son
 * équipe quand il en est le seul membre, ni rien de ce qui leur appartient.
 */
export function withoutDemo(file: RepriseFile): RepriseFile {
  const users = file.tables.users ?? [];
  const demoUsers = new Set(users.filter((user) => String(user.email ?? '').toLowerCase() === DEMO_EMAIL).map((user) => Number(user.id)));
  if (demoUsers.size === 0) return file;
  const members = file.tables.team_members ?? [];
  const demoTeams = new Set(members
    .filter((member) => demoUsers.has(Number(member.user_id)))
    .map((member) => Number(member.team_id))
    .filter((teamId) => members.filter((member) => Number(member.team_id) === teamId).every((member) => demoUsers.has(Number(member.user_id)))));
  const keep = (table: string, row: Record<string, unknown>) => {
    if (table === 'users') return !demoUsers.has(Number(row.id));
    if (table === 'teams') return !demoTeams.has(Number(row.id));
    if ('team_id' in row && demoTeams.has(Number(row.team_id))) return false;
    if ('user_id' in row && demoUsers.has(Number(row.user_id))) return false;
    return true;
  };
  const tables = Object.fromEntries(Object.entries(file.tables).map(([table, rows]) => [table, rows.filter((row) => keep(table, row))]));
  return { ...file, tables };
}

export function isRepriseFile(value: unknown): value is RepriseFile {
  const file = value as RepriseFile;
  return Boolean(file && typeof file === 'object' && file.tables && typeof file.tables === 'object' && Array.isArray(file.tables.users));
}

export async function importReprise(exec: Exec, source: RepriseFile): Promise<RepriseResult> {
  const file = withoutDemo(source);
  const incoming = (file.tables.users ?? []) as { id: number; email: string }[];
  const present = await exec('select id, lower(email) as email from users') as { id: number; email: string }[];
  for (const user of incoming) {
    const email = String(user.email).toLowerCase();
    const sameId = present.find((row) => Number(row.id) === Number(user.id));
    const sameEmail = present.find((row) => row.email === email);
    if ((sameId && sameId.email !== email) || (sameEmail && Number(sameEmail.id) !== Number(user.id))) {
      return { status: 'conflit', detail: `le compte n°${user.id} (${email}) ne correspond pas à celui déjà présent dans la base` };
    }
  }
  if (incoming.length > 0 && incoming.every((user) => present.some((row) => Number(row.id) === Number(user.id)))) {
    return { status: 'deja_fait' };
  }

  const counts: Record<string, number> = {};
  const columnsOf = new Map<string, Set<string>>();
  for (const table of REPRISE_ORDER) {
    columnsOf.set(table, new Set((await exec(
      'select column_name from information_schema.columns where table_schema = current_schema() and table_name = $1',
      [table],
    )).map((row) => String(row.column_name))));
  }
  for (const table of REPRISE_ORDER) {
    const rows = (file.tables[table] ?? []).map((row) => adapt(table, row));
    if (rows.length === 0) continue;
    const columns = columnsOf.get(table)!;
    const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))].filter((key) => columns.has(key));
    if (keys.length === 0) continue;
    const list = keys.map(ident).join(', ');
    // Paramètre transmis comme texte puis converti par PostgreSQL : postgres.js réencoderait un paramètre jsonb.
    const inserted = await exec(
      `insert into ${ident(table)} (${list}) select ${list} from jsonb_populate_recordset(null::${ident(table)}, $1::text::jsonb) on conflict do nothing returning 1`,
      [JSON.stringify(rows)],
    );
    counts[table] = inserted.length;
  }

  // Connexions des comptes repris (même règle que la migration 0016) : mot de passe et Google.
  await exec(`insert into auth_accounts (id, account_id, provider_id, user_id, password, created_at, updated_at)
    select 'legacy-credential-' || id::text, id::text, 'credential', id, password_hash, now(), now()
    from users where password_hash <> '' on conflict (provider_id, account_id) do nothing`);
  await exec(`insert into auth_accounts (id, account_id, provider_id, user_id, created_at, updated_at)
    select 'legacy-google-' || id::text, google_subject, 'google', id, now(), now()
    from users where google_subject is not null on conflict (provider_id, account_id) do nothing`);
  await exec('update users set email_verified = true where google_subject is not null');

  // Identifiants conservés : les compteurs repartent après le plus grand.
  for (const table of REPRISE_ORDER) {
    if (!columnsOf.get(table)?.has('id')) continue;
    await exec(`select setval(pg_get_serial_sequence($1, 'id'), coalesce((select max(id) from ${ident(table)}), 1),
      (select max(id) from ${ident(table)}) is not null)
      where pg_get_serial_sequence($1, 'id') is not null`, [table]);
  }
  return { status: 'importe', counts };
}
