/**
 * Tâche de fond du serveur : si Temporal est injoignable, le tri Gmail de chaque boîte connectée continue toutes les
 * 60 secondes. Le verrou par boîte (`syncMailbox`) empêche tout chevauchement avec Temporal, la relève programmée
 * de « npm run demarrer » ou le bouton « Actualiser ».
 *
 * Forme imposée par Next : l'import reste dans le `if (process.env.NEXT_RUNTIME === 'nodejs')`, que le bundler retire
 * de la version « edge » (un `return` anticipé ne suffit pas : les modules Node y seraient embarqués et la compilation
 * échouerait).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    // Pas pendant « next build » : aucune base n'est à trier à ce moment-là.
    if (process.env.NEXT_PHASE === 'phase-production-build') return;
    const { startBackgroundDaemon } = await import('./lib/workers/background-daemon');
    startBackgroundDaemon();
  }
}
