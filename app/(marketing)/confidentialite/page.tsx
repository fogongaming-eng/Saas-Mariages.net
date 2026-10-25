import type { Metadata } from 'next';
import Link from 'next/link';
import { siteConfig } from '@/lib/config';

export const metadata: Metadata = {
  title: 'Politique de confidentialité',
  description: `Données traitées par ${siteConfig.name}, usage des données Google, sous-traitants, durées de conservation et vos droits.`,
};

const UPDATED = '24 octobre 2026';

// Description fidèle de ce que fait le code (lib/google, lib/calls, lib/ai, lib/housekeeping).
// À tenir à jour à chaque nouvel usage des données : Google l'exige avant tout changement.
export default function Page() {
  const name = siteConfig.name;
  return (
    <article className="mx-auto max-w-3xl px-5 py-20 [&_h2]:mt-12 [&_h2]:text-2xl [&_h2]:font-semibold [&_h3]:mt-6 [&_h3]:font-semibold [&_li]:mt-1.5 [&_p]:text-muted-foreground [&_p]:mt-3 [&_p]:leading-relaxed [&_ul]:text-muted-foreground [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5 [&_ul]:leading-relaxed">
      <h1 className="text-4xl font-semibold">Politique de confidentialité</h1>
      <p className="text-sm">Dernière mise à jour : {UPDATED}</p>

      <h2>En bref</h2>
      <ul>
        <li>{name} aide les professionnels du mariage à répondre aux demandes de couples. Nous traitons les données strictement nécessaires à ce service.</li>
        <li>Si vous reliez votre compte Google, {name} ne lit que les e-mails de Mariages.net et les réponses des couples que vous suivez, et n’accède qu’aux fichiers qu’il a lui-même créés.</li>
        <li>Aucune donnée n’est vendue, utilisée pour de la publicité ou pour entraîner des modèles d’intelligence artificielle.</li>
        <li>Vous pouvez tout supprimer à tout moment depuis votre espace (page Compte).</li>
      </ul>

      <h2>Qui est responsable ?</h2>
      <p>Le service est édité par la personne ou la société indiquée dans les <Link href="/mentions-legales" className="text-primary underline">mentions légales</Link>. Contact pour toute question sur vos données : <a href={`mailto:${siteConfig.supportEmail}`} className="text-primary underline">{siteConfig.supportEmail}</a>.</p>
      <p>Pour les données de votre compte, {name} est responsable du traitement. Pour les données des couples qui vous contactent, vous en êtes le responsable et {name} agit comme sous-traitant (article 28 du RGPD) : nous les traitons uniquement pour vous fournir le service et selon vos instructions.</p>

      <h2>Données traitées</h2>
      <h3>Votre compte</h3>
      <ul>
        <li>Nom, adresse e-mail, nom de l’entreprise, mot de passe (enregistré sous forme d’empreinte, jamais en clair) ou connexion par un fournisseur (Google, Microsoft…).</li>
        <li>Journal de sécurité : connexions et modifications du compte, avec date et adresse IP.</li>
        <li>Profil d’activité : métier, ville, offres, tarifs, signature, modèles de réponse, catalogue de prix et modèle de devis Word.</li>
      </ul>
      <h3>Les demandes des couples</h3>
      <ul>
        <li>Noms, coordonnées, date et lieu du mariage, nombre d’invités, budget, messages échangés, devis et notes que vous ajoutez.</li>
        <li>Ces données arrivent par votre compte Google relié, par un e-mail collé, par un import de fichier ou par saisie manuelle.</li>
      </ul>
      <h3>L’application Android (facultative)</h3>
      <ul>
        <li>Lors d’un appel entrant d’un numéro absent de vos contacts, l’application compare ce numéro à l’annuaire de vos demandes, enregistré sur le téléphone, pour afficher le prénom du couple. Elle signale l’appel à votre espace pour l’afficher sur votre ordinateur.</li>
        <li>Un numéro qui ne correspond à aucune demande est effacé de nos serveurs au bout de 24 heures. L’application ne lit ni vos contacts, ni votre journal d’appels, ni vos SMS, et ne bloque aucun appel.</li>
      </ul>
      <h3>Notifications (facultatives)</h3>
      <ul>
        <li>Identifiants des salons Telegram ou Discord, ou adresses de webhook que vous connectez pour être prévenu d’une nouvelle demande.</li>
      </ul>
      <h3>Vos idées et signalements</h3>
      <ul>
        <li>Ce que vous écrivez avec le bouton « Une idée ? Un souci ? » et la page où vous l’avez écrit. L’équipe produit, aidée d’assistants d’intelligence artificielle (Anthropic), les lit pour faire évoluer {name} et vous répond dans l’application. Ces assistants ne voient ni vos demandes, ni les données des couples, ni vos e-mails : seulement vos messages et des chiffres d’utilisation agrégés.</li>
        <li>Les erreurs techniques sont enregistrées sans contenu personnel (adresses, numéros et jetons sont retirés du message).</li>
      </ul>

      <h2>Données Google</h2>
      <p>Relier un compte Google est facultatif. Vous choisissez les services autorisés au moment de la liaison et pouvez délier le compte à tout moment depuis la page Connexions, ou retirer l’accès sur <a href="https://myaccount.google.com/permissions" className="text-primary underline" rel="noopener noreferrer" target="_blank">myaccount.google.com/permissions</a>.</p>
      <ul>
        <li><strong className="text-foreground">Gmail, lecture</strong> : {name} recherche uniquement les e-mails de notification de Mariages.net et les réponses des couples dont vous suivez la demande. Il en extrait la demande (nom, coordonnées, date, message) pour l’ajouter à votre espace. Les autres e-mails ne sont ni ouverts ni enregistrés.</li>
        <li><strong className="text-foreground">Gmail, envoi</strong> : envoi des réponses et des relances depuis votre adresse, uniquement quand vous cliquez sur Envoyer ou pour les relances automatiques que vous avez activées.</li>
        <li><strong className="text-foreground">Google Agenda</strong> : ajout, mise à jour et suppression d’un événement « option » à la date de chaque mariage ; lecture de vos événements de ce jour-là pour vous signaler un conflit.</li>
        <li><strong className="text-foreground">Google Sheets et Docs</strong> : création et mise à jour du tableau de suivi et des comptes rendus créés par {name}. L’autorisation « fichiers créés par l’application » ne donne accès à aucun autre de vos fichiers.</li>
      </ul>
      <p>Le jeton qui donne accès à votre compte Google est chiffré (AES-256-GCM) dans notre base. Il est révoqué chez Google puis effacé lorsque vous déliez le compte ou supprimez votre espace.</p>
      <p>L’utilisation et le transfert par {name} des informations reçues des API Google respectent les <a href="https://developers.google.com/terms/api-services-user-data-policy" className="text-primary underline" rel="noopener noreferrer" target="_blank">règles d’utilisation des données utilisateur des services d’API Google</a>, y compris les exigences d’utilisation limitée (« Limited Use »). En anglais : <em>{name}’s use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.</em></p>
      <p>En particulier : les données Google servent uniquement aux fonctions visibles du service décrites ci-dessus ; elles ne sont ni vendues, ni utilisées pour de la publicité ; aucune personne ne les lit, sauf avec votre accord explicite (par exemple pour une demande d’assistance), pour la sécurité ou pour respecter la loi ; elles ne servent jamais à développer, améliorer ou entraîner des modèles d’intelligence artificielle généralistes.</p>

      <h2>Intelligence artificielle</h2>
      <p>Pour préparer un brouillon de réponse ou proposer les prestations d’un devis, le message du couple et votre profil sont envoyés au fournisseur d’IA configuré, le temps de produire la réponse. Nous retenons des fournisseurs qui s’engagent contractuellement à ne pas entraîner leurs modèles sur ces données et à ne pas les conserver au-delà du traitement : Groq, OpenRouter (uniquement vers des hébergeurs qui ne conservent pas les données) ou Anthropic. Vous relisez toujours le brouillon avant tout envoi.</p>

      <h2>Pourquoi et sur quelle base</h2>
      <ul>
        <li>Fournir le service (centraliser les demandes, préparer les réponses, devis, relances, rappels d’appel) : exécution du contrat.</li>
        <li>Sécuriser les comptes (journal de connexion, limitation des essais) : intérêt légitime.</li>
        <li>Améliorer le service à partir de vos idées et des erreurs constatées : intérêt légitime.</li>
        <li>E-mails de service (confirmation d’adresse, mot de passe oublié) : exécution du contrat.</li>
        <li>Facturation, lorsque les forfaits payants seront ouverts : obligation légale.</li>
      </ul>

      <h2>Sous-traitants</h2>
      <ul>
        <li>Hébergement de l’application : Vercel Inc. ; base de données : Supabase Inc. [région à préciser, de préférence dans l’Union européenne].</li>
        <li>Google LLC : services Google que vous reliez.</li>
        <li>Intelligence artificielle, selon la configuration : Groq Inc., OpenRouter Inc. ou Anthropic PBC.</li>
        <li>Envoi des e-mails de service : Brevo (Sendinblue SAS, France) ou Resend.</li>
        <li>Notifications que vous connectez : Telegram, Discord.</li>
        <li>Paiement, lorsque les forfaits payants seront ouverts : Stripe.</li>
      </ul>
      <p>Lorsque des données sont traitées hors de l’Union européenne, le transfert est encadré par le cadre de protection des données UE–États-Unis ou par les clauses contractuelles types de la Commission européenne.</p>

      <h2>Durées de conservation</h2>
      <ul>
        <li>Compte, profil et demandes : tant que votre espace existe. Vous pouvez supprimer une demande à tout moment ; la suppression de votre compte efface immédiatement votre espace et ses données.</li>
        <li>Numéros d’appel qui ne correspondent à aucune demande : 24 heures.</li>
        <li>Idées et signalements : tant que votre espace existe.</li>
        <li>Journal de sécurité : 12 mois.</li>
        <li>Données de facturation : 10 ans (obligation comptable), lorsque les forfaits payants seront ouverts.</li>
      </ul>

      <h2>Sécurité</h2>
      <p>Connexions chiffrées (HTTPS), mots de passe hachés, jetons Google chiffrés, séparation stricte des données entre espaces, limitation des tentatives de connexion et vérification des mots de passe connus pour avoir fuité.</p>

      <h2>Cookies</h2>
      <p>{name} n’utilise que des cookies indispensables au fonctionnement : session de connexion et sécurité. Aucun cookie de mesure d’audience ni de publicité.</p>

      <h2>Vos droits</h2>
      <p>Vous disposez d’un droit d’accès, de rectification, d’effacement, de portabilité, d’opposition et de limitation. La plupart s’exercent directement dans votre espace (pages Mon activité et Compte) ; pour le reste, écrivez à <a href={`mailto:${siteConfig.supportEmail}`} className="text-primary underline">{siteConfig.supportEmail}</a>. Un couple qui souhaite exercer ses droits peut s’adresser au professionnel qu’il a contacté ou à nous : nous transmettrons. Vous pouvez aussi saisir la <a href="https://www.cnil.fr/fr/plaintes" className="text-primary underline" rel="noopener noreferrer" target="_blank">CNIL</a>.</p>

      <h2>Modifications</h2>
      <p>Si nous changeons la façon dont les données sont utilisées, en particulier les données Google, vous serez prévenu dans votre espace avant l’entrée en vigueur, et votre accord sera demandé lorsque la loi ou les règles de Google l’exigent.</p>
    </article>
  );
}
