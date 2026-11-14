'use client';

import { useActionState, useEffect, useId, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Integrations } from '@/components/ui/integrations';
import { Switch } from '@/components/ui/switch';
import {
  TactileDialog, TactileDialogContent, TactileDialogDescription, TactileDialogFooter, TactileDialogHeader, TactileDialogTitle,
} from '@/components/ui/tactile-dialog';
import { SubmitButton } from '@/components/submit-button';
import type { AutomationConsent } from '@/lib/automations/catalog';
import type { AutomationView } from '@/lib/automations/view';
import { cn } from '@/lib/utils';
import { saveFollowUpDaysAction, setAutomationAction } from './actions';

type Status = { tone: 'ok' | 'error'; text: string };

const OFFLINE = 'Réglage non enregistré : vérifiez la connexion, puis réessayez.';

/** « Délais actuels : 3 et 7 jours. » */
export function followUpDelays(days: number[]): string {
  if (days.length === 0) return 'Aucun délai de relance n’est réglé : aucune relance ne partira.';
  const list = days.length === 1 ? String(days[0]) : `${days.slice(0, -1).join(', ')} et ${days.at(-1)}`;
  return `Délais actuels : ${list} jour${days.length > 1 || days[0]! > 1 ? 's' : ''}.`;
}

/**
 * Paramètres › Automatisations : ce qui se prépare (rien ne part), ce qui part à la place du prestataire (désactivé par
 * défaut, activé seulement après un avertissement accepté), les délais de relance. Désactiver se fait en un clic.
 */
export function AutomationCenter({ items, canEdit, days }: { items: AutomationView[]; canEdit: boolean; days: number[] }) {
  return (
    <div className="space-y-8">
      {!canEdit && <p role="note" className="bg-muted max-w-3xl rounded-lg px-4 py-3 text-sm">Seul le propriétaire de l’espace modifie les automatisations.</p>}
      <Integrations title="Préparer pour vous" description="Rien ne part sans vous : vous relisez avant l’envoi.">
        {items.filter((item) => !item.consent).map((item) => <AutomationRow key={item.id} item={item} canEdit={canEdit} days={days} />)}
      </Integrations>
      <Integrations title="Envoyer à votre place" description="Désactivés par défaut : chaque activation est expliquée, confirmée et inscrite au Journal.">
        {items.filter((item) => item.consent).map((item) => <AutomationRow key={item.id} item={item} canEdit={canEdit} days={days} />)}
      </Integrations>
      <Integrations title="Délais de relance" description="Le nombre de jours sans réponse avant chaque relance, que vous l’envoyiez ou qu’elle parte seule.">
        <FollowUpDaysForm days={days} canEdit={canEdit} />
      </Integrations>
      <p className="text-muted-foreground max-w-3xl text-sm">
        Quel que soit le réglage, les réponses et relances sur Mariages.net attendent toujours votre validation, et les prix viennent de votre catalogue.
      </p>
    </div>
  );
}

function AutomationRow({ item, canEdit, days }: { item: AutomationView; canEdit: boolean; days: number[] }) {
  const id = useId();
  const [enabled, setEnabled] = useState(item.enabled);
  const [status, setStatus] = useState<Status | null>(null);
  const [asking, setAsking] = useState(false);
  const [pending, startTransition] = useTransition();
  // Après l'enregistrement, la page revient du serveur avec l'état réel (un autre onglet a pu le changer).
  useEffect(() => { setEnabled(item.enabled); }, [item.enabled]);

  const change = (next: boolean, consent?: string, done?: () => void) => {
    const previous = enabled;
    setEnabled(next);
    setStatus(null);
    startTransition(async () => {
      let error: string | null = null;
      try {
        const result = await setAutomationAction(consent ? { id: item.id, enabled: next, consent } : { id: item.id, enabled: next });
        if (!result.ok) error = result.error;
      } catch {
        error = OFFLINE;
      }
      if (error) {
        setEnabled(previous);
        setStatus({ tone: 'error', text: error });
      } else {
        setStatus({ tone: 'ok', text: next ? (item.consent ? 'Activé : inscrit au Journal.' : 'Activé.') : 'Désactivé.' });
      }
      done?.();
    });
  };

  // Allumer un envoi sans relecture passe par l'avertissement ; éteindre, jamais.
  const toggle = (next: boolean) => {
    if (next && item.consent) setAsking(true);
    else change(next);
  };

  const showReason = !enabled && item.unavailable !== null;
  const described = [`${id}-detail`, showReason && `${id}-raison`, item.note && `${id}-note`, item.history && `${id}-historique`].filter(Boolean).join(' ');
  return (
    <div role="group" aria-labelledby={`${id}-titre`} className="bg-card flex items-start justify-between gap-4 rounded-lg border px-4 py-4">
      <div className="min-w-0">
        <h3 id={`${id}-titre`} className="font-medium">{item.title}</h3>
        <p id={`${id}-detail`} className="text-muted-foreground mt-1 text-sm">{item.description}</p>
        {showReason && <p id={`${id}-raison`} className="text-muted-foreground mt-2 text-xs">{item.unavailable}</p>}
        {item.note && <p id={`${id}-note`} className="text-muted-foreground mt-2 text-xs">{item.note}</p>}
        {item.history && <p id={`${id}-historique`} className="text-muted-foreground mt-2 text-xs">{item.history}</p>}
        <p role="status" className={cn('text-sm empty:hidden', status ? 'mt-2' : '', status?.tone === 'error' ? 'text-destructive' : 'text-muted-foreground')}>{status?.text}</p>
      </div>
      <Switch
        checked={enabled}
        onCheckedChange={toggle}
        disabled={!canEdit || pending || showReason}
        aria-labelledby={`${id}-titre`}
        aria-describedby={described}
        className="mt-0.5"
      />
      {item.consent && (
        <ConsentDialog
          open={asking}
          consent={item.consent}
          delays={item.id === 'relances' ? followUpDelays(days) : null}
          pending={pending}
          onCancel={() => setAsking(false)}
          onConfirm={() => change(true, item.consent!.version, () => setAsking(false))}
        />
      )}
    </div>
  );
}

/** L'avertissement d'un envoi sans relecture : ce qui change, quand rien ne part, le risque, puis l'acceptation. */
function ConsentDialog({ open, consent, delays, pending, onCancel, onConfirm }: {
  open: boolean;
  consent: AutomationConsent;
  delays: string | null;
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [accepted, setAccepted] = useState(false);
  // Chaque ouverture repart de zéro : la case n'est jamais déjà cochée.
  useEffect(() => { if (open) setAccepted(false); }, [open]);
  return (
    <TactileDialog open={open} onOpenChange={(value) => { if (!value && !pending) onCancel(); }}>
      <TactileDialogContent className="w-[calc(100vw-2rem)] max-w-lg space-y-4 p-5 sm:p-6">
        <TactileDialogHeader className="pr-8 text-left">
          <TactileDialogTitle>{consent.question}</TactileDialogTitle>
          <TactileDialogDescription>{consent.changes}</TactileDialogDescription>
        </TactileDialogHeader>
        {delays && <p className="text-sm">{delays}</p>}
        <div className="space-y-1">
          <h3 className="text-sm font-medium">Quand rien ne part</h3>
          <p className="text-muted-foreground text-sm">{consent.safeguards}</p>
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-medium">Le risque</h3>
          <p className="text-muted-foreground text-sm">{consent.risk}</p>
        </div>
        <label className="flex cursor-pointer items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={accepted}
            onChange={(event) => setAccepted(event.target.checked)}
            className="accent-foreground mt-0.5 size-4 shrink-0"
          />
          <span>{consent.acceptance}</span>
        </label>
        <p className="text-muted-foreground text-xs">Vous pourrez le désactiver à tout moment, en un clic. L’activation est inscrite au Journal, à votre nom.</p>
        <TactileDialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>Annuler</Button>
          <Button type="button" onClick={onConfirm} disabled={!accepted || pending}>{consent.confirm}</Button>
        </TactileDialogFooter>
      </TactileDialogContent>
    </TactileDialog>
  );
}

function FollowUpDaysForm({ days, canEdit }: { days: number[]; canEdit: boolean }) {
  const [state, action] = useActionState(saveFollowUpDaysAction, {});
  return (
    <form action={action} className="bg-card space-y-3 rounded-lg border p-4">
      <div className="grid max-w-md grid-cols-3 gap-3">
        {[0, 1, 2].map((index) => (
          <label key={index} className="text-muted-foreground space-y-1.5 text-xs">
            Relance {index + 1}
            <Input name="days" type="number" inputMode="numeric" min={1} max={60} defaultValue={days[index] ?? ''} disabled={!canEdit} />
          </label>
        ))}
      </div>
      <p className="text-muted-foreground text-xs">En jours sans réponse. Laissez une case vide pour relancer moins souvent.</p>
      {state.error && <p role="alert" className="text-destructive text-sm">{state.error}</p>}
      {state.success && <p role="status" className="text-success text-sm">{state.success}</p>}
      <SubmitButton disabled={!canEdit}>Enregistrer les délais</SubmitButton>
    </form>
  );
}
