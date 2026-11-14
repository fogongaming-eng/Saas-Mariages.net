import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { badgeVariants } from "@/components/ui/badge";
import { IntegrationRow, Integrations } from "@/components/ui/integrations";

describe("Connexions : les gestes des Paramètres", () => {
  it("chaque section est nommée par un titre de 16 px, sans cadre gris ni colonne étroite centrée", () => {
    render(<Integrations title="Google" description="Une autorisation pour toutes les applications."><p>Contenu</p></Integrations>);
    const section = screen.getByRole("region", { name: "Google" });
    const heading = screen.getByRole("heading", { level: 2, name: "Google" });
    expect(heading).toHaveClass("text-base", "font-semibold");
    expect(heading).not.toHaveClass("text-2xl");
    expect(section).not.toHaveClass("bg-muted", "mx-auto", "max-w-md");
    expect(section.querySelector(".bg-muted")).toBeNull();
    expect(screen.getByText("Une autorisation pour toutes les applications.")).toBeInTheDocument();
  });

  it("une ligne connectée dit « Connecté » avec le badge d’état commun, sans couleur écrite à part", () => {
    render(<Integrations title="Messageries"><IntegrationRow icon={null} title="Telegram" connected /></Integrations>);
    const badge = screen.getByText("Connecté");
    // Les classes propres à la variante « success » (sa couleur d'état), au-delà de la base commune du badge.
    const base = badgeVariants({ variant: "default" }).split(" ");
    const state = badgeVariants({ variant: "success" }).split(" ").filter((name) => !base.includes(name));
    expect(state.length).toBeGreaterThan(0);
    expect(badge).toHaveClass(...state);
    // La couleur vient du badge commun : aucune couleur écrite dans le composant des connexions.
    expect(readFileSync("components/ui/integrations.tsx", "utf8")).not.toMatch(/emerald|amber|#[0-9a-f]{3,6}\b/i);
  });

  it("une ligne à relier garde son titre de niveau 3 et son bouton « Connecter » dans la même ligne", () => {
    render(<Integrations title="Messageries"><IntegrationRow icon={null} title="Discord" onConnect={() => {}} /></Integrations>);
    const row = screen.getByRole("heading", { level: 3, name: "Discord" }).parentElement!;
    expect(row.querySelector("button")).toHaveTextContent("Connecter");
  });
});
