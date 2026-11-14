import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";

import { IncomingCall } from "@/components/app/appel-entrant";

// L'alerte demande au serveur les appels signalés depuis un instant donné. Cet instant doit venir de l'horloge du
// serveur : avec celle de l'ordinateur (en avance de quelques secondes, ou page hydratée après l'appel), l'appel qui
// sonne juste après l'ouverture de la page n'était jamais affiché.
const SERVER_RENDER = "2026-11-14T17:59:00.000Z";
const ring = { id: 7, state: "sonne", number: "+33611223344", display: "06 11 22 33 44", at: "2026-11-14T17:59:01.000Z", caller: { leadId: 3, name: "Julie et Hugo", label: "Mariage le 12 juin" } };

describe("Appel entrant sur l’ordinateur", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
    // L'ordinateur a une minute d'avance sur le serveur.
    vi.setSystemTime(new Date("2026-11-14T18:00:00.000Z"));
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("la première vérification part de l’heure du serveur, et l’appel qui vient de sonner s’affiche", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const since = new URL(url, "http://aumatly.test").searchParams.get("depuis");
      const calls = since && Date.parse(ring.at) > Date.parse(since) ? [ring] : [];
      return new Response(JSON.stringify({ calls, now: "2026-11-14T17:59:04.000Z" }), { headers: { "content-type": "application/json" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<IncomingCall since={SERVER_RENDER} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(new URL(fetchMock.mock.calls[0]![0], "http://aumatly.test").searchParams.get("depuis")).toBe(SERVER_RENDER);
    expect(screen.getByRole("status", { name: "Appel entrant" })).toHaveTextContent("Julie et Hugo");
  });
});
