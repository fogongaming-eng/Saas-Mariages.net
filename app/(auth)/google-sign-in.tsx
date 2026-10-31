'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

/** Toujours accordés avec la connexion : les applications Google sont utilisables tout de suite. Gmail reste à cocher. */
const APPS = ['calendar', 'sheets', 'docs', 'drive'] as const;

export function GoogleSignIn({ showTerms = false }: { showTerms?: boolean }) {
  const [gmail, setGmail] = useState(false);
  const [fullHistory, setFullHistory] = useState(false);

  return (
    <div className="mt-8 space-y-4">
      <form action="/api/google/sign-in" method="get" className="space-y-4">
        {APPS.map((service) => <input key={service} type="hidden" name="services" value={service} />)}
        <label className="flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm">
          <input
            className="mt-0.5 size-4 accent-primary"
            type="checkbox"
            name="services"
            value="gmail"
            checked={gmail}
            onChange={(event) => {
              setGmail(event.target.checked);
              if (!event.target.checked) setFullHistory(false);
            }}
          />
          <span>
            <span className="block font-medium">Analyser la boîte Gmail de ce compte</span>
            <span className="text-muted-foreground mt-1 block leading-relaxed">
              Google accorde une permission étendue (lecture, modification des libellés, rédaction et envoi). Aumatly ne lit et ne pose que ses libellés ; le code n’envoie, n’archive ni ne supprime d’e-mail.
            </span>
          </span>
        </label>
        <label className={`flex items-start gap-3 rounded-md border p-3 text-sm ${gmail ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}>
          <input
            className="mt-0.5 size-4 accent-primary"
            type="checkbox"
            name="gmailHistory"
            value="all"
            checked={fullHistory}
            onChange={(event) => setFullHistory(event.target.checked)}
            disabled={!gmail}
          />
          <span>
            <span className="block font-medium">Analyser toute l’Inbox existante</span>
            <span className="text-muted-foreground mt-1 block leading-relaxed">
              Sinon, seul un premier lot récent sera analysé. Spam et Corbeille sont exclus.
            </span>
          </span>
        </label>
        <Button className="w-full" size="lg" variant="outline" type="submit">
          <GoogleMark />
          Continuer avec Google
        </Button>
      </form>
      <p className="text-muted-foreground text-xs leading-relaxed">
        Google vous demandera aussi l’accès à Agenda, Drive, Docs et Sheets, pour que ces applications soient utilisables
        dans Aumatly dès la connexion. Gmail n’est demandé que si vous cochez la case ci-dessus.
      </p>
      {showTerms && (
        <p className="text-muted-foreground text-xs leading-relaxed">
          En créant un espace, vous acceptez les <Link href="/cgv" className="underline">conditions de vente</Link> et la{' '}
          <Link href="/confidentialite" className="underline">politique de confidentialité</Link>.
        </p>
      )}
      <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden="true">
        <span className="h-px flex-1 bg-border" />
        <span>ou par e-mail</span>
        <span className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="size-5">
      <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.7c3.9-3.6 6-8.8 6-15Z" />
      <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.7-5.1c-1.9 1.3-4.2 2-6.8 2-5.2 0-9.6-3.5-11.2-8.2H5.9v5.3A20 20 0 0 0 24 44Z" />
      <path fill="#FBBC05" d="M12.8 27.9a12 12 0 0 1 0-7.8v-5.3H5.9a20 20 0 0 0 0 18.4l6.9-5.3Z" />
      <path fill="#EA4335" d="M24 11.9c3 0 5.7 1 7.8 3.1l5.9-5.9C34.1 5.7 29.5 4 24 4A20 20 0 0 0 5.9 14.8l6.9 5.3c1.6-4.7 6-8.2 11.2-8.2Z" />
    </svg>
  );
}
