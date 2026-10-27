import { db } from '../lib/db/drizzle';
import { sql } from 'drizzle-orm';

async function tableCount(name: string) {
  const rows = await db.execute(sql`SELECT count(*)::int AS n FROM ${sql.identifier(name)}`) as any;
  return (rows.rows ?? rows)[0].n;
}

async function main() {
  for (const name of ['users', 'teams', 'team_members', 'destinations', 'mailbox_syncs', 'mail_items', 'leads']) {
    try {
      console.log(`${name}: ${await tableCount(name)}`);
    } catch (e) {
      console.log(`${name}: ERREUR ${(e as Error).message}`);
    }
  }

  const badLeads = await db.execute(`SELECT id, email, couple_name FROM leads WHERE email LIKE '%@exemple.fr'` as any);
  console.log('Leads @exemple.fr restants :', JSON.stringify((badLeads as any).rows ?? badLeads));
  const fogonUsers = await db.execute(`SELECT id, name, email, google_subject FROM users WHERE email = 'fogon.gaming@gmail.com'` as any);
  console.log('Utilisateur fogon.gaming :', JSON.stringify((fogonUsers as any).rows ?? fogonUsers));
  const googleDests = await db.execute(`SELECT id, team_id, kind, enabled, config FROM destinations WHERE kind = 'google'` as any);
  console.log('Destinations Google :', JSON.stringify((googleDests as any).rows ?? googleDests));
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
