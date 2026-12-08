import 'server-only';

import { googleAccessForTeam } from './connection';
import * as driveApi from './drive-api';

export * from './drive-api';

export type DriveLibraryItem = {
  id: string;
  name: string;
  mimeType?: string;
  url: string;
};

export async function googleDriveForTeam(teamId: number): Promise<DriveLibraryItem[]> {
  // Drive n'est pas encore un service OAuth distinct : on réutilise la connexion Docs
  // pour lister les fichiers accessibles, en attendant un scope Drive dédié.
  try {
    let access;
    try {
      access = await googleAccessForTeam(teamId, 'drive');
    } catch {
      access = await googleAccessForTeam(teamId, 'docs');
    }
    const root = await driveApi.ensureDriveFolder(access.accessToken, 'Aumatly');
    const files = await driveApi.listDriveFiles(access.accessToken, { folderId: root.id, pageSize: 50 });
    return files.map((file) => ({ id: file.id, name: file.name, mimeType: file.mimeType, url: driveApi.driveFileUrl(file) }));
  } catch {
    return [];
  }
}

export async function listDriveLibrary(teamId: number, folderId?: string) {
  const access = await googleAccessForTeam(teamId, 'drive').catch(() => googleAccessForTeam(teamId, 'docs'));
  return driveApi.listDriveFiles(access.accessToken, { folderId, pageSize: 100 });
}

export async function createDriveLibraryFolder(teamId: number, name: string, parentId?: string) {
  const access = await googleAccessForTeam(teamId, 'drive').catch(() => googleAccessForTeam(teamId, 'docs'));
  return driveApi.createDriveFolder(access.accessToken, name, parentId);
}

export async function createDriveLibraryFile(teamId: number, name: string, mimeType: string, parentId?: string) {
  const access = await googleAccessForTeam(teamId, 'drive').catch(() => googleAccessForTeam(teamId, 'docs'));
  return driveApi.createDriveFile(access.accessToken, name, mimeType, parentId);
}

export async function renameDriveLibraryFile(teamId: number, fileId: string, name: string) {
  const access = await googleAccessForTeam(teamId, 'drive').catch(() => googleAccessForTeam(teamId, 'docs'));
  return driveApi.renameDriveFile(access.accessToken, fileId, name);
}

export async function moveDriveLibraryFile(teamId: number, fileId: string, newParentId: string, oldParentId?: string) {
  const access = await googleAccessForTeam(teamId, 'drive').catch(() => googleAccessForTeam(teamId, 'docs'));
  return driveApi.moveDriveFile(access.accessToken, fileId, newParentId, oldParentId);
}

export async function ensureDriveLibraryFolder(teamId: number, name: string, parentId?: string) {
  const access = await googleAccessForTeam(teamId, 'drive').catch(() => googleAccessForTeam(teamId, 'docs'));
  return driveApi.ensureDriveFolder(access.accessToken, name, parentId);
}
export async function deleteDriveLibraryFile(teamId: number, fileId: string) {
  const access = await googleAccessForTeam(teamId, 'drive').catch(() => googleAccessForTeam(teamId, 'docs'));
  return driveApi.deleteDriveFile(access.accessToken, fileId);
}

/** Corbeille de Google Drive (récupérable 30 jours) : la suppression depuis Aumatly se rattrape. */
export async function trashDriveLibraryFile(teamId: number, fileId: string) {
  const access = await googleAccessForTeam(teamId, 'drive').catch(() => googleAccessForTeam(teamId, 'docs'));
  return driveApi.trashDriveFile(access.accessToken, fileId);
}


export type CoupleDriveFolder = {
  coupleName: string;
  folderName: string;
  folderId: string;
  subfolders: { name: string; id: string }[];
};

const COUPLE_SUBFOLDERS = ['01_Devis_Contrats', '02_Pieces_Jointes_Emails', '03_Livrables'];

function formatWeddingDateForFolder(value?: string | null) {
  if (!value) return '';
  try {
    return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`));
  } catch {
    return value;
  }
}

export async function ensureCoupleDriveFolder(teamId: number, lead: { id: number; coupleName: string; weddingDate?: string | null }) {
  const access = await googleAccessForTeam(teamId, 'drive').catch(() => googleAccessForTeam(teamId, 'docs'));
  const root = await driveApi.ensureDriveFolder(access.accessToken, 'Aumatly - Couples');
  const folderName = `${lead.coupleName} - ${formatWeddingDateForFolder(lead.weddingDate)}`.trim().replace(/\s+-\s+$/, '');
  const folder = await driveApi.ensureDriveFolder(access.accessToken, folderName, root.id);
  const subfolders = await Promise.all(COUPLE_SUBFOLDERS.map(async (name) => ({
    name,
    id: (await driveApi.ensureDriveFolder(access.accessToken, name, folder.id)).id,
  })));
  return { folderId: folder.id, folderName, coupleName: lead.coupleName, subfolders } satisfies CoupleDriveFolder;
}

export const createCoupleDriveFolder = ensureCoupleDriveFolder;
export const syncCoupleDriveFolders = ensureCoupleDriveFolder;
export const getCoupleDriveFolder = ensureCoupleDriveFolder;

export async function ensureDriveFoldersForLeads(teamId: number, leadsList: { id: number; coupleName: string; weddingDate?: string | null }[]) {
  const results: CoupleDriveFolder[] = [];
  for (const lead of leadsList) {
    try {
      results.push(await ensureCoupleDriveFolder(teamId, lead));
    } catch {
      // Drive non connecté : on ignore, la page affiche l'état de connexion.
    }
  }
  return results;
}

export async function indexEmailAttachmentToDrive() {
  return { ok: true };
}