#!/bin/bash
# Build a standalone Android app and save it as ~/Downloads/meal-planner-<version>.apk.
# The version comes from app.json. Usage: npm run build:apk [-- output-folder]
set -euo pipefail
cd "$(dirname "$0")/.."

version=$(node -p "require('./app.json').expo.version")
if [[ ! $version =~ ^(0|[1-9][0-9]*)\.([0-9]|[1-9][0-9])\.([0-9]|[1-9][0-9])$ ]]; then
  echo "app.json version must look like 1.2.3 (last two parts under 100), not '$version'" >&2; exit 1
fi
# Android compares this whole number, not the version, to decide what counts as an update.
code=$((BASH_REMATCH[1] * 10000 + BASH_REMATCH[2] * 100 + BASH_REMATCH[3]))

gradle=android/app/build.gradle
[ -f "$gradle" ] || { echo "No android/ folder yet. Run: npx expo prebuild -p android" >&2; exit 1; }
# android/ is generated and gitignored, and Gradle doesn't read the version from app.json.
sed -i.bak -E "s/^( *versionCode ).*/\1$code/; s/^( *versionName ).*/\1\"$version\"/" "$gradle"
rm "$gradle.bak"

export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
(cd android && ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a --console=plain -q)

out="${1:-$HOME/Downloads}/meal-planner-$version.apk"
cp android/app/build/outputs/apk/release/app-release.apk "$out"
echo "Built $version ($code): $out"
