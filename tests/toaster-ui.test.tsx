import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ToasterProvider, useToast } from "@/components/ui/toaster";

function Trigger({ message, onUndo }: { message: string; onUndo?: () => void }) {
  const { show } = useToast();
  return (
    <button type="button" onClick={() => show({ message, action: onUndo ? { label: "Annuler", onClick: onUndo } : undefined })}>
      Déclencher {message}
    </button>
  );
}

describe("Notifications avec « Annuler »", () => {
  afterEach(() => vi.useRealTimers());

  it("affiche le message ; « Annuler » appelle l’action et referme", async () => {
    const onUndo = vi.fn();
    const user = userEvent.setup();
    render(<ToasterProvider><Trigger message="Tâche supprimée." onUndo={onUndo} /></ToasterProvider>);
    await user.click(screen.getByRole("button", { name: /Déclencher/ }));
    expect(screen.getByRole("status")).toHaveTextContent("Tâche supprimée.");
    await user.click(screen.getByRole("button", { name: "Annuler" }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Tâche supprimée.")).not.toBeInTheDocument();
  });

  it("disparaît seul après 8 secondes", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<ToasterProvider><Trigger message="Tâche supprimée." onUndo={() => {}} /></ToasterProvider>);
    await user.click(screen.getByRole("button", { name: /Déclencher/ }));
    act(() => { vi.advanceTimersByTime(7_900); });
    expect(screen.getByText("Tâche supprimée.")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(200); });
    expect(screen.queryByText("Tâche supprimée.")).not.toBeInTheDocument();
  });

  it("un nouveau message remplace l’ancien", async () => {
    const user = userEvent.setup();
    render(
      <ToasterProvider>
        <Trigger message="Premier." />
        <Trigger message="Second." />
      </ToasterProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Déclencher Premier." }));
    await user.click(screen.getByRole("button", { name: "Déclencher Second." }));
    expect(screen.queryByText("Premier.")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Second.");
  });
});
