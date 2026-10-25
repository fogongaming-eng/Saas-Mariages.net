// Vérification des variables d'environnement au démarrage. En production, une configuration
// dangereuse arrête l'application avec un message clair plutôt que de perdre des données.

export type EnvProblem = { level: 'erreur' | 'alerte'; message: string };

export function checkEnv(env: Record<string, string | undefined> = process.env): EnvProblem[] {
  const problems: EnvProblem[] = [];
  const production = env.NODE_ENV === 'production';
  if (!env.AUTH_SECRET || env.AUTH_SECRET.length < 32) {
    problems.push({ level: production ? 'erreur' : 'alerte', message: 'AUTH_SECRET manquant ou trop court (32 caractères minimum : openssl rand -hex 32).' });
  }
  if (production) {
    if (!env.POSTGRES_URL) problems.push({ level: 'erreur', message: 'POSTGRES_URL manquant : sans base Postgres, les données seraient perdues à chaque redémarrage.' });
    if (!env.BASE_URL?.startsWith('https://')) problems.push({ level: 'erreur', message: 'BASE_URL doit être l’adresse publique en https:// (liens, Google, cookies sécurisés).' });
    if (!env.CRON_SECRET) problems.push({ level: 'alerte', message: 'CRON_SECRET manquant : relève Gmail et relances automatiques désactivées.' });
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) problems.push({ level: 'alerte', message: 'Google non configuré : ni connexion Google ni liaison des services.' });
    if (!(env.GMAIL_USER && env.GMAIL_APP_PASSWORD) && !env.BREVO_API_KEY && !env.RESEND_API_KEY) problems.push({ level: 'alerte', message: 'Aucun service d’e-mail : les inscriptions ne peuvent pas être confirmées.' });
    if (!env.GROQ_API_KEY && !env.OPENROUTER_API_KEY && !env.ANTHROPIC_API_KEY) problems.push({ level: 'alerte', message: 'Aucune IA hébergée : les réponses ne sont pas rédigées automatiquement (GROQ_API_KEY, gratuit).' });
    if (!env.SUPPORT_EMAIL) problems.push({ level: 'alerte', message: 'SUPPORT_EMAIL manquant : les pages légales affichent une adresse de contact d’exemple.' });
    if (env.AGENTS_API_TOKEN && env.AGENTS_API_TOKEN.length < 32) problems.push({ level: 'alerte', message: 'AGENTS_API_TOKEN trop court (32 caractères minimum) : l’API des agents reste fermée.' });
    if (env.SEED_DEMO === '1') problems.push({ level: 'alerte', message: 'SEED_DEMO=1 : le compte de démonstration (identifiants publics) est actif en production.' });
  }
  return problems;
}
