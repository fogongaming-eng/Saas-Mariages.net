import type { Metadata } from 'next';
import { siteConfig } from '@/lib/config';

export const metadata: Metadata = { title: 'Mentions légales' };

export default function Page() {
  return (
    <article className="mx-auto max-w-3xl px-5 py-20 [&_h2]:mt-10 [&_h2]:text-2xl [&_h2]:font-semibold [&_p]:text-muted-foreground [&_p]:mt-3 [&_p]:leading-relaxed">
      <h1 className="text-4xl font-semibold">Mentions légales</h1>
      <p className="bg-accent text-accent-foreground! mt-6 rounded-xl px-4 py-3 text-sm">Modèle à compléter et à faire valider avant toute commercialisation : les éléments entre crochets dépendent de votre statut.</p>
      <h2>Éditeur</h2>
      <p>{siteConfig.name} est édité par [nom ou raison sociale], [forme juridique], [adresse]. SIREN : [numéro]. TVA : [numéro ou « TVA non applicable, art. 293 B du CGI »]. Directeur de la publication : [nom]. Contact : {siteConfig.supportEmail}.</p>
      <h2>Hébergement</h2>
      <p>[Hébergeur de l’application et de la base de données, avec adresse.]</p>
      <h2>Marques</h2>
      <p>Mariages.net est une marque de son titulaire. {siteConfig.name} est un service indépendant, ni affilié à Mariages.net, ni approuvé par lui. Les noms et logos de Google, Gmail, Discord, Telegram, WhatsApp, ntfy et des autres services cités appartiennent à leurs titulaires ; ils sont affichés à titre d’information pour désigner les connexions proposées.</p>
    </article>
  );
}
