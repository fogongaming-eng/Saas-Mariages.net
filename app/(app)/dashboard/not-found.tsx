import Link from 'next/link';
import { DotWord } from '@/components/app/dot-word';
import { Button } from '@/components/ui/button';

/** Page introuvable dans l'espace : les cases écrivent « 404 », la barre latérale reste, une seule action ramène à l'Accueil. */
export default function DashboardNotFound() {
  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center text-center">
      <DotWord word="404" label="Erreur 404" />
      <h1 className="mt-8 text-2xl font-semibold tracking-tight">Cette page n’existe pas</h1>
      <p className="text-muted-foreground mt-2 max-w-md text-sm text-balance">
        Le lien est peut-être ancien ou incomplet. Vos demandes et vos réglages, eux, sont toujours là.
      </p>
      <Button asChild className="mt-6"><Link href="/dashboard">Retour à l’Accueil</Link></Button>
    </div>
  );
}
