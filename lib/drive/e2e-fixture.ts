// Drive d'essai des tests de bout en bout (E2E_FIXTURES=1 seulement) : indexé comme une vraie lecture du Drive, puis
// listé, trié, cherché et dessiné en galaxie par le vrai code. Jamais utilisé ailleurs. À la racine, aucune miniature :
// sans Google, leur demande échouerait (erreur réseau attendue) sur une page que les tests veulent sans erreur.
import type { DriveIndexGoogleFile } from '@/lib/drive/index-service';

const FOLDER = 'application/vnd.google-apps.folder';
const ME = { displayName: 'Camille Martin', me: true };

export const E2E_DRIVE_FILES: DriveIndexGoogleFile[] = [
  { id: 'e2e-dossier-couples', name: 'Couples 2026', mimeType: FOLDER, parents: ['e2e-racine-drive'], modifiedTime: '2026-10-20T09:00:00Z', owners: [ME], lastModifyingUser: ME },
  { id: 'e2e-dossier-lea-thomas', name: 'Léa & Thomas', mimeType: FOLDER, parents: ['e2e-dossier-couples'], modifiedTime: '2026-10-21T09:00:00Z', owners: [ME], lastModifyingUser: ME },
  { id: 'e2e-devis-lea-thomas', name: 'Devis Léa & Thomas.pdf', mimeType: 'application/pdf', parents: ['e2e-dossier-lea-thomas'], size: '245760', modifiedTime: '2026-10-28T15:30:00Z', owners: [ME], lastModifyingUser: ME, hasThumbnail: true },
  { id: 'e2e-photo-seance-essai', name: 'Séance d’essai — sélection.jpg', mimeType: 'image/jpeg', parents: ['e2e-dossier-lea-thomas'], size: '5400000', modifiedTime: '2026-10-30T11:00:00Z', owners: [ME], lastModifyingUser: ME, hasThumbnail: true },
  { id: 'e2e-contrat-lea-thomas', name: 'Contrat Léa & Thomas', mimeType: 'application/vnd.google-apps.document', parents: ['e2e-dossier-lea-thomas'], modifiedTime: '2026-10-29T10:00:00Z', owners: [ME], lastModifyingUser: { displayName: 'Léa Dupont', me: false } },
  { id: 'e2e-tarifs-2026', name: 'Tarifs 2026', mimeType: 'application/vnd.google-apps.spreadsheet', parents: ['e2e-racine-drive'], modifiedTime: '2026-10-15T08:00:00Z', owners: [ME], lastModifyingUser: ME },
  { id: 'e2e-film-teaser', name: 'Teaser mariage.mp4', mimeType: 'video/mp4', parents: ['e2e-racine-drive'], size: '187000000', modifiedTime: '2026-09-02T18:00:00Z', owners: [{ displayName: 'Studio Lumière', me: false }], lastModifyingUser: { displayName: 'Studio Lumière', me: false } },
  { id: 'e2e-inspirations-deco', name: 'Inspirations déco.pdf', mimeType: 'application/pdf', parents: ['e2e-partage-inconnu'], size: '1200000', modifiedTime: '2026-08-12T10:00:00Z', owners: [{ displayName: 'Agence Fleurs', me: false }] },
];
