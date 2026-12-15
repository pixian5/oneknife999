#!/usr/bin/env bash
# 0.10.22：把 game/ 打进 Android 壳（Capacitor），出一条 debug APK。
# 壳工程放在仓库外（默认 ~/oneknife999-apk），仓库只负责喂 game/ 与版本号。
# 依赖：JDK 21（$JAVA_HOME）、Android SDK 36（$ANDROID_SDK_ROOT，默认 ~/android-sdk）、Node 22。
set -euo pipefail
cd "$(dirname "$0")/.."

SHELL_DIR="${ONEKNIFE_APK_SHELL:-$HOME/oneknife999-apk}"
SDK_DIR="${ANDROID_SDK_ROOT:-$HOME/android-sdk}"
VERSION="$(cat VERSION)"
# 0.10.28：允许显式指定 versionCode（商店/热更壳要求），否则沿用版本号公式。
CODE="${ONEKNIFE_APK_VERSION_CODE:-$(echo "$VERSION" | awk -F. '{printf "%d%02d%02d", $1, $2, $3}')}"

[ -d "$SHELL_DIR/android" ] || { echo "错误：找不到壳工程 $SHELL_DIR/android" >&2; exit 1; }
[ -d "$SDK_DIR" ] || { echo "错误：找不到 Android SDK $SDK_DIR" >&2; exit 1; }

rm -rf "$SHELL_DIR/game"
cp -a game "$SHELL_DIR/game"
echo "sdk.dir=$SDK_DIR" > "$SHELL_DIR/android/local.properties"

(cd "$SHELL_DIR" && npx cap sync android >/dev/null)

# Capacitor 会把 .br/.gz 预压缩文件一起塞进 assets，AGP 会判重复资源，先清掉。
find "$SHELL_DIR/android/app/src/main/assets/public" -type f \( -name '*.br' -o -name '*.gz' \) -delete

sed -i "s/versionCode .*/versionCode $CODE/; s/versionName \".*\"/versionName \"$VERSION\"/" "$SHELL_DIR/android/app/build.gradle"

(cd "$SHELL_DIR/android" && ./gradlew assembleDebug --no-daemon -q)

mkdir -p dist
OUT="dist/oneknife999-$VERSION-debug.apk"
cp "$SHELL_DIR/android/app/build/outputs/apk/debug/app-debug.apk" "$OUT"
echo "APK: $OUT ($(du -h "$OUT" | cut -f1))"
