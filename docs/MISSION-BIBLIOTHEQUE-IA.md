# Mission « bibliothèque documentaire, visualisations et IA agentique » (12 déc. 2026)

Demande du fondateur du 12 décembre 2026 : une Bibliothèque (documents, contrats, devis, factures, tableaux, imports,
productions de l'IA), une vue « œil » par document, une IA qui agit par des outils métier, des fournisseurs d'IA
préconfigurés, des statistiques dans chaque espace et l'identité visuelle d'Open WebUI partout. Méthode imposée : audit
et recherche open source d'abord, présentés avant tout développement, puis intégration progressive.

Document de la phase 1 (audit, 52 dépôts vérifiés, plan, décisions) : artefact « Aumatly — phase 1 : audit et projets
open source », https://claude.ai/artifact/7yP5JSP9fic3Tzq8k4rZj1.

## Ce que la phase 1 a établi

- Presque tout existe déjà : Vega-Lite, Vega, Chart.js, Svelte Flow, pdf.js, docx-preview, Fuse.js et Univer dans le
  fork ; LangGraph, `runAgent`, les fournisseurs (`lib/ai`), `drive_items` (texte, résumé, étiquettes) et `drive_links`
  (wikilien, dossier parent, lien proposé par l'IA) dans le SaaS ; unaccent et pg_trgm dans PGlite 0.5 et Postgres.
- Deux ajouts seulement, **à approuver par le fondateur** : le SDK MCP TypeScript (phase 5, serveur MCP des outils
  métier, branché nativement par Open WebUI depuis 0.6.31) et Docling (docling-serve, MIT) en service facultatif pour
  lire les PDF importés (phase 4). pgvector plus tard, quand le volume le justifiera.
- Écartés : Meilisearch, Apache Tika, Unstructured (doublons), ECharts et LayerChart (doublons de Vega-Lite), AG Grid,
  Handsontable, Jspreadsheet (fonctions utiles payantes ou licence), CopilotKit (React), Vercel AI SDK et OpenAI Agents
  (doublons de LangGraph), mcpo (Open WebUI parle MCP), Logseq, SiYuan, Trilium (AGPL : inspiration seulement).
- Univer : import et export xlsx, graphiques, tableaux croisés et impression relèvent d'Univer Pro (licence
  commerciale) : Aumatly ne les utilise pas ; exports xlsx et csv côté SaaS avec SheetJS 0.20.3. Le fork embarque
  SheetJS 0.18.5 (CVE-2023-30533, CVE-2024-22363) : lecture et export Excel à faire côté SaaS.
- Abonnements d'IA : Anthropic interdit à une application tierce la connexion Claude.ai ou le passage par les
  abonnements Free, Pro et Max ; OpenAI ouvre « Sign in with ChatGPT » aux outils admis ; Google n'offre pas d'API par
  l'abonnement. Plan : modèle local (Ollama) par défaut, OpenRouter en un clic (OAuth PKCE officiel, adresse de retour
  `localhost` acceptée), clés API gardées côté serveur ; jamais de mot de passe demandé.
- Les outils métier (chercher, ouvrir, lire_document, comparer_devis, analyser_contrat, statistiques, proposer_action)
  vivent dans le SaaS, typés zod et filtrés par `team_id`, appelés par le panneau de l'assistant (LangGraph, `runAgent`)
  et publiés en serveur MCP. Une action sensible (envoi, modification de contrat, suppression, argent) n'est qu'une
  proposition, confirmée par un bouton dans Aumatly avec clé d'idempotence : les outils MCP d'Open WebUI ne peuvent pas
  poser de question à l'utilisateur.

## Décisions du fondateur (13 déc. 2026)

1. **Outils de l'assistant** : les outils métier d'Aumatly sont branchés sur l'assistant comme **serveur d'outils
   OpenAPI**, sans aucune dépendance (Open WebUI sait déjà appeler de tels outils). Pas de SDK MCP pour l'instant : il
   ne servirait qu'à ouvrir ces outils à d'autres assistants.
2. **Docling** : pas maintenant. La vue « œil » continue de dire que les montants des fichiers importés ne sont pas lus.
3. **Factures** : afficher les factures importées, puis brancher l'outil agréé du prestataire ; pas de facturation
   maison (réception électronique obligatoire depuis le 1er sept. 2026, émission au 1er sept. 2027 pour les PME, TPE
   et micro-entreprises).
4. **Connexion IA** : l'assistant propose d'emblée deux voies, **se connecter au modèle de l'utilisateur** (son compte
   ou sa clé, jamais un mot de passe) ou **installer un modèle en local** ; pas de fournisseur imposé par défaut.

Reste ouvert : la licence d'Open WebUI (licence entreprise ou accord écrit) avant 50 utilisateurs finaux sur 30 jours
glissants.

## Phases

| Phase | Contenu | Dépendance nouvelle | État |
| --- | --- | --- | --- |
| 1 | Audit et recherche open source | — | Livrée le 12 déc. (document ci-dessus) |
| 2 | Panneau IA à droite, page courante marquée dans la barre latérale, Contrats et Accueil au style de l'écran Analyses | Aucune | Livrée le 12 déc. |
| 3 | Bibliothèque : index, recherche plein texte, filtres, vue d'ensemble, relations | Aucune | Index, recherche, filtres et vue d'ensemble livrés le 12 déc. ; relations (client, dossier, rétroliens, carte de l'élément) livrées le 13 déc. ; pas de graphe global, illisible au-delà de quelques dizaines d'éléments |
| 4 | Vue « œil » par nature de document, statistiques dans chaque espace, graphiques des tableurs | Aucune (Docling écarté pour l'instant) | Livrée le 12 déc. : vue « œil » des devis, contrats, fichiers Drive et rapports ; chiffres de chaque espace (Demandes, Devis et contrats, Clients, Tâches) ; graphique de l'onglet affiché d'un tableur (bouton « Graphique ») |
| 5 | Outils métier, panneau contextuel, actions confirmées, fournisseurs, serveur MCP | Aucune (serveur d'outils OpenAPI ; pas de SDK MCP) | Livrés le 13 déc. : outils métier en lecture (chercher, ouvrir, relations, comparer des devis, chiffres d'un espace) ; connexion de l'assistant au modèle de la personne (OpenRouter en un clic, clés OpenAI, Anthropic, Gemini, Mistral, service compatible) ou à un modèle local (Ollama détecté, modèle conseillé téléchargé), par une passerelle sous runAgent. À suivre : lecture d'un document entier et pages d'Aumatly (navigation), puis actions confirmées dans Aumatly |
| 6 | Vérification d'ensemble, GitHub, installation | — | À chaque livraison |
