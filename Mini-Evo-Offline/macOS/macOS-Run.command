#!/bin/bash
DIR="$(cd "$(dirname "$0")" && pwd)"
if [ -d "$DIR/Mini Evo Printer.app" ]; then
    open "$DIR/Mini Evo Printer.app"
else
    exec python3 "$DIR/../cli/instax_evo.py" --serve
fi
