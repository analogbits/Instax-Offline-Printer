#!/bin/bash
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
echo "Installing mini-evo CLI to /usr/local/bin/mini-evo..."
sudo mkdir -p /usr/local/bin
sudo cp -f "$DIR/mini-evo" /usr/local/bin/mini-evo
sudo chmod +x /usr/local/bin/mini-evo
echo "Installed! Run: mini-evo --help"
