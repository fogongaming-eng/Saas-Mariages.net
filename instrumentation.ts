// Exécuté une fois au démarrage du serveur (Next.js).
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NEXT_PHASE === 'phase-production-build') return;
  const { checkEnv } = await import('./lib/env-check');
  const problems = checkEnv();
  for (const problem of problems) console[problem.level === 'erreur' ? 'error' : 'warn'](`[Aumatly] ${problem.level === 'erreur' ? 'Configuration invalide' : 'À vérifier'} : ${problem.message}`);
  if (problems.some((problem) => problem.level === 'erreur')) throw new Error('Configuration de production invalide : voir les messages [Aumatly] ci-dessus.');
}

// Erreurs serveur (pages, actions, routes) : regroupées dans error_events, sans contenu de requête,
// pour que l'équipe produit (agents compris) les voie dans /api/agents/signaux et les corrige.
export async function onRequestError(
  error: unknown,
  request: { path: string; method: string },
  context: { routerKind: string; routePath: string; routeType: string },
) {
  // Bloc conditionnel (et non retour anticipé) : la construction « edge » l'élimine, avec la base de données.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { recordServerError } = await import('./lib/error-log');
    await recordServerError({ route: context.routePath || request.path, kind: context.routeType || 'request', error });
  }
}
