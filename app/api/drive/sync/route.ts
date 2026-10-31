import { NextResponse } from "next/server";

import { requireTeam } from "@/lib/team";
import { googleAccessForTeam, GoogleConnectionError } from "@/lib/google/connection";
import * as driveApi from "@/lib/google/drive-api";

export const dynamic = "force-dynamic";

const ARTS = [
  "linear-gradient(135deg, var(--tactile-violet), var(--tactile-cyan))",
  "linear-gradient(135deg, var(--tactile-pink), var(--tactile-orange))",
  "linear-gradient(135deg, var(--tactile-green), var(--tactile-teal))",
  "linear-gradient(135deg, var(--tactile-indigo), var(--tactile-magenta))",
  "linear-gradient(135deg, var(--tactile-blue), var(--tactile-iris))",
];
const VARIANTS = ["light", "light", "stack", "dark", "light"] as const;

function formatDate(value?: string) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" }).format(date);
}

function formatBytes(value?: string) {
  if (!value) return "—";
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes === 0) return "0 o";
  const units = ["o", "Ko", "Mo", "Go", "To"];
  const exponent = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const amount = bytes / 1024 ** exponent;
  return `${amount.toFixed(amount >= 10 || exponent === 0 ? 0 : 1)} ${units[exponent]}`;
}

function typeLabel(mimeType?: string) {
  if (!mimeType) return "Fichier";
  if (mimeType.includes("pdf")) return "PDF";
  if (mimeType.includes("spreadsheet") || mimeType.includes("excel")) return "Tableur";
  if (mimeType.includes("document") || mimeType.includes("word")) return "Document";
  if (mimeType.includes("image")) return "Image";
  if (mimeType.includes("folder")) return "Dossier";
  return "Fichier";
}

export async function GET() {
  const { team } = await requireTeam();

  let access;
  try {
    access = await googleAccessForTeam(team.id, "drive");
  } catch (caught) {
    const message =
      caught instanceof GoogleConnectionError
        ? "Connectez votre Google Drive pour synchroniser vos dossiers."
        : caught instanceof Error
          ? caught.message
          : "Google Drive non connecté.";
    return NextResponse.json({ folders: [], connected: false, demo: false, error: message });
  }

  try {
    const folders = await driveApi.listDriveFolders(access.accessToken);
    const mapped = await Promise.all(
      folders.slice(0, 24).map(async (folder, index) => {
        let files: driveApi.DriveFile[] = [];
        try {
          files = await driveApi.listDriveFiles(access.accessToken, {
            folderId: folder.id,
            pageSize: 100,
          });
        } catch {
          files = [];
        }
        return {
          id: folder.id,
          name: folder.name,
          variant: VARIANTS[index % VARIANTS.length],
          art: ARTS[index % ARTS.length],
          count: `${files.length} fichier${files.length > 1 ? "s" : ""}`,
          files: files.map((file) => {
            const openUrl = file.webViewLink ?? `https://drive.google.com/file/d/${file.id}/view`;
            const downloadUrl = file.webContentLink ?? `https://drive.google.com/uc?export=download&id=${file.id}`;
            return {
              id: file.id,
              name: file.name,
              type: typeLabel(file.mimeType),
              size: formatBytes(file.size),
              date: formatDate(file.modifiedTime ?? file.createdTime),
              source: "Google Drive",
              url: openUrl,
              openUrl,
              downloadUrl,
            };
          }),
          subfolders: [],
        };
      }),
    );

    return NextResponse.json({ folders: mapped, connected: true, demo: false });
  } catch (caught) {
    if (caught instanceof driveApi.GoogleDriveApiError && caught.status === 403) {
      return NextResponse.json({ folders: [], connected: true, demo: false, needsScopeUpdate: true });
    }
    const message = caught instanceof Error ? caught.message : "Google Drive indisponible.";
    return NextResponse.json({ folders: [], connected: true, demo: false, error: message });
  }
}
