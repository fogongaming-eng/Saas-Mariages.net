import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));

import type { CategoryStat } from "@/components/app/email-activity";
import { isGreetingPlaying } from "@/components/app/greeting-signal";
import { HomeGreeting } from "@/components/app/home-greeting";
import { wordOffset, wordPixels } from "@/lib/greeting/dot-font";
import type { MailActivity } from "@/lib/mailbox/activity";
import { addDays } from "@/lib/mailbox/heatmap";

const empty = { demande: 0, couple: 0, administratif: 0, publicite: 0, autre: 0 };
const activity: MailActivity = {
  today: "2026-11-14",
  days: [{ day: "2026-11-12", total: 4, byCategory: { demande: 4 } }],
  hours: Array.from({ length: 24 }, () => 0),
  weekdays: Array.from({ length: 7 }, () => 0),
  months: Array.from({ length: 12 }, (_, index) => ({
    month: index === 0 ? "2025-12" : `2026-${String(index).padStart(2, "0")}`,
    byCategory: index === 11 ? { ...empty, demande: 4 } : empty,
    total: index === 11 ? 4 : 0,
  })),
};
const categories: CategoryStat[] = [
  { key: "demande", label: "Demandes", gmailLabel: "Aumatly/Demandes", count: 4, href: "/dashboard/emails?categorie=demande" },
];

// Du lundi 1er décembre 2025 au samedi 14 novembre 2026 : cinquante colonnes.
const FIRST_MONDAY = "2025-12-01";
const WEEKS = 50;
const SESSION = "aumatly.salutation.session";
const LAST = "aumatly.salutation.derniere";
const NOW = new Date("2026-11-14T08:00:00Z"); // 9 h à Paris : « Bonjour »
const DAY_MS = 86_400_000;

type Props = Parameters<typeof HomeGreeting>[0];
const home = (props: Partial<Props> = {}) => (
  <HomeGreeting activity={activity} categories={categories} accountNew={false} mode="calendrier" firstName="Camille" serverWord="Bonjour" {...props} />
);
const figure = () => screen.getByRole("figure", { name: "Activité des douze derniers mois" });
const lit = () => [...figure().querySelectorAll<HTMLElement>("[data-word]")];
const litDays = () => lit().map((cell) => cell.dataset.day).sort();
const cellAt = (column: number, row: number) => figure().querySelector<HTMLElement>(`[data-day="${addDays(FIRST_MONDAY, column * 7 + row)}"]`)!;
/** Les jours que le mot doit allumer : sa police de points, centrée dans les cinquante colonnes. */
const expected = (word: string) => {
  const { width, cells } = wordPixels(word);
  const offset = wordOffset(width, WEEKS);
  return cells.map(([column, row]) => addDays(FIRST_MONDAY, (offset + column) * 7 + row)).sort();
};
const reduceMotion = () => {
  const original = window.matchMedia;
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes("reduce"), media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  }));
  return () => { window.matchMedia = original; };
};

describe("Salutation de l’Accueil", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    window.sessionStorage.clear();
    window.localStorage.clear();
    window.localStorage.setItem(LAST, new Date(NOW.getTime() - DAY_MS).toISOString());
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("première ouverture : les cases écrivent le mot, le gardent, puis reprennent leurs couleurs", () => {
    render(home());
    expect(figure()).toHaveAttribute("data-greeting", "pre");
    expect(lit()).toHaveLength(0);

    act(() => { vi.advanceTimersByTime(150); });
    expect(figure()).toHaveAttribute("data-greeting", "write");
    expect(litDays()).toEqual(expected("Bonjour"));
    // Écriture progressive, colonne après colonne : le « B » d'abord (colonne 9), la fin du « r » en dernier (colonne 39).
    expect(cellAt(9, 0).style.getPropertyValue("--wc")).toBe("0");
    expect(cellAt(39, 2).style.getPropertyValue("--wc")).toBe("30");
    expect(cellAt(49, 5)).not.toHaveAttribute("data-word");
    expect(window.sessionStorage.getItem(SESSION)).toBe("1");
    expect(screen.getByRole("heading", { level: 1, name: "Bonjour, Camille" })).toHaveClass("sr-only");

    act(() => { vi.advanceTimersByTime(3350); });
    expect(figure()).toHaveAttribute("data-greeting", "morph");

    act(() => { vi.advanceTimersByTime(1200); });
    expect(figure()).not.toHaveAttribute("data-greeting");
    expect(lit()).toHaveLength(0);
  });

  it("pendant la salutation, les fenêtres qui s’ouvriraient seules attendent ; plus rien n’attend ensuite", () => {
    const { unmount } = render(home());
    expect(isGreetingPlaying()).toBe(true);
    act(() => { vi.advanceTimersByTime(4700); });
    expect(isGreetingPlaying()).toBe(false);
    unmount();
    window.sessionStorage.clear();
    const second = render(home());
    expect(isGreetingPlaying()).toBe(true);
    second.unmount();
    expect(isGreetingPlaying()).toBe(false);
  });

  it("même session : pas de deuxième salutation, les couleurs tout de suite", () => {
    window.sessionStorage.setItem(SESSION, "1");
    render(home());
    expect(figure()).not.toHaveAttribute("data-greeting");
    act(() => { vi.advanceTimersByTime(5000); });
    expect(figure()).not.toHaveAttribute("data-greeting");
    expect(lit()).toHaveLength(0);
  });

  it("mouvement réduit : le mot s’affiche d’un coup, puis un fondu révèle le calendrier", () => {
    const restore = reduceMotion();
    try {
      render(home());
      act(() => { vi.advanceTimersByTime(150); });
      expect(litDays()).toEqual(expected("Bonjour"));
      expect(lit().every((cell) => cell.style.getPropertyValue("--wc") === "0")).toBe(true);
      act(() => { vi.advanceTimersByTime(3350); });
      expect(figure()).toHaveAttribute("data-greeting", "morph");
      act(() => { vi.advanceTimersByTime(1200); });
      expect(figure()).not.toHaveAttribute("data-greeting");
    } finally {
      restore();
    }
  });

  it("premier passage d’un compte neuf : « Bienvenue », et la visite est retenue", () => {
    window.localStorage.clear();
    render(home({ accountNew: true }));
    act(() => { vi.advanceTimersByTime(150); });
    expect(litDays()).toEqual(expected("Bienvenue"));
    expect(screen.getByRole("heading", { level: 1, name: "Bienvenue, Camille" })).toBeInTheDocument();
    expect(window.localStorage.getItem(LAST)).toBe(NOW.toISOString());
  });

  it("après sept jours sans visite : « Bon retour »", () => {
    window.localStorage.setItem(LAST, new Date(NOW.getTime() - 8 * DAY_MS).toISOString());
    render(home());
    act(() => { vi.advanceTimersByTime(150); });
    expect(litDays()).toEqual(expected("Bon retour"));
  });

  it("stockage du navigateur indisponible : pas de salutation, le calendrier s’affiche", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("Stockage bloqué"); });
    render(home());
    expect(figure()).not.toHaveAttribute("data-greeting");
    expect(screen.getByRole("heading", { level: 1, name: "Bonjour, Camille" })).toBeInTheDocument();
  });

  it("réglage « texte » : la salutation en clair au-dessus du calendrier, aucun mot dans les cases", () => {
    render(home({ mode: "texte" }));
    expect(screen.getByRole("heading", { level: 1, name: "Bonjour, Camille" })).not.toHaveClass("sr-only");
    expect(figure()).not.toHaveAttribute("data-greeting");
    act(() => { vi.advanceTimersByTime(5000); });
    expect(lit()).toHaveLength(0);
  });

  it("réglage « aucune » : ni mot ni texte", () => {
    render(home({ mode: "aucune" }));
    expect(screen.queryByText("Bonjour, Camille")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Accueil" })).toHaveClass("sr-only");
    act(() => { vi.advanceTimersByTime(5000); });
    expect(figure()).not.toHaveAttribute("data-greeting");
    expect(lit()).toHaveLength(0);
  });

  it("calendrier de l’Accueil : ni Statistiques ni Voir plus, et un jour s’ouvre d’un clic", () => {
    window.sessionStorage.setItem(SESSION, "1");
    render(home());
    expect(screen.getByRole("region", { name: "Activité des e-mails" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Activité" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Statistiques" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Voir plus" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "jeudi 12 novembre 2026 : 4 e-mails (Demandes 4)" }));
    expect(screen.getByRole("dialog", { name: "Jeudi 12 novembre" })).toBeInTheDocument();
  });

  it("calendrier de l’Accueil sans e-mail sur douze mois : une phrase claire sous les cases", () => {
    window.sessionStorage.setItem(SESSION, "1");
    render(home({ activity: { ...activity, days: [] } }));
    expect(screen.getByText("Aucun e-mail reçu en douze mois.")).toBeInTheDocument();
  });
});
