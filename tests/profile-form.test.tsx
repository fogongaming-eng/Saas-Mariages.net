import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/app/(app)/dashboard/actions", () => ({
  saveProfileAction: vi.fn(async () => ({})),
  prefillProfileAction: vi.fn(async () => ({})),
  addBlockedDateAction: vi.fn(async () => ({})),
}));

import { PrefillProfileButton, ProfileForm } from "@/app/(app)/dashboard/profil/forms";

describe("Mon activité : fiche pré-remplie par l’IA", () => {
  it("les champs vides reçoivent la proposition, repérée ; ce que le prestataire a écrit reste prioritaire", () => {
    render(
      <ProfileForm
        teamName="Atelier Lumière"
        canEdit
        profile={{ teamId: 1, trade: "Vidéaste", city: null, serviceArea: null, description: null, offers: null, pricing: null, tone: "chaleureux", signature: null, replyEmail: null, phone: null, website: null, evaluation: {}, updatedAt: new Date() }}
        suggestion={{ trade: "Photographe de mariage", offers: "Formule Signature : 2 400 €", replyEmail: "camille@atelier.fr", tone: "professionnel" }}
      />,
    );
    expect(screen.getByLabelText(/^Métier/)).toHaveValue("Vidéaste");
    expect(screen.getByLabelText(/^Offres et prestations/)).toHaveValue("Formule Signature : 2 400 €");
    expect(screen.getByLabelText(/^Adresse de réponse/)).toHaveValue("camille@atelier.fr");
    expect(screen.getAllByText("proposé par l’IA")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Enregistrer le profil" })).toBeEnabled();
  });

  it("sans proposition : le formulaire habituel, et le bouton pour la demander", () => {
    render(<><ProfileForm teamName="Atelier" canEdit profile={null} /><PrefillProfileButton again={false} /></>);
    expect(screen.queryByText("proposé par l’IA")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Récupérer mes informations/ })).toBeInTheDocument();
  });
});
