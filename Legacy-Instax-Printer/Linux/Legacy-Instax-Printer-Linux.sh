#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

if ! command -v python3 >/dev/null 2>&1; then
    echo "❌ Python 3 is required. Install python3 and python3-tk using your package manager."
    exit 1
fi

if ! python3 -c "import tkinter, PIL" >/dev/null 2>&1; then
    echo "[*] Installing Pillow / Tkinter dependencies..."
    if command -v apt >/dev/null 2>&1 && [ "$(id -u)" -eq 0 ]; then
        apt install -y python3-pil python3-tk python3-pil.imagetk 2>/dev/null || true
    fi
    pip3 install --user pillow --break-system-packages 2>/dev/null || \
    pip3 install --user pillow 2>/dev/null || \
    pip install pillow 2>/dev/null || true
fi

exec python3 LegacyInstaxPrinterGUI.py "$@"
