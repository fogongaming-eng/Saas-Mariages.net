// Tableur d'essai des tests de bout en bout uniquement (E2E_FIXTURES=1) : une réponse Google Sheets réaliste, convertie
// par le vrai code d'Aumatly. Jamais servi hors des tests : la page refuse cet identifiant sans E2E_FIXTURES.
import type { GoogleSpreadsheet } from './workbook';

export const E2E_WORKBOOK_ID = 'essai-e2e-tableur-aumatly';

const bold = { textFormat: { bold: true }, backgroundColorStyle: { rgbColor: { red: 0.85, green: 0.91, blue: 1 } } };
const euros = { numberFormat: { type: 'CURRENCY', pattern: '#,##0.00 €' } };

export const E2E_WORKBOOK: GoogleSpreadsheet = {
  spreadsheetId: E2E_WORKBOOK_ID,
  properties: { title: 'Tableur d’essai' },
  sheets: [
    {
      properties: { sheetId: 0, title: 'Tarifs', index: 0, gridProperties: { rowCount: 1000, columnCount: 26, frozenRowCount: 1 } },
      data: [{
        rowData: [
          { values: [{ userEnteredValue: { stringValue: 'Prestation' }, userEnteredFormat: bold }, { userEnteredValue: { stringValue: 'Quantité' }, userEnteredFormat: bold }, { userEnteredValue: { stringValue: 'Prix HT' }, userEnteredFormat: bold }, { userEnteredValue: { stringValue: 'Total' }, userEnteredFormat: bold }] },
          { values: [{ userEnteredValue: { stringValue: 'Reportage photo' } }, { userEnteredValue: { numberValue: 1 } }, { userEnteredValue: { numberValue: 1200 }, userEnteredFormat: euros }, { userEnteredValue: { formulaValue: '=B2*C2' }, effectiveValue: { numberValue: 1200 }, userEnteredFormat: euros }] },
          { values: [{ userEnteredValue: { stringValue: 'Album' } }, { userEnteredValue: { numberValue: 2 } }, { userEnteredValue: { numberValue: 150 }, userEnteredFormat: euros }, { userEnteredValue: { formulaValue: '=B3*C3' }, effectiveValue: { numberValue: 300 }, userEnteredFormat: euros }] },
          { values: [{ userEnteredValue: { stringValue: 'Total' }, userEnteredFormat: { textFormat: { bold: true } } }, {}, {}, { userEnteredValue: { formulaValue: '=SUM(D2:D3)' }, effectiveValue: { numberValue: 1500 }, userEnteredFormat: { ...euros, textFormat: { bold: true } } }] },
        ],
        columnMetadata: [{ pixelSize: 180 }],
      }],
    },
    { properties: { sheetId: 7, title: 'Notes', index: 1, gridProperties: { rowCount: 200, columnCount: 10 } }, data: [{ rowData: [{ values: [{ userEnteredValue: { stringValue: 'Rappeler le traiteur' } }] }] }] },
  ],
};
