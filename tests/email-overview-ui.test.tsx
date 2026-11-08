import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));

import { EmailActivity, type CategoryStat, type DecisionStat } from "@/components/app/email-activity";
import { EmailOverview } from "@/components/app/email-overview";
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
const overview = () => <EmailOverview open onOpenChange={() => {}} activity={activity} categories={categories} decisions={decisions} total={15} />;

describe("« Voir plus » : toutes les statistiques en plein écran", () => {
  it("le cadre « Activité » l’ouvre en plein écran, « Fermer » la referme", async () => {
    const user = userEvent.setup();
    render(<EmailActivity activity={activity} categories={categories} decisions={decisions} total={15} />);
    await user.click(screen.getByRole("button", { name: "Voir plus" }));
    const dialog = screen.getByRole("dialog", { name: "Statistiques des e-mails" });
    expect(dialog.className).toMatch(/\binset-0\b/);
    expect(within(dialog).getByText("Les douze derniers mois, à l’heure de Paris.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Fermer" }));
    expect(screen.queryByRole("dialog", { name: "Statistiques des e-mails" })).not.toBeInTheDocument();
  });

  it("chiffres clés, puis les mois, les jours de la semaine et les heures", () => {
    render(overview());
    const dialog = screen.getByRole("dialog", { name: "Statistiques des e-mails" });
    expect(within(dialog).getByText("E-mails reçus")).toBeInTheDocument();
    expect(within(dialog).getByText("Record en un jour")).toBeInTheDocument();
    expect(within(dialog).getByText("samedi 7 novembre")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Novembre 2026 : 15 e-mails (Publicités 10, Demandes 5)" })).toBeInTheDocument();
    expect(within(dialog).getByRole("heading", { name: "Par jour de la semaine" })).toBeInTheDocument();
    expect(within(dialog).getByText("Surtout le samedi")).toBeInTheDocument();
    expect(within(dialog).getByRole("heading", { name: "Par heure" })).toBeInTheDocument();
    expect(within(dialog).getByText("Pic vers 9 h")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "De 9 h à 10 h : 10 e-mails" })).toBeInTheDocument();
  });

  it("catégories des douze mois et tri de toute la boîte, chacun avec sa liste", () => {
    render(overview());
    const dialog = screen.getByRole("dialog", { name: "Statistiques des e-mails" });
    const byCategory = within(dialog).getByRole("region", { name: "Par catégorie" });
    expect(within(byCategory).getByRole("link", { name: "Voir les e-mails : Demandes" })).toHaveAttribute("href", "/dashboard/emails?categorie=demande");
    expect(within(byCategory).getByText(/« Aumatly\/Publicités »/)).toBeInTheDocument();
    expect(within(byCategory).getByText("67 %")).toBeInTheDocument();
    const triage = within(dialog).getByRole("region", { name: "Comment vos e-mails ont été triés" });
    expect(within(triage).getByText("Sur toute la boîte")).toBeInTheDocument();
    expect(within(triage).getByRole("link", { name: "Voir les e-mails : À vérifier" })).toHaveAttribute("href", "/dashboard/emails?verifier=1");
  });

  it("le tableau des mois par catégorie est toujours visible", () => {
    render(overview());
    const table = within(screen.getByRole("dialog")).getByRole("table", { name: "E-mails reçus par mois" });
    expect(within(table).getAllByRole("row")).toHaveLength(13);
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Mois", "Demandes", "Conversations", "Administratif", "Publicités", "Autres", "Total"]);
    const november = within(table).getByRole("row", { name: /Novembre 2026/ });
    expect(within(november).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["5", "0", "0", "10", "0", "15"]);
  });
});
