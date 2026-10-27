import { db } from '@/lib/db/drizzle';
import { gmailDestinations } from '@/lib/mailbox/sync';
import { runRefreshScan } from '@/lib/mailbox/run';
import { liveSyncDeps } from '@/lib/mailbox/run';
import { mailItems, mailboxScanItems, mailboxSyncs, leads, leadMessages } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';

async function main() {
  const dests = await gmailDestinations(db);
  for (const dest of dests) {
    await db.delete(mailItems).where(eq(mailItems.teamId, dest.teamId));
    await db.delete(mailboxScanItems).where(eq(mailboxScanItems.destinationId, dest.id));
    await db.delete(mailboxSyncs).where(eq(mailboxSyncs.destinationId, dest.id));
    await db.delete(leadMessages).where(eq(leadMessages.teamId, dest.teamId));
    await db.delete(leads).where(eq(leads.teamId, dest.teamId));
  }

  const deps = { ...liveSyncDeps(), initialQuery: 'in:inbox newer_than:14d', initialMax: 100 };
  const teamIds = [...new Set(dests.map((dest) => dest.teamId))];
  let read = 0;
  let leadsCreated = 0;
  const errors: string[] = [];
  for (const teamId of teamIds) {
    const summary = await runRefreshScan(teamId, deps);
    read += summary.read;
    leadsCreated += summary.leads;
    errors.push(...summary.errors);
  }
  console.log(JSON.stringify({ destinations: dests.length, teams: teamIds.length, read, leads: leadsCreated, errors }, null, 2));
}

main().then(() => process.exit(0)).catch((error) => {
  console.error(error);
  process.exit(1);
});