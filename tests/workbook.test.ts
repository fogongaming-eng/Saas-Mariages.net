import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VALUE_TYPE, WORKBOOK_LIMITS, WorkbookPayloadSchema, changedSince, columnLetter, cssToGoogleColor, googleColorToHex, googleToUniver,
  numberFormatType, payloadFromSnapshot, styleFromGoogle, styleToGoogle, valueToGoogle, workbookRequests,
  type GoogleSpreadsheet, type UniverWorkbook,
} from '../lib/google/workbook';

const spreadsheet: GoogleSpreadsheet = {
  spreadsheetId: 'feuille-de-test-1234',
  properties: { title: 'Devis 2027' },
  sheets: [
    {
      properties: { sheetId: 42, title: 'Notes', index: 1, hidden: true, gridProperties: { rowCount: 50, columnCount: 5 } },
      data: [{ rowData: [{ values: [{ userEnteredValue: { stringValue: 'Rappel' } }] }] }],
    },
    {
      properties: { sheetId: 0, title: 'Tarifs', index: 0, gridProperties: { rowCount: 1000, columnCount: 26, frozenRowCount: 1 }, tabColorStyle: { rgbColor: { red: 1 } } },
      data: [{
        rowData: [
          { values: [
            { userEnteredValue: { stringValue: 'Prestation' }, userEnteredFormat: { textFormat: { bold: true, foregroundColor: { red: 1 } }, backgroundColorStyle: { rgbColor: { red: 1, green: 1, blue: 1 } } } },
            { userEnteredValue: { stringValue: '0612345678' } },
            { userEnteredValue: { boolValue: true } },
          ] },
          { values: [
            { userEnteredValue: { numberValue: 1200 }, userEnteredFormat: { numberFormat: { type: 'CURRENCY', pattern: '#,##0.00 €' }, horizontalAlignment: 'RIGHT', wrapStrategy: 'WRAP' } },
            { userEnteredValue: { formulaValue: '=A2*2' }, effectiveValue: { numberValue: 2400 }, userEnteredFormat: { borders: { bottom: { style: 'SOLID_MEDIUM', colorStyle: { rgbColor: { blue: 1 } } }, top: { style: 'NONE' } } } },
            {},
          ] },
        ],
        rowMetadata: [{ pixelSize: 21 }, { pixelSize: 40 }],
        columnMetadata: [{ pixelSize: 180 }, { pixelSize: 100 }],
      }],
      merges: [{ startRowIndex: 3, endRowIndex: 5, startColumnIndex: 0, endColumnIndex: 2 }, { startRowIndex: 1500, endRowIndex: 1501, startColumnIndex: 0, endColumnIndex: 2 }],
    },
  ],
};

test('Google → tableur intégré : onglets dans l’ordre, valeurs, formules, mise en forme, tailles, fusions, volets figés', () => {
  const workbook = googleToUniver(spreadsheet);
  assert.equal(workbook.id, 'gs-feuille-de-test-1234');
  assert.equal(workbook.name, 'Devis 2027');
  assert.deepEqual(workbook.sheetOrder, ['g0', 'g42'], 'ordre des onglets de Google');
  const tarifs = workbook.sheets.g0!;
  assert.equal(tarifs.name, 'Tarifs');
  assert.equal(tarifs.tabColor, '#ff0000');
  assert.equal(tarifs.rowCount, 1000);
  assert.equal(tarifs.columnCount, 26);
  assert.deepEqual(tarifs.freeze, { xSplit: 0, ySplit: 1, startRow: 1, startColumn: -1 });
  assert.deepEqual(tarifs.custom, { googleSheetId: 0, usedRows: 2, usedColumns: 3 });
  // Texte en gras et rouge ; fond blanc explicite ignoré (c'est le fond par défaut).
  assert.deepEqual(tarifs.cellData[0]![0], { v: 'Prestation', t: VALUE_TYPE.STRING, s: { bl: 1, cl: { rgb: '#ff0000' } } });
  // Un numéro de téléphone saisi comme texte reste du texte (le zéro n'est pas perdu).
  assert.deepEqual(tarifs.cellData[0]![1], { v: '0612345678', t: VALUE_TYPE.FORCE_STRING });
  assert.deepEqual(tarifs.cellData[0]![2], { v: true, t: VALUE_TYPE.BOOLEAN });
  assert.deepEqual(tarifs.cellData[1]![0], { v: 1200, t: VALUE_TYPE.NUMBER, s: { ht: 3, tb: 3, n: { pattern: '#,##0.00 €' } } });
  // Formule gardée, avec sa valeur calculée par Google en attendant le calcul local.
  assert.deepEqual(tarifs.cellData[1]![1], { f: '=A2*2', v: 2400, t: VALUE_TYPE.NUMBER, s: { bd: { b: { s: 8, cl: { rgb: '#0000ff' } } } } });
  assert.equal(tarifs.cellData[1]![2], undefined, 'cellule vide non transmise');
  assert.deepEqual(tarifs.rowData, { 1: { h: 40 } }, 'seules les hauteurs modifiées');
  assert.deepEqual(tarifs.columnData, { 0: { w: 180 } }, 'seules les largeurs modifiées');
  assert.deepEqual(tarifs.mergeData, [{ startRow: 3, endRow: 4, startColumn: 0, endColumn: 1 }], 'fusion hors zone ignorée');
  assert.equal(workbook.sheets.g42!.hidden, 1);
  assert.equal(workbook.custom?.truncated, false);
});

test('très grand tableur : seule la zone ouverte est chargée, et c’est signalé', () => {
  const big = googleToUniver({ spreadsheetId: 'grand-tableur-0001', sheets: [{ properties: { sheetId: 1, title: 'Grand', gridProperties: { rowCount: 50_000, columnCount: 200 } } }] });
  assert.equal(big.sheets.g1!.rowCount, WORKBOOK_LIMITS.rows);
  assert.equal(big.sheets.g1!.columnCount, WORKBOOK_LIMITS.columns);
  assert.equal(big.custom?.truncated, true);
});

test('mise en forme : l’aller-retour Google → Aumatly → Google conserve ce qui a été saisi', () => {
  const format = {
    textFormat: { bold: true, italic: true, underline: true, strikethrough: true, fontSize: 14, fontFamily: 'Roboto', foregroundColorStyle: { rgbColor: { red: 0.2, green: 0.4, blue: 0.6 } } },
    backgroundColorStyle: { rgbColor: { red: 1, green: 0.8, blue: 0 } },
    horizontalAlignment: 'CENTER', verticalAlignment: 'MIDDLE', wrapStrategy: 'CLIP', textRotation: { angle: 45 },
    numberFormat: { type: 'DATE', pattern: 'dd/mm/yyyy' },
    borders: { left: { style: 'DOTTED', colorStyle: { rgbColor: { green: 1 } } }, right: { style: 'SOLID_THICK', colorStyle: { rgbColor: {} } } },
  };
  const back = styleToGoogle(styleFromGoogle(format));
  assert.deepEqual(back.textFormat, { bold: true, italic: true, underline: true, strikethrough: true, fontSize: 14, fontFamily: 'Roboto', foregroundColorStyle: { rgbColor: { red: 0.2, green: 0.4, blue: 0.6 } } });
  assert.deepEqual(back.backgroundColorStyle, { rgbColor: { red: 1, green: 0.8, blue: 0 } });
  assert.equal(back.horizontalAlignment, 'CENTER');
  assert.equal(back.verticalAlignment, 'MIDDLE');
  assert.equal(back.wrapStrategy, 'CLIP');
  assert.deepEqual(back.textRotation, { angle: 45 });
  assert.deepEqual(back.numberFormat, { type: 'DATE', pattern: 'dd/mm/yyyy' });
  assert.deepEqual(back.borders, {
    left: { style: 'DOTTED', colorStyle: { rgbColor: { red: 0, green: 1, blue: 0 } } },
    right: { style: 'SOLID_THICK', colorStyle: { rgbColor: { red: 0, green: 0, blue: 0 } } },
  });
  assert.deepEqual(styleToGoogle(null), {}, 'cellule sans style : mise en forme remise à zéro');
  assert.deepEqual(styleToGoogle({ cl: { rgb: '#1B1C1F' } }), {}, 'couleur par défaut posée par l’éditeur : ignorée');
  assert.equal(styleFromGoogle({ textFormat: { foregroundColorStyle: { themeColor: 'ACCENT1' } } })?.cl?.rgb, '#4285f4', 'couleur du thème Google');
});

test('valeurs : formule, nombre, booléen, texte, cellule vide', () => {
  assert.deepEqual(valueToGoogle({ f: 'SUM(A1:A3)' }), { formulaValue: '=SUM(A1:A3)' });
  assert.deepEqual(valueToGoogle({ v: 12.5, t: VALUE_TYPE.NUMBER }), { numberValue: 12.5 });
  assert.deepEqual(valueToGoogle({ v: '42', t: VALUE_TYPE.NUMBER }), { numberValue: 42 });
  assert.deepEqual(valueToGoogle({ v: '0612345678', t: VALUE_TYPE.FORCE_STRING }), { stringValue: '0612345678' });
  assert.deepEqual(valueToGoogle({ v: 'TRUE', t: VALUE_TYPE.BOOLEAN }), { boolValue: true });
  assert.deepEqual(valueToGoogle({ v: false }), { boolValue: false });
  assert.deepEqual(valueToGoogle({ v: 'Album photo' }), { stringValue: 'Album photo' });
  assert.equal(valueToGoogle({ v: '' }), undefined);
  assert.equal(valueToGoogle({ v: null }), undefined);
});

test('formats de nombre et couleurs : type déduit du motif, conversions sûres', () => {
  assert.equal(numberFormatType('dd/mm/yyyy'), 'DATE');
  assert.equal(numberFormatType('dd/mm/yyyy hh:mm'), 'DATE_TIME');
  assert.equal(numberFormatType('hh:mm:ss'), 'TIME');
  assert.equal(numberFormatType('0.00%'), 'PERCENT');
  assert.equal(numberFormatType('#,##0.00 €'), 'CURRENCY');
  assert.equal(numberFormatType('0.00E+00'), 'SCIENTIFIC');
  assert.equal(numberFormatType('#,##0'), 'NUMBER');
  assert.equal(numberFormatType('"jours" 0'), 'NUMBER', 'le texte entre guillemets ne compte pas');
  assert.deepEqual(cssToGoogleColor('#f00'), { red: 1, green: 0, blue: 0 });
  assert.deepEqual(cssToGoogleColor('rgb(0, 128, 255)'), { red: 0, green: 128 / 255, blue: 1 });
  assert.equal(cssToGoogleColor('pas une couleur'), null);
  assert.equal(googleColorToHex({ green: 1 }), '#00ff00');
  assert.equal(columnLetter(0), 'A');
  assert.equal(columnLetter(25), 'Z');
  assert.equal(columnLetter(26), 'AA');
  assert.equal(columnLetter(51), 'AZ');
});

const snapshot = (): UniverWorkbook => ({
  id: 'gs-feuille-de-test-1234', name: 'Devis', appVersion: '1.3.1', locale: 'frFR',
  styles: { gras: { bl: 1 } },
  sheetOrder: ['g0', 'nouvel-onglet'],
  sheets: {
    g0: {
      id: 'g0', name: 'Tarifs', rowCount: 1000, columnCount: 26,
      freeze: { xSplit: 0, ySplit: 1, startRow: 1, startColumn: -1 },
      cellData: {
        0: { 0: { v: 'Prestation', s: 'gras' }, 1: { v: 'Prix' } },
        1: { 0: { v: 'Album' }, 1: { v: 150, t: VALUE_TYPE.NUMBER }, 2: { f: '=B2*2', v: 300 } },
        // Formule recopiée : Univer ne garde que l'identifiant partagé, la formule exacte vient de getFormulas().
        2: { 2: { si: 'partage-1', v: 0 }, 3: { p: { body: { dataStream: 'Note enrichie\r\n' } } } },
        3: { 0: { s: { bg: { rgb: '#ffff00' } } } },
      },
      columnData: { 0: { w: 180 } },
      rowData: { 1: { h: 40 } },
      mergeData: [{ startRow: 5, endRow: 6, startColumn: 0, endColumn: 1 }],
      custom: { googleSheetId: 0, usedRows: 8, usedColumns: 3 },
    },
    'nouvel-onglet': { id: 'nouvel-onglet', name: 'Mai', rowCount: 100, columnCount: 10, cellData: { 0: { 0: { v: 'Nouveau' } } } },
  },
});

test('enregistrement préparé depuis le classeur affiché : styles partagés, formules recopiées, texte enrichi, zone à effacer', () => {
  const payload = payloadFromSnapshot(snapshot(), { g0: [[], [], ['', '', '=B3*2']] }, 'feuille-de-test-1234', '2026-11-01T10:00:00Z');
  assert.equal(payload.revision, '2026-11-01T10:00:00Z');
  const [tarifs, mai] = payload.sheets;
  assert.equal(tarifs!.key, 'g0');
  assert.equal(tarifs!.googleSheetId, 0);
  assert.equal(tarifs!.frozenRows, 1);
  assert.deepEqual(tarifs!.cells.find((cell) => cell.r === 0 && cell.c === 0), { r: 0, c: 0, v: 'Prestation', t: null, f: null, s: { bl: 1 } });
  assert.equal(tarifs!.cells.find((cell) => cell.r === 1 && cell.c === 2)?.f, '=B2*2');
  assert.equal(tarifs!.cells.find((cell) => cell.r === 2 && cell.c === 2)?.f, '=B3*2', 'formule recopiée retrouvée');
  assert.equal(tarifs!.cells.find((cell) => cell.r === 2 && cell.c === 3)?.v, 'Note enrichie');
  assert.deepEqual(tarifs!.cells.find((cell) => cell.r === 3 && cell.c === 0)?.s, { bg: { rgb: '#ffff00' } }, 'cellule seulement colorée gardée');
  // Rempli jusqu'à la ligne 4 maintenant, mais 8 lignes à l'ouverture : les 4 vidées seront effacées dans Google.
  assert.equal(tarifs!.writeRows, 8);
  assert.equal(tarifs!.writeColumns, 4);
  assert.deepEqual(tarifs!.columnWidths, [{ c: 0, w: 180 }]);
  assert.deepEqual(tarifs!.rowHeights, [{ r: 1, h: 40 }]);
  assert.deepEqual(tarifs!.merges, [{ r1: 5, c1: 0, r2: 6, c2: 1 }]);
  assert.equal(mai!.googleSheetId, null, 'onglet créé dans Aumatly');
  assert.equal(mai!.title, 'Mai');
  assert.equal(WorkbookPayloadSchema.safeParse(payload).success, true);
});

test('requêtes Google : onglet mis à jour, onglet ajouté, onglet supprimé, contenu réécrit dans la zone, tailles et fusions', () => {
  // L'onglet 99 était ouvert dans Aumatly puis supprimé : il est supprimé dans Google.
  const payload = payloadFromSnapshot(snapshot(), {}, 'feuille-de-test-1234', null, [0, 99]);
  let next = 500;
  const { requests, sheets } = workbookRequests(payload, [
    { sheetId: 0, rowCount: 1000, columnCount: 26 },
    { sheetId: 99, rowCount: 100, columnCount: 10 },
  ], () => next++);
  const kinds = requests.map((request) => Object.keys(request)[0]);
  assert.deepEqual(kinds.filter((kind) => kind === 'addSheet').length, 1);
  assert.equal(kinds.at(-1), 'deleteSheet', 'suppression en dernier, après les ajouts');
  assert.deepEqual(requests.at(-1), { deleteSheet: { sheetId: 99 } });
  const update = requests.find((request) => 'updateCells' in request) as { updateCells: { range: Record<string, number>; rows: { values: Record<string, unknown>[] }[]; fields: string } };
  assert.deepEqual(update.updateCells.range, { sheetId: 0, startRowIndex: 0, endRowIndex: 8, startColumnIndex: 0, endColumnIndex: 4 });
  assert.equal(update.updateCells.fields, 'userEnteredValue,userEnteredFormat');
  assert.equal(update.updateCells.rows.length, 8);
  assert.deepEqual(update.updateCells.rows[0]!.values[0], { userEnteredValue: { stringValue: 'Prestation' }, userEnteredFormat: { textFormat: { bold: true } } });
  assert.deepEqual(update.updateCells.rows[1]!.values[2], { userEnteredValue: { formulaValue: '=B2*2' } });
  assert.deepEqual(update.updateCells.rows[6]!.values[0], {}, 'ligne vidée : effacée dans Google');
  assert.ok(requests.some((request) => JSON.stringify(request) === JSON.stringify({ mergeCells: { range: { sheetId: 0, startRowIndex: 5, endRowIndex: 7, startColumnIndex: 0, endColumnIndex: 2 }, mergeType: 'MERGE_ALL' } })));
  assert.ok(requests.some((request) => JSON.stringify(request) === JSON.stringify({ updateDimensionProperties: { range: { sheetId: 0, dimension: 'COLUMNS', startIndex: 0, endIndex: 1 }, properties: { pixelSize: 180 }, fields: 'pixelSize' } })));
  const added = requests.find((request) => 'addSheet' in request) as { addSheet: { properties: { sheetId: number; title: string } } };
  assert.deepEqual([added.addSheet.properties.sheetId, added.addSheet.properties.title], [500, 'Mai']);
  assert.deepEqual(sheets, [{ key: 'g0', sheetId: 0, rows: 8, columns: 4 }, { key: 'nouvel-onglet', sheetId: 500, rows: 1, columns: 1 }]);
  // Rien n'est jamais écrit au-delà de la zone ouverte dans Aumatly.
  for (const request of requests) {
    const range = (request as { updateCells?: { range: { endRowIndex: number; endColumnIndex: number } } }).updateCells?.range;
    if (range) assert.ok(range.endRowIndex <= WORKBOOK_LIMITS.rows && range.endColumnIndex <= WORKBOOK_LIMITS.columns);
  }
});

test('onglet dupliqué dans Aumatly : la copie devient un nouvel onglet, l’original n’est pas écrasé deux fois', () => {
  const data = snapshot();
  data.sheetOrder = ['g0', 'copie'];
  data.sheets.copie = { ...data.sheets.g0!, id: 'copie', name: 'Tarifs (copie)' };
  let next = 700;
  const { requests, sheets } = workbookRequests(payloadFromSnapshot(data, {}, 'feuille-de-test-1234', null), [{ sheetId: 0, rowCount: 1000, columnCount: 26 }], () => next++);
  assert.equal(requests.filter((request) => 'addSheet' in request).length, 1);
  assert.deepEqual(sheets.map((sheet) => sheet.sheetId), [0, 700]);
  assert.equal(requests.filter((request) => 'deleteSheet' in request).length, 0);
});

test('suppressions : seul un onglet ouvert dans Aumatly peut être supprimé, jamais un onglet resté hors de l’éditeur', () => {
  let next = 800;
  // 21e onglet (non chargé) ou ajouté dans Google pendant l'édition : absent du classeur affiché, mais il reste.
  const { requests } = workbookRequests(payloadFromSnapshot(snapshot(), {}, 'feuille-de-test-1234', null, [0]), [
    { sheetId: 0, rowCount: 1000, columnCount: 26 },
    { sheetId: 4242, rowCount: 100, columnCount: 10 },
  ], () => next++);
  assert.equal(requests.filter((request) => 'deleteSheet' in request).length, 0);
  assert.equal(WorkbookPayloadSchema.parse({ spreadsheetId: 'feuille-de-test-1234', revision: null, sheets: payloadFromSnapshot(snapshot(), {}, 'feuille-de-test-1234', null).sheets }).knownSheetIds.length, 0, 'ancien format : rien à supprimer');
});

test('onglets remplis par Aumatly : jamais réécrits ni supprimés depuis l’éditeur, une copie devient un onglet à part', () => {
  const data = snapshot();
  data.sheetOrder = ['g0', 'copie'];
  data.sheets.copie = { ...data.sheets.g0!, id: 'copie', name: 'Tarifs (copie)' };
  let next = 900;
  const { requests, sheets } = workbookRequests(payloadFromSnapshot(data, {}, 'feuille-de-test-1234', null, [0, 99]), [
    { sheetId: 0, rowCount: 1000, columnCount: 26 },
    { sheetId: 99, rowCount: 100, columnCount: 10 },
  ], () => next++, { protectedSheetIds: [0, 99] });
  const touched = requests.flatMap((request) => {
    const body = Object.values(request)[0] as { range?: { sheetId?: number }; properties?: { sheetId?: number }; sheetId?: number };
    return [body.range?.sheetId, body.properties?.sheetId, body.sheetId].filter((id) => id !== undefined);
  });
  assert.ok(!touched.includes(0) && !touched.includes(99), 'aucune requête sur les onglets protégés');
  assert.deepEqual(sheets.map((sheet) => sheet.sheetId), [900], 'la copie est enregistrée comme nouvel onglet');
});

test('repère de version : une modification ailleurs est vue, pas le délai de datation de Drive', () => {
  assert.equal(changedSince('2026-11-01T10:05:00.000Z', '2026-11-01T10:00:00.000Z'), true);
  assert.equal(changedSince('2026-11-01T10:00:00.400Z', '2026-11-01T10:00:00.000Z'), false, 'même seconde : notre propre enregistrement');
  assert.equal(changedSince('2026-11-01T09:59:58.000Z', '2026-11-01T10:00:00.000Z'), false, 'Drive en retard sur notre écriture');
  assert.equal(changedSince(null, '2026-11-01T10:00:00.000Z'), false);
  assert.equal(changedSince('2026-11-01T10:05:00.000Z', null), false);
});

test('contrôles : identifiant de tableur, au moins un onglet, taille bornée', () => {
  const payload = payloadFromSnapshot(snapshot(), {}, 'feuille-de-test-1234', null);
  assert.equal(WorkbookPayloadSchema.safeParse({ ...payload, spreadsheetId: '../../x' }).success, false);
  assert.equal(WorkbookPayloadSchema.safeParse({ ...payload, sheets: [] }).success, false);
  const huge = { ...payload, sheets: [{ ...payload.sheets[0]!, cells: Array.from({ length: WORKBOOK_LIMITS.cells + 1 }, (_, index) => ({ r: index % 1000, c: index % 52, v: 'x' })) }] };
  assert.equal(WorkbookPayloadSchema.safeParse(huge).success, false);
});
