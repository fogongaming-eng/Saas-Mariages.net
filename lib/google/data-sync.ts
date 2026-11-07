import 'server-only';

import { createHash } from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { destinations, leads, mailItems } from '@/lib/db/schema';
import { googleAccessForDestination, googleDestinationsForTeam, patchGoogleConfig } from './connection';
import { googleServicesOf, isOAuthGoogle } from './destination';
import { sheetsRequest } from './spreadsheets';
import {
  DATA_TABS, LEAD_HEADERS, MAIL_HEADERS, MAX_DATA_ROWS, archiveTitle, fitRows, leadRows, mailRows, tabRequests, type ExistingTab,
} from './data-tabs';

// Version du format des onglets : la changer réécrit les onglets de chaque compte au passage suivant.
const FORMAT = 'v1';
/** Après un enregistrement depuis Aumatly, la mise à jour attend : le prestataire est en train de modifier ce tableur. */
export const EDITING_GRACE_MS = 3 * 60_000;
/** Passage de fond : au plus une vérification toutes les deux minutes par compte (cinq après une erreur). */
const BACKGROUND_EVERY_MS = 2 * 60_000;
const AFTER_ERROR_MS = 5 * 60_000;

export type DataTabsResult =
  | { status: 'written'; leads: number; mails: number }
  | { status: 'unchanged' | 'deferred' | 'no-sheet' }
  | { status: 'error'; message: string };

type SheetMeta = { sheets?: { properties?: { sheetId: number; title: string; index?: number; gridProperties?: { rowCount?: number } }; protectedRanges?: { description?: string }[] }[] };

const running = new Map<number, Promise<DataTabsResult>>();
const lastRun = new Map<number, { at: number; failed: boolean }>();

const baseUrl = () => (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');

/** Le compte Google de l'espace qui porte le tableur Aumatly (jamais celui d'un autre espace). */
async function sheetDestination(teamId: number) {
  const rows = await googleDestinationsForTeam(teamId, 'sheets');
  return rows.find((row) => row.config.spreadsheetId && row.config.reconnect !== 'true') ?? null;
}

/** Les données de l'espace, en lignes prêtes pour Google Sheets, et leur empreinte (rien n'est écrit si elle n'a pas changé). */
async function buildRows(teamId: number) {
  const [leadData, mailData, mailboxes] = await Promise.all([
    db.select({
      id: leads.id, coupleName: leads.coupleName, email: leads.email, phone: leads.phone, weddingDate: leads.weddingDate,
      location: leads.location, guests: leads.guests, budget: leads.budget, status: leads.status, source: leads.source,
      message: leads.message, createdAt: leads.createdAt,
    }).from(leads).where(eq(leads.teamId, teamId)).orderBy(desc(leads.createdAt), desc(leads.id)).limit(MAX_DATA_ROWS),
    db.select({
      gmailId: mailItems.gmailId, sender: mailItems.sender, subject: mailItems.subject, receivedAt: mailItems.receivedAt,
      createdAt: mailItems.createdAt, category: mailItems.category, decidedBy: mailItems.decidedBy, reason: mailItems.reason,
      labeled: mailItems.labeled, destinationId: mailItems.destinationId, coupleName: leads.coupleName,
    }).from(mailItems)
      .leftJoin(leads, and(eq(leads.id, mailItems.leadId), eq(leads.teamId, teamId)))
      .where(eq(mailItems.teamId, teamId))
      .orderBy(desc(sql`coalesce(${mailItems.receivedAt}, ${mailItems.createdAt})`), desc(mailItems.id))
      .limit(MAX_DATA_ROWS),
    db.select({ id: destinations.id, config: destinations.config }).from(destinations).where(eq(destinations.teamId, teamId)),
  ]);
  const mailboxOf = new Map(mailboxes.map((row) => [row.id, row.config.email ?? null]));
  const leadsTab = leadRows(leadData.map((lead) => ({ ...lead, weddingDate: lead.weddingDate ?? null })), baseUrl());
  const mailsTab = mailRows(mailData.map((mail) => ({ ...mail, mailbox: mail.destinationId ? mailboxOf.get(mail.destinationId) ?? null : null })));
  const hash = createHash('sha256').update(JSON.stringify([FORMAT, LEAD_HEADERS, MAIL_HEADERS, leadsTab, mailsTab])).digest('hex').slice(0, 32);
  return { leadsTab, mailsTab, hash };
}

async function write(teamId: number, force: boolean): Promise<DataTabsResult> {
  const destination = await sheetDestination(teamId);
  if (!destination) return { status: 'no-sheet' };
  const config = destination.config;
  if (!force && config.editingUntil && Date.parse(config.editingUntil) > Date.now()) return { status: 'deferred' };
  const { leadsTab, mailsTab, hash } = await buildRows(teamId);
  if (!force && config.dataTabsHash === hash && config.dataTabs === FORMAT) return { status: 'unchanged' };

  const { accessToken } = await googleAccessForDestination(teamId, destination.id, 'sheets');
  const id = encodeURIComponent(config.spreadsheetId!);
  const meta = await sheetsRequest<SheetMeta>(accessToken, `${id}?fields=${encodeURIComponent('sheets(properties(sheetId,title,index,gridProperties.rowCount),protectedRanges(description))')}`);
  const tabs: ExistingTab[] = (meta.sheets ?? []).flatMap((sheet) => sheet.properties ? [{
    sheetId: sheet.properties.sheetId,
    title: sheet.properties.title,
    index: sheet.properties.index ?? 0,
    rowCount: sheet.properties.gridProperties?.rowCount ?? 0,
    protectedDescriptions: (sheet.protectedRanges ?? []).flatMap((range) => range.description ? [range.description] : []),
  }] : []);
  const byTitle = (title: string) => tabs.find((tab) => tab.title === title);
  const used = new Set(tabs.map((tab) => tab.sheetId));
  const freshId = () => {
    let candidate = 0;
    do candidate = 200_000 + Math.floor(Math.random() * 1_800_000_000); while (used.has(candidate));
    used.add(candidate);
    return candidate;
  };

  const requests: Record<string, unknown>[] = [];
  const previous = byTitle(DATA_TABS.leads);
  const mailsTabExisting = byTitle(DATA_TABS.mails);
  // Premier passage : un onglet « Demandes » ou « E-mails » rempli avant Aumatly (lignes saisies à la main) est d'abord
  // copié à part, pour que rien de ce qui y avait été écrit ne soit perdu.
  if (config.dataTabs !== FORMAT) {
    const titles = tabs.map((tab) => tab.title);
    for (const tab of [previous, mailsTabExisting]) {
      if (!tab) continue;
      const sample = await sheetsRequest<{ values?: unknown[][] }>(accessToken, `${id}/values/${encodeURIComponent(`'${tab.title.replace(/'/g, "''")}'!A2:B3`)}`);
      if (!(sample.values ?? []).some((row) => row.some((value) => String(value ?? '').trim()))) continue;
      const name = archiveTitle(tab.title, titles);
      titles.push(name);
      requests.push({ duplicateSheet: { sourceSheetId: tab.sheetId, insertSheetIndex: titles.length - 1, newSheetId: freshId(), newSheetName: name } });
    }
  }
  const leadsPart = tabRequests('leads', leadsTab, previous, { sheetId: freshId(), index: 0 });
  const mailsSheet = { sheetId: freshId(), index: previous ? previous.index + 1 : 1 };
  // Une grande boîte donnerait un envoi trop lourd pour Google : les e-mails les plus anciens sont laissés de côté.
  let mailsPart = tabRequests('mails', mailsTab, mailsTabExisting, mailsSheet);
  const fitted = fitRows(mailsTab, (rows) => {
    mailsPart = tabRequests('mails', rows, mailsTabExisting, mailsSheet);
    return JSON.stringify({ requests: [...requests, ...leadsPart.requests, ...mailsPart.requests] });
  });
  // Plusieurs milliers de lignes : Google met parfois plus de 15 s à tout appliquer.
  await sheetsRequest(accessToken, `${id}:batchUpdate`, { method: 'POST', body: fitted.body }, 90_000);

  await patchGoogleConfig(teamId, destination.id, {
    dataTabs: FORMAT, dataTabsHash: hash, dataTabsAt: new Date().toISOString(), dataTabsError: '',
    dataSheetIds: `${leadsPart.sheetId},${mailsPart.sheetId}`,
  });
  return { status: 'written', leads: leadsTab.length, mails: fitted.rows.length };
}

/**
 * Remplit les onglets « Demandes » et « E-mails » du tableur Aumatly avec les données de l'espace : une seule mise à jour
 * Google Sheets, seulement si quelque chose a changé, et jamais pendant qu'un prestataire modifie ce tableur dans Aumatly.
 * Ne lève jamais : l'erreur est gardée sur la liaison et réessayée au passage suivant.
 */
export function syncDataTabs(teamId: number, options: { force?: boolean } = {}): Promise<DataTabsResult> {
  const current = running.get(teamId);
  if (current) return current;
  const task = write(teamId, Boolean(options.force))
    .catch(async (error): Promise<DataTabsResult> => {
      const message = error instanceof Error ? error.message.slice(0, 160) : 'Mise à jour impossible.';
      const destination = await sheetDestination(teamId).catch(() => null);
      if (destination) await patchGoogleConfig(teamId, destination.id, { dataTabsError: message }).catch(() => undefined);
      return { status: 'error', message };
    })
    .finally(() => { running.delete(teamId); });
  running.set(teamId, task);
  return task;
}

/** Passage de fond (toutes les minutes) : chaque espace dont le tableur Aumatly existe, au plus toutes les deux minutes. */
export async function syncAllDataTabs(now = Date.now()): Promise<{ teamId: number; result: DataTabsResult }[]> {
  const rows = await db.select({ teamId: destinations.teamId, kind: destinations.kind, config: destinations.config })
    .from(destinations).where(and(eq(destinations.kind, 'google'), eq(destinations.enabled, true)));
  const teams = [...new Set(rows.filter((row) => isOAuthGoogle(row.kind, row.config) && googleServicesOf(row.config).includes('sheets') && row.config.spreadsheetId && row.config.reconnect !== 'true').map((row) => row.teamId))];
  const results: { teamId: number; result: DataTabsResult }[] = [];
  for (const teamId of teams) {
    const last = lastRun.get(teamId);
    if (last && now - last.at < (last.failed ? AFTER_ERROR_MS : BACKGROUND_EVERY_MS)) continue;
    const result = await syncDataTabs(teamId);
    lastRun.set(teamId, { at: now, failed: result.status === 'error' });
    if (result.status === 'error') console.warn(`Tableur Aumatly (espace ${teamId}) : ${result.message}`);
    results.push({ teamId, result });
  }
  return results;
}

/** Un enregistrement depuis Aumatly vient d'avoir lieu sur ce tableur : la mise à jour automatique patiente un peu. */
export async function markSheetEditing(teamId: number, spreadsheetId: string): Promise<boolean> {
  const destination = await sheetDestination(teamId);
  if (!destination || destination.config.spreadsheetId !== spreadsheetId) return false;
  await patchGoogleConfig(teamId, destination.id, { editingUntil: new Date(Date.now() + EDITING_GRACE_MS).toISOString() });
  return true;
}

/** Onglets réécrits par Aumatly dans ce tableur (lecture seule dans l'éditeur, jamais écrits ni supprimés par lui). */
export async function managedSheetIds(teamId: number, spreadsheetId: string): Promise<number[]> {
  const destination = await sheetDestination(teamId);
  if (!destination || destination.config.spreadsheetId !== spreadsheetId) return [];
  return (destination.config.dataSheetIds ?? '').split(',').map(Number).filter((value) => Number.isInteger(value) && value >= 0);
}
