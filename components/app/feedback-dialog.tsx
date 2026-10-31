'use client';

import { useActionState, useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { Lightbulb, TriangleAlert } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import {
  TactileDialog, TactileDialogContent, TactileDialogDescription, TactileDialogHeader, TactileDialogTitle,
} from '@/components/ui/tactile-dialog';
import { sendFeedbackAction, type FeedbackState } from '@/app/(app)/dashboard/retours-actions';
import type { RecentFeedback } from '@/lib/feedback';

const STATUS: Record<RecentFeedback['status'], { label: string; variant: 'success' | 'warning' | 'muted' }> = {
  nouveau: { label: 'Reçu', variant: 'muted' },
  pris_en_charge: { label: 'En cours', variant: 'warning' },
  livre: { label: 'Disponible', variant: 'success' },
  refuse: { label: 'Pas retenu', variant: 'muted' },
};

/** Le prestataire écrit à l'équipe produit et voit la suite donnée à ses derniers messages. */
export function FeedbackDialog({ open, onOpenChange, recent }: { open: boolean; onOpenChange: (open: boolean) => void; recent: RecentFeedback[] }) {
  const form = useRef<HTMLFormElement>(null);
  const pathname = usePathname() ?? '/dashboard';
  const [state, action] = useActionState<FeedbackState, FormData>(sendFeedbackAction, {});
  useEffect(() => { if (state.success) form.current?.reset(); }, [state]);

  return (
    <TactileDialog open={open} onOpenChange={onOpenChange}>
      <TactileDialogContent className="bg-card w-[calc(100vw-2rem)] max-w-lg space-y-5 rounded-2xl p-5 sm:p-6">
        <TactileDialogHeader>
          <TactileDialogTitle>Une idée ? Un souci ?</TactileDialogTitle>
          <TactileDialogDescription>Chaque message est lu par l’équipe Aumatly, et l’outil évolue avec vos retours.</TactileDialogDescription>
        </TactileDialogHeader>
        <form ref={form} action={action} className="space-y-4">
          <input type="hidden" name="page" value={pathname} />
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="sr-only">Type de message</legend>
            <label className="has-checked:border-ring has-checked:bg-muted flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm">
              <input type="radio" name="kind" value="idee" defaultChecked className="accent-[var(--ring)]" />
              <Lightbulb className="size-4 shrink-0" aria-hidden /> Une idée
            </label>
            <label className="has-checked:border-ring has-checked:bg-muted flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm">
              <input type="radio" name="kind" value="probleme" className="accent-[var(--ring)]" />
              <TriangleAlert className="size-4 shrink-0" aria-hidden /> Un problème
            </label>
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="retour-message">Votre message</Label>
            <Textarea id="retour-message" name="message" rows={4} required minLength={5} maxLength={2000} placeholder="Ex. J’aimerais envoyer le devis en PDF." />
            <p className="text-muted-foreground text-xs">N’y mettez pas les coordonnées de vos clients.</p>
          </div>
          {state.error && <p className="bg-destructive/10 text-destructive rounded-lg px-3 py-2.5 text-sm" role="alert">{state.error}</p>}
          {state.success && <p className="bg-success/10 text-success rounded-lg px-3 py-2.5 text-sm" role="status">{state.success}</p>}
          <SubmitButton size="sm" pendingLabel="Envoi…">Envoyer</SubmitButton>
        </form>
        {recent.length > 0 && (
          <div className="border-t pt-4">
            <p className="mb-2 text-xs font-medium">Vos derniers messages</p>
            <ul className="space-y-3">
              {recent.map((item) => (
                <li key={item.id} className="text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-muted-foreground line-clamp-2 min-w-0 break-words">{item.message}</span>
                    <Badge variant={STATUS[item.status].variant} className="shrink-0">{STATUS[item.status].label}</Badge>
                  </div>
                  {item.agentNote && <p className="mt-1 text-xs break-words">{item.agentNote}</p>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </TactileDialogContent>
    </TactileDialog>
  );
}
