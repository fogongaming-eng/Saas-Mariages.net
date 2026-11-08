import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const actions = vi.hoisted(() => ({
  setDurationAction: vi.fn(async () => ({})),
  rescheduleAction: vi.fn(async () => ({})),
  setDoneAction: vi.fn(async () => ({})),
  addFeedbackAction: vi.fn(async () => ({ success: "Retour envoyé." })),
  assignTaskAction: vi.fn(async () => ({})),
  createProductionTaskAction: vi.fn(async () => ({})),
  updateTaskAction: vi.fn(async (_state: unknown, _form: FormData): Promise<Record<string, string>> => ({ success: "Modifications enregistrées." })),
  deleteTaskAction: vi.fn(async (_id: number): Promise<Record<string, string>> => ({ success: "Tâche supprimée." })),
  restoreTaskAction: vi.fn(async (_id: number): Promise<Record<string, string>> => ({ success: "Tâche rétablie." })),
  taskDetailAction: vi.fn(),
  proposeProductionAction: vi.fn(),
  sendProductionAction: vi.fn(async () => ({})),
  teamEventsAction: vi.fn(async (): Promise<unknown[]> => []),
  markTeamEventsReadAction: vi.fn(async () => undefined),
}));
vi.mock("@/app/(app)/dashboard/taches/production-actions", () => actions);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/dashboard/taches",
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));

import { TaskWorkspace } from "@/components/app/production/task-workspace";
import { ToasterProvider } from "@/components/ui/toaster";

const NOW = "2026-11-10T09:00:00.000Z";
const members = [{ userId: 1, name: "Inès", job: "Coordination" }, { userId: 2, name: "Léo", job: "Cuisinier" }];
const summary = (id: number, extra: Record<string, unknown>) => ({
  id, title: `Tâche ${id}`, description: null, kind: "production", status: "a_faire" as const, durationMinutes: 60,
  deadlineAt: null, scheduledStart: null, scheduledEnd: null, late: false, assignee: { id: 2, name: "Léo" },
  createdBy: { id: 1, name: "Inès" }, lead: null, quoteId: null, doneAt: null, feedbackCount: 0, ...extra,
});
const tasks = [
  summary(1, { title: "Commander les fleurs", deadlineAt: "2026-11-09T17:00:00.000Z" }),
  summary(2, { title: "Foie gras mi-cuit", scheduledStart: "2026-11-10T13:00:00.000Z", scheduledEnd: "2026-11-10T15:00:00.000Z", lead: { id: 3, coupleName: "Léa & Thomas", weddingDate: "2026-11-14" } }),
  summary(3, { title: "Pain maison", scheduledStart: "2026-11-12T08:00:00.000Z", scheduledEnd: "2026-11-12T09:00:00.000Z" }),
  summary(4, { title: "Bouillon", status: "terminee", doneAt: "2026-11-09T15:00:00.000Z" }),
];
const detailOf = (id: number) => {
  const task = tasks.find((entry) => entry.id === id)!;
  return { task, client: null, quote: null, feedback: [] };
};
const newTask = { me: 1, members, clients: [], quotes: [] };

const workspace = (props: Partial<React.ComponentProps<typeof TaskWorkspace>> = {}) => (
  <ToasterProvider>
    <TaskWorkspace tasks={tasks} initialDetail={null} initialSelected={null} members={members} me={1} isOwner scope="moi" newTask={newTask} now={NOW} {...props} />
  </ToasterProvider>
);
const row = (name: string) => screen.getByRole("listitem", { name });

beforeEach(() => {
  vi.clearAllMocks();
  actions.taskDetailAction.mockImplementation(async (id: number) => ({ ok: true, detail: detailOf(id) }));
});

describe("Tâches à part", () => {
  it("quatre groupes dans l’ordre de l’urgence ; aucun panneau tant qu’aucune tâche n’est choisie", () => {
    render(workspace());
    expect(screen.getByRole("heading", { level: 1, name: "Tâches" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent?.replace(/\d+$/, "").trim())).toEqual(["En retard", "Aujourd’hui", "À venir", "Terminées"]);
    expect(within(row("Commander les fleurs")).getByText("Commander les fleurs")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("ouvrir une tâche : un panneau découpé en Détails, Planning, Équipe, Échanges", async () => {
    const user = userEvent.setup();
    render(workspace());
    await user.click(within(row("Foie gras mi-cuit")).getByRole("button", { name: /^Foie gras mi-cuit/ }));
    const panel = await screen.findByRole("dialog", { name: "Foie gras mi-cuit" });
    expect(within(panel).getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Détails", "Planning", "Équipe", "Échanges"]);
    expect(actions.taskDetailAction).toHaveBeenCalledWith(2);
    await user.click(within(panel).getByRole("tab", { name: "Équipe" }));
    expect(within(panel).getByText("Léo")).toBeInTheDocument();
  });

  it("la personne qui réalise sans l’avoir créée ne peut pas supprimer", async () => {
    const user = userEvent.setup();
    render(workspace({ me: 2, isOwner: false }));
    await user.click(within(row("Pain maison")).getByRole("button", { name: "Actions pour « Pain maison »" }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Modifier" })).toBeInTheDocument();
    expect(within(menu).queryByRole("menuitem", { name: "Supprimer" })).toBeNull();
  });

  it("supprimer : la ligne disparaît, « Tâche supprimée. » et « Annuler » la rétablit", async () => {
    const user = userEvent.setup();
    render(workspace());
    await user.click(within(row("Pain maison")).getByRole("button", { name: "Actions pour « Pain maison »" }));
    await user.click(await screen.findByRole("menuitem", { name: "Supprimer" }));
    await waitFor(() => expect(actions.deleteTaskAction).toHaveBeenCalledWith(3));
    expect(screen.queryByRole("listitem", { name: "Pain maison" })).not.toBeInTheDocument();
    const toast = await screen.findByRole("status");
    expect(toast).toHaveTextContent("Tâche supprimée.");
    await user.click(within(toast).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(actions.restoreTaskAction).toHaveBeenCalledWith(3));
    expect(await screen.findByRole("listitem", { name: "Pain maison" })).toBeInTheDocument();
  });

  it("modifier : titre, échéance, durée et personne enregistrés depuis le panneau", async () => {
    const user = userEvent.setup();
    render(workspace());
    await user.click(within(row("Pain maison")).getByRole("button", { name: "Actions pour « Pain maison »" }));
    await user.click(await screen.findByRole("menuitem", { name: "Modifier" }));
    const panel = await screen.findByRole("dialog", { name: "Pain maison" });
    const title = within(panel).getByLabelText("Titre");
    await user.clear(title);
    await user.type(title, "Pain maison aux noix");
    await user.clear(within(panel).getByLabelText("Durée, marge comprise"));
    await user.type(within(panel).getByLabelText("Durée, marge comprise"), "1 h 30");
    await user.click(within(panel).getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(actions.updateTaskAction).toHaveBeenCalled());
    const form = actions.updateTaskAction.mock.calls[0]![1];
    expect(form.get("taskId")).toBe("3");
    expect(form.get("title")).toBe("Pain maison aux noix");
    expect(form.get("duration")).toBe("1 h 30");
    expect(form.has("assigneeId")).toBe(true);
  });

  it("tout vide : un état vide qui propose « Nouvelle tâche »", () => {
    render(workspace({ tasks: [] }));
    expect(screen.getByText("Aucune tâche pour vous")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Nouvelle tâche|Créer une tâche/ }).length).toBeGreaterThan(0);
  });
});
