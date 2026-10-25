/**
 * Adresse de la base Supabase saisie par le fondateur dans l'assistant de connexion.
 * Supabase affiche l'adresse avec « [YOUR-PASSWORD] » : on la colle telle quelle et le mot de passe à part,
 * encodé ici (un @, : ou / dans le mot de passe ne casse plus l'adresse). Rien n'est jamais affiché en clair.
 */
const PLACEHOLDER = /\[YOUR[-_ ]?PASSWORD\]/i;

/** Enlève les espaces et guillemets qu'un copier-coller ajoute souvent autour d'une valeur. */
export const cleanPasted = (value: string) => value.trim().replace(/^['"«\s]+|['"»\s]+$/g, '');

export const isDatabaseUrl = (value: string) => /^postgres(ql)?:\/\/\S+$/.test(value);

/** L'adresse attend-elle encore le mot de passe (gabarit Supabase, ou aucun mot de passe) ? */
export function needsPassword(url: string): boolean {
  if (PLACEHOLDER.test(url)) return true;
  try {
    return !new URL(url).password;
  } catch {
    return false;
  }
}

/** Place le mot de passe dans l'adresse, encodé pour l'URL. */
export function withPassword(url: string, password: string): string {
  const encoded = encodeURIComponent(password);
  if (PLACEHOLDER.test(url)) return url.replace(PLACEHOLDER, () => encoded);
  const parsed = new URL(url);
  parsed.password = encoded;
  return parsed.toString();
}

/** Version affichable : utilisateur, serveur, port et base ; le mot de passe est masqué. */
export function maskDatabaseUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const user = parsed.username ? `${decodeURIComponent(parsed.username)}${parsed.password ? ':•••' : ''}@` : '';
    return `${parsed.protocol}//${user}${parsed.host}${parsed.pathname}`;
  } catch {
    return 'adresse illisible';
  }
}

/** Conseils selon l'adresse, quand la connexion échoue. */
export function databaseUrlAdvice(url: string, hint: string): string | null {
  // L'adresse « Direct connection » (db.<projet>.supabase.co) passe par IPv6, absent de beaucoup de box.
  if (/@db\.[a-z0-9]+\.supabase\.co/i.test(url)) {
    return 'Cette adresse est la « Direct connection » : prenez plutôt l’onglet « Transaction pooler » (…pooler.supabase.com:6543).';
  }
  if (hint === 'mot de passe refusé') {
    return 'Mot de passe oublié ? Project Settings → Database → « Reset database password » → « Generate a password ».';
  }
  if (hint.startsWith('serveur injoignable')) {
    return 'Vérifiez que le projet est actif (un projet « paused » ne répond pas) et que l’adresse vient bien de « Connect ».';
  }
  return null;
}
