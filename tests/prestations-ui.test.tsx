import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const actions = vi.hoisted(() => ({
  savePrestationAction: vi.fn(async (_state: unknown, _form: FormData) => ({ success: "Prestation ajoutée à la bibliothèque.", id: 9, at: 1 })),
  duplicatePrestationAction: vi.fn(async () => ({ success: "Copie créée : ajustez-la puis enregistrez.", id: 3, at: 2 })),
  removePrestationAction: vi.fn(async () => ({ success: "Prestation retirée de la bibliothèque.", at: 3 })),
  uploadPrestationFileAction: vi.fn(async () => ({ attachment: { name: "plaquette.pdf", url: "https://drive.google.com/file/d/plaquette0001/view", driveFileId: "plaquette0001", mimeType: "application/pdf" } })),
}));
vi.mock("@/app/(app)/dashboard/tarifs/actions", () => actions);

import { PrestationLibrary } from "@/components/app/prestations/prestation-library";
import type { PrestationValue } from "@/components/app/prestations/prestation-dialog";

const photo: PrestationValue = {
  id: 1, name: "Reportage photo", category: "Photo", description: "Préparatifs, cérémonie, soirée.", priceCents: 120_000, unit: "forfait", vatRate: 20,
  durationMinutes: 480, defaultQuantity: null, variants: [{ name: "Journée complète", priceCents: 150_000 }], options: [{ name: "Drone", priceCents: 18_000 }, { name: "Album", priceCents: 25_000 }],
  conditions: "Acompte de 30 %.", attachments: [{ name: "Galerie", url: "https://exemple.fr/galerie" }],
};
const menu: PrestationValue = { ...photo, id: 2, name: "Menu Prestige", category: null, priceCents: 8_500, unit: "par personne", vatRate: 10, durationMinutes: null, defaultQuantity: 100, variants: [], options: [], conditions: null, attachments: [], description: null };

describe("Prestations", () => {
  beforeEach(() => vi.clearAllMocks());

  it("chaque prestation en carte, rangée par catégorie, avec son prix, sa durée, ses formules et options", () => {
    render(<PrestationLibrary items={[photo, menu]} categories={["Photo"]} canEdit />);
    const photoGroup = screen.getByRole("region", { name: "Photo" });
    const card = within(photoGroup).getByRole("heading", { name: "Reportage photo" }).closest("li")!;
    expect(within(card).getByText("Reportage photo")).toBeInTheDocument();
    expect(card.textContent).toMatch(/1\s200,00\s€ HT/);
    expect(card.textContent).toContain("/ forfait · TVA 20 %");
    expect(within(card).getByText("8 h")).toBeInTheDocument();
    expect(within(card).getByText("1 formule")).toBeInTheDocument();
    expect(within(card).getByText("2 options")).toBeInTheDocument();
    expect(within(card).getByText("1 fichier")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Sans catégorie" })).getByText("× 100")).toBeInTheDocument();
  });

  it("recherche et filtre par catégorie", async () => {
    const user = userEvent.setup();
    render(<PrestationLibrary items={[photo, menu]} categories={["Photo"]} canEdit />);
    await user.click(screen.getByRole("button", { name: "Sans catégorie" }));
    expect(screen.queryByText("Reportage photo")).not.toBeInTheDocument();
    expect(screen.getByText("Menu Prestige")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Toutes" }));
    await user.type(screen.getByRole("searchbox", { name: "Rechercher une prestation" }), "ceremonie");
    expect(screen.getByText("Reportage photo")).toBeInTheDocument();
    expect(screen.queryByText("Menu Prestige")).not.toBeInTheDocument();
  });

  it("« + Nouvelle prestation » : la fiche structurée, formules et options comprises", async () => {
    const user = userEvent.setup();
    render(<PrestationLibrary items={[photo]} categories={["Photo"]} canEdit />);
    await user.click(screen.getByRole("button", { name: "Nouvelle prestation" }));
    const dialog = screen.getByRole("dialog", { name: "Nouvelle prestation" });
    for (const section of ["L’essentiel", "Prix et facturation", "Formules", "Options", "Conditions", "Images et documents"]) {
      expect(within(dialog).getByRole("heading", { name: section })).toBeInTheDocument();
    }
    await user.type(within(dialog).getByLabelText("Nom de la prestation"), "Animation DJ");
    await user.type(within(dialog).getByLabelText("Catégorie"), "Musique");
    await user.type(within(dialog).getByLabelText("Prix HT (€)"), "900");
    await user.click(within(dialog).getByRole("button", { name: "Ajouter une formule" }));
    await user.type(within(dialog).getByLabelText("Formule 1"), "Soirée jusqu’à 4 h");
    await user.type(within(dialog).getByLabelText("Prix HT (€) de formule 1"), "1200");
    await user.click(within(dialog).getByRole("button", { name: "Ajouter une option" }));
    await user.type(within(dialog).getByLabelText("Option 1"), "Jeux de lumière");
    await user.type(within(dialog).getByLabelText("Prix HT (€) de option 1"), "150");
    await user.type(within(dialog).getByLabelText("Heures"), "6");
    await user.click(within(dialog).getByRole("button", { name: "Ajouter à la bibliothèque" }));
    expect(actions.savePrestationAction).toHaveBeenCalledTimes(1);
    const form = actions.savePrestationAction.mock.calls[0]![1];
    expect(form.get("name")).toBe("Animation DJ");
    expect(form.get("category")).toBe("Musique");
    expect(form.get("price")).toBe("900");
    expect(form.get("unit")).toBe("forfait");
    expect(form.get("durationHours")).toBe("6");
    expect(JSON.parse(String(form.get("variants")))).toEqual([{ name: "Soirée jusqu’à 4 h", price: "1200" }]);
    expect(JSON.parse(String(form.get("options")))).toEqual([{ name: "Jeux de lumière", price: "150" }]);
    expect(await screen.findByText("Prestation ajoutée à la bibliothèque.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Nouvelle prestation" })).not.toBeInTheDocument();
  });

  it("modifier reprend la fiche ; un fichier joint part dans le Drive", async () => {
    const user = userEvent.setup();
    render(<PrestationLibrary items={[photo]} categories={["Photo"]} canEdit />);
    await user.click(screen.getByRole("button", { name: "Modifier Reportage photo" }));
    const dialog = screen.getByRole("dialog", { name: "Modifier « Reportage photo »" });
    expect(within(dialog).getByLabelText("Nom de la prestation")).toHaveValue("Reportage photo");
    expect(within(dialog).getByLabelText("Prix HT (€)")).toHaveValue("1200,00");
    expect(within(dialog).getByLabelText("Formule 1")).toHaveValue("Journée complète");
    expect(within(dialog).getByLabelText("Heures")).toHaveValue(8);
    const file = new File(["%PDF"], "plaquette.pdf", { type: "application/pdf" });
    await user.upload(dialog.querySelector('input[type="file"]') as HTMLInputElement, file);
    expect(await within(dialog).findByRole("link", { name: "plaquette.pdf" })).toHaveAttribute("href", "https://drive.google.com/file/d/plaquette0001/view");
    await user.click(within(dialog).getByRole("button", { name: "Enregistrer" }));
    const form = actions.savePrestationAction.mock.calls[0]![1];
    expect(form.get("id")).toBe("1");
    expect(JSON.parse(String(form.get("attachments")))).toHaveLength(2);
  });

  it("retirer demande confirmation ; sans droit de modifier, pas de bouton", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<PrestationLibrary items={[photo]} categories={["Photo"]} canEdit />);
    await user.click(screen.getByRole("button", { name: "Retirer Reportage photo" }));
    const confirm = screen.getByRole("alertdialog", { name: "Retirer « Reportage photo » ?" });
    expect(actions.removePrestationAction).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole("button", { name: "Retirer" }));
    expect(actions.removePrestationAction).toHaveBeenCalledTimes(1);
    unmount();
    render(<PrestationLibrary items={[photo]} categories={["Photo"]} canEdit={false} />);
    expect(screen.queryByRole("button", { name: "Nouvelle prestation" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Modifier Reportage photo" })).not.toBeInTheDocument();
  });

  it("bibliothèque vide : un état qui dit quoi faire", () => {
    render(<PrestationLibrary items={[]} categories={[]} canEdit />);
    expect(screen.getByText("Aucune prestation pour l’instant")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ajouter ma première prestation" })).toBeInTheDocument();
  });
});
