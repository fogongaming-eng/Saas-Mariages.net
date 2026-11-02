import assert from 'node:assert/strict';
import test from 'node:test';
import { authorLabel, isDriveSort, sortDriveItems } from '@/lib/drive/sort';
import { driveHref, editorHref, previewable } from '@/lib/drive/preview';
import type { DriveIndexItem } from '@/lib/drive/types';

let next = 1;
const item = (name: string, over: Partial<DriveIndexItem> = {}): DriveIndexItem => ({
  id: next++, googleId: `id-${name}`, parentGoogleId: null, name, kind: 'doc', mimeType: null, webViewLink: null,
  modifiedAt: null, size: null, ownerName: null, ownedByMe: null, modifiedBy: null, hasThumbnail: false, ...over,
});

const files = [
  item('Contrat', { modifiedAt: '2026-10-29T10:00:00.000Z', ownedByMe: true, ownerName: 'Camille' }),
  item('devis 10', { kind: 'pdf', size: 245_760, modifiedAt: '2026-10-28T15:30:00.000Z', ownedByMe: true }),
  item('devis 2', { kind: 'pdf', size: 1_200_000, modifiedAt: '2026-08-12T10:00:00.000Z', ownerName: 'Agence Fleurs', ownedByMe: false }),
  item('Teaser.mp4', { kind: 'video', size: 187_000_000, modifiedAt: '2026-09-02T18:00:00.000Z', ownerName: 'Studio Lumière', ownedByMe: false }),
  item('Zébu', { kind: 'other' }),
  item('Couples', { kind: 'folder', size: 5_000_000, modifiedAt: '2026-10-20T09:00:00.000Z' }),
  item('Archives', { kind: 'folder', modifiedAt: '2026-01-01T09:00:00.000Z' }),
];
const names = (list: DriveIndexItem[]) => list.map((entry) => entry.name);

test('tri : les dossiers toujours d’abord, puis selon le choix', () => {
  assert.deepEqual(names(sortDriveItems(files, 'nom')), ['Archives', 'Couples', 'Contrat', 'devis 2', 'devis 10', 'Teaser.mp4', 'Zébu']);
  assert.deepEqual(names(sortDriveItems(files, 'date')), ['Couples', 'Archives', 'Contrat', 'devis 10', 'Teaser.mp4', 'devis 2', 'Zébu']);
  assert.deepEqual(names(sortDriveItems(files, 'taille')), ['Couples', 'Archives', 'Teaser.mp4', 'devis 2', 'devis 10', 'Contrat', 'Zébu']);
  assert.deepEqual(names(sortDriveItems(files, 'auteur')), ['Archives', 'Couples', 'Contrat', 'devis 10', 'devis 2', 'Teaser.mp4', 'Zébu']);
  assert.equal(files[0]!.name, 'Contrat', 'la liste d’origine n’est pas modifiée');
});

test('auteur affiché : « Vous », le propriétaire, ou « — »', () => {
  assert.equal(authorLabel({ ownedByMe: true, ownerName: 'Camille Martin' }), 'Vous');
  assert.equal(authorLabel({ ownedByMe: false, ownerName: 'Agence Fleurs' }), 'Agence Fleurs');
  assert.equal(authorLabel({ ownedByMe: null, ownerName: null }), '—');
  assert.equal(isDriveSort('taille'), true);
  assert.equal(isDriveSort('poids'), false);
});

test('aperçu : PDF et fichiers Google en PDF, éditeur Aumatly pour documents et tableurs', () => {
  assert.equal(previewable('application/pdf'), true);
  assert.equal(previewable('application/vnd.google-apps.presentation'), true);
  assert.equal(previewable('image/jpeg'), false);
  assert.equal(previewable(null), false);
  assert.equal(editorHref({ mimeType: 'application/vnd.google-apps.document', googleId: 'doc-123456789' }), '/dashboard/fichiers/doc/doc-123456789');
  assert.equal(editorHref({ mimeType: 'application/vnd.google-apps.spreadsheet', googleId: 'sheet-12345678' }), '/dashboard/fichiers/sheet/sheet-12345678');
  assert.equal(editorHref({ mimeType: 'application/pdf', googleId: 'pdf-1234567890' }), null);
  assert.equal(driveHref({ webViewLink: null, googleId: 'abc-1234567890' }), 'https://drive.google.com/file/d/abc-1234567890/view');
});
