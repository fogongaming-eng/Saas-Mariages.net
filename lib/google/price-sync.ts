import 'server-only';

import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { priceItems, type PriceItem } from '@/lib/db/schema';
import { googleAccessForDestination, googleDestinationsForTeam, patchGoogleConfig } from './connection';
import { GoogleSheetsError, appendPriceRows, deletePriceRow, readPriceTable, writePriceRow, type PriceTable } from './spreadsheets';

// Catalogue des tarifs ↔ onglet « Tarifs » du tableur Aumatly. Quand Sheets est relié, l'onglet fait foi : Aumatly le relit
// (ouverture de Tarifs, devis, enregistrement du tableur) et y écrit chaque modification faite dans Aumatly, ligne par
// ligne. Les montants viennent toujours du prestataire, jamais de l'IA.

export type PriceSyncState =
  | { status: 'synced'; at: string; problems: string[] }
  | { status: 'no-sheet' }
  | { status: 'error'; message: string };

export type PriceInput = { name: string; description: string | null; priceCents: number; unit: string; vatRate: number };

const keyOf = (name: string) => name.trim().toLocaleLowerCase('fr-FR');
const running = new Map<number, Promise<PriceSyncState>>();
const lastState = new Map<number, { at: number; state: PriceSyncState }>();

async function sheetLink(teamId: number) {
  const rows = await googleDestinationsForTeam(teamId, 'sheets');
  const destination = rows.find((row) => row.config.spreadsheetId && row.config.reconnect !== 'true');
  if (!destination) return null;
  const { accessToken } = await googleAccessForDestination(teamId, destination.id, 'sheets');
  return { destinationId: destination.id, config: destination.config, accessToken, spreadsheetId: destination.config.spreadsheetId! };
}

const sameValues = (item: PriceItem, row: PriceInput) =>
  item.name === row.name && (item.description ?? '') === (row.description ?? '') && item.priceCents === row.priceCents
  && item.unit === row.unit && item.vatRate === row.vatRate && item.active;

/**
 * Reporte l'onglet Tarifs dans le catalogue : prestations ajoutées ou modifiées, et retirées quand leur ligne a disparu.
 * Une ligne illisible (prix en cours de saisie…) ne retire jamais sa prestation. Au tout premier passage sur un tableur,
 * rien n'est retiré : les prestations qui n'existaient que dans Aumatly sont ajoutées sous les lignes du tableur.
 */
async function applyTable(teamId: number, link: NonNullable<Awaited<ReturnType<typeof sheetLink>>>, table: PriceTable) {
  const catalog = await db.select().from(priceItems).where(eq(priceItems.teamId, teamId));
  const firstSync = link.config.pricesSyncedFor !== link.spreadsheetId;
  const byKey = new Map<string, PriceItem>();
  // Une prestation active l'emporte sur une ancienne prestation retirée du même nom.
  for (const item of catalog) if (!byKey.has(keyOf(item.name)) || item.active) byKey.set(keyOf(item.name), item);
  const inSheet = new Set(table.rows.map((row) => keyOf(row.name)));
  if (firstSync) {
    const onlyHere = catalog.filter((item) => item.active && !inSheet.has(keyOf(item.name))).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    await appendPriceRows(link.accessToken, link.spreadsheetId, onlyHere);
  }
  for (const row of table.rows) {
    if (!row.parsed) continue;
    const values: PriceInput = { name: row.parsed.name, description: row.parsed.description || null, priceCents: row.parsed.priceCents, unit: row.parsed.unit, vatRate: row.parsed.vatRate };
    const prior = byKey.get(keyOf(row.name));
    if (prior && sameValues(prior, values)) continue;
    if (prior) {
      await db.update(priceItems).set({ ...values, active: true, updatedAt: new Date() })
        .where(and(eq(priceItems.id, prior.id), eq(priceItems.teamId, teamId)));
    } else {
      await db.insert(priceItems).values({ ...values, teamId });
    }
  }
  if (!firstSync) {
    for (const item of catalog) {
      if (item.active && !inSheet.has(keyOf(item.name))) {
        await db.update(priceItems).set({ active: false, updatedAt: new Date() })
          .where(and(eq(priceItems.id, item.id), eq(priceItems.teamId, teamId)));
      }
    }
  } else {
    await patchGoogleConfig(teamId, link.destinationId, { pricesSyncedFor: link.spreadsheetId });
  }
}

/** Message lisible : celui d'Aumatly ou de Google ; une coupure réseau (« fetch failed ») devient une phrase claire. */
const describe = (error: unknown) => {
  const message = error instanceof Error && error.message && !(error instanceof TypeError) ? error.message.trim() : 'Google Sheets est injoignable pour le moment.';
  return /[.!?]$/.test(message) ? message : `${message}.`;
};

/** Relit l'onglet Tarifs et met le catalogue à jour. `maxAgeMs` : réutilise une lecture plus récente que ce délai. */
export function pullPrices(teamId: number, options: { maxAgeMs?: number } = {}): Promise<PriceSyncState> {
  const cached = lastState.get(teamId);
  if (options.maxAgeMs && cached && Date.now() - cached.at < options.maxAgeMs) return Promise.resolve(cached.state);
  const current = running.get(teamId);
  if (current) return current;
  const task = (async (): Promise<PriceSyncState> => {
    const link = await sheetLink(teamId);
    if (!link) return { status: 'no-sheet' };
    const table = await readPriceTable(link.accessToken, link.spreadsheetId);
    await applyTable(teamId, link, table);
    return { status: 'synced', at: new Date().toISOString(), problems: table.rows.flatMap((row) => row.problem ? [row.problem] : []) };
  })()
    .catch((error): PriceSyncState => ({ status: 'error', message: describe(error) }))
    .then((state) => { lastState.set(teamId, { at: Date.now(), state }); return state; })
    .finally(() => { running.delete(teamId); });
  running.set(teamId, task);
  return task;
}

export class PriceSaveError extends Error {}

/**
 * Enregistre une prestation : dans l'onglet Tarifs d'abord (la ligne existante, ou une nouvelle ligne), puis dans le
 * catalogue. Si Google Sheets refuse, rien n'est enregistré et le prestataire peut réessayer.
 */
export async function savePrice(teamId: number, input: PriceInput & { id?: number }): Promise<number> {
  const link = await sheetLink(teamId);
  if (link) {
    const table = await readPriceTable(link.accessToken, link.spreadsheetId);
    await applyTable(teamId, link, table);
    const catalog = await db.select().from(priceItems).where(eq(priceItems.teamId, teamId));
    const current = input.id ? catalog.find((item) => item.id === input.id && item.active) : undefined;
    if (input.id && !catalog.some((item) => item.id === input.id)) throw new PriceSaveError('Cette prestation n’existe pas dans votre catalogue.');
    const clash = catalog.find((item) => item.active && item.id !== current?.id && keyOf(item.name) === keyOf(input.name));
    if (clash) throw new PriceSaveError(`Une prestation « ${clash.name} » existe déjà : modifiez-la plutôt que d’en créer une seconde.`);
    const row = current ? table.rows.find((line) => keyOf(line.name) === keyOf(current.name)) : undefined;
    if (row) await writePriceRow(link.accessToken, link.spreadsheetId, row.row, input);
    else await appendPriceRows(link.accessToken, link.spreadsheetId, [input]);
  }
  const values = { name: input.name, description: input.description, priceCents: input.priceCents, unit: input.unit, vatRate: input.vatRate };
  let id: number;
  if (input.id) {
    const [updated] = await db.update(priceItems).set({ ...values, active: true, updatedAt: new Date() })
      .where(and(eq(priceItems.id, input.id), eq(priceItems.teamId, teamId))).returning({ id: priceItems.id });
    if (!updated) throw new PriceSaveError('Cette prestation n’existe pas dans votre catalogue.');
    id = updated.id;
  } else {
    // Sans tableur relié, deux prestations du même nom ne coexistent pas non plus.
    const clash = link ? null : (await db.select({ name: priceItems.name }).from(priceItems)
      .where(and(eq(priceItems.teamId, teamId), eq(priceItems.active, true)))).find((item) => keyOf(item.name) === keyOf(input.name));
    if (clash) throw new PriceSaveError(`Une prestation « ${clash.name} » existe déjà : modifiez-la plutôt que d’en créer une seconde.`);
    // Le passage par l'onglet Tarifs a pu l'ajouter au catalogue juste avant : on la reprend plutôt que de la doubler.
    const [synced] = link ? (await db.select().from(priceItems).where(and(eq(priceItems.teamId, teamId), eq(priceItems.active, true))))
      .filter((item) => keyOf(item.name) === keyOf(input.name)) : [];
    if (synced) {
      await db.update(priceItems).set({ ...values, updatedAt: new Date() }).where(and(eq(priceItems.id, synced.id), eq(priceItems.teamId, teamId)));
      id = synced.id;
    } else {
      const [inserted] = await db.insert(priceItems).values({ ...values, teamId }).returning({ id: priceItems.id });
      id = inserted!.id;
    }
  }
  lastState.delete(teamId);
  return id;
}

/** Retire une prestation : sa ligne de l'onglet Tarifs d'abord, puis du catalogue (les devis déjà faits la gardent). */
export async function removePrice(teamId: number, id: number): Promise<void> {
  const link = await sheetLink(teamId);
  if (link) {
    const table = await readPriceTable(link.accessToken, link.spreadsheetId);
    await applyTable(teamId, link, table);
    const [item] = await db.select().from(priceItems).where(and(eq(priceItems.id, id), eq(priceItems.teamId, teamId))).limit(1);
    const row = item?.active ? table.rows.find((line) => keyOf(line.name) === keyOf(item.name)) : undefined;
    if (row) {
      if (table.sheetId === null) throw new GoogleSheetsError('L’onglet Tarifs est introuvable dans le tableur Google.');
      await deletePriceRow(link.accessToken, link.spreadsheetId, table.sheetId, row.row);
    }
  }
  await db.update(priceItems).set({ active: false, updatedAt: new Date() })
    .where(and(eq(priceItems.id, id), eq(priceItems.teamId, teamId)));
  lastState.delete(teamId);
}
