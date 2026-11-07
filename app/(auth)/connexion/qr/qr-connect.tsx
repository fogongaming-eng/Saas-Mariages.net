'use client';

import * as React from 'react';
import { useActionState } from 'react';
import { Loader2, QrCode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { connectProfileAction, type QrState } from './actions';

/**
 * Le téléphone a ouvert le lien du QR code : la connexion part d'elle-même (rien à taper). Un robot qui prévisualise le
 * lien sans exécuter la page ne consomme pas le code ; sans JavaScript, le bouton fait la même chose.
 */
export function QrConnect({ token }: { token: string }) {
  const [state, action, pending] = useActionState<QrState, FormData>(connectProfileAction, {});
  const form = React.useRef<HTMLFormElement>(null);
  const started = React.useRef(false);
  React.useEffect(() => {
    if (started.current) return;
    started.current = true;
    form.current?.requestSubmit();
  }, []);
  return (
    <form ref={form} action={action} className="space-y-6">
      <input type="hidden" name="jeton" value={token} />
      <div className="space-y-2">
        <QrCode className="text-muted-foreground size-8" aria-hidden />
        <h1 className="text-2xl font-semibold tracking-tight">Connexion à votre profil</h1>
      </div>
      {state.error ? (
        <p role="alert" className="text-destructive text-sm">{state.error}</p>
      ) : (
        <p role="status" className="text-muted-foreground flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" aria-hidden /> Connexion en cours…</p>
      )}
      {(state.error || !pending) && <Button type="submit" className="w-full" disabled={pending}>Se connecter</Button>}
    </form>
  );
}
