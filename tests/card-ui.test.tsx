import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { Card } from "@/components/ui/card";

describe("Carte commune : une surface neutre", () => {
  it("pas de halo ni d’enveloppe intérieure ; coins de 12 px, bordure et fond de carte comme les pages refaites", () => {
    const { container } = render(<Card className="p-4" data-testid="carte"><p>Contenu</p></Card>);
    const card = screen.getByTestId("carte");
    expect(card.children).toHaveLength(1);
    expect(card.firstElementChild?.tagName).toBe("P");
    expect(card).toHaveClass("rounded-xl", "border", "bg-card", "p-4");
    expect(card).not.toHaveClass("rounded-2xl");
    expect(container.innerHTML).not.toMatch(/blur|438BFF|--bl/);
  });
});
