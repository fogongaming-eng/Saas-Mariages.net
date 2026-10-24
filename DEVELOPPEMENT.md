# Aumatly — guide de développement

L’application tourne entièrement en local, sans hébergement. On modifie l’interface et la logique ici, et on publie une fois que tout est prêt (voir « Le jour de la publication »).

## Lancer

```bash
npm run demarrer
```

Une seule commande : elle vérifie la configuration, applique les migrations, crée le compte de démonstration, puis lance l’application (http://localhost:3000) et le connecteur. Tant qu’elle tourne, elle exécute aussi les tâches de fond qu’un planificateur fera en production :

- relève de la boîte Gmail du projet toutes les 2 minutes (si `GMAIL_USER` et `GMAIL_APP_PASSWORD` sont renseignés) ;
- envoi des relances arrivées à échéance toutes les heures.

Pour entrer sans créer de compte : bouton **Essayer sans compte** sur la page de connexion (compte `demo@aumatly.fr` / `demo-aumatly-2026`, en local uniquement).

Les clés facultatives (boîte Gmail, IA Claude) s’ajoutent avec `npm run cles`. Sans elles, tout fonctionne : demandes par « Coller un e-mail » ou import CSV, réponses par modèles, envoi depuis la messagerie du prestataire.

Repartir d’une base vierge : `rm -rf .data && npm run setup`.

## Modifier l’interface (UI/UX)

| Quoi | Où |
| --- | --- |
| Nom, slogan, description | `lib/config.ts` |
| Couleurs, polices, arrondis (clair et sombre) | `app/globals.css` (variables `--primary`, `--gold`…) et `app/layout.tsx` (polices) |
| Logo | `components/brand.tsx` et `app/icon.svg` |
| Boutons, cartes, champs, badges | `components/ui/` |
| Site public : accueil, tarifs, pages légales | `app/(marketing)/` |
| Connexion, inscription, mot de passe | `app/(auth)/` |
| Espace client (une page par dossier) | `app/(app)/dashboard/` |
| Menu latéral | `components/app/sidebar.tsx` |
| Libellés et couleurs des statuts | `components/app/lead-status.ts` |
| Forfaits, limites et prix affichés | `lib/plans.ts` |

## Modifier le fonctionnement

| Quoi | Où |
| --- | --- |
| Lecture des e-mails de demande (nom, date, lieu…) | `lib/leads/parse-email.ts` — tests dans `tests/parse-email.test.ts` |
| Réception (webhook ou relève Gmail) : doublons, rattachement des réponses | `lib/leads/ingest.ts`, `lib/mailbox/gmail.ts` |
| Demandes, brouillons, envoi, relances | `lib/leads/service.ts` |
| Consignes données à l’IA | `lib/ai/draft.ts` |
| Envoi des e-mails (Gmail, Brevo, Resend) | `lib/email.ts` |
| Liaison Google (OAuth, jeton chiffré, fichiers créés) | `lib/google/`, `app/api/google/` |
| Actions des formulaires de l’espace client | `app/(app)/dashboard/actions.ts` |
| Comptes, équipe, invitations | `app/(auth)/actions.ts` |
| Tables de la base | `lib/db/schema.ts`, puis `npm run db:generate` et `npm run db:migrate` |

Après une modification : `npm test`, `npm run typecheck`, puis `npm run build` avant de publier.

## Comptes et sécurité (Better Auth)

L'authentification repose sur [Better Auth](https://www.better-auth.com) (`lib/auth/auth.ts`, routes `/api/auth/*`) :

- e-mail + mot de passe (les anciens mots de passe bcrypt restent valables, migration `0004`), « Continuer avec Google », et Microsoft / Apple / Facebook dès que leurs deux variables sont dans `.env` (`lib/auth/providers.ts`) ;
- **validation** : confirmation de l'adresse e-mail obligatoire dès qu'un service d'envoi est configuré (et toujours en production) ; en local sans envoi, le lien s'affiche dans le terminal ; un compte Google est confirmé d'office et relié au compte e-mail existant de même adresse ;
- **sécurité** : 5 essais de connexion par minute et par adresse IP (puis blocage temporaire), limites sur l'inscription et le mot de passe oublié, contrôle d'origine (CSRF), sessions en base révocables (changer son mot de passe déconnecte les autres appareils), jetons Google chiffrés en base, mots de passe déjà piratés refusés en production, tables sensibles fermées à l'API publique de Supabase (RLS), en-têtes HTTP de sécurité ;
- l'espace (équipe, profil, modèles) est créé automatiquement au premier passage, quelle que soit la méthode d'inscription (`lib/auth/workspace.ts`).

## Google en un clic

Le prestataire clique sur **Connexions → Ajouter → Google**, garde cochés Gmail, Agenda, Sheets, Contacts (Docs en option), choisit son compte, et c'est fini. Ensuite, **sans rien laisser ouvert sur son ordinateur** (`lib/google/sync.ts`, `lib/google/gmail-sync.ts`) :

- **Gmail** : les e-mails envoyés par Mariages.net (et seulement eux, filtre appliqué chez Google) sont relevés dès la connexion (14 derniers jours) puis toutes les 2 à 5 minutes ; chaque demande devient une fiche (nom, e-mail, téléphone, date, lieu, invités, budget, message) ;
- **Agenda** : option « Option — Léa & Thomas » sur la date du mariage (provisoire, n'occupe pas la journée) ;
- **Sheets** : une ligne par demande dans « Aumatly — Demandes » ;
- **Contacts** : le couple est enregistré, son nom s'affiche quand il appelle (voir `docs/IDENTIFICATION-APPELS.md`) ;
- **Docs** : journal des demandes et rapports.

Rien n'est créé deux fois (identifiants gardés dans `leads.google`). Si Google refuse l'accès, la ligne passe « À reconnecter ».

**À faire une seule fois par le fondateur (gratuit)** :

1. Console Google Cloud : créer un projet « Aumatly ».
2. Activer les API : Gmail, Google Calendar, Google Sheets, Google Docs, People API (Contacts).
3. Écran de consentement OAuth : type « Externe », nom Aumatly, logo, liens vers la politique de confidentialité et les mentions légales. Ajouter le prestataire pilote comme **utilisateur test**.
4. Créer l'identifiant OAuth « Application Web ». Redirections autorisées (les deux) :
   - `http://localhost:3000/api/auth/callback/google` (bouton « Continuer avec Google »)
   - `http://localhost:3000/api/google/callback` (liaison des services)
   - et les mêmes avec l'adresse publique le jour de la publication.
5. Mettre `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET` dans `.env`, puis relancer `npm run demarrer`.

**Gmail en lecture est une autorisation « restreinte » chez Google** : parfait pour le pilote (utilisateurs test), mais avant d'ouvrir au public il faut la vérification Google **et** un audit de sécurité (CASA) annuel, payant. En attendant, l'adresse de réception (transfert d'e-mail) reste disponible pour tous.

**Sécurité** : le jeton durable de chaque prestataire est chiffré en base (AES-256-GCM, clé dérivée de `AUTH_SECRET` : ne jamais la changer en production sans demander aux prestataires de se reconnecter). Il n'est déchiffré que sur le serveur, au moment d'appeler Google. L'interface ne reçoit jamais le jeton ni l'identifiant client. « Supprimer » une connexion retire d'abord l'accès chez Google.

**Limites de Google à connaître** (à vérifier dans la documentation Google avant de promettre quoi que ce soit) : application en mode « Test » = seulement les testeurs ajoutés à la main et jetons expirant au bout de 7 jours, donc utilisable pour le prestataire pilote ; application « En production » non vérifiée = message d'avertissement et plafond d'environ 100 utilisateurs. La vérification Google est gratuite mais demande un domaine, une politique de confidentialité en ligne et une vidéo de démonstration : à prévoir avant les premiers clients.

## Le jour de la publication

1. **Hébergement** : Netlify gratuit (usage commercial accepté) ou Vercel (offre gratuite non commerciale). Renseigner les variables de `.env.example`, avec `BASE_URL` = adresse publique.
2. **Base** : la base Supabase « Nuptia » (Paris) est déjà prête, tables créées et fermées à l’API publique. `npm run cles` enregistre son adresse dans `POSTGRES_URL`.
3. **Tâches planifiées** : appeler `/api/cron/boite` toutes les 2 à 5 minutes (relève Gmail des prestataires) et `/api/cron/relances` toutes les heures, avec l’en-tête `Authorization: Bearer <CRON_SECRET>` (planificateur Supabase, GitHub Actions ou cron de l’hébergeur).
4. **Légal** : compléter les éléments entre crochets des pages Mentions légales, CGV et Confidentialité.
5. **À vérifier sur un vrai compte** : que Mariages.net accepte une adresse de réception contenant « + », et le format exact de ses e-mails de notification.
6. **Forfaits payants**, après les premiers clients : `PAID_PLANS_ENABLED=true`, clés Stripe, puis `npm run db:seed` pour créer les produits.
