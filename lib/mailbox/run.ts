import 'server-only';

import { eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { teams } from '@/lib/db/schema';
import { googleCredentials } from '@/lib/google/oauth';
import { ingestForTeam } from '@/lib/leads/ingest';
import { handleNewLead } from '@/lib/leads/service';
import { triageClassifier } from '@/lib/ai/triage-llm';
import { gmailDestinations, syncMailbox, type SyncDeps, type SyncStats } from './sync';

/** Branchements réels : création des demandes, brouillon, IA tracée, identifiants Google du serveur. */
export function liveSyncDeps(): SyncDeps {
  return {
    credentials: googleCredentials(),
    classify: triageClassifier,
    handlers: {
      async ingest(teamId, message) {
        const [team] = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1);
        if (!team) return { leadId: null };
        const result = await ingestForTeam(team, message);
        if (result.status === 'created') {
          await handleNewLead(result.team, result.lead);
          return { leadId: result.leadId };
        }
        return { leadId: result.status === 'attached' ? result.leadId : null };
      },
    },
  };
}

/** Trie les boîtes Gmail connectées (d'une équipe, ou de toutes). Une boîte en erreur n'arrête pas les autres. */
export async function syncAllMailboxes(teamId?: number): Promise<{ destinationId: number; stats: SyncStats }[]> {
  const out: { destinationId: number; stats: SyncStats }[] = [];
  const deps = liveSyncDeps();
  for (const destination of await gmailDestinations(db as never, teamId)) {
    out.push({ destinationId: destination.id, stats: await syncMailbox(db as never, destination.teamId, destination.id, deps) });
  }
  return out;
}
