'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Loader2, MailCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { authClient } from '@/lib/auth/client';
import type { LoginProviderId } from '@/lib/auth/providers';
import { SocialButtons } from './social-buttons';

/** Retour après connexion : seulement vers l'espace client (jamais vers un autre site). */
export function safeNext(value: string | null): string {
  return value && /^\/dashboard(\/[\w\-/?=&%.]*)?$/.test(value) && !value.startsWith('//') ? value : '/dashboard';
}

const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'E-mail ou mot de passe incorrect.',
  USER_ALREADY_EXISTS: 'Un compte existe déjà avec cette adresse. Connectez-vous ou réinitialisez votre mot de passe.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'Un compte existe déjà avec cette adresse. Connectez-vous ou réinitialisez votre mot de passe.',
  PASSWORD_TOO_SHORT: 'Le mot de passe doit contenir au moins 10 caractères.',
  PASSWORD_TOO_LONG: 'Le mot de passe est trop long (100 caractères maximum).',
  PASSWORD_COMPROMISED: 'Ce mot de passe figure dans une fuite de données connue. Choisissez-en un autre.',
  INVALID_EMAIL: 'Adresse e-mail invalide.',
};

export function messageFor(error: { code?: string; status?: number; message?: string } | null | undefined, fallback: string) {
  if (!error) return null;
  if (error.status === 429) return 'Trop d’essais en peu de temps. Patientez quelques minutes, puis réessayez.';
  return (error.code && MESSAGES[error.code]) || fallback;
}

export function AuthForm({ mode, providers }: { mode: 'connexion' | 'inscription'; providers: LoginProviderId[] }) {
  const params = useSearchParams();
  const router = useRouter();
  const isSignup = mode === 'inscription';
  const inviteId = params.get('inviteId') ?? '';
  const next = params.get('redirect') === 'checkout' ? '/dashboard/abonnement' : safeNext(params.get('suite'));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unverified, setUnverified] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const notice = params.get('compte') === 'supprime' ? 'Votre compte et vos données ont été supprimés.'
    : params.get('demo') === 'absent' ? 'Le compte de démonstration n’existe pas encore : lancez « npm run setup » dans le dossier du projet.'
    : params.get('mdp') === 'modifie' ? 'Mot de passe modifié. Connectez-vous avec le nouveau.'
    : params.get('erreur') === 'fournisseur' ? 'La connexion avec ce service a échoué ou a été annulée. Réessayez.'
    : params.get('error') === 'INVALID_TOKEN' || params.get('error') === 'TOKEN_EXPIRED' ? 'Ce lien a expiré ou a déjà servi. Connectez-vous pour en recevoir un nouveau.'
    : null;
  const query = params.toString() ? `?${params.toString()}` : '';

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim().toLowerCase();
    const password = String(form.get('password') ?? '');
    setPending(true);
    setError(null);
    setUnverified(null);

    if (isSignup) {
      const company = String(form.get('company') ?? '').trim();
      const { data, error: failure } = await authClient.signUp.email({
        email, password, name: company || email.split('@')[0], callbackURL: '/dashboard?bienvenue=1',
        // Lus par Aumatly à la création du compte (nom de l'espace, invitation).
        ...({ company, inviteId } as Record<string, string>),
      });
      setPending(false);
      if (failure) return setError(messageFor(failure, 'Création du compte impossible. Réessayez.'));
      if (data && 'token' in data && data.token) { router.push('/dashboard?bienvenue=1'); router.refresh(); return; }
      return setSent(email); // confirmation de l'adresse demandée
    }

    const { error: failure } = await authClient.signIn.email({ email, password, callbackURL: next });
    setPending(false);
    if (failure) {
      if (failure.code === 'EMAIL_NOT_VERIFIED') return setUnverified(email);
      return setError(messageFor(failure, 'Connexion impossible. Réessayez.'));
    }
    router.push(next);
    router.refresh();
  }

  if (sent) {
    return (
      <div className="space-y-4">
        <span className="bg-primary/10 text-primary inline-flex size-12 items-center justify-center rounded-xl"><MailCheck className="size-6" /></span>
        <h1 className="text-3xl font-semibold">Vérifiez votre boîte mail</h1>
        <p className="text-muted-foreground">Nous avons envoyé un lien à <strong className="text-foreground">{sent}</strong>. Cliquez dessus pour activer votre espace (pensez aux indésirables). Le lien est valable 24 heures.</p>
        <p className="text-sm"><Link href="/connexion" className="text-primary font-medium hover:underline">J’ai confirmé, me connecter →</Link></p>
      </div>
    );
  }

  return (
    <>
      <h1 className="text-3xl font-semibold">{isSignup ? 'Créez votre espace' : 'Bon retour parmi nous'}</h1>
      <p className="text-muted-foreground mt-2">{isSignup ? 'Gratuit, sans carte bancaire. Prêt en deux minutes.' : 'Connectez-vous pour retrouver vos demandes.'}</p>
      {notice && <p className="bg-secondary mt-6 rounded-lg px-3 py-2.5 text-sm">{notice}</p>}
      <div className="mt-8"><SocialButtons providers={providers} callbackURL={next} mode={mode} /></div>
      <form onSubmit={onSubmit} className="space-y-5">
        {isSignup && !inviteId && (
          <div className="space-y-2">
            <Label htmlFor="company">Nom de votre entreprise</Label>
            <Input id="company" name="company" autoComplete="organization" placeholder="Ex. Atelier Lumière" maxLength={100} />
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="email">Adresse e-mail</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required maxLength={255} placeholder="vous@exemple.fr" />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Mot de passe</Label>
            {!isSignup && <Link href="/mot-de-passe-oublie" className="text-primary text-xs font-medium hover:underline">Mot de passe oublié ?</Link>}
          </div>
          <Input id="password" name="password" type="password" autoComplete={isSignup ? 'new-password' : 'current-password'} required minLength={isSignup ? 10 : 1} maxLength={100} placeholder={isSignup ? '10 caractères minimum' : ''} />
        </div>
        {error && <p className="bg-destructive/10 text-destructive rounded-lg px-3 py-2.5 text-sm" role="alert">{error}</p>}
        {unverified && (
          <p className="bg-secondary rounded-lg px-3 py-2.5 text-sm" role="status">
            Votre adresse n’est pas encore confirmée : un nouveau lien vient d’être envoyé à <strong>{unverified}</strong>. Cliquez dessus, puis reconnectez-vous.
          </p>
        )}
        <Button type="submit" className="w-full" size="lg" disabled={pending}>
          {pending ? <><Loader2 className="animate-spin" /> Un instant…</> : <>{isSignup ? 'Créer mon espace' : 'Se connecter'} <ArrowRight /></>}
        </Button>
        {isSignup && <p className="text-muted-foreground text-xs leading-relaxed">En créant un compte, vous acceptez les <Link href="/cgv" className="underline">conditions de vente</Link> et la <Link href="/confidentialite" className="underline">politique de confidentialité</Link>.</p>}
      </form>
      <p className="text-muted-foreground mt-8 text-sm">
        {isSignup ? 'Déjà un compte ?' : 'Pas encore de compte ?'}{' '}
        <Link href={`${isSignup ? '/connexion' : '/inscription'}${query}`} className="text-primary font-medium hover:underline">{isSignup ? 'Se connecter' : 'Essayer gratuitement'}</Link>
      </p>
    </>
  );
}
