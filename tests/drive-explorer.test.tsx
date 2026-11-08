import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DriveIndexItem } from "@/lib/drive/types";

let nextId = 1;
const item = (googleId: string, name: string, over: Partial<DriveIndexItem> = {}): DriveIndexItem => ({
  id: nextId++, googleId, parentGoogleId: null, name, kind: "doc", mimeType: null, webViewLink: null,
  modifiedAt: "2026-10-01T10:00:00.000Z", size: null, ownerName: "Camille Martin", ownedByMe: true, modifiedBy: "Camille Martin",
  hasThumbnail: false, ...over,
});

const ROOT_ITEMS = [
  item("dossier-couples-0001", "Couples 2026", { kind: "folder", size: 5_645_760, childCount: 3, modifiedAt: "2026-10-20T09:00:00.000Z" }),
  item("devis-lea-thomas-pdf", "Devis Léa.pdf", { kind: "pdf", mimeType: "application/pdf", size: 245_760, modifiedAt: "2026-10-28T15:30:00.000Z" }),
  item("teaser-mariage-mp4-01", "Teaser.mp4", { kind: "video", mimeType: "video/mp4", size: 187_000_000, ownedByMe: false, ownerName: "Studio Lumière" }),
  item("album-photos-0000001", "Album.jpg", { kind: "image", mimeType: "image/jpeg", size: 5_400_000, hasThumbnail: true, modifiedAt: "2026-10-30T11:00:00.000Z" }),
];
const INSIDE = [
  item("contrat-lea-thomas-doc", "Contrat Léa & Thomas", { mimeType: "application/vnd.google-apps.document", parentGoogleId: "dossier-couples-0001" }),
];

const actions = vi.hoisted(() => ({
  driveIndexStatusAction: vi.fn(),
  listDriveIndexAction: vi.fn(),
  refreshDriveIndexAction: vi.fn(),
  syncDriveIndexAction: vi.fn(),
  searchDriveIndexAction: vi.fn(),
  galaxyDriveIndexAction: vi.fn(),
  folderPathAction: vi.fn(),
}));
vi.mock("@/app/(app)/dashboard/drive-index/actions", () => actions);
vi.mock("@/app/(app)/dashboard/fichiers/actions", () => ({
  createFichierDocumentAction: vi.fn(async () => ({})),
  createFichierFolderAction: vi.fn(async () => ({})),
  createFichierSheetAction: vi.fn(async () => ({})),
  deleteFichierAction: vi.fn(async () => ({})),
  renameFichierAction: vi.fn(async () => ({})),
}));
vi.mock("@/components/app/drive-suggestions", () => ({ DriveSuggestions: () => null }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));

import { DriveExplorer } from "@/components/app/drive-explorer";

const status = { lastSyncAt: new Date().toISOString(), lastError: null, count: 5, needsFullSync: false };

beforeEach(() => {
  window.localStorage.clear();
  actions.driveIndexStatusAction.mockResolvedValue({ ok: true, status });
  actions.listDriveIndexAction.mockImplementation(async (parent: string | null) => ({ ok: true, items: parent ? INSIDE : ROOT_ITEMS }));
  actions.refreshDriveIndexAction.mockResolvedValue({ ok: true, changed: 0 });
  actions.syncDriveIndexAction.mockResolvedValue({ ok: true, mode: "incremental", count: 0 });
  actions.searchDriveIndexAction.mockResolvedValue({ ok: true, items: [] });
  actions.galaxyDriveIndexAction.mockResolvedValue({ ok: true, items: [...ROOT_ITEMS, ...INSIDE], total: 5 });
  actions.folderPathAction.mockResolvedValue({ ok: true, path: [] });
});

const rows = () => within(screen.getByRole("list", { name: "Fichiers" })).getAllByRole("listitem");

describe("Fichiers", () => {
  it("en-tête : « Fichiers », une phrase d’état, un seul bouton principal « Nouveau » (dossier, document, tableur)", async () => {
    const user = userEvent.setup();
    render(<DriveExplorer />);
    expect(screen.getByRole("heading", { level: 1, name: "Fichiers" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/^5 éléments dans votre Drive, à jour/)).toBeInTheDocument());
    expect(screen.queryByText(/espace fichiers/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Actualiser" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Nouveau" }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).getAllByRole("menuitem").map((entry) => entry.textContent)).toEqual(["Dossier", "Document", "Tableur"]);
    await user.click(within(menu).getByRole("menuitem", { name: "Dossier" }));
    expect(screen.getByPlaceholderText("Nom du dossier")).toBeInTheDocument();
  });

  it("liste les fichiers avec auteur, date et poids ; un clic sur une colonne trie, les dossiers restent en tête", async () => {
    const user = userEvent.setup();
    render(<DriveExplorer />);
    await waitFor(() => expect(rows()).toHaveLength(4));
    expect(rows().map((row) => row.textContent)).toEqual([
      expect.stringContaining("Couples 2026"), expect.stringContaining("Album.jpg"), expect.stringContaining("Devis Léa.pdf"), expect.stringContaining("Teaser.mp4"),
    ]);
    expect(rows()[0]).toHaveTextContent("5,4 Mo");
    expect(rows()[3]).toHaveTextContent("Studio Lumière");
    await user.click(screen.getByRole("button", { name: /^Taille/ }));
    expect(rows().map((row) => row.textContent?.match(/Couples 2026|Album\.jpg|Devis Léa\.pdf|Teaser\.mp4/)?.[0])).toEqual(["Couples 2026", "Teaser.mp4", "Album.jpg", "Devis Léa.pdf"]);
    expect(screen.getByRole("combobox", { name: /Trier par/ })).toHaveValue("taille");
    // Ouvrir un dossier : ses fichiers s'affichent (pas seulement les sous-dossiers).
    await user.click(within(rows()[0]!).getAllByRole("button")[0]!);
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(rows()[0]).toHaveTextContent("Contrat Léa & Thomas");
    expect(within(screen.getByRole("navigation", { name: "Chemin du dossier" })).getByRole("button", { name: "Couples 2026" })).toBeInTheDocument();
  });

  it("un fichier s’ouvre en aperçu dans Aumatly (PDF lu par Aumatly), avec ses informations et Drive à côté", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => new Response("%PDF-1.7", { headers: { "content-type": "application/pdf" } }));
    vi.stubGlobal("fetch", fetchMock);
    URL.createObjectURL = vi.fn(() => "blob:apercu-devis");
    URL.revokeObjectURL = vi.fn();
    render(<DriveExplorer />);
    await waitFor(() => expect(rows()).toHaveLength(4));
    await user.click(screen.getByRole("button", { name: /^Devis Léa\.pdf/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Propriétaire : Vous/)).toBeInTheDocument();
    expect(await within(dialog).findByTitle("Aperçu de Devis Léa.pdf")).toHaveAttribute("src", "blob:apercu-devis");
    expect(fetchMock).toHaveBeenCalledWith("/api/drive/apercu/devis-lea-thomas-pdf", expect.anything());
    expect(within(dialog).getByRole("link", { name: /Ouvrir dans Drive/ })).toHaveAttribute("href", "https://drive.google.com/file/d/devis-lea-thomas-pdf/view");
    vi.unstubAllGlobals();
  });

  it("galerie et galaxie : les mêmes fichiers, en vignettes ou en astres, et le choix est retenu", async () => {
    const user = userEvent.setup();
    render(<DriveExplorer />);
    await waitFor(() => expect(rows()).toHaveLength(4));
    await user.click(screen.getByRole("radio", { name: "Galerie" }));
    expect(screen.getByRole("radio", { name: "Galerie" })).toHaveAttribute("aria-checked", "true");
    expect(document.querySelector('img[src="/api/drive/miniature/album-photos-0000001"]')).not.toBeNull();
    await user.click(screen.getByRole("radio", { name: "Galaxie" }));
    expect(await screen.findByRole("img", { name: /Galaxie de vos fichiers : 5 éléments/ })).toBeInTheDocument();
    expect(screen.getByLabelText("Légende")).toHaveTextContent("Vidéo");
    expect(JSON.parse(window.localStorage.getItem("aumatly:fichiers") ?? "{}")).toMatchObject({ view: "galaxie" });
  });

  it("Drive pas relié : le dit, propose de le relier, et ne reste pas sur « Chargement… »", async () => {
    actions.driveIndexStatusAction.mockResolvedValue({ ok: true, status: { lastSyncAt: null, lastError: null, count: 0, needsFullSync: true } });
    actions.syncDriveIndexAction.mockResolvedValue({ ok: false, error: "Connectez votre Google Drive pour synchroniser vos dossiers.", google: true });
    render(<DriveExplorer />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Connectez votre Google Drive");
    expect(within(alert).getByRole("link", { name: "Relier Google Drive" })).toHaveAttribute("href", "/api/google/start");
    await waitFor(() => expect(screen.queryByText("Chargement…")).not.toBeInTheDocument());
    expect(actions.syncDriveIndexAction).toHaveBeenCalledWith(true);
  });
});
