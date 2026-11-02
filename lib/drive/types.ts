export type DriveIndexItem = {
  id: number;
  googleId: string;
  parentGoogleId: string | null;
  name: string;
  kind: string;
  mimeType: string | null;
  webViewLink: string | null;
  modifiedAt: string | null;
  /** Octets ; pour un dossier, le poids de tout ce qu'il contient (sous-dossiers compris). */
  size: number | null;
  /** Propriétaire du fichier (absent pour un Drive partagé). */
  ownerName: string | null;
  ownedByMe: boolean | null;
  /** Dernière personne à l'avoir modifié. */
  modifiedBy: string | null;
  hasThumbnail: boolean;
  /** Dossier : nombre de fichiers qu'il contient, sous-dossiers compris. */
  childCount?: number;
};

export type DriveIndexStatus = {
  lastSyncAt: string | null;
  lastError: string | null;
  count: number;
  /** Jamais lu, ou lu par une ancienne version d'Aumatly : une lecture complète du Drive est nécessaire. */
  needsFullSync: boolean;
};

export type DriveSyncSummary = {
  mode: 'full' | 'incremental';
  count: number;
};

export type DriveGalaxyData = {
  items: DriveIndexItem[];
  /** Nombre total d'éléments du Drive (la galaxie peut n'en montrer qu'une partie). */
  total: number;
};
