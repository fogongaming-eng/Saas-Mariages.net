// Calendrier d'activité des e-mails, façon GitHub (fichier pur, testé seul) : une colonne par semaine (lundi en haut),
// une case par jour sur douze mois civils, cinq teintes selon le nombre d'e-mails reçus ce jour-là (heure de Paris).

export type DayCount = { day: string; total: number; byCategory: Record<string, number> };
/** `before` : avant la période (début de la première semaine) ; `future` : après aujourd'hui. Ni l'un ni l'autre ne compte. */
export type HeatCell = DayCount & { level: 0 | 1 | 2 | 3 | 4; future: boolean; before: boolean };
export type HeatWeek = { start: string; cells: HeatCell[] };
export type HeatMonth = { key: string; label: string; column: number };
export type Heatmap = { weeks: HeatWeek[]; months: HeatMonth[]; max: number; total: number; activeDays: number; busiest: DayCount | null };

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** « 2026-11-07 » + n jours (calcul en UTC : aucune heure d'été ne décale les jours). */
export function addDays(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

/** Lundi de la semaine du jour donné. */
export function mondayOf(day: string): string {
  const weekday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(day, -weekday);
}

/** Teinte d'une case : 0 sans e-mail, puis quatre paliers jusqu'au jour le plus chargé. */
export function levelOf(count: number, max: number): HeatCell['level'] {
  if (count <= 0 || max <= 0) return 0;
  const ratio = count / max;
  return ratio > 0.75 ? 4 : ratio > 0.5 ? 3 : ratio > 0.25 ? 2 : 1;
}

/** Premier jour de la période : le 1er du mois, onze mois avant celui d'aujourd'hui (douze mois civils en tout). */
export function periodStart(today: string): string {
  const date = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() - 11);
  return date.toISOString().slice(0, 10);
}

const WEEK_MS = 7 * 86_400_000;

/**
 * Les semaines de `from` à `today` (inclus) : cases hors période marquées, chaque mois repéré à la colonne de son 1er jour.
 */
export function buildHeatmap(days: DayCount[], today: string, from = periodStart(today)): Heatmap {
  const byDay = new Map(days.map((entry) => [entry.day, entry]));
  const first = mondayOf(from);
  const weeks = Math.round((Date.parse(`${mondayOf(today)}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / WEEK_MS) + 1;
  const inRange = days.filter((entry) => entry.day >= from && entry.day <= today);
  const max = Math.max(0, ...inRange.map((entry) => entry.total));
  const grid: HeatWeek[] = [];
  const months: HeatMonth[] = [];
  for (let column = 0; column < weeks; column++) {
    const start = addDays(first, column * 7);
    const cells = Array.from({ length: 7 }, (_, row): HeatCell => {
      const day = addDays(start, row);
      const before = day < from;
      const future = day > today;
      const found = before || future ? undefined : byDay.get(day);
      const total = found?.total ?? 0;
      return { day, total, byCategory: found?.byCategory ?? {}, level: found ? levelOf(total, max) : 0, future, before };
    });
    const opening = cells.find((cell) => !cell.before && !cell.future && (cell.day.endsWith('-01') || cell.day === from));
    if (opening) months.push({ key: opening.day.slice(0, 7), label: MONTHS[Number(opening.day.slice(5, 7)) - 1]!, column });
    grid.push({ start, cells });
  }
  const busiest = inRange.reduce<DayCount | null>((best, entry) => (!best || entry.total > best.total ? entry : best), null);
  return {
    weeks: grid,
    months,
    max,
    total: inRange.reduce((sum, entry) => sum + entry.total, 0),
    activeDays: inRange.filter((entry) => entry.total > 0).length,
    busiest: busiest && busiest.total > 0 ? busiest : null,
  };
}
