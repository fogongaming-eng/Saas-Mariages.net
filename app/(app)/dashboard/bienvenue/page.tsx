import type { Metadata } from 'next';
import Link from 'next/link';
import { eq } from 'drizzle-orm';
import { ArrowRight, Check, Sparkles } from 'lucide-react';
import { Brand } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { GoogleLogo } from '@/components/google-logo';
import { SubmitButton } from '@/components/submit-button';
import { db } from '@/lib/db/drizzle';
import { businessProfiles, destinations } from '@/lib/db/schema';
import { googleServicesOf, isOAuthGoogle } from '@/lib/google/destination';
import { googleCredentials } from '@/lib/google/oauth';
import { SERVICE_KEYS } from '@/lib/google/services';
import { requireTeam } from '@/lib/team';
import { firstNameOf } from '@/lib/greeting';
import { welcomeSampleAction } from './actions';
import { WelcomeProfileForm } from './welcome-form';

export const metadata: Metadata = { title: 'Bienvenue' };
export const dynamic = 'force-dynamic';

const STEPS = ['Votre activité', 'Vos demandes', 'Le résultat'];

// Premier lancement : une question par écran, un seul bouton, étapes sautables.
export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ etape?: string; google?: string }> }) {
  const { team, user } = await requireTeam();
  const { etape, google } = await searchParams;
  const step = Math.min(3, Math.max(1, Number(etape) || 1));
  const [[profile], rows] = await Promise.all([
    db.select().from(businessProfiles).where(eq(businessProfiles.teamId, team.id)).limit(1),
    db.select().from(destinations).where(eq(destinations.teamId, team.id)),
  ]);
  const linked = rows.some((row) => isOAuthGoogle(row.kind, row.config) && googleServicesOf(row.config).includes('gmail'));
  const firstName = firstNameOf(user.name, team.name);
  const googleHref = `/api/google/start?${SERVICE_KEYS.map((service) => `services=${service}`).join('&')}&next=${encodeURIComponent('/dashboard/bienvenue?etape=3')}`;

  return (
    <div className="bg-background fixed inset-0 z-40 overflow-y-auto">
      <div className="mx-auto flex min-h-full max-w-xl flex-col px-5 py-8">
        <div className="flex items-center justify-between">
          <Brand href="/dashboard" />
          <Link href="/dashboard" className="text-muted-foreground hover:text-foreground text-sm">Passer l’introduction</Link>
        </div>
        <ol className="mt-8 grid grid-cols-3 gap-2" aria-label="Progression">
          {STEPS.map((label, index) => (
            <li key={label} className="space-y-1.5">
              <span className={`block h-1.5 rounded-full ${index < step ? 'bg-primary' : 'bg-muted'}`} />
              <span className={`text-xs ${index + 1 === step ? 'text-foreground font-medium' : 'text-muted-foreground'}`}>{label}</span>
            </li>
          ))}
        </ol>

        <div className="flex flex-1 flex-col justify-center py-10 text-center">
          {step === 1 && (
            <>
              <h1 className="font-display text-3xl font-semibold sm:text-4xl">{firstName ? `Bienvenue ${firstName}` : 'Bienvenue'} 👋</h1>
              <p className="text-muted-foreground mt-3 mb-8">Aumatly répond aux couples à votre place, avec vos mots et vos offres. Commençons par l’essentiel.</p>
              <WelcomeProfileForm trade={profile?.trade ?? ''} city={profile?.city ?? ''} offers={profile?.offers ?? ''} />
            </>
          )}

          {step === 2 && (
            <>
              <h1 className="font-display text-3xl font-semibold sm:text-4xl">Vos demandes arrivent seules</h1>
              <p className="text-muted-foreground mt-3 mb-8">Reliez votre compte Google : Aumatly récupère vos demandes Mariages.net, bloque les dates en option dans votre agenda, tient votre tableur à jour et envoie vos réponses depuis votre adresse.</p>
              {linked ? (
                <div className="space-y-6">
                  <p className="bg-accent text-accent-foreground inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm"><Check className="size-4" /> Compte Google relié{google === 'ok' ? ' : vos demandes arrivent' : ''}.</p>
                  <Button asChild size="lg" className="w-full"><Link href="/dashboard/bienvenue?etape=3">Continuer <ArrowRight /></Link></Button>
                </div>
              ) : googleCredentials() ? (
                <div className="space-y-4">
                  <Button asChild size="lg" variant="outline" className="w-full gap-3"><a href={googleHref}><GoogleLogo /> Lier mon compte Google</a></Button>
                  <p className="text-muted-foreground text-xs">Aumatly ne lit que les e-mails de Mariages.net et les réponses des couples que vous suivez. Vous pouvez délier le compte à tout moment.</p>
                  <Link href="/dashboard/bienvenue?etape=3" className="text-muted-foreground hover:text-foreground block text-sm">Je le ferai plus tard</Link>
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-muted-foreground text-sm">La liaison Google sera bientôt disponible. En attendant, vous pouvez coller vos e-mails de demande dans Aumatly.</p>
                  <Button asChild size="lg" className="w-full"><Link href="/dashboard/bienvenue?etape=3">Continuer <ArrowRight /></Link></Button>
                </div>
              )}
            </>
          )}

          {step === 3 && (
            <>
              <h1 className="font-display text-3xl font-semibold sm:text-4xl">Voyez le résultat</h1>
              <p className="text-muted-foreground mt-3 mb-8">Une demande d’exemple, clairement marquée, avec la réponse qu’Aumatly a préparée pour vous. Rien n’est envoyé : vous relisez toujours avant.</p>
              <form action={welcomeSampleAction}>
                <SubmitButton size="lg" className="w-full" pendingLabel="Aumatly prépare la réponse…"><Sparkles /> Voir la réponse préparée</SubmitButton>
              </form>
              <Link href="/dashboard" className="text-muted-foreground hover:text-foreground mt-4 block text-sm">Aller directement au tableau de bord</Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
