"use client";

import { useState, useTransition } from "react";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { LeadKanban } from "@/components/app/lead-kanban";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Inbox } from "lucide-react";

interface DemandesClientProps {
  initialLeads: any[];
  STATUS_META: any;
  matchLeadStatus: any;
}

export function DemandesClient({
  initialLeads,
  STATUS_META,
  matchLeadStatus,
}: DemandesClientProps) {
  const [isTableView, setTableView] = useState(false);
  const [filterQ, setFilterQ] = useState("");
  const [selectedStatus, setSelectedStatus] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [isPending, startTransition] = useTransition();

  // Filtres
  const filteredLeads = initialLeads.filter((lead) => {
    const matchesSearch =
      !filterQ ||
      lead.coupleName.toLowerCase().includes(filterQ.toLowerCase()) ||
      (lead.email && lead.email.toLowerCase().includes(filterQ.toLowerCase()));
    const matchesStatus = !selectedStatus || lead.status === selectedStatus;
    return matchesSearch && matchesStatus;
  });

  return (
    <section className="bg-background rounded-2xl p-10 space-y-8">
      {/* Header */}
      <h2 className="text-foreground text-2xl font-semibold">
        Demandes
      </h2>

      {/* Controls */}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        {/* Search */}
        <div className="flex-1">
          <Input
            placeholder="Rechercher un client, un lieu…"
            value={filterQ}
            onChange={(e) => setFilterQ(e.target.value)}
            className="bg-card border border-border rounded-2xl focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>

        {/* View toggle */}
        <div className="flex items-center gap-3">
          <ToggleGroup
            value={isTableView ? "tableau" : "kanban"}
            onValueChange={(v) => { if (v) setTableView(v === "tableau"); }}
            className="bg-muted rounded-2xl p-1 gap-1"
          >
            <ToggleGroupItem
              value="kanban"
              className="rounded-full data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
            >
              Kanban
            </ToggleGroupItem>
            <ToggleGroupItem
              value="tableau"
              className="rounded-full data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
            >
              Tableau
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

      {/* Content */}
      <div className="bg-card rounded-2xl p-8">
        {filteredLeads.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12">
            <EmptyState
              icon={Inbox}
              title="Aucune demande pour l'instant"
            />
            <p className="mt-4 text-muted-foreground text-center max-w-md">
              Collez l'e‑mail d'une demande reçue : Aumatly la lit et prépare la réponse.
            </p>
          </div>
        ) : isTableView ? (
          <p className="text-foreground">
            Tableau display with {filteredLeads.length} leads
          </p>
        ) : (
          <LeadKanban leads={filteredLeads} />
        )}
      </div>

      {/* Footer note */}
      <footer className="text-muted-foreground text-sm">
        Client component interactive – useState, useTransition, Kanban tactile, tiroir L3
      </footer>
    </section>
  );
}
