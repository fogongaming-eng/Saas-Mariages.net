import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const actions = vi.hoisted(() => ({ declineTaskProposalAction: vi.fn(async () => ({ success: "C’est noté." })) }));
vi.mock("@/app/(app)/dashboard/taches/production-actions", () => actions);
vi.mock("@/components/app/production/new-task-dialog", () => ({
  NewTaskButton: ({ label, mode, clientId }: { label: string; mode: string; clientId: number }) => <button type="button" data-mode={mode} data-client={clientId}>{label}</button>,
}));

import { TaskProposals } from "@/components/app/production/task-proposals";

const data = { members: [], me: 1, clients: [], quotes: [] };

describe("Tâches proposées après un devis signé", () => {
  it("propose de préparer les tâches avec l’IA, et « Non merci » ne revient pas", async () => {
    const user = userEvent.setup();
    render(<TaskProposals data={data} proposals={[{ quoteId: 12, leadId: 7, client: "Léa & Thomas", eventDate: "2027-06-14", totalCents: 110_000 }]} />);
    expect(screen.getByText("Devis signé pour Léa & Thomas (14/06/2027) : voulez-vous préparer les tâches ?")).toBeInTheDocument();
    const prepare = screen.getByRole("button", { name: "Préparer les tâches" });
    expect(prepare).toHaveAttribute("data-mode", "devis");
    expect(prepare).toHaveAttribute("data-client", "7");
    await user.click(screen.getByRole("button", { name: "Non merci" }));
    expect(actions.declineTaskProposalAction).toHaveBeenCalledWith(12);
    expect(screen.queryByText(/Devis signé/)).not.toBeInTheDocument();
  });

  it("rien à proposer : rien d’affiché", () => {
    const { container } = render(<TaskProposals data={data} proposals={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
