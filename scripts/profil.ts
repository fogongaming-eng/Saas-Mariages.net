/**
 * Profil de fonctionnement des agents IA (CONSTITUTION.md, article 14).
 *   npm run profil                  → affiche les profils et celui de chaque agent
 *   npm run profil -- standard      → passe tous les agents sur « standard »
 *   npm run profil -- prudent redaction → un seul agent
 * Retour en arrière : relancer avec l'ancien profil.
 */
import { eq } from 'drizzle-orm';
import { getDb } from '../lib/db/drizzle';
import { agents, runtimeProfiles } from '../lib/db/schema';
import { drizzleControlStore } from '../lib/control/store';
import { AGENT_DEFINITIONS, currentPolicy, type AgentName } from '../lib/control/runner';

async function main() {
  const db = getDb();
  const store = drizzleControlStore(db);
  const [wanted, agentName] = process.argv.slice(2);
  const names = (agentName ? [agentName] : Object.keys(AGENT_DEFINITIONS)) as AgentName[];
  for (const name of names) {
    if (!(name in AGENT_DEFINITIONS)) throw new Error(`Agent inconnu : ${name}`);
    await store.ensureAgent(AGENT_DEFINITIONS[name]);
  }

  const profiles = await db.select().from(runtimeProfiles);
  if (wanted) {
    if (!profiles.some((p) => p.name === wanted)) throw new Error(`Profil inconnu : ${wanted} (${profiles.map((p) => p.name).join(', ')})`);
    for (const name of names) await store.setProfile(name, wanted);
    console.log(`Profil « ${wanted} » appliqué à : ${names.join(', ')}.`);
  }

  console.log('\nProfils disponibles :');
  for (const p of profiles) {
    console.log(`  ${p.name.padEnd(9)} ${p.description}`);
    console.log(`            envoi auto : ${p.autoSendEnabled ? 'oui' : 'non'} · escalade : ${p.escalationMode} · ${p.dailyCallCap} appels/jour · autonomie max ${p.maxAutonomy}`);
  }
  console.log('\nAgents :');
  for (const name of Object.keys(AGENT_DEFINITIONS) as AgentName[]) {
    const [row] = await db.select({ profile: agents.profile }).from(agents).where(eq(agents.name, name));
    const policy = await currentPolicy(store, name);
    console.log(`  ${name.padEnd(9)} profil ${row?.profile} · autonomie ${policy.autonomy} · envoi sans validation : ${policy.autoSendAllowed ? 'oui' : 'non'}`);
  }
  process.exit(0);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
