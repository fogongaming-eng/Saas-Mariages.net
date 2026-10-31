import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { FilesPage } from "@/components/app/files-page";

const DRIVE_PAYLOAD = {
  folders: [
    {
      id: "folder-1",
      name: "Dossier Drive",
      variant: "light",
      art: "linear-gradient(135deg, var(--tactile-violet), var(--tactile-cyan))",
      count: "1 fichier",
      files: [
        {
          id: "file-1",
          name: "contrat.pdf",
          type: "PDF",
          size: "1 Ko",
          date: "01/01/2026",
          source: "Google Drive",
          url: "https://drive.google.com/file/d/file-1/view",
        },
      ],
      subfolders: [],
    },
  ],
  connected: true,
  demo: false,
};

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => DRIVE_PAYLOAD,
    }),
  );
});

describe("FilesPage", () => {
  it("renders the connected Drive folders", async () => {
    render(<FilesPage />);
    expect(await screen.findByText("Fichiers & Dossiers")).toBeInTheDocument();
    expect(await screen.findByText("Dossier Drive")).toBeInTheDocument();
  });

  it("opens the modal with file list when a folder is clicked", async () => {
    const user = userEvent.setup();
    render(<FilesPage />);
    await user.click(await screen.findByText("Dossier Drive"));
    const dialog = await screen.findByRole("dialog");
    expect(screen.getByText("contrat.pdf")).toBeInTheDocument();
    expect(screen.getAllByText("Télécharger")).toHaveLength(1);
    expect(screen.getAllByText("Ouvrir dans Drive")).toHaveLength(1);
    expect(dialog).toBeInTheDocument();
  });

  it("closes the modal via the close button", async () => {
    const user = userEvent.setup();
    render(<FilesPage />);
    await user.click(await screen.findByText("Dossier Drive"));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Fermer" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows the Drive connection state when not connected", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ folders: [], connected: false, demo: false }),
      }),
    );
    render(<FilesPage />);
    expect(
      await screen.findByText("Connectez votre Google Drive pour synchroniser vos dossiers"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Connecter Google Drive/i })).toHaveAttribute(
      "href",
      "/api/google/sign-in?services=drive",
    );
  });
});
