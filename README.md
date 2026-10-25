# Aumatly — le copilote des pros du mariage

Aumatly suit les demandes Mariages.net d'un prestataire de mariage, du premier e-mail à la signature :

- **réception automatique** : le prestataire relie son compte Google en un clic ; chaque demande Mariages.net arrivée dans Gmail devient une fiche (sans doublon), et les réponses du couple rejoignent sa conversation ;
- **réponses préparées par l'IA** d'après le profil du prestataire (offres, tarifs, ton, dates déjà prises) ; il relit, puis envoie depuis **sa propre adresse Gmail**, dans le même fil ;
- **agenda et tableur tenus à jour** : option posée sur la date du mariage dans Google Agenda (confirmée à la signature, retirée si la demande est perdue), conflit signalé si la date est déjà prise, une ligne par demande dans Google Sheets ;
- **devis Word** remplis à partir du modèle du prestataire et de son catalogue de prix (montants calculés par le code, jamais par l'IA) ;
- **relances** aux délais choisis, arrêtées dès que le couple répond ;
- **identification des appels sur Android** : quand un couple appelle, son prénom s'affiche en gris sous le numéro avec « Voir plus » pour toute la conversation, avant même de décrocher ; l'appel s'affiche aussi sur l'ordinateur ;
- **notifications** sur Telegram ou Discord en un clic (messages au nom d'Aumatly), webhooks pour le reste ;
- rapports hebdomadaires, équipes, invitations, export CSV, comptes sécurisés (Better Auth).

Aumatly ne se connecte jamais au compte Mariages.net et n'automatise pas le site : il travaille à partir des e-mails que le prestataire reçoit déjà.

## Démarrer en local

Node.js 20 ou plus récent. Rien d'autre à installer : sans `POSTGRES_URL`, une base PGlite est créée dans `./.data`.

```bash
npm install
npm run demarrer
```

`npm run demarrer` crée les secrets manquants dans `.env`, applique les migrations, crée le compte de démonstration, lance l'application sur http://localhost:3000 et exécute les tâches de fond (relève Gmail, relances). Bouton **Essayer sans compte** sur la page de connexion.

Vérifications : `npm test`, `npm run typecheck`, `npm run build`.

## Configuration

Tout est facultatif en local ; chaque fonction s'active dès que ses variables sont dans `.env` (modèle commenté : `.env.example`).

| Fonction | Variables | Sans configuration |
| --- | --- | --- |
| Base de données | `POSTGRES_URL` | Base locale PGlite |
| Google (connexion, Gmail, Agenda, Sheets, Docs) | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Demandes par « Coller un e-mail » ou import CSV |
| IA | `GROQ_API_KEY` (gratuit, recommandé), ou `OLLAMA_MODEL` (local), `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY` | Réponses par modèles |
| E-mails du service (confirmation, mot de passe oublié) | `BREVO_API_KEY` + `EMAIL_FROM`, ou `GMAIL_USER` + `GMAIL_APP_PASSWORD`, ou `RESEND_API_KEY` | Liens affichés dans le terminal (local) |
| Telegram / Discord en un clic | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` / `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_BOT_TOKEN` | Webhooks et ntfy restent disponibles |
| Tâches planifiées | `CRON_SECRET` | Lancées par `npm run demarrer` en local |
| Paiement (plus tard) | `PAID_PLANS_ENABLED`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Lancement gratuit |

## Documentation

- [DEVELOPPEMENT.md](DEVELOPPEMENT.md) : où modifier l'interface et le fonctionnement, sécurité, tests.
- [docs/MISE-EN-PRODUCTION.md](docs/MISE-EN-PRODUCTION.md) : mise en ligne pas à pas (base, hébergement, Google, IA, Telegram, Discord, Android, pages légales).
- [docs/LIAISON-GOOGLE.md](docs/LIAISON-GOOGLE.md) : liaison Google en un clic, autorisations et vérification Google.
- [docs/IDENTIFICATION-APPELS.md](docs/IDENTIFICATION-APPELS.md) : application Android d'identification des appels.
- [docs/AGENTS-PAPERCLIP.md](docs/AGENTS-PAPERCLIP.md) : l'équipe d'agents (Décisionnaire, technique, recette, sécurité, produit, croissance) qui fait évoluer Aumatly dans Paperclip.
- [docs/FONCTION-DEVIS.md](docs/FONCTION-DEVIS.md) et [docs/EXPERIENCE-CLIENT.md](docs/EXPERIENCE-CLIENT.md) : cahiers des charges d'origine.

## Structure

```
app/(marketing)       site public : accueil, tarifs, pages légales
app/(auth)            connexion, inscription, mot de passe, actions de compte et d'équipe
app/(app)/dashboard   espace du prestataire (accueil, demandes, activité, connexions…)
app/api               auth (Better Auth), google, appels (téléphone), devis, cron, inbound, stripe
lib/auth              Better Auth : fournisseurs, sessions, création de l'espace
lib/google            OAuth, appels aux API Google, relève Gmail, synchronisation, révocation
lib/leads             lecture des e-mails, import/export CSV, demandes, brouillons, relances
lib/quotes            catalogue, modèle Word, calcul des montants, génération des devis
lib/calls             appairage du téléphone, annuaire, fiche « Voir plus », appels en direct
lib/ai                fournisseurs d'IA, rédaction, rapports
lib/connector         notifications (Telegram, Discord, webhooks…)
android/              application Android (Kotlin) et tests sur émulateur
lib/db                schéma Drizzle, migrations (avec garde-fou), données de démonstration
lib/agents            signaux produit et accès de l'équipe d'agents (API /api/agents)
lib/http              adresse publique, adresses autorisées pour se connecter
paperclip/aumatly     l'équipe d'agents au format agentcompanies/v1 (import : npm run agents:paperclip)
```

## Base et licence

Construit à partir de [nextjs/saas-starter](https://github.com/nextjs/saas-starter) (licence MIT) : Next.js, Postgres + Drizzle, shadcn/ui. Garder le fichier `LICENSE` dans le dépôt. Le nom et les textes de marque sont dans `lib/config.ts`, les forfaits dans `lib/plans.ts`.
