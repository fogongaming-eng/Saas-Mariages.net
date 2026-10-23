'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SubmitButton } from '@/components/submit-button';
import type { ActionState } from '@/lib/auth/middleware';
import { GoogleSignIn } from './google-sign-in';
import { signIn, signUp } from './actions';

export function AuthForm({ mode }: { mode: 'connexion' | 'inscription' }) {
  const params = useSearchParams();
  const isSignup = mode === 'inscription';
  const [state, formAction] = useActionState<ActionState, FormData>(isSignup ? signUp : signIn, {});
  const googleNotices: Record<string, string> = {
    non_configure: 'La connexion Google n’est pas configurée sur ce serveur.',
    annule: 'La connexion Google a été annulée.',
    erreur: 'La connexion Google a échoué. Réessayez.',
    compte_desactive: 'Ce compte Aumatly est désactivé. Contactez le support.',
    email_conflict: 'Cette adresse Google est déjà liée à un autre compte.',
  };
  const googleNotice = googleNotices[params.get('googleAuth') ?? ''];
  const notice = params.get('compte') === 'supprime' ? 'Votre compte et vos données ont été supprimés.' : params.get('demo') === 'absent' ? 'Le compte de démonstration n’existe pas encore : lancez « npm run setup » dans le dossier du projet.' : null;
  const query = params.toString() ? `?${params.toString()}` : '';

  return (
    <>
      <h1 className="text-3xl font-semibold">{isSignup ? 'Créez votre espace' : 'Bon retour parmi nous'}</h1>
      <p className="text-muted-foreground mt-2">{isSignup ? 'Gratuit, sans carte bancaire. Prêt en deux minutes.' : 'Connectez-vous pour retrouver vos demandes.'}</p>
      {notice && <p className="bg-secondary mt-6 rounded-lg px-3 py-2.5 text-sm">{notice}</p>}
      {googleNotice && <p className="bg-destructive/10 text-destructive mt-6 rounded-lg px-3 py-2.5 text-sm" role="alert">{googleNotice}</p>}
      {!params.get('inviteId') && params.get('redirect') !== 'checkout' && <GoogleSignIn showTerms={isSignup} />}
      <form action={formAction} className="mt-8 space-y-5">
        <input type="hidden" name="redirect" value={params.get('redirect') ?? ''} />
        <input type="hidden" name="priceId" value={params.get('priceId') ?? ''} />
        <input type="hidden" name="inviteId" value={params.get('inviteId') ?? ''} />
        {isSignup && !params.get('inviteId') && (
          <div className="space-y-2">
            <Label htmlFor="company">Nom de votre entreprise</Label>
            <Input id="company" name="company" autoComplete="organization" placeholder="Ex. Atelier Lumière" defaultValue={state.company} maxLength={100} />
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="email">Adresse e-mail</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required maxLength={255} defaultValue={state.email} placeholder="vous@exemple.fr" />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Mot de passe</Label>
            {!isSignup && <Link href="/mot-de-passe-oublie" className="text-primary text-xs font-medium hover:underline">Mot de passe oublié ?</Link>}
          </div>
          <Input id="password" name="password" type="password" autoComplete={isSignup ? 'new-password' : 'current-password'} required minLength={isSignup ? 10 : 1} maxLength={100} placeholder={isSignup ? '10 caractères minimum' : ''} />
        </div>
        {state.error && <p className="bg-destructive/10 text-destructive rounded-lg px-3 py-2.5 text-sm" role="alert">{state.error}</p>}
        <SubmitButton className="w-full" size="lg">{isSignup ? 'Créer mon espace' : 'Se connecter'} <ArrowRight /></SubmitButton>
        {isSignup && <p className="text-muted-foreground text-xs leading-relaxed">En créant un compte, vous acceptez les <Link href="/cgv" className="underline">conditions de vente</Link> et la <Link href="/confidentialite" className="underline">politique de confidentialité</Link>.</p>}
      </form>
      <p className="text-muted-foreground mt-8 text-sm">
        {isSignup ? 'Déjà un compte ?' : 'Pas encore de compte ?'}{' '}
        <Link href={`${isSignup ? '/connexion' : '/inscription'}${query}`} className="text-primary font-medium hover:underline">{isSignup ? 'Se connecter' : 'Essayer gratuitement'}</Link>
      </p>
    </>
  );
}
