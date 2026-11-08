import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard", useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock("@/app/(auth)/actions", () => ({ signOut: vi.fn() }));

import { Sidebar } from "@/components/app/sidebar";
import { PlanLimits } from "@/components/app/plan-limits";

const base = { counters: { newLeads: 0, todo: 0, mailsToReview: 0, tasks: 0 } };

describe("Menu latéral : huit entrées, rien d’autre en bas que Paramètres", () => {
  it("plus de bloc profil ni de « Profiter de l’offre » : le compte est en haut à droite", () => {
    render(<Sidebar {...base} />);
    expect(screen.queryByLabelText("Votre profil")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Profiter de l’offre/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Paramètres" })).toHaveAttribute("href", "/dashboard/parametres");
    expect(screen.queryByRole("link", { name: "Espace fondateur" })).not.toBeInTheDocument();
  });

  it("adresse fondateur : l’espace fondateur s’ajoute sous Paramètres", () => {
    render(<Sidebar {...base} isAdmin />);
    expect(screen.getByRole("link", { name: "Espace fondateur" })).toHaveAttribute("href", "/dashboard/fondateur");
  });
});

describe("Limites de l’offre (page Abonnement)", () => {
  it("chaque limite avec son usage, « illimité » quand il n’y a pas de plafond", () => {
    render(<PlanLimits limits={[
      { label: "Réponses rédigées par l’IA", used: 12, max: 300, hint: "Ce mois-ci ; le compteur repart à zéro le 1er." },
      { label: "Demandes reçues ce mois-ci", used: 7, max: null },
      { label: "Profils", used: 1, max: 2 },
    ]} />);
    const limits = screen.getByRole("list", { name: "Limites de l’offre" });
    expect(within(limits).getByText("12 / 300")).toBeInTheDocument();
    expect(within(limits).getByText("illimité", { exact: false })).toBeInTheDocument();
    expect(within(limits).getByText("1 / 2")).toBeInTheDocument();
    expect(within(limits).getByText("Ce mois-ci ; le compteur repart à zéro le 1er.")).toBeInTheDocument();
  });
});

describe("Barre latérale : recherche en haut, mode Paramètres façon ChatGPT", () => {
  it("d’ordinaire : la recherche est en haut du menu et mène à la recherche de l’espace", () => {
    render(<Sidebar {...base} />);
    const search = screen.getByRole("searchbox", { name: "Rechercher dans votre espace" });
    expect(search.closest("form")).toHaveAttribute("action", "/dashboard/recherche");
    expect(screen.getByRole("navigation", { name: "Navigation de l’espace" })).toBeInTheDocument();
  });
});
