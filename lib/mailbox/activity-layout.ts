// Place de chaque jour dans les deux vues du cadre « Activité » (fichier pur, testé seul). Calendrier : la colonne de sa
// semaine et la ligne de son jour. Statistiques : la barre de son mois, où les jours s'empilent du 1er (en bas) au dernier ;
// départ et hauteur en fraction de la barre la plus haute. Chaque case reste ainsi le même jour d'une vue à l'autre.

import type { HeatCell, Heatmap } from './heatmap';

export type CalendarSpot = { column: number; row: number };
export type BarSpot = { month: number; start: number; size: number; top: boolean };
export type ActivityMonth = { key: string; label: string; name: string; total: number; byCategory: Record<string, number> };
export type ActivityLayout = { months: ActivityMonth[]; calendar: Record<string, CalendarSpot>; bars: Record<string, BarSpot> };

/** Hauteur minimale d'un mois qui a reçu au moins un e-mail : visible même à côté d'un mois cent fois plus chargé. */
export const MIN_BAR = 0.03;

const NAMES = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

export function activityLayout(map: Heatmap): ActivityLayout {
  const position = new Map(map.months.map((month, index) => [month.key, index]));
  const months: ActivityMonth[] = map.months.map((month) => ({
    key: month.key,
    label: month.label,
    name: `${NAMES[Number(month.key.slice(5, 7)) - 1]} ${month.key.slice(0, 4)}`,
    total: 0,
    byCategory: {},
  }));
  const calendar: Record<string, CalendarSpot> = {};
  const days: { cell: HeatCell; month: number }[] = [];
  map.weeks.forEach((week, column) => week.cells.forEach((cell, row) => {
    const month = position.get(cell.day.slice(0, 7));
    if (cell.before || cell.future || month === undefined) return;
    calendar[cell.day] = { column, row };
    days.push({ cell, month });
    const entry = months[month]!;
    entry.total += cell.total;
    for (const [key, value] of Object.entries(cell.byCategory)) entry.byCategory[key] = (entry.byCategory[key] ?? 0) + value;
  }));

  const highest = Math.max(0, ...months.map((month) => month.total));
  // Part de la barre la plus haute occupée par chaque mois (3 % au moins dès un e-mail).
  const height = months.map((month) => (highest && month.total ? Math.max(month.total / highest, MIN_BAR) : 0));
  const below = months.map(() => 0);
  const topDay = new Map<number, string>();
  const bars: Record<string, BarSpot> = {};
  for (const { cell, month } of days.sort((a, b) => a.cell.day.localeCompare(b.cell.day))) {
    const total = months[month]!.total;
    const share = (count: number) => (total ? (count / total) * height[month]! : 0);
    bars[cell.day] = { month, start: share(below[month]!), size: share(cell.total), top: false };
    below[month]! += cell.total;
    if (cell.total > 0) topDay.set(month, cell.day);
  }
  for (const day of topDay.values()) bars[day]!.top = true;
  return { months, calendar, bars };
}
