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

/**
 * Identifiant d'un projet Supabase (20 lettres), reconnu dans ce que la personne colle : l'identifiant seul,
 * l'adresse de la page du projet, l'adresse de l'API (https://<id>.supabase.co) ou une adresse de base.
 */
export function supabaseProjectRef(input: string): string | null {
  const value = cleanPasted(input);
  if (/^[a-z]{20}$/.test(value)) return value;
  const match = value.match(/supabase\.com\/dashboard\/project\/([a-z]{20})(?![a-z])/)
    ?? value.match(/^https?:\/\/([a-z]{20})\.supabase\.co(?![a-z])/)
    ?? value.match(/@db\.([a-z]{20})\.supabase\.co/)
    ?? value.match(/\/\/postgres\.([a-z]{20})[:@]/);
  return match?.[1] ?? null;
}

/** Régions Supabase ; Paris d'abord (projets des prestataires français). */
export const SUPABASE_REGIONS = [
  'eu-west-3', 'eu-west-1', 'eu-west-2', 'eu-central-1', 'eu-central-2', 'eu-north-1',
  'us-east-1', 'us-east-2', 'us-west-1', 'us-west-2', 'ca-central-1', 'sa-east-1',
  'ap-south-1', 'ap-southeast-1', 'ap-southeast-2', 'ap-northeast-1', 'ap-northeast-2',
];

/**
 * Adresses possibles du « Transaction pooler » d'un projet (port 6543) : le serveur dépend de la région et de la
 * génération du projet (aws-0 / aws-1). L'assistant les essaie et garde celle qui reconnaît le projet.
 */
export function poolerCandidates(ref: string, password: string, regions: readonly string[] = SUPABASE_REGIONS): string[] {
  const credentials = `postgres.${ref}:${encodeURIComponent(password)}`;
  return ['aws-0', 'aws-1'].flatMap((generation) => regions.map(
    (region) => `postgresql://${credentials}@${generation}-${region}.pooler.supabase.com:6543/postgres`,
  ));
}

/** Raison d'un refus de connexion à un pooler candidat. */
export function probeFailure(error: unknown): 'projet_inconnu' | 'mot_de_passe' | 'injoignable' | 'autre' {
  const message = error instanceof Error ? error.message : String(error);
  const code = (error as { code?: string })?.code ?? '';
  if (/tenant or user not found/i.test(message)) return 'projet_inconnu';
  if (code === '28P01' || /password authentication failed|authentication failed/i.test(message)) return 'mot_de_passe';
  if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT|ECONNRESET|CONNECT_TIMEOUT|timeout/i.test(`${code} ${message}`)) return 'injoignable';
  return 'autre';
}

export type PoolerSearch =
  | { url: string }
  | { failure: 'projet_inconnu' | 'mot_de_passe' | 'injoignable' | 'autre'; message?: string };

/**
 * Essaie les adresses en parallèle et rend la première qui répond. Sinon, la raison la plus utile :
 * un mot de passe refusé veut dire que le bon serveur a été trouvé (seul le mot de passe est faux).
 */
export function firstWorkingUrl(candidates: string[], tryUrl: (url: string) => Promise<unknown>): Promise<PoolerSearch> {
  return new Promise((resolve) => {
    if (candidates.length === 0) { resolve({ failure: 'projet_inconnu' }); return; }
    const failures: { failure: ReturnType<typeof probeFailure>; message: string }[] = [];
    for (const url of candidates) {
      tryUrl(url).then(() => resolve({ url }), (error) => {
        failures.push({ failure: probeFailure(error), message: error instanceof Error ? error.message : String(error) });
        if (failures.length < candidates.length) return;
        const wrongPassword = failures.find((f) => f.failure === 'mot_de_passe');
        const other = failures.find((f) => f.failure === 'autre');
        if (wrongPassword) resolve({ failure: 'mot_de_passe' });
        else if (failures.every((f) => f.failure === 'injoignable')) resolve({ failure: 'injoignable' });
        else if (other && !failures.some((f) => f.failure === 'projet_inconnu')) resolve({ failure: 'autre', message: other.message });
        else resolve({ failure: 'projet_inconnu' });
      });
    }
  });
}

/** Conseils selon l'adresse, quand la connexion échoue. */
export function databaseUrlAdvice(url: string, hint: string): string | null {
  // L'adresse « Direct connection » (db.<projet>.supabase.co) passe par IPv6, absent de beaucoup de box.
  if (/@db\.[a-z0-9]+\.supabase\.co/i.test(url)) {
    return 'Cette adresse est la « Direct connection » : prenez plutôt l’onglet « Transaction pooler » (…pooler.supabase.com:6543).';
  }
  if (hint === 'mot de passe refusé') {
    return 'Mot de passe oublié ? Project Settings → Database → « Reset database password » → « Generate a password ». '
      + 'Juste réinitialisé ? Attendez 30 secondes, puis réessayez.';
  }
  if (hint.startsWith('serveur injoignable')) {
    return 'Vérifiez que le projet est actif (un projet « paused » ne répond pas) et que l’adresse vient bien de « Connect ».';
  }
  return null;
}
