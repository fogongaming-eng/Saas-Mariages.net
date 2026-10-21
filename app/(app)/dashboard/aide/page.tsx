import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/app/page-header';
import { siteConfig } from '@/lib/config';

export const metadata: Metadata = { title: 'Guide d’utilisation' };

// Guide court : une question, une réponse, un lien vers l'endroit où agir.
const SECTIONS = [
  {
    title: 'Recevoir les demandes de Mariages.net',
    text: 'Dans Connexions, copiez votre adresse Aumatly et ajoutez-la dans votre compte Mariages.net. Chaque nouvelle demande arrive ensuite toute seule, sans doublon.',
    href: '/dashboard/automatisations#reception', cta: 'Voir mon adresse',
  },
  {
    title: 'Préparer une réponse avec l’IA',
    text: 'Ouvrez une demande puis « Générer une réponse ». L’IA n’utilise que vos offres et vos tarifs ; tout point douteux vous est signalé. Rien ne part sans votre accord.',
    href: '/dashboard/demandes', cta: 'Mes demandes',
  },
  {
    title: 'Donner des consignes à l’IA',
    text: 'Dans Mon activité (ou en écrivant au robot Aumatly sur Telegram), ajoutez vos consignes : « Toujours proposer un appel visio », par exemple.',
    href: '/dashboard/profil#consignes', cta: 'Mes consignes',
  },
  {
    title: 'Être prévenu sur votre téléphone',
    text: 'Dans Connexions, reliez Telegram, Discord ou Google en un clic. Chaque type de message arrive dans son propre salon.',
    href: '/dashboard/automatisations#connexions', cta: 'Mes intégrations',
  },
  {
    title: 'Bloquer les dates déjà prises',
    text: 'Dans Mon activité, ajoutez vos dates réservées : les demandes sur ces dates sont signalées et l’IA ne promet jamais une date prise.',
    href: '/dashboard/profil#agenda', cta: 'Mes dates',
  },
];

export default function HelpPage() {
  return (
    <>
      <PageHeader title="Guide d’utilisation" description="L’essentiel d’Aumatly en cinq points." />
      <section className="mx-auto flex w-full max-w-2xl flex-col rounded-lg border bg-muted p-1 shadow-lg/2">
        <div className="rounded-md border bg-card p-6">
          <div className="flex flex-col gap-3">
            {SECTIONS.map((section) => (
              <div key={section.title} className="rounded-lg border bg-card px-4 py-3">
                <h2 className="font-medium">{section.title}</h2>
                <p className="mt-1 text-pretty text-muted-foreground text-sm">{section.text}</p>
                <Link href={section.href} className="mt-2 inline-block text-sm underline-offset-4 hover:underline">{section.cta} →</Link>
              </div>
            ))}
          </div>
          <p className="mt-6 text-muted-foreground text-sm">
            Une question ? Écrivez-nous à <a className="text-foreground underline underline-offset-4" href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a>.
          </p>
        </div>
      </section>
    </>
  );
}
