#!/usr/bin/env bash
# =====================================================================
# Linux Dependency & Application Menu Installer (Ubuntu/Debian/Fedora/Arch)
# =====================================================================
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"

echo "Detecting Linux package manager..."
if command -v apt >/dev/null 2>&1; then
    sudo apt update
    sudo apt install -y python3 python3-pip python3-tk python3-pil python3-pil.imagetk bluez libbluetooth-dev
elif command -v dnf >/dev/null 2>&1; then
    sudo dnf install -y python3 python3-pip python3-tkinter python3-pillow-tk bluez-libs-devel
elif command -v pacman >/dev/null 2>&1; then
    sudo pacman -S --noconfirm python python-pip tk python-pillow bluez bluez-utils
fi

pip3 install --user bleak pillow --break-system-packages 2>/dev/null || pip3 install --user bleak pillow

mkdir -p "$HOME/.local/share/applications"
sed "s|Exec=.*|Exec=\"$DIR/linux-run.sh\"|" "$DIR/mini-evo-printer.desktop" > "$HOME/.local/share/applications/mini-evo-printer.desktop"
chmod +x "$HOME/.local/share/applications/mini-evo-printer.desktop"

echo "✅ Installation complete! Launch from your app menu or run: ./linux-run.sh"
