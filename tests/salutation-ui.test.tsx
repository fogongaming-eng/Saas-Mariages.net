import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/app/(app)/dashboard/parametres/salutation/actions", () => ({ saveGreetingModeAction: vi.fn() }));

import { saveGreetingModeAction } from "@/app/(app)/dashboard/parametres/salutation/actions";
import { SalutationForm } from "@/app/(app)/dashboard/parametres/salutation/salutation-form";

const CALENDAR = "Le calendrier écrit le mot";
const TEXT = "Un texte au-dessus du calendrier";
const NONE = "Aucune salutation";

describe("Paramètres › Salutation", () => {
  // Corps entre accolades : une fonction renvoyée par beforeEach serait appelée après le test.
  beforeEach(() => { vi.mocked(saveGreetingModeAction).mockReset(); });

  it("trois choix, le réglage actuel coché ; en choisir un l’enregistre aussitôt", async () => {
    vi.mocked(saveGreetingModeAction).mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    render(<SalutationForm current="calendrier" firstName="Camille" />);
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.getByRole("radio", { name: CALENDAR })).toBeChecked();
    expect(screen.getByRole("radio", { name: TEXT })).toHaveAccessibleDescription("«\u00a0Bonjour, Camille\u00a0» en toutes lettres, sans animation.");
    await user.click(screen.getByRole("radio", { name: TEXT }));
    expect(saveGreetingModeAction).toHaveBeenCalledWith("texte");
    expect(await screen.findByText("Réglage enregistré.")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: TEXT })).toBeChecked();
    expect(screen.getByRole("radio", { name: CALENDAR })).not.toBeChecked();
  });

  it("enregistrement impossible : le choix précédent revient, avec la raison", async () => {
    vi.mocked(saveGreetingModeAction).mockRejectedValue(new Error("Réseau coupé"));
    const user = userEvent.setup();
    render(<SalutationForm current="texte" firstName={null} />);
    expect(screen.getByRole("radio", { name: TEXT })).toHaveAccessibleDescription("«\u00a0Bonjour\u00a0» en toutes lettres, sans animation.");
    await user.click(screen.getByRole("radio", { name: NONE }));
    expect(await screen.findByText("Réglage non enregistré : vérifiez la connexion, puis réessayez.")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: TEXT })).toBeChecked();
    expect(screen.getByRole("radio", { name: NONE })).not.toBeChecked();
  });
});
