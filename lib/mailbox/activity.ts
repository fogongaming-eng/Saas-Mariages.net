import 'server-only';

import { and, count, eq, gte, sql } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { MAIL_CATEGORIES, mailItems, type MailCategory } from '@/lib/db/schema';
import { addDays, mondayOf, type DayCount } from './heatmap';

/** Instant de réception d'un e-mail, à l'heure de Paris (les dates sont gardées en UTC). */
export const parisReceived = sql`((coalesce(${mailItems.receivedAt}, ${mailItems.createdAt}) at time zone 'UTC') at time zone 'Europe/Paris')`;
/** Jour de réception à l'heure de Paris (« 2026-11-07 »). */
export const parisDay = sql<string>`to_char(${parisReceived}, 'YYYY-MM-DD')`;

export type MailActivity = {
  today: string;
  days: DayCount[];
  /** E-mails par heure de la journée (0 à 23 h, heure de Paris), sur la même période. */
  hours: number[];
  /** E-mails par jour de la semaine (lundi en premier). */
  weekdays: number[];
  /** Douze derniers mois, par catégorie. */
  months: { month: string; byCategory: Record<MailCategory, number>; total: number }[];
};

const empty = () => Object.fromEntries(MAIL_CATEGORIES.map((category) => [category, 0])) as Record<MailCategory, number>;

/** Activité de la boîte de cet espace sur un an (53 semaines), à l'heure de Paris : quatre petites requêtes groupées. */
export async function mailActivity(teamId: number, now = new Date()): Promise<MailActivity> {
  const today = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(now);
  const first = addDays(mondayOf(today), -7 * 52);
  // Marge d'un jour côté UTC : le filtre fin se fait sur le jour de Paris.
  const since = new Date(`${addDays(first, -1)}T00:00:00Z`);
  const scope = and(eq(mailItems.teamId, teamId), gte(sql`coalesce(${mailItems.receivedAt}, ${mailItems.createdAt})`, since), sql`${parisDay} >= ${first}`);
  const hour = sql<number>`extract(hour from ${parisReceived})::int`;
  const weekday = sql<number>`extract(isodow from ${parisReceived})::int`;
  const [byDay, byHour, byWeekday] = await Promise.all([
    db.select({ day: parisDay, category: mailItems.category, value: count() }).from(mailItems).where(scope).groupBy(parisDay, mailItems.category),
    db.select({ hour, value: count() }).from(mailItems).where(scope).groupBy(hour),
    db.select({ weekday, value: count() }).from(mailItems).where(scope).groupBy(weekday),
  ]);
  const days = new Map<string, DayCount>();
  for (const row of byDay) {
    const entry = days.get(row.day) ?? { day: row.day, total: 0, byCategory: {} };
    entry.byCategory[row.category] = (entry.byCategory[row.category] ?? 0) + row.value;
    entry.total += row.value;
    days.set(row.day, entry);
  }
  const hours = Array.from({ length: 24 }, (_, index) => byHour.find((row) => Number(row.hour) === index)?.value ?? 0);
  const weekdays = Array.from({ length: 7 }, (_, index) => byWeekday.find((row) => Number(row.weekday) === index + 1)?.value ?? 0);
  const currentMonth = today.slice(0, 7);
  const months = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(`${currentMonth}-01T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() - (11 - index));
    return { month: date.toISOString().slice(0, 7), byCategory: empty(), total: 0 };
  });
  for (const entry of days.values()) {
    const month = months.find((item) => item.month === entry.day.slice(0, 7));
    if (!month) continue;
    for (const [category, value] of Object.entries(entry.byCategory)) {
      if ((MAIL_CATEGORIES as readonly string[]).includes(category)) month.byCategory[category as MailCategory] += value;
      month.total += value;
    }
  }
  return { today, days: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)), hours, weekdays, months };
}
