'use client';

import { useActionState, useState } from 'react';
import { createLeadFromMailAction, type MailLeadActionState } from '@/app/(app)/dashboard/emails/actions';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { SubmitButton } from '@/components/submit-button';
import { X, Paperclip, UserPlus } from 'lucide-react';

export type MailDetail = {
  id: number;
  sender: string | null;
  subject: string | null;
  body: string | null;
  attachments: string[] | null;
  receivedAt: Date | null;
  createdAt: Date;
  category: string;
  leadId: number | null;
  coupleName: string | null;
};

export function MailDetailDrawer({ email }: { email: MailDetail }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState<MailLeadActionState, FormData>(createLeadFromMailAction, {});
  const date = email.receivedAt ?? email.createdAt;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-left font-medium text-foreground hover:underline"
      >
        {email.subject || '(sans objet)'}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-muted/40" role="dialog" aria-modal="true">
          <aside className="bg-background h-full w-full max-w-xl overflow-y-auto border-l border-border rounded-3xl p-10 shadow-xl">
            <div className="mb-8 flex items-start justify-between gap-6">
              <div className="min-w-0">
                <h2 className="font-display text-3xl font-semibold text-foreground">
                  {email.subject || '(sans objet)'}
                </h2>
                <p className="text-muted-foreground mt-2 text-base">{email.sender || 'Expéditeur inconnu'}</p>
                <p className="text-muted-foreground text-sm">
                  {new Intl.DateTimeFormat('fr-FR', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }).format(date)}
                </p>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setOpen(false)} aria-label="Fermer">
                <X />
              </Button>
            </div>

            {email.attachments && email.attachments.length > 0 && (
              <div className="mb-8 flex flex-wrap gap-4">
                {email.attachments.map((name) => (
                  <Badge key={name} variant="outline">
                    <Paperclip className="mr-1 size-3" /> {name}
                  </Badge>
                ))}
              </div>
            )}

            <div className="rounded-2xl border border-border bg-card p-8 text-foreground text-base whitespace-pre-wrap">
              {email.body || 'Corps du message indisponible.'}
            </div>

            <div className="mt-12 border-t border-border pt-8">
              {email.leadId ? (
                <p className="text-sm text-muted-foreground">
                  Fiche prospect : {email.coupleName ?? `#${email.leadId}`}
                </p>
              ) : (
                <form action={action} className="space-y-6">
                  <input type="hidden" name="mailItemId" value={email.id} />
                  <SubmitButton className="w-full">
                    <UserPlus className="mr-2 size-4" /> Créer la fiche prospect
                  </SubmitButton>
                  {state.error && (
                    <p className="text-foreground text-sm" role="alert">
                      {state.error}
                    </p>
                  )}
                  {state.success && (
                    <p className="text-foreground text-sm" role="status">
                      {state.success}
                      {state.leadId ? ` (#${state.leadId})` : ''}
                    </p>
                  )}
                </form>
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
