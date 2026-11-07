// Heure de Paris, quel que soit le fuseau de la machine (le serveur peut tourner ailleurs que sur le Mac).
// Pur : utilisé par le planning (serveur) et par les pages.

export const TIME_ZONE = 'Europe/Paris';

const partsFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short',
});
const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/** Jour (« YYYY-MM-DD »), minutes depuis minuit et jour de la semaine (1 = lundi) d'un instant, à Paris. */
export function parisParts(instant: Date): { day: string; minutes: number; weekday: number; offset: number } {
  const parts = Object.fromEntries(partsFormat.formatToParts(instant).map((part) => [part.type, part.value]));
  const [year, month, day, hour, minute, second] = ['year', 'month', 'day', 'hour', 'minute', 'second'].map((key) => Number(parts[key]));
  const asUtc = Date.UTC(year!, month! - 1, day!, hour!, minute!, second!);
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: hour! * 60 + minute!,
    weekday: WEEKDAYS[parts.weekday!] ?? 1,
    offset: Math.round((asUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60_000),
  };
}

/** Instant d'une heure de Paris : jour « YYYY-MM-DD » et minutes depuis minuit (changements d'heure compris). */
export function parisInstant(day: string, minutesOfDay: number): Date {
  const [year, month, date] = day.split('-').map(Number);
  const wall = Date.UTC(year!, month! - 1, date!, 0, minutesOfDay);
  let instant = wall - parisParts(new Date(wall)).offset * 60_000;
  const corrected = wall - parisParts(new Date(instant)).offset * 60_000;
  if (corrected !== instant) instant = corrected;
  return new Date(instant);
}

/** Jour suivant (« YYYY-MM-DD »). */
export function nextDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year!, month! - 1, date! + 1)).toISOString().slice(0, 10);
}

const slotFormat = new Intl.DateTimeFormat('fr-FR', { timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const hourFormat = new Intl.DateTimeFormat('fr-FR', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit' });

/** « mardi 10 novembre à 14:00 → 16:30 » (le jour de fin n'est répété que s'il change). */
export function formatSlot(start: Date, end: Date): string {
  const sameDay = parisParts(start).day === parisParts(end).day;
  const from = slotFormat.format(start).replace(' à ', ', ');
  return `${from} → ${sameDay ? hourFormat.format(end) : slotFormat.format(end).replace(' à ', ', ')}`;
}

/** « 2 h 30 », « 45 min », « 3 h ». */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${String(rest).padStart(2, '0')}` : `${hours} h`;
}

/**
 * Temps saisi par la personne qui réalise la tâche : « 2h30 », « 2 h 30 », « 1,5 h », « 90 », « 45 min », « 1 jour ».
 * Rien de compréhensible ou plus de 7 jours : null.
 */
export function parseDuration(text: string): number | null {
  const value = text.trim().toLowerCase().replace(',', '.').replace(/\s+/g, ' ');
  if (!value) return null;
  let minutes: number | null = null;
  const days = value.match(/^(\d+(?:\.\d+)?) ?(j|jours?|days?)$/);
  const hm = value.match(/^(\d+(?:\.\d+)?) ?(?:h|heures?|hr?s?)(?: ?(\d{1,2}) ?(?:min|mn|m)?)?$/);
  const onlyMinutes = value.match(/^(\d+) ?(?:min|mn|minutes?|m)?$/);
  if (days) minutes = Number(days[1]) * 24 * 60;
  else if (hm) minutes = Number(hm[1]) * 60 + (hm[2] ? Number(hm[2]) : 0);
  else if (onlyMinutes) minutes = Number(onlyMinutes[1]);
  if (minutes === null || !Number.isFinite(minutes)) return null;
  const rounded = Math.round(minutes);
  return rounded >= 5 && rounded <= 7 * 24 * 60 ? rounded : null;
}
