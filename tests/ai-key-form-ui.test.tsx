import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const actions = vi.hoisted(() => ({
  saveGeminiKeyAction: vi.fn(async (_state: unknown, form: FormData) =>
    String(form.get("key")).startsWith("AQ.")
      ? { success: "Clé vérifiée et enregistrée : Gemini (« gemini-3.5-flash-lite ») est en service.", at: 1 }
      : { error: "Google refuse cette clé." }),
}));
vi.mock("@/app/(app)/dashboard/parametres/ia/actions", () => actions);

import { AiKeyForm } from "@/components/app/ai-key-form";

describe("Coller la clé Gemini", () => {
  beforeEach(() => vi.clearAllMocks());

  it("champ masqué ; une bonne clé est confirmée et le champ vidé", async () => {
    const user = userEvent.setup();
    render(<AiKeyForm configured={false} />);
    const field = screen.getByLabelText("Collez votre clé Gemini");
    expect(field).toHaveAttribute("type", "password");
    expect(field).toHaveAttribute("autocomplete", "off");
    await user.type(field, "AQ.Ab8RN6Lmq_x-Example1234567890");
    await user.click(screen.getByRole("button", { name: "Vérifier et enregistrer" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Gemini (« gemini-3.5-flash-lite ») est en service");
    expect(screen.getByLabelText("Collez votre clé Gemini")).toHaveValue("");
  });

  it("une clé refusée : le refus de Google est expliqué", async () => {
    const user = userEvent.setup();
    render(<AiKeyForm configured />);
    await user.type(screen.getByLabelText("Remplacer la clé Gemini"), "AIzaSyD-Example_1234567890abcdefghij-bad");
    await user.click(screen.getByRole("button", { name: "Vérifier et enregistrer" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Google refuse cette clé.");
  });
});
