import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SOURCE_COLUMNS, clientRows, durationLabel, parseColumns, priceRows, quoteRows, tableRequests, taskRows,
} from '@/lib/sheets/sources';

test('contenu des tableaux : valeurs brutes, vraies dates et montants, liens vers les fiches', () => {
  const [client] = clientRows([{
    id: 7, name: '=IMPORTXML("https://pirate.example")', eventDate: '2027-06-12', location: ' Lyon ', guests: 120, budget: 2500, status: 'gagne',
    email: null, phone: '06 12 34 56 78', lastContact: new Date('2026-11-02T09:30:00Z'),
  }], 'https://app.aumatly.test/');
  assert.deepEqual(client![0], { text: '=IMPORTXML("https://pirate.example")' }, 'jamais une formule');
  assert.deepEqual(client![1], { number: 46550, format: 'date' });
  assert.deepEqual(client![2], { text: 'Lyon' });
  assert.deepEqual(client![5], { text: 'Signé' });
  assert.equal(client![6], null, 'cellule vide plutôt qu’un texte inventé');
  assert.deepEqual(client![8], { number: 46328.4375, format: 'datetime' }, '10 h 30 à Paris');
  assert.deepEqual(client![9], { link: 'https://app.aumatly.test/dashboard/clients/7', label: 'Ouvrir la fiche' });
  assert.equal(client!.length, SOURCE_COLUMNS.clients.length);

  const [quote] = quoteRows([{ id: 12, leadId: 7, client: 'Léa & Thomas', status: 'SIGNÉ', totalCents: 123_456, createdAt: new Date('2026-11-01T08:00:00Z'), validUntil: '2026-12-31' }], 'https://app.aumatly.test');
  assert.deepEqual(quote!.slice(0, 4), [{ number: 12, format: 'integer' }, { text: 'Léa & Thomas' }, { text: 'Signé' }, { number: 1234.56, format: 'euros' }]);
  assert.equal(quote!.length, SOURCE_COLUMNS.devis.length);

  const [price] = priceRows([{ name: 'Reportage', category: null, priceCents: 120_050, unit: 'forfait', vatRate: 10, durationMinutes: 150, description: 'Toute la journée', variants: [{ name: 'Demi-journée', priceCents: 65_000 }, { name: 'Soirée', priceCents: 150_050 }], options: [], conditions: null }]);
  assert.deepEqual(price, [{ text: 'Reportage' }, null, { number: 1200.5, format: 'euros' }, { text: 'forfait' }, { number: 10, format: 'integer' }, { text: '2 h 30' }, { text: 'Toute la journée' }, { text: 'Demi-journée : 650,00 € ; Soirée : 1500,50 €' }, null, null]);

  const [task] = taskRows([{ title: 'Foie gras', assignee: 'Léo', client: null, start: null, end: null, minutes: 45, status: 'en_cours', deadline: null }]);
  assert.deepEqual(task!.slice(5, 7), [{ text: '45 min' }, { text: 'En cours' }]);
  assert.equal(durationLabel(120), '2 h');
  assert.equal(durationLabel(0), '');
});

test('mise à jour d’un onglet : une requête complète, bornée aux colonnes d’Aumatly', () => {
  const requests = tableRequests({ sheetId: 4, columns: SOURCE_COLUMNS.prestations, rows: [[{ text: 'A' }]], tab: undefined, fresh: true, warning: 'Attention', title: 'Prestations' } as Parameters<typeof tableRequests>[0]);
  const kinds = requests.map((request) => Object.keys(request)[0]);
  assert.equal(kinds[0], 'updateSheetProperties');
  assert.equal(kinds.filter((kind) => kind === 'updateDimensionProperties').length, SOURCE_COLUMNS.prestations.length, 'largeurs posées à la création');
  const cells = requests.find((request) => 'updateCells' in request) as { updateCells: { range: Record<string, number>; rows: unknown[] } };
  assert.deepEqual(cells.updateCells.range, { sheetId: 4, startRowIndex: 0, startColumnIndex: 0, endColumnIndex: 10 }, 'les colonnes ajoutées à droite ne sont pas effacées');
  assert.equal(cells.updateCells.rows.length, 2);
  assert.equal(kinds.filter((kind) => kind === 'repeatCell').length, 2, 'formats des colonnes prix et TVA');
  assert.equal(kinds.at(-1), 'addProtectedRange');
  const properties = (requests[0] as { updateSheetProperties: { properties: { title?: string; gridProperties: Record<string, number> }; fields: string } }).updateSheetProperties;
  assert.equal(properties.properties.title, 'Prestations');
  assert.match(properties.fields, /title/);
  assert.deepEqual(properties.properties.gridProperties, { rowCount: 2, columnCount: 10, frozenRowCount: 1 });

  const update = tableRequests({ sheetId: 4, columns: SOURCE_COLUMNS.prestations, rows: [], fresh: false, warning: null, minColumns: 30 });
  assert.ok(!update.some((request) => 'updateDimensionProperties' in request || 'addProtectedRange' in request || 'repeatCell' in request));
  assert.equal((update[0] as { updateSheetProperties: { properties: { gridProperties: { columnCount: number } } } }).updateSheetProperties.properties.gridProperties.columnCount, 30, 'les colonnes du prestataire sont gardées');
});

test('TVA à virgule : la colonne garde la décimale (5,5 %), sinon « 20 % »', () => {
  const vatFormat = (rates: number[]) => {
    const rows = priceRows(rates.map((vatRate, index) => ({ name: `P${index}`, category: null, priceCents: 1000, unit: 'forfait', vatRate, durationMinutes: null, description: null })));
    const requests = tableRequests({ sheetId: 4, columns: SOURCE_COLUMNS.prestations, rows, fresh: false, warning: null });
    const column = SOURCE_COLUMNS.prestations.findIndex((entry) => entry.format === 'percent');
    const repeat = requests.find((request) => 'repeatCell' in request && (request as { repeatCell: { range: { startColumnIndex: number } } }).repeatCell.range.startColumnIndex === column) as { repeatCell: { cell: { userEnteredFormat: { numberFormat: { pattern: string } } } } };
    return repeat.repeatCell.cell.userEnteredFormat.numberFormat.pattern;
  };
  assert.equal(vatFormat([20, 10]), '0 "%"');
  assert.equal(vatFormat([20, 5.5]), '0.0# "%"');
});

test('colonnes d’un modèle : une par ligne ou séparées par des virgules, sans doublon ni vide', () => {
  assert.deepEqual(parseColumns('Table\n Invité , Menu;\n\ninvité\nAllergies'), ['Table', 'Invité', 'Menu', 'Allergies']);
  assert.deepEqual(parseColumns(' , ; '), []);
  assert.equal(parseColumns(Array.from({ length: 40 }, (_, index) => `Colonne ${index}`).join(',')).length, 26);
  assert.equal(parseColumns('x'.repeat(100))[0]!.length, 60);
});
