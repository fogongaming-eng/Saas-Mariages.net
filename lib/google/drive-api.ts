import 'server-only';

export class GoogleDriveError extends Error {
  constructor(message: string) { super(message); }
}

export class GoogleDriveApiError extends GoogleDriveError {
  constructor(message: string, public readonly status?: number) { super(message); }
}

export type DriveFile = {
  id: string;
  name: string;
  mimeType?: string;
  webViewLink?: string;
  webContentLink?: string;
  parents?: string[];
  createdTime?: string;
  modifiedTime?: string;
  size?: string;
  url?: string;
};

export async function driveRequest<T>(
  accessToken: string,
  path: string,
  init?: RequestInit,
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  const url = path.startsWith('http') ? path : `https://www.googleapis.com/drive/v3/${path}`;
  let response: Response;
  try {
    response = await fetchImpl(url, {
      ...init,
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json', ...(init?.headers ?? {}) },
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new GoogleDriveApiError('Google Drive est injoignable.');
  }
  if (!response.ok) { let detail = ""; try { detail = " " + (await response.text()).slice(0, 400); } catch {} throw new GoogleDriveApiError("Google Drive a r\u00e9pondu " + response.status + "." + detail, response.status); }
  if (response.status === 204) return undefined as T;
  return await response.json() as T;
}

export async function listDriveFiles(
  accessToken: string,
  options: { folderId?: string; query?: string; pageSize?: number; fetchImpl?: typeof fetch } = {},
): Promise<DriveFile[]> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const params = new URLSearchParams();
  params.set('fields', 'files(id,name,mimeType,webViewLink,webContentLink,parents,createdTime,modifiedTime,size)');
  params.set('pageSize', String(options.pageSize ?? 100));
  const filters: string[] = ['trashed = false'];
  if (options.folderId) filters.push(`'${options.folderId}' in parents`);
  if (options.query) filters.push(`name contains '${options.query.replace(/'/g, "\\'")}'`);
  params.set('q', filters.join(' and '));
  const result = await driveRequest<{ files?: DriveFile[] }>(accessToken, `files?${params.toString()}`, undefined, fetchImpl);
  return result.files ?? [];
}

export async function listDriveFolders(
  accessToken: string,
  parentId?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<DriveFile[]> {
  const params = new URLSearchParams();
  params.set('fields', 'files(id,name,mimeType,webViewLink,parents,createdTime,modifiedTime)');
  params.set('pageSize', '100');
  const filters = ["mimeType = 'application/vnd.google-apps.folder'", 'trashed = false'];
  if (parentId) filters.push(`'${parentId}' in parents`);
  params.set('q', filters.join(' and '));
  const result = await driveRequest<{ files?: DriveFile[] }>(accessToken, `files?${params.toString()}`, undefined, fetchImpl);
  return result.files ?? [];
}

export async function createDriveFolder(
  accessToken: string,
  name: string,
  parentId?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<DriveFile> {
  const body: Record<string, unknown> = { name, mimeType: 'application/vnd.google-apps.folder' };
  if (parentId) body.parents = [parentId];
  return driveRequest<DriveFile>(accessToken, 'files', {
    method: 'POST',
    body: JSON.stringify(body),
  }, fetchImpl);
}

export async function ensureDriveFolder(
  accessToken: string,
  name: string,
  parentId?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<DriveFile> {
  const existing = (await listDriveFolders(accessToken, parentId, fetchImpl)).find((folder) => folder.name === name);
  if (existing) return existing;
  return createDriveFolder(accessToken, name, parentId, fetchImpl);
}

export async function getOrCreateFolder(
  accessToken: string,
  name: string,
  parentId?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<DriveFile> {
  return ensureDriveFolder(accessToken, name, parentId, fetchImpl);
}

export function driveFileUrl(file: Pick<DriveFile, 'id' | 'webViewLink'>): string {
  return file.webViewLink ?? `https://drive.google.com/file/d/${file.id}/view`;
}

export async function createDriveFile(
  accessToken: string,
  name: string,
  mimeType: string,
  parentId?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<DriveFile> {
  const body: Record<string, unknown> = { name, mimeType };
  if (parentId) body.parents = [parentId];
  return driveRequest<DriveFile>(accessToken, 'files', { method: 'POST', body: JSON.stringify(body) }, fetchImpl);
}

export async function renameDriveFile(
  accessToken: string,
  fileId: string,
  name: string,
  fetchImpl: typeof fetch = fetch,
): Promise<DriveFile> {
  return driveRequest<DriveFile>(accessToken, `files/${encodeURIComponent(fileId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ name }),
  }, fetchImpl);
}

export async function moveDriveFile(
  accessToken: string,
  fileId: string,
  newParentId: string,
  oldParentId?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<DriveFile> {
  const params = new URLSearchParams({ addParents: newParentId });
  if (oldParentId) params.set('removeParents', oldParentId);
  return driveRequest<DriveFile>(accessToken, `files/${encodeURIComponent(fileId)}?${params.toString()}`, {
    method: 'PATCH',
    body: JSON.stringify({}),
  }, fetchImpl);
}

export async function deleteDriveFile(
  accessToken: string,
  fileId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  await driveRequest<void>(accessToken, `files/${encodeURIComponent(fileId)}`, { method: 'DELETE' }, fetchImpl);
}

/** Met le fichier dans la corbeille de Google Drive (récupérable pendant 30 jours), au lieu de l'effacer. */
export async function trashDriveFile(
  accessToken: string,
  fileId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  await driveRequest<void>(accessToken, `files/${encodeURIComponent(fileId)}?supportsAllDrives=true`, {
    method: 'PATCH',
    body: JSON.stringify({ trashed: true }),
  }, fetchImpl);
}

/** Envoie un fichier dans Google Drive (envoi en une fois, quelques mégaoctets au plus). */
export async function uploadDriveFile(
  accessToken: string,
  file: { name: string; mimeType: string; data: ArrayBuffer; parentId?: string },
  fetchImpl: typeof fetch = fetch,
): Promise<DriveFile> {
  const boundary = `aumatly-${crypto.randomUUID()}`;
  const metadata = JSON.stringify({ name: file.name, mimeType: file.mimeType, ...(file.parentId ? { parents: [file.parentId] } : {}) });
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`,
    `--${boundary}\r\nContent-Type: ${file.mimeType}\r\n\r\n`,
    file.data,
    `\r\n--${boundary}--`,
  ]);
  let response: Response;
  try {
    response = await fetchImpl('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,mimeType,webViewLink', {
      method: 'POST',
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': `multipart/related; boundary=${boundary}` },
      body,
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new GoogleDriveApiError('Google Drive est injoignable.');
  }
  if (!response.ok) throw new GoogleDriveApiError(`Google Drive a répondu ${response.status}.`, response.status);
  return await response.json() as DriveFile;
}
