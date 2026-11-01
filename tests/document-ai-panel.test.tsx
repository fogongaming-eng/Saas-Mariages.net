import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { DocumentAiPanel } from "@/components/app/document-ai-panel";

/** Réponse en flux comme celle du serveur : une ligne JSON par événement, envoyées l'une après l'autre. */
function streamOf(lines: object[], gate?: Promise<void>) {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      for (const [index, line] of lines.entries()) {
        if (index === lines.length - 1 && gate) await gate;
        controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
      }
      controller.close();
    },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("Rédaction par l’IA dans un document", () => {
  it("un modèle en un clic : le texte s’écrit en direct, puis s’ajoute au document après relecture", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const fetchMock = vi.fn(async () => new Response(streamOf([
      { type: "text", text: "Devis — Léa " },
      { type: "text", text: "& Thomas\n- Reportage photo : 1 800 € HT" },
      { type: "done", text: "Devis — Léa & Thomas\n- Reportage photo : 1 800 € HT", checks: ["Montant absent de vos tarifs : 2100 €."], runId: 3, mode: "replace" },
    ], gate)));
    vi.stubGlobal("fetch", fetchMock);
    const onInsert = vi.fn();
    const user = userEvent.setup();
    render(<DocumentAiPanel target={{ kind: "destination", id: 7 }} content="" leads={[{ id: 12, coupleName: "Léa & Thomas", weddingDate: "2027-06-12" }]} aiReady onInsert={onInsert} />);

    // Document vide : « Continuer » et « Améliorer » ne s'appliquent pas encore ; « Devis » est proposé d'emblée.
    expect(screen.getByRole("radio", { name: "Continuer" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "Devis" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByLabelText("Pour la demande")).toHaveValue("12");
    await user.click(screen.getByRole("button", { name: "Rédiger" }));

    const live = await screen.findByLabelText("Texte rédigé par l’IA");
    await waitFor(() => expect(live).toHaveTextContent("Devis — Léa & Thomas"));
    expect(screen.getByRole("button", { name: /Arrêter/ })).toBeInTheDocument();
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body).toMatchObject({ target: { kind: "destination", id: 7 }, preset: "devis", leadId: 12, content: "" });
    expect(body.requestKey).toMatch(/^[0-9a-f-]{36}$/);

    release();
    const checks = await screen.findByRole("alert");
    expect(within(checks).getByText(/2100 €/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Remplacer le document/ }));
    expect(onInsert).toHaveBeenCalledWith("Devis — Léa & Thomas\n- Reportage photo : 1 800 € HT", "replace");
  });

  it("erreur du serveur affichée en clair ; sans IA configurée, rien n’est lancé", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(streamOf([{ type: "error", message: "L’IA ne répond pas pour le moment." }]), { status: 503 })));
    const user = userEvent.setup();
    const { unmount } = render(<DocumentAiPanel target={{ kind: "drive", id: "doc-drive-000001" }} content="Déjà écrit." leads={[]} aiReady onInsert={vi.fn()} />);
    expect(screen.getByRole("radio", { name: "Continuer" })).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("button", { name: "Rédiger" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("L’IA ne répond pas pour le moment.");
    unmount();
    render(<DocumentAiPanel target={{ kind: "drive", id: "doc-drive-000001" }} content="" leads={[]} aiReady={false} onInsert={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Rédiger" })).toBeDisabled();
    expect(screen.getByText(/IA indisponible/)).toBeInTheDocument();
  });
});
