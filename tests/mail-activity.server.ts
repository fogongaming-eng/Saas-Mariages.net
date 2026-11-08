import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/lib/db/schema';
import { mailActivity } from '@/lib/mailbox/activity';

// Calendrier d'activité : les jours et les heures sont ceux de Paris, et chaque espace ne compte que ses e-mails.
test('activité de la boîte sur douze mois civils, à l’heure de Paris, sans les e-mails d’un autre espace', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'A' }, { name: 'B' }]).returning();
  assert.ok(teamA && teamB);
  let id = 0;
  const mail = (teamId: number, receivedAt: string, category: schema.MailCategory) => ({ teamId, gmailId: `m${++id}`, receivedAt: new Date(receivedAt), category, decidedBy: 'regle' as const });
  await database.insert(schema.mailItems).values([
    mail(teamA.id, '2026-11-07T23:30:00Z', 'demande'), // dimanche 8 novembre, 0 h 30 à Paris
    mail(teamA.id, '2026-11-07T08:15:00Z', 'publicite'), // samedi 7, 9 h 15
    mail(teamA.id, '2026-11-07T08:45:00Z', 'demande'),
    mail(teamA.id, '2026-07-14T10:00:00Z', 'administratif'), // été : 12 h à Paris
    mail(teamA.id, '2025-11-20T10:00:00Z', 'autre'), // jeudi, 11 h à Paris : avant les douze mois civils
    mail(teamA.id, '2025-01-02T10:00:00Z', 'autre'), // plus d'un an : hors calendrier
    mail(teamB.id, '2026-11-07T09:00:00Z', 'demande'),
  ]);

  const activity = await mailActivity(teamA.id, new Date('2026-11-08T10:00:00Z'));
  assert.equal(activity.today, '2026-11-08');
  assert.deepEqual(activity.days.map((day) => [day.day, day.total]), [['2026-07-14', 1], ['2026-11-07', 2], ['2026-11-08', 1]]);
  assert.deepEqual(activity.days.find((day) => day.day === '2026-11-07')?.byCategory, { publicite: 1, demande: 1 });
  assert.equal(activity.hours[0], 1, 'minuit et demi à Paris');
  assert.equal(activity.hours[9], 2);
  assert.equal(activity.hours[12], 1, 'heure d’été comprise');
  assert.equal(activity.hours[11], 0, 'le 20 novembre 2025 est avant la période : ni dans les jours, ni dans les heures');
  assert.equal(activity.weekdays[3], 0, 'ni dans les jours de la semaine');
  assert.equal(activity.weekdays[6], 1, 'dimanche');
  assert.equal(activity.weekdays[5], 2, 'samedi');
  assert.equal(activity.months.length, 12);
  assert.equal(activity.months.at(-1)?.month, '2026-11');
  assert.equal(activity.months.at(-1)?.total, 3);
  assert.equal(activity.months.at(-1)?.byCategory.demande, 2);
  assert.equal(activity.months.find((month) => month.month === '2026-07')?.byCategory.administratif, 1);

  const other = await mailActivity(teamB.id, new Date('2026-11-08T10:00:00Z'));
  assert.deepEqual(other.days.map((day) => day.day), ['2026-11-07'], 'le studio B ne voit que son e-mail');
});
