import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LEAD_HEADERS, MAIL_HEADERS, PROTECTION_NOTE, archiveTitle, fitRows, leadRows, mailRows, sheetDate, sheetDateTime, tabRequests, toGoogleCell,
  type LeadRowInput, type MailRowInput,
} from '@/lib/google/data-tabs';

const lead = (over: Partial<LeadRowInput> = {}): LeadRowInput => ({
  id: 12, coupleName: 'Léa & Thomas', email: 'lea@exemple.fr', phone: '0612345678', weddingDate: '2027-06-12',
  location: 'Lyon', guests: 120, budget: 2500, status: 'nouveau', source: 'mariages_net', message: 'Bonjour, êtes-vous disponible ?',
  createdAt: new Date('2026-11-01T13:32:00Z'), ...over,
});
const mail = (over: Partial<MailRowInput> = {}): MailRowInput => ({
  gmailId: '18c2f0a1b2c3d4e5', sender: 'Mariages.net <noreply@mariages.net>', subject: 'Nouvelle demande', receivedAt: new Date('2026-11-01T08:05:00Z'),
  createdAt: new Date('2026-11-01T08:06:00Z'), category: 'demande', decidedBy: 'regle', reason: 'Expéditeur Mariages.net', labeled: true,
  coupleName: 'Léa & Thomas', mailbox: 'studio@exemple.fr', ...over,
});

test('dates : heure de Paris (été comme hiver) et jour du calendrier, en nombres de tableur', () => {
  // 1er nov. 2026 13:32 UTC = 14:32 à Paris (heure d'hiver) ; 46327 = 1er nov. 2026 dans Sheets.
  assert.equal(sheetDateTime(new Date('2026-11-01T13:32:00Z')), 46327 + (14 * 60 + 32) / 1440);
  // 1er juil. 2026 10:00 UTC = 12:00 à Paris (heure d'été).
  assert.equal(sheetDateTime(new Date('2026-07-01T10:00:00Z')), 46204.5);
  assert.equal(sheetDate('2027-06-12'), 46550);
  assert.equal(sheetDate('12/06/2027'), null);
  assert.equal(sheetDate(null), null);
});

test('onglet Demandes : une ligne par demande, la plus récente d’abord, avec le lien vers la fiche', () => {
  const rows = leadRows([lead({ id: 3, createdAt: new Date('2026-10-01T10:00:00Z'), coupleName: 'Ancienne demande' }), lead()], 'http://localhost:3000/');
  assert.equal(rows.length, 2);
  assert.equal((rows[0]![1] as { text: string }).text, 'Léa & Thomas');
  assert.equal(rows[0]!.length, LEAD_HEADERS.length);
  assert.deepEqual(rows[0]![4], { number: 46550, format: 'date' });
  assert.deepEqual(rows[0]![6], { number: 120, format: 'integer' });
  assert.deepEqual(rows[0]![7], { number: 2500, format: 'euros' });
  assert.deepEqual(rows[0]![8], { text: 'Nouveau' });
  assert.deepEqual(rows[0]![9], { text: 'Mariages.net' });
  assert.deepEqual(rows[0]![11], { link: 'http://localhost:3000/dashboard/demandes/12', label: 'Ouvrir la fiche' });
  const empty = leadRows([lead({ email: null, phone: '  ', weddingDate: null, guests: null, budget: null, message: null })], 'http://x')[0]!;
  assert.deepEqual([empty[2], empty[3], empty[4], empty[6], empty[7], empty[10]], [null, null, null, null, null, null]);
});

test('onglet E-mails : catégorie, tri, libellé et lien vers l’e-mail dans le bon compte Gmail', () => {
  const [row] = mailRows([mail()]);
  assert.equal(row!.length, MAIL_HEADERS.length);
  assert.deepEqual(row!.slice(3, 8), [{ text: 'Demande' }, { text: 'Règle' }, { text: 'Expéditeur Mariages.net' }, { text: 'Posé' }, { text: 'Léa & Thomas' }]);
  assert.deepEqual(row![8], { link: 'https://mail.google.com/mail/?authuser=studio%40exemple.fr#all/18c2f0a1b2c3d4e5', label: 'Ouvrir' });
  const [bare] = mailRows([mail({ subject: null, receivedAt: null, labeled: false, decidedBy: 'ia', coupleName: null, mailbox: null })]);
  assert.deepEqual(bare![2], { text: '(sans objet)' });
  assert.deepEqual(bare![0], { number: sheetDateTime(new Date('2026-11-01T08:06:00Z')), format: 'datetime' }, 'date de réception, sinon date de tri');
  assert.deepEqual([bare![4], bare![6], bare![7], bare![8]], [{ text: 'IA' }, { text: 'À reposer' }, null, null]);
  const ordered = mailRows([mail({ subject: 'Ancien', receivedAt: new Date('2026-01-01T00:00:00Z') }), mail({ subject: 'Récent' })]);
  assert.deepEqual(ordered.map((r) => (r[2] as { text: string }).text), ['Récent', 'Ancien']);
});

test('valeurs brutes : un objet commençant par « = » reste du texte, jamais une formule', () => {
  const [row] = mailRows([mail({ subject: '=IMPORTXML("https://pirate.example","//a")' })]);
  assert.deepEqual(toGoogleCell(row![2]!), { userEnteredValue: { stringValue: '=IMPORTXML("https://pirate.example","//a")' } });
  assert.ok(!JSON.stringify(tabRequests('mails', [row!], undefined, { sheetId: 5, index: 1 })).includes('formulaValue'));
});

test('mise à jour d’un onglet : création complète la première fois, puis réécriture qui efface ce qui dépasse', () => {
  const rows = leadRows([lead(), lead({ id: 13 })], 'http://x');
  const created = tabRequests('leads', rows, undefined, { sheetId: 4242, index: 0 });
  assert.equal(created.sheetId, 4242);
  const kinds = created.requests.map((request) => Object.keys(request)[0]);
  assert.equal(kinds[0], 'addSheet');
  assert.deepEqual((created.requests[0] as { addSheet: { properties: unknown } }).addSheet.properties, {
    sheetId: 4242, title: 'Demandes', index: 0, gridProperties: { rowCount: 3, columnCount: LEAD_HEADERS.length, frozenRowCount: 1 },
  });
  assert.equal(kinds.filter((kind) => kind === 'updateDimensionProperties').length, LEAD_HEADERS.length, 'largeurs posées à la création');
  const update = created.requests.find((request) => 'updateCells' in request) as { updateCells: { range: Record<string, number>; rows: { values: unknown[] }[]; fields: string } };
  assert.deepEqual(update.updateCells.range, { sheetId: 4242, startRowIndex: 0, startColumnIndex: 0 }, 'plage ouverte : le reste de l’onglet est effacé');
  assert.equal(update.updateCells.rows.length, 3);
  assert.deepEqual(update.updateCells.rows[0]!.values[0], { userEnteredValue: { stringValue: 'Reçue le' }, userEnteredFormat: { textFormat: { bold: true } } });
  assert.equal(update.updateCells.fields, 'userEnteredValue,userEnteredFormat');
  const formats = created.requests.filter((request) => 'repeatCell' in request) as { repeatCell: { range: Record<string, number>; cell: { userEnteredFormat: { numberFormat: { type: string } } } } }[];
  assert.deepEqual(formats.map((request) => [request.repeatCell.range.startColumnIndex, request.repeatCell.cell.userEnteredFormat.numberFormat.type]), [[0, 'DATE_TIME'], [4, 'DATE'], [6, 'NUMBER'], [7, 'CURRENCY']]);
  assert.deepEqual(formats[0]!.repeatCell.range, { sheetId: 4242, startRowIndex: 1, endRowIndex: 3, startColumnIndex: 0, endColumnIndex: 1 });
  assert.deepEqual(created.requests.at(-1), { addProtectedRange: { protectedRange: { range: { sheetId: 4242 }, description: PROTECTION_NOTE, warningOnly: true } } });

  const again = tabRequests('leads', rows.slice(0, 1), { sheetId: 4242, title: 'Demandes', index: 0, rowCount: 3, protectedDescriptions: [PROTECTION_NOTE] }, { sheetId: 1, index: 0 });
  assert.deepEqual(again.requests[0], { updateSheetProperties: { properties: { sheetId: 4242, gridProperties: { rowCount: 2, columnCount: LEAD_HEADERS.length, frozenRowCount: 1 } }, fields: 'gridProperties.rowCount,gridProperties.columnCount,gridProperties.frozenRowCount' } });
  assert.ok(!again.requests.some((request) => 'addSheet' in request || 'addProtectedRange' in request || 'updateDimensionProperties' in request), 'onglet existant : ni recréé, ni reprotégé, largeurs du prestataire gardées');
  const none = tabRequests('mails', [], { sheetId: 8, title: 'E-mails', index: 1, rowCount: 40, protectedDescriptions: [] }, { sheetId: 1, index: 0 });
  assert.ok(!none.requests.some((request) => 'repeatCell' in request), 'aucune ligne : aucun format à poser');
  assert.ok(none.requests.some((request) => 'addProtectedRange' in request), 'protection posée si elle avait été retirée');
});

test('copie de sauvegarde : un nom libre', () => {
  assert.equal(archiveTitle('Demandes', ['Demandes', 'Tarifs']), 'Demandes (archive)');
  assert.equal(archiveTitle('Demandes', ['Demandes', 'Demandes (archive)']), 'Demandes (archive 2)');
});

test('envoi trop lourd pour Google : les lignes les plus anciennes sont laissées de côté, jamais les récentes', () => {
  const rows = Array.from({ length: 1000 }, (_, index) => `ligne-${String(index).padStart(4, '0')}-${'x'.repeat(90)}`);
  const build = (kept: string[]) => JSON.stringify(kept);
  const small = fitRows(rows, build, 1_000_000);
  assert.equal(small.rows.length, 1000, 'sous la limite : tout est gardé');
  const fitted = fitRows(rows, build, 30_000);
  assert.ok(Buffer.byteLength(fitted.body) <= 30_000);
  assert.equal(fitted.rows[0], rows[0], 'la plus récente reste en tête');
  assert.ok(fitted.rows.length < 1000 && fitted.rows.length >= 100);
  assert.equal(fitted.body, build(fitted.rows));
  assert.equal(fitRows(rows, build, 10, 100).rows.length, 100, 'un plancher de lignes est toujours gardé');
});
