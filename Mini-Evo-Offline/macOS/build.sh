#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
MODULE_CACHE="/tmp/swift-module-cache"
APP_BUNDLE="$PROJECT_DIR/Mini Evo Printer.app"
CLI_BIN="$PROJECT_DIR/mini-evo"

cd "$PROJECT_DIR"
mkdir -p "$MODULE_CACHE" Resources

echo "🎨 [1/4] Generating Mini Evo rangefinder AppIcon.icns..."
/usr/bin/swift -module-cache-path "$MODULE_CACHE" make_icon.swift
/usr/bin/iconutil -c icns Resources/AppIcon.iconset -o Resources/AppIcon.icns
rm -rf Resources/AppIcon.iconset

echo "🔨 [2/4] Compiling standalone mini-evo CLI binary..."
/usr/bin/swiftc \
    -module-cache-path "$MODULE_CACHE" \
    -O \
    "$PROJECT_DIR/Sources/MiniEvoCore.swift" \
    "$PROJECT_DIR/Sources/CLI/main.swift" \
    -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker "$PROJECT_DIR/Resources/CLI-Info.plist" \
    -o "$CLI_BIN"

/usr/bin/codesign --force --sign - "$CLI_BIN"

echo "🔨 [3/4] Compiling Mini Evo Printer.app native macOS desktop app..."
rm -rf "$APP_BUNDLE"
mkdir -p "$APP_BUNDLE/Contents/MacOS"
mkdir -p "$APP_BUNDLE/Contents/Resources"
cp "$PROJECT_DIR/Resources/Info.plist" "$APP_BUNDLE/Contents/Info.plist"
cp "$PROJECT_DIR/Resources/AppIcon.icns" "$APP_BUNDLE/Contents/Resources/AppIcon.icns"
cp -R "$PROJECT_DIR/../www" "$APP_BUNDLE/Contents/Resources/www"
cp "$CLI_BIN" "$APP_BUNDLE/Contents/MacOS/mini-evo"

/usr/bin/swiftc \
    -module-cache-path "$MODULE_CACHE" \
    -O \
    -parse-as-library \
    "$PROJECT_DIR/Sources/MiniEvoCore.swift" \
    "$PROJECT_DIR/Sources/App/MiniEvoMacApp.swift" \
    -o "$APP_BUNDLE/Contents/MacOS/MiniEvoPrinter"

find "$APP_BUNDLE" -name "._*" -delete 2>/dev/null || true
find "$APP_BUNDLE" -name ".DS_Store" -delete 2>/dev/null || true
xattr -cr "$APP_BUNDLE" 2>/dev/null || true
/usr/bin/codesign --force --sign - --deep "$APP_BUNDLE"

touch "$APP_BUNDLE" "$CLI_BIN"

echo "📦 [4/4] Packaging Mini-Evo-Printer-macOS.zip..."
rm -f "$PROJECT_DIR/Mini-Evo-Printer-macOS.zip"
zip -q -r -y "$PROJECT_DIR/Mini-Evo-Printer-macOS.zip" "Mini Evo Printer.app" "mini-evo"

echo "✅ Build complete!"
echo "   App : $APP_BUNDLE"
echo "   CLI : $CLI_BIN"
echo "   Zip : $PROJECT_DIR/Mini-Evo-Printer-macOS.zip"
