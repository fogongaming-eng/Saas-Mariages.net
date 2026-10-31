import Link from "next/link";

import { and, desc, eq } from "drizzle-orm";

import { db } from "@/lib/db/drizzle";
import { detectDateConflicts } from '@/lib/agenda-conflicts';
import { leads, leadMessages, type Lead } from "@/lib/db/schema";
import { requireTeam } from "@/lib/team";

import styles from "./dashboard.module.css";
import { SendReplyDialog } from '@/components/app/send-reply-dialog';
import { LeadKanban } from '@/components/app/lead-kanban';

export const dynamic = "force-dynamic";

const STAGES: { key: Lead["status"]; label: string }[] = [
  { key: "nouveau", label: "Nouveau" },
  { key: "repondu", label: "Répondu" },
  { key: "rdv", label: "Rendez-vous" },
  { key: "devis", label: "Devis" },
  { key: "gagne", label: "Signé" },
  { key: "perdu", label: "Perdu" },
];

const money = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

export default async function DashboardPage() {
  const { user, team } = await requireTeam();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());

  const [allLeads, draftRows] = await Promise.all([
    db.select().from(leads).where(eq(leads.teamId, team.id)).orderBy(desc(leads.createdAt)),
    db
      .select({ body: leadMessages.body, coupleName: leads.coupleName, leadId: leadMessages.leadId })
      .from(leadMessages)
      .leftJoin(leads, eq(leads.id, leadMessages.leadId))
      .where(and(eq(leadMessages.teamId, team.id), eq(leadMessages.kind, "draft")))
      .orderBy(desc(leadMessages.createdAt))
      .limit(1),
  ]);

  const total = allLeads.length;
  const newDemands = allLeads.filter((lead) => lead.status === "nouveau").length;
  const won = allLeads.filter((lead) => lead.status === "gagne");
  const signedRevenue = won.reduce((sum, lead) => sum + (lead.signedAmount ?? 0), 0);
  const winRate = total > 0 ? Math.round((won.length / total) * 100) : 0;

  const responded = allLeads.filter((lead) => lead.firstResponseAt);
  let avgResponse = "—";
  if (responded.length > 0) {
    const totalMinutes = Math.round(
      responded.reduce((sum, lead) => {
        const created = new Date(lead.createdAt).getTime();
        const answered = new Date(lead.firstResponseAt as Date).getTime();
        return sum + (answered - created) / 60000;
      }, 0) / responded.length,
    );
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    avgResponse = `${hours} h ${String(minutes).padStart(2, "0")}`;
  }

  const upcomingWeddings = allLeads.filter((lead) => lead.weddingDate && lead.weddingDate >= today).length;
  const devisCount = allLeads.filter((lead) => lead.status === "devis").length;
  const couplesCount = total;

  const grouped = STAGES.map((stage) => ({
    ...stage,
    leads: allLeads.filter((lead) => lead.status === stage.key),
  }));

  const tasks: { color: string; text: string }[] = [];
  for (const lead of allLeads.filter((item) => item.status === "nouveau").slice(0, 3)) {
    tasks.push({ color: "var(--pk)", text: `Valider la réponse à ${lead.coupleName}` });
  }
  for (const conflict of detectDateConflicts(allLeads).slice(0, 3)) {
    tasks.push({ color: 'var(--or)', text: `⚠️ Date ${conflict.date} : Conflit entre ${conflict.couples.join(' et ')}` });
  }
  const nowDate = new Date();
  for (const lead of allLeads.filter((item) => item.nextFollowUpAt && new Date(item.nextFollowUpAt) <= nowDate).slice(0, 2)) {
    tasks.push({ color: "var(--bl)", text: `Relancer ${lead.coupleName} (J+${lead.followUpCount || 3})` });
  }
  if (tasks.length === 0) tasks.push({ color: "var(--gr)", text: "Aucune action urgente pour le moment" });

  const draft = draftRows[0];
  const draftSnippet = draft?.body ? draft.body.slice(0, 90).replace(/\s+/g, " ") : null;

  const firstName = user.name?.trim().split(/\s+/)[0] || user.email.split("@")[0];
  const dateLabel = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(new Date());

  return (
    <div>
      <div className="refonte-top">
        <div>
          <p style={{ margin: 0, color: "var(--mu)" }}>{dateLabel}</p>
          <h2>Bonjour {firstName}, {newDemands} couple{newDemands > 1 ? "s" : ""} attend{newDemands > 1 ? "ent" : ""} une réponse.</h2>
        </div>
        <div className="refonte-row">
          <button className="refonte-btn" type="button">⌘K Rechercher</button>
          <Link href="/dashboard/demandes/nouvelle" className="refonte-btn prim">+ Nouvelle demande</Link>
        </div>
      </div>

      <div className={`refonte-kpis ${styles.kpis}`}>
        <div className={`refonte-card refonte-kpi ${styles.kpi}`}>
          <i className={`refonte-glow ${styles.glow}`} style={{ background: "var(--bl)" }} />
          <small>Nouvelles demandes</small>
          <strong>{newDemands}</strong>
        </div>
        <div className={`refonte-card refonte-kpi ${styles.kpi}`}>
          <i className={`refonte-glow ${styles.glow}`} style={{ background: "var(--vi)" }} />
          <small>Temps de réponse moyen</small>
          <strong>{avgResponse}</strong>
        </div>
        <div className={`refonte-card refonte-kpi ${styles.kpi}`}>
          <i className={`refonte-glow ${styles.glow}`} style={{ background: "var(--pk)" }} />
          <small>Taux de conversion</small>
          <strong>{winRate} %</strong>
        </div>
        <div className={`refonte-card refonte-kpi ${styles.kpi}`}>
          <i className={`refonte-glow ${styles.glow}`} style={{ background: "var(--or)" }} />
          <small>CA signé (Saison en cours)</small>
          <strong>{money.format(signedRevenue)}</strong>
        </div>
      </div>

      <div className="refonte-cols" style={{ marginBottom: 32, clear: 'both' }}>
        <div className="refonte-card">
          <h3>Pipeline</h3>
            <LeadKanban leads={allLeads} />
          </div>

        <div className="refonte-card">
          <h3>À faire maintenant</h3>
          {tasks.map((task, index) => (
            <div className="refonte-task" key={index}>
              <span className="refonte-dot" style={{ background: task.color }} />
              <span>{task.text}</span>
            </div>
          ))}

          <div className="refonte-ai">
            <b>Brouillon IA prêt</b> · {draftSnippet ? `« ${draftSnippet}… »` : "Aucun brouillon pour le moment"}
            {draft?.coupleName ? <span style={{ display: "block", marginTop: 4, color: "var(--mu)", fontSize: 12 }}>Pour {draft.coupleName}</span> : null}
            <div className="refonte-row" style={{ marginTop: 8 }}>
              {draft?.leadId ? (
                <SendReplyDialog leadId={draft.leadId} coupleName={draft.coupleName ?? null} draftText={draft?.body ?? ''} />
              ) : (
                <Link href="/dashboard/demandes" className="refonte-btn prim" style={{ minHeight: 32, padding: "4px 10px", fontSize: 12 }}>Relire & envoyer</Link>
              )}
              <Link href="/dashboard/modeles" className="refonte-btn" style={{ minHeight: 32, padding: "4px 10px", fontSize: 12 }}>Modifier</Link>
            </div>
          </div>

          <small style={{ color: "var(--mu)", display: "block", marginTop: 8 }}>Mise en place {Math.min(total, 5)}/5</small>
          <div className="refonte-check"><i style={{ width: `${total > 0 ? Math.min(100, (won.length / Math.max(total, 1)) * 100) : 0}%` }} /></div>
        </div>
        <div style={{ width: '100%', marginTop: 24, position: 'relative' }} />
      </div>

      <div className={`refonte-fold ${styles.folder}`}>
        <Link href="/dashboard/demandes" className="refonte-folder" style={{ "--art": "linear-gradient(130deg,#172033,#53657c 30%,#d8b7b8 48%,#26374e 70%)" } as React.CSSProperties}>
          <i className="s a" /><i className="s b" /><i className="s" />
          <div className="c" />
          <em>Demandes</em>
          <small>{newDemands} à traiter</small>
          <u>+</u>
        </Link>

        <Link href="/dashboard/couples" className="refonte-folder" style={{ "--art": "linear-gradient(120deg,#e9d6f5,#875BFF55 50%,#f6e8ee)" } as React.CSSProperties}>
          <i className="s a" /><i className="s b" /><i className="s" />
          <div className="c" />
          <em>Couples</em>
          <small>{couplesCount} dossier{couplesCount > 1 ? "s" : ""}</small>
          <u>+</u>
        </Link>

        <Link href="/dashboard/agenda" className="refonte-folder dk" style={{ "--art": "linear-gradient(130deg,#182b26,#2d4639 22%,#d6b8bc 36%,#a13d45 46%,#314765 62%,#17171c)" } as React.CSSProperties}>
          <i className="s a" /><i className="s b" /><i className="s" />
          <div className="c" />
          <em>Agenda</em>
          <small>{upcomingWeddings} mariage{upcomingWeddings > 1 ? "s" : ""} à venir</small>
        </Link>

        <Link href="/dashboard/tarifs" className="refonte-folder" style={{ "--art": "linear-gradient(120deg,#d9f3ee,#39CDBB66 50%,#fff3d6)" } as React.CSSProperties}>
          <i className="s a" /><i className="s b" /><i className="s" />
          <div className="c" />
          <em>Devis</em>
          <small>{devisCount} en attente</small>
          <u>+</u>
        </Link>
      </div>
    </div>
  );
}
