import 'server-only';

import { GoogleConnectionError, googleAccessForTeam } from '@/lib/google/connection';
import { driveRequest, GoogleDriveApiError } from '@/lib/google/drive-api';
import { getIndexedItem } from '@/lib/drive/index-service';
import { previewable } from '@/lib/drive/preview';

// Aperçus des fichiers Drive dans Aumatly : miniature (photo, PDF, document…) et lecture d'un PDF ou d'un fichier Google
// exporté en PDF. Le navigateur ne parle qu'à Aumatly : rien ne dépend d'une session Google ouverte dans le navigateur.

const THUMBNAIL_PX = { petite: 480, grande: 1600 } as const;
export type ThumbnailSize = keyof typeof THUMBNAIL_PX;
const MAX_THUMBNAIL_BYTES = 8 * 1024 * 1024;
export const MAX_PDF_BYTES = 25 * 1024 * 1024;

export type BinaryResult =
  | { ok: true; body: ArrayBuffer; contentType: string }
  | { ok: false; status: number; message: string };

/** Lien de miniature de Google à la taille voulue (« …=s220 » ou « …&sz=s220 »), refusé hors des domaines de Google. */
export function sizedThumbnailLink(link: string | undefined, px: number): string | null {
  if (!link) return null;
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  const host = url.hostname;
  if (url.protocol !== 'https:' || !(host.endsWith('.googleusercontent.com') || host.endsWith('.google.com'))) return null;
  if (url.searchParams.has('sz')) {
    url.searchParams.set('sz', `s${px}`);
    return url.toString();
  }
  return /=s\d+[^/=?]*$/.test(link) ? link.replace(/=s\d+[^/=?]*$/, `=s${px}`) : link;
}

async function fetchLimited(url: string, headers: Record<string, string>, maxBytes: number) {
  let response: Response;
  try {
    response = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
  } catch {
    return { ok: false as const, status: 504 };
  }
  if (!response.ok) return { ok: false as const, status: response.status, detail: await response.text().catch(() => '') };
  if (Number(response.headers.get('content-length') ?? 0) > maxBytes) return { ok: false as const, status: 413 };
  const body = await response.arrayBuffer();
  if (body.byteLength > maxBytes) return { ok: false as const, status: 413 };
  return { ok: true as const, body, contentType: (response.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase() };
}

async function accessToken(teamId: number): Promise<string | BinaryResult> {
  try {
    return (await googleAccessForTeam(teamId, 'drive')).accessToken;
  } catch (caught) {
    if (caught instanceof GoogleConnectionError) return { ok: false, status: 409, message: 'Reliez Google Drive pour voir ce fichier.' };
    throw caught;
  }
}

/** Miniature d'un fichier de l'index de ce compte (jamais d'un autre espace), en image (jamais en SVG). */
export async function driveThumbnail(teamId: number, googleId: string, size: ThumbnailSize): Promise<BinaryResult> {
  const item = await getIndexedItem(teamId, googleId);
  if (!item) return { ok: false, status: 404, message: 'Fichier introuvable dans votre Drive.' };
  if (!item.hasThumbnail) return { ok: false, status: 404, message: 'Pas de miniature pour ce fichier.' };
  const token = await accessToken(teamId);
  if (typeof token !== 'string') return token;
  let meta: { thumbnailLink?: string };
  try {
    meta = await driveRequest<{ thumbnailLink?: string }>(token, `files/${encodeURIComponent(googleId)}?fields=thumbnailLink&supportsAllDrives=true`);
  } catch (caught) {
    if (caught instanceof GoogleDriveApiError) return { ok: false, status: caught.status === 404 ? 404 : 502, message: 'Google Drive n’a pas donné de miniature.' };
    throw caught;
  }
  const link = sizedThumbnailLink(meta.thumbnailLink, THUMBNAIL_PX[size]);
  if (!link) return { ok: false, status: 404, message: 'Pas de miniature pour ce fichier.' };
  // Le lien est signé par Google ; certains demandent en plus le jeton du compte.
  let image = await fetchLimited(link, { authorization: `Bearer ${token}` }, MAX_THUMBNAIL_BYTES);
  if (!image.ok && (image.status === 401 || image.status === 403)) image = await fetchLimited(link, {}, MAX_THUMBNAIL_BYTES);
  if (!image.ok) return { ok: false, status: image.status === 413 ? 413 : 502, message: 'Miniature indisponible.' };
  if (!image.contentType.startsWith('image/') || image.contentType.includes('svg')) {
    return { ok: false, status: 415, message: 'Miniature dans un format inattendu.' };
  }
  return { ok: true, body: image.body, contentType: image.contentType };
}

/** PDF à afficher : le fichier lui-même (PDF), ou son export en PDF (document, tableur, présentation Google). */
export async function drivePreviewPdf(teamId: number, googleId: string): Promise<BinaryResult> {
  const item = await getIndexedItem(teamId, googleId);
  if (!item) return { ok: false, status: 404, message: 'Fichier introuvable dans votre Drive.' };
  if (!previewable(item.mimeType)) return { ok: false, status: 415, message: 'Aperçu indisponible pour ce type de fichier : ouvrez-le dans Drive.' };
  if (item.mimeType === 'application/pdf' && (item.size ?? 0) > MAX_PDF_BYTES) {
    return { ok: false, status: 413, message: 'PDF trop lourd pour l’aperçu (25 Mo au plus) : ouvrez-le dans Drive.' };
  }
  const token = await accessToken(teamId);
  if (typeof token !== 'string') return token;
  const id = encodeURIComponent(googleId);
  const url = item.mimeType === 'application/pdf'
    ? `https://www.googleapis.com/drive/v3/files/${id}?alt=media&supportsAllDrives=true`
    : `https://www.googleapis.com/drive/v3/files/${id}/export?mimeType=application%2Fpdf`;
  const pdf = await fetchLimited(url, { authorization: `Bearer ${token}` }, MAX_PDF_BYTES);
  if (!pdf.ok) {
    if (pdf.status === 413 || ('detail' in pdf && /exportSizeLimitExceeded/.test(pdf.detail ?? ''))) {
      return { ok: false, status: 413, message: 'Fichier trop volumineux pour l’aperçu : ouvrez-le dans Drive.' };
    }
    if (pdf.status === 404) return { ok: false, status: 404, message: 'Ce fichier n’existe plus dans votre Drive.' };
    if (pdf.status === 403) return { ok: false, status: 403, message: 'Google refuse l’aperçu de ce fichier (téléchargement désactivé par son propriétaire) : ouvrez-le dans Drive.' };
    return { ok: false, status: 502, message: 'Google Drive n’a pas envoyé le fichier : réessayez dans un instant.' };
  }
  if (!pdf.contentType.includes('pdf')) return { ok: false, status: 415, message: 'Aperçu indisponible pour ce fichier : ouvrez-le dans Drive.' };
  return { ok: true, body: pdf.body, contentType: 'application/pdf' };
}
