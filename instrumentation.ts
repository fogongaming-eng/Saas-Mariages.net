// Exécuté une fois au démarrage du serveur (Next.js).
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NEXT_PHASE === 'phase-production-build') return;
  const { checkEnv } = await import('./lib/env-check');
  const problems = checkEnv();
  for (const problem of problems) console[problem.level === 'erreur' ? 'error' : 'warn'](`[Aumatly] ${problem.level === 'erreur' ? 'Configuration invalide' : 'À vérifier'} : ${problem.message}`);
  if (problems.some((problem) => problem.level === 'erreur')) throw new Error('Configuration de production invalide : voir les messages [Aumatly] ci-dessus.');
}
