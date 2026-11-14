import Link from 'next/link';
import { Button } from '@/components/ui/button';

/** Page introuvable dans l'espace : la barre latérale reste, une phrase claire, une seule action ramène à l'Accueil. */
export default function DashboardNotFound() {
  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center text-center">
      <p className="text-muted-foreground text-sm font-medium">Erreur 404</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">Cette page n’existe pas</h1>
      <p className="text-muted-foreground mt-2 max-w-md text-sm text-balance">
        Le lien est peut-être ancien ou incomplet. Vos demandes et vos réglages, eux, sont toujours là.
      </p>
      <Button asChild className="mt-6"><Link href="/dashboard">Retour à l’Accueil</Link></Button>
    </div>
  );
}
