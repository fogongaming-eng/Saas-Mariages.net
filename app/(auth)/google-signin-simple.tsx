'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';

const SERVICES = ['gmail', 'calendar', 'sheets', 'docs', 'drive'] as const;

export function GoogleSignIn({ showTerms = false }: { showTerms?: boolean }) {
  return (
    <div className="mt-8 space-y-4">
      <form action="/api/google/sign-in" method="get" className="space-y-4">
        {SERVICES.map((service) => (
          <input key={service} type="hidden" name="services" value={service} />
        ))}
        <input type="hidden" name="gmailHistory" value="recent" />
        <Button className="w-full" size="lg" variant="outline" type="submit">
          <GoogleMark />
          Continuer avec Google
        </Button>
      </form>
      <p className="text-muted-foreground text-xs">
        En continuant, vous autorisez Aumatly à accéder à Gmail, Google Drive, Google Sheets, Google Docs et Google Agenda. Les conditions d’utilisation s’appliquent.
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
