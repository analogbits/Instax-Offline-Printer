#!/usr/bin/env bash
# =====================================================================
# Mini Evo & Mini Evo 2 — Linux Tkinter Desktop GUI Launcher
# Works on Ubuntu, Debian, Fedora, Arch, Mint, Raspberry Pi OS
# =====================================================================
DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$DIR"

echo "========================================================"
echo "  Instax Mini Evo & Mini Evo 2 — Linux Desktop Studio"
echo "========================================================"

if ! command -v python3 >/dev/null 2>&1; then
    echo "[NOTICE] python3 is not installed. Launching Standalone Browser App..."
    exec "$DIR/Mini-Evo-Printer-Linux.sh"
fi

if ! python3 -c "import tkinter, bleak, PIL" >/dev/null 2>&1; then
    echo "Installing required Python libraries (bleak, pillow)..."
    if command -v apt >/dev/null 2>&1 && [ "$(id -u)" -eq 0 ]; then
        apt install -y python3-bleak python3-pil python3-tk python3-pil.imagetk 2>/dev/null || true
    fi
    pip3 install --user bleak pillow --break-system-packages 2>/dev/null || \
    pip3 install --user bleak pillow 2>/dev/null || \
    pip install bleak pillow 2>/dev/null || true

    if ! python3 -c "import tkinter, bleak, PIL" >/dev/null 2>&1; then
        echo "[NOTICE] Tkinter/Bleak dependencies not ready. Launching Zero-Install Standalone App..."
        exec "$DIR/Mini-Evo-Printer-Linux.sh"
    fi
fi

echo "Starting Mini Evo Desktop Studio GUI..."
exec python3 "$DIR/MiniEvoPrinterGUI.py"
