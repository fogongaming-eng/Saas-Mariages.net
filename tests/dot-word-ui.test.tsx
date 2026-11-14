import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { DotLoader, DotWord } from "@/components/app/dot-word";
import { wordPixels } from "@/lib/greeting/dot-font";

describe("Cases qui écrivent : la 404 et le chargement", () => {
  it("le mot est écrit avec exactement les cases de sa police de points, dans une grille de sept lignes nommée", () => {
    render(<DotWord word="404" label="Erreur 404" />);
    const image = screen.getByRole("img", { name: "Erreur 404" });
    const lit = [...image.querySelectorAll<HTMLElement>("[data-on]")].map((cell) => `${cell.dataset.x},${cell.dataset.y}`).sort();
    const { width, cells } = wordPixels("404");
    expect(lit).toEqual(cells.map(([column, row]) => `${column},${row}`).sort());
    // Une colonne éteinte de chaque côté du mot : la grille entière, comme un morceau de calendrier.
    expect(image.children).toHaveLength((width + 2) * 7);
  });

  it("le chargement est annoncé aux lecteurs d’écran, sans texte à l’écran", () => {
    render(<DotLoader />);
    const status = screen.getByRole("status", { name: "Chargement" });
    expect(status.textContent).toBe("");
  });
});
