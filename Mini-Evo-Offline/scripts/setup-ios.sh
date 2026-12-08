#!/usr/bin/env bash
set -euo pipefail

# Automated iOS Project Generator & Permission Injector for Mini Evo Offline
# Requires macOS with Xcode & CocoaPods (runs automatically in GitHub Actions macos-latest CI)

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ ! -d "ios" ]; then
  echo "Generating Capacitor iOS Xcode project..."
  npx cap add ios
fi

PLIST="ios/App/App/Info.plist"
if [ -f "$PLIST" ]; then
  echo "Configuring CoreBluetooth, Photo Library & Local Network permissions in $PLIST..."
  /usr/libexec/PlistBuddy -c "Delete :NSBluetoothAlwaysUsageDescription" "$PLIST" 2>/dev/null || true
  /usr/libexec/PlistBuddy -c "Add :NSBluetoothAlwaysUsageDescription string 'Direct Bluetooth LE connection to your Fujifilm Instax Mini Evo or Mini Evo 2 for offline printing and remote shutter.'" "$PLIST"

  /usr/libexec/PlistBuddy -c "Delete :NSBluetoothPeripheralUsageDescription" "$PLIST" 2>/dev/null || true
  /usr/libexec/PlistBuddy -c "Add :NSBluetoothPeripheralUsageDescription string 'Direct Bluetooth LE connection to your Instax Mini Evo camera.'" "$PLIST"

  /usr/libexec/PlistBuddy -c "Delete :NSPhotoLibraryAddUsageDescription" "$PLIST" 2>/dev/null || true
  /usr/libexec/PlistBuddy -c "Add :NSPhotoLibraryAddUsageDescription string 'Save framed Instax Mini prints and Full-Res microSD DCF JPEGs to your Photo Library.'" "$PLIST"

  /usr/libexec/PlistBuddy -c "Delete :NSLocalNetworkUsageDescription" "$PLIST" 2>/dev/null || true
  /usr/libexec/PlistBuddy -c "Add :NSLocalNetworkUsageDescription string 'Connect directly to Instax Mini Evo 2 peer-to-peer Wi-Fi or a local offline print bridge.'" "$PLIST"
fi

cp -f ios-plugin/EvoWifiBridgePlugin.swift ios/App/App/EvoWifiBridgePlugin.swift
npx cap sync ios
echo "iOS Xcode project configured and synced at ios/App/App.xcworkspace"
