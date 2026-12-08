/**
 * Fichiers dans la nouvelle interface (refonte du 8 déc. 2026) : le Drive de l'espace lu depuis l'index (racine,
 * dossier, fil d'Ariane, recherche), et les actions refusées sur un fichier qui n'est pas dans l'index de l'espace.
 * Base réelle (PGlite) ; sans Google relié, rien ne part chez Google.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/lib/db/schema';
import { creerFichier, dossierSchema, listerFichiers, renommerFichier, supprimerFichier, synchroniserFichiers } from '@/lib/portail/fichiers';

test('fichiers du portail : index du Drive de l’espace, actions vérifiées, chacun chez soi', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Traiteur A' }, { name: 'Studio B' }]).returning();
  assert.ok(teamA && teamB);
  await database.insert(schema.driveItems).values([
    { teamId: teamA.id, googleId: 'dossierClients01', name: 'Clients 2027', kind: 'folder', mimeType: 'application/vnd.google-apps.folder' },
    { teamId: teamA.id, googleId: 'docMenuLea000001', parentGoogleId: 'dossierClients01', name: 'Menu Léa et Hugo', kind: 'doc', contentText: 'entrée, plat, dessert, pièce montée' },
    { teamId: teamA.id, googleId: 'tarifs2027000001', name: 'Tarifs 2027', kind: 'sheet' },
    { teamId: teamB.id, googleId: 'secretB000000001', name: 'Contrats B', kind: 'doc' },
  ]);
  const racine = dossierSchema.parse({});

  await t.test('racine, dossier et fil d’Ariane de l’espace', async () => {
    const r = await listerFichiers(teamA.id, racine);
    assert.deepEqual(r.elements.map((e) => e.name).sort(), ['Clients 2027', 'Tarifs 2027']);
    assert.equal(r.relie, false, 'Google non relié dans l’essai');
    const d = await listerFichiers(teamA.id, dossierSchema.parse({ dossier: 'dossierClients01' }));
    assert.deepEqual(d.elements.map((e) => e.name), ['Menu Léa et Hugo']);
    assert.deepEqual(d.chemin, [{ id: 'dossierClients01', name: 'Clients 2027' }]);
  });

  await t.test('recherche dans les noms et le texte (2 caractères au moins)', async () => {
    assert.deepEqual((await listerFichiers(teamA.id, dossierSchema.parse({ q: 'pièce montée' }))).elements.map((e) => e.name), ['Menu Léa et Hugo']);
    assert.equal((await listerFichiers(teamA.id, dossierSchema.parse({ q: 'x' }))).recherche, '', 'une lettre : pas de recherche');
  });

  await t.test('isolation : un autre espace ne voit pas le Drive de A et ne peut rien y faire', async () => {
    const b = await listerFichiers(teamB.id, racine);
    assert.deepEqual(b.elements.map((e) => e.name), ['Contrats B']);
    assert.equal((await listerFichiers(teamB.id, dossierSchema.parse({ q: 'Menu' }))).elements.length, 0);
    const renommage = await renommerFichier({ team: teamB }, 'docMenuLea000001', 'Piraté');
    assert.equal(!renommage.ok && renommage.statut, 404);
    const suppression = await supprimerFichier({ team: teamB }, 'docMenuLea000001');
    assert.equal(!suppression.ok && suppression.statut, 404);
    const creation = await creerFichier({ team: teamB }, { type: 'document', nom: 'X', dossier: 'dossierClients01' });
    assert.equal(!creation.ok && creation.statut, 404);
  });

  await t.test('identifiants invalides et Google non relié : refus clairs, rien n’est envoyé', async () => {
    assert.equal(dossierSchema.parse({ dossier: '../etc' }).dossier, null);
    assert.equal((await renommerFichier({ team: teamA }, 'court', 'X')).ok, false);
    const lecture = await synchroniserFichiers({ team: teamA }, () => assert.fail('aucune lecture sans Google'));
    assert.equal(!lecture.ok && lecture.statut, 400);
    const creation = await creerFichier({ team: teamA }, { type: 'dossier', nom: 'Nouveau' });
    assert.equal(creation.ok, false, 'sans Google, la création échoue avec un message');
  });
});

test('suppression depuis Fichiers : corbeille de Google Drive (récupérable 30 jours), jamais un effacement', async () => {
  const { trashDriveFile } = await import('@/lib/google/drive-api');
  const appels: { url: string; methode: string | undefined; corps: unknown }[] = [];
  const faux = (async (url: string | URL | Request, init?: RequestInit) => {
    appels.push({ url: String(url), methode: init?.method, corps: init?.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify({ id: 'docMenuLea000001', trashed: true }), { status: 200 });
  }) as typeof fetch;
  await trashDriveFile('jeton-essai', 'docMenuLea000001', faux);
  assert.equal(appels.length, 1);
  assert.equal(appels[0]?.methode, 'PATCH');
  assert.deepEqual(appels[0]?.corps, { trashed: true });
  assert.match(appels[0]?.url ?? '', /files\/docMenuLea000001\?supportsAllDrives=true$/);
});
