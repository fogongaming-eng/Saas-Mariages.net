import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));

import DashboardNotFound from "@/app/(app)/dashboard/not-found";
import NotFound from "@/app/not-found";

describe("Page introuvable : sobre et claire", () => {
  it("dans l’espace : le code, une phrase, une seule action vers l’Accueil, rien de dessiné", () => {
    const { container } = render(<DashboardNotFound />);
    expect(screen.getByText("Erreur 404")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Cette page n’existe pas" })).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Retour à l’Accueil" })).toHaveAttribute("href", "/dashboard");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(container.querySelectorAll("span:empty")).toHaveLength(0);
  });

  it("sur le site public : le code, une phrase, l’espace et la page d’accueil", () => {
    render(<NotFound />);
    expect(screen.getByText("Erreur 404")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Cette page n’existe pas" })).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Erreur 404" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Aller à mon espace" })).toHaveAttribute("href", "/dashboard");
    expect(screen.getByRole("link", { name: "Page d’accueil" })).toHaveAttribute("href", "/");
  });
});
