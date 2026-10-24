import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.PGLITE_DIR = mkdtempSync(path.join(tmpdir(), 'aumatly-devis-'));
process.env.AUTH_SECRET = 'secret-de-test-'.padEnd(64, 'x');
delete process.env.POSTGRES_URL;
delete process.env.OLLAMA_MODEL; delete process.env.GROQ_API_KEY; delete process.env.OPENROUTER_API_KEY; delete process.env.ANTHROPIC_API_KEY;

let m: any;
before(async () => {
  const { getDb } = await import('../lib/db/drizzle');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  await migrate(getDb() as never, { migrationsFolder: './lib/db/migrations' });
  m = { db: getDb(), schema: await import('../lib/db/schema'), svc: await import('../lib/quotes/service'), docx: await import('../lib/quotes/docx') };
});

async function setup(name: string) {
  const { db, schema } = m;
  const [team] = await db.insert(schema.teams).values({ name }).returning();
  await db.insert(schema.businessProfiles).values({ teamId: team.id, quotePrefix: 'AL', signature: 'Camille Martin' });
  const [formule] = await db.insert(schema.priceItems).values({ teamId: team.id, name: 'Formule Signature', unit: 'forfait', priceCents: 240000, vatRate: 2000 }).returning();
  const [invite] = await db.insert(schema.priceItems).values({ teamId: team.id, name: 'Tirage par invité', unit: 'personne', priceCents: 350, vatRate: 2000, position: 1 }).returning();
  const [lead] = await db.insert(schema.leads).values({ teamId: team.id, coupleName: 'Léa & Thomas', guests: 120, weddingDate: '2027-06-14', location: 'Lyon', source: 'mariages_net', message: 'Bonjour' }).returning();
  return { team, lead, formule, invite };
}

test('sans IA : forfait + prestation par invité proposés avec les quantités de la demande', async () => {
  const { lead, formule, invite } = await setup('Atelier Un');
  const lines = await m.svc.suggestLines(lead, [formule, invite], null);
  assert.deepEqual(lines, [{ itemId: formule.id, quantity: 1 }, { itemId: invite.id, quantity: 120 }]);
});

test('devis : prix relus dans le catalogue, montants exacts, numérotation, Word rempli', async () => {
  const { team, lead, formule, invite } = await setup('Atelier Deux');
  const quote = await m.svc.createQuote(team, lead, {
    lines: [
      { itemId: formule.id, name: 'Formule Signature', description: null, unit: 'forfait', quantity: 1, unitPriceCents: 1, vatRate: 0 }, // prix falsifié
      { itemId: invite.id, name: 'Tirage par invité', description: null, unit: 'personne', quantity: 120, unitPriceCents: 350, vatRate: 2000 },
      { itemId: null, name: 'Déplacement', description: 'Hors zone', unit: 'forfait', quantity: 1, unitPriceCents: 9000, vatRate: 2000 },
    ],
    discountCents: 10000, depositPercent: 30, validityDays: 30,
  });
  assert.equal(quote.lines[0].unitPriceCents, 240000, 'le prix du catalogue remplace celui envoyé');
  assert.equal(quote.lines[0].vatRate, 2000);
  assert.equal(quote.totals.htCents, 240000 + 42000 + 9000);
  assert.equal(quote.totals.netHtCents, 281000);
  assert.equal(quote.totals.ttcCents, 337200);
  assert.equal(quote.totals.depositCents, 101160);
  assert.match(quote.number, new RegExp(`^AL-${new Date().getFullYear()}-0001$`));
  const text = m.docx.docxText(quote.file);
  assert.match(text, /Léa & Thomas/);
  assert.match(text, /Formule Signature/);
  assert.match(text, /3\s372,00\s€/);
  assert.doesNotMatch(text, /\{\{|undefined/);
  const second = await m.svc.createQuote(team, lead, { lines: [{ itemId: formule.id, name: 'x', description: null, unit: 'forfait', quantity: 1, unitPriceCents: 0, vatRate: 0 }], discountCents: 0, depositPercent: 0, validityDays: 30 });
  assert.match(second.number, /-0002$/);
});

test('isolation : une équipe ne peut ni utiliser le catalogue ni lire le devis d’une autre', async () => {
  const a = await setup('Atelier Trois');
  const b = await setup('Atelier Quatre');
  await assert.rejects(m.svc.createQuote(b.team, b.lead, { lines: [{ itemId: a.formule.id, name: 'x', description: null, unit: 'forfait', quantity: 1, unitPriceCents: 1, vatRate: 0 }], discountCents: 0, depositPercent: 0, validityDays: 30 }), /n’existe plus/);
  const quote = await m.svc.createQuote(a.team, a.lead, { lines: [{ itemId: a.formule.id, name: 'x', description: null, unit: 'forfait', quantity: 1, unitPriceCents: 0, vatRate: 0 }], discountCents: 0, depositPercent: 0, validityDays: 30 });
  assert.equal(await m.svc.quoteFile(b.team.id, quote.id), null);
  assert.ok(await m.svc.quoteFile(a.team.id, quote.id));
});

test('modèle du prestataire : enregistré s’il contient des balises, refusé sinon', async () => {
  const { team } = await setup('Atelier Cinq');
  const saved = await m.svc.saveTemplate(team.id, 'Mon devis.docx', m.docx.defaultTemplate());
  assert.ok(saved.fields.includes('nom_couple'));
  await assert.rejects(m.svc.saveTemplate(team.id, 'devis.pdf', m.docx.defaultTemplate()), /\.docx/);
});
