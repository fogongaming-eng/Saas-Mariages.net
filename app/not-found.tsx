import Link from 'next/link';
import { Brand } from '@/components/brand';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 text-center">
      <Brand />
      <p className="text-muted-foreground mt-10 text-sm font-medium">Erreur 404</p>
      <h1 className="mt-2 text-3xl font-semibold">Cette page n’existe pas</h1>
      <p className="text-muted-foreground mt-3 max-w-md text-balance">Le lien est peut-être ancien ou incomplet. Vos demandes et vos réglages, eux, sont toujours là.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-2">
        <Button asChild><Link href="/dashboard">Aller à mon espace</Link></Button>
        <Button asChild variant="outline"><Link href="/">Page d’accueil</Link></Button>
      </div>
    </div>
  );
}
