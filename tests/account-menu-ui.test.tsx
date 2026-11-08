import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const push = vi.fn();
const refresh = vi.fn();
const signOut = vi.fn(async () => {});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }), usePathname: () => "/dashboard" }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock("@/app/(auth)/actions", () => ({ signOut: () => signOut() }));
vi.mock("@/components/app/feedback-dialog", () => ({ FeedbackDialog: ({ open }: { open: boolean }) => (open ? <div role="dialog" aria-label="Une idée ? Un souci ?" /> : null) }));

import { AccountMenu } from "@/components/app/account-menu";

describe("Menu du compte (en haut à droite)", () => {
  beforeEach(() => { push.mockClear(); refresh.mockClear(); signOut.mockClear(); });

  it("photo absente : les initiales ; à l’ouverture, le nom, l’adresse et les cinq entrées", async () => {
    const user = userEvent.setup();
    render(<AccountMenu userLabel="Axel Blaze" userEmail="axel@exemple.fr" planName="Lancement" recentFeedback={[]} />);
    const trigger = screen.getByRole("button", { name: "Votre compte" });
    expect(trigger).toHaveTextContent("AB");
    await user.click(trigger);
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByText("Axel Blaze")).toBeInTheDocument();
    expect(within(menu).getByText("axel@exemple.fr")).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "Compte" })).toHaveAttribute("href", "/dashboard/compte");
    const plan = within(menu).getByRole("menuitem", { name: /Abonnement/ });
    expect(plan).toHaveAttribute("href", "/dashboard/abonnement");
    expect(plan).toHaveTextContent("Lancement");
    expect(within(menu).getByRole("menuitem", { name: "Aide et support" })).toHaveAttribute("href", "/dashboard/aide");
    await user.click(within(menu).getByRole("menuitem", { name: "Une idée ? Un souci ?" }));
    expect(screen.getByRole("dialog", { name: "Une idée ? Un souci ?" })).toBeInTheDocument();
  });

  it("se déconnecter : la session se ferme puis retour au site", async () => {
    const user = userEvent.setup();
    render(<AccountMenu userLabel="Axel Blaze" planName="Lancement" />);
    await user.click(screen.getByRole("button", { name: "Votre compte" }));
    await user.click(await screen.findByRole("menuitem", { name: "Se déconnecter" }));
    expect(signOut).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/"));
  });

  it("profil de l’équipe (ouvert par QR code) : ni « Compte » ni adresse", async () => {
    const user = userEvent.setup();
    render(<AccountMenu userLabel="Cuisine" userEmail="profil-12@aumatly.local" planName="Lancement" hideAccount />);
    await user.click(screen.getByRole("button", { name: "Votre compte" }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).queryByRole("menuitem", { name: "Compte" })).toBeNull();
    expect(within(menu).queryByText("profil-12@aumatly.local")).toBeNull();
    expect(within(menu).queryByRole("menuitem", { name: "Une idée ? Un souci ?" })).toBeNull();
  });
});
