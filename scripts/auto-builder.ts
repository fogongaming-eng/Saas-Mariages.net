import { runAutonomousBuilder } from '@/lib/workflows/autonomous-builder';

async function main() {
  console.log('Démarrage du Cerveau Superviseur Autonome…');
  const { completed } = await runAutonomousBuilder();
  console.log(`Builder terminé : ${completed} tâche(s) cochée(s).`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
