#!/usr/bin/env bash
# Instax Offline Printer — 1-Line macOS Installer
# Downloads the selected app from the latest GitHub Release, installs it into
# /Applications, clears the browser quarantine attribute so it opens cleanly,
# and launches it.
#
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/analogbits/Instax-Offline-Printer/main/macOS/install-macos.sh | bash
#   curl -fsSL https://raw.githubusercontent.com/analogbits/Instax-Offline-Printer/main/macOS/install-macos.sh | bash -s -- legacy
#   curl -fsSL https://raw.githubusercontent.com/analogbits/Instax-Offline-Printer/main/macOS/install-macos.sh | bash -s -- evo
#   curl -fsSL https://raw.githubusercontent.com/analogbits/Instax-Offline-Printer/main/macOS/install-macos.sh | bash -s -- all
set -euo pipefail

APP_CHOICE="${1:-ble}"
BASE_URL="https://github.com/analogbits/Instax-Offline-Printer/releases/latest/download"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

install_zip() {
  local zip_name="$1"
  local app_name="$2"
  echo "⬇️  Downloading ${zip_name}..."
  curl -fL "${BASE_URL}/${zip_name}" -o "${TMP_DIR}/${zip_name}"
  echo "📦 Extracting ${app_name}..."
  rm -rf "${TMP_DIR}/extract"
  mkdir -p "${TMP_DIR}/extract"
  unzip -q "${TMP_DIR}/${zip_name}" -d "${TMP_DIR}/extract"
  if [ -d "${TMP_DIR}/extract/${app_name}" ]; then
    rm -rf "/Applications/${app_name}"
    mv "${TMP_DIR}/extract/${app_name}" "/Applications/${app_name}"
    xattr -cr "/Applications/${app_name}" 2>/dev/null || true
    echo "✅ Installed /Applications/${app_name}"
  else
    echo "❌ Could not find ${app_name} inside ${zip_name}" >&2
    exit 1
  fi
}

case "$APP_CHOICE" in
  ble|instax|square|wide|mini)
    install_zip "Instax-Printer-macOS.zip" "Instax Printer.app"
    open "/Applications/Instax Printer.app"
    ;;
  legacy|sp1|sp2|sp3)
    install_zip "Legacy-Instax-Printer-macOS.zip" "Legacy Instax Printer.app"
    open "/Applications/Legacy Instax Printer.app"
    ;;
  evo|minievo)
    install_zip "Mini-Evo-Printer-macOS.zip" "Mini Evo Printer.app"
    open "/Applications/Mini Evo Printer.app"
    ;;
  all)
    install_zip "Instax-Printer-macOS.zip" "Instax Printer.app"
    install_zip "Legacy-Instax-Printer-macOS.zip" "Legacy Instax Printer.app"
    install_zip "Mini-Evo-Printer-macOS.zip" "Mini Evo Printer.app"
    ;;
  *)
    echo "Usage: $0 [ble|legacy|evo|all]" >&2
    exit 1
    ;;
esac
