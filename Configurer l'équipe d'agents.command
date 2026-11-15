#!/bin/bash
# Double-cliquez sur ce fichier dans le Finder : il vous guide pour créer les clés gratuites de l'équipe d'agents
# (OpenRouter, Google AI Studio, GitHub), les vérifie et les range dans .env sans jamais les afficher.
# (Première fois : clic droit → Ouvrir, si macOS demande une confirmation.)
cd "$(dirname "$0")" || exit 1
node scripts/agents/configurer-equipe.mjs
echo
read -r -p "Appuyez sur Entrée pour fermer cette fenêtre. "
