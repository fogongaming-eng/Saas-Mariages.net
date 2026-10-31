import 'server-only';

import { googleAccessForDestination, googleAccessForTeam, googleDestinationsForTeam } from './connection';
import { googleDocumentUrl, readGoogleDocument, replaceGoogleDocumentText } from './documents-api';
import { GoogleConnectionError } from './connection';

export async function googleDocumentsForTeam(teamId: number) {
  const rows = await googleDestinationsForTeam(teamId, 'docs');
  return rows.flatMap((row) => row.config.documentId ? [{
    destinationId: row.id,
    email: row.config.email ?? 'Compte Google',
    documentId: row.config.documentId,
    url: googleDocumentUrl(row.config.documentId),
  }] : []);
}

async function documentAccess(teamId: number, destinationId: number) {
  const access = await googleAccessForDestination(teamId, destinationId, 'docs');
  const documentId = access.config.documentId;
  if (!documentId) throw new GoogleConnectionError('Le document Google Aumatly n’est pas provisionné. Reconnectez Docs depuis Connexions.');
  return { accessToken: access.accessToken, documentId };
}

export async function readGoogleDocumentForTeam(teamId: number, destinationId: number) {
  const access = await documentAccess(teamId, destinationId);
  return readGoogleDocument(access.accessToken, access.documentId);
}

export async function saveGoogleDocumentForTeam(teamId: number, destinationId: number, content: string) {
  const access = await documentAccess(teamId, destinationId);
  await replaceGoogleDocumentText(access.accessToken, access.documentId, content);
}
export async function readGoogleDocumentById(teamId: number, documentId: string) {
  const access = await googleAccessForTeam(teamId, 'docs');
  return readGoogleDocument(access.accessToken, documentId);
}

export async function saveGoogleDocumentById(teamId: number, documentId: string, content: string) {
  const access = await googleAccessForTeam(teamId, 'docs');
  await replaceGoogleDocumentText(access.accessToken, documentId, content);
}