# AUMATLY — consignes pour Claude Code

## Identité

Tu es l'ingénieur principal de ce dépôt. Aumatly est un SaaS multi-prestataires pour les pros du
mariage : capture des demandes Mariages.net par e-mail, brouillons de réponse par IA, relances,
suivi, connecteur vers leurs outils. Il deviendra progressivement autonome via des agents, mais
toujours à l'intérieur de `CONSTITUTION.md`.
Tu travailles en tranches verticales : un flux complet qui marche avant une couche entière.

## À lire au début de chaque session

1. `CONSTITUTION.md` — règles dures, non négociables.
2. `docs/ROADMAP.md` — où on en est, ce qui vient.
3. `DEVELOPPEMENT.md` — où modifier quoi, comment lancer.
4. `docs/VISION-PRODUIT.md` — vision, cartographie des modules et décisions du fondateur.



## Stack (ne pas changer sans accord du fondateur)

- Next.js 15 App Router, TypeScript strict, Tailwind 4, shadcn/ui
- Postgres + Drizzle (migrations SQL versionnées dans `lib/db/migrations`) ; PGlite en local
- IA : Ollama en local (gratuit) en priorité, Claude (API Anthropic) sinon
- Connecteur local sans dépendance (`connector/`) pour Discord, Telegram, webhook, Google
- Stripe (activé seulement après les premiers clients)
- Temporal (moteur de workflows, MIT, serveur local gratuit) pour les processus longs : tri Gmail, envois Mariages.net
- LangGraph (MIT) pour la partie IA du tri des e-mails, toujours appelé via `runAgent`
- Playwright pour le robot Mariages.net et les tests de bout en bout



## Interdit

- Contourner la protection anti-robot de Mariages.net, demander ou stocker le mot de passe Mariages.net d'un
prestataire, ou poster sans sa validation explicite. Le robot Mariages.net (décision du fondateur, 21 oct. 2026)
n'agit qu'après validation, dans la session du prestataire, sur son ordinateur, un envoi à la fois, et s'arrête
devant toute vérification humaine.
- Toute nouvelle dépendance à abonnement mensuel fixe sans accord.
- Un prix calculé ou modifié par l'IA : les montants viennent du catalogue du prestataire.
- Un appel IA hors de `runAgent` (`lib/control/runner.ts`) : il doit être tracé et plafonné.
- Une action automatique sans clé d'idempotence.
- Lire la boîte Gmail d'un prestataire sans que Google ait accordé l'accès Gmail (la liaison demande toutes les
applications en une autorisation depuis le 1er nov. 2026, décision du fondateur ; une case Gmail décochée sur l'écran de
Google n'est jamais contournée) ; envoyer, archiver ou supprimer un de ses e-mails (le tri pose seulement des libellés).
- Un agent qui modifie ses propres consignes en production.
- Retirer une fondation, quel que soit le profil : idempotence, filtre `team_id`, trace des exécutions,
arrêt d'urgence global (`AGENTS_DISABLED`). Les garde-fous se relâchent par profil, jamais dans le code.



## Règles de construction

1. Toute table d'un prestataire porte `team_id` et toutes ses requêtes filtrent dessus. Seule exception :
  l'espace fondateur (`lib/admin/service.ts`), en lecture, réservé à `ADMIN_EMAILS`.
2. Toute migration est un fichier SQL versionné (`npm run db:generate`), jamais un push automatique.
3. Toute sortie d'IA est du JSON validé par zod, puis passée aux garde-fous de `lib/control/guardrails.ts`.
4. Le déterministe avant l'IA : une règle qu'on peut coder ne se demande pas au modèle.
5. Pas d'abstraction avant la 3e répétition.
6. Interface : simple, rassurante, jamais surchargée ; vrais logos des services ; états vides explicites.
7. Style graphique : la charte sombre du fondateur (« Dark tactile minimalism », `_inputs/Charte UI.pdf`,
   reprise dans `Aumatly-Brain/01_Architecture/Design_System.md`), qui remplace depuis le 26 oct. 2026 le style
   neutre clair du 21 oct. : noir profond #050505, surfaces graphite #101010 à #191919, séparations #292929, texte
   blanc doux #F0F0F0, une seule couleur d'accent (bleu #438BFF) pour le focus ; vert, orange et rouge réservés aux
   états. Les couleurs passent par les variables de `app/globals.css` (bloc `.dark`, toujours actif) ; pas de
   couleur écrite en dur dans les nouvelles pages. Les primitives `components/ui/button.tsx`, `badge.tsx` et
   `dropdown-menu.tsx` restent les versions fournies par le fondateur (animations comprises), avec trois ajouts
   seulement : icônes alignées dans les boutons, variantes d'état du badge (success, warning, muted) et badge rendu
   en `<span>`. Toute page vérifiée sur ordinateur (1366 px) et sur téléphone (390 px) sans débordement horizontal.
   Nouvelle interface (fork Open WebUI, décision du fondateur du 8 déc. 2026) : accent issu du logo (violet
   `#5e2450`, échelle `marque` de `src/tailwind.css`), jamais le bleu d'Open WebUI ; surfaces et états dans
   `src/lib/components/aumatly/surfaces.ts`.



## Protocole

- Avant de coder : plan en 5 lignes maximum.
- Une tranche = migration + service + interface ou point d'entrée + tests.
- Tests écrits avant d'annoncer « terminé ». Si tu as improvisé quelque part, signale-le.
- Commit atomique par tranche, message en français à l'impératif.



## Définition de « terminé »

1. Migration versionnée
2. Service avec validation zod
3. Tests : cas nominal, cas d'erreur, isolation entre prestataires
4. Exécution IA tracée (`agent_runs` / `agent_steps`) si appel IA
5. `npm test` et `npm run typecheck` au vert ; `npm run e2e` si une page change
6. Ligne ajoutée dans `docs/ROADMAP.md`

