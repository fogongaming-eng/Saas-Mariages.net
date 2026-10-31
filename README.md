# Aumatly — le copilote des pros du mariage

> Pour lancer l’application en local et savoir où modifier l’interface ou la logique : voir [DEVELOPPEMENT.md](DEVELOPPEMENT.md).

SaaS qui automatise le suivi des demandes Mariages.net pour les prestataires de mariage :

- **capture automatique** : chaque e-mail de demande reçu à l’adresse de l’espace devient une fiche (sans doublon), et la réponse d’un couple est rattachée à sa conversation ;
- **réponses rédigées par l’IA** (Ollama ou vLLM auto-hébergés, Claude externe en option explicite), à partir du profil du prestataire : offres, tarifs, ton, dates déjà réservées ;
- **relances automatiques** aux délais choisis, arrêtées dès que le couple répond ;
- suivi par statut (nouveau, répondu, rendez-vous, devis, signé, perdu), modèles de réponse, agenda des dates bloquées, statistiques (délai de réponse, taux de signature, chiffre signé) ;
- comptes, équipes, invitations, mot de passe oublié, journal d’activité, abonnements Stripe (Découverte gratuit, Essentiel 29 €, Pro 59 €, essai de 14 jours).

Aumatly lit les demandes dans la boîte Gmail du prestataire, une fois qu’il a connecté Google, et les trie automatiquement. Pour répondre sur Mariages.net, un robot (Playwright) poste la réponse que le prestataire a validée, dans sa propre session : aucun mot de passe Mariages.net n’est demandé, et le robot s’arrête devant toute vérification anti-robot.

## Base et licence

Construit sur [nextjs/saas-starter](https://github.com/nextjs/saas-starter) (licence MIT, Vercel) : Next.js, Postgres + Drizzle, Stripe, shadcn/ui. La licence MIT autorise la modification et la revente ; garder le fichier `LICENSE` (mention de copyright d’origine) dans le dépôt.

Le nom et les textes de marque sont dans `lib/config.ts` ; les forfaits dans `lib/plans.ts`.

## Démarrer en local (2 minutes)

Node.js 20 ou plus récent. Aucune base à installer ni à louer : `npm run demarrer` crée et lance le moteur PostgreSQL d’Aumatly (un vrai PostgreSQL 17, données dans `~/.aumatly/postgres`). Sans lui, une base PGlite de secours est créée dans `./.data`.

```bash
npm install
cp .env.example .env        # puis renseigner AUTH_SECRET (openssl rand -hex 32)
npm run setup               # migrations + compte de démonstration
npm run dev
```

Compte de démonstration : `demo@aumatly.fr` / `demo-aumatly-2026` (non créé en production).

Vérifications : `npm test` (lecture des e-mails, import CSV, modèles, forfaits), `npm run typecheck`, `npm run build`.

## Fonctions et variables à configurer

| Fonction | Variables | Sans configuration |
| --- | --- | --- |
| Base de données | `POSTGRES_URL` (écrit par `npm run demarrer` : moteur PostgreSQL d’Aumatly) | Base PGlite de secours |
| Sauvegardes | Automatiques chaque jour, chiffrées et vérifiées ; `AUMATLY_SAUVEGARDE_COPIE` pour une copie hors machine ; `npm run restauration` | Sauvegardes locales seulement |
| Brouillons IA | Ollama (`OLLAMA_MODEL`) ou vLLM (`VLLM_MODEL`), prioritaires ; Claude payant requiert `ANTHROPIC_PAID_ENABLED=true`, une clé et les deux tarifs actuels | Brouillon déterministe et modèles utilisables |
| Envoi d’e-mails | `RESEND_API_KEY`, `EMAIL_FROM` | Envoi depuis la messagerie du pro (lien `mailto:`) ; pas de relance automatique ni de mot de passe oublié |
| Réception des demandes | `INBOUND_EMAIL_DOMAIN`, `INBOUND_WEBHOOK_SECRET` | « Coller un e-mail » et import CSV |
| Relances automatiques | `CRON_SECRET` | Relances listées dans « À faire » |
| Paiement | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Forfait Découverte seulement |

Claude externe est désactivé par défaut. Aucun repli serveur vers un modèle différent n'est effectué : le modèle configuré est le seul facturé. Le budget enregistré est basé sur l'usage après réponse ; sa réservation atomique avant appel reste à implémenter avant l'activation en production.

## Connecteur (Qwen) : prévenir et relier vos outils

Le connecteur (`connector/`) est un petit service local, gratuit et sans dépendance. Le SaaS lui envoie chaque événement (nouvelle demande, réponse prête, réponse envoyée, relance à faire, rapport) et il le distribue aux destinations du professionnel : **Discord**, **Telegram**, **webhook** (Make, Zapier, n8n : SMS, WhatsApp, tableurs…) et **Google** (Agenda, Sheets, Docs). Le contrat est dans `connector/CONTRAT.md`.

1. Dans `.env` : `CONNECTOR_SECRET` (déjà généré en local) et, si besoin, `CONNECTOR_URL` (défaut `http://localhost:4710`).
2. Dans un second Terminal : `npm run connecteur` (à laisser ouvert).
3. Dans l'application : **Automatisations → Être prévenu et relier vos outils** → ajouter une destination (un message de test part immédiatement).
4. Google : bouton « Connecter mon compte Google » dans **Connexions** (aucune valeur à copier). Le fondateur crée une seule fois l'identifiant OAuth : voir « Liaison Google en un clic » dans [DEVELOPPEMENT.md](DEVELOPPEMENT.md). L'ancien script `connector/google-auth.mjs` reste utilisable pour une connexion manuelle.

**À traiter** (`/dashboard/notifications`) : chaque événement y crée une carte avec le récapitulatif ; le professionnel peut *générer une réponse IA*, *répondre*, ou fermer avec ✕ pour y revenir plus tard.
**Rapports** (`/dashboard/rapports`) : chaque semaine, indicateurs, évaluation de vos critères, ce qui fonctionne / ne fonctionne pas, actions, objectifs proposés par l'IA. Même rapport partagé aux destinations.
SMS et WhatsApp ne sont pas gratuits chez les opérateurs : passer par un webhook vers un service de son choix.

## Mise en production (serveur auto-hébergé)

1. **Base** : le moteur PostgreSQL d’Aumatly tourne sur le serveur lui-même (`npm run demarrer`), sans service tiers ni quota. Décision et plan : `docs/infra/moteur-postgres.md`.
2. **Hébergement** : importer le dépôt dans Vercel, renseigner les variables de `.env.example` (`BASE_URL` = URL publique). Le fichier `vercel.json` planifie `/api/cron/relances` chaque jour à 8 h UTC ; Vercel envoie `CRON_SECRET` automatiquement.
3. **E-mails sortants** : vérifier un domaine dans Resend, renseigner `RESEND_API_KEY` et `EMAIL_FROM`.
4. **E-mails entrants** : par exemple avec Postmark (Inbound) : faire pointer le MX d’un sous-domaine (ex. `in.votre-domaine.fr`) vers Postmark, et régler l’URL du webhook sur `https://<app>/api/inbound` avec le secret en authentification basique (`https://x:<INBOUND_WEBHOOK_SECRET>@<app>/api/inbound`). Renseigner `INBOUND_EMAIL_DOMAIN=in.votre-domaine.fr`. Chaque espace reçoit l’adresse `demandes+<jeton>@in.votre-domaine.fr`, affichée dans **Automatisations**. Les formats Postmark, Mailgun/SendGrid et JSON générique (`from`, `to`, `subject`, `text`, `html`, `messageId`) sont acceptés.
5. **Stripe** : lancer `npm run db:seed` avec `STRIPE_SECRET_KEY` pour créer les produits « Essentiel » et « Pro » (le nom du produit choisit le forfait). Créer un webhook vers `https://<app>/api/stripe/webhook` avec les événements `customer.subscription.created`, `customer.subscription.updated` et `customer.subscription.deleted`.
6. **Légal** : compléter les éléments entre crochets des pages Mentions légales, CGV et Confidentialité.

## Points à valider avant de vendre

- Le format exact des e-mails de notification Mariages.net n’a pas encore été observé : la lecture accepte plusieurs libellés et garde toujours le texte complet, mais elle doit être testée sur 2 ou 3 vraies notifications (tests dans `tests/parse-email.test.ts`).
- Vérifier, sur un vrai compte, qu’une réponse envoyée par e-mail au couple arrive bien dans sa conversation Mariages.net quand l’adresse fournie est un relais de la plateforme.
- Les brouillons IA n’ont pas été testés avec une vraie clé API dans ce dépôt.

## Structure

```
app/(marketing)     site public : accueil, tarifs, pages légales
app/(auth)          connexion, inscription, mot de passe oublié, actions de compte et d'équipe
app/(app)/dashboard espace client : vue d'ensemble, demandes, modèles, automatisations, profil, équipe, abonnement
app/api             inbound (e-mails entrants), cron/relances, stripe
lib/leads           lecture des e-mails, import CSV, modèles, service métier (demandes, brouillons, relances)
lib/ai/draft.ts     rédaction avec fournisseur local ou Claude opt-in (sortie structurée)
lib/db              schéma Drizzle, migrations, seed
```


## Démarrage rapide

```bash
npm install
npm run demarrer   # vérifie Ollama, migre, lance l'app (3000) et le connecteur (4710)
```

## Connexions disponibles

ntfy (notification téléphone), Discord, Telegram, Slack, Microsoft Teams, WhatsApp (API Cloud Meta), SMS (Twilio), e-mail (Resend), Google (Agenda, Sheets, Docs), webhook (Make, Zapier, n8n). Tout se branche depuis la page **Connexions** ; le connecteur (`npm run demarrer`) doit tourner.
