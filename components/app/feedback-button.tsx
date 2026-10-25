'use client';

import { useActionState, useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { Lightbulb, MessageSquarePlus, TriangleAlert, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import { sendFeedbackAction, type FeedbackState } from '@/app/(app)/dashboard/feedback-actions';

export type RecentFeedback = { id: number; kind: 'idee' | 'probleme'; message: string; status: 'nouveau' | 'pris_en_charge' | 'livre' | 'refuse'; agentNote: string | null };

const STATUS: Record<RecentFeedback['status'], string> = {
  nouveau: 'Reçu', pris_en_charge: 'En cours', livre: 'Livré', refuse: 'Pas retenu',
};

/** « Une idée ? Un souci ? » : le prestataire écrit à l'équipe produit, et voit la suite donnée. */
export function FeedbackButton({ recent }: { recent: RecentFeedback[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const pathname = usePathname();
  const [state, action] = useActionState<FeedbackState, FormData>(sendFeedbackAction, {});
  useEffect(() => { if (state.success) form.current?.reset(); }, [state]);

  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className="text-muted-foreground hover:text-foreground hover:bg-muted flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors">
        <MessageSquarePlus className="size-4" /> Une idée ? Un souci ?
      </button>
      <dialog ref={dialog} aria-labelledby="retour-titre" className="bg-card text-card-foreground m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl border p-0 shadow-xl backdrop:bg-black/40">
        <div className="space-y-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="retour-titre" className="font-display text-lg font-semibold">Une idée ? Un souci ?</h2>
              <p className="text-muted-foreground text-sm">Chaque message est lu et Aumatly évolue avec vos retours.</p>
            </div>
            <Button type="button" variant="ghost" size="icon" aria-label="Fermer" onClick={() => dialog.current?.close()}><X /></Button>
          </div>
          <form ref={form} action={action} className="space-y-3">
            <input type="hidden" name="page" value={pathname} />
            <fieldset className="grid grid-cols-2 gap-2">
              <legend className="sr-only">Type de message</legend>
              <label className="has-checked:border-primary has-checked:bg-primary/5 flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm">
                <input type="radio" name="kind" value="idee" defaultChecked className="accent-primary" /> <Lightbulb className="text-gold size-4" /> Une idée
              </label>
              <label className="has-checked:border-primary has-checked:bg-primary/5 flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm">
                <input type="radio" name="kind" value="probleme" className="accent-primary" /> <TriangleAlert className="text-warning size-4" /> Un problème
              </label>
            </fieldset>
            <div className="space-y-1.5">
              <Label htmlFor="retour-message">Votre message</Label>
              <Textarea id="retour-message" name="message" rows={4} required minLength={5} maxLength={2000} placeholder="Ex. J’aimerais pouvoir envoyer le devis en PDF." />
              <p className="text-muted-foreground text-xs">N’indiquez pas les coordonnées de vos clients.</p>
            </div>
            {state.error && <p className="text-destructive text-sm" role="alert">{state.error}</p>}
            {state.success && <p className="text-success text-sm" role="status">{state.success}</p>}
            <SubmitButton size="sm" pendingLabel="Envoi…">Envoyer</SubmitButton>
          </form>
          {recent.length > 0 && (
            <div className="border-t pt-3">
              <p className="mb-2 text-xs font-medium">Vos derniers messages</p>
              <ul className="space-y-2">
                {recent.map((item) => (
                  <li key={item.id} className="text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <span className="text-muted-foreground line-clamp-2">{item.message}</span>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${item.status === 'livre' ? 'bg-success/10 text-success' : 'bg-muted'}`}>{STATUS[item.status]}</span>
                    </div>
                    {item.agentNote && <p className="mt-1 text-xs">{item.agentNote}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}
