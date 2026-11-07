import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EmailActivity } from "@/components/app/email-activity";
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
const labels = { demande: "Demandes", couple: "Conversations", administratif: "Administratif", publicite: "Publicités", autre: "Autres" };

describe("Activité des e-mails, façon GitHub", () => {
  it("une case par jour sur un an ; le survol détaille, le clic ouvre le jour", async () => {
    const user = userEvent.setup();
    const onDay = vi.fn();
    render(<EmailActivity activity={activity} categoryLabels={labels} onDay={onDay} />);
    expect(screen.getByRole("heading", { name: "Activité de l’année · 15 e-mails reçus" })).toBeInTheDocument();
    const calendar = screen.getByRole("group", { name: "Calendrier des e-mails reçus, une case par jour" });
    const days = within(calendar).getAllByRole("button");
    expect(days.length).toBe(52 * 7 + 6);
    const busy = within(calendar).getByRole("button", { name: "samedi 7 novembre 2026 : 12 e-mails (Publicités 10, Demandes 2)" });
    await user.hover(busy);
    expect(screen.getByText("samedi 7 novembre 2026 : 12 e-mails (Publicités 10, Demandes 2)", { selector: "p" })).toBeInTheDocument();
    await user.click(busy);
    expect(onDay).toHaveBeenCalledWith(expect.objectContaining({ day: "2026-11-07", total: 12, level: 4 }));
    expect(within(calendar).getByRole("button", { name: "dimanche 1 novembre 2026 : aucun e-mail" })).toBeInTheDocument();
  });

  it("« Statistiques détaillées » : chiffres clés, mois, semaine, heures, et un tableau", async () => {
    const user = userEvent.setup();
    render(<EmailActivity activity={activity} categoryLabels={labels} onDay={() => {}} />);
    await user.click(screen.getByRole("button", { name: "Statistiques détaillées" }));
    const dialog = screen.getByRole("dialog", { name: "Statistiques détaillées" });
    expect(within(dialog).getByText("Par jour de la semaine · surtout le samedi")).toBeInTheDocument();
    expect(within(dialog).getByText("Par heure · pic vers 9 h")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "De 9 h à 10 h : 10 e-mails" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /novembre 2026 : 15 e-mails, Publicités 10, Demandes 5/ })).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Voir les chiffres en tableau" }));
    const table = within(dialog).getByRole("table", { name: "E-mails reçus par mois" });
    expect(within(table).getAllByRole("row")).toHaveLength(13);
  });
});
