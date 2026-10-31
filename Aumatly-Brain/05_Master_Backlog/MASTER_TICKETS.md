# MASTER TICKETS — Aumatly V3 (Grand Livre d'Ingénierie)

Structure Obsidian : `Aumatly-Brain/05_Master_Backlog/`. Chaque ticket : `[ID] [Fichiers cibles] [Diagnostic] [Spécification technique] [Test de validation]`.

---

## ÉPIC 1 — ARCHITECTURE, RUNTIME & STABILITÉ DU PROCESSUS (SYS)

- [x] ### [SYS-001] — scripts/dev-clean.ps1 & package.json
- Diagnostic : Collision permanente des ports 3000 et 3001 sous Windows due à des processus Node zombies non libérés.
- Spécification : Script PowerShell de pré-démarrage inspectant les PID occupant les ports 3000, 3001 et 7233 via `netstat -ano`, exécutant `Stop-Process -Force -Id`, lié à `"predev": "powershell -ExecutionPolicy Bypass -File ./scripts/dev-clean.ps1"`.
- Validation : `npm run dev` démarre systématiquement sur http://localhost:3000.

- [x] ### [SYS-002] — app/(app)/dashboard/error.tsx & app/global-error.tsx
- Diagnostic : Le crash 500 (Référence 357630161) détruit l'application entière et affiche l'écran d'erreur par défaut Next.js.
- Spécification : Error Boundary client stylisé Dark Tactile (surface L2, bordure `--tactile-sep`, icône warning ambrée, bouton TactileButton « Réessayer » invoquant `reset()`, détails masqués derrière accordéon technique).
- Validation : Lever intentionnellement une exception dans `page.tsx` ; la sidebar reste active et la zone principale affiche l'état d'erreur tactile sans écran noir.

- [x] ### [SYS-003] — app/(app)/dashboard/loading.tsx
- Diagnostic : Écran noir figé pendant les requêtes asynchrones Drizzle au chargement de l'accueil.
- Spécification : Skeleton Loader tactile respectant l'anatomie du cockpit v3 : 4 faux dossiers avec reflets pulsés (`animate-pulse`), 4 cartes KPIs grisées, 6 colonnes kanban en filigrane.
- Validation : Simuler un délai de 2 000 ms sur la DB ; les skeletons s'affichent immédiatement sans saut de layout (CLS = 0).

- [x] ### [SYS-004] — lib/workers/background-daemon.ts
- Diagnostic : Le système dépend de la commande manuelle `npm run demarrer` pour relever les e-mails (Next.js ne maintient pas de tâche de fond).
- Spécification : Worker autonome instancié via `instrumentation.ts` (`register()`) ou processus enfant Node détaché au boot, heartbeat toutes les 60 s et reprise sur erreur.
- Validation : Démarrer l'application ; le statut dans `/dashboard/connexions` passe au vert « Connecteur actif » sans terminal secondaire.

- [x] ### [SYS-005] — package.json, prisma/ & lib/db/
- Diagnostic : Coexistence parasitaire de résidus Prisma et de Drizzle ORM générant des collisions de types Zod.
- Spécification : Désinstaller `@prisma/client` et `prisma`, purger `prisma/`, remplacer les validateurs Zod obsolètes par `drizzle-zod` natif dans `lib/db/schema.ts`.
- Validation : Recherche globale de la chaîne `prisma` renvoie 0 résultat ; `npx tsc --noEmit` passe.

- [x] ### [SYS-006] — lib/db/index.ts
- Diagnostic : Verrouillage concurrentiel `SQLITE_BUSY` lors d'écritures simultanées du tri mail et de l'utilisateur.
- Spécification : Client `better-sqlite3` avec `PRAGMA journal_mode = WAL;`, `PRAGMA synchronous = NORMAL;`, `PRAGMA foreign_keys = ON;` et `busyTimeout` de 5 000 ms.
- Validation : Stress test de 50 écritures concurrentes sans erreur de verrou.

- [ ] ### [SYS-007] — lib/logger.ts
- Diagnostic : `console.log` sauvage rendant le débogage post-mortem impossible en production.
- Spécification : Logger structuré sur flux rotatif (`logs/app.log`, rotation 10 Mo, conservation 5 fichiers), masquant automatiquement les adresses e-mail (anonymisation partielle) et les jetons OAuth.
- Validation : Déclencher une action ; une ligne JSON valide contenant `timestamp`, `level`, `context`, `message` est ajoutée au fichier de log.

---

## ÉPIC 2 — SCHÉMA DE DONNÉES & MIGRATIONS DRIZZLE (DATA)

- [ ] ### [DATA-001] — lib/db/schema.ts — Table leads
- Diagnostic : Typage lâche des statuts et colonnes incomplètes pour les mariages.
- Spécification : Énumération stricte `lead_status` (NOUVEAU, REPONDU, RDV_PLANIFIE, DEVIS_ENVOYE, SIGNE, PERDU), champs `partner1Name`, `partner2Name`, `eventDate` (timestamp), `eventLocation`, `estimatedBudget` (integer cents), `guestCount`, `source` (MARIAGES_NET, ZANKYOU, DIRECT_FORM, EMAIL).
- Validation : Migration Drizzle générée et appliquée sans perte de données.

- [ ] ### [DATA-002] — lib/db/schema.ts — Table quotes (Devis)
- Diagnostic : Impossibilité de relier un devis officiel et ses lignes de prix au prospect.
- Spécification : Table `quotes` avec `id`, `leadId` (FK), `referenceNumber` (format `DEV-YYYY-XXX`), `status` (DRAFT, SENT, VIEWED, ACCEPTED, REJECTED), `items` (JSONB typé description/quantité/prix unitaire HT), `vatRate` (défaut 2000 pour 20.00%), `totalHtCents`, `totalTtcCents`, `pdfUrl`, `sentAt`, `validUntil`.
- Validation : Créer un devis de test via Drizzle et vérifier l'intégrité référentielle en cas de suppression d'un lead.

- [ ] ### [DATA-003] — lib/db/schema.ts — Table contracts
- Diagnostic : Absence de structure pour le suivi des contrats et acomptes.
- Spécification : Table `contracts` avec `id`, `quoteId` (FK), `leadId` (FK), `signedAt`, `depositAmountCents` (30% automatique), `depositPaidAt`, `balanceAmountCents`, `balanceDueDate` (calculé à J-15 de l'événement), `driveFolderUrl`.
- Validation : Requête de test extrayant le montant restant dû pour l'ensemble des contrats de la saison.

- [ ] ### [DATA-004] — lib/db/schema.ts — Table email_threads & emails
- Diagnostic : Écrasement des e-mails sans historique de conversation.
- Spécification : Relation 1-N : `email_thread` (regroupant `gmailThreadId`, `subject`, `leadId`) possède plusieurs `emails` (`gmailMessageId`, `direction` IN/OUT, `sender`, `recipient`, `bodyText`, `bodyHtml`, `rawSnippet`, `classificationCategory`, `sentAt`).
- Validation : Deux messages avec le même `threadId` sont rattachés au même fil.

- [ ] ### [DATA-005] — lib/db/schema.ts — Table ai_audit_logs
- Diagnostic : Boîte noire totale sur ce que fait l'IA en arrière-plan.
- Spécification : Table `ai_audit_logs` consignant `id`, `actionType` (CLASSIFICATION, DRAFT_GENERATION, CONFLICT_DETECTION), `modelUsed`, `inputTokens`, `outputTokens`, `promptSnapshot`, `outputContent`, `confidenceScore`, `createdAt`.
- Validation : Toute analyse d'e-mail insère un enregistrement consultable dans la page Activité IA.

- [ ] ### [DATA-006] — scripts/seed-production.ts
- Diagnostic : Présence de données de test grotesques (« Camille & Alex », fausses alertes Supabase).
- Spécification : Script de seed déterministe avec 5 vrais dossiers couples cohérents (noms réels, dates réparties sur la saison 2026/2027, montants réalistes entre 1 500 € et 3 800 €) et isolation par tenant.
- Validation : Lancement sur base vierge repeuple un environnement de démonstration crédible sans texte corrompu.



---

## ÉPIC 3 — GOOGLE OAUTH, SÉCURITÉ & CONNEXIONS (AUTH)

- [ ] ### [AUTH-001] — app/api/google/sign-in/route.ts
- Diagnostic : Demandes de permissions Google morcelées provoquant des blocages d'accès Drive.
- Spécification : Fusionner dans l'URL OAuth les scopes stricts `https://mail.google.com/`, `https://www.googleapis.com/auth/drive.file`, `https://www.googleapis.com/auth/calendar.events`, `openid`, `email`, `profile` avec `access_type=offline`, `prompt=consent`, `include_granted_scopes=true`.
- Validation : L'écran de consentement Google affiche l'intégralité des autorisations en une seule fois.

- [ ] ### [AUTH-002] — lib/crypto/vault.ts
- Diagnostic : Les jetons de rafraîchissement sont stockés en clair dans la base de données.
- Spécification : Module de chiffrement AES-256-GCM utilisant une clé maîtresse issue de `process.env.ENCRYPTION_SECRET` (32 octets). Tout token écrit en base est sous la forme `iv:authTag:encryptedData`.
- Validation : Inspection directe du fichier SQLite ; aucune chaîne débutant par `ya29.` ou `1//` n'apparaît en clair.

- [ ] ### [AUTH-003] — lib/google/tokens.ts
- Diagnostic : Erreur 401 après 60 minutes d'inactivité du dashboard.
- Spécification : Wrapper d'accès `getValidGoogleToken(teamId)` qui vérifie l'expiration du token d'accès (`expiresAt`). Si `Date.now() > expiresAt - 300000` (marge 5 min), exécuter le refresh OAuth2 avant de renvoyer le token.
- Validation : Forcer un `expiresAt` périmé en base ; l'appel à une ressource Drive s'exécute avec succès après rafraîchissement transparent.

- [ ] ### [AUTH-004] — app/api/google/callback/route.ts
- Diagnostic : Reconnexion en boucle due à l'erreur `invalid_grant` non interceptée.
- Spécification : Intercepter l'exception Google `invalid_grant` : purger les tokens corrompus en base, marquer la connexion comme `DISCONNECTED` et rediriger l'utilisateur vers `/dashboard/connexions?error=reauth_required`.
- Validation : Simuler un refresh token révoqué ; l'application affiche un badge ambré invitant à reconnecter sans jamais crasher.

- [ ] ### [AUTH-005] — lib/google/rate-limiter.ts
- Diagnostic : Rejet par Google (HTTP 429) lors de scans d'inbox massifs.
- Spécification : Limitateur de débit à jetons (Token Bucket) limitant les requêtes sortantes à 15 requêtes/seconde par compte Google, avec file d'attente FIFO.
- Validation : Lancer 100 requêtes asynchrones simultanées ; aucune erreur 429 n'est levée, le trafic est étalé régulièrement.

- [ ] ### [AUTH-006] — app/api/google/disconnect/route.ts
- Diagnostic : La déconnexion locale laisse le droit d'accès actif côté Google.
- Spécification : Émettre une requête POST vers `https://oauth2.googleapis.com/revoke?token=${token}` avant d'effacer les identifiants locaux.

---

## ÉPIC 4 — MOTEUR DE TRI & EXTRACTION SÉMANTIQUE (MAIL)

- [x] ### [MAIL-001] — lib/mailbox/blacklist.ts
- Diagnostic : Faux positifs absurdes (alertes Supabase, GitHub, Vercel classées en demandes de mariage).
- Spécification : Filtre déterministe absolu rejetant en catégorie `SYSTEM` tout e-mail dont le domaine expéditeur ou l'en-tête `List-ID` contient : `supabase.io`, `github.com`, `vercel.com`, `stripe.com`, `google.com`, `linkedin.com`, `facebookmail.com`, `notion.so`, `accounts.google.com`.
- Validation : Re-tester les e-mails de la Capture 3 ; Supabase est classé en ADMINISTRATIF avec un score de confiance de 1.0.

- [ ] ### [MAIL-002] — lib/mailbox/platforms/mariages-net.ts
- Diagnostic : Échec du parsing des formats types d'e-mails d'intermédiaires.
- Spécification : Parser dédié pour les e-mails émanant de mariages.net extrayant par sélecteurs regex et DOM : date du mariage indiquée dans le cartouche, prénom/nom des fiancés, téléphone du prospect, lien direct vers la fiche de contact.
- Validation : Injecter un e-mail réel type Mariages.net ; les champs du prospect sont extraits sans perte.

- [ ] ### [MAIL-003] — lib/mailbox/platforms/zankyou.ts
- Diagnostic : Les leads Zankyou sont relégués dans les spams.
- Spécification : Parser dédié pour les notifications Zankyou avec extraction des informations de contact et de date.
- Validation : Vérifier que l'entité extraite porte la source `ZANKYOU`.

- [ ] ### [MAIL-004] — lib/mailbox/ner-extractor.ts
- Diagnostic : Les e-mails de demandes directes sont envoyés dans « Publicités » faute de détection sémantique.
- Spécification : Analyseur sémantique local (Ollama Qwen) forcé par un schéma de réponse JSON strict (`isWeddingInquiry`, `confidence`, `partner1`, `partner2`, `eventDate`, `venue`, `guestCount`, `keyNeeds`).
- Validation : Sur un corpus de test de 20 e-mails réels (10 demandes, 5 spams, 5 administratifs), le taux de précision dépasse 95 %.

- [ ] ### [MAIL-005] — lib/mailbox/cleaner.ts
- Diagnostic : Le prompt IA est pollué par les pavés de mentions légales RGPD et l'historique des transferts.
- Spécification : Supprimer les blocs `On ... wrote:`, `Le ... a écrit :`, les signatures d'entreprises et les chaînes de décharge de responsabilité via séparateurs normalisés (`-- \n`, `Envoyé de mon iPhone`).
- Validation : Mesurer la réduction de tokens : un e-mail avec citation passe de 1 800 tokens à moins de 250 tokens utiles.

- [ ] ### [MAIL-006] — lib/mailbox/history-sync.ts
- Diagnostic : Re-scan complet de la boîte à chaque session provoquant lenteurs et blocages.
- Spécification : Enregistrer le dernier `historyId` Google validé en base. Utiliser l'endpoint `users.history.list` pour ne rapatrier que les deltas de messages ajoutés.
- Validation : Déposer un nouvel e-mail dans la boîte de test ; il est détecté et traité en moins de 3 secondes sans relire les 103 e-mails anciens.

- [ ] ### [MAIL-007] — lib/mailbox/deduplication.ts
- Diagnostic : Risque de doublons de réponses automatiques lors de reprises après panne.
- Spécification : Table de hachage `processed_messages` persistant le `Message-ID` SMTP normalisé. Tout message déjà consigné est ignoré sans déclencher d'action IA.
- Validation : Relancer deux fois le script de synchronisation sur le même lot d'e-mails ; aucune nouvelle ligne n'est créée en base.


---

## ÉPIC 5 — COPILOTE IA, CATALOGUE & WORKFLOWS DE RÉPONSE (IA)

- [ ] ### [IA-001] — lib/ai/context-builder.ts
- Diagnostic : Le brouillon IA utilise un texte générique sans aucune conscience du catalogue ni des prix réels.
- Spécification : Construire le contexte dynamique injecté à l'IA : biographie/style du photographe ; liste des formules tarifaires pertinentes extraites de `pricing_items` ; état du calendrier pour la date demandée (Libre / Option posée / Déjà réservé) ; extraction des besoins précis des mariés.
- Validation : Le brouillon généré cite explicitement le nom du lieu demandé et le forfait correspondant à leur budget estimé.

- [ ] ### [IA-002] — lib/ai/calendar-guard.ts
- Diagnostic : L'IA promet sa disponibilité sans vérifier l'agenda.
- Spécification : Vérificateur de disponibilité bloquant : si la date demandée a déjà un lead au statut `SIGNE` ou un événement bloqué dans Google Calendar, forcer l'IA à utiliser le template d'indisponibilité bienveillant (proposant une autre date ou recommandant des confrères).
- Validation : Tester avec un e-mail demandant une date déjà verrouillée en base ; le brouillon produit refuse poliment la date et propose le dimanche suivant.

- [ ] ### [IA-003] — app/api/ai/draft-stream/route.ts
- Diagnostic : L'interface freeze pendant la génération locale du texte par Qwen.
- Spécification : Route API en Server-Sent Events (SSE) avec le package `ai` (Vercel AI SDK) streamant les tokens du LLM local vers le composant React en temps réel.
- Validation : L'utilisateur voit le texte s'écrire fluide dans le dialogue sans blocage de l'UI.

- [ ] ### [IA-004] — lib/ai/follow-up-engine.ts
- Diagnostic : Aucun suivi des devis envoyés sans réponse.
- Spécification : Job automatisé vérifiant quotidiennement les leads au statut `DEVIS_ENVOYE`. À J+3 et J+7 sans e-mail entrant détecté du couple, générer automatiquement un brouillon de relance personnalisé dans le widget « À faire maintenant ».
- Validation : Créer un lead de test avec un devis envoyé daté de 4 jours ; le dashboard affiche la tâche « Relancer Inès & Malik (J+3) ».

- [ ] ### [IA-005] — app/(app)/dashboard/profil/page.tsx — Voix & Style
- Diagnostic : Incapacité pour le photographe de régler le niveau de formalisme de ses e-mails.
- Spécification : Interface de paramétrage de persona : sélecteur de tutoiement/vouvoiement, longueur des e-mails (concis vs détaillé), bouton d'import de 3 e-mails passés servant d'exemples de référence (Few-shot learning).
- Validation : Enregistrer le réglage sur « Tutoiement chaleureux » ; les brouillons générés adoptent immédiatement le tutoiement et un ton enthousiaste.


---

## ÉPIC 6 — FIDÉLITÉ VISUELLE & MOTEUR TACTILE SKEUOMORPHIQUE (UI)

- [x] ### [UI-001] — components/ui/tactile-folder.tsx — Réécriture pure index.html
- Diagnostic : Les dossiers sur /dashboard et /dashboard/fichiers apparaissent comme de vulgaires rectangles plats ou du texte brut.
- Spécification : Implémenter le balisage strict sans dépendre de Tailwind : `<div className="folder" style={{ '--art': artGradient }}>` avec feuilles `back1`, `back2`, `sheet`, `cover` contenant `label`, `count`, `action`. Insérer les styles CSS exacts de `_inputs/index.html` dans `tactile-folder.module.css`.
- Validation : Les feuilles dépassent physiquement à -1° et +0.7°, avec l'ombre portée profonde `0 13px 16px rgba(0,0,0,.28)` et l'effet de brillance biseauté.

- [ ] ### [UI-002] — app/tokens.css — Les 12 Accents Chromatiques
- Diagnostic : Les dossiers sont monochromes et tristes au lieu d'intégrer les gradients de la charte.
- Spécification : Intégrer les 12 gradients multi-stops de la charte dans des tokens CSS dédiés (Bleu Nuit/Rose, Émeraude Stack, Améthyste/Nacre, etc.).
- Validation : Chaque type de dossier sur le dashboard possède sa propre identité de dégradé artistique identifiable en un coup d'œil.

- [ ] ### [UI-003] — app/globals.css — Fond Immersif & Micro-grille
- Diagnostic : Rupture de texture selon les pages (fond noir pur sans texture).
- Spécification : Fixer au niveau du `body` : `background-color: #050505;` et `background-image: radial-gradient(rgba(255,255,255,0.09) 0.7px, transparent 0.8px); background-size: 8px 8px;`.
- Validation : La micro-grille de points est continue et uniforme sur 100 % des pages du produit.

- [ ] ### [UI-004] — components/ui/tactile-card.tsx — Halos lumineux
- Diagnostic : Pavés carrés opaques affreux sous les cartes de statistiques.
- Spécification : Remplacer les styles de halo par `position: absolute; inset: -30%; z-index: 0; opacity: 0.13; filter: blur(35px); border-radius: 50%; pointer-events: none;`. Isoler le contenu avec `position: relative; z-index: 1;`.
- Validation : Les 4 KPIs du dashboard projettent une lueur diffuse douce sans aucune arête visible.

- [ ] ### [UI-005] — components/ui/tactile-dialog.tsx — Correction de la Modale
- Diagnostic : La modale s'ouvre transparente, désaxée et en collision avec les dossiers.
- Spécification : Monter le dialogue dans un portail Radix UI (`@radix-ui/react-dialog`) : overlay `fixed inset-0 z-50 bg-black/80 backdrop-blur-md`; content `fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-2xl bg-[#121214] border border-[#292929] rounded-2xl shadow-2xl p-6 text-white`. Opaque à 100 %.
- Validation : Ouvrir un dossier ; l'écran s'assombrit proprement, la modale est centrée au pixel près et se ferme avec la touche Échap.

- [ ] ### [UI-006] — components/ui/tactile-button.tsx — Micro-interactions
- Diagnostic : Boutons rigides sans sensation de retour haptique/physique.
- Spécification : Hover : `translateY(-1px)` avec transition `cubic-bezier(0.2, 0.8, 0.2, 1) 160ms`. Active (Clic) : `scale(0.985)` avec assombrissement de 5% de la surface. Focus visible : contour 2px cyan `#50E4F2` avec décalage de 3px (`outline-offset: 3px`).
- Validation : Cliquer sur un bouton procure une sensation immédiate de compression mécanique.


---

## ÉPIC 7 — PARCOURS UTILISATEUR & PAGES DU DASHBOARD (UX)

- [ ] ### [UX-001] — app/(app)/dashboard/page.tsx — Cockpit Opérationnel Réel
- Diagnostic : Écran de bienvenue vide ou chiffres codés en dur (« Camille, 18 400 € »).
- Spécification : Remplacer par des requêtes d'agrégation Drizzle réelles : salutation Heure de la journée + Prénom réel ; date du jour via `Intl.DateTimeFormat('fr-FR')` ; KPI 1 nombre de demandes au statut NOUVEAU ; KPI 2 temps de réponse moyen entre réception et premier message sortant ; KPI 3 taux de transformation (Signés / Total demandes de la saison) ; KPI 4 somme réelle des contrats signés en euros.
- Validation : Si la base est vierge, afficher 0 € et 0 demande avec invitation à synchroniser ; dès qu'un lead est importé, les chiffres se mettent à jour.

- [ ] ### [UX-002] — app/(app)/dashboard/demandes/page.tsx — Pipeline Kanban Interactif
- Diagnostic : Colonnes statiques sans possibilité d'avancement.
- Spécification : Tableau Kanban à 6 colonnes fluides avec `@hello-pangea/dnd` ou glisser-déposer HTML5 natif. Déplacer une carte d'une colonne à l'autre déclenche une Server Action mettant à jour le champ `status` dans Drizzle avec mise à jour optimiste immédiate.
- Validation : Glisser un couple de « Nouveau » vers « Répondu » ; la carte change de colonne instantanément et la persistance en base est vérifiée après rafraîchissement.

- [ ] ### [UX-003] — app/(app)/dashboard/couples/[id]/page.tsx — Fiche Couple Unique
- Diagnostic : Les informations des couples sont éclatées et inaccessibles.
- Spécification : Créer la fiche 360° du mariage : en-tête (noms des mariés, date, compte à rebours « J-120 », lieu, budget) ; colonne gauche timeline complète des échanges e-mails avec fil de discussion ; colonne droite espace devis (avec aperçu PDF), contrat signé, acompte et lien direct vers son dossier Google Drive.
- Validation : Cliquer sur n'importe quel lead dans le dashboard ouvre sa fiche centralisée sans erreur 404.

- [ ] ### [UX-004] — app/(app)/dashboard/emails/page.tsx — Tiroir de Lecture des E-mails
- Diagnostic : Les e-mails sont des lignes mortes non cliquables.
- Spécification : Rendre chaque ligne cliquable. Le clic ouvre un tiroir latéral tactile L3 (`TactileSheet`) : affichage complet du corps du message (texte brut nettoyé et vue HTML sécurisée sans scripts) ; sélecteur de catégorie modifiable en un clic ; bouton `[ Convertir en Demande de Mariage ]` si le tri l'avait manqué ; bouton `[ ✉️ Répondre ]` ouvrant l'éditeur de réponse.
- Validation : Cliquer sur l'e-mail d'un prospect permet de lire l'intégralité de sa demande et d'y répondre.

- [ ] ### [UX-005] — app/(app)/dashboard/agenda/page.tsx — Détection des Conflits de Dates
- Diagnostic : Calendrier figé avec de faux rendez-vous de démonstration.
- Spécification : Calendrier mensuel Drizzle + Google Calendar : les dates de mariages signés sont verrouillées en vert ; les demandes en cours sur la même date sont signalées par une pastille orange d'alerte ; clic sur un jour affiche la liste des demandes concurrentes sur ce samedi précis.
- Validation : Enregistrer deux couples pour le même samedi 20 juin ; l'agenda affiche une alerte rouge « Conflit critique : 2 demandes sur cette date ».

- [ ] ### [UX-006] — components/app/command-menu.tsx — Raccourci ⌘K Universel
- Diagnostic : Le bouton ⌘K Rechercher est une coquille vide inerte.
- Spécification : Implémenter une palette de commande globale avec `cmdk` : recherche instantanée par nom de couple, date de mariage, ville ou montant ; actions rapides (« Créer un devis », « Nouveau dossier », « Aller aux e-mails ») ; accessible via Cmd+K ou Ctrl+K.
- Validation : Taper Ctrl+K sur n'importe quel écran ouvre le panneau de recherche tactile instantanément.

- [ ] ### [UX-007] — components/app/onboarding-wizard.tsx — Parcours « Mise en place 1/5 »
- Diagnostic : La jauge 1/5 est une barre de progression statique non cliquable.
- Spécification : Transformer la pastille en checklist interactive d'onboarding : 1. Connecter votre compte Google (Gmail / Drive). 2. Définir votre premier forfait dans le catalogue des tarifs. 3. Choisir le ton de votre copilote IA (tutoiement / vouvoiement). 4. Importer vos premiers couples (via Excel ou boîte mail). 5. Envoyer votre premier e-mail de réponse assisté.
- Validation : Cliquer sur la jauge ouvre le guide ; chaque action accomplie coche dynamiquement l'étape et fait grimper la barre à 2/5, 3/5, etc.

- [ ] ### [UX-008] — components/app/sidebar.tsx — Navigation Responsive Mobile
- Diagnostic : Sur écran de smartphone ou tablette, la sidebar étouffe l'interface ou déborde.
- Spécification : Implémenter le comportement responsive de la charte (§12) : Desktop (≥ 1024px) sidebar fixe L1 en 5 groupes ; Mobile (< 1024px) sidebar masquée au profit d'une barre de navigation basse (Bottom Bar) avec les 5 icônes d'espaces clés et tiroir complet pour les sous-menus.
- Validation : Basculer en vue mobile 390px dans l'inspecteur ; aucune barre de défilement horizontale n'apparaît, la navigation basse est accessible au pouce.


---

## ÉPIC 8 — GESTION COMMERCIALE, DEVIS PDF & CONTRATS (BIZ)

- [ ] ### [BIZ-001] — app/(app)/dashboard/tarifs/page.tsx — Catalogue & Devis
- Diagnostic : Formulaire de tarifs brut avec bordures blanches agressives, déconnecté des devis.
- Spécification : Refonte de la gestion des tarifs : création de fiches prestations tactiles ; bouton `[ + Créer un devis ]` permettant de cocher les prestations du catalogue pour un couple donné avec calcul instantané du sous-total HT, TVA et TTC.
- Validation : Créer un forfait à 2 000 € HT ; il est immédiatement sélectionnable lors de la rédaction d'un devis pour un prospect.

- [ ] ### [BIZ-002] — lib/quotes/pdf-generator.ts — Moteur de Devis PDF
- Diagnostic : Aucun document PDF officiel n'est généré par l'application.
- Spécification : Moteur de génération PDF professionnel (via `@react-pdf/renderer` ou template HTML/CSS vers PDF vectoriel) : respect strict de la charte graphique ; mentions légales obligatoires ; génération d'une URL de téléchargement et d'un aperçu sécurisé.
- Validation : Cliquer sur « Télécharger le devis » télécharge un fichier PDF impeccable prêt à être imprimé ou signé.

- [ ] ### [BIZ-003] — app/(app)/dashboard/contrats/page.tsx — Suivi Financier
- Diagnostic : Page inexistante ou vide.
- Spécification : Tableau de bord de trésorerie de la saison des mariages : colonnes Couple, Date de mariage, Montant du contrat, Acompte 30 % encaissé (Oui/Non), Date d'échéance du solde (J-15), Statut de paiement. Badges tactiles : vert si acompte perçu, orange si en attente, rouge si en retard.
- Validation : Visualiser en un coup d'œil le montant total des acomptes restant à percevoir pour le mois en cours.

- [ ] ### [BIZ-004] — app/(app)/dashboard/rapports/page.tsx — Analytics Réels
- Diagnostic : Page vide.
- Spécification : Cockpit d'analyse commerciale calculé sur les données réelles : entonnoir de conversion (demandes reçues → devis envoyés → contrats signés, taux %) ; répartition des canaux d'acquisition ; CA contractualisé vs CA potentiel.
- Validation : Dès qu'un statut de lead est modifié dans le Kanban, les graphiques d'entonnoir s'actualisent sans rechargement.

- [ ] ### [BIZ-005] — app/api/couples/import-excel/route.ts — Import Tableur Robuste
- Diagnostic : Risque de crash dès qu'un fichier Excel a des colonnes légèrement différentes.
- Spécification : Module d'ingestion avec interface de mapping visuel : lecture du fichier `.xlsx` ou `.csv` via `xlsx` ; l'utilisateur associe les colonnes détectées aux champs de la base ; validation des formats de date (support DD/MM/YYYY, YYYY-MM-DD, etc.).
- Validation : Importer un fichier Excel de 50 lignes aux colonnes mal ordonnées ; les 50 couples sont créés sans aucune perte ni corruption.


---

## ÉPIC 9 — GOOGLE DRIVE, STOCKAGE & FICHIERS CLOUD (DRIVE)

- [ ] ### [DRIVE-001] — lib/google/drive-manager.ts — Arborescence Automatique
- Diagnostic : Les dossiers Google Drive ne sont pas créés automatiquement pour les clients.
- Spécification : Dès qu'une demande passe au statut `REPONDU` ou `SIGNE`, déclencher un appel API Google Drive créant automatiquement l'arborescence : dossier racine `Aumatly_Mariages/2026/` ; dossier client `2026-06-14_Julie_et_Thomas/` ; sous-dossiers `01_Devis_et_Contrats`, `02_Pieces_Jointes_Emails`, `03_Livrables_Photos`.
- Validation : Créer un couple de test ; le dossier apparaît immédiatement sur votre interface Google Drive réelle dans le navigateur.

- [ ] ### [DRIVE-002] — app/api/drive/upload/route.ts — Téléversement direct
- Diagnostic : Le bouton « Téléverser » dans la modale d'un dossier ne stocke rien.
- Spécification : Endpoint d'upload multipart vers l'API Drive envoyant le fichier directement dans le sous-dossier Drive correspondant au couple.
- Validation : Déposer un fichier PDF dans la modale du dossier ; le fichier est visible sur Google Drive dans la seconde qui suit.

- [ ] ### [DRIVE-003] — app/(app)/dashboard/fichiers/page.tsx — Vrai Explorateur Tactile
- Diagnostic : La page fichiers affiche de faux dossiers en dur avec un bandeau d'erreur 404.
- Spécification : La grille de dossiers affiche exclusivement les vrais dossiers existants sur Google Drive sous forme de nos pochettes tactiles physiques (`TactileFolder`), avec compte exact du nombre de fichiers par dossier.
- Validation : Ajouter un dossier manuellement sur Google Drive ; après synchronisation, il apparaît sous forme de pochette tactile dans l'application.

- [ ] ### [DRIVE-004] — lib/google/attachment-sync.ts — Rangement des Pièces Jointes
- Diagnostic : Les photos ou briefs envoyés par les futurs mariés par e-mail dorment dans Gmail sans être rangés.
- Spécification : Dès qu'un e-mail entrant contient une pièce jointe, la télécharger via l'API Gmail et la téléverser directement dans le dossier Drive `02_Pieces_Jointes_Emails` du couple associé.
- Validation : Envoyer un e-mail avec un fichier PDF attaché depuis la boîte de test ; le document est immédiatement présent dans l'espace fichiers du couple.


---

## ÉPIC 10 — QUALITÉ, TESTS E2E & EXIGENCE DE CLASSE MONDIALE (QA)

- [ ] ### [QA-001] — tests/e2e/triage-to-reply.spec.ts — Test de Bout en Bout Playwright
- Diagnostic : Zéro test réel sur le flux critique (les tests Vitest actuels ne testent que des boutons isolés).
- Spécification : Écrire un test automatisé Playwright qui : 1. Injecte un faux e-mail de demande de mariage entrant. 2. Vérifie qu'il est classé en DEMANDES (et non en publicité). 3. Vérifie l'apparition du couple sur le Dashboard et dans le Kanban. 4. Simule le clic sur Relire & envoyer. 5. Vérifie que le statut passe à REPONDU.
- Validation : `npx playwright test` s'exécute de bout en bout avec succès en mode headless.

- [ ] ### [QA-002] — tests/e2e/folder-modal.spec.ts — Test de Non-Régression Visuelle
- Diagnostic : Risque permanent de réintroduire des modales transparentes superposées sur les cartes.
- Spécification : Test Playwright capturant l'état ouvert de `TactileDialog` et validant que l'élément d'arrière-plan a une opacité de 0 et que le z-index de la modale est strictement supérieur à 50.
- Validation : Échec immédiat du test si la modale perd son overlay opaque.

- [ ] ### [QA-003] — tests/a11y/wcag.spec.ts — Audit Accessibilité & Contrastes
- Diagnostic : Textes gris sombres illisibles sur fond noir violant les normes de lisibilité de la charte.
- Spécification : Audit automatisé avec `@axe-core/playwright` vérifiant : contraste minimal 4,5:1 sur tous les textes courants ; présence d'indicateurs de focus clavier visibles sur 100% des éléments interactifs ; attributs `aria-label` sur tous les boutons à icône seule.
- Validation : 0 violation WCAG 2.1 AA sur l'ensemble des pages du dashboard.

- [ ] ### [QA-004] — lib/security/gdpr.ts — Conformité RGPD & Droit à l'oubli
- Diagnostic : Impossibilité légale pour un photographe de supprimer proprement toutes les données d'un couple.
- Spécification : Bouton « Supprimer définitivement le dossier » dans la fiche couple qui supprime en cascade : les entrées en base de données, les messages stockés et le dossier Google Drive associé.
- Validation : Supprimer un couple de test ; aucune trace de son identité ne subsiste dans les tables Drizzle ni sur Drive.

- Validation : Vérifier sur la page de sécurité du compte Google que l'application a bien disparu de la liste des applications autorisées.
