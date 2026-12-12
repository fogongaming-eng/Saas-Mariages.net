import 'server-only';

import { createHash } from 'node:crypto';
import { and, asc, count, desc, eq, isNotNull, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import {
  SHEET_SOURCES, driveItems, leads, managedSpreadsheets, priceItems, quotes, sheetTemplates, teamMembers, users, workTasks, type SheetSource,
} from '@/lib/db/schema';
import { getIndexStatus, removeIndexedFile, renameIndexedFile } from '@/lib/drive/index-service';
import { GoogleConnectionError, googleAccessForDestination, googleDestinationsForTeam } from '@/lib/google/connection';
import { GoogleDriveApiError, driveRequest, renameDriveFile } from '@/lib/google/drive-api';
import { googleSheetsForTeam } from '@/lib/google/sheets';
import { SPREADSHEET_MIME, createSpreadsheet, listSpreadsheets } from '@/lib/google/spreadsheet-list';
import { GoogleSheetsError, sheetsRequest } from '@/lib/google/spreadsheets';
import {
  SOURCE_COLUMNS, SOURCE_LABELS, clientRows, parseColumns, priceRows, quoteRows, tableRequests, taskRows,
} from '@/lib/sheets/sources';

export class TableError extends Error {}

/** Un nouveau tableau : vide par défaut ; sinon les données d'Aumatly (tenues à jour si demandé), ou les colonnes d'un modèle. */
export type Prefill = { kind: 'vide' } | { kind: 'source'; source: SheetSource; keepUpdated: boolean } | { kind: 'modele'; templateId: number };

export type TableEntry = {
  id: string;
  name: string;
  modifiedAt: string | null;
  owner: string | null;
  lastEditor: string | null;
  /** Le tableur Aumatly d'origine (onglets Demandes, E-mails, Tarifs, Devis remplis automatiquement). */
  aumatly: boolean;
  /** Tableau tenu à jour par Aumatly : la source, la dernière mise à jour, la dernière erreur. */
  managed: { source: SheetSource; syncedAt: string | null; error: string | null } | null;
};
export type TableList = { linked: boolean; tables: TableEntry[]; notice: string | null };
export type TableProposal = { source: SheetSource; title: string; count: number; countLabel: string; description: string };

/** Avertissement de Google Sheets avant de modifier l'onglet tenu par Aumatly. */
export const MANAGED_WARNING = 'Tenu à jour par Aumatly : vos modifications dans cet onglet seraient remplacées à la prochaine mise à jour. Ajoutez vos propres onglets à côté.';
const SYNC_EVERY_MS = 2 * 60_000;
const AFTER_ERROR_MS = 10 * 60_000;
const lastSync = new Map<number, { at: number; failed: boolean }>();
const creating = new Map<string, Promise<string>>();
const SPREADSHEET_ID = /^[A-Za-z0-9_-]{10,200}$/;

const baseUrl = () => (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const hashOf = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 32);

/** Le compte Google qui ouvre les tableaux dans Aumatly (celui du tableur Aumatly, sinon le premier relié avec Sheets). */
async function sheetsAccount(teamId: number) {
  const rows = await googleDestinationsForTeam(teamId, 'sheets');
  const destination = rows.find((row) => row.config.spreadsheetId) ?? rows[0];
  if (!destination) throw new GoogleConnectionError('Connectez Google pour créer et ouvrir vos tableaux dans Aumatly.');
  return destination;
}

async function accessToken(teamId: number, service: 'sheets' | 'drive') {
  const destination = await sheetsAccount(teamId);
  return (await googleAccessForDestination(teamId, destination.id, service)).accessToken;
}

/** Les lignes d'une source, lues dans la base de cet espace (jamais d'un autre). */
export async function sourceRows(teamId: number, source: SheetSource) {
  if (source === 'clients') {
    const rows = await db.select({
      id: leads.id, name: leads.coupleName, eventDate: leads.weddingDate, location: leads.location, guests: leads.guests, budget: leads.budget,
      status: leads.status, email: leads.email, phone: leads.phone, lastContact: leads.lastContactAt,
    }).from(leads).where(eq(leads.teamId, teamId)).orderBy(asc(leads.weddingDate), asc(leads.id)).limit(5000);
    return clientRows(rows, baseUrl());
  }
  if (source === 'devis') {
    const rows = await db.select({ id: quotes.id, leadId: quotes.leadId, client: leads.coupleName, status: quotes.status, totalCents: quotes.totalCents, createdAt: quotes.createdAt, validUntil: quotes.validUntil })
      .from(quotes).leftJoin(leads, and(eq(leads.id, quotes.leadId), eq(leads.teamId, teamId)))
      .where(eq(quotes.teamId, teamId)).orderBy(desc(quotes.createdAt), desc(quotes.id)).limit(5000);
    return quoteRows(rows, baseUrl());
  }
  if (source === 'prestations') {
    const rows = await db.select({
      name: priceItems.name, category: priceItems.category, priceCents: priceItems.priceCents, unit: priceItems.unit, vatRate: priceItems.vatRate,
      durationMinutes: priceItems.durationMinutes, description: priceItems.description, variants: priceItems.variants, options: priceItems.options,
      conditions: priceItems.conditions,
    }).from(priceItems).where(and(eq(priceItems.teamId, teamId), eq(priceItems.active, true))).orderBy(asc(priceItems.category), asc(priceItems.name)).limit(5000);
    return priceRows(rows);
  }
  const people = new Map((await db.select({ id: users.id, name: users.name, email: users.email }).from(teamMembers)
    .innerJoin(users, eq(users.id, teamMembers.userId)).where(eq(teamMembers.teamId, teamId)))
    .map((row) => [row.id, row.name || row.email]));
  const rows = await db.select({
    title: workTasks.title, assigneeId: workTasks.assigneeId, client: leads.coupleName, start: workTasks.scheduledStart, end: workTasks.scheduledEnd,
    minutes: workTasks.durationMinutes, status: workTasks.status, deadline: workTasks.deadlineAt,
  }).from(workTasks).leftJoin(leads, and(eq(leads.id, workTasks.leadId), eq(leads.teamId, teamId)))
    .where(and(eq(workTasks.teamId, teamId), isNull(workTasks.deletedAt))).orderBy(asc(workTasks.scheduledStart), asc(workTasks.id)).limit(5000);
  return taskRows(rows.map((row) => ({ ...row, assignee: row.assigneeId ? people.get(row.assigneeId) ?? null : null })));
}

type SheetMeta = { sheets?: { properties?: { sheetId: number; title: string; index?: number; gridProperties?: { columnCount?: number } }; protectedRanges?: { description?: string }[] }[] };
type TableInput = Parameters<typeof tableRequests>[0];

/**
 * Écrit un tableau dans l'onglet voulu (celui tenu par Aumatly, sinon le premier ; recréé en tête s'il a été supprimé),
 * en une seule mise à jour Google Sheets. Renvoie l'onglet écrit.
 */
async function writeTable(token: string, spreadsheetId: string, input: {
  sheetId?: number | null; columns: TableInput['columns']; rows: TableInput['rows']; tab?: string; fresh: boolean; warning: boolean;
  minRows?: number; minColumns?: number;
}): Promise<number> {
  const id = encodeURIComponent(spreadsheetId);
  const meta = await sheetsRequest<SheetMeta>(token, `${id}?fields=${encodeURIComponent('sheets(properties(sheetId,title,index,gridProperties.columnCount),protectedRanges(description))')}`);
  const tabs = (meta.sheets ?? []).flatMap((sheet) => (sheet.properties ? [{ ...sheet, properties: sheet.properties }] : []));
  const target = input.sheetId == null ? tabs[0] : tabs.find((sheet) => sheet.properties.sheetId === input.sheetId);
  const requests: Record<string, unknown>[] = [];
  let sheetId: number;
  if (target) {
    sheetId = target.properties.sheetId;
  } else {
    // L'onglet tenu par Aumatly a été supprimé dans Google Sheets : il est recréé en tête, sous un nom libre.
    const used = new Set(tabs.map((sheet) => sheet.properties.sheetId));
    do sheetId = 300_000 + Math.floor(Math.random() * 1_800_000_000); while (used.has(sheetId));
    const titles = new Set(tabs.map((sheet) => sheet.properties.title));
    const base = input.tab ?? 'Aumatly';
    let title = base;
    for (let n = 2; titles.has(title); n++) title = `${base} ${n}`;
    requests.push({ addSheet: { properties: { sheetId, title, index: 0 } } });
  }
  const current = target && !input.fresh ? target.properties.gridProperties?.columnCount ?? 0 : 0;
  const protectedAlready = (target?.protectedRanges ?? []).some((range) => range.description === MANAGED_WARNING);
  requests.push(...tableRequests({
    sheetId, columns: input.columns, rows: input.rows, fresh: input.fresh || !target,
    title: input.fresh && target && input.tab ? input.tab : undefined,
    warning: input.warning && !protectedAlready ? MANAGED_WARNING : null,
    minRows: input.minRows, minColumns: Math.max(input.minColumns ?? 0, current),
  }));
  await sheetsRequest(token, `${id}:batchUpdate`, { method: 'POST', body: JSON.stringify({ requests }) });
  return sheetId;
}

const NameSchema = z.string().trim().min(1, 'Donnez un nom au tableau.').max(200, 'Nom trop long (200 caractères au plus).');
const PrefillSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('vide') }),
  z.object({ kind: z.literal('source'), source: z.enum(SHEET_SOURCES), keepUpdated: z.boolean() }),
  z.object({ kind: z.literal('modele'), templateId: z.number().int().positive() }),
]);

/**
 * « + Nouveau tableau » : un tableau Google rangé dans le dossier « Aumatly » du Drive, vide par défaut, ou prérempli
 * (données d'Aumatly, colonnes d'un modèle). Renvoie son identifiant.
 */
export async function createTable(teamId: number, input: { name: string; prefill: Prefill }): Promise<string> {
  const name = NameSchema.safeParse(input.name);
  if (!name.success) throw new TableError(name.error.issues[0]?.message ?? 'Nom invalide.');
  const prefill = PrefillSchema.safeParse(input.prefill);
  if (!prefill.success) throw new TableError('Choisissez comment préremplir le tableau.');
  const choice = prefill.data;
  if (choice.kind === 'vide') return createSpreadsheet(teamId, name.data);

  if (choice.kind === 'modele') {
    const [template] = await db.select().from(sheetTemplates).where(and(eq(sheetTemplates.teamId, teamId), eq(sheetTemplates.id, choice.templateId))).limit(1);
    if (!template) throw new TableError('Ce modèle n’existe plus.');
    const id = await createSpreadsheet(teamId, name.data);
    await writeTable(await accessToken(teamId, 'sheets'), id, {
      columns: template.columns.map((header) => ({ header, width: 160 })), rows: [], fresh: true, warning: false, minRows: 100, minColumns: 26,
    });
    return id;
  }

  const rows = await sourceRows(teamId, choice.source);
  const id = await createSpreadsheet(teamId, name.data);
  const sheetId = await writeTable(await accessToken(teamId, 'sheets'), id, {
    columns: SOURCE_COLUMNS[choice.source], rows, tab: SOURCE_LABELS[choice.source].tab, fresh: true, warning: choice.keepUpdated,
    minColumns: SOURCE_COLUMNS[choice.source].length,
  });
  if (choice.keepUpdated) {
    await db.insert(managedSpreadsheets).values({
      teamId, source: choice.source, status: 'actif', spreadsheetId: id, sheetId, title: name.data, contentHash: hashOf(rows), lastSyncedAt: new Date(),
    }).onConflictDoNothing();
  }
  return id;
}

/** « Voulez-vous créer le tableau … ? » → « Créer le tableau » : tenu à jour ensuite. Un double clic n'en crée qu'un. */
export function acceptProposal(teamId: number, source: SheetSource): Promise<string> {
  const key = `${teamId}:${source}`;
  const running = creating.get(key);
  if (running) return running;
  const task = createTable(teamId, { name: SOURCE_LABELS[source].title, prefill: { kind: 'source', source, keepUpdated: true } })
    .finally(() => { creating.delete(key); });
  creating.set(key, task);
  return task;
}

/** « Non merci » : la proposition ne revient pas. */
export async function declineProposal(teamId: number, source: SheetSource) {
  await db.insert(managedSpreadsheets).values({ teamId, source, status: 'refuse' }).onConflictDoNothing();
}

/** Nombre d'éléments de chaque source dans cet espace (clients non perdus, devis, prestations actives, tâches). */
export async function sourceCounts(teamId: number): Promise<Record<SheetSource, number>> {
  const [[clients], [devis], [prestations], [taches]] = await Promise.all([
    db.select({ n: count() }).from(leads).where(and(eq(leads.teamId, teamId), ne(leads.status, 'perdu'))),
    db.select({ n: count() }).from(quotes).where(eq(quotes.teamId, teamId)),
    db.select({ n: count() }).from(priceItems).where(and(eq(priceItems.teamId, teamId), eq(priceItems.active, true))),
    db.select({ n: count() }).from(workTasks).where(and(eq(workTasks.teamId, teamId), isNull(workTasks.deletedAt))),
  ]);
  return { clients: Number(clients?.n ?? 0), devis: Number(devis?.n ?? 0), prestations: Number(prestations?.n ?? 0), taches: Number(taches?.n ?? 0) };
}

/** Les données d'Aumatly proposées au préremplissage d'un nouveau tableau, avec leur nombre. */
export async function prefillSources(teamId: number, counts?: Record<SheetSource, number>) {
  const known = counts ?? await sourceCounts(teamId);
  return SHEET_SOURCES.map((source) => {
    const { title, tab, one, many, none, description } = SOURCE_LABELS[source];
    return { source, title, tab, one, many, none, description, count: known[source] };
  });
}

/**
 * Ce qu'Aumatly propose de créer : une source qui a assez de données, sans tableau tenu à jour ni refus. Rien n'est créé
 * sans la validation du prestataire.
 */
export async function tableProposals(teamId: number, counts?: Record<SheetSource, number>): Promise<TableProposal[]> {
  const known = new Set((await db.select({ source: managedSpreadsheets.source }).from(managedSpreadsheets).where(eq(managedSpreadsheets.teamId, teamId))).map((row) => row.source));
  const missing = SHEET_SOURCES.filter((source) => !known.has(source));
  if (!missing.length) return [];
  const numbers = counts ?? await sourceCounts(teamId);
  return missing.filter((source) => numbers[source] >= SOURCE_LABELS[source].threshold)
    .map((source) => {
      const label = SOURCE_LABELS[source];
      return { source, title: label.title, count: numbers[source], countLabel: `${numbers[source]} ${numbers[source] > 1 ? label.many : label.one}`, description: label.description };
    });
}

/** Renommer un tableau (dans Google Drive, et partout dans Aumatly). */
export async function renameTable(teamId: number, spreadsheetId: string, name: string) {
  if (!SPREADSHEET_ID.test(spreadsheetId)) throw new TableError('Tableau introuvable.');
  const parsed = NameSchema.safeParse(name);
  if (!parsed.success) throw new TableError(parsed.error.issues[0]?.message ?? 'Nom invalide.');
  await renameDriveFile(await accessToken(teamId, 'drive'), spreadsheetId, parsed.data);
  await renameIndexedFile(teamId, spreadsheetId, parsed.data);
  await db.update(managedSpreadsheets).set({ title: parsed.data }).where(and(eq(managedSpreadsheets.teamId, teamId), eq(managedSpreadsheets.spreadsheetId, spreadsheetId)));
}

/**
 * Supprimer un tableau : il part dans la corbeille du Drive (récupérable 30 jours), quitte la liste et n'est plus tenu à
 * jour ; Aumatly ne repropose pas de le recréer.
 */
export async function trashTable(teamId: number, spreadsheetId: string) {
  if (!SPREADSHEET_ID.test(spreadsheetId)) throw new TableError('Tableau introuvable.');
  if ((await googleSheetsForTeam(teamId)).some((sheet) => sheet.spreadsheetId === spreadsheetId)) {
    throw new TableError('Le tableur Aumatly porte vos tarifs et vos devis : il ne se supprime pas d’ici.');
  }
  await driveRequest(await accessToken(teamId, 'drive'), `files/${encodeURIComponent(spreadsheetId)}?supportsAllDrives=true`, { method: 'PATCH', body: JSON.stringify({ trashed: true }) });
  await removeIndexedFile(teamId, spreadsheetId);
  const removed = await db.delete(managedSpreadsheets).where(and(eq(managedSpreadsheets.teamId, teamId), eq(managedSpreadsheets.spreadsheetId, spreadsheetId)))
    .returning({ source: managedSpreadsheets.source });
  for (const row of removed) await declineProposal(teamId, row.source);
}

/** Onglets tenus par Aumatly dans ce tableau (lecture seule dans l'éditeur). */
export async function managedTableSheetIds(teamId: number, spreadsheetId: string): Promise<number[]> {
  const rows = await db.select({ sheetId: managedSpreadsheets.sheetId }).from(managedSpreadsheets)
    .where(and(eq(managedSpreadsheets.teamId, teamId), eq(managedSpreadsheets.spreadsheetId, spreadsheetId), eq(managedSpreadsheets.status, 'actif')));
  return rows.flatMap((row) => (row.sheetId == null ? [] : [row.sheetId]));
}

/**
 * Les tableaux du compte relié, comme des fichiers : lus dans l'index du Drive (instantané, tenu à jour en arrière-plan),
 * ou directement dans Google Drive tant que l'index n'a jamais été lu. Les tableaux d'Aumatly sont signalés.
 */
export async function listTables(teamId: number): Promise<TableList> {
  const destinations = await googleDestinationsForTeam(teamId, 'sheets');
  if (!destinations.length) return { linked: false, tables: [], notice: null };
  const [status, aumatlySheets, managedRows] = await Promise.all([
    getIndexStatus(teamId),
    googleSheetsForTeam(teamId),
    db.select().from(managedSpreadsheets).where(and(eq(managedSpreadsheets.teamId, teamId), eq(managedSpreadsheets.status, 'actif'), isNotNull(managedSpreadsheets.spreadsheetId))),
  ]);
  let files: Omit<TableEntry, 'aumatly' | 'managed'>[];
  let notice: string | null = null;
  if (status.lastSyncAt) {
    const rows = await db.select({
      googleId: driveItems.googleId, name: driveItems.name, modifiedAt: driveItems.modifiedAt, ownedByMe: driveItems.ownedByMe,
      ownerName: driveItems.ownerName, modifiedBy: driveItems.modifiedBy,
    })
      .from(driveItems).where(and(eq(driveItems.teamId, teamId), eq(driveItems.trashed, false), eq(driveItems.mimeType, SPREADSHEET_MIME)))
      .orderBy(desc(driveItems.modifiedAt)).limit(500);
    files = rows.filter((row) => SPREADSHEET_ID.test(row.googleId)).map((row) => ({
      id: row.googleId, name: row.name || 'Tableau sans titre', modifiedAt: row.modifiedAt?.toISOString() ?? null,
      owner: row.ownedByMe === false ? row.ownerName ?? 'un autre compte' : null, lastEditor: row.modifiedBy ?? null,
    }));
  } else {
    const live = await listSpreadsheets(teamId);
    notice = live.notice;
    files = live.items.map((item) => ({ id: item.id, name: item.name, modifiedAt: item.modifiedAt, owner: item.owner, lastEditor: item.lastEditor }));
  }
  const aumatlyIds = new Set(aumatlySheets.map((sheet) => sheet.spreadsheetId));
  const managedBy = new Map(managedRows.map((row) => [row.spreadsheetId!, row]));
  const known = new Set(files.map((file) => file.id));
  // Un tableau d'Aumatly pas encore vu par l'index (créé à l'instant) figure quand même dans la liste.
  for (const row of managedRows) {
    if (!known.has(row.spreadsheetId!)) files.unshift({ id: row.spreadsheetId!, name: row.title ?? SOURCE_LABELS[row.source].title, modifiedAt: (row.lastSyncedAt ?? row.createdAt).toISOString(), owner: null, lastEditor: null });
  }
  const tables = files.map((file) => {
    const managed = managedBy.get(file.id);
    return {
      ...file,
      aumatly: aumatlyIds.has(file.id),
      managed: managed ? { source: managed.source, syncedAt: managed.lastSyncedAt?.toISOString() ?? null, error: managed.lastError } : null,
    } satisfies TableEntry;
  });
  return { linked: true, tables, notice };
}

/** Réécrit les tableaux tenus à jour dont les données ont changé (une écriture par tableau, seulement si besoin). */
export async function syncManagedTables(teamId: number, options: { force?: boolean } = {}): Promise<{ written: number; errors: number }> {
  const rows = await db.select().from(managedSpreadsheets)
    .where(and(eq(managedSpreadsheets.teamId, teamId), eq(managedSpreadsheets.status, 'actif'), isNotNull(managedSpreadsheets.spreadsheetId)));
  if (!rows.length) return { written: 0, errors: 0 };
  const bySource = new Map<SheetSource, Awaited<ReturnType<typeof sourceRows>>>();
  let token: string | null = null;
  let written = 0;
  let errors = 0;
  for (const row of rows) {
    try {
      if (!bySource.has(row.source)) bySource.set(row.source, await sourceRows(teamId, row.source));
      const values = bySource.get(row.source)!;
      const hash = hashOf(values);
      if (!options.force && hash === row.contentHash && !row.lastError) continue;
      const access = token ?? (token = await accessToken(teamId, 'sheets'));
      const sheetId = await writeTable(access, row.spreadsheetId!, {
        sheetId: row.sheetId, columns: SOURCE_COLUMNS[row.source], rows: values, tab: SOURCE_LABELS[row.source].tab, fresh: false, warning: true,
        minColumns: SOURCE_COLUMNS[row.source].length,
      });
      await db.update(managedSpreadsheets).set({ sheetId, contentHash: hash, lastSyncedAt: new Date(), lastError: null })
        .where(and(eq(managedSpreadsheets.id, row.id), eq(managedSpreadsheets.teamId, teamId)));
      written += 1;
    } catch (error) {
      errors += 1;
      // Tableau supprimé dans Google Drive : il n'est plus tenu à jour, et la proposition ne revient pas.
      if ((error instanceof GoogleSheetsError || error instanceof GoogleDriveApiError) && /\b404\b/.test(error.message)) {
        await db.delete(managedSpreadsheets).where(and(eq(managedSpreadsheets.id, row.id), eq(managedSpreadsheets.teamId, teamId)));
        await declineProposal(teamId, row.source);
        continue;
      }
      const message = error instanceof Error ? error.message.slice(0, 300) : 'Mise à jour impossible.';
      await db.update(managedSpreadsheets).set({ lastError: message }).where(and(eq(managedSpreadsheets.id, row.id), eq(managedSpreadsheets.teamId, teamId)));
    }
  }
  return { written, errors };
}

/** Passage de fond (toutes les minutes) : chaque espace qui a des tableaux tenus à jour, au plus toutes les deux minutes. */
export async function syncAllManagedTables(now = Date.now()) {
  const teams = await db.selectDistinct({ teamId: managedSpreadsheets.teamId }).from(managedSpreadsheets)
    .where(and(eq(managedSpreadsheets.status, 'actif'), isNotNull(managedSpreadsheets.spreadsheetId)));
  for (const { teamId } of teams) {
    const last = lastSync.get(teamId);
    if (last && now - last.at < (last.failed ? AFTER_ERROR_MS : SYNC_EVERY_MS)) continue;
    const result = await syncManagedTables(teamId).catch(() => ({ written: 0, errors: 1 }));
    lastSync.set(teamId, { at: now, failed: result.errors > 0 });
  }
}

// ── Modèles de préremplissage ───────────────────────────────────────────────────────────────

export type SheetTemplate = { id: number; name: string; columns: string[] };

export async function listTemplates(teamId: number): Promise<SheetTemplate[]> {
  return db.select({ id: sheetTemplates.id, name: sheetTemplates.name, columns: sheetTemplates.columns }).from(sheetTemplates)
    .where(eq(sheetTemplates.teamId, teamId)).orderBy(asc(sheetTemplates.name), asc(sheetTemplates.id));
}

const TemplateNameSchema = z.string().trim().min(1, 'Donnez un nom au modèle.').max(100, 'Nom trop long (100 caractères au plus).');
const MAX_TEMPLATES = 50;

export async function createTemplate(teamId: number, input: { name: string; columns: string }): Promise<SheetTemplate> {
  const name = TemplateNameSchema.safeParse(input.name);
  if (!name.success) throw new TableError(name.error.issues[0]?.message ?? 'Nom invalide.');
  const columns = parseColumns(input.columns);
  if (!columns.length) throw new TableError('Indiquez au moins une colonne (une par ligne, ou séparées par des virgules).');
  const [counted] = await db.select({ n: count() }).from(sheetTemplates).where(eq(sheetTemplates.teamId, teamId));
  if (Number(counted?.n ?? 0) >= MAX_TEMPLATES) throw new TableError(`${MAX_TEMPLATES} modèles au plus : supprimez-en un pour en créer un autre.`);
  const [row] = await db.insert(sheetTemplates).values({ teamId, name: name.data, columns }).returning({ id: sheetTemplates.id, name: sheetTemplates.name, columns: sheetTemplates.columns });
  return row!;
}

/** Modifier un modèle de l'équipe (nom, colonnes) ; ceux d'un autre espace sont introuvables. */
export async function updateTemplate(teamId: number, templateId: number, input: { name: string; columns: string }): Promise<SheetTemplate> {
  const name = TemplateNameSchema.safeParse(input.name);
  if (!name.success) throw new TableError(name.error.issues[0]?.message ?? 'Nom invalide.');
  const columns = parseColumns(input.columns);
  if (!columns.length) throw new TableError('Indiquez au moins une colonne (une par ligne, ou séparées par des virgules).');
  const [row] = await db.update(sheetTemplates).set({ name: name.data, columns })
    .where(and(eq(sheetTemplates.teamId, teamId), eq(sheetTemplates.id, templateId)))
    .returning({ id: sheetTemplates.id, name: sheetTemplates.name, columns: sheetTemplates.columns });
  if (!row) throw new TableError('Ce modèle n’existe plus.');
  return row;
}

export async function deleteTemplate(teamId: number, templateId: number) {
  await db.delete(sheetTemplates).where(and(eq(sheetTemplates.teamId, teamId), eq(sheetTemplates.id, templateId)));
}
