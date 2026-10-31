import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";

import { Sidebar } from "@/components/app/sidebar";

describe("Shell sidebar", () => {
  it("renders the five navigation groups", () => {
    render(<Sidebar />);
    expect(screen.getAllByRole("link", { name: /accueil/i }).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: /boîte triée/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /fichiers/i })).toBeInTheDocument();
  });
});
