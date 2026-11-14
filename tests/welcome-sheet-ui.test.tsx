import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const navigation = vi.hoisted(() => ({ pathname: "/dashboard" }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname, useRouter: () => ({ refresh: vi.fn() }) }));
const actions = vi.hoisted(() => ({ saveProfileAction: vi.fn(async (_state: unknown, _form: FormData) => ({ success: "Profil enregistré : il sera utilisé pour vos prochaines réponses." })) }));
vi.mock("@/app/(app)/dashboard/actions", () => actions);

import { setGreetingPlaying } from "@/components/app/greeting-signal";
import { WelcomeSheet, type ReviewSuggestion } from "@/components/app/welcome-sheet";

const suggestion: ReviewSuggestion = {
  data: { signature: "Camille Martin\nPhotographe de mariage", phone: "06 12 34 56 78", website: "https://atelier-lumiere.fr", city: "Lyon", trade: "Photographe de mariage", replyEmail: "camille@atelier.fr", offers: "Formule Signature : 2 400 €" },
  origins: { signature: "Signature Gmail", phone: "Signature Gmail", website: "Signature Gmail", city: "Signature Gmail", trade: "Signature Gmail", replyEmail: "Adresse Gmail reliée", offers: "IA, d’après vos e-mails et vos tarifs" },
  sources: ["votre signature Gmail", "12 e-mails que vous avez envoyés"],
  checks: ["Montant retiré : 3900 € (absent de vos e-mails et de vos tarifs). Ajoutez vos prix vous-même si besoin."],
  collectedAt: "2026-11-07T13:05:00.000Z",
};

const sheet = (props: Partial<React.ComponentProps<typeof WelcomeSheet>> = {}) => (
  <WelcomeSheet teamId={1} teamName="Atelier Lumière" firstName="Camille" status="pret" profile={null} suggestion={suggestion} {...props} />
);

describe("Fenêtre de bienvenue", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    navigation.pathname = "/dashboard";
    window.localStorage.clear();
    setGreetingPlaying(false);
  });

  it("résume la fiche en trois blocs lisibles, sans jargon ni avertissement technique", () => {
    render(sheet());
    const dialog = screen.getByRole("dialog", { name: "Bienvenue, Camille" });
    for (const name of ["Votre activité", "Vos coordonnées", "Vos offres et votre ton"]) {
      expect(within(dialog).getByRole("region", { name })).toBeInTheDocument();
    }
    expect(within(dialog).getByText("06 12 34 56 78")).toBeInTheDocument();
    expect(within(dialog).getAllByText("À compléter").length).toBeGreaterThanOrEqual(1);
    expect(dialog.textContent).toContain("Préparée à partir de votre signature Gmail et 12 e-mails que vous avez envoyés");
    expect(dialog.textContent).not.toMatch(/Montant retiré|\bIA\b|Paramètres ›/);
    expect(within(dialog).queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("« Modifier » ouvre un bloc sur place ; « C’est parfait » enregistre tout, bloc ouvert compris", async () => {
    const user = userEvent.setup();
    render(sheet());
    const dialog = screen.getByRole("dialog", { name: "Bienvenue, Camille" });
    const contact = within(dialog).getByRole("region", { name: "Vos coordonnées" });
    await user.click(within(contact).getByRole("button", { name: "Modifier" }));
    expect(within(dialog).queryByLabelText("Ville")).not.toBeInTheDocument();
    const phone = within(contact).getByLabelText("Téléphone");
    await user.clear(phone);
    await user.type(phone, "07 00 00 00 00");
    await user.click(within(dialog).getByRole("button", { name: "C’est parfait" }));
    expect(actions.saveProfileAction).toHaveBeenCalledTimes(1);
    const form = actions.saveProfileAction.mock.calls[0]![1];
    expect(form.get("phone")).toBe("07 00 00 00 00");
    expect(form.get("teamName")).toBe("Atelier Lumière");
    expect(form.get("city")).toBe("Lyon");
    expect(form.get("tone")).toBe("chaleureux");
    expect(form.get("signature")).toBe("Camille Martin\nPhotographe de mariage");
    expect(await screen.findByRole("status")).toHaveTextContent("Fiche enregistrée.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("après l’enregistrement, la page se recharge sans fiche à valider : la confirmation reste affichée", async () => {
    const user = userEvent.setup();
    const { rerender } = render(sheet());
    await user.click(screen.getByRole("button", { name: "C’est parfait" }));
    await screen.findByRole("status");
    rerender(sheet({ status: null, suggestion: null }));
    expect(screen.getByRole("status")).toHaveTextContent("Fiche enregistrée.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("rien à valider : rien ne s’affiche", () => {
    render(sheet({ status: null, suggestion: null }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("« Terminé » referme le bloc et le résumé montre la correction", async () => {
    const user = userEvent.setup();
    render(sheet());
    const contact = screen.getByRole("region", { name: "Vos coordonnées" });
    await user.click(within(contact).getByRole("button", { name: "Modifier" }));
    const phone = within(contact).getByLabelText("Téléphone");
    await user.clear(phone);
    await user.type(phone, "07 11 22 33 44");
    await user.click(within(contact).getByRole("button", { name: "Terminé" }));
    expect(within(contact).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(contact).getByText("07 11 22 33 44")).toBeInTheDocument();
  });

  it("sans nom d’entreprise, le bloc d’activité s’ouvre seul avec le nom requis", () => {
    render(sheet({ teamName: "" }));
    const activity = screen.getByRole("region", { name: "Votre activité" });
    expect(within(activity).getByLabelText("Nom de l’entreprise")).toBeRequired();
  });

  it("« Plus tard » referme la fenêtre ; elle ne revient pas tout de suite", async () => {
    const user = userEvent.setup();
    const { unmount } = render(sheet());
    await user.click(screen.getByRole("button", { name: "Plus tard" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    unmount();
    render(sheet());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(actions.saveProfileAction).not.toHaveBeenCalled();
  });

  it("pendant la préparation : un accueil sobre ; « Découvrir en attendant », puis la fiche revient une fois prête", async () => {
    const user = userEvent.setup();
    const { rerender } = render(sheet({ status: "en_cours", suggestion: null }));
    const waiting = screen.getByRole("dialog", { name: "Bienvenue, Camille" });
    expect(waiting.textContent).toContain("Votre fiche se prépare à partir de votre compte Google.");
    await user.click(within(waiting).getByRole("button", { name: "Découvrir en attendant" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    rerender(sheet());
    expect(screen.getByRole("dialog", { name: "Bienvenue, Camille" })).toBeInTheDocument();
  });

  it("sans prénom, « Bienvenue » ; sur la page de la fiche, rien en double", () => {
    const { unmount } = render(sheet({ firstName: null }));
    expect(screen.getByRole("dialog", { name: "Bienvenue" })).toBeInTheDocument();
    unmount();
    navigation.pathname = "/dashboard/profil";
    render(sheet());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("l’Accueil salue d’abord : la fiche, prête ou en préparation, s’ouvre une fois le mot écrit", () => {
    setGreetingPlaying(true);
    const { unmount } = render(sheet());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    act(() => setGreetingPlaying(false));
    expect(screen.getByRole("dialog", { name: "Bienvenue, Camille" })).toBeInTheDocument();
    unmount();
    setGreetingPlaying(true);
    render(sheet({ status: "en_cours", suggestion: null }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    act(() => setGreetingPlaying(false));
    expect(screen.getByRole("dialog", { name: "Bienvenue, Camille" })).toHaveTextContent("Votre fiche se prépare");
  });
});
