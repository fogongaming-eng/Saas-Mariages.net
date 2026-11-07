import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const navigation = vi.hoisted(() => ({ pathname: "/dashboard/automatisations", push: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname, useRouter: () => ({ push: navigation.push, refresh: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock("@/app/(auth)/actions", () => ({ signOut: vi.fn() }));
vi.mock("@/components/app/help-menu", () => ({ HelpMenu: () => <button type="button">Aide</button> }));

import { Sidebar } from "@/components/app/sidebar";
import { SettingsHome } from "@/components/app/settings-home";

const base = { teamName: "Studio", userLabel: "Axel", planName: "Lancement", counters: { newLeads: 0, todo: 0, mailsToReview: 0, tasks: 0 }, supportEmail: "support@aumatly.fr" };

describe("Paramètres façon ChatGPT", () => {
  it("dans les paramètres, la barre latérale remplace le menu par les catégories, avec retour et recherche des réglages", async () => {
    const user = userEvent.setup();
    render(<Sidebar {...base} />);
    expect(screen.getByRole("link", { name: /Retour à l’espace/ })).toHaveAttribute("href", "/dashboard");
    expect(screen.queryByRole("navigation", { name: "Navigation de l’espace" })).not.toBeInTheDocument();
    const settings = screen.getByRole("navigation", { name: "Paramètres" });
    expect(within(settings).getByRole("link", { name: "Connexions et intégrations" })).toHaveAttribute("aria-current", "page");
    expect(within(settings).getByRole("link", { name: "Profils" })).toHaveAttribute("href", "/dashboard/equipe");
    await user.type(screen.getByRole("searchbox", { name: "Rechercher un réglage" }), "mot de passe");
    expect(within(settings).getAllByRole("link").map((link) => link.textContent)).toEqual(["Mon compte"]);
    await user.keyboard("{Enter}");
    expect(navigation.push).toHaveBeenCalledWith("/dashboard/compte");
  });

  it("un profil ouvert par QR code ne voit pas « Mon compte » (il n’a pas d’e-mail à régler)", () => {
    render(<Sidebar {...base} hiddenSettings={["/dashboard/compte"]} />);
    expect(within(screen.getByRole("navigation", { name: "Paramètres" })).queryByRole("link", { name: "Mon compte" })).not.toBeInTheDocument();
  });

  it("accueil des paramètres : la grande recherche filtre les catégories, avec l’état réel de chacune", async () => {
    const user = userEvent.setup();
    render(<SettingsHome statuses={{ "/dashboard/automatisations": { label: "Google relié", variant: "success" } }} details={{}} />);
    expect(screen.getByText("Google relié")).toBeInTheDocument();
    await user.type(screen.getByRole("searchbox", { name: "Rechercher dans les paramètres" }), "qr");
    expect(screen.getByText("1 réglage")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Profils/ })).toHaveAttribute("href", "/dashboard/equipe");
    await user.clear(screen.getByRole("searchbox", { name: "Rechercher dans les paramètres" }));
    await user.type(screen.getByRole("searchbox", { name: "Rechercher dans les paramètres" }), "zzz");
    expect(screen.getByText("Aucun réglage ne correspond")).toBeInTheDocument();
  });
});
