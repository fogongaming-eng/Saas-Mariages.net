import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard", useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock("@/app/(auth)/actions", () => ({ signOut: vi.fn() }));
vi.mock("@/components/app/help-menu", () => ({ HelpMenu: () => <button type="button">Aide</button> }));

import { Sidebar } from "@/components/app/sidebar";
import { PlanButton } from "@/components/app/plan-button";

const base = { teamName: "Studio Lumière", userLabel: "Axel Blaze", planName: "Lancement", counters: { newLeads: 0, todo: 0, mailsToReview: 0, tasks: 0 }, supportEmail: "support@aumatly.fr" };

describe("Menu latéral : profil", () => {
  it("nom, offre en petit dessous et « Profiter de l’offre » ; plus d’encadré d’équipe en haut", () => {
    render(<Sidebar {...base} />);
    const profile = screen.getByLabelText("Votre profil");
    expect(within(profile).getByText("Axel Blaze")).toBeInTheDocument();
    expect(within(profile).getByText("Offre Lancement")).toBeInTheDocument();
    expect(within(profile).getByRole("link", { name: /Profiter de l’offre/ })).toHaveAttribute("href", "/dashboard/abonnement");
    expect(within(profile).getByText("AB")).toBeInTheDocument();
    expect(screen.queryByText(/Forfait Lancement/)).not.toBeInTheDocument();
  });

  it("offre la plus complète déjà prise : pas de bouton à saisir", () => {
    render(<Sidebar {...base} planName="Pro" upgrade={false} />);
    expect(screen.queryByRole("link", { name: /Profiter de l’offre/ })).not.toBeInTheDocument();
  });
});

describe("Pastille Abonnement", () => {
  it("montre l’offre, ses limites, où en est le mois, puis mène aux offres", async () => {
    const user = userEvent.setup();
    render(<PlanButton plan={{
      name: "Lancement", priceEur: 0, note: "Toutes les fonctions Essentiel, offertes pendant le lancement.", top: false,
      limits: [
        { label: "Réponses rédigées par l’IA", used: 12, max: 300, hint: "Ce mois-ci ; le compteur repart à zéro le 1er." },
        { label: "Demandes reçues ce mois-ci", used: 7, max: null },
        { label: "Utilisateurs", used: 1, max: 2 },
      ],
    }} />);
    await user.click(screen.getByRole("button", { name: /Abonnement : offre Lancement/ }));
    const limits = await screen.findByRole("list", { name: "Limites de l’offre" });
    expect(within(limits).getByText("12 / 300")).toBeInTheDocument();
    expect(within(limits).getByText("illimité", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("Gratuite")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Voir les offres/ })).toHaveAttribute("href", "/dashboard/abonnement");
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
