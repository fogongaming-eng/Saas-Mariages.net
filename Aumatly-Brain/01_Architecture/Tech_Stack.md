---
title: Stack technique d'Aumatly
version: 1.0
owner: fondateur
scope: global
---

# Stack technique d'Aumatly

- Frontend : Next.js 15 App Router, TypeScript strict, Tailwind 4, shadcn/ui.
- Backend : Postgres + Drizzle (migrations SQL versionnees), PGlite en local.
- IA : Ollama local (priorite), Claude (Anthropic) sinon. Tout appel via runAgent.
- Connecteurs : connector/ sans dependance (Discord, Telegram, webhook, Google).
- Paiement : Stripe (active apres premiers clients).
- Workflows : Temporal (MIT, serveur local gratuit).
- IA graphe : LangGraph (MIT), toujours via runAgent.
- Tests E2E : Playwright.
- Orchestration autonome : Temporal + LangGraph + Obsidian (ce pipeline).
