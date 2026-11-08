import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));

import { MailFilters, type MailFilter } from "@/components/app/mail-filters";

const filters: MailFilter[] = [
  { key: "tous", label: "Tous", count: 1234, href: "/dashboard/emails", current: false },
  { key: "demande", label: "Demandes", count: 12, href: "/dashboard/emails?categorie=demande", current: true },
  { key: "couple", label: "Conversations", count: 40, href: "/dashboard/emails?categorie=couple", current: false },
  { key: "administratif", label: "Administratif", count: 8, href: "/dashboard/emails?categorie=administratif", current: false },
  { key: "publicite", label: "Publicités", count: 300, href: "/dashboard/emails?categorie=publicite", current: false },
  { key: "autre", label: "Autres", count: 5, href: "/dashboard/emails?categorie=autre", current: false },
  { key: "verifier", label: "À vérifier", count: 3, href: "/dashboard/emails?verifier=1", current: false, attention: true },
];

describe("Ligne de chiffres au-dessus de la liste des e-mails", () => {
  it("Tous, chaque catégorie, puis À vérifier, avec leur nombre ; le filtre ouvert est marqué", () => {
    render(<MailFilters filters={filters} />);
    const nav = screen.getByRole("navigation", { name: "Catégories d’e-mails" });
    expect(within(nav).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(filters.map((filter) => filter.href));
    expect(within(nav).getByRole("link", { name: "Tous 1 234" })).not.toHaveAttribute("aria-current");
    expect(within(nav).getByRole("link", { name: "Demandes 12" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Publicités 300" })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "À vérifier 3" })).toHaveAttribute("href", "/dashboard/emails?verifier=1");
  });

  it("filtre d’un jour : une puce en tête de ligne (visible sur téléphone), qui se retire d’un clic", () => {
    render(<MailFilters filters={filters.map((filter) => ({ ...filter, current: false }))} extra={{ label: "Reçus le samedi 7 novembre", count: 12, clearHref: "/dashboard/emails" }} />);
    const nav = screen.getByRole("navigation", { name: "Catégories d’e-mails" });
    expect(within(nav).getAllByRole("listitem")[0]).toHaveTextContent("Reçus le samedi 7 novembre");
    expect(screen.getByRole("link", { name: "Retirer le filtre « Reçus le samedi 7 novembre »" })).toHaveAttribute("href", "/dashboard/emails");
    expect(screen.queryByRole("link", { current: "page" })).not.toBeInTheDocument();
  });
});
