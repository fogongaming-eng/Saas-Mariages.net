import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));

import { SetupSteps } from "@/components/app/setup-steps";

const steps = () => within(screen.getByRole("list", { name: "Votre espace se prépare" })).getAllByRole("listitem");
const states = () => steps().map((step) => step.getAttribute("data-state"));

describe("Mise en route : trois étapes, une seule action à la fois", () => {
  it("rien n’est fait : chaque étape dit son état en clair, une seule action, relier Google", () => {
    render(<SetupSteps google={false} profile={null} firstMail={false} />);
    expect(steps().map((step) => step.querySelector("[data-label]")?.textContent)).toEqual(["Google relié", "Votre fiche validée", "Premier e-mail rangé"]);
    expect(states()).toEqual(["todo", "waiting", "waiting"]);
    expect(steps()[0]).toHaveTextContent("À faire");
    expect(steps()[1]).toHaveTextContent("À venir");
    expect(screen.getByRole("link", { name: "Connecter Google" })).toHaveAttribute("href", "/api/google/start");
    expect(screen.queryByRole("link", { name: "Voir ma fiche" })).not.toBeInTheDocument();
  });

  it("Google relié, fiche en préparation : rien à cliquer, les étapes avancent seules", () => {
    render(<SetupSteps google profile="en_cours" firstMail={false} />);
    expect(states()).toEqual(["done", "active", "active"]);
    expect(steps()[0]).toHaveTextContent("Fait");
    expect(steps()[1]).toHaveTextContent("En cours");
    expect(screen.queryByRole("link", { name: "Connecter Google" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Voir ma fiche" })).not.toBeInTheDocument();
    expect(screen.getByText("Aumatly prépare votre fiche et trie vos premiers e-mails.")).toBeInTheDocument();
  });

  it("Google relié, fiche prête : l’action devient « Voir ma fiche »", () => {
    render(<SetupSteps google profile="pret" firstMail={false} />);
    expect(states()).toEqual(["done", "ready", "active"]);
    expect(steps()[1]).toHaveTextContent("À relire");
    expect(screen.getByRole("link", { name: "Voir ma fiche" })).toHaveAttribute("href", "/dashboard/profil");
    expect(screen.queryByRole("link", { name: "Connecter Google" })).not.toBeInTheDocument();
  });

  it("récupération impossible : la fiche se complète à la main", () => {
    render(<SetupSteps google profile="echec" firstMail />);
    expect(states()).toEqual(["done", "todo", "done"]);
    expect(screen.getByRole("link", { name: "Compléter ma fiche" })).toHaveAttribute("href", "/dashboard/profil");
  });

  it("tout est fait : « Tout est prêt », aucune action principale", () => {
    render(<SetupSteps google profile="applique" firstMail />);
    expect(states()).toEqual(["done", "done", "done"]);
    expect(screen.getByText("Tout est prêt : vos prochaines demandes arriveront ici, avec une réponse préparée.")).toBeInTheDocument();
    for (const name of ["Connecter Google", "Voir ma fiche", "Compléter ma fiche"]) {
      expect(screen.queryByRole("link", { name })).not.toBeInTheDocument();
    }
  });
});
