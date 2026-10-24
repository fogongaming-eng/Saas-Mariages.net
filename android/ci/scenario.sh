#!/usr/bin/env bash
# Scénario complet dans l'émulateur : installation, appairage par lien, appel entrant simulé,
# bandeau « numéro + nom en gris + Voir plus », fiche complète, fin d'appel. Captures dans out/.
set -uo pipefail
cd "$(dirname "$0")"
OUT="$PWD/out"
mkdir -p "$OUT"
# Chaque étape GitHub démarre un nouveau shell : outils Android remis dans le PATH, tout est journalisé.
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}"
export PATH="$SDK/platform-tools:$SDK/emulator:$PATH"
exec > >(tee -a "$OUT/scenario.log") 2>&1
command -v adb > /dev/null || { echo "adb introuvable dans $SDK/platform-tools"; exit 1; }
PKG=fr.aumatly.app
APK=../app/build/outputs/apk/release/app-release.apk
shot() { adb exec-out screencap -p > "$OUT/$1.png"; echo "capture $1"; }
check() { if eval "$2"; then echo "OK   $1" | tee -a "$OUT/bilan.txt"; else echo "ÉCHEC $1" | tee -a "$OUT/bilan.txt"; fi; }
: > "$OUT/bilan.txt"

node mock-server.mjs > "$OUT/serveur.log" 2>&1 &
sleep 2

adb wait-for-device
adb shell settings put global window_animation_scale 0
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard || true
adb install -r "$APK" | tee "$OUT/installation.txt"
adb shell pm grant $PKG android.permission.READ_PHONE_STATE
adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS || true
adb shell appops set $PKG SYSTEM_ALERT_WINDOW allow
adb shell cmd role add-role-holder android.app.role.CALL_SCREENING $PKG 0 || adb shell cmd role add-role-holder android.app.role.CALL_SCREENING $PKG
# « cmd role get-role-holders » n'existe qu'à partir d'Android 12 : on lit l'état des rôles.
adb shell dumpsys role | tr -d '\r' > "$OUT/role.txt"

adb logcat -c
adb shell am start -n $PKG/.MainActivity
sleep 5
shot 1-accueil

# Appairage par le lien du QR code (serveur de test + code à usage unique).
adb shell am start -a android.intent.action.VIEW -d "'aumatly://appairer?serveur=http://10.0.2.2:8787&code=CITE-ST01'"
sleep 8
shot 2-relie

adb shell input keyevent KEYCODE_HOME
sleep 2

# Appel entrant du numéro de Léa & Thomas (absent des contacts du téléphone).
adb emu gsm call +33612345678
sleep 8
shot 3-appel

# « Voir plus » : repéré dans l'arbre d'interface, sinon position calculée du bouton dans le bandeau.
adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 && adb pull /sdcard/ui.xml "$OUT/ui.xml" > /dev/null 2>&1
BOUNDS=$(grep -o 'text="Voir plus"[^>]*bounds="\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]"' "$OUT/ui.xml" 2>/dev/null | grep -o '\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]' | head -1)
if [ -n "$BOUNDS" ]; then
  read -r X1 Y1 X2 Y2 <<< "$(echo "$BOUNDS" | tr -c '0-9' ' ')"
  X=$(( (X1 + X2) / 2 )); Y=$(( (Y1 + Y2) / 2 ))
else
  SIZE=$(adb shell wm size | grep -o '[0-9]*x[0-9]*' | tail -1); W=${SIZE%x*}; H=${SIZE#*x}
  DENSITY=$(adb shell wm density | grep -o '[0-9]*' | tail -1)
  X=$(( W - 80 * DENSITY / 160 )); Y=$(( H * 28 / 100 + 112 * DENSITY / 160 ))
fi
echo "Voir plus → $X,$Y" | tee -a "$OUT/bilan.txt"
adb shell input tap "$X" "$Y"
sleep 6
shot 4-fiche

adb emu gsm cancel +33612345678
sleep 5
shot 5-apres-appel

adb logcat -d > "$OUT/logcat-complet.txt"
grep -E "fr.aumatly|AndroidRuntime|FATAL" "$OUT/logcat-complet.txt" > "$OUT/logcat.txt" || true

check "application installée" "grep -q Success '$OUT/installation.txt'"
check "rôle d'identification d'appel attribué" "grep -A4 'android.app.role.CALL_SCREENING' '$OUT/role.txt' | grep -q $PKG"
check "appairage par code à usage unique" "grep -q 'POST /api/appels/appairage/valider' out/requetes.log"
check "annuaire téléchargé avec l'accès du téléphone" "grep -q 'GET /api/appels/annuaire auth=true' out/requetes.log"
check "appel entrant signalé (sonne)" "grep -q 'evenement auth=true.*sonne' out/requetes.log"
check "fiche complète demandée (Voir plus)" "grep -q 'GET /api/appels/fiche/1 auth=true' out/requetes.log"
check "fin d'appel signalée (termine)" "grep -q 'evenement auth=true.*termine' out/requetes.log"
check "aucun plantage" "! grep -q 'FATAL EXCEPTION' '$OUT/logcat-complet.txt'"
cat "$OUT/bilan.txt"
exit 0
