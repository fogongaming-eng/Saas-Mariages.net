// Ce qui peut s'afficher dans Aumatly (pur : utilisé par la page et par le serveur).

/** Fichiers Google que Drive sait exporter en PDF (10 Mo au plus, limite de Google). */
export const EXPORTABLE_MIMES = new Set([
  'application/vnd.google-apps.document',
  'application/vnd.google-apps.spreadsheet',
  'application/vnd.google-apps.presentation',
  'application/vnd.google-apps.drawing',
]);

/** Le fichier peut-il s'afficher en PDF dans Aumatly (PDF, ou fichier Google exporté en PDF) ? */
export function previewable(mimeType: string | null | undefined): boolean {
  return mimeType === 'application/pdf' || (typeof mimeType === 'string' && EXPORTABLE_MIMES.has(mimeType));
}

/** Page d'Aumatly qui ouvre ce fichier pour le modifier (documents et tableurs Google), sinon rien. */
export function editorHref(item: { mimeType: string | null; googleId: string }): string | null {
  if (item.mimeType === 'application/vnd.google-apps.document') return `/dashboard/fichiers/doc/${item.googleId}`;
  if (item.mimeType === 'application/vnd.google-apps.spreadsheet') return `/dashboard/fichiers/sheet/${item.googleId}`;
  return null;
}

/** Le fichier dans Google Drive (nouvel onglet). */
export function driveHref(item: { webViewLink: string | null; googleId: string }): string {
  return item.webViewLink ?? `https://drive.google.com/file/d/${item.googleId}/view`;
}
