#!/usr/bin/env bash
# Démarre un émulateur Android sans interface et note tout dans out/ (accélération, journal, démarrage).
set -uo pipefail
cd "$(dirname "$0")"
OUT="$PWD/out"
mkdir -p "$OUT"
API="${API_LEVEL:-30}"
IMAGE="system-images;android-${API};default;x86_64"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}"
export PATH="$SDK/cmdline-tools/latest/bin:$SDK/platform-tools:$SDK/emulator:$PATH"
{
  echo "== accélération"; ls -l /dev/kvm 2>&1; grep -cE '(vmx|svm)' /proc/cpuinfo; nproc; free -m
} > "$OUT/machine.txt" 2>&1

yes | sdkmanager --licenses > /dev/null 2>&1
sdkmanager --install "platform-tools" "emulator" "$IMAGE" > "$OUT/sdkmanager.log" 2>&1
echo no | avdmanager create avd -n ci -k "$IMAGE" -d pixel --force > "$OUT/avd.log" 2>&1
emulator -accel-check >> "$OUT/machine.txt" 2>&1

nohup emulator -avd ci -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -accel auto -memory 3072 -cores 3 > "$OUT/emulateur.log" 2>&1 &
adb start-server
timeout 300 adb wait-for-device || { echo "appareil absent après 5 min" >> "$OUT/machine.txt"; exit 1; }
for i in $(seq 1 120); do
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
