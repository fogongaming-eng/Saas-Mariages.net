"use client";

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AlertTriangle, Inbox, Plus, Search, Filter, Settings, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/empty-state';
import { LeadKanban } from '@/components/app/lead-kanban';
import Sheet from '@/components/ui/tactile-sheet';
import { TactileDialog } from '@/components/ui/tactile-dialog';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

interface DemandesClientProps {
  initialLeads: any[];
  STATUS_META: any;
  matchLeadStatus: any;
}

export function DemandesClient({ initialLeads, STATUS_META, matchLeadStatus }: DemandesClientProps) {
  const [isTableView, setTableView] = useState(false);
  const [filterQ, setFilterQ] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [isPending, startTransition] = useTransition();

  // Filtres
  const filteredLeads = initialLeads.filter(lead => {
    const matchesSearch = !filterQ || 
      lead.coupleName.toLowerCase().includes(filterQ.toLowerCase()) || 
      (lead.email && lead.email.toLowerCase().includes(filterQ.toLowerCase()));
    const matchesStatus = !selectedStatus || lead.status === selectedStatus;
    return matchesSearch && matchesStatus;
  });

  return (
    <div>
      <h2 className="text-sm font-medium mb-4">Demandes</h2>
      
      <div className="mb-4 flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
        <div>
          <Input 
            placeholder="Rechercher un couple, un lieuâ€¦" 
            value={filterQ} 
            onChange={(e) => setFilterQ(e.target.value)} 
            className="pl-3"
          />
        </div>
        <div className="flex items-center gap-2">
          <ToggleGroup value={isTableView} onValueChange={setTableView} className="gap-1.5">
            <ToggleGroupItem value="kanban">Kanban</ToggleGroupItem>
            <ToggleGroupItem value="tableau">Tableau</ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

      <div className="mb-4">
        {filteredLeads.length === 0 ? (
          <EmptyState icon={Inbox} title="Aucune demande pour l'instant">
            <p>Collez l'e-mail d'une demande reÃ§ue : Aumatly la lit et prÃ©pare la rÃ©ponse.</p>
          </EmptyState>
        ) : (
          isTableView ? (
            <p>Tableau display with {filteredLeads.length} leads</p>
          ) : (
            <LeadKanban leads={filteredLeads} />
          )
        )}
      </div>

      <div className="mt-4">
        <p>Client component interactive - useState, useTransition, Kanban tactile, tiroir L3</p>
      </div>
    </div>
  );
}
