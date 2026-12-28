======================================================================
  Mini Evo Printer — Native macOS Offline Desktop Suite (v2.2.0)
  For Fujifilm Instax Mini Evo (BO-19) & Instax Mini Evo 2 (FI039)
======================================================================

INCLUDED COMPONENTS:
  1. Mini Evo Printer.app  — Double-click in Finder! Native Swift + CoreBluetooth
                             desktop studio (10x10 Expression Dials, Collages,
                             QR Codes, Remote Shutter, Full-Res 1600x600 microSD
                             DCF Exporter, and Live BLE Protocol Probe).
                             Zero Safari browser setup or Python required!
                             * If macOS shows "Not Opened / Apple could not verify...":
                               - GUI: Click Done -> System Settings -> Privacy & Security -> Open Anyway.
                               - Terminal: xattr -cr "/path/to/Mini Evo Printer.app"
                               - Or 1-line install (no popup):
                                 curl -fsSL https://raw.githubusercontent.com/analogbits/Instax-Offline-Printer/main/macOS/install-macos.sh | bash -s -- evo
  2. mini-evo              — Standalone native macOS command-line binary.
                             Example: ./mini-evo --pin 1234 print photo.jpg
                             Test offline: ./mini-evo --simulator status
  3. Start-iPhone-WiFi-Bridge.command
                           — Hosts the studio on your home Wi-Fi (port 8766) so
                             an iPhone/iPad can edit in Safari and print via
                             your Mac's Bluetooth.
  4. install-cli.sh        — Installs `mini-evo` to /usr/local/bin.
  5. build.sh              — Rebuilds the app and CLI from Swift source.
