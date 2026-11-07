// Calendrier d'activité des e-mails, façon GitHub (fichier pur, testé seul) : une colonne par semaine (lundi en haut),
// une case par jour, cinq teintes selon le nombre d'e-mails reçus ce jour-là (heure de Paris).

export type DayCount = { day: string; total: number; byCategory: Record<string, number> };
export type HeatCell = DayCount & { level: 0 | 1 | 2 | 3 | 4; future: boolean };
export type HeatWeek = { start: string; cells: HeatCell[] };
export type Heatmap = { weeks: HeatWeek[]; months: { label: string; column: number }[]; max: number; total: number; activeDays: number; busiest: DayCount | null };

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

/**
 * Les `weeks` dernières semaines jusqu'à `today` (inclus) : cases du futur marquées, mois repérés à leur première colonne.
 */
export function buildHeatmap(days: DayCount[], today: string, weeks = 53): Heatmap {
  const byDay = new Map(days.map((entry) => [entry.day, entry]));
  const first = addDays(mondayOf(today), -7 * (weeks - 1));
  const inRange = days.filter((entry) => entry.day >= first && entry.day <= today);
  const max = Math.max(0, ...inRange.map((entry) => entry.total));
  const grid: HeatWeek[] = [];
  const months: Heatmap['months'] = [];
  for (let column = 0; column < weeks; column++) {
    const start = addDays(first, column * 7);
    const cells = Array.from({ length: 7 }, (_, row): HeatCell => {
      const day = addDays(start, row);
      const found = byDay.get(day);
      const total = found?.total ?? 0;
      return { day, total, byCategory: found?.byCategory ?? {}, level: day > today ? 0 : levelOf(total, max), future: day > today };
    });
    // Le mois s'affiche au-dessus de la semaine qui contient son 1er jour (ou de la toute première colonne).
    const firstOfMonth = cells.find((cell) => cell.day.endsWith('-01'));
    if (column === 0 || firstOfMonth) {
      const month = Number((firstOfMonth ?? cells[0]!).day.slice(5, 7)) - 1;
      if (!(column === 0 && firstOfMonth === undefined && cells[0]!.day.slice(8) > '21')) months.push({ label: MONTHS[month]!, column });
    }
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
