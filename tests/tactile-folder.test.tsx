import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { TactileFolder } from "@/components/ui/tactile-folder";

describe("TactileFolder", () => {
  it("renders children and title", () => {
    render(<TactileFolder title="Dossier">contenu</TactileFolder>);
    expect(screen.getByText("Dossier")).toBeInTheDocument();
    expect(screen.getByText("contenu")).toBeInTheDocument();
  });

  it("renders stacked sheets", () => {
    const { container } = render(<TactileFolder>sheet</TactileFolder>);
    expect(container.querySelector(".sheet.back1")).toBeInTheDocument();
    expect(container.querySelector(".sheet.back2")).toBeInTheDocument();
    expect(container.querySelector(".cover")).toBeInTheDocument();
  });

  it("applies variant data attribute", () => {
    const { container } = render(<TactileFolder variant="dark">d</TactileFolder>);
    const el = container.firstChild as HTMLElement;
    expect(el).toHaveAttribute("data-variant", "dark");
  });

  it("applies art gradient to art zone", () => {
    const { container } = render(<TactileFolder art="linear-gradient(red, blue)">a</TactileFolder>);
    const art = container.querySelector(".art") as HTMLElement;
    expect(art.style.background).toContain("linear-gradient");
  });

  it("renders action button with default +", () => {
    render(<TactileFolder action="···">a</TactileFolder>);
    expect(screen.getByRole("button", { name: "···" })).toBeInTheDocument();
  });

  it("supports keyboard activation when onClick provided", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<TactileFolder onClick={onClick}>k</TactileFolder>);
    const el = screen.getByText("k").closest("[data-slot='tactile-folder']") as HTMLElement;
    el.focus();
    await user.keyboard("{Enter}");
    expect(onClick).toHaveBeenCalled();
  });
});