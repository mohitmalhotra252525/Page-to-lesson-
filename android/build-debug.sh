#!/usr/bin/env bash
# Reproducible SDK-only debug build; no app dependencies or Gradle resolution.
set -euo pipefail
root="$(cd "$(dirname "$0")" && pwd)"
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
: "${sdk:?Set ANDROID_HOME to an SDK with API 35 and build-tools 35.0.0}"
tools="$sdk/build-tools/35.0.0"
platform="$sdk/platforms/android-35/android.jar"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
out="${1:-$root/app/build/outputs/apk/debug/Page-to-Lesson-debug.apk}"
mkdir -p "$work/java" "$work/dex" "$(dirname "$out")"
inputs="$root/app/src/main"
sed 's/<manifest xmlns/<manifest package="ai.pagepal.app" xmlns/' "$inputs/AndroidManifest.xml" > "$work/AndroidManifest.xml"
"$tools/aapt2" compile --dir "$inputs/res" -o "$work/compiled.zip"
"$tools/aapt2" link --manifest "$work/AndroidManifest.xml" -I "$platform" --min-sdk-version 24 --target-sdk-version 35 --version-code 5 --version-name 0.5.1 -o "$work/resources.apk" "$work/compiled.zip"
mapfile -t sources < <(find "$inputs/java" -name '*.java')
javac -encoding UTF-8 -source 8 -target 8 -classpath "$platform" -d "$work/java" "${sources[@]}"
(cd "$work/java" && zip -qr "$work/classes.jar" .)
"$tools/d8" --min-api 24 --lib "$platform" --output "$work/dex" "$work/classes.jar"
(cd "$work/dex" && zip -q "$work/resources.apk" ./*.dex)
"$tools/zipalign" -p -f 4 "$work/resources.apk" "$work/aligned.apk"
key="${PAGEPAL_DEBUG_KEYSTORE:-$HOME/.android/pagepal-debug.jks}"
if [[ ! -f "$key" ]]; then
  mkdir -p "$(dirname "$key")"
  keytool -genkeypair -keystore "$key" -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 3650 -dname 'CN=PagePal Debug' >/dev/null
fi
"$tools/apksigner" sign --ks "$key" --ks-pass pass:android --key-pass pass:android --ks-key-alias androiddebugkey --out "$out" "$work/aligned.apk"
"$tools/apksigner" verify --verbose "$out"
