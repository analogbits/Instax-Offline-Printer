========================================================================
Instax Mini Evo & Mini Evo 2 — Linux Offline Desktop Suite (BlueZ)
========================================================================
100% Offline • Zero Cloud • Automatic BlueZ Fast-MTU BLE Negotiation

HOW TO RUN ON LINUX (Ubuntu, Debian, Fedora, Arch, Raspberry Pi OS):
--------------------------------------------------------------------
1. ./Mini-Evo-Printer-Linux.sh (Recommended — Zero-Install!)
   Launches immediately in a dedicated borderless desktop window using
   Chromium, Google Chrome, Brave, or Edge with --enable-features=WebBluetooth
   pre-enabled. No Python or pip setup required!

2. ./linux-run.sh (Native Python Tkinter Desktop Studio)
   Launches MiniEvoPrinterGUI.py with native BlueZ Bleak 247-byte fast MTU
   acquisition (~5x faster BLE transfers on Linux), 10x10 Evo Expression
   Dials, Multi-Photo Collages, Scannable QR codes, and Full-Res 1600x600
   microSD DCF export.

3. ./install-linux.sh
   Installs BlueZ / Tkinter / Bleak dependencies and adds "Mini Evo Offline
   Printer" to your Linux desktop application menu (~/.local/share/applications/).

4. ./Start-iPhone-WiFi-Bridge.sh
   Hosts Mini Evo Studio on your LAN (http://192.168.x.x:8766) so Firefox
   or iPhone/iPad Safari can print through your Linux machine's Bluetooth!

5. Command-Line Engine (instax_evo.py):
   python3 instax_evo.py scan
   python3 instax_evo.py status
   python3 instax_evo.py print photo.jpg --film vivid
   python3 instax_evo.py print photo.jpg --dry-run
   python3 instax_evo.py sd-export photo.jpg --profile evo2_compat --zip
