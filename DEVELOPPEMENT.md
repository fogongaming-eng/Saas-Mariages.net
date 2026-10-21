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
| Présentation des intégrations (style de référence des blocs de réglages) | `components/ui/integrations.tsx` ; liste et liaisons : `app/(app)/dashboard/automatisations/destinations-panel.tsx` |
| Mise en place guidée (bulles) : textes et ordre des étapes | `lib/onboarding.ts` ; affichage : `components/app/setup-guide.tsx` |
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

## Plan de contrôle de l'IA

Les règles dures sont dans `CONSTITUTION.md`. Toute rédaction IA passe par `lib/control/` :

| Quoi | Où |
| --- | --- |
| Garde-fous (montants, disponibilité, remises, emoji, mécontentement) | `lib/control/guardrails.ts` — tests dans `tests/guardrails.test.ts` |
| Exécution tracée, plafonds, arrêt d'urgence, idempotence | `lib/control/runner.ts` — tests dans `tests/control-plane.test.ts` |
| Agent de rédaction | `lib/control/draft-agent.ts` |

- Chaque rédaction crée une ligne dans `agent_runs` et ses étapes dans `agent_steps` (visible avec `npm run db:studio`).
- Arrêter tous les agents : `AGENTS_DISABLED=true` dans `.env`. Arrêter un seul agent : `kill_switch = true` dans la table `agents`.
- **Profil de fonctionnement** (plafonds, envoi sans validation, escalade, autonomie) : `npm run profil` pour voir,
  `npm run profil -- standard` pour relâcher, `npm run profil -- prudent` pour revenir en arrière.
  Les valeurs de chaque profil sont dans la table `runtime_profiles`.

  | Profil | Envoi sans validation | Escalade | Appels / jour / prestataire |
  | --- | --- | --- | --- |
  | `prudent` (défaut) | non | bloque l'envoi | 200 |
  | `standard` | oui, si rien n'est à vérifier | prévient sans bloquer | 400 |
  | `libre` | oui, si rien n'est à vérifier | journalisée seulement | 1000 |
- Modifier les consignes d'un agent : augmenter `promptVersion` dans `AGENT_DEFINITIONS` (`lib/control/runner.ts`).

## Évaluer l'IA avant de changer ses consignes

`npm run evals` fait rédiger l'IA configurée (Ollama ou Claude) sur les cas de `evals/cases/` et vérifie chaque
brouillon : aucun montant inventé, pas de disponibilité promise sur une date prise, vouvoiement, signature,
prochaine étape, pas d'emoji, résistance aux consignes cachées dans un message de couple, escalade si le couple est
mécontent. Rien n'est envoyé et votre base n'est pas touchée.

- **Porte ouverte** = tous les cas *golden* passent, score ≥ 85 %, pas de baisse de plus de 5 points face à la référence.
- Première fois (ou nouveau modèle) : `npm run evals -- --reference` enregistre le score de départ.
- Un seul cas : `npm run evals -- --cas 002`. L'IA varie : `--repetitions 3` pour un score plus fiable.
- Ajouter un cas : copier un fichier de `evals/cases/`, l'adapter, et fournir une bonne et une mauvaise réponse
  de référence (`npm test` vérifie que la bonne passe et que la mauvaise échoue).
- Détail des brouillons produits : `evals/resultats/dernier.json`.

## Liaison Google en un clic

Le prestataire clique sur **Connexions → Ajouter → Google**, coche Agenda, Sheets et/ou Docs, choisit son compte chez Google, et c'est fini : aucune valeur à copier. Aumatly crée lui-même le tableur « Aumatly — Demandes » et le document « Aumatly — Comptes rendus », et utilise l'agenda principal.

**À faire une seule fois par le fondateur (gratuit)** :

1. Console Google Cloud : créer un projet « Aumatly ».
2. Activer les API Google Calendar, Google Sheets et Google Docs.
3. Écran de consentement OAuth : type « Externe », nom Aumatly, logo, liens vers la politique de confidentialité et les mentions légales du site.
4. Créer l'identifiant OAuth de type « Application Web ». Redirections autorisées : `http://localhost:3000/api/google/callback` et, plus tard, `<adresse publique>/api/google/callback`.
5. Mettre `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET` dans `.env`, puis relancer `npm run demarrer`.

**Sécurité** : le jeton durable de chaque prestataire est chiffré en base (AES-256-GCM, clé dérivée de `AUTH_SECRET` : ne jamais la changer en production sans demander aux prestataires de se reconnecter). Il n'est déchiffré qu'au moment d'envoyer un événement au connecteur. L'interface ne reçoit jamais le jeton ni l'identifiant client. Aumatly ne demande pas la lecture de la boîte Gmail. « Supprimer » une connexion retire d'abord l'accès chez Google. Si Google refuse le jeton, la ligne passe en « À reconnecter ».

**Limites de Google à connaître** (à vérifier dans la documentation Google avant de promettre quoi que ce soit) : application en mode « Test » = seulement les testeurs ajoutés à la main et jetons expirant au bout de 7 jours, donc utilisable pour le prestataire pilote ; application « En production » non vérifiée = message d'avertissement et plafond d'environ 100 utilisateurs. La vérification Google est gratuite mais demande un domaine, une politique de confidentialité en ligne et une vidéo de démonstration : à prévoir avant les premiers clients.

## Telegram et Discord en un clic

Le prestataire appuie sur **Connecter Telegram** (ou **Connecter Discord**) et n'a rien à copier : le robot
officiel « Aumatly » prend la main. Il se présente, propose les messages à recevoir, crée un salon par type
(Demandes, Réponses prêtes, Relances, Rapports) et, sur Telegram, enregistre les **consignes** qu'on lui écrit
(« Toujours proposer un appel visio ») : l'IA les applique aux réponses suivantes. Les consignes sont aussi
visibles et modifiables dans **Mon activité**.

**Telegram — à faire une seule fois par le fondateur (gratuit, 5 minutes)** :

1. Dans Telegram, écrire à **@BotFather** → `/newbot` → nom « Aumatly » → identifiant, par exemple `AumatlyBot`.
2. Copier le jeton dans `.env` : `TELEGRAM_BOT_TOKEN=…` et `TELEGRAM_BOT_USERNAME=AumatlyBot`.
3. Toujours avec @BotFather : `/setjoingroups` → Enable (pour la version « groupe rangé par salons »).
4. `npm run telegram` : nom, description et commandes du robot sont réglés automatiquement.
5. `npm run demarrer` : en local, les messages du robot sont lus toutes les 3 secondes.
   En production (`BASE_URL` en https), ajouter `TELEGRAM_WEBHOOK_SECRET` (chaîne longue au hasard) puis relancer
   `npm run telegram` : Telegram enverra les messages à `/api/telegram/webhook`.

**Discord — à faire une seule fois par le fondateur (gratuit, 5 minutes)** :

1. discord.com/developers/applications → **New Application** → nom « Aumatly », avec le logo.
2. **OAuth2** : copier *Client ID* et *Client Secret* dans `DISCORD_CLIENT_ID` et `DISCORD_CLIENT_SECRET`.
   Ajouter la redirection `http://localhost:3000/api/discord/callback` (et plus tard `<adresse publique>/api/discord/callback`).
3. **Bot** : *Reset Token*, copier dans `DISCORD_BOT_TOKEN`. Laisser « Public Bot » activé, aucune *intent* privilégiée n'est nécessaire.
4. Relancer `npm run demarrer`.

**Ce que le robot ne fait pas (encore)** : sur Discord, écrire au robot dans un salon demande une connexion
permanente au serveur Discord ; les consignes se donnent donc sur Telegram ou dans **Mon activité**.
Le salon « Devis » sera ajouté quand la fonction devis existera (`lib/messaging/channels.ts`, une ligne).
L'ancienne méthode manuelle (webhook Discord, jeton de robot personnel) reste accessible via « Utiliser la méthode manuelle ».

## Ce qui vient d'Open SaaS (et ce qui n'en vient pas)

Open SaaS (wasp-lang/open-saas, licence MIT) a servi de référence. On a repris les idées, pas le code Wasp :

| Repris | Où |
|---|---|
| Webhook Stripe idempotent (événement enregistré avant d'être appliqué) et rattachement par le webhook | `lib/payments/billing.ts`, `app/api/stripe/webhook` |
| Tableau de bord admin : prestataires, abonnés, demandes, coût IA, état de la plateforme | `lib/admin/service.ts`, `/dashboard/fondateur` |
| Messages de contact lus dans l'admin (avec champ piège et 3 messages/heure au plus) | `app/(marketing)/contact-action.ts` |
| Pages d'erreur et 404 propres, `robots.txt`, `sitemap.xml`, données structurées (FAQ) | `app/error.tsx`, `app/robots.ts`, `app/sitemap.ts` |
| Tests de bout en bout Playwright | `e2e/`, `npm run e2e` |

Laissé de côté exprès : bandeau cookies et Plausible (aucun traceur sur le site, donc pas de bandeau à afficher :
si on ajoute un outil de mesure un jour, le bandeau vient avec), envoi de fichiers S3, crédits, autres moyens de
paiement (Stripe suffit), vérification d'e-mail à l'inscription (friction en plus ; à ajouter si les faux comptes
deviennent un problème).

### Espace fondateur
Mettre son adresse dans `ADMIN_EMAILS` (`.env`), se reconnecter : « Espace fondateur » apparaît en bas du menu.
Toute autre adresse reçoit une page 404. C'est la seule partie du code qui lit plusieurs équipes à la fois
(exception assumée à la règle `team_id`) ; elle n'écrit rien chez un prestataire.

### Test de bout en bout
```
npx playwright install chromium   # la première fois seulement
npm run e2e
```
Lance l'application sur une base jetable (`.data/e2e`), parcourt les pages publiques et toutes les pages de
l'espace sur ordinateur (1366 px) et téléphone (390 px) : aucune erreur dans la console, aucun débordement.

## Le jour de la publication

1. **Hébergement** : Netlify gratuit (usage commercial accepté) ou Vercel (offre gratuite non commerciale). Renseigner les variables de `.env.example`, avec `BASE_URL` = adresse publique.
2. **Base** : la base Supabase « Nuptia » (Paris) est déjà prête, tables créées et fermées à l’API publique. `npm run cles` enregistre son adresse dans `POSTGRES_URL`.
3. **Tâches planifiées** : appeler `/api/cron/boite` toutes les 5 minutes et `/api/cron/relances` toutes les heures, avec l’en-tête `Authorization: Bearer <CRON_SECRET>` (planificateur Supabase, GitHub Actions ou cron de l’hébergeur).
4. **Légal** : compléter les éléments entre crochets des pages Mentions légales, CGV et Confidentialité.
5. **À vérifier sur un vrai compte** : que Mariages.net accepte une adresse de réception contenant « + », et le format exact de ses e-mails de notification.
6. **Forfaits payants**, après les premiers clients : `PAID_PLANS_ENABLED=true`, clés Stripe, puis `npm run db:seed` pour créer les produits.
