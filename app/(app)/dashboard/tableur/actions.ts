'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { SHEET_SOURCES, type SheetSource } from '@/lib/db/schema';
import { GoogleConnectionError } from '@/lib/google/connection';
import { GoogleDriveError } from '@/lib/google/drive-api';
import { GoogleSheetsError } from '@/lib/google/spreadsheets';
import { SOURCE_LABELS } from '@/lib/sheets/sources';
import {
  TableError, acceptProposal, createTable, createTemplate, declineProposal, deleteTemplate, renameTable, trashTable, type Prefill, type SheetTemplate,
} from '@/lib/sheets/tables';
import { requireTeam } from '@/lib/team';

export type TableActionState = { error?: string; success?: string; openId?: string };
export type TemplateActionState = { error?: string; template?: SheetTemplate };

const href = (id: string) => `/dashboard/tableur?id=${encodeURIComponent(id)}`;

/** Message lisible : Google, ou une vérification d'Aumatly ; jamais le détail technique d'une autre erreur. */
function failure(error: unknown, fallback: string): string {
  if (error instanceof TableError || error instanceof GoogleConnectionError || error instanceof GoogleSheetsError || error instanceof GoogleDriveError) return error.message;
  console.error('Tableaux', error instanceof Error ? error.message : 'erreur inattendue');
  return fallback;
}

function prefillFrom(formData: FormData): Prefill {
  const kind = String(formData.get('prefill') ?? 'vide');
  const source = SHEET_SOURCES.find((value) => kind === `source:${value}`);
  if (source) return { kind: 'source', source, keepUpdated: formData.get('keepUpdated') === 'on' };
  const template = /^modele:(\d+)$/.exec(kind);
  if (template) return { kind: 'modele', templateId: Number(template[1]) };
  return { kind: 'vide' };
}

/** « + Nouveau tableau » : créé dans Google Drive (dossier « Aumatly »), puis ouvert aussitôt dans Aumatly. */
export async function createTableAction(_: TableActionState, formData: FormData): Promise<TableActionState> {
  const { team } = await requireTeam();
  let id: string;
  try {
    id = await createTable(team.id, { name: String(formData.get('name') ?? ''), prefill: prefillFrom(formData) });
  } catch (error) {
    return { error: failure(error, 'Google n’a pas créé le tableau. Réessayez dans un instant.') };
  }
  revalidatePath('/dashboard/tableur');
  redirect(href(id));
}

const SourceSchema = z.enum(SHEET_SOURCES);

/** « Voulez-vous créer le tableau … ? » → oui : créé, rempli et tenu à jour ; il rejoint la liste. */
export async function acceptProposalAction(source: SheetSource): Promise<TableActionState> {
  const { team, role } = await requireTeam();
  if (role !== 'owner') return { error: 'Seul le propriétaire de l’espace peut créer ce tableau.' };
  const parsed = SourceSchema.safeParse(source);
  if (!parsed.success) return { error: 'Proposition inconnue.' };
  try {
    const id = await acceptProposal(team.id, parsed.data);
    revalidatePath('/dashboard/tableur');
    return { success: `Tableau « ${SOURCE_LABELS[parsed.data].title} » créé : il se met à jour tout seul.`, openId: id };
  } catch (error) {
    return { error: failure(error, 'Google n’a pas créé le tableau. Réessayez dans un instant.') };
  }
}

/** « Non merci » : Aumatly ne repose plus la question. */
export async function declineProposalAction(source: SheetSource): Promise<TableActionState> {
  const { team, role } = await requireTeam();
  if (role !== 'owner') return { error: 'Seul le propriétaire de l’espace peut refuser cette proposition.' };
  const parsed = SourceSchema.safeParse(source);
  if (!parsed.success) return { error: 'Proposition inconnue.' };
  await declineProposal(team.id, parsed.data);
  revalidatePath('/dashboard/tableur');
  return { success: 'C’est noté : Aumatly ne le proposera plus.' };
}

export async function renameTableAction(_: TableActionState, formData: FormData): Promise<TableActionState> {
  const { team } = await requireTeam();
  try {
    await renameTable(team.id, String(formData.get('id') ?? ''), String(formData.get('name') ?? ''));
  } catch (error) {
    return { error: failure(error, 'Le tableau n’a pas pu être renommé. Réessayez dans un instant.') };
  }
  revalidatePath('/dashboard/tableur');
  return { success: 'Tableau renommé.' };
}

/** Supprimer : dans la corbeille du Drive (récupérable 30 jours), après confirmation. */
export async function trashTableAction(_: TableActionState, formData: FormData): Promise<TableActionState> {
  const { team, role } = await requireTeam();
  if (role !== 'owner') return { error: 'Seul le propriétaire de l’espace peut supprimer un tableau.' };
  try {
    await trashTable(team.id, String(formData.get('id') ?? ''));
  } catch (error) {
    return { error: failure(error, 'Le tableau n’a pas pu être supprimé. Réessayez dans un instant.') };
  }
  revalidatePath('/dashboard/tableur');
  return { success: 'Tableau placé dans la corbeille de votre Google Drive (récupérable pendant 30 jours).' };
}

/** Un modèle de préremplissage : un nom et ses colonnes, réutilisable pour chaque nouveau tableau. */
export async function createTemplateAction(_: TemplateActionState, formData: FormData): Promise<TemplateActionState> {
  const { team } = await requireTeam();
  try {
    const template = await createTemplate(team.id, { name: String(formData.get('name') ?? ''), columns: String(formData.get('columns') ?? '') });
    revalidatePath('/dashboard/tableur');
    return { template };
  } catch (error) {
    return { error: failure(error, 'Le modèle n’a pas pu être enregistré. Réessayez dans un instant.') };
  }
}

export async function deleteTemplateAction(templateId: number): Promise<{ ok: boolean }> {
  const { team } = await requireTeam();
  if (!Number.isInteger(templateId) || templateId <= 0) return { ok: false };
  await deleteTemplate(team.id, templateId);
  revalidatePath('/dashboard/tableur');
  return { ok: true };
}
