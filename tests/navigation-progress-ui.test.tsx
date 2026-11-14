import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

const route = vi.hoisted(() => ({ pathname: "/dashboard", search: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => route.pathname,
  useSearchParams: () => new URLSearchParams(route.search),
}));

import { NavigationProgress } from "@/components/app/navigation-progress";

// Les liens Next empêchent la navigation du navigateur et changent de page eux-mêmes : on fait pareil ici.
const page = (extra?: React.ReactNode) => (
  <>
    <NavigationProgress />
    <a href="/dashboard/taches" onClick={(event) => event.preventDefault()}>Tâches</a>
    <a href="/dashboard?onglet=rapports" onClick={(event) => event.preventDefault()}>Rapports</a>
    {extra}
  </>
);
const status = () => screen.queryByRole("status", { name: "Chargement" });

describe("Chargement entre deux pages de l’espace", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    route.pathname = "/dashboard";
    route.search = "";
  });
  afterEach(() => vi.useRealTimers());

  it("une navigation rapide ne montre rien ; une navigation qui dure montre une fine barre de progression, jusqu’à la nouvelle page", () => {
    const { rerender } = render(page());
    fireEvent.click(screen.getByRole("link", { name: "Tâches" }));
    act(() => { vi.advanceTimersByTime(300); });
    expect(status()).not.toBeInTheDocument();
    route.pathname = "/dashboard/taches";
    rerender(page());
    act(() => { vi.advanceTimersByTime(1000); });
    expect(status()).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "Rapports" }));
    act(() => { vi.advanceTimersByTime(450); });
    expect(status()).toBeInTheDocument();
    route.pathname = "/dashboard";
    route.search = "onglet=rapports";
    rerender(page());
    expect(status()).not.toBeInTheDocument();
  });

  it("rien pour un lien qui ne change pas de page dans l’espace", () => {
    const prevent = (event: React.MouseEvent) => event.preventDefault();
    render(page(
      <>
        <a href="/dashboard" onClick={prevent}>Même page</a>
        <a href="/dashboard#a-faire" onClick={prevent}>Ancre</a>
        <a href="https://exemple.fr/" onClick={prevent}>Ailleurs</a>
        <a href="/api/google/start" onClick={prevent}>Google</a>
        <a href="/dashboard/taches" target="_blank" rel="noreferrer" onClick={prevent}>Nouvel onglet</a>
        <a href="/dashboard/export" download onClick={prevent}>Télécharger</a>
      </>,
    ));
    for (const name of ["Même page", "Ancre", "Ailleurs", "Google", "Nouvel onglet", "Télécharger"]) {
      fireEvent.click(screen.getByRole("link", { name }));
    }
    fireEvent.click(screen.getByRole("link", { name: "Tâches" }), { metaKey: true });
    act(() => { vi.advanceTimersByTime(1000); });
    expect(status()).not.toBeInTheDocument();
  });

  it("une navigation qui n’aboutit pas ne laisse pas la barre indéfiniment", () => {
    render(page());
    fireEvent.click(screen.getByRole("link", { name: "Tâches" }));
    act(() => { vi.advanceTimersByTime(1000); });
    expect(status()).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(12_000); });
    expect(status()).not.toBeInTheDocument();
  });
});
