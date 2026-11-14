import Link from 'next/link';
import { Brand } from '@/components/brand';
import { DotWord } from '@/components/app/dot-word';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 text-center">
      <Brand />
      <div className="mt-10"><DotWord word="404" label="Erreur 404" /></div>
      <h1 className="mt-8 text-3xl font-semibold">Cette page n’existe pas</h1>
      <p className="text-muted-foreground mt-3 max-w-md text-balance">Le lien est peut-être ancien ou incomplet. Vos demandes et vos réglages, eux, sont toujours là.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-2">
        <Button asChild><Link href="/dashboard">Aller à mon espace</Link></Button>
        <Button asChild variant="outline"><Link href="/">Page d’accueil</Link></Button>
      </div>
    </div>
  );
}
