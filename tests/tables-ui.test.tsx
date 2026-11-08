import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const actions = vi.hoisted(() => ({
  createTableAction: vi.fn(async (_state: unknown, _form: FormData) => ({})),
  createTemplateAction: vi.fn(async (_: unknown, form: FormData) => ({ template: { id: 41, name: String(form.get("name")), columns: String(form.get("columns")).split("\n") } })),
  deleteTemplateAction: vi.fn(async () => ({ ok: true })),
  acceptProposalAction: vi.fn(async () => ({ success: "Tableau « Suivi des clients » créé : il se met à jour tout seul.", openId: "cree-0001-drive-aumatly" })),
  declineProposalAction: vi.fn(async () => ({ success: "C’est noté." })),
  renameTableAction: vi.fn(async () => ({ success: "Tableau renommé." })),
  trashTableAction: vi.fn(async () => ({ success: "Tableau placé dans la corbeille de votre Google Drive (récupérable pendant 30 jours)." })),
}));
vi.mock("@/app/(app)/dashboard/tableur/actions", () => actions);
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));

import { TablesPicker } from "@/components/app/tables/tables-picker";
import { TablesBrowser, modifiedLabel } from "@/components/app/tables/tables-browser";
import type { PrefillSource } from "@/components/app/tables/new-table-dialog";

const sources: PrefillSource[] = [
  { source: "clients", title: "Suivi des clients", tab: "Clients", one: "client", many: "clients", none: "aucun client pour l’instant", description: "Vos clients.", count: 12 },
  { source: "devis", title: "Suivi des devis", tab: "Devis", one: "devis", many: "devis", none: "aucun devis pour l’instant", description: "Vos devis.", count: 0 },
];
const tables = [
  { id: "aumatly-entreprise-0001", name: "Aumatly — Entreprise", modifiedAt: "2026-11-07T08:05:00.000Z", owner: null, lastEditor: "Camille", aumatly: true, managed: null },
  { id: "cree-0001-drive-aumatly", name: "Suivi des clients", modifiedAt: "2026-11-03T15:00:00.000Z", owner: null, lastEditor: null, aumatly: false, managed: { source: "clients" as const, syncedAt: "2026-11-07T08:00:00.000Z", error: null } },
  { id: "partage-0001-budget-mariage", name: "Budget mariage", modifiedAt: null, owner: "Léa", lastEditor: null, aumatly: false, managed: null },
];
const props = { tables, proposals: [], sources, templates: [], canManage: true, notice: null, now: "2026-11-07T12:00:00.000Z" };

describe("Tableur : « Tous les tableaux »", () => {
  it("le bouton ouvre un panneau avec la recherche, « + Nouveau tableau » et la liste", async () => {
    const user = userEvent.setup();
    render(<TablesPicker><TablesBrowser {...props} /></TablesPicker>);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Tous les tableaux" }));
    const panel = await screen.findByRole("dialog", { name: "Tous les tableaux" });
    expect(within(panel).getByRole("searchbox", { name: "Rechercher un tableau" })).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Nouveau tableau" })).toBeInTheDocument();
    expect(within(within(panel).getByRole("region", { name: "Vos tableaux" })).getAllByRole("listitem")).toHaveLength(3);
  });
});

describe("Tableaux", () => {
  beforeEach(() => vi.clearAllMocks());

  it("une ligne par tableau, l’une au-dessus de l’autre : logo, nom, date, et ce qu’Aumatly en fait", () => {
    render(<TablesBrowser {...props} />);
    const list = within(screen.getByRole("region", { name: "Vos tableaux" })).getByRole("list");
    expect(list.className, "liste verticale, pas une grille de tuiles").not.toMatch(/grid/);
    const files = within(list).getAllByRole("listitem");
    expect(files).toHaveLength(3);
    expect(files.map((file) => file.getAttribute("aria-labelledby") && document.getElementById(file.getAttribute("aria-labelledby")!)?.textContent)).toEqual(["Aumatly — Entreprise", "Suivi des clients", "Budget mariage"]);
    expect(within(files[0]!).getByRole("link", { name: /Aumatly — Entreprise/ })).toHaveAttribute("href", "/dashboard/tableur?id=aumatly-entreprise-0001");
    expect(within(files[0]!).getByText("Modifié aujourd’hui à 09:05 par Camille")).toBeInTheDocument();
    expect(within(files[0]!).getByText("Rempli par Aumatly")).toBeInTheDocument();
    expect(within(files[1]!).getByText("Tenu à jour")).toBeInTheDocument();
    expect(within(files[2]!).getByText("Partagé")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Actions pour Suivi des clients" })).toBeInTheDocument();
  });

  it("la recherche filtre par nom, sans tenir compte des accents", async () => {
    const user = userEvent.setup();
    render(<TablesBrowser {...props} />);
    await user.type(screen.getByRole("searchbox", { name: "Rechercher un tableau" }), "suivi");
    expect(within(screen.getByRole("region", { name: "Vos tableaux" })).getAllByRole("listitem")).toHaveLength(1);
    await user.clear(screen.getByRole("searchbox", { name: "Rechercher un tableau" }));
    await user.type(screen.getByRole("searchbox", { name: "Rechercher un tableau" }), "zzz");
    expect(screen.getByText("Aucun tableau ne correspond à « zzz »." )).toBeInTheDocument();
  });

  it("« + Nouveau tableau » : vide par défaut, préremplissage au choix, tenu à jour si on le veut", async () => {
    const user = userEvent.setup();
    render(<TablesBrowser {...props} />);
    await user.click(screen.getByRole("button", { name: "Nouveau tableau" }));
    const dialog = screen.getByRole("dialog", { name: "Nouveau tableau" });
    expect(within(dialog).getByLabelText("Nom du tableau")).toHaveValue("Nouveau tableau");
    expect(within(dialog).getByRole("radio", { name: /^Vide/ })).toBeChecked();
    expect(within(dialog).queryByLabelText(/Le tenir à jour automatiquement/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("radio", { name: /Clients/ }));
    expect(within(dialog).getByText("12 clients")).toBeInTheDocument();
    expect(within(dialog).getByText("aucun devis pour l’instant")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Nom du tableau")).toHaveValue("Suivi des clients");
    expect(within(dialog).getByRole("checkbox", { name: /Le tenir à jour automatiquement/ })).toBeChecked();
    await user.click(within(dialog).getByRole("button", { name: "Créer le tableau" }));
    expect(actions.createTableAction).toHaveBeenCalledTimes(1);
    const form = actions.createTableAction.mock.calls[0]![1];
    expect(form.get("name")).toBe("Suivi des clients");
    expect(form.get("prefill")).toBe("source:clients");
    expect(form.get("keepUpdated")).toBe("on");
  });

  it("un modèle de préremplissage se crée depuis le dialogue, puis sert aussitôt", async () => {
    const user = userEvent.setup();
    render(<TablesBrowser {...props} />);
    await user.click(screen.getByRole("button", { name: "Nouveau tableau" }));
    await user.click(screen.getByRole("button", { name: /Créer un modèle de préremplissage/ }));
    const dialog = screen.getByRole("dialog", { name: "Nouveau modèle de préremplissage" });
    await user.type(within(dialog).getByLabelText("Nom du modèle"), "Plan de table");
    await user.type(within(dialog).getByLabelText("Colonnes"), "Table{Enter}Invité{Enter}Menu");
    await user.click(within(dialog).getByRole("button", { name: "Enregistrer le modèle" }));
    const back = await screen.findByRole("dialog", { name: "Nouveau tableau" });
    expect(within(back).getByRole("radio", { name: /Plan de table/ })).toBeChecked();
    expect(within(back).getByText("Table · Invité · Menu")).toBeInTheDocument();
    expect(within(back).getByLabelText("Nom du tableau")).toHaveValue("Plan de table");
    await user.click(within(back).getByRole("button", { name: "Supprimer le modèle Plan de table" }));
    expect(actions.deleteTemplateAction).toHaveBeenCalledWith(41);
    expect(await within(back).findByRole("radio", { name: /^Vide/ })).toBeChecked();
  });

  it("« Voulez-vous créer… ? » : rien n’est créé sans « Créer le tableau », puis le tableau s’ouvre d’un lien", async () => {
    const user = userEvent.setup();
    render(<TablesBrowser {...props} proposals={[{ source: "clients", title: "Suivi des clients", count: 12, countLabel: "12 clients", description: "Vos clients." }]} />);
    const proposals = screen.getByRole("region", { name: "Propositions d’Aumatly" });
    expect(within(proposals).getByText("Voulez-vous créer le tableau « Suivi des clients » ?")).toBeInTheDocument();
    expect(actions.acceptProposalAction).not.toHaveBeenCalled();
    await user.click(within(proposals).getByRole("button", { name: "Créer le tableau" }));
    expect(actions.acceptProposalAction).toHaveBeenCalledWith("clients");
    expect(await screen.findByRole("link", { name: "Ouvrir le tableau" })).toHaveAttribute("href", "/dashboard/tableur?id=cree-0001-drive-aumatly");
  });

  it("« Non merci », et pas de proposition pour qui ne gère pas l’espace", async () => {
    const user = userEvent.setup();
    const proposal = { source: "clients" as const, title: "Suivi des clients", count: 12, countLabel: "12 clients", description: "Vos clients." };
    const { unmount } = render(<TablesBrowser {...props} proposals={[proposal]} />);
    await user.click(screen.getByRole("button", { name: "Non merci" }));
    expect(actions.declineProposalAction).toHaveBeenCalledWith("clients");
    unmount();
    render(<TablesBrowser {...props} canManage={false} proposals={[proposal]} />);
    expect(screen.queryByText(/Voulez-vous créer/)).not.toBeInTheDocument();
  });

  it("aucun tableau : un état vide qui dit quoi faire", () => {
    render(<TablesBrowser {...props} tables={[]} />);
    expect(screen.getByText("Aucun tableau pour l’instant")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Créer un tableau" })).toBeInTheDocument();
  });

  it("la date de modification se lit à l’heure de Paris", () => {
    const now = new Date("2026-11-07T23:30:00.000Z");
    expect(modifiedLabel({ modifiedAt: "2026-11-07T23:10:00.000Z", lastEditor: "vous" }, now)).toBe("Modifié aujourd’hui à 00:10 par vous");
    expect(modifiedLabel({ modifiedAt: "2025-03-02T10:00:00.000Z", lastEditor: null }, now)).toBe("Modifié le 2 mars 2025");
    expect(modifiedLabel({ modifiedAt: null, lastEditor: null }, now)).toBe("Date de modification inconnue");
  });
});
