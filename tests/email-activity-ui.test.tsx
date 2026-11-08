import { describe, it, expect, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));

import { EmailActivity, type CategoryStat, type DecisionStat } from "@/components/app/email-activity";
import type { MailActivity } from "@/lib/mailbox/activity";

const empty = { demande: 0, couple: 0, administratif: 0, publicite: 0, autre: 0 };
const activity: MailActivity = {
  today: "2026-11-07",
  days: [
    { day: "2026-11-07", total: 12, byCategory: { demande: 2, publicite: 10 } },
    { day: "2026-11-03", total: 3, byCategory: { demande: 3 } },
  ],
  hours: Array.from({ length: 24 }, (_, hour) => (hour === 9 ? 10 : hour === 14 ? 5 : 0)),
  weekdays: [3, 0, 0, 0, 0, 12, 0],
  months: Array.from({ length: 12 }, (_, index) => ({
    month: index === 0 ? "2025-12" : `2026-${String(index).padStart(2, "0")}`,
    byCategory: index === 11 ? { ...empty, demande: 5, publicite: 10 } : empty,
    total: index === 11 ? 15 : 0,
  })),
};
const categories: CategoryStat[] = [
  { key: "demande", label: "Demandes", gmailLabel: "Aumatly/Demandes", count: 5, href: "/dashboard/emails?categorie=demande" },
  { key: "couple", label: "Conversations", gmailLabel: "Aumatly/Conversations", count: 0, href: "/dashboard/emails?categorie=couple" },
  { key: "administratif", label: "Administratif", gmailLabel: "Aumatly/Administratif", count: 0, href: "/dashboard/emails?categorie=administratif" },
  { key: "publicite", label: "Publicités", gmailLabel: "Aumatly/Publicités", count: 10, href: "/dashboard/emails?categorie=publicite" },
  { key: "autre", label: "Autres", gmailLabel: "Aumatly/Autres", count: 0, href: "/dashboard/emails?categorie=autre" },
];
const decisions: DecisionStat[] = [
  { key: "regle", label: "Classés par règles", count: 12, href: "/dashboard/emails?tri=regle" },
  { key: "ia", label: "Classés avec l’IA", count: 2, href: "/dashboard/emails?tri=ia" },
  { key: "verifier", label: "À vérifier", count: 1, href: "/dashboard/emails?verifier=1" },
];
const card = () => <EmailActivity activity={activity} categories={categories} decisions={decisions} total={15} />;
const CALENDAR = "Calendrier des e-mails reçus, une case par jour";
const NOVEMBER = "Novembre 2026 : 15 e-mails (Publicités 10, Demandes 5)";

describe("Cadre « Activité » des e-mails", () => {
  it("une case par jour sur douze mois ; le survol détaille, le clic ouvre le jour", async () => {
    const user = userEvent.setup();
    render(card());
    expect(screen.getByRole("heading", { name: "Activité" })).toBeInTheDocument();
    expect(screen.getByText("15 e-mails reçus en douze mois")).toBeInTheDocument();
    const calendar = screen.getByRole("group", { name: CALENDAR });
    expect(within(calendar).getAllByRole("button")).toHaveLength(49 * 7 - 1);
    const busy = within(calendar).getByRole("button", { name: "samedi 7 novembre 2026 : 12 e-mails (Publicités 10, Demandes 2)" });
    await user.hover(busy);
    expect(screen.getByText("samedi 7 novembre 2026 : 12 e-mails (Publicités 10, Demandes 2)", { selector: "p" })).toBeInTheDocument();
    await user.click(busy);
    const dialog = screen.getByRole("dialog", { name: "Samedi 7 novembre" });
    expect(within(dialog).getByRole("list", { name: "Par catégorie" })).toHaveTextContent(/Publicités\s*10/);
    expect(within(dialog).getByRole("link", { name: "Voir les e-mails de ce jour" })).toHaveAttribute("href", "/dashboard/emails?jour=2026-11-07");
  });

  it("Statistiques : les mêmes cases deviennent les barres des mois, et le calendrier revient", async () => {
    const user = userEvent.setup();
    render(card());
    const view = screen.getByRole("group", { name: "Affichage de l’activité" });
    await user.click(within(view).getByRole("button", { name: "Statistiques" }));
    expect(within(view).getByRole("button", { name: "Statistiques" })).toHaveAttribute("aria-pressed", "true");
    expect(within(view).getByRole("button", { name: "Calendrier" })).toHaveAttribute("aria-pressed", "false");
    const figure = screen.getByRole("figure", { name: "Activité des douze derniers mois" });
    expect(figure).toHaveAttribute("data-mode", "bars");
    expect(screen.queryByRole("group", { name: CALENDAR })).not.toBeInTheDocument();
    const months = screen.getByRole("group", { name: "E-mails reçus par mois" });
    expect(within(months).getAllByRole("button")).toHaveLength(12);
    // La case du 7 novembre devient une part de la barre de novembre : 12 e-mails sur 15, le mois le plus chargé.
    const cell = figure.querySelector<HTMLElement>('[data-day="2026-11-07"]')!;
    expect(cell.style.getPropertyValue("--m")).toBe("11");
    expect(cell.style.getPropertyValue("--h")).toBe("0.8");
    expect(cell).toHaveAttribute("tabindex", "-1");
    const november = within(months).getByRole("button", { name: NOVEMBER });
    await user.click(november);
    expect(november).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(NOVEMBER, { selector: "p" })).toBeInTheDocument();
    await user.click(within(view).getByRole("button", { name: "Calendrier" }));
    expect(figure).toHaveAttribute("data-mode", "calendar");
    expect(screen.getByRole("group", { name: CALENDAR })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "E-mails reçus par mois" })).not.toBeInTheDocument();
  });

  it("mouvement réduit : un fondu à la place du glissement, et deux clics rapides finissent sur le dernier choix", () => {
    vi.useFakeTimers();
    const original = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("reduce"), media: query, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
    }));
    try {
      render(card());
      const figure = screen.getByRole("figure", { name: "Activité des douze derniers mois" });
      fireEvent.click(screen.getByRole("button", { name: "Statistiques" }));
      expect(figure).toHaveAttribute("data-fading");
      expect(figure).toHaveAttribute("data-mode", "calendar");
      act(() => { vi.advanceTimersByTime(150); });
      expect(figure).toHaveAttribute("data-mode", "bars");
      expect(figure).not.toHaveAttribute("data-fading");
      fireEvent.click(screen.getByRole("button", { name: "Calendrier" }));
      act(() => { vi.advanceTimersByTime(60); });
      fireEvent.click(screen.getByRole("button", { name: "Statistiques" }));
      expect(figure).toHaveAttribute("data-fading");
      act(() => { vi.advanceTimersByTime(150); });
      expect(figure).toHaveAttribute("data-mode", "bars");
      expect(figure).not.toHaveAttribute("data-fading");
    } finally {
      window.matchMedia = original;
      vi.useRealTimers();
    }
  });

  it("boîte sans e-mail sur la période : une phrase claire, des barres plates", async () => {
    const user = userEvent.setup();
    render(<EmailActivity activity={{ ...activity, days: [] }} categories={categories} decisions={decisions} total={4} />);
    expect(screen.getByText("Aucun e-mail reçu en douze mois")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Statistiques" }));
    const cell = screen.getByRole("figure", { name: "Activité des douze derniers mois" }).querySelector<HTMLElement>('[data-day="2026-11-07"]')!;
    expect(cell.style.getPropertyValue("--h")).toBe("0");
    expect(screen.getByRole("button", { name: "Novembre 2026 : aucun e-mail" })).toBeInTheDocument();
  });
});
