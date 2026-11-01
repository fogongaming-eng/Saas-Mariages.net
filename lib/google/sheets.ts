import 'server-only';

import { googleAccessForDestination, googleDestinationsForTeam } from './connection';
import { GoogleConnectionError } from './connection';
import { sheetsRequest } from './spreadsheets';

export type GoogleSheet = {
  destinationId: number;
  email: string;
  spreadsheetId: string;
  url: string;
};

export async function googleSheetsForTeam(teamId: number): Promise<GoogleSheet[]> {
  const rows = await googleDestinationsForTeam(teamId, 'sheets');
  return rows.flatMap((row) => row.config.spreadsheetId ? [{
    destinationId: row.id,
    email: row.config.email ?? 'Compte Google',
    spreadsheetId: row.config.spreadsheetId,
    url: `https://docs.google.com/spreadsheets/d/${row.config.spreadsheetId}/edit`,
  }] : []);
}

export async function saveGoogleSheetForTeam(teamId: number, destinationId: number, values: string[][]) {
  const access = await googleAccessForDestination(teamId, destinationId, 'sheets');
  const spreadsheetId = access.config.spreadsheetId;
  if (!spreadsheetId) throw new GoogleConnectionError('Le tableur Google Aumatly n’est pas provisionné. Reconnectez Sheets depuis Connexions.');
  const id = encodeURIComponent(spreadsheetId);
  const meta = await sheetsRequest<{ sheets?: { properties?: { title?: string } }[] }>(
    access.accessToken, `${id}?fields=sheets.properties.title`,
  );
  const sheetName = meta.sheets?.[0]?.properties?.title ?? 'Sheet1';
  await sheetsRequest(access.accessToken, `${id}/values/${encodeURIComponent(`${sheetName}!A1`)}?valueInputOption=USER_ENTERED`, {
    method: 'PUT',
    body: JSON.stringify({ values }),
  });
}
