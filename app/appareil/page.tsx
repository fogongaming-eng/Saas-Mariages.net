import type { Metadata } from 'next';
import Link from 'next/link';
import { Download, Smartphone } from 'lucide-react';
import { Brand } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { normalizeCode } from '@/lib/calls/pairing-code';

export const metadata: Metadata = { title: 'Relier votre téléphone', robots: { index: false } };
export const dynamic = 'force-dynamic';

// Page ouverte par le QR code sur le téléphone : installer l'application, puis l'ouvrir avec le code.
export default async function DevicePage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams;
  const clean = normalizeCode(code ?? '');
  const valid = clean.length === 8;
  const pretty = valid ? `${clean.slice(0, 4)}-${clean.slice(4)}` : null;
  const server = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
  const deepLink = valid ? `aumatly://appairer?serveur=${encodeURIComponent(server)}&code=${pretty}` : null;

  return (
    <main className="bg-background min-h-dvh px-5 py-10">
      <div className="mx-auto max-w-md space-y-8">
        <Brand href="/" />
        <div className="space-y-3">
          <span className="bg-primary/10 text-primary inline-flex size-12 items-center justify-center rounded-xl"><Smartphone className="size-6" /></span>
          <h1 className="text-3xl font-semibold">Relier ce téléphone</h1>
          <p className="text-muted-foreground">Quand un couple vous appellera, son nom s’affichera en gris sous le numéro, avec « Voir plus » pour toute la conversation.</p>
        </div>

        <ol className="space-y-5">
          <li className="rounded-2xl border p-5">
            <p className="text-sm font-semibold">1. Installer l’application (Android 10 ou plus)</p>
            <p className="text-muted-foreground mt-1 text-sm">Si Android demande l’autorisation d’installer depuis votre navigateur, acceptez : l’application est fournie directement par Aumatly.</p>
            <Button asChild variant="outline" className="mt-4 w-full"><a href="/android/aumatly.apk" download><Download /> Télécharger Aumatly pour Android</a></Button>
          </li>
          <li className="rounded-2xl border p-5">
            <p className="text-sm font-semibold">2. Ouvrir l’application avec votre code</p>
            {deepLink ? (
              <>
                <Button asChild size="lg" className="mt-4 w-full"><a href={deepLink}>Ouvrir Aumatly et relier ce téléphone</a></Button>
                <p className="text-muted-foreground mt-3 text-sm">Ou saisissez dans l’application l’adresse <strong className="text-foreground">{server}</strong> et le code <code className="bg-muted rounded px-2 py-0.5 font-semibold tracking-widest">{pretty}</code> (valable 10 minutes).</p>
              </>
            ) : (
              <p className="text-muted-foreground mt-1 text-sm">Ce lien ne contient pas de code valide. Sur votre ordinateur : Aumatly → Connexions → Appels entrants → « Relier mon téléphone Android ».</p>
            )}
          </li>
        </ol>
        <p className="text-muted-foreground text-xs">Sur iPhone, Apple ne permet pas aux applications d’afficher ces informations sur l’écran d’appel. Vous pouvez toujours retrouver un couple depuis <Link href="/dashboard/appel" className="underline">Qui appelle ?</Link>.</p>
      </div>
    </main>
  );
}
