import 'server-only';

import { googleDestinationsForTeam } from './connection';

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
