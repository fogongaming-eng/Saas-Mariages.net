import type { Metadata } from 'next';
import { siteConfig } from '@/lib/config';

export const metadata: Metadata = { title: 'Conditions générales de vente' };

export default function Page() {
  return (
    <article className="mx-auto max-w-3xl px-5 py-20 [&_h2]:mt-10 [&_h2]:text-2xl [&_h2]:font-semibold [&_p]:text-muted-foreground [&_p]:mt-3 [&_p]:leading-relaxed">
      <h1 className="text-4xl font-semibold">Conditions générales de vente</h1>
      <p className="bg-accent text-accent-foreground! mt-6 rounded-xl px-4 py-3 text-sm">Modèle à compléter et à faire valider avant toute commercialisation : les éléments entre crochets dépendent de votre statut.</p>
      <h2>Objet</h2>
      <p>Les présentes conditions encadrent l’abonnement au service {siteConfig.name}, outil de suivi des demandes destiné aux professionnels du mariage.</p>
      <h2>Forfaits et prix</h2>
      <p>Pendant la phase de lancement, le service est fourni gratuitement. Lorsque des forfaits payants seront proposés, leurs prix TTC figureront sur la page Tarifs, les utilisateurs seront prévenus à l’avance et aucun paiement ne sera demandé sans leur accord explicite. Les forfaits payants commenceront par une période d’essai de 14 jours ; l’abonnement sera ensuite mensuel et renouvelé automatiquement.</p>
      <h2>Résiliation</h2>
      <p>L’abonnement est résiliable à tout moment depuis l’espace Abonnement. La résiliation prend effet à la fin de la période en cours ; l’espace repasse alors sur le forfait gratuit.</p>
      <h2>Responsabilités</h2>
      <p>Le professionnel reste responsable des messages qu’il envoie à ses clients et du respect des conditions des plateformes tierces. [Compléter : disponibilité, support, limitation de responsabilité, droit applicable et médiation.]</p>
    </article>
  );
}
