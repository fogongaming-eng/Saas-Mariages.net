import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const navigation = vi.hoisted(() => ({ pathname: "/dashboard/automatisations", push: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname, useRouter: () => ({ push: navigation.push, refresh: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock("@/app/(auth)/actions", () => ({ signOut: vi.fn() }));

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

  it("barre latérale des réglages : les titres de groupe s’écrivent normalement, sans capitales", () => {
    render(<Sidebar {...base} />);
    const group = within(screen.getByRole("navigation", { name: "Paramètres" })).getByText("Vous et votre entreprise");
    expect(group.className).not.toMatch(/uppercase/);
  });

  it("un profil ouvert par QR code ne voit pas « Mon compte » (il n’a pas d’e-mail à régler)", () => {
    render(<Sidebar {...base} hiddenSettings={["/dashboard/compte"]} />);
    expect(within(screen.getByRole("navigation", { name: "Paramètres" })).queryByRole("link", { name: "Mon compte" })).not.toBeInTheDocument();
  });

  it("accueil des paramètres : les catégories et l’état réel de chacune, sans second champ de recherche", () => {
    render(<SettingsHome statuses={{ "/dashboard/automatisations": { label: "Google relié", variant: "success" } }} details={{}} hidden={["/dashboard/compte"]} />);
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.getByText("Google relié")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Profils/ })).toHaveAttribute("href", "/dashboard/equipe");
    expect(screen.queryByRole("link", { name: /^Mon compte/ })).not.toBeInTheDocument();
    const headings = screen.getAllByRole("heading", { level: 2 });
    expect(headings.map((heading) => heading.textContent)).toContain("Vous et votre entreprise");
    for (const heading of headings) expect(heading.className).not.toMatch(/uppercase/);
  });
});
