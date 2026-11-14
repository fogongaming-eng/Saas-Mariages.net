# Équipe d'agents ouverte — plan d'exécution

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** L'équipe d'agents d'Aumatly travaille hors de l'abonnement Claude, sans jamais se bloquer, et avance
ensemble (tâches confiées entre agents, données partagées, relectures) vers le développement d'Aumatly.

**Architecture:** Paperclip reste le bureau ; chaque agent passe par OpenCode et un fournisseur `aumatly` qui pointe
vers le routeur de modèles d'Aumatly (Node sans dépendance) ; le routeur enchaîne quotas gratuits et modèle local ;
« Démarrer Aumatly » lance le routeur, prépare Ollama et Paperclip, puis met l'équipe à jour.

**Tech Stack:** Node 20+ (http, fetch), Paperclip (`agentcompanies/v1`, API locale), OpenCode, Ollama, node:test.

**Spec:** `docs/superpowers/specs/2026-11-15-equipe-ouverte-design.md`.

## Global Constraints

- Aucune dépendance npm nouvelle ; routeur sur `127.0.0.1` seulement ; aucun contenu de requête enregistré.
- Classes : `aumatly/cerveau`, `aumatly/code`, `aumatly/rapide` ; modèle local par défaut `qwen3.5:9b`.
- Clés : `AGENTS_<FOURNISSEUR>_API_KEY` d'abord, sinon la clé générale ; jamais affichées.
- 50 agents au plus ; aucun agent sur `claude_local` dans le paquet ; fondateur sollicité seulement pour les
  nouvelles fonctionnalités et la constitution.
- `EQUIPE_AGENTS=pause` arrête l'équipe au lancement.

## Review Focus

- Un fournisseur qui répond 429 avec « per day » : en pause jusqu'au lendemain, pas réessayé à chaque requête.
- Un flux (stream) déjà commencé qui casse : la requête échoue proprement, sans renvoyer un mélange de deux modèles.
- Cinquante agents qui appellent le modèle local en même temps : une seule requête à la fois, les autres attendent.
- Aucune clé présente : seul le modèle local sert, et `/sante` le dit.
- Paperclip absent ou éteint au lancement : Aumatly démarre quand même et dit quoi faire.

---

### Task 1: Routeur de modèles

**Files:** Create `scripts/agents/routeur.mjs`, `paperclip/routeur.json`; Test `tests/routeur-modeles.test.ts`.

**Interfaces — Produces:** `createRouter({ config, env, now?, statePath? }) → { handle(req, res), state() }`,
`startRouter(options) → Promise<{ port, close() }>`, `loadConfig(path)`.

- [ ] Tests d'abord (faux fournisseurs HTTP réels sur ports locaux) : repli sur 429 puis succès du suivant ; pause
  au jour pour « per day » ; fournisseur sans clé sauté ; flux SSE transmis tel quel ; flux cassé après le début →
  erreur ; modèle local une requête à la fois ; `/v1/models` liste les trois classes ; `/sante` sans clé ni contenu ;
  jeton exigé quand `AUMATLY_ROUTEUR_TOKEN` est posé ; classe inconnue → 404.
- [ ] Implémenter, vérifier, commit.

### Task 2: Paquet de l'équipe ouverte

**Files:** Modify `paperclip/aumatly/.paperclip.yaml`, `COMPANY.md`, agents existants ; Create nouveaux agents,
`skills/aumatly-collaboration/SKILL.md`, `docs/equipe/{MEMOIRE,DECISIONS,CARTE-DU-CODE}.md` ; Test
`tests/paperclip-package.test.ts`.

- [ ] Tests d'abord : aucun `claude_local` ; chaque agent sur `opencode_local` avec un modèle `aumatly/…` et le
  fournisseur `aumatly` vers le routeur ; ≤ 50 agents, chacun avec ses consignes, un responsable existant et la
  compétence `aumatly-collaboration` ; embauches sans accord du fondateur ; réveils actifs ; règles de sollicitation
  du fondateur présentes ; mémoire d'équipe présente.
- [ ] Implémenter, vérifier, commit.

### Task 3: Activation et lancement

**Files:** Modify `scripts/paperclip-import.mjs`, `scripts/demarrer.mjs`, `.env.example`; Create
`scripts/agents/equipe.mjs` ; Test `tests/equipe-lancement.test.ts`.

- [ ] Tests d'abord : demande d'import active (routines non en pause) ; décision de lancement (pause, Ollama absent,
  modèle manquant, Paperclip absent) rendue en phrases claires ; synchronisation seulement quand la version du paquet
  change.
- [ ] Implémenter, vérifier, commit.

### Task 4: Documentation et livraison

- [ ] `docs/AGENTS-PAPERCLIP.md` réécrit, ROADMAP, vision ; `npm test`, `typecheck`, `vitest` ; push ; Mac.
