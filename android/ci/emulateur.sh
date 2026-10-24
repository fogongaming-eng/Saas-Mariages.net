#!/usr/bin/env bash
# Démarre un émulateur Android sans interface et note tout dans out/ (accélération, AVD, journal, démarrage).
set -uo pipefail
cd "$(dirname "$0")"
OUT="$PWD/out"
mkdir -p "$OUT"
API="${API_LEVEL:-30}"
IMAGE="system-images;android-${API};default;x86_64"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}"
export PATH="$SDK/cmdline-tools/latest/bin:$SDK/platform-tools:$SDK/emulator:$PATH"
# Même dossier d'AVD pour avdmanager et l'émulateur : sur les machines GitHub, avdmanager suit
# XDG_CONFIG_HOME (~/.config/.android/avd) alors que l'émulateur cherche dans ~/.android/avd.
export ANDROID_AVD_HOME="$HOME/.android/avd"
mkdir -p "$ANDROID_AVD_HOME"
{
  echo "== accélération"; ls -l /dev/kvm 2>&1; grep -cE '(vmx|svm)' /proc/cpuinfo; nproc; free -m
} > "$OUT/machine.txt" 2>&1

yes | sdkmanager --licenses > /dev/null 2>&1
# Téléchargement parfois tronqué (« unknown archive ») : jusqu'à 3 essais, journal sans barres de progression.
IMAGE_DIR="$SDK/system-images/android-${API}/default/x86_64"
for attempt in 1 2 3; do
  sdkmanager --install "platform-tools" "emulator" "$IMAGE" 2>&1 | tr '\r' '\n' | grep -vE '^\s*$|\[=*\s*\]|Downloading|Unzipping|Loading|Fetch remote|Computing' >> "$OUT/sdkmanager.log"
  [ -f "$IMAGE_DIR/system.img" ] && break
  echo "image système incomplète, essai $attempt" >> "$OUT/machine.txt"
  rm -rf "$IMAGE_DIR"
  sleep 15
done
echo no | avdmanager create avd -n ci -k "$IMAGE" -d pixel --force > "$OUT/avd.log" 2>&1
{ echo; echo "== AVD disponibles"; emulator -list-avds; ls -la "$ANDROID_AVD_HOME"; } >> "$OUT/avd.log" 2>&1
emulator -accel-check >> "$OUT/machine.txt" 2>&1
if ! emulator -list-avds | grep -qx ci; then echo "AVD « ci » introuvable (voir avd.log)" >> "$OUT/machine.txt"; exit 1; fi

nohup emulator -avd ci -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -accel auto -memory 3072 -cores 3 > "$OUT/emulateur.log" 2>&1 &
EMU=$!
adb start-server
# Démarrage : jusqu'à 10 minutes, en s'arrêtant tout de suite si l'émulateur s'est fermé.
for i in $(seq 1 120); do
  if ! kill -0 "$EMU" 2>/dev/null; then echo "émulateur arrêté pendant le démarrage (voir emulateur.log)" >> "$OUT/machine.txt"; exit 1; fi
  if [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; then
    echo "démarré après $((i * 5)) s" >> "$OUT/machine.txt"
    adb shell settings put global window_animation_scale 0
    adb shell settings put global transition_animation_scale 0
    adb shell settings put global animator_duration_scale 0
    exit 0
  fi
  sleep 5
done
echo "démarrage non terminé après 10 min" >> "$OUT/machine.txt"
exit 1
