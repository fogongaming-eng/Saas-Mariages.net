import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const actions = vi.hoisted(() => ({
  setDurationAction: vi.fn(async () => ({ success: "2 h 30, prévue samedi 14 novembre, 07:00 → 09:30." })),
  rescheduleAction: vi.fn(async () => ({})),
  setDoneAction: vi.fn(async () => ({})),
  addFeedbackAction: vi.fn(async () => ({ success: "Retour envoyé." })),
  assignTaskAction: vi.fn(async () => ({})),
  createProductionTaskAction: vi.fn(async (_state: unknown, _form: FormData): Promise<Record<string, string>> => ({})),
  taskDetailAction: vi.fn(),
  proposeProductionAction: vi.fn(),
  sendProductionAction: vi.fn(async () => ({ success: "2 tâches envoyées." })),
  teamEventsAction: vi.fn(async (): Promise<unknown[]> => []),
  markTeamEventsReadAction: vi.fn(async () => undefined),
}));
vi.mock("@/app/(app)/dashboard/taches/production-actions", () => actions);
const navigation = vi.hoisted(() => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn(), params: new URLSearchParams("tache=7") }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: navigation.refresh, replace: navigation.replace, push: navigation.push }),
  useSearchParams: () => navigation.params,
  usePathname: () => "/dashboard/taches",
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));

import { TaskWorkspace } from "@/components/app/production/task-workspace";
import { NewTaskButton } from "@/components/app/production/new-task-dialog";
import { ProductionPlanner } from "@/components/app/production/production-planner";
import { FluxBell, TeamFluxProvider } from "@/components/app/team-flux";

const members = [{ userId: 1, name: "Inès", job: "Coordination" }, { userId: 2, name: "Léo", job: "Cuisinier" }];
const detail = {
  task: {
    id: 7, title: "Foie gras mi-cuit", description: "110 parts", kind: "production", status: "a_faire" as const, durationMinutes: null,
    deadlineAt: "2026-11-14T11:00:00.000Z", scheduledStart: null, scheduledEnd: null, late: false,
    assignee: { id: 2, name: "Léo" }, createdBy: { id: 1, name: "Inès" }, lead: { id: 3, coupleName: "Léa & Thomas", weddingDate: "2026-11-14" },
    quoteId: 4, doneAt: null, feedbackCount: 1,
  },
  client: { id: 3, coupleName: "Léa & Thomas", email: "lea@exemple.fr", phone: "06 12 34 56 78", weddingDate: "2026-11-14", guests: 110, location: "Domaine des Tilleuls", budget: null, message: null, notes: null, status: "gagne" as const },
  quote: { id: 4, status: "SIGNÉ" as const, lines: [{ priceItemId: 1, name: "Menu Prestige", unit: "personne", quantity: 110, unitPriceCents: 8500, vatRate: 10 }], subtotalCents: 935000, discountCents: 0, taxCents: 93500, totalCents: 1028500, validUntil: "2026-12-01", createdAt: "2026-11-01T10:00:00.000Z" },
  feedback: [{ id: 1, body: "110 ou 120 parts ?", createdAt: "2026-11-07T08:00:00.000Z", authorId: 2, author: "Léo" }],
};

beforeEach(() => {
  vi.clearAllMocks();
  actions.taskDetailAction.mockResolvedValue({ ok: true, detail });
});

const summary = (id: number, extra: Record<string, unknown>) => ({
  id, title: `Tâche ${id}`, description: null, kind: "production", status: "a_faire" as const, durationMinutes: 60,
  deadlineAt: null, scheduledStart: null, scheduledEnd: null, late: false, assignee: { id: 2, name: "Léo" },
  createdBy: { id: 1, name: "Inès" }, lead: null, quoteId: null, doneAt: null, feedbackCount: 0, ...extra,
});
const NOW = "2026-11-10T13:30:00.000Z";
const tasks = [
  summary(11, { title: "Bouillon", status: "terminee", doneAt: "2026-11-09T15:00:00.000Z", scheduledStart: "2026-11-09T13:00:00.000Z", scheduledEnd: "2026-11-09T14:00:00.000Z" }),
  summary(12, { title: "Pain maison", scheduledStart: "2026-11-11T08:00:00.000Z", scheduledEnd: "2026-11-11T09:00:00.000Z" }),
  summary(7, { title: "Foie gras mi-cuit", durationMinutes: 150, scheduledStart: "2026-11-10T13:00:00.000Z", scheduledEnd: "2026-11-10T15:30:00.000Z", lead: { id: 3, coupleName: "Léa & Thomas", weddingDate: "2026-11-14" } }),
  summary(13, { title: "Suprême de volaille", durationMinutes: null }),
];
const newTask = {
  me: 2, members,
  clients: [{ id: 3, name: "Léa & Thomas", eventDate: "2026-11-14" }],
  quotes: [{ id: 4, leadId: 3, status: "SIGNÉ", createdAt: "2026-11-01T10:00:00.000Z" }],
};
const workspace = (props: Partial<React.ComponentProps<typeof TaskWorkspace>> = {}) => (
  <TaskWorkspace tasks={tasks} initialDetail={{ ...detail, task: { ...detail.task, durationMinutes: 150, scheduledStart: "2026-11-10T13:00:00.000Z", scheduledEnd: "2026-11-10T15:30:00.000Z" } }}
    initialSelected={7} members={members} me={2} isOwner={false} scope="moi" newTask={newTask} now={NOW} {...props} />
);

describe("Espace des tâches, en grand", () => {
  it("la tâche en cours occupe l’écran ; l’historique est dans l’ordre : terminées, en cours, temps à indiquer, à venir", async () => {
    render(workspace());
    expect(screen.getByRole("heading", { level: 2, name: "Foie gras mi-cuit" })).toBeInTheDocument();
    expect(screen.getByText(/Reste 2 h sur le créneau prévu/)).toBeInTheDocument();
    const history = within(screen.getByRole("complementary", { name: "Historique des tâches" }));
    const order = history.getAllByRole("button").map((button) => button.textContent);
    expect(order.map((text) => ["Bouillon", "Foie gras mi-cuit", "Suprême de volaille", "Pain maison"].find((name) => text?.includes(name)))).toEqual(["Bouillon", "Foie gras mi-cuit", "Suprême de volaille", "Pain maison"]);
    expect(history.getByRole("button", { name: /Foie gras mi-cuit/ })).toHaveAttribute("aria-current", "true");
    for (const heading of ["Terminées", "En cours", "Temps à indiquer", "À venir"]) expect(history.getByText(heading)).toBeInTheDocument();
  });

  it("choisir une autre tâche l’affiche en grand ; onglets Client, Devis et Discussion ; un message part dans le fil", async () => {
    const user = userEvent.setup();
    actions.taskDetailAction.mockResolvedValue({ ok: true, detail: { ...detail, task: { ...detail.task, id: 13, title: "Suprême de volaille", durationMinutes: null } } });
    render(workspace());
    await user.click(within(screen.getByRole("complementary", { name: "Historique des tâches" })).getByRole("button", { name: /Suprême de volaille/ }));
    expect(await screen.findByRole("heading", { level: 2, name: "Suprême de volaille" })).toBeInTheDocument();
    expect(actions.taskDetailAction).toHaveBeenCalledWith(13);
    expect(window.location.search).toContain("tache=13");
    // Le temps n'est pas encore donné : la question vient en premier, en grand.
    await user.type(screen.getByLabelText("Temps nécessaire, marge comprise"), "2h30");
    await user.click(screen.getByRole("button", { name: /Planifier/ }));
    await waitFor(() => expect(actions.setDurationAction).toHaveBeenCalled());

    await user.click(screen.getByRole("tab", { name: "Client" }));
    expect(screen.getByText("Domaine des Tilleuls")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "06 12 34 56 78" })).toHaveAttribute("href", "tel:06 12 34 56 78");
    await user.click(screen.getByRole("tab", { name: "Devis" }));
    expect(screen.getByText("Menu Prestige")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /Discussion/ }));
    expect(screen.getByText("110 ou 120 parts ?")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Écrire un message"), "120 parts, confirmé.");
    await user.click(screen.getByRole("button", { name: /Envoyer/ }));
    await waitFor(() => expect(actions.addFeedbackAction).toHaveBeenCalled());
  });

  it("sans tâche : un état vide qui propose d’en créer une", () => {
    render(workspace({ tasks: [], initialDetail: null, initialSelected: null }));
    expect(screen.getByText("Aucune tâche pour vous")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Créer une tâche/ })).toBeInTheDocument();
  });
});

describe("+ Nouvelle tâche", () => {
  it("un clic ouvre la fiche : titre, pour qui, client et son devis signé, puis envoi", async () => {
    const user = userEvent.setup();
    actions.createProductionTaskAction.mockResolvedValue({ success: "« Pièce montée » envoyée." });
    render(<NewTaskButton data={{ ...newTask, me: 1 }} />);
    await user.click(screen.getByRole("button", { name: /Nouvelle tâche/ }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Tâche"), "Pièce montée");
    expect(within(dialog).getByLabelText("Pour")).toHaveValue("2");
    await user.selectOptions(within(dialog).getByLabelText("Client"), "3");
    expect(within(dialog).getByLabelText("Devis")).toHaveValue("4");
    expect(within(dialog).getByText(/le jour de l’événement \(14\/11\/2026\) à midi/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /Envoyer la tâche/ }));
    await waitFor(() => expect(actions.createProductionTaskAction).toHaveBeenCalled());
    const sent = actions.createProductionTaskAction.mock.calls[0]![1] as unknown as FormData;
    expect(Object.fromEntries(sent.entries())).toMatchObject({ title: "Pièce montée", assigneeId: "2", leadId: "3", quoteId: "4" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(navigation.refresh).toHaveBeenCalled();
  });
});

describe("Préparer la production", () => {
  it("l’IA propose les recettes, la coordination retire, ajoute, confie et envoie", async () => {
    const user = userEvent.setup();
    actions.proposeProductionAction.mockResolvedValue({
      ok: true, source: "ia", quoteId: 4, lead: { id: 3, coupleName: "Léa & Thomas", weddingDate: "2026-11-14" },
      checks: ["« Saumon » retirée : elle ne vient d’aucune ligne du devis."],
      tasks: [{ title: "Foie gras mi-cuit", detail: "110 parts", line: "Menu Prestige" }, { title: "Suprême de volaille", detail: null, line: "Menu Prestige" }, { title: "Pain maison", detail: null, line: "Menu Prestige" }],
    });
    render(<ProductionPlanner leadId={3} quotes={[{ id: 4, status: "SIGNÉ", createdAt: "2026-11-01T10:00:00.000Z" }]} members={members} me={1} weddingDate="2026-11-14" />);
    await user.click(screen.getByRole("button", { name: /Préparer la liste des recettes/ }));
    expect(await screen.findByText(/« Saumon » retirée/)).toBeInTheDocument();
    const list = screen.getByRole("list", { name: "Tâches à envoyer" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByLabelText("Confier Foie gras mi-cuit à")).toHaveValue("2");
    await user.click(screen.getByRole("button", { name: "Retirer Pain maison" }));
    await user.click(screen.getByRole("button", { name: /Ajouter une tâche/ }));
    await user.type(screen.getByLabelText("Tâche 3"), "Pièce montée");
    await user.click(screen.getByRole("button", { name: "Envoyer 3 tâches" }));
    await waitFor(() => expect(actions.sendProductionAction).toHaveBeenCalledWith({
      leadId: 3, quoteId: 4, deadline: null,
      tasks: [
        { title: "Foie gras mi-cuit", description: "110 parts", assigneeId: 2 },
        { title: "Suprême de volaille", description: "", assigneeId: 2 },
        { title: "Pièce montée", description: "", assigneeId: 2 },
      ],
    }));
    expect(await screen.findByText("2 tâches envoyées.")).toBeInTheDocument();
    expect(navigation.refresh).toHaveBeenCalled();
  });

  it("sans devis : il faut d’abord en créer un", () => {
    render(<ProductionPlanner leadId={3} quotes={[]} members={members} me={1} weddingDate={null} />);
    expect(screen.getByText(/Créez d’abord un devis/)).toBeInTheDocument();
  });
});

describe("Indications en direct", () => {
  const event9 = { id: 9, kind: "tache_recue", taskId: 7, title: "Nouvelle tâche : Foie gras mi-cuit", body: "Inès vous l’a envoyée.", read: false, createdAt: "2026-11-07T08:00:00.000Z" };
  afterEach(() => vi.unstubAllGlobals());

  it("une tâche arrive : petite bulle, compteur sur la cloche, la page est prévenue ; ouvrir la cloche la marque lue", async () => {
    const user = userEvent.setup();
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      calls.push(url);
      return new Response(JSON.stringify(url === "/api/flux" ? { events: [], last: 8 } : { events: [event9], last: 9 }), { headers: { "content-type": "application/json" } });
    }));
    const seen: unknown[] = [];
    window.addEventListener("aumatly:equipe", (event) => seen.push((event as CustomEvent).detail));
    actions.teamEventsAction.mockResolvedValue([event9]);
    render(<TeamFluxProvider initialUnread={0}><FluxBell /></TeamFluxProvider>);
    expect(screen.getByRole("button", { name: "Indications de l’équipe" })).toBeInTheDocument();
    await waitFor(() => expect(calls).toEqual(["/api/flux"]));
    // Retour sur la page : nouvelle lecture tout de suite, à partir de la dernière indication connue.
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(await screen.findByRole("status")).toHaveTextContent("Nouvelle tâche : Foie gras mi-cuit");
    expect(calls[1]).toBe("/api/flux?apres=8");
    expect(screen.getByRole("link", { name: "Voir la tâche" })).toHaveAttribute("href", "/dashboard/agenda/taches?tache=7");
    expect(seen).toHaveLength(1);
    const bell = screen.getByRole("button", { name: "Indications de l’équipe : 1 nouvelle" });
    await user.click(bell);
    await waitFor(() => expect(actions.markTeamEventsReadAction).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Indications de l’équipe" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByText("Nouvelle tâche : Foie gras mi-cuit").length).toBeGreaterThan(1);
  });
});
