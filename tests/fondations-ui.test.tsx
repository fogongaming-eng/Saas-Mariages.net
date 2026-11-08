import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { Inbox } from "lucide-react";

vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/clients" }));

import { PageHeader } from "@/components/app/page-header";
import { SectionTabs } from "@/components/app/section-tabs";
import { EmptyState } from "@/components/ui/empty-state";
import { ListRow } from "@/components/app/list-row";
import { StatCard } from "@/components/app/stat-card";

describe("Fondations visuelles", () => {
  it("en-tête : un titre, une phrase, les actions à droite, sans couleur écrite en dur", () => {
    render(
      <PageHeader title="Demandes" description="Toutes vos demandes, au même endroit.">
        <button type="button">Nouvelle demande</button>
      </PageHeader>,
    );
    const title = screen.getByRole("heading", { level: 1, name: "Demandes" });
    expect(title.className).not.toMatch(/text-white|\[#/);
    expect(screen.getByText("Toutes vos demandes, au même endroit.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nouvelle demande" })).toBeInTheDocument();
  });

  it("onglets soulignés : l’onglet ouvert est marqué, sans cadre autour", () => {
    render(<SectionTabs />);
    const nav = screen.getByRole("navigation", { name: "Demandes" });
    expect(within(nav).getByRole("link", { name: "Clients" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Demandes" })).not.toHaveAttribute("aria-current");
    expect(nav.querySelector(".rounded-xl.border, .bg-card")).toBeNull();
  });

  it("état vide : un titre court, une phrase, une action", () => {
    render(
      <EmptyState icon={Inbox} title="Aucune demande" action={<a href="/dashboard/demandes/nouvelle">Ajouter une demande</a>}>
        Vos demandes arriveront ici.
      </EmptyState>,
    );
    expect(screen.getByText("Aucune demande")).toBeInTheDocument();
    expect(screen.getByText("Vos demandes arriveront ici.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ajouter une demande" })).toHaveAttribute("href", "/dashboard/demandes/nouvelle");
  });

  it("ligne de liste : toute la ligne ouvre le détail, les actions restent à part", () => {
    render(
      <ul>
        <ListRow href="/dashboard/demandes/7" title="Léa et Tom" meta="12 juin 2027, Lyon" actions={<button type="button">Archiver</button>} />
      </ul>,
    );
    const link = screen.getByRole("link", { name: /Léa et Tom/ });
    expect(link).toHaveAttribute("href", "/dashboard/demandes/7");
    const action = screen.getByRole("button", { name: "Archiver" });
    expect(link.contains(action)).toBe(false);
    expect(screen.getByRole("listitem")).toContainElement(action);
    expect(screen.getByText("12 juin 2027, Lyon")).toBeInTheDocument();
  });

  it("ligne de liste sur place : un bouton ouvre le panneau, la ligne porte le nom de son titre", async () => {
    const onSelect = vi.fn();
    render(
      <ul>
        <ListRow id="tache-3" onSelect={onSelect} title="Pain maison" meta="mar. 10 nov., 09:00" />
      </ul>,
    );
    screen.getByRole("button", { name: /Pain maison/ }).click();
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("listitem", { name: "Pain maison" })).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("chiffre : surface neutre, libellé et valeur, aucun dégradé", () => {
    const { container } = render(<StatCard label="Nouvelles demandes" value="3" />);
    expect(screen.getByText("Nouvelles demandes")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/gradient/);
  });
});
