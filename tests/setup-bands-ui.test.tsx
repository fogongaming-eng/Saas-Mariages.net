import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";

vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));

import { setGreetingPlaying } from "@/components/app/greeting-signal";
import { SetupBands } from "@/components/app/setup-bands";

const bands = () => within(screen.getByRole("list", { name: "Votre espace se prépare" })).getAllByRole("listitem");
const states = () => bands().map((band) => band.getAttribute("data-state"));

describe("Mise en route : trois bandes de cases", () => {
  beforeEach(() => { setGreetingPlaying(false); });

  it("rien n’est fait : la première bande attend, une seule action, relier Google", () => {
    render(<SetupBands google={false} profile={null} firstMail={false} />);
    expect(bands().map((band) => band.querySelector("[data-label]")?.textContent)).toEqual(["Google relié", "Votre fiche validée", "Premier e-mail rangé"]);
    expect(states()).toEqual(["todo", "waiting", "waiting"]);
    expect(bands()[0]).toHaveTextContent("À faire");
    expect(screen.getByRole("link", { name: "Connecter Google" })).toHaveAttribute("href", "/api/google/start");
    expect(screen.queryByRole("link", { name: "Voir ma fiche" })).not.toBeInTheDocument();
  });

  it("Google relié, fiche en préparation : rien à cliquer, les bandes travaillent", () => {
    render(<SetupBands google profile="en_cours" firstMail={false} />);
    expect(states()).toEqual(["done", "active", "active"]);
    expect(screen.queryByRole("link", { name: "Connecter Google" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Voir ma fiche" })).not.toBeInTheDocument();
    expect(screen.getByText("Aumatly prépare votre fiche et trie vos premiers e-mails.")).toBeInTheDocument();
  });

  it("Google relié, fiche prête : la première bande est allumée, l’action devient « Voir ma fiche »", () => {
    render(<SetupBands google profile="pret" firstMail={false} />);
    expect(states()).toEqual(["done", "ready", "active"]);
    expect(screen.getByRole("link", { name: "Voir ma fiche" })).toHaveAttribute("href", "/dashboard/profil");
    expect(screen.queryByRole("link", { name: "Connecter Google" })).not.toBeInTheDocument();
  });

  it("récupération impossible : la fiche se complète à la main", () => {
    render(<SetupBands google profile="echec" firstMail />);
    expect(states()).toEqual(["done", "todo", "done"]);
    expect(screen.getByRole("link", { name: "Compléter ma fiche" })).toHaveAttribute("href", "/dashboard/profil");
  });

  it("tout est fait : trois bandes allumées, « Tout est prêt », aucune action principale", () => {
    render(<SetupBands google profile="applique" firstMail />);
    expect(states()).toEqual(["done", "done", "done"]);
    expect(screen.getByText("Tout est prêt : vos prochaines demandes arriveront ici, avec une réponse préparée.")).toBeInTheDocument();
    for (const name of ["Connecter Google", "Voir ma fiche", "Compléter ma fiche"]) {
      expect(screen.queryByRole("link", { name })).not.toBeInTheDocument();
    }
  });

  it("les bandes s’allument après la salutation du calendrier", () => {
    vi.useFakeTimers();
    try {
      setGreetingPlaying(true);
      render(<SetupBands google profile="applique" firstMail />);
      const list = screen.getByRole("list", { name: "Votre espace se prépare" });
      act(() => { vi.advanceTimersByTime(3000); });
      expect(list).not.toHaveAttribute("data-shown");
      act(() => { setGreetingPlaying(false); });
      act(() => { vi.advanceTimersByTime(100); });
      expect(list).toHaveAttribute("data-shown");
    } finally {
      vi.useRealTimers();
    }
  });
});
