'use client';

import { useState, useTransition } from 'react';
import { Send } from 'lucide-react';
import { TactileButton } from '@/components/ui/tactile-button';
import {
  TactileDialog,
  TactileDialogTrigger,
  TactileDialogContent,
  TactileDialogHeader,
  TactileDialogTitle,
  TactileDialogDescription,
  TactileDialogFooter,
} from '@/components/ui/tactile-dialog';
import { Textarea } from '@/components/ui/textarea';
import { sendReplyToLead } from '@/app/(app)/dashboard/actions';

export function SendReplyDialog({
  leadId,
  coupleName,
  draftText,
}: {
  leadId: number;
  coupleName: string | null;
  draftText: string;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(draftText);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function submit() {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await sendReplyToLead(String(leadId), text);
      if (result.ok) {
        setMessage(result.success);
        // Sans messagerie d'envoi configurée, l'e-mail s'ouvre dans la messagerie du prestataire.
        if (result.mailto) window.location.href = result.mailto;
        setOpen(false);
      } else {
        setError(result.error ?? 'Envoi impossible.');
      }
    });
  }

  return (
    <TactileDialog open={open} onOpenChange={setOpen}>
      <TactileDialogTrigger asChild>
        <TactileButton
          variant="primary"
          size="sm"
          onClick={() => {
            setText(draftText);
            setMessage(null);
            setError(null);
            setOpen(true);
          }}
        >
          <Send className="size-3.5" /> Relire & envoyer
        </TactileButton>
      </TactileDialogTrigger>
      <TactileDialogContent
        accent="violet"
        className="bg-card rounded-2xl p-8 space-y-6"
      >
        <TactileDialogHeader>
          <TactileDialogTitle>Relire & envoyer</TactileDialogTitle>
          <TactileDialogDescription>
            Réponse à {coupleName ?? 'ce couple'} — modifiez le texte avant
            l’envoi.
          </TactileDialogDescription>
        </TactileDialogHeader>
        <div className="space-y-4">
          <Textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={12}
            aria-label="Réponse"
            className="bg-muted text-foreground rounded-lg p-4 leading-relaxed"
          />
          {error && (
            <p role="alert" className="text-foreground text-sm">
              {error}
            </p>
          )}
          {message && (
            <p role="status" className="text-muted-foreground text-sm">
              {message}
            </p>
          )}
        </div>
        <TactileDialogFooter>
          <TactileButton
            variant="quiet"
            onClick={() => setOpen(false)}
            disabled={isPending}
          >
            Annuler
          </TactileButton>
          <TactileButton
            variant="primary"
            loading={isPending}
            loadingText="Envoi…"
            onClick={submit}
          >
            <Send className="size-3.5" /> Envoyer la réponse
          </TactileButton>
        </TactileDialogFooter>
      </TactileDialogContent>
    </TactileDialog>
  );
}
