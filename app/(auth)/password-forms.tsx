'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SubmitButton } from '@/components/submit-button';
import type { ActionState } from '@/lib/auth/middleware';
import { requestPasswordReset, resetPassword } from './actions';

export function ForgotPasswordForm() {
  const [state, action] = useActionState<ActionState, FormData>(requestPasswordReset, {});
  return (
    <>
      <h1 className="text-3xl font-semibold">Mot de passe oublié</h1>
      <p className="text-muted-foreground mt-2">Recevez un lien pour en choisir un nouveau.</p>
      {state.success ? <p className="bg-success/10 text-success mt-8 rounded-lg px-3 py-2.5 text-sm">{state.success}</p> : (
        <form action={action} className="mt-8 space-y-5">
          <div className="space-y-2"><Label htmlFor="email">Adresse e-mail</Label><Input id="email" name="email" type="email" required autoComplete="email" /></div>
          {state.error && <p className="bg-destructive/10 text-destructive rounded-lg px-3 py-2.5 text-sm" role="alert">{state.error}</p>}
          <SubmitButton className="w-full" size="lg">Envoyer le lien</SubmitButton>
        </form>
      )}
      <p className="mt-8 text-sm"><Link href="/connexion" className="text-primary font-medium hover:underline">← Retour à la connexion</Link></p>
    </>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action] = useActionState<ActionState, FormData>(resetPassword, {});
  return (
    <>
      <h1 className="text-3xl font-semibold">Nouveau mot de passe</h1>
      <form action={action} className="mt-8 space-y-5">
        <input type="hidden" name="token" value={token} />
        <div className="space-y-2"><Label htmlFor="password">Nouveau mot de passe</Label><Input id="password" name="password" type="password" required minLength={10} autoComplete="new-password" placeholder="10 caractères minimum" /></div>
        <div className="space-y-2"><Label htmlFor="confirmPassword">Confirmation</Label><Input id="confirmPassword" name="confirmPassword" type="password" required minLength={10} autoComplete="new-password" /></div>
        {state.error && <p className="bg-destructive/10 text-destructive rounded-lg px-3 py-2.5 text-sm" role="alert">{state.error}</p>}
        <SubmitButton className="w-full" size="lg">Enregistrer et me connecter</SubmitButton>
      </form>
    </>
  );
}
