#!/usr/bin/env python3
"""
Builds a single-file 100% self-contained MiniEvoPrinterWeb.html from Mini-Evo-Offline/www/
so users can download and double-click one HTML file completely offline.
"""

import base64
import re
from pathlib import Path

MINI_EVO_DIR = Path(__file__).resolve().parent.parent
WWW_DIR = MINI_EVO_DIR / "www"
OUT_HTML = MINI_EVO_DIR / "MiniEvoPrinterWeb.html"


def main():
    html = (WWW_DIR / "index.html").read_text(encoding="utf-8")

    # Inline icon.svg as data URI
    svg_b64 = base64.b64encode((WWW_DIR / "icon.svg").read_bytes()).decode("ascii")
    svg_data_uri = f"data:image/svg+xml;base64,{svg_b64}"
    html = html.replace("./icon.svg", svg_data_uri)

    # Remove manifest link in standalone single-file mode
    html = re.sub(r'\s*<link rel="manifest" href="\./manifest\.json" />\n?', "\n", html)

    # Inline all local JS files
    for js_name in ("protocol.js", "dcf_exporter.js", "qr.js", "transports.js", "studio.js"):
        js_code = (WWW_DIR / "js" / js_name).read_text(encoding="utf-8")
        # Escape any closing script tag inside strings safely
        js_code_safe = js_code.replace("</script>", "<\\/script>")
        pattern = re.compile(rf'<script src="\./js/{re.escape(js_name)}(?:\?[^"]*)?"></script>')
        html, n = pattern.subn(lambda _m, code=js_code_safe, name=js_name: f"<script>\n/* === Inlined {name} === */\n{code}\n</script>", html)
        assert n == 1, f"Expected 1 script tag for {js_name}, found {n}"

    OUT_HTML.write_text(html, encoding="utf-8")
    print(f"Built standalone single-file offline studio: {OUT_HTML} ({OUT_HTML.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
