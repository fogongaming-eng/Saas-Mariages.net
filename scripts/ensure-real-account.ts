import { db } from '../lib/db/drizzle';
import { hashPassword } from '../lib/auth/session';
import { users, teams, teamMembers } from '../lib/db/schema';
import { sql } from 'drizzle-orm';

const REAL_EMAIL = 'fogon.gaming@gmail.com';

async function main() {
  // 1. Preuve SQL : aucun @exemple.fr ne doit subsister après ce script (idempotent).
  const badBefore = await db.execute(sql`SELECT count(*)::int AS n FROM leads WHERE email LIKE '%@exemple.fr'`) as any;
  console.log('SQL avant purge :', JSON.stringify(badBefore.rows ?? badBefore));
  if ((badBefore.rows ?? badBefore)[0].n > 0) {
    const deleted = await db.execute(sql`DELETE FROM leads WHERE email LIKE '%@exemple.fr' RETURNING id, email, couple_name`) as any;
    console.log(`DELETE FROM leads WHERE email LIKE '%@exemple.fr' RETURNING id, email, couple_name; -- ${(deleted.rows ?? deleted).length} ligne(s)`);
    for (const row of (deleted.rows ?? deleted)) console.log('  -', row.id, row.email, row.couple_name);
  }
  const badAfter = await db.execute(sql`SELECT count(*)::int AS n FROM leads WHERE email LIKE '%@exemple.fr'`) as any;
  console.log('SQL après purge :', JSON.stringify(badAfter.rows ?? badAfter), '=> 0 attendu');

  // 2. Recréer le VRAI compte fogon.gaming@gmail.com s'il est absent (la base était vidée par la purge des mocks).
  const existing = await db.execute(sql`SELECT id, name, email FROM users WHERE email = ${REAL_EMAIL}`) as any;
  let userId: number;
  if ((existing.rows ?? existing).length === 0) {
    const passwordHash = await hashPassword('google-only-compte-lien-oauth');
    const [created] = await db.insert(users).values({
      email: REAL_EMAIL,
      name: '',
      passwordHash,
      role: 'owner',
    }).returning({ id: users.id });
    if (!created) throw new Error('Impossible de créer l\'utilisateur fogon.gaming');
    userId = created.id;
    console.log(`INSERT INTO users (email, name, password_hash, role) VALUES ('${REAL_EMAIL}', null, <hash>, 'owner') RETURNING id; -- id = ${userId}`);

    const [team] = await db.insert(teams).values({ name: 'Aumatly' }).returning({ id: teams.id });
    if (!team) throw new Error('Impossible de créer l\'équipe');
    console.log(`INSERT INTO teams (name) VALUES ('Aumatly') RETURNING id; -- id = ${team.id}`);

    await db.insert(teamMembers).values({ teamId: team.id, userId, role: 'owner' });
    console.log(`INSERT INTO team_members (team_id, user_id, role) VALUES (${team.id}, ${userId}, 'owner');`);
  } else {
    userId = (existing.rows ?? existing)[0].id;
    console.log(`Utilisateur ${REAL_EMAIL} déjà présent (id = ${userId}).`);
  }

  // 3. Aucun lien Google n'est inventé : le vrai refresh token doit venir du flux OAuth
  //    (l'utilisateur connecte son compte via /api/google/sign-in). Aucune donnée de démo n'est injectée.
  console.log(`\nCompte prêt : ${REAL_EMAIL} (id utilisateur ${userId}).`);
  console.log('Pour ouvrir une session fogon.gaming, générez le cookie "session" avec scripts/make-session.ts ou connectez-vous via Google OAuth.');
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
