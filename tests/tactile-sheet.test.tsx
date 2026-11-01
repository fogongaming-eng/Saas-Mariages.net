import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import * as DialogPrimitive from "@radix-ui/react-dialog";

import TactileSheet from "@/components/ui/tactile-sheet";

const zIndexOf = (element: Element) => {
  const match = /(?:^|\s)z-(?:\[(\d+)\]|(\d+))(?:\s|$)/.exec(element.className);
  return match ? Number(match[1] ?? match[2]) : 0;
};

describe("TactileSheet", () => {
  // Régression : le tiroir passait sous le voile flouté, et le message ouvert depuis E-mails était illisible.
  it("le tiroir est au-dessus du voile flouté, et son contenu est lisible", () => {
    render(
      <TactileSheet open aria-describedby={undefined}>
        <DialogPrimitive.Title>Objet du message</DialogPrimitive.Title>
        <p>Corps du message</p>
      </TactileSheet>,
    );
    const sheet = screen.getByRole("dialog");
    expect(screen.getByText("Corps du message")).toBeVisible();
    const overlay = document.querySelector(".backdrop-blur-sm");
    expect(overlay).not.toBeNull();
    expect(zIndexOf(sheet)).toBeGreaterThan(zIndexOf(overlay!));
  });
});
