import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// L'action serveur n'est pas appelée ici : seul le parcours dans l'interface est vérifié.
vi.mock("@/app/(app)/dashboard/tableur/actions", () => ({ createSpreadsheetAction: vi.fn(async () => ({})) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));

import { SpreadsheetPicker, type SpreadsheetChoice } from "@/components/app/spreadsheet-picker";

const choice = (id: string, name: string, over: Partial<SpreadsheetChoice> = {}): SpreadsheetChoice => ({
  id, name, modifiedAt: "2026-10-20T10:00:00.000Z", owner: null, lastEditor: "vous", aumatly: false, ...over,
});

const choices = [
  choice("aumatly-entreprise-01", "Aumatly — Entreprise", { aumatly: true }),
  choice("budget-mariage-2027", "Budget mariages 2027"),
  choice("planning-saison-2027", "Planning saison", { owner: "Camille" }),
  choice("fournisseurs-lyon-01", "Fournisseurs Lyon"),
  choice("devis-archives-2025", "Devis archivés 2025"),
  choice("tableur-photo-0001", "Retouches photo"),
  choice("tableur-video-0002", "Montages vidéo"),
];

describe("SpreadsheetPicker", () => {
  it("met le tableur Aumatly en premier et donne accès à tous les tableurs du Drive, avec recherche", async () => {
    const user = userEvent.setup();
    render(<SpreadsheetPicker choices={choices} selected="tableur-video-0002" />);
    const quick = within(screen.getByRole("navigation", { name: "Vos tableurs" })).getAllByRole("link");
    expect(quick[0]).toHaveTextContent("Aumatly — Entreprise");
    expect(quick.at(-1)).toHaveTextContent("Montages vidéo");
    expect(quick.at(-1)).toHaveAttribute("aria-current", "page");

    await user.click(screen.getByRole("button", { name: /Tous vos tableurs \(7\)/ }));
    const list = screen.getByRole("list", { name: "Tableurs" });
    expect(within(list).getAllByRole("link")).toHaveLength(7);
    expect(within(list).getByText("Partagé")).toBeInTheDocument();
    await user.type(screen.getByRole("searchbox", { name: "Rechercher un tableur" }), "planning");
    expect(within(list).getAllByRole("link")).toHaveLength(1);
    expect(within(list).getByRole("link")).toHaveAttribute("href", "/dashboard/tableur?id=planning-saison-2027");
  });

  it("« Nouveau tableur » demande seulement un nom", async () => {
    const user = userEvent.setup();
    render(<SpreadsheetPicker choices={choices.slice(0, 1)} selected="aumatly-entreprise-01" />);
    await user.click(screen.getByRole("button", { name: "Nouveau tableur" }));
    const dialog = screen.getByRole("dialog", { name: "Nouveau tableur" });
    expect(within(dialog).getByLabelText("Nom du tableur")).toHaveValue("Nouveau tableur");
    expect(within(dialog).getByRole("button", { name: "Créer le tableur" })).toBeEnabled();
  });
});
