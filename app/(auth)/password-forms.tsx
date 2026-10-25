'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { authClient } from '@/lib/auth/client';
import { messageFor } from './auth-messages';

export function ForgotPasswordForm() {
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get('email') ?? '').trim().toLowerCase();
    setPending(true);
    setError(null);
    const { error: failure } = await authClient.requestPasswordReset({ email, redirectTo: '/nouveau-mot-de-passe' });
    setPending(false);
    // Le serveur répond de la même façon que le compte existe ou non : une erreur ici est donc une vraie panne
    // (adresse refusée, service injoignable) et ne doit pas être masquée par un faux « e-mail envoyé ».
    if (failure) return setError(messageFor(failure, 'La demande n’a pas pu être envoyée. Réessayez.'));
    setDone(true);
  }

  return (
    <>
      <h1 className="text-3xl font-semibold">Mot de passe oublié</h1>
      <p className="text-muted-foreground mt-2">Recevez un lien pour en choisir un nouveau. Fonctionne aussi pour ajouter un mot de passe à un compte créé avec Google.</p>
      {done ? <p className="bg-success/10 text-success mt-8 rounded-lg px-3 py-2.5 text-sm">Si un compte existe pour cette adresse, un lien de réinitialisation vient d’être envoyé (valable une heure).</p> : (
        <form onSubmit={onSubmit} className="mt-8 space-y-5">
          <div className="space-y-2"><Label htmlFor="email">Adresse e-mail</Label><Input id="email" name="email" type="email" required autoComplete="email" maxLength={255} /></div>
          {error && <p className="bg-destructive/10 text-destructive rounded-lg px-3 py-2.5 text-sm" role="alert">{error}</p>}
          <Button type="submit" className="w-full" size="lg" disabled={pending}>{pending ? <><Loader2 className="animate-spin" /> Envoi…</> : 'Envoyer le lien'}</Button>
        </form>
      )}
      <p className="mt-8 text-sm"><Link href="/connexion" className="text-primary font-medium hover:underline">← Retour à la connexion</Link></p>
    </>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const newPassword = String(form.get('password') ?? '');
    if (newPassword !== String(form.get('confirmPassword') ?? '')) return setError('Les deux mots de passe ne correspondent pas.');
    setPending(true);
    setError(null);
    const { error: failure } = await authClient.resetPassword({ newPassword, token });
    setPending(false);
    if (failure) return setError(failure.code === 'INVALID_TOKEN' ? 'Ce lien a expiré ou a déjà servi. Faites une nouvelle demande.' : messageFor(failure, 'Le mot de passe n’a pas pu être changé. Réessayez.'));
    router.push('/connexion?mdp=modifie');
  }

  return (
    <>
      <h1 className="text-3xl font-semibold">Nouveau mot de passe</h1>
      <p className="text-muted-foreground mt-2">Par sécurité, tous vos appareils seront déconnectés.</p>
      <form onSubmit={onSubmit} className="mt-8 space-y-5">
        <div className="space-y-2"><Label htmlFor="password">Nouveau mot de passe</Label><Input id="password" name="password" type="password" required minLength={10} maxLength={100} autoComplete="new-password" placeholder="10 caractères minimum" /></div>
        <div className="space-y-2"><Label htmlFor="confirmPassword">Confirmation</Label><Input id="confirmPassword" name="confirmPassword" type="password" required minLength={10} maxLength={100} autoComplete="new-password" /></div>
        {error && <p className="bg-destructive/10 text-destructive rounded-lg px-3 py-2.5 text-sm" role="alert">{error}</p>}
        <Button type="submit" className="w-full" size="lg" disabled={pending}>{pending ? <><Loader2 className="animate-spin" /> Enregistrement…</> : 'Enregistrer'}</Button>
      </form>
    </>
  );
}
