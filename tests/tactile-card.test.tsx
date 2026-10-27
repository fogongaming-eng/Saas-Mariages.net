import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { TactileCard } from "@/components/ui/tactile-card";

describe("TactileCard", () => {
  it("renders children", () => {
    render(<TactileCard>Hello</TactileCard>);
    expect(screen.getByText("Hello")).toBeInTheDocument();
  });

  it("applies default variant classes", () => {
    const { container } = render(<TactileCard>default</TactileCard>);
    const el = container.firstChild as HTMLElement;
    expect(el.className).toContain("bg-[var(--tactile-l2)]");
    expect(el.className).toContain("shadow-[var(--tactile-e1)]");
  });

  it("applies selected variant classes", () => {
    const { container } = render(<TactileCard variant="selected">sel</TactileCard>);
    const el = container.firstChild as HTMLElement;
    expect(el.className).toContain("shadow-[var(--tactile-e2)]");
  });

  it("applies quiet variant classes", () => {
    const { container } = render(<TactileCard variant="quiet">quiet</TactileCard>);
    const el = container.firstChild as HTMLElement;
    expect(el.className).toContain("bg-[var(--tactile-l1)]");
  });

  it("injects glow CSS variable for accent", () => {
    const { container } = render(<TactileCard accent="violet" glow>v</TactileCard>);
    const el = container.firstChild as HTMLElement;
    expect(el.style.getPropertyValue("--tactile-accent")).toBe("var(--tactile-violet)");
    expect(el.className).toContain("tactile-glow");
  });

  it("does not inject accent variable when none provided", () => {
    const { container } = render(<TactileCard>noaccent</TactileCard>);
    const el = container.firstChild as HTMLElement;
    expect(el.style.getPropertyValue("--tactile-accent")).toBe("");
  });

  it("sets aria-disabled and focusable contract", () => {
    const { container } = render(<TactileCard disabled>disabled</TactileCard>);
    const el = container.firstChild as HTMLElement;
    expect(el).toHaveAttribute("aria-disabled", "true");
  });

  it("interactive variant exposes pointer cursor", () => {
    const { container } = render(<TactileCard interactive>click</TactileCard>);
    const el = container.firstChild as HTMLElement;
    expect(el.className).toContain("cursor-pointer");
  });

  it("supports keyboard focus (tabIndex)", async () => {
    const user = userEvent.setup();
    render(<TactileCard tabIndex={0}>focusable</TactileCard>);
    const el = screen.getByText("focusable");
    await user.tab();
    expect(el).toHaveFocus();
  });
});
