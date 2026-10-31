import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";

import { TactileButton } from "@/components/ui/tactile-button";

describe("TactileButton", () => {
  it("renders children", () => {
    render(<TactileButton>Click me</TactileButton>);
    expect(screen.getByRole("button", { name: "Click me" })).toBeInTheDocument();
  });

  it("applies primary variant classes by default", () => {
    const { container } = render(<TactileButton>primary</TactileButton>);
    const el = container.firstChild as HTMLElement;
    expect(el.className).toContain("bg-[var(--tactile-soft)]");
  });

  it("applies secondary variant", () => {
    const { container } = render(<TactileButton variant="secondary">sec</TactileButton>);
    const el = container.firstChild as HTMLElement;
    expect(el.className).toContain("bg-[var(--tactile-l2)]");
  });

  it("applies quiet variant", () => {
    const { container } = render(<TactileButton variant="quiet">quiet</TactileButton>);
    const el = container.firstChild as HTMLElement;
    expect(el.className).toContain("bg-transparent");
  });

  it("applies destructive variant", () => {
    const { container } = render(<TactileButton variant="destructive">del</TactileButton>);
    const el = container.firstChild as HTMLElement;
    expect(el.className).toContain("bg-[var(--tactile-red)]");
  });

  it("renders loader when loading", () => {
    render(<TactileButton loading>Save</TactileButton>);
    const btn = screen.getByRole("button");
    expect(btn).toHaveAttribute("aria-busy", "true");
    expect(btn).toBeDisabled();
    expect(screen.getByText("Chargement…")).toBeInTheDocument();
  });

  it("uses loadingText when provided", () => {
    render(<TactileButton loading loadingText="Envoi…">Save</TactileButton>);
    expect(screen.getByText("Envoi…")).toBeInTheDocument();
  });

  it("sets aria-disabled when disabled", () => {
    render(<TactileButton disabled>no</TactileButton>);
    const btn = screen.getByRole("button");
    expect(btn).toHaveAttribute("aria-disabled", "true");
    expect(btn).toBeDisabled();
  });

  it("injects accent background for accent variant", () => {
    const { container } = render(
      <TactileButton variant="accent" accent="violet">
        accent
      </TactileButton>
    );
    const el = container.firstChild as HTMLElement;
    expect(el.style.background).toContain("var(--tactile-violet)");
  });

  it("applies size classes", () => {
    const { container } = render(<TactileButton size="lg">lg</TactileButton>);
    const el = container.firstChild as HTMLElement;
    expect(el.className).toContain("h-11");
  });

  it("renders icon size", () => {
    const { container } = render(<TactileButton size="icon" aria-label="icon" />);
    const el = container.firstChild as HTMLElement;
    expect(el.className).toContain("w-10");
  });
});
