import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const navigation = vi.hoisted(() => ({ pathname: "/dashboard" }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname, useRouter: () => ({ refresh: vi.fn() }) }));
const actions = vi.hoisted(() => ({ saveProfileAction: vi.fn(async (_state: unknown, _form: FormData) => ({ success: "Profil enregistré : il sera utilisé pour vos prochaines réponses." })) }));
vi.mock("@/app/(app)/dashboard/actions", () => actions);

import { ProfileReview, type ReviewSuggestion } from "@/components/app/profile-review";

const suggestion: ReviewSuggestion = {
  data: { signature: "Camille Martin\nPhotographe de mariage", phone: "06 12 34 56 78", website: "https://atelier-lumiere.fr", city: "Lyon", trade: "Photographe de mariage", replyEmail: "camille@atelier.fr", offers: "Formule Signature : 2 400 €" },
  origins: { signature: "Signature Gmail", phone: "Signature Gmail", website: "Signature Gmail", city: "Signature Gmail", trade: "Signature Gmail", replyEmail: "Adresse Gmail reliée", offers: "IA, d’après vos e-mails et vos tarifs" },
  sources: ["votre signature Gmail", "12 e-mails que vous avez envoyés"],
  checks: ["Montant retiré : 3900 € (absent de vos e-mails et de vos tarifs). Ajoutez vos prix vous-même si besoin."],
  collectedAt: "2026-11-07T13:05:00.000Z",
};

describe("Fiche de l’entreprise validée en une fois", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    navigation.pathname = "/dashboard";
    window.localStorage.clear();
  });

  it("s’ouvre seule quand Aumatly a fini : chaque champ dit d’où il vient, ou qu’il est à compléter", () => {
    render(<ProfileReview teamId={1} teamName="Atelier Lumière" status="pret" profile={null} suggestion={suggestion} />);
    const dialog = screen.getByRole("dialog", { name: "Votre fiche est prête" });
    expect(dialog.textContent).toContain("d’après votre signature Gmail, 12 e-mails que vous avez envoyés");
    expect(within(dialog).getByLabelText(/^Téléphone/)).toHaveValue("06 12 34 56 78");
    expect(within(dialog).getByLabelText(/^Site web/)).toHaveValue("https://atelier-lumiere.fr");
    expect(within(dialog).getByLabelText(/^Nom de l’entreprise/)).toHaveValue("Atelier Lumière");
    expect(within(dialog).getAllByText("Signature Gmail").length).toBeGreaterThanOrEqual(5);
    expect(within(dialog).getByText("Adresse Gmail reliée")).toBeInTheDocument();
    expect(within(dialog).getAllByText("À compléter").length).toBeGreaterThanOrEqual(3);
    expect(within(dialog).getByText(/Montant retiré : 3900 €/)).toBeInTheDocument();
  });

  it("« Valider ma fiche » enregistre tout ce qui est affiché, corrections comprises", async () => {
    const user = userEvent.setup();
    render(<ProfileReview teamId={1} teamName="Atelier Lumière" status="pret" profile={{ trade: "Vidéaste" }} suggestion={suggestion} />);
    const dialog = screen.getByRole("dialog", { name: "Votre fiche est prête" });
    expect(within(dialog).getByLabelText(/^Métier/)).toHaveValue("Vidéaste");
    expect(within(dialog).getByText("Déjà enregistré")).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText(/^Ville/));
    await user.type(within(dialog).getByLabelText(/^Ville/), "Villeurbanne");
    await user.click(within(dialog).getByRole("button", { name: "Valider ma fiche" }));
    expect(actions.saveProfileAction).toHaveBeenCalledTimes(1);
    const form = actions.saveProfileAction.mock.calls[0]![1];
    expect(form.get("teamName")).toBe("Atelier Lumière");
    expect(form.get("trade")).toBe("Vidéaste");
    expect(form.get("city")).toBe("Villeurbanne");
    expect(form.get("phone")).toBe("06 12 34 56 78");
    expect(form.get("signature")).toBe("Camille Martin\nPhotographe de mariage");
    expect(form.get("tone")).toBe("chaleureux");
    expect(await screen.findByText("C’est réglé. Pour corriger plus tard : Paramètres › Profil de l’entreprise.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("« Plus tard » referme la fenêtre ; elle ne revient pas tout de suite", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ProfileReview teamId={1} teamName="Atelier Lumière" status="pret" profile={null} suggestion={suggestion} />);
    await user.click(screen.getByRole("button", { name: "Plus tard" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    unmount();
    render(<ProfileReview teamId={1} teamName="Atelier Lumière" status="pret" profile={null} suggestion={suggestion} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(actions.saveProfileAction).not.toHaveBeenCalled();
  });

  it("pendant la récupération : un avis discret ; sur la page Profil, rien en double", () => {
    const { unmount } = render(<ProfileReview teamId={1} teamName="Atelier Lumière" status="en_cours" profile={null} suggestion={null} />);
    expect(screen.getByRole("status").textContent).toContain("Aumatly rassemble vos informations");
    unmount();
    navigation.pathname = "/dashboard/profil";
    render(<ProfileReview teamId={1} teamName="Atelier Lumière" status="pret" profile={null} suggestion={suggestion} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
