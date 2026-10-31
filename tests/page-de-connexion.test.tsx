import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import PageDeConnexion from "@/components/ui/page-de-connexion";

describe("PageDeConnexion", () => {
  it("renders accessible form", () => {
    render(<PageDeConnexion />);
    expect(screen.getByRole("heading", { name: /bon retour/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/adresse e-mail/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/mot de passe/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /se connecter/i })).toBeInTheDocument();
  });

  it("shows validation error when empty", async () => {
    const user = userEvent.setup();
    render(<PageDeConnexion />);
    await user.click(screen.getByRole("button", { name: /se connecter/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/renseigner/i);
  });

  it("shows loading then success feedback on submit", async () => {
    const user = userEvent.setup();
    render(<PageDeConnexion />);
    await user.type(screen.getByLabelText(/adresse e-mail/i), "demo@aumatly.fr");
    await user.type(screen.getByLabelText(/mot de passe/i), "secret");
    const button = screen.getByRole("button", { name: /se connecter/i });
    const clickPromise = user.click(button);
    expect(await screen.findByRole("button", { name: /connexion en cours/i })).toBeInTheDocument();
    await clickPromise;
    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument(), { timeout: 3000 });
    expect(screen.getByText(/connexion réussie/i)).toBeInTheDocument();
  });

  it("calls onSubmit prop when provided", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<PageDeConnexion onSubmit={onSubmit} />);
    await user.type(screen.getByLabelText(/adresse e-mail/i), "a@b.fr");
    await user.type(screen.getByLabelText(/mot de passe/i), "pw");
    await user.click(screen.getByRole("button", { name: /se connecter/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("a@b.fr", "pw"));
  });

  it("shows error when onSubmit rejects", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockRejectedValue(new Error("Identifiants invalides"));
    render(<PageDeConnexion onSubmit={onSubmit} />);
    await user.type(screen.getByLabelText(/adresse e-mail/i), "a@b.fr");
    await user.type(screen.getByLabelText(/mot de passe/i), "pw");
    await user.click(screen.getByRole("button", { name: /se connecter/i }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/invalides/i));
  });
});
