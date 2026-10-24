'use client';

import { useActionState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SubmitButton } from '@/components/submit-button';
import type { ActionState } from '@/lib/auth/middleware';
import { deleteAccount, updateAccount, updatePassword } from '@/app/(auth)/actions';

function Feedback({ state }: { state: ActionState }) {
  if (state.error) return <p className="text-destructive text-sm">{state.error}</p>;
  if (state.success) return <p className="text-success text-sm">{state.success}</p>;
  return null;
}

export function AccountForm({ name, email }: { name: string; email: string }) {
  const [state, action] = useActionState<ActionState, FormData>(updateAccount, {});
  return (
    <form action={action} className="max-w-md space-y-3">
      <div className="space-y-1.5"><Label htmlFor="name">Nom</Label><Input id="name" name="name" defaultValue={state.name ?? name} required /></div>
      <div className="space-y-1.5"><Label htmlFor="email">E-mail de connexion</Label><Input id="email" name="email" type="email" defaultValue={email} required /></div>
      <Feedback state={state} />
      <SubmitButton>Enregistrer</SubmitButton>
    </form>
  );
}

export function PasswordForm() {
  const [state, action] = useActionState<ActionState, FormData>(updatePassword, {});
  return (
    <form action={action} className="max-w-md space-y-3" key={state.success ?? 'password'}>
      <div className="space-y-1.5"><Label htmlFor="currentPassword">Mot de passe actuel</Label><Input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" required /></div>
      <div className="space-y-1.5"><Label htmlFor="newPassword">Nouveau mot de passe</Label><Input id="newPassword" name="newPassword" type="password" autoComplete="new-password" minLength={10} required /></div>
      <div className="space-y-1.5"><Label htmlFor="confirmPassword">Confirmation</Label><Input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" minLength={10} required /></div>
      <Feedback state={state} />
      <SubmitButton variant="outline">Changer le mot de passe</SubmitButton>
    </form>
  );
}

export function DeleteAccountForm({ hasPassword }: { hasPassword: boolean }) {
  const [state, action] = useActionState<ActionState, FormData>(deleteAccount, {});
  return (
    <form action={action} className="max-w-md space-y-3">
      {hasPassword
        ? <div className="space-y-1.5"><Label htmlFor="deletePassword">Confirmez avec votre mot de passe</Label><Input id="deletePassword" name="password" type="password" autoComplete="current-password" required /></div>
        : <div className="space-y-1.5"><Label htmlFor="deleteConfirm">Tapez SUPPRIMER pour confirmer</Label><Input id="deleteConfirm" name="confirm" autoComplete="off" required /></div>}
      <Feedback state={state} />
      <SubmitButton variant="destructive">Supprimer définitivement mon compte</SubmitButton>
    </form>
  );
}
