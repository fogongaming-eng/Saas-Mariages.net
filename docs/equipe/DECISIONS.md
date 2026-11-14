# Décisions de l'équipe

Les décisions qui engagent le produit ou le code, avec leur raison, pour que personne ne les défasse par mégarde.
Les décisions du fondateur restent dans `docs/VISION-PRODUIT.md` (partie « Décisions ») ; ici, celles de l'équipe.
Format : date — décision — raison — ce qui la remettrait en cause.

- 2026-11-15 — L'équipe d'agents travaille avec OpenCode et le routeur de modèles d'Aumatly, sans dépendre de
  l'abonnement Claude — demande du fondateur : ne jamais être bloqué, pouvoir continuer indéfiniment — un fournisseur
  gratuit plus fort ou un serveur avec plus de mémoire changerait l'ordre des modèles, pas l'architecture.
- 2026-11-15 — Paperclip reste le bureau de l'équipe (organigramme, tâches, documents, relectures) — il fait déjà ce
  que demande le fondateur (agents qui se confient des tâches et partagent leurs données) — à revoir seulement si
  Paperclip cesse d'être maintenu.
- 2026-11-14 — Les nouveaux codes d'action du Journal vivent dans `lib/automations/` (`AUTOMATION_ON:<id>:<version>`)
  tant que le schéma est gelé — pas de migration possible pendant le travail du fondateur sur les appels — à reprendre
  dans une table dédiée avec le journal des validations complet.
