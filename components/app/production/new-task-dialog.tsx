'use client';

import * as React from 'react';
import { useActionState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Send, Sparkles } from 'lucide-react';
import {
  TactileDialog, TactileDialogContent, TactileDialogDescription, TactileDialogHeader, TactileDialogTitle,
} from '@/components/ui/tactile-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import { createProductionTaskAction, type ProductionState } from '@/app/(app)/dashboard/taches/production-actions';
import { ProductionPlanner } from '@/components/app/production/production-planner';
import type { MemberOption } from '@/components/app/production/task-forms';
import { announce } from '@/components/app/team-flux';
import { cn } from '@/lib/utils';

export type NewTaskData = {
  members: MemberOption[];
  me: number;
  clients: { id: number; name: string; eventDate: string | null }[];
  quotes: { id: number; leadId: number; status: string; createdAt: string }[];
};

/** Profil qui reçoit la tâche par défaut : un métier de cuisine, sinon un autre profil, sinon soi. */
export function defaultAssignee(members: MemberOption[], me: number): number {
  return members.find((member) => member.userId !== me && member.job && /cuisin|chef|pâtiss|patiss|traiteur/i.test(member.job))?.userId
    ?? members.find((member) => member.userId !== me)?.userId ?? me;
}

const shortDate = (value: string) => value.split('-').reverse().join('/');

export type Mode = 'une' | 'devis';

/**
 * « + Nouvelle tâche » : un clic ouvre la fiche de création (titre, pour qui, client, devis, échéance, temps). La
 * personne choisie la reçoit aussitôt, en direct sur ses appareils. Second onglet : l'IA prépare les tâches d'un devis.
 */
export function NewTaskButton({ data, label = 'Nouvelle tâche', variant = 'default', size = 'default', clientId, className, mode = 'une', icon = true }: {
  data: NewTaskData; label?: string; variant?: 'default' | 'outline' | 'ghost'; size?: 'default' | 'sm' | 'lg'; clientId?: number; className?: string;
  /** Onglet ouvert : une tâche, ou les tâches d'un devis préparées par l'IA. */
  mode?: Mode;
  icon?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button type="button" variant={variant} size={size} onClick={() => setOpen(true)} className={className}>{icon && <Plus />} {label}</Button>
      <TactileDialog open={open} onOpenChange={setOpen}>
        <TactileDialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-xl space-y-5 overflow-y-auto p-5 sm:p-6">
          {open && <NewTaskBody data={data} clientId={clientId} initialMode={mode} onClose={() => setOpen(false)} />}
        </TactileDialogContent>
      </TactileDialog>
    </>
  );
}

function NewTaskBody({ data, clientId, initialMode, onClose }: { data: NewTaskData; clientId?: number; initialMode: Mode; onClose: () => void }) {
  const router = useRouter();
  const [mode, setMode] = React.useState<Mode>(initialMode);
  const [client, setClient] = React.useState<number | null>(clientId ?? null);
  const quotes = data.quotes.filter((quote) => quote.leadId === client);
  const signed = quotes.find((quote) => quote.status === 'SIGNÉ') ?? quotes[0];
  const selectedClient = data.clients.find((entry) => entry.id === client) ?? null;
  const [state, action] = useActionState<ProductionState, FormData>(async (previous, formData) => {
    const result = await createProductionTaskAction(previous, formData);
    if (!result.error) {
      announce('Tâche envoyée', [result.success, result.warning].filter(Boolean).join(' '));
      router.refresh();
      onClose();
    }
    return result;
  }, {});

  return (
    <>
      <TactileDialogHeader className="pr-8 text-left">
        <TactileDialogTitle>Nouvelle tâche</TactileDialogTitle>
        <TactileDialogDescription>La personne choisie la reçoit tout de suite, avec les informations du client et du devis.</TactileDialogDescription>
      </TactileDialogHeader>

      <div role="tablist" aria-label="Façon de créer" className="bg-muted/50 inline-flex rounded-lg p-1">
        {([['une', 'Une tâche'], ['devis', 'Depuis un devis (IA)']] as const).map(([key, text]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={mode === key}
            onClick={() => setMode(key)}
            className={cn('flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm transition', mode === key ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground hover:text-foreground')}
          >
            {key === 'devis' && <Sparkles className="size-3.5" aria-hidden />}{text}
          </button>
        ))}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="tache-client">Client</Label>
        <Select id="tache-client" value={client ?? ''} onChange={(event) => setClient(event.target.value ? Number(event.target.value) : null)}>
          <option value="">{mode === 'une' ? 'Aucun' : 'Choisissez un client'}</option>
          {data.clients.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}{entry.eventDate ? ` — ${shortDate(entry.eventDate)}` : ''}</option>)}
        </Select>
      </div>

      {mode === 'devis' ? (
        client
          ? <ProductionPlanner key={client} leadId={client} quotes={quotes} members={data.members} me={data.me} weddingDate={selectedClient?.eventDate ?? null} />
          : <p className="text-muted-foreground text-sm">Choisissez le client : l’IA lit son devis et prépare la liste des tâches, que vous relisez avant l’envoi.</p>
      ) : (
        <form action={action} className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="leadId" value={client ?? ''} />
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="tache-titre">Tâche</Label>
            <Input id="tache-titre" name="title" maxLength={200} required autoFocus placeholder="ex. Foie gras mi-cuit, 110 parts" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tache-pour">Pour</Label>
            <Select id="tache-pour" name="assigneeId" defaultValue={defaultAssignee(data.members, data.me)}>
              {data.members.map((member) => <option key={member.userId} value={member.userId}>{member.name}{member.userId === data.me ? ' (vous)' : ''}{member.job ? ` — ${member.job}` : ''}</option>)}
            </Select>
          </div>
          {quotes.length > 0 ? (
            <div className="space-y-1.5">
              <Label htmlFor="tache-devis">Devis</Label>
              <Select key={client ?? 'aucun'} id="tache-devis" name="quoteId" defaultValue={signed?.id ?? ''}>
                <option value="">Aucun</option>
                {quotes.map((quote) => <option key={quote.id} value={quote.id}>N° {quote.id} — {quote.status === 'SIGNÉ' ? 'signé' : quote.status.toLowerCase()}</option>)}
              </Select>
            </div>
          ) : <div className="hidden sm:block" />}
          <div className="space-y-1.5">
            <Label htmlFor="tache-echeance">À terminer pour</Label>
            <Input id="tache-echeance" type="datetime-local" name="deadline" step={900} />
            <p className="text-muted-foreground text-xs">{selectedClient?.eventDate ? `Vide : le jour de l’événement (${shortDate(selectedClient.eventDate)}) à midi.` : 'Vide : pas d’échéance.'}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tache-temps">Temps nécessaire</Label>
            <Input id="tache-temps" name="duration" placeholder="ex. 2 h 30" autoComplete="off" />
            <p className="text-muted-foreground text-xs">Sinon, la personne l’indiquera.</p>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="tache-description">Description</Label>
            <Textarea id="tache-description" name="description" rows={3} maxLength={4000} placeholder="Quantités, précisions, allergies…" />
          </div>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <SubmitButton><Send /> Envoyer la tâche</SubmitButton>
            <Button type="button" variant="ghost" onClick={onClose}>Annuler</Button>
            {state.error && <p role="alert" className="text-destructive text-sm">{state.error}</p>}
          </div>
        </form>
      )}
    </>
  );
}
