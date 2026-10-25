# Expérience du prestataire

> **État : fait.** Logos des services, accueil guidé en 3 étapes, menu réduit (4 entrées + « Plus »), connexions en un clic, états vides avec une action, listes paginées avec recherche et filtres, mise en page vérifiée sur ordinateur et téléphone, aucun reste « Next.js » dans les textes visibles (test automatique `tests/marque.test.ts`).

## Retour d'origine (19 oct. 2026)

Retour du fondateur après usage réel (19 oct. 2026) : « l'expérience client est catastrophique ». Le produit doit se comprendre seul, comme un vrai outil, sans mode d'emploi.

## Constats
1. Aucun logo de marque : les connexions Google (Agenda, Sheets, Docs, Gmail), Discord, Telegram, ntfy sont des cartes de texte. Le prestataire ne reconnaît rien d'un coup d'œil.
2. Restes de la base technique : pastille Next.js du mode développement (désactivée dans `next.config.ts`), textes ou icônes par défaut à chercher partout (titre d'onglet, favicon, pages d'erreur, e-mails, `README`).
3. Arrivée « dans le vide » : après l'inscription ou « Essayer sans compte », la personne voit un tableau de bord avec 11 pages au menu et ne sait pas par où commencer.
4. Pages vides sèches : « Aucun événement », « Aucun message pour l'instant », sans dire quoi faire ensuite.

## Principe directeur
Une seule action évidente par écran. Si le tableau est vide, l'écran montre un seul gros bouton qui explique et propose la suite. Pas de page à droite et à gauche : l'utilisateur comprend instinctivement.

## Règles ajoutées par le fondateur (19 oct. 2026, 15 h 51)
- **Confiance avant tout.** Le prestataire comme le couple doivent sentir un outil sérieux : textes sobres et précis, aucune promesse floue, aucune action surprise, toujours savoir ce qui va se passer avant de cliquer, confirmation claire après.
- **Simplifier au maximum, ne jamais agresser.** Interdit : étaler toutes les connexions en même temps (« connecte-toi à ça, à ça, à ça… »). À la place, une seule ligne « Connexions » avec un bouton « Ajouter » ; il ouvre un petit sélecteur (liste qui défile avec logos et recherche) où le prestataire choisit ce dont il a besoin. Seules les connexions déjà actives s'affichent sur la page, en une ligne chacune.
- **Même principe partout** : l'essentiel visible, le reste derrière « Voir plus » ou dans un sélecteur. Pas de mur d'options, pas de longue page de réglages.
- **Pensé pour la masse.** Des milliers de prestataires et de demandes arriveront vite : listes paginées (25 par page), recherche et filtres simples (statut, date), lignes compactes avec une info principale, compteurs plutôt que listes complètes, index sur les colonnes filtrées (`teamId`, statut, date), pages qui restent rapides avec 10 000 lignes. Test de charge avec une base remplie de données fictives.

## À faire (dans cet ordre)
1. **Logos des connexions.** Dans `lib/connector/catalog.ts` et `destinations-panel.tsx`, afficher le vrai logo de chaque service (Gmail, Google Agenda, Google Sheets, Google Docs, Discord, Telegram, WhatsApp, ntfy). Utiliser des SVG intégrés au code (paquet `simple-icons`, licence CC0, ou SVG officiels) dans un composant `BrandIcon`. Les logos ne servent qu'à désigner l'intégration (mention « Marques citées à titre d'information » dans les mentions légales). Ajouter le logo d'Aumatly (`components/brand.tsx`) partout : connexion, inscription, menu, e-mails, page d'erreur, onglet.
2. **Nettoyage de marque.** Rechercher tout reste de « Next.js », « Vercel », « starter », « shadcn », « acme », « Dashboard » anglais, textes par défaut. Titre d'onglet = nom de la page + Aumatly. Pages 404 et erreur dans la charte.
3. **Connexions en sélecteur** (voir règle ci-dessus) : refaire `destinations-panel.tsx` et la page Automatisations en conséquence.
3 bis. **Menu réduit.** Quatre entrées au départ : Accueil (à faire aujourd'hui), Demandes, Modèles et tarifs, Réglages. Tout le reste (rapports, activité, équipe, abonnement, automatisations avancées) sous « Réglages » ou affiché plus tard (révélation progressive).
4. **Premier lancement guidé.** Écran de bienvenue en 3 étapes plein écran, une question par écran, un seul bouton « Continuer » : (a) votre métier et vos offres, (b) comment recevoir vos demandes, (c) une demande d'exemple déjà remplie pour voir la réponse de l'IA. Barre de progression visible, étape sautable.
5. **Pages vides utiles.** Pour chaque page : une phrase simple, une illustration légère, un bouton principal. Ex. Demandes vides : « Collez un e-mail de Mariages.net pour voir la magie. » avec bouton « Coller un e-mail ».
6. **Aide en ligne.** Petites bulles « ? » sur les champs difficiles (clé d'application, webhook), lien « Comment faire ? » ouvrant les étapes déjà écrites dans `catalog.ts`.
7. **Vérification.** Parcours complet testé en vrai navigateur à la taille ordinateur ET téléphone, avec captures. Un test automatique qui échoue si « Next.js » ou « Vercel » apparaît dans un texte visible.

## Critère de réussite
Une personne qui n'a jamais vu l'outil réussit à traiter sa première demande en moins de 3 minutes, sans lire de documentation et sans poser de question.

## Plus tard, tout à la fin (décision du fondateur : ne pas y toucher maintenant)
Paiements via Stripe, par exemple acompte payé par le couple ou règlement d'une prestation. Garde-fou à prévoir quand on y viendra : l'IA prépare, mais AUCUN paiement ni virement ne part sans validation explicite d'un humain, avec montant et destinataire affichés.
