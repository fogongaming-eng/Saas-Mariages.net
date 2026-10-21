'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Erreur inattendue dans une page : message clair, bouton pour réessayer, référence à donner au support. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center px-4 text-center">
      <p className="text-muted-foreground text-sm font-medium">Un souci de notre côté</p>
      <h1 className="mt-2 text-3xl font-semibold">Cette page n’a pas pu s’afficher</h1>
      <p className="text-muted-foreground mt-3 max-w-md">Rien n’est perdu : réessayez dans un instant. Si cela continue, écrivez-nous en donnant la référence ci-dessous.</p>
      {error.digest && <p className="text-muted-foreground mt-3 font-mono text-xs">Référence : {error.digest}</p>}
      <div className="mt-8 flex flex-wrap justify-center gap-2">
        <Button onClick={reset}><RotateCcw /> Réessayer</Button>
        <Button asChild variant="outline"><Link href="/dashboard">Mon espace</Link></Button>
      </div>
    </div>
  );
}
