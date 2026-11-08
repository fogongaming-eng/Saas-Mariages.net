// Clé d'IA collée par le prestataire : forme, vérification chez Google et ligne du fichier .env. Fichier pur (testé seul).

export type KeyCheck = 'ok' | 'refusee' | 'modele' | 'injoignable';

/**
 * La clé de l'IA vaut pour toute l'installation : seule une adresse fondateur (ADMIN_EMAILS) la règle ; sur un Aumatly
 * installé pour soi, sans adresse fondateur, le propriétaire de l'espace.
 */
export function mayManageInstanceKey(email: string | null | undefined, role: string | null | undefined, admins: string[]): boolean {
  if (admins.length) return Boolean(email) && admins.includes(email!.trim().toLowerCase());
  return role === 'owner';
}

/** Une clé Gemini (« AQ.… » depuis mai 2026, « AIza… » avant) : un seul mot, sans espace ni caractère spécial. */
export function isPlausibleKey(value: string): boolean {
  return /^[A-Za-z0-9._-]{20,200}$/.test(value);
}

/**
 * Remplace la ligne `NOM=…` du fichier .env (la première, les doublons sont retirés) ou l'ajoute à la fin ; le reste du
 * fichier, commentaires compris, est gardé tel quel.
 */
export function upsertEnvLine(content: string, name: string, value: string): string {
  const pattern = new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=`);
  const lines = content.length ? content.replace(/\r\n/g, '\n').split('\n') : [];
  let written = false;
  const next: string[] = [];
  for (const line of lines) {
    if (!pattern.test(line)) { next.push(line); continue; }
    if (written) continue;
    next.push(`${name}=${value}`);
    written = true;
  }
  if (!written) {
    while (next.length && next.at(-1) === '') next.pop();
    next.push(`${name}=${value}`, '');
  } else if (next.at(-1) !== '') {
    next.push('');
  }
  return next.join('\n');
}

/**
 * Vérifie la clé chez Google, comme Aumatly l'utilisera (API compatible OpenAI, clé en en-tête Authorization) : la liste
 * des modèles doit répondre, et contenir le modèle d'Aumatly quand Google en donne une.
 */
export async function checkGeminiKey(key: string, model: string, fetchFn: typeof fetch): Promise<KeyCheck> {
  try {
    const response = await fetchFn('https://generativelanguage.googleapis.com/v1beta/openai/models', {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (response.status === 400 || response.status === 401 || response.status === 403) return 'refusee';
    if (!response.ok) return 'injoignable';
    const body = await response.json().catch(() => null) as { data?: { id?: unknown }[] } | null;
    const ids = (body?.data ?? []).map((entry) => String(entry.id ?? '').replace(/^models\//, ''));
    return ids.length && !ids.includes(model) ? 'modele' : 'ok';
  } catch {
    return 'injoignable';
  }
}
