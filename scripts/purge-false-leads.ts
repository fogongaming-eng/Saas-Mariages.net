import { db } from '../lib/db/drizzle';
import { leads } from '../lib/db/schema';
import { inArray } from 'drizzle-orm';
import { BLACKLISTED_DOMAINS } from '../lib/mailbox/blacklist';

const BLOCKED_KEYWORDS = [
  'supabase', 'cognition', 'devin', 'n8n', 'zalando', 'wispr', 'openrouter', 'google', 'stripe', 'github', 'system', 'anything',
];

async function main() {
  const rows = await db.select().from(leads);
  const countBefore = rows.length;

  const toDelete = rows.filter((lead) => {
    const source = (lead.source ?? '').toLowerCase();
    const email = (lead.email ?? '').toLowerCase();
    const couple = (lead.coupleName ?? '').toLowerCase();
    const message = (lead.message ?? '').toLowerCase();
    const location = (lead.location ?? '').toLowerCase();
    const haystack = `${source} ${email} ${couple} ${message} ${location}`;
    if (BLOCKED_KEYWORDS.some((keyword) => haystack.includes(keyword))) return true;
    if (BLACKLISTED_DOMAINS.some((domain) => email.includes(domain) || haystack.includes(domain))) return true;
    return false;
  });

  if (toDelete.length === 0) {
    console.log(`Leads avant : ${countBefore}`);
    console.log('Leads purgés : 0');
    process.exit(0);
  }

  const ids = toDelete.map((l) => l.id);
  const deleted = await db.delete(leads).where(inArray(leads.id, ids)).returning({ id: leads.id });
  console.log(`Leads avant : ${countBefore}`);
  console.log(`Leads purgés : ${deleted.length}`);
  for (const row of deleted) console.log('  - lead', row.id);
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
