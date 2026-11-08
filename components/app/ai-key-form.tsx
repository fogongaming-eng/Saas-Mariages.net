'use client';

import { useActionState, useEffect, useRef } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { SubmitButton } from '@/components/submit-button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { saveGeminiKeyAction, type AiKeyState } from '@/app/(app)/dashboard/parametres/ia/actions';

/** Le champ où l'on colle la clé Gemini : vérifiée chez Google, puis enregistrée sur cet ordinateur. Jamais réaffichée. */
export function AiKeyForm({ configured }: { configured: boolean }) {
  const [state, action] = useActionState<AiKeyState, FormData>(saveGeminiKeyAction, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.success) form.current?.reset();
  }, [state.success, state.at]);
  return (
    <form ref={form} action={action} className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="cle-gemini">{configured ? 'Remplacer la clé Gemini' : 'Collez votre clé Gemini'}</Label>
        <Input id="cle-gemini" name="key" type="password" autoComplete="off" spellCheck={false} required placeholder="AQ.…" aria-describedby="cle-gemini-aide" />
        <p id="cle-gemini-aide" className="text-muted-foreground text-xs">Vérifiée chez Google, puis enregistrée dans le fichier .env de cet ordinateur. Elle n’est plus jamais affichée.</p>
      </div>
      <SubmitButton pendingLabel="Vérification chez Google…">Vérifier et enregistrer</SubmitButton>
      <div aria-live="polite" className="text-sm">
        {state.error && <p role="alert" className="text-destructive">{state.error}</p>}
        {state.success && <p role="status" className="text-success flex items-center gap-1.5"><CheckCircle2 className="size-4 shrink-0" aria-hidden /> {state.success}</p>}
      </div>
    </form>
  );
}
