#!/bin/bash
# Double-cliquez sur ce fichier dans le Finder : il met Aumatly à jour, installe ce qui manque et lance tout.
# (Première fois : clic droit → Ouvrir, si macOS demande une confirmation.)
# Tout le script est dans une fonction : bash le lit en entier avant de l'exécuter, donc la mise à jour
# (git pull) peut remplacer ce fichier pendant qu'il tourne sans rien casser.
demarrer_aumatly() {
  cd "$(dirname "$0")" || exit 1
  echo "Aumatly — mise à jour et démarrage"
  echo
  # npm peut réécrire package-lock.json selon sa version : on reprend celui du dépôt avant de mettre à jour.
  git checkout -- package-lock.json 2>/dev/null
  # Des fichiers du code modifiés hors mise à jour (par un autre outil ou à la main) bloqueraient la mise à jour :
  # ils sont mis de côté, pas effacés (« git stash list » les montre, « git stash apply » les remet).
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    git stash push -m "mis de côté par le lanceur $(date '+%Y-%m-%d %H:%M')" >/dev/null \
      && echo "Fichiers du code modifiés hors mise à jour : mis de côté (git stash list)."
  fi
  if ! git pull --ff-only; then
    # Des fichiers nouveaux laissés là par un autre outil peuvent occuper la place de fichiers de la mise à jour :
    # ils sont mis de côté à leur tour (jamais effacés ; « git stash list » les montre), puis la mise à jour reprend.
    if [ -n "$(git status --porcelain)" ] \
      && git stash push --include-untracked -m "fichiers nouveaux mis de côté par le lanceur $(date '+%Y-%m-%d %H:%M')" >/dev/null \
      && git pull --ff-only; then
      echo "Fichiers qui bloquaient la mise à jour : mis de côté (git stash list)."
    else
      echo "(mise à jour impossible : on démarre avec la version actuelle)"
    fi
  fi
  # Dépendances : installées seulement si package.json ou package-lock.json ont changé depuis la dernière fois.
  local stamp=".data/.npm-stamp" sum
  mkdir -p .data
  sum="$(cat package.json package-lock.json 2>/dev/null | shasum | cut -d' ' -f1)"
  if [ ! -d node_modules ] || [ "$(cat "$stamp" 2>/dev/null)" != "$sum" ]; then
    echo "Installation des dépendances…"
    npm install && echo "$sum" > "$stamp"
  fi
  # Le démarrage répare lui-même un dossier copié (droits d'exécution perdus dans node_modules).
  npm run demarrer
}
demarrer_aumatly "$@"
exit $?
