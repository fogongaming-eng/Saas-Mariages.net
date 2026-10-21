import type { Metadata } from 'next';
import { siteConfig } from '@/lib/config';

export const metadata: Metadata = { title: 'Politique de confidentialité' };

export default function Page() {
  return (
    <article className="mx-auto max-w-3xl px-5 py-20 [&_h2]:mt-10 [&_h2]:text-2xl [&_h2]:font-semibold [&_p]:text-muted-foreground [&_p]:mt-3 [&_p]:leading-relaxed">
      <h1 className="text-4xl font-semibold">Politique de confidentialité</h1>
      <p className="bg-accent text-accent-foreground! mt-6 rounded-lg px-4 py-3 text-sm">Modèle à compléter et à faire valider avant toute commercialisation : les éléments entre crochets dépendent de votre statut.</p>
      <h2>Données traitées</h2>
      <p>Compte (nom, e-mail, mot de passe chiffré), données de votre activité (profil, modèles) et données des demandes que vous recevez (nom des mariés, coordonnées, date, messages).</p>
      <h2>Finalités</h2>
      <p>Fournir le service : centraliser vos demandes, préparer des brouillons de réponse, envoyer vos relances et calculer vos statistiques. Les données ne sont ni revendues, ni utilisées à d’autres fins.</p>
      <h2>Sous-traitants</h2>
      <p>Hébergement : [à compléter]. Rédaction des brouillons : Anthropic (API Claude). Envoi des e-mails : Brevo. Paiement : Stripe. [Préciser les pays et garanties de transfert.]</p>
      <h2>Vos droits</h2>
      <p>Vous pouvez accéder à vos données, les rectifier ou supprimer votre compte à tout moment depuis votre espace, ou en écrivant à {siteConfig.supportEmail}.</p>
    </article>
  );
}
