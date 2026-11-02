import assert from 'node:assert/strict';
import test from 'node:test';
import { and, eq } from 'drizzle-orm';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/lib/db/schema';
import { buildGoogleConfig } from '@/lib/google/destination';
import {
  INDEX_FORMAT, folderPath, getIndexStatus, getIndexedItem, kindOf, listGalaxyItems, listIndexFolder, refreshDriveIndexIfStale,
  syncAllDriveIndexes, syncDriveIndex,
} from '@/lib/drive/index-service';
import { drivePreviewPdf, driveThumbnail, sizedThumbnailLink } from '@/lib/drive/preview-service';
import { sortDriveItems } from '@/lib/drive/sort';

const FOLDER = 'application/vnd.google-apps.folder';
const ME = { displayName: 'Camille Martin', me: true };
const LEA = { displayName: 'Léa Dupont', me: false };

// Le Drive du compte, tenu en mémoire : la vraie lecture (liste complète, changements), les miniatures et les PDF.
const DRIVE = [
  { id: 'dossier-couples-0001', name: 'Couples 2026', mimeType: FOLDER, parents: ['racine-0000000001'], modifiedTime: '2026-10-20T09:00:00Z', owners: [ME] },
  { id: 'dossier-lea-thomas-01', name: 'Léa & Thomas', mimeType: FOLDER, parents: ['dossier-couples-0001'], modifiedTime: '2026-10-21T09:00:00Z', owners: [ME] },
  { id: 'devis-lea-thomas-pdf', name: 'Devis.pdf', mimeType: 'application/pdf', parents: ['dossier-lea-thomas-01'], size: '245760', modifiedTime: '2026-10-28T15:30:00Z', owners: [ME], lastModifyingUser: ME, hasThumbnail: true },
  { id: 'photo-seance-essai-01', name: 'Séance.jpg', mimeType: 'image/jpeg', parents: ['dossier-lea-thomas-01'], size: '5400000', modifiedTime: '2026-10-30T11:00:00Z', owners: [ME], hasThumbnail: true },
  { id: 'contrat-lea-thomas-doc', name: 'Contrat', mimeType: 'application/vnd.google-apps.document', parents: ['dossier-lea-thomas-01'], quotaBytesUsed: '0', modifiedTime: '2026-10-29T10:00:00Z', owners: [ME], lastModifyingUser: LEA, hasThumbnail: true },
  { id: 'teaser-mariage-mp4-01', name: 'Teaser.mp4', mimeType: 'video/mp4', parents: ['racine-0000000001'], size: '187000000', modifiedTime: '2026-09-02T18:00:00Z', owners: [{ displayName: 'Studio Lumière', me: false }] },
  { id: 'gros-album-pdf-000001', name: 'Album complet.pdf', mimeType: 'application/pdf', parents: ['racine-0000000001'], size: String(40 * 1024 * 1024), modifiedTime: '2026-07-01T10:00:00Z', owners: [ME] },
  { id: 'partage-inspirations-1', name: 'Inspirations.pdf', mimeType: 'application/pdf', parents: ['dossier-de-lea-inconnu'], size: '1200000', modifiedTime: '2026-08-12T10:00:00Z', owners: [LEA] },
];

test('Fichiers : tout le Drive indexé (fichiers dans les dossiers), triable, visible en aperçu, et propre à chaque espace', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  const envNames = ['AUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_TOKEN_URL'] as const;
  const previousEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  const previousFetch = globalThis.fetch;
  Object.assign(process.env, { AUTH_SECRET: 'drive-index-test-secret-00000000000000', GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret' });
  delete process.env.GOOGLE_TOKEN_URL;
  t.after(async () => {
    globalThis.fetch = previousFetch;
    for (const name of envNames) {
      const value = previousEnv[name];
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await client.close();
  });

  const calls: string[] = [];
  let changes: { fileId: string; removed?: boolean; file?: Record<string, unknown> }[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const auth = new Headers(init?.headers).get('authorization');
    if (url === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: 'access-token' });
    calls.push(url);
    const api = 'https://www.googleapis.com/drive/v3/';
    if (url === `${api}changes/startPageToken`) return Response.json({ startPageToken: 'jeton-2' });
    if (url.startsWith(`${api}files?`)) {
      const params = new URL(url).searchParams;
      assert.equal(params.get('orderBy'), 'folder,modifiedTime desc');
      assert.match(params.get('fields') ?? '', /owners\(displayName,me\),lastModifyingUser\(displayName,me\)/);
      // Deux pages, comme Google au-delà de pageSize.
      return params.get('pageToken') === 'page-2'
        ? Response.json({ files: DRIVE.slice(4) })
        : Response.json({ files: DRIVE.slice(0, 4), nextPageToken: 'page-2' });
    }
    if (url.startsWith(`${api}changes?`)) {
      // Toujours depuis le dernier jeton gardé : celui de la lecture complète, puis celui des changements.
      assert.ok(['jeton-2', 'jeton-3'].includes(new URL(url).searchParams.get('pageToken') ?? ''));
      return Response.json({ changes, newStartPageToken: 'jeton-3' });
    }
    if (url.startsWith(`${api}files/photo-seance-essai-01?fields=thumbnailLink`)) return Response.json({ thumbnailLink: 'https://lh3.googleusercontent.com/drive-storage/abc=s220' });
    if (url === 'https://lh3.googleusercontent.com/drive-storage/abc=s480') {
      assert.equal(auth, 'Bearer access-token');
      return new Response(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { 'content-type': 'image/jpeg' } });
    }
    if (url === `${api}files/devis-lea-thomas-pdf?alt=media&supportsAllDrives=true`) return new Response('%PDF-1.7 devis', { headers: { 'content-type': 'application/pdf' } });
    if (url === `${api}files/contrat-lea-thomas-doc/export?mimeType=application%2Fpdf`) return new Response('%PDF-1.7 contrat', { headers: { 'content-type': 'application/pdf' } });
    throw new Error(`Requête Google inattendue : ${url}`);
  }) as typeof fetch;

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Atelier A' }, { name: 'Studio B' }]).returning();
  assert.ok(teamA && teamB);
  await database.insert(schema.destinations).values({
    teamId: teamA.id, kind: 'google', label: 'Google — a@exemple.fr',
    config: buildGoogleConfig({ email: 'a@exemple.fr', refreshToken: 'refresh-a', services: ['gmail', 'calendar', 'sheets', 'docs', 'drive'], fullConsent: true }),
  });
  // Index commencé par une ancienne version : les dossiers sont là, pas les fichiers qu'ils contiennent, et le jeton de
  // changements ne les ferait jamais remonter.
  await database.insert(schema.driveSyncState).values({ teamId: teamA.id, pageToken: 'ancien-jeton', lastSyncAt: new Date(), format: 0 });
  await database.insert(schema.driveItems).values([
    { teamId: teamA.id, googleId: 'dossier-couples-0001', parentGoogleId: 'racine-0000000001', name: 'Couples 2026', kind: 'folder' },
    { teamId: teamA.id, googleId: 'dossier-lea-thomas-01', parentGoogleId: 'dossier-couples-0001', name: 'Léa & Thomas', kind: 'folder' },
  ]);
  assert.equal((await listIndexFolder(teamA.id, 'dossier-lea-thomas-01')).length, 0, 'avant : le dossier paraît vide');
  assert.equal((await getIndexStatus(teamA.id)).needsFullSync, true);

  await t.test('index ancien : relu en entier, les fichiers apparaissent dans leurs dossiers', async () => {
    const summary = await syncDriveIndex(teamA.id);
    assert.deepEqual(summary, { mode: 'full', count: DRIVE.length });
    assert.ok(!calls.some((url) => url.includes('changes?')), 'pas de lecture des seuls changements');
    const inside = await listIndexFolder(teamA.id, 'dossier-lea-thomas-01');
    assert.deepEqual(inside.map((item) => item.name).sort(), ['Contrat', 'Devis.pdf', 'Séance.jpg']);
    const devis = inside.find((item) => item.name === 'Devis.pdf')!;
    assert.deepEqual(
      { kind: devis.kind, size: devis.size, ownedByMe: devis.ownedByMe, ownerName: devis.ownerName, modifiedBy: devis.modifiedBy, hasThumbnail: devis.hasThumbnail },
      { kind: 'pdf', size: 245760, ownedByMe: true, ownerName: 'Camille Martin', modifiedBy: 'Camille Martin', hasThumbnail: true },
    );
    assert.equal(inside.find((item) => item.name === 'Contrat')!.size, null, 'un fichier Google n’a pas de poids');
    const status = await getIndexStatus(teamA.id);
    assert.equal(status.needsFullSync, false);
    assert.equal(status.count, DRIVE.length);
    const [state] = await database.select().from(schema.driveSyncState).where(eq(schema.driveSyncState.teamId, teamA.id));
    assert.deepEqual([state?.pageToken, state?.format], ['jeton-2', INDEX_FORMAT]);
  });

  await t.test('racine, poids des dossiers, tri et chemin', async () => {
    const root = await listIndexFolder(teamA.id, null);
    assert.deepEqual(root.map((item) => item.name), ['Couples 2026', 'Album complet.pdf', 'Inspirations.pdf', 'Teaser.mp4'], 'fichier partagé sans dossier connu : à la racine');
    const couples = root[0]!;
    assert.equal(couples.size, 245760 + 5400000, 'poids de tout ce que contient le dossier, sous-dossiers compris');
    assert.equal(couples.childCount, 3);
    assert.deepEqual(sortDriveItems(root, 'taille').map((item) => item.name), ['Couples 2026', 'Teaser.mp4', 'Album complet.pdf', 'Inspirations.pdf']);
    assert.deepEqual(sortDriveItems(root, 'auteur').map((item) => item.name), ['Couples 2026', 'Album complet.pdf', 'Inspirations.pdf', 'Teaser.mp4']);
    assert.deepEqual(await folderPath(teamA.id, 'dossier-lea-thomas-01'), [
      { id: 'dossier-couples-0001', name: 'Couples 2026' }, { id: 'dossier-lea-thomas-01', name: 'Léa & Thomas' },
    ]);
    const galaxy = await listGalaxyItems(teamA.id);
    assert.equal(galaxy.total, DRIVE.length);
    assert.deepEqual(galaxy.items.slice(0, 3).map((item) => item.name), ['Couples 2026', 'Léa & Thomas', 'Séance.jpg'], 'dossiers, puis le plus récent');
  });

  await t.test('changements : renommage, nouveau poids, fichier supprimé', async () => {
    changes = [
      { fileId: 'photo-seance-essai-01', file: { ...DRIVE[3], name: 'Séance retouchée.jpg', size: '6100000' } },
      { fileId: 'teaser-mariage-mp4-01', removed: true },
    ];
    assert.deepEqual(await syncDriveIndex(teamA.id), { mode: 'incremental', count: 2 });
    const photo = await getIndexedItem(teamA.id, 'photo-seance-essai-01');
    assert.deepEqual([photo?.name, photo?.size], ['Séance retouchée.jpg', 6100000]);
    assert.equal(await getIndexedItem(teamA.id, 'teaser-mariage-mp4-01'), null);
    calls.length = 0;
    assert.equal(await refreshDriveIndexIfStale(teamA.id, 60_000), null, 'index frais : rien relu');
    assert.equal(calls.length, 0);
  });

  await t.test('aperçus : miniature, PDF, document Google exporté ; refus clairs', async () => {
    const thumb = await driveThumbnail(teamA.id, 'photo-seance-essai-01', 'petite');
    assert.ok(thumb.ok);
    assert.equal(thumb.contentType, 'image/jpeg');
    assert.equal(thumb.body.byteLength, 3);
    const pdf = await drivePreviewPdf(teamA.id, 'devis-lea-thomas-pdf');
    assert.ok(pdf.ok);
    assert.equal(Buffer.from(pdf.body).toString(), '%PDF-1.7 devis');
    const doc = await drivePreviewPdf(teamA.id, 'contrat-lea-thomas-doc');
    assert.ok(doc.ok);
    assert.equal(Buffer.from(doc.body).toString(), '%PDF-1.7 contrat');
    calls.length = 0;
    const heavy = await drivePreviewPdf(teamA.id, 'gros-album-pdf-000001');
    assert.deepEqual([heavy.ok, !heavy.ok && heavy.status], [false, 413]);
    const photo = await drivePreviewPdf(teamA.id, 'photo-seance-essai-01');
    assert.deepEqual([photo.ok, !photo.ok && photo.status], [false, 415]);
    const noThumb = await driveThumbnail(teamA.id, 'gros-album-pdf-000001', 'petite');
    assert.deepEqual([noThumb.ok, !noThumb.ok && noThumb.status], [false, 404]);
    assert.equal(calls.length, 0, 'aucun appel à Google pour un refus connu d’avance');
    assert.equal(sizedThumbnailLink('https://lh3.googleusercontent.com/x=s220', 1600), 'https://lh3.googleusercontent.com/x=s1600');
    assert.equal(sizedThumbnailLink('https://docs.google.com/feeds/vt?id=1&sz=s220', 480), 'https://docs.google.com/feeds/vt?id=1&sz=s480');
    assert.equal(sizedThumbnailLink('https://exemple.fr/x=s220', 480), null, 'jamais un autre domaine que Google');
  });

  await t.test('un autre espace ne voit ni l’index ni les fichiers du premier', async () => {
    calls.length = 0;
    assert.deepEqual(await listIndexFolder(teamB.id, null), []);
    assert.equal(await getIndexedItem(teamB.id, 'devis-lea-thomas-pdf'), null);
    const thumb = await driveThumbnail(teamB.id, 'photo-seance-essai-01', 'grande');
    assert.deepEqual([thumb.ok, !thumb.ok && thumb.status], [false, 404]);
    const pdf = await drivePreviewPdf(teamB.id, 'devis-lea-thomas-pdf');
    assert.deepEqual([pdf.ok, !pdf.ok && pdf.status], [false, 404]);
    assert.deepEqual(await folderPath(teamB.id, 'dossier-lea-thomas-01'), []);
    assert.equal((await listGalaxyItems(teamB.id)).total, 0);
    assert.equal(calls.length, 0);
    const rows = await database.select().from(schema.driveItems).where(and(eq(schema.driveItems.teamId, teamB.id)));
    assert.equal(rows.length, 0);
  });

  await t.test('passage de fond : chaque compte qui a accordé Drive, au plus toutes les 10 minutes', async () => {
    changes = [];
    const now = Date.now();
    assert.deepEqual(await syncAllDriveIndexes(now), [{ teamId: teamA.id, ok: true }]);
    assert.deepEqual(await syncAllDriveIndexes(now + 60_000), [], 'trop tôt pour repasser');
    assert.deepEqual(await syncAllDriveIndexes(now + 11 * 60_000), [{ teamId: teamA.id, ok: true }]);
  });

  await t.test('sortes de fichiers', () => {
    assert.deepEqual(
      ['application/vnd.google-apps.presentation', 'video/quicktime', 'text/csv', 'text/plain', 'application/zip', null].map(kindOf),
      ['slides', 'video', 'sheet', 'doc', 'other', 'other'],
    );
  });
});
