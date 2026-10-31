// Helpers de dates pour l'agenda. Toutes les dates sont des clés "YYYY-MM-DD" manipulées en UTC,
// donc sans décalage de fuseau (le bug "la veille" venait de toISOString() sur des dates locales).
// Ce fichier n'est PAS un composant client : il est importé par la page serveur ET par le composant client.

export const toKey = (date: Date) => date.toISOString().slice(0, 10);

export const fromKey = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
};

export const isDateKey = (value: string | undefined): value is string =>
  !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && toKey(fromKey(value)) === value;

export const addDays = (key: string, days: number) => {
  const date = fromKey(key);
  date.setUTCDate(date.getUTCDate() + days);
  return toKey(date);
};

// Ajoute des mois en gardant le même jour, ramené au dernier jour du mois si besoin (31 janv. + 1 mois = 28 févr.).
export const addMonths = (key: string, months: number) => {
  const date = fromKey(key);
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(date.getUTCDate(), lastDay));
  return toKey(target);
};

// Lundi de la semaine contenant la date.
export const mondayOf = (key: string) => addDays(key, -((fromKey(key).getUTCDay() + 6) % 7));

// Grille complète d'un mois ("YYYY-MM") : de son premier lundi affiché au dernier dimanche affiché.
export const monthGrid = (monthKey: string) => {
  const first = `${monthKey}-01`;
  const firstDate = fromKey(first);
  const offset = (firstDate.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(firstDate.getUTCFullYear(), firstDate.getUTCMonth() + 1, 0)).getUTCDate();
  const cellCount = Math.ceil((offset + daysInMonth) / 7) * 7;
  const gridStart = addDays(first, -offset);
  return { gridStart, gridEnd: addDays(gridStart, cellCount - 1), cellCount };
};

// "Aujourd'hui" dans le fuseau du navigateur (à n'appeler que côté client).
export const localTodayKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
