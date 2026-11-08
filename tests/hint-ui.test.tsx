import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";

vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));

import { Hint } from "@/components/app/hint";

const hint = (id = "alertes-telephone") => (
  <Hint id={id} title="Être prévenu à chaque nouvelle demande" action={{ label: "Choisir une application", href: "/dashboard/automatisations#connexions" }}>
    Un message sur Telegram, Discord ou WhatsApp dès qu’une demande arrive.
  </Hint>
);

describe("Indice au bon moment", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it("s’affiche, se ferme, et ne revient pas sur ce navigateur", async () => {
    const user = userEvent.setup();
    const { unmount } = render(hint());
    const note = await screen.findByRole("note", { name: "Être prévenu à chaque nouvelle demande" });
    expect(note).toHaveTextContent("Un message sur Telegram, Discord ou WhatsApp dès qu’une demande arrive.");
    expect(screen.getByRole("link", { name: "Choisir une application" })).toHaveAttribute("href", "/dashboard/automatisations#connexions");
    await user.click(screen.getByRole("button", { name: "Fermer l’indice" }));
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    unmount();
    render(hint());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("stockage refusé (navigation privée) : l’indice s’affiche, se ferme et reste fermé pendant la visite", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("refusé"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("refusé"); });
    const user = userEvent.setup();
    const { unmount } = render(hint("navigation-privee"));
    await screen.findByRole("note", { name: "Être prévenu à chaque nouvelle demande" });
    await user.click(screen.getByRole("button", { name: "Fermer l’indice" }));
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    unmount();
    render(hint("navigation-privee"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("rien au rendu serveur : l’indice n’apparaît qu’une fois la page montée (pas d’écart à l’hydratation)", () => {
    expect(renderToString(hint("premier-rendu"))).toBe("");
  });
});
