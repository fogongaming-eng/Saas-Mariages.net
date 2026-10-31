export type DriveIndexItem = {
  id: number;
  googleId: string;
  name: string;
  kind: string;
  mimeType: string | null;
  webViewLink: string | null;
  modifiedAt: string | null;
};

export type DriveIndexStatus = {
  lastSyncAt: string | null;
  lastError: string | null;
  count: number;
};

export type DriveSyncSummary = {
  mode: 'full' | 'incremental';
  count: number;
};