'use server';

import { revalidatePath } from 'next/cache';
import { requireTeam } from '@/lib/team';
import {
  createDriveLibraryFile,
  createDriveLibraryFolder,
  deleteDriveLibraryFile,
  listDriveLibrary,
  moveDriveLibraryFile,
  renameDriveLibraryFile,
} from '@/lib/google/drive';
import { googleDriveForTeam } from '@/lib/google/drive';
import {
  indexCreatedFile,
  removeIndexedFile,
  renameIndexedFile,
} from '@/lib/drive/index-service';

export type FileActionState = { error?: string; success?: string };

const GOOGLE_DOC_MIME = 'application/vnd.google-apps.document';
const GOOGLE_SHEET_MIME = 'application/vnd.google-apps.spreadsheet';

export async function listFichiersFolderAction(folderId?: string) {
  const { team } = await requireTeam();
  void team;
  return listDriveLibrary(team.id, folderId);
}

export async function createFichierFolderAction(_: FileActionState, formData: FormData): Promise<FileActionState> {
  const { team } = await requireTeam();
  const name = String(formData.get('name') ?? '').trim();
  const parentId = String(formData.get('parentId') ?? '').trim() || undefined;
  if (!name) return { error: 'Nom de dossier requis.' };
  try {
    const created = await createDriveLibraryFolder(team.id, name, parentId);
    if (created?.id) await indexCreatedFile(team.id, created as any, parentId);
    revalidatePath('/dashboard/fichiers');
    return { success: 'Dossier créé.' };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Création impossible.' };
  }
}

export async function createFichierDocumentAction(_: FileActionState, formData: FormData): Promise<FileActionState> {
  const { team } = await requireTeam();
  const name = String(formData.get('name') ?? 'Document sans titre').trim() || 'Document sans titre';
  const parentId = String(formData.get('parentId') ?? '').trim() || undefined;
  try {
    const created = await createDriveLibraryFile(team.id, name, GOOGLE_DOC_MIME, parentId);
    if (created?.id) await indexCreatedFile(team.id, created as any, parentId);
    revalidatePath('/dashboard/fichiers');
    return { success: 'Document créé.' };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Création impossible.' };
  }
}

export async function createFichierSheetAction(_: FileActionState, formData: FormData): Promise<FileActionState> {
  const { team } = await requireTeam();
  const name = String(formData.get('name') ?? 'Tableur sans titre').trim() || 'Tableur sans titre';
  const parentId = String(formData.get('parentId') ?? '').trim() || undefined;
  try {
    const created = await createDriveLibraryFile(team.id, name, GOOGLE_SHEET_MIME, parentId);
    if (created?.id) await indexCreatedFile(team.id, created as any, parentId);
    revalidatePath('/dashboard/fichiers');
    return { success: 'Tableur créé.' };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Création impossible.' };
  }
}

export async function renameFichierAction(_: FileActionState, formData: FormData): Promise<FileActionState> {
  const { team } = await requireTeam();
  const fileId = String(formData.get('fileId') ?? '').trim();
  const name = String(formData.get('name') ?? '').trim();
  if (!fileId || !name) return { error: 'Paramètres invalides.' };
  try {
    await renameDriveLibraryFile(team.id, fileId, name);
    await renameIndexedFile(team.id, fileId, name);
    revalidatePath('/dashboard/fichiers');
    return { success: 'Renommé.' };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Renommage impossible.' };
  }
}

export async function deleteFichierAction(_: FileActionState, formData: FormData): Promise<FileActionState> {
  const { team } = await requireTeam();
  const fileId = String(formData.get('fileId') ?? '').trim();
  if (!fileId) return { error: 'Paramètres invalides.' };
  try {
    await deleteDriveLibraryFile(team.id, fileId);
    await removeIndexedFile(team.id, fileId);
    revalidatePath('/dashboard/fichiers');
    return { success: 'Supprimé.' };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Suppression impossible.' };
  }
}
export async function organizeFichiersAction(_: FileActionState, formData?: FormData): Promise<FileActionState> {
  void formData;
  const { team } = await requireTeam();
  try {
    const { googleDriveForTeam, createDriveLibraryFolder, listDriveLibrary, moveDriveLibraryFile } = await import('@/lib/google/drive');
    await createDriveLibraryFolder(team.id, 'Documents');
    await createDriveLibraryFolder(team.id, 'Tableurs');
    await createDriveLibraryFolder(team.id, 'Autres');
    const driveFiles = await listDriveLibrary(team.id);
    for (const file of driveFiles) {
      if (file.mimeType?.includes('folder')) continue;
      const targetFolderName = file.mimeType?.includes('spreadsheet') ? 'Tableurs' : file.mimeType?.includes('document') ? 'Documents' : 'Autres';
      const folder = driveFiles.find((f) => f.name === targetFolderName && f.mimeType?.includes('folder'));
      let folderId = folder?.id;
      if (!folderId) {
        const created = await createDriveLibraryFolder(team.id, targetFolderName);
        folderId = created.id;
      }
      if (folderId && file.id !== folderId) {
        await moveDriveLibraryFile(team.id, file.id, folderId);
      }
    }
    void googleDriveForTeam;
    revalidatePath('/dashboard/fichiers');
    return { success: 'Fichiers rangés par IA.' };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Classement impossible.' };
  }
}

export async function saveFichierDocumentAction(documentId: string, content: string) {
  const { team } = await requireTeam();
  try {
    const { saveGoogleDocumentById } = await import('@/lib/google/documents');
    await saveGoogleDocumentById(team.id, documentId, content);
    revalidatePath(`/dashboard/fichiers/doc/${documentId}`);
    return { success: 'Document enregistré.' };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Enregistrement impossible.' };
  }
}
