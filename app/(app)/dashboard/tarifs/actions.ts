'use server';

import { revalidatePath } from 'next/cache';
import type { PriceAttachment } from '@/lib/db/schema';
import { indexCreatedFile } from '@/lib/drive/index-service';
import { GoogleConnectionError, googleAccessForTeam } from '@/lib/google/connection';
import { GoogleDriveError, driveFileUrl, ensureDriveFolder, uploadDriveFile } from '@/lib/google/drive-api';
import { GoogleSheetsError } from '@/lib/google/spreadsheets';
import { PrestationError, duplicatePrestation, removePrestation, savePrestation } from '@/lib/prestations/service';
import { requireTeam } from '@/lib/team';

export type PrestationActionState = { error?: string; success?: string; id?: number; at?: number };

const OWNER_ONLY = 'Seul le propriétaire de l’espace peut modifier la bibliothèque de prestations.';

function failure(error: unknown, fallback: string): string {
  if (error instanceof PrestationError || error instanceof GoogleConnectionError || error instanceof GoogleSheetsError || error instanceof GoogleDriveError) return error.message;
  console.error('Prestations', error instanceof Error ? error.message : 'erreur inattendue');
  return fallback;
}

function list(formData: FormData, name: string): unknown[] {
  try {
    const parsed = JSON.parse(String(formData.get(name) ?? '[]'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const refresh = () => {
  revalidatePath('/dashboard/tarifs');
  revalidatePath('/dashboard/tableur');
};

/** « + Nouvelle prestation » et « Modifier » : toute la fiche, validée avant l'enregistrement. */
export async function savePrestationAction(_: PrestationActionState, formData: FormData): Promise<PrestationActionState> {
  const { team, role } = await requireTeam();
  if (role !== 'owner') return { error: OWNER_ONLY };
  const rawId = Number(formData.get('id'));
  const id = Number.isInteger(rawId) && rawId > 0 ? rawId : undefined;
  try {
    const saved = await savePrestation(team.id, {
      name: String(formData.get('name') ?? ''),
      category: String(formData.get('category') ?? ''),
      description: String(formData.get('description') ?? ''),
      price: String(formData.get('price') ?? ''),
      unit: String(formData.get('unit') ?? ''),
      vatRate: String(formData.get('vatRate') ?? ''),
      durationHours: String(formData.get('durationHours') ?? ''),
      durationMinutes: String(formData.get('durationMinutes') ?? ''),
      defaultQuantity: String(formData.get('defaultQuantity') ?? ''),
      variants: list(formData, 'variants') as never,
      options: list(formData, 'options') as never,
      conditions: String(formData.get('conditions') ?? ''),
      attachments: list(formData, 'attachments') as never,
    }, id);
    refresh();
    return { success: id ? 'Prestation enregistrée.' : 'Prestation ajoutée à la bibliothèque.', id: saved, at: Date.now() };
  } catch (error) {
    return { error: failure(error, 'La prestation n’a pas pu être enregistrée. Réessayez dans un instant.') };
  }
}

export async function duplicatePrestationAction(id: number): Promise<PrestationActionState> {
  const { team, role } = await requireTeam();
  if (role !== 'owner') return { error: OWNER_ONLY };
  try {
    const copy = await duplicatePrestation(team.id, id);
    refresh();
    return { success: 'Copie créée : ajustez-la puis enregistrez.', id: copy, at: Date.now() };
  } catch (error) {
    return { error: failure(error, 'La prestation n’a pas pu être dupliquée. Réessayez dans un instant.') };
  }
}

/** Retirer, après confirmation : les devis déjà faits gardent la prestation telle qu'elle était. */
export async function removePrestationAction(_: PrestationActionState, formData: FormData): Promise<PrestationActionState> {
  const { team, role } = await requireTeam();
  if (role !== 'owner') return { error: OWNER_ONLY };
  const id = Number(formData.get('id'));
  if (!Number.isInteger(id) || id <= 0) return { error: 'Prestation introuvable.' };
  try {
    await removePrestation(team.id, id);
    refresh();
    return { success: 'Prestation retirée de la bibliothèque.', at: Date.now() };
  } catch (error) {
    return { error: failure(error, 'La prestation n’a pas pu être retirée. Réessayez dans un instant.') };
  }
}

const MAX_UPLOAD = 7 * 1024 * 1024;
const ALLOWED = /^(image\/(png|jpe?g|webp|gif|heic|heif)|application\/pdf|application\/vnd\.openxmlformats-officedocument\.[a-z.]+|application\/msword|application\/vnd\.ms-excel|text\/plain)$/;

/** Une image ou un document de la prestation : envoyé dans le Drive (dossier « Aumatly › Prestations »), puis joint. */
export async function uploadPrestationFileAction(formData: FormData): Promise<{ error?: string; attachment?: PriceAttachment }> {
  const { team, role } = await requireTeam();
  if (role !== 'owner') return { error: OWNER_ONLY };
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) return { error: 'Choisissez un fichier.' };
  if (file.size > MAX_UPLOAD) return { error: 'Fichier trop lourd (7 Mo au plus).' };
  const mimeType = file.type || 'application/octet-stream';
  if (!ALLOWED.test(mimeType)) return { error: 'Formats acceptés : images (JPG, PNG, WebP…), PDF, Word, Excel ou texte.' };
  try {
    const { accessToken } = await googleAccessForTeam(team.id, 'drive');
    const root = await ensureDriveFolder(accessToken, 'Aumatly');
    const folder = await ensureDriveFolder(accessToken, 'Prestations', root.id);
    const name = file.name.slice(0, 160) || 'Fichier';
    const created = await uploadDriveFile(accessToken, { name, mimeType, data: await file.arrayBuffer(), parentId: folder.id });
    await indexCreatedFile(team.id, { id: created.id, name: created.name ?? name, mimeType, parents: [folder.id], modifiedTime: new Date().toISOString() }, folder.id).catch(() => undefined);
    return { attachment: { name: created.name ?? name, url: driveFileUrl(created), driveFileId: created.id, mimeType } };
  } catch (error) {
    return { error: failure(error, 'Le fichier n’a pas pu être envoyé dans Google Drive. Réessayez dans un instant.') };
  }
}
