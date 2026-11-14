import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  TactileDialog,
  TactileDialogTrigger,
  TactileDialogContent,
  TactileDialogHeader,
  TactileDialogTitle,
  TactileDialogDescription,
  TactileDialogFooter,
  TactileDialogClose,
} from "@/components/ui/tactile-dialog";
import { TactileButton } from "@/components/ui/tactile-button";

describe("TactileDialog", () => {
  const Harness = () => (
    <TactileDialog>
      <TactileDialogTrigger asChild>
        <TactileButton>Ouvrir</TactileButton>
      </TactileDialogTrigger>
      <TactileDialogContent>
        <TactileDialogHeader>
          <TactileDialogTitle>Titre modal</TactileDialogTitle>
          <TactileDialogDescription>Description de la modale</TactileDialogDescription>
        </TactileDialogHeader>
        <p>Contenu de la modale</p>
        <TactileDialogFooter>
          <TactileDialogClose asChild>
            <TactileButton variant="quiet">Fermer</TactileButton>
          </TactileDialogClose>
        </TactileDialogFooter>
      </TactileDialogContent>
    </TactileDialog>
  );

  it("opens on trigger click", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ouvrir" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("exposes dialog role and heading", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Ouvrir" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByRole("heading", { name: "Titre modal" })).toBeInTheDocument();
  });

  it("closes via close button", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Ouvrir" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Fermer" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("la croix se lit « Fermer la fenêtre » et ferme la fenêtre", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Ouvrir" }));
    await user.click(screen.getByRole("button", { name: "Fermer la fenêtre" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes on Escape", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Ouvrir" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders backdrop overlay", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Ouvrir" }));
    // overlay is a div with backdrop-blur; dialog present implies portal mounted
    expect(document.querySelector("[data-state='open']")).not.toBeNull();
  });

  it("injects accent glow variable when provided", async () => {
    const user = userEvent.setup();
    render(
      <TactileDialog>
        <TactileDialogTrigger asChild>
          <TactileButton>Open</TactileButton>
        </TactileDialogTrigger>
        <TactileDialogContent accent="violet" glow>
          <TactileDialogTitle>Accent</TactileDialogTitle>
        </TactileDialogContent>
      </TactileDialog>
    );
    await user.click(screen.getByRole("button", { name: "Open" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.style.getPropertyValue("--tactile-accent")).toBe("var(--tactile-violet)");
    expect(dialog.className).toContain("tactile-glow");
  });
});
