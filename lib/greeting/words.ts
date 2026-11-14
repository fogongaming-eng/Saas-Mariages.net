// Le mot que l'Accueil écrit à l'ouverture d'Aumatly (fichier pur, testé seul). Heure de Paris.

export const DAY_WORDS = ['Bonjour', 'Hello', 'Salut', 'Coucou'] as const;
const WEEK_MS = 7 * 86_400_000;

function parisClock(now: Date): { hour: number; day: number } {
  const parts = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((entry) => entry.type === type)?.value ?? 0);
  return { hour: part('hour'), day: Date.UTC(part('year'), part('month') - 1, part('day')) / 86_400_000 };
}

/**
 * « Bienvenue » au premier passage d'un compte neuf ; « Bon retour » après sept jours sans visite ; sinon selon l'heure :
 * « Bonjour » le matin, un mot de la journée (le même tout le jour), « Bonsoir » le soir et la nuit.
 */
export function greetingWord({ now, firstVisit, accountNew, lastVisit }: {
  now: Date;
  firstVisit: boolean;
  accountNew: boolean;
  lastVisit: Date | null;
}): string {
  if (firstVisit && accountNew) return 'Bienvenue';
  if (lastVisit && now.getTime() - lastVisit.getTime() >= WEEK_MS) return 'Bon retour';
  const { hour, day } = parisClock(now);
  if (hour >= 5 && hour < 11) return 'Bonjour';
  if (hour >= 11 && hour < 18) return DAY_WORDS[day % DAY_WORDS.length]!;
  return 'Bonsoir';
}

/** La salutation en texte (« Bonjour, Camille »), pour le réglage « Un texte au-dessus du calendrier » et les lecteurs d'écran. */
export function greetingText(word: string, firstName: string | null): string {
  return firstName ? `${word}, ${firstName}` : word;
}
