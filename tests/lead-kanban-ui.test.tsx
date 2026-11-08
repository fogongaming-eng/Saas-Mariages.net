import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const updateLeadStatus = vi.fn();
vi.mock("@/app/(app)/dashboard/actions", () => ({ updateLeadStatus: (...args: unknown[]) => updateLeadStatus(...args) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));

import { LeadKanban, type KanbanLead } from "@/components/app/lead-kanban";

const leads: KanbanLead[] = [{ id: 1, coupleName: "Léa et Tom", status: "nouveau", weddingDate: "2027-06-12", location: "Lyon", guests: 120 }];
const column = (name: string) => screen.getByRole("region", { name });

describe("Pipeline de l’accueil", () => {
  beforeEach(() => updateLeadStatus.mockReset());

  it("plus de liste déroulante : un menu « Déplacer » propose les autres étapes", async () => {
    const user = userEvent.setup();
    render(<LeadKanban leads={leads} />);
    expect(screen.queryByRole("combobox")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Déplacer Léa et Tom" }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).queryByRole("menuitem", { name: "Nouveau" })).toBeNull();
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Répondu", "Rendez-vous", "Devis", "Signé", "Perdu"]);
  });

  it("un choix déplace la carte tout de suite et l’enregistre", async () => {
    updateLeadStatus.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    render(<LeadKanban leads={leads} />);
    await user.click(screen.getByRole("button", { name: "Déplacer Léa et Tom" }));
    await user.click(await screen.findByRole("menuitem", { name: "Devis" }));
    expect(within(column("Devis")).getByText("Léa et Tom")).toBeInTheDocument();
    expect(updateLeadStatus).toHaveBeenCalledWith("1", "devis");
  });

  it("refus du serveur : la carte revient à sa place et le message s’affiche", async () => {
    updateLeadStatus.mockResolvedValue({ ok: false, error: "Le statut n’a pas pu être enregistré." });
    const user = userEvent.setup();
    render(<LeadKanban leads={leads} />);
    await user.click(screen.getByRole("button", { name: "Déplacer Léa et Tom" }));
    await user.click(await screen.findByRole("menuitem", { name: "Signé" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Le statut n’a pas pu être enregistré.");
    expect(within(column("Nouveau")).getByText("Léa et Tom")).toBeInTheDocument();
  });
});
