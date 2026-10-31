import type { TactileFolderVariant } from "@/components/ui/tactile-folder";

export type DriveSyncFile = {
  id: string;
  name: string;
  type: string;
  size: string;
  date: string;
  source: string;
  url?: string;
  openUrl?: string;
  downloadUrl?: string;
};

export type DriveSyncFolder = {
  id: string;
  name: string;
  variant: TactileFolderVariant;
  art: string;
  count: string;
  files: DriveSyncFile[];
  subfolders?: string[];
};

export type DriveSyncResult = DriveSyncFolder[] & {
  folders: DriveSyncFolder[];
  demo: boolean;
  connected: boolean;
  error?: string;
  needsScopeUpdate?: boolean;
};

export const DEMO_FOLDERS: DriveSyncFolder[] = [];
export const SEED_FOLDERS = DEMO_FOLDERS;
export const demoFolders = DEMO_FOLDERS;
export const seedFolders = DEMO_FOLDERS;

function makeResult(folders: DriveSyncFolder[], demo: boolean, connected: boolean, error?: string, needsScopeUpdate?: boolean): DriveSyncResult {
  const result = folders as DriveSyncResult;
  result.folders = folders;
  result.demo = demo;
  result.connected = connected;
  if (error) result.error = error;
  if (needsScopeUpdate) result.needsScopeUpdate = needsScopeUpdate;
  return result;
}

export async function syncDriveFolders(): Promise<DriveSyncResult> {
  try {
    if (typeof fetch !== "function") {
      throw new Error("Fetch indisponible");
    }
    const response = await fetch("/api/drive/sync", {
      method: "GET",
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error(`Google Drive indisponible (HTTP ${response.status})`);
    }
    const payload = (await response.json()) as {
      folders?: DriveSyncFolder[];
      demo?: boolean;
      connected?: boolean;
      error?: string;
      needsScopeUpdate?: boolean;
    };
    const folders = Array.isArray(payload?.folders) ? payload.folders : [];
    return makeResult(folders, Boolean(payload?.demo), Boolean(payload?.connected), payload?.error, payload?.needsScopeUpdate);
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : "Google Drive hors-ligne";
    return makeResult([], false, false, message);
  }
}
