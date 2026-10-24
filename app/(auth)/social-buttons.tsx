'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth/client';
import { LOGIN_PROVIDERS, type LoginProviderId } from '@/lib/auth/providers';

// Logos officiels (règles de marque des fournisseurs : logo en couleurs sur fond clair).
function ProviderLogo({ id }: { id: LoginProviderId }) {
  if (id === 'google') {
    return (
      <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
        <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
        <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
        <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
      </svg>
    );
  }
  if (id === 'microsoft') {
    return (
      <svg viewBox="0 0 23 23" className="size-5" aria-hidden="true">
        <path fill="#f35325" d="M1 1h10v10H1z" /><path fill="#81bc06" d="M12 1h10v10H12z" /><path fill="#05a6f0" d="M1 12h10v10H1z" /><path fill="#ffba08" d="M12 12h10v10H12z" />
      </svg>
    );
  }
  if (id === 'apple') {
    return <svg viewBox="0 0 24 24" className="size-5 fill-current" aria-hidden="true"><path d="M16.37 12.6c-.02-2.3 1.88-3.4 1.96-3.46-1.07-1.56-2.73-1.78-3.32-1.8-1.41-.14-2.76.83-3.47.83-.72 0-1.82-.81-2.99-.79-1.54.02-2.96.9-3.75 2.27-1.6 2.78-.41 6.89 1.15 9.14.76 1.1 1.67 2.34 2.86 2.3 1.15-.05 1.58-.74 2.97-.74 1.38 0 1.77.74 2.98.72 1.23-.02 2.01-1.12 2.76-2.23.87-1.28 1.23-2.52 1.25-2.58-.03-.01-2.39-.92-2.4-3.66zM14.1 5.85c.63-.77 1.06-1.83.94-2.89-.91.04-2.01.61-2.66 1.37-.58.67-1.09 1.75-.96 2.78 1.02.08 2.05-.52 2.68-1.26z" /></svg>;
  }
  return <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true"><path fill="#1877F2" d="M24 12.07C24 5.41 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.04V9.41c0-3.02 1.8-4.7 4.54-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.5c-1.5 0-1.96.93-1.96 1.89v2.26h3.33l-.53 3.5h-2.8V24C19.62 23.1 24 18.1 24 12.07" /></svg>;
}

/** Un bouton par plateforme activée. Le compte et l'espace sont créés au premier passage. */
export function SocialButtons({ providers, callbackURL, mode }: { providers: LoginProviderId[]; callbackURL: string; mode: 'connexion' | 'inscription' }) {
  const [pending, setPending] = useState<LoginProviderId | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (providers.length === 0) return null;

  async function start(provider: LoginProviderId) {
    setPending(provider);
    setError(null);
    const { error: failure } = await authClient.signIn.social({
      provider,
      callbackURL,
      newUserCallbackURL: '/dashboard?bienvenue=1',
      errorCallbackURL: `/${mode}?erreur=fournisseur`,
    });
    if (failure) {
      setPending(null);
      setError(failure.status === 429 ? 'Trop d’essais. Patientez une minute.' : 'La connexion n’a pas pu démarrer. Réessayez.');
    }
  }

  return (
    <div className="space-y-2.5">
      {LOGIN_PROVIDERS.filter((provider) => providers.includes(provider.id)).map((provider) => (
        <Button key={provider.id} type="button" variant="outline" size="lg" className="w-full gap-3" disabled={pending !== null} onClick={() => start(provider.id)}>
          {pending === provider.id ? <Loader2 className="size-5 animate-spin" /> : <ProviderLogo id={provider.id} />}
          Continuer avec {provider.label}
        </Button>
      ))}
      {error && <p className="bg-destructive/10 text-destructive rounded-lg px-3 py-2.5 text-sm" role="alert">{error}</p>}
      <div className="text-muted-foreground flex items-center gap-3 pt-2 pb-4 text-xs"><span className="bg-border h-px flex-1" />ou avec votre e-mail<span className="bg-border h-px flex-1" /></div>
    </div>
  );
}
