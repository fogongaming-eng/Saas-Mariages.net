import 'server-only';

import { googleAccessForDestination, googleAccessForTeam, googleDestinationsForTeam } from './connection';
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

export type GoogleSheetContent = {
  destinationId: number;
  email?: string;
  title: string;
  sheetName: string;
  values: string[][];
  url: string;
};

export async function readGoogleSheetForTeam(teamId: number, destinationId: number): Promise<Omit<GoogleSheetContent, 'destinationId' | 'email'>> {
  const access = await googleAccessForDestination(teamId, destinationId, 'sheets');
  const spreadsheetId = access.config.spreadsheetId;
  if (!spreadsheetId) throw new GoogleConnectionError('Le tableur Google Aumatly n’est pas provisionné. Reconnectez Sheets depuis Connexions.');
  const id = encodeURIComponent(spreadsheetId);
  const meta = await sheetsRequest<{ properties?: { title?: string }; sheets?: { properties?: { title?: string } }[] }>(
    access.accessToken, `${id}?fields=properties.title,sheets.properties.title`,
  );
  const sheetName = meta.sheets?.[0]?.properties?.title ?? 'Sheet1';
  const title = meta.properties?.title ?? 'Tableur Google';
  const result = await sheetsRequest<{ values?: string[][] }>(
    access.accessToken, `${id}/values/${encodeURIComponent(`${sheetName}!A1:Z200`)}`,
  );
  return {
    title,
    sheetName,
    values: result.values ?? [],
    url: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  };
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

export async function readGoogleSheetById(teamId: number, spreadsheetId: string): Promise<Omit<GoogleSheetContent, 'destinationId' | 'email'>> {
  const access = await googleAccessForTeam(teamId, 'sheets');
  const id = encodeURIComponent(spreadsheetId);
  const meta = await sheetsRequest<{ properties?: { title?: string }; sheets?: { properties?: { title?: string } }[] }>(
    access.accessToken, `${id}?fields=properties.title,sheets.properties.title`,
  );
  const sheetName = meta.sheets?.[0]?.properties?.title ?? 'Sheet1';
  const title = meta.properties?.title ?? 'Tableur Google';
  const result = await sheetsRequest<{ values?: string[][] }>(
    access.accessToken, `${id}/values/${encodeURIComponent(`${sheetName}!A1:Z200`)}`,
  );
  return {
    title,
    sheetName,
    values: result.values ?? [],
    url: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  };
}

export async function saveGoogleSheetById(teamId: number, spreadsheetId: string, values: string[][]) {
  const access = await googleAccessForTeam(teamId, 'sheets');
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


// Compatibility aliases
export const readGoogleSpreadsheetForTeam = readGoogleSheetForTeam;
export const saveGoogleSpreadsheetForTeam = saveGoogleSheetForTeam;
