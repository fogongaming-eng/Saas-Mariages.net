/**
 * PDF d'un devis (lib/quotes/pdf.ts) : texte encodé en WinAnsi pour la police standard Helvetica (accents, euro,
 * espaces insécables d'Intl lus correctement), pages ajoutées quand les prestations dépassent une page, table des
 * renvois (xref) juste. Bug relevé le 12 déc. 2026 dans la vue « œil » : « dØcembre », « LumiŁre », « 10/200,00 ‹ ».
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { BusinessProfile, Lead, Quote, QuoteLine, Team } from '@/lib/db/schema';
import { renderQuotePdf, toWinAnsi } from '@/lib/quotes/pdf';

const ligne = (n: number): QuoteLine => ({ priceItemId: n, name: `Prestation ${n} — élégance`, unit: 'personne', quantity: 120, unitPriceCents: 8500, vatRate: 10 });
const devis = (lignes: QuoteLine[]) => ({
  id: 274, teamId: 1, leadId: 1, lines: lignes, subtotalCents: 1020000, discountPercent: 0, discountCents: 0, taxCents: 102000,
  totalCents: 1122000, validUntil: '2027-01-11', status: 'SIGNÉ', createdAt: new Date('2026-12-12T10:00:00Z'),
}) as unknown as Quote;
const entree = (lignes: QuoteLine[]) => ({
  quote: devis(lignes),
  lead: { coupleName: 'Léa & Thomas', email: 'lea@exemple.fr', phone: null, location: 'Château d’Esclimont', weddingDate: '2027-06-14', guests: 130 } as unknown as Lead,
  team: { id: 1, name: 'Atelier Lumière' } as unknown as Team,
  profile: { trade: 'Photographe de mariage', city: 'Lyon', replyEmail: 'contact@lumiere.fr' } as unknown as BusinessProfile,
});
const octets = (texte: string) => Buffer.from(toWinAnsi(texte), 'latin1');

test('toWinAnsi : accents, euro, apostrophe et tirets typographiques, espaces d’Intl', () => {
  assert.deepEqual([...octets('éÉèàçœ')], [0xe9, 0xc9, 0xe8, 0xe0, 0xe7, 0x9c]);
  assert.deepEqual([...octets('€’—…')], [0x80, 0x92, 0x97, 0x85]);
  const montant = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(10200);
  assert.deepEqual([...octets(montant)], [0x31, 0x30, 0xa0, 0x32, 0x30, 0x30, 0x2c, 0x30, 0x30, 0xa0, 0x80], `${montant} : espace insécable, puis l’euro`);
  assert.equal(toWinAnsi('ligne\nsuivante\t!'), 'ligne suivante !', 'pas de caractère de contrôle dans le texte du PDF');
  assert.equal(toWinAnsi('日本'), '??', 'hors de WinAnsi : un point d’interrogation, jamais un autre caractère');
});

test('PDF d’un devis : police en WinAnsi, accents rétablis, xref juste, pages au-delà d’une page', async () => {
  const court = await renderQuotePdf(entree([ligne(1)]));
  const texte = court.toString('latin1');
  assert.ok(texte.startsWith('%PDF-1.4'));
  assert.match(texte, /\/BaseFont \/Helvetica \/Encoding \/WinAnsiEncoding/);
  assert.ok(court.includes(octets('établi le 12 décembre 2026')), 'date et accent du devis');
  assert.ok(court.includes(octets('Atelier Lumière')) && court.includes(octets('Léa & Thomas')));
  assert.ok(court.includes(octets('Statut : Signé')), 'statut en toutes lettres');
  const total = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(11220);
  assert.ok(court.includes(octets(`Total TTC : ${total}`)), 'montant et euro lisibles');
  assert.ok(!court.includes(Buffer.from([0xac])), 'plus de « ‹ » à la place de l’euro');
  assert.match(texte, /\/Count 1 /);

  // Chaque renvoi de la table xref pointe sur le début de son objet.
  const renvois = (pdf: string) => {
    const debut = Number(pdf.match(/startxref\n(\d+)\n/)![1]);
    const lignes = pdf.slice(debut).split('\n');
    const nombre = Number(lignes[1]!.split(' ')[1]);
    return Array.from({ length: nombre - 1 }, (_, i) => ({ numero: i + 1, position: Number(lignes[3 + i]!.slice(0, 10)) }));
  };
  for (const { numero, position } of renvois(texte)) assert.ok(texte.startsWith(`${numero} 0 obj`, position), `objet ${numero}`);

  const long = (await renderQuotePdf(entree(Array.from({ length: 70 }, (_, i) => ligne(i + 1))))).toString('latin1');
  const pages = Number(long.match(/\/Count (\d+) /)![1]);
  assert.ok(pages >= 2, `70 prestations : ${pages} pages`);
  assert.equal((long.match(/\/Type \/Page /g) ?? []).length, pages);
  assert.ok(long.includes(toWinAnsi('Prestation 70 — élégance')), 'la dernière prestation n’est pas coupée');
  assert.ok(long.includes(`(Page ${pages} / ${pages}) Tj`), 'numéro de page');
  for (const { numero, position } of renvois(long)) assert.ok(long.startsWith(`${numero} 0 obj`, position), `objet ${numero}`);
});
