import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/app/(app)/dashboard/parametres/automatisations/actions", () => ({
  setAutomationAction: vi.fn(),
  saveFollowUpDaysAction: vi.fn(async () => ({})),
}));

import { setAutomationAction } from "@/app/(app)/dashboard/parametres/automatisations/actions";
import { AutomationCenter } from "@/app/(app)/dashboard/parametres/automatisations/automation-center";
import { AUTOMATIONS, type AutomationId } from "@/lib/automations/catalog";
import type { AutomationView } from "@/lib/automations/view";

const DRAFT = "Préparer une réponse à chaque demande";
const REPLY = "Envoyer la première réponse sans relecture";
const FOLLOW_UPS = "Envoyer les relances sans relecture";

const view = (id: AutomationId, over: Partial<AutomationView> = {}): AutomationView => {
  const automation = AUTOMATIONS.find((item) => item.id === id)!;
  return { id, title: automation.title, description: automation.description, enabled: false, unavailable: null, note: null, history: null, consent: automation.consent, ...over };
};
const items = (over: Partial<Record<AutomationId, Partial<AutomationView>>> = {}) =>
  [view("brouillon", { enabled: true, ...over.brouillon }), view("premiere-reponse", over["premiere-reponse"]), view("relances", over.relances)];

describe("Paramètres › Automatisations", () => {
  // Corps entre accolades : une fonction renvoyée par beforeEach serait appelée après le test.
  beforeEach(() => { vi.mocked(setAutomationAction).mockReset(); });

  it("deux sections : ce qui se prépare, ce qui part à votre place ; chaque interrupteur porte le nom de son réglage", () => {
    render(<AutomationCenter items={items()} canEdit days={[3, 7]} />);
    expect(screen.getByRole("region", { name: "Préparer pour vous" })).toBeInTheDocument();
    const sends = screen.getByRole("region", { name: "Envoyer à votre place" });
    expect(within(sends).getByRole("switch", { name: REPLY })).not.toBeChecked();
    expect(within(sends).getByRole("switch", { name: FOLLOW_UPS })).not.toBeChecked();
    expect(screen.getByRole("switch", { name: DRAFT })).toBeChecked();
    expect(screen.getByText(/Mariages\.net/, { selector: "p" })).toBeInTheDocument();
    // La zone d'annonce existe avant le message (jamais retirée de l'arbre quand elle est vide) : il est bien lu.
    const announcer = within(screen.getByRole("group", { name: DRAFT })).getByRole("status");
    expect(announcer).toBeEmptyDOMElement();
    expect(announcer.className).not.toMatch(/(^|\s)(empty:)?hidden(\s|$)/);
  });

  it("activer un envoi sans relecture ouvre l’avertissement ; rien ne change tant qu’il n’est pas accepté", async () => {
    const user = userEvent.setup();
    render(<AutomationCenter items={items()} canEdit days={[3, 7]} />);
    await user.click(screen.getByRole("switch", { name: REPLY }));
    const dialog = screen.getByRole("dialog", { name: "Envoyer la première réponse sans relecture ?" });
    expect(setAutomationAction).not.toHaveBeenCalled();
    const confirm = within(dialog).getByRole("button", { name: "Activer l’envoi" });
    expect(confirm).toBeDisabled();
    expect(within(dialog).getByText(/le message part en votre nom/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Fermer la fenêtre" })).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Annuler" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("switch", { name: REPLY })).not.toBeChecked();
    expect(setAutomationAction).not.toHaveBeenCalled();
  });

  it("case cochée puis « Activer » : l’activation part avec la version de l’avertissement et s’inscrit au Journal", async () => {
    vi.mocked(setAutomationAction).mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    render(<AutomationCenter items={items()} canEdit days={[3, 7]} />);
    await user.click(screen.getByRole("switch", { name: REPLY }));
    let dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("checkbox", { name: /J’ai compris/ }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // Rouverte, la fenêtre repart de zéro : la case est décochée.
    await user.click(screen.getByRole("switch", { name: REPLY }));
    dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("checkbox", { name: /J’ai compris/ })).not.toBeChecked();
    await user.click(within(dialog).getByRole("checkbox", { name: /J’ai compris/ }));
    await user.click(within(dialog).getByRole("button", { name: "Activer l’envoi" }));
    expect(setAutomationAction).toHaveBeenCalledWith({ id: "premiere-reponse", enabled: true, consent: "2026-11-14" });
    expect(await screen.findByText(/inscrit au Journal/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("switch", { name: REPLY })).toBeChecked();
  });

  it("l’avertissement des relances rappelle les délais en cours", async () => {
    const user = userEvent.setup();
    render(<AutomationCenter items={items()} canEdit days={[3, 7]} />);
    await user.click(screen.getByRole("switch", { name: FOLLOW_UPS }));
    expect(within(screen.getByRole("dialog", { name: "Envoyer les relances sans relecture ?" })).getByText("Délais actuels : 3 et 7 jours.")).toBeInTheDocument();
  });

  it("désactiver se fait en un clic, sans fenêtre ; le brouillon aussi", async () => {
    vi.mocked(setAutomationAction).mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    render(<AutomationCenter items={items({ relances: { enabled: true } })} canEdit days={[3, 7]} />);
    await user.click(screen.getByRole("switch", { name: FOLLOW_UPS }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(setAutomationAction).toHaveBeenCalledWith({ id: "relances", enabled: false });
    expect(await within(screen.getByRole("group", { name: FOLLOW_UPS })).findByText(/Désactivé/)).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: FOLLOW_UPS })).not.toBeChecked();
    await user.click(screen.getByRole("switch", { name: DRAFT }));
    expect(setAutomationAction).toHaveBeenLastCalledWith({ id: "brouillon", enabled: false });
  });

  it("indisponible : éteint, l’interrupteur est inactif et dit pourquoi ; allumé, il reste possible de l’éteindre", () => {
    const reason = "L’envoi d’e-mails n’est pas encore configuré sur le serveur.";
    render(<AutomationCenter items={items({
      "premiere-reponse": { unavailable: reason },
      relances: { enabled: true, unavailable: reason, note: "En attente : l’envoi d’e-mails n’est pas encore configuré sur le serveur." },
    })} canEdit days={[3, 7]} />);
    expect(screen.getByRole("switch", { name: REPLY })).toBeDisabled();
    expect(screen.getByRole("switch", { name: REPLY })).toHaveAccessibleDescription(expect.stringContaining(reason));
    expect(screen.getByRole("switch", { name: FOLLOW_UPS })).toBeEnabled();
    expect(within(screen.getByRole("group", { name: FOLLOW_UPS })).getByText(/^En attente/)).toBeInTheDocument();
  });

  it("un membre voit les réglages sans pouvoir les changer", () => {
    render(<AutomationCenter items={items()} canEdit={false} days={[3, 7]} />);
    for (const name of [DRAFT, REPLY, FOLLOW_UPS]) expect(screen.getByRole("switch", { name })).toBeDisabled();
    expect(screen.getByText("Seul le propriétaire de l’espace modifie les automatisations.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enregistrer les délais" })).toBeDisabled();
  });

  it("refus du serveur : le message s’affiche et l’état d’avant revient", async () => {
    vi.mocked(setAutomationAction).mockResolvedValue({ ok: false, error: "Seul le propriétaire de l’espace modifie les automatisations." });
    const user = userEvent.setup();
    render(<AutomationCenter items={items()} canEdit days={[3, 7]} />);
    await user.click(screen.getByRole("switch", { name: DRAFT }));
    expect(await within(screen.getByRole("group", { name: DRAFT })).findByText("Seul le propriétaire de l’espace modifie les automatisations.")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: DRAFT })).toBeChecked();
  });
});
