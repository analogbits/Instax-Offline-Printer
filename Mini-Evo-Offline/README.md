# 📸 Instax Mini Evo & Mini Evo 2 — 100% Offline Studio Suite

**Direct Phone → Camera Offline Printing, Remote Shutter, Full-Res `1600 × 600` microSD DCF Exporter & BLE/Wi-Fi Protocol Probe**

🚀 **Try the Mobile/Desktop Offline PWA Studio right now in your browser:**
👉 **[Launch Mini Evo Offline Studio (`analogbits.github.io/Instax-Offline-Printer/Mini-Evo-Offline/`)](https://analogbits.github.io/Instax-Offline-Printer/Mini-Evo-Offline/www/index.html)**
*(Includes a built-in **Virtual Mini Evo / Mini Evo 2 Hardware Simulator** so you can test the 10×10 dials, print lever, pairing handshake, and remote shutter immediately with zero hardware!)*

💾 **Direct Single-File Offline HTML Download:**
👉 **[⬇️ Download `MiniEvoPrinterWeb.html`](https://github.com/analogbits/Instax-Offline-Printer/releases/latest/download/MiniEvoPrinterWeb.html)** *(or click the blue **`⬇️ Download HTML`** button in the top bar of the live web app to save a standalone self-contained file)*

📱 **Download Native Android APK (Zero Computer Needed):**
👉 Grab **`Mini-Evo-Offline-Android.apk`** from [**Releases**](https://github.com/analogbits/Instax-Offline-Printer/releases) or the latest [**GitHub Actions Build Artifact**](https://github.com/analogbits/Instax-Offline-Printer/actions) to connect **directly from your Android phone to your camera** over Bluetooth LE 5.2 or Mini Evo 2 peer-to-peer Wi-Fi!

📖 **New to Pairing a Mini Evo or Mini Evo 2?**
👉 **[Read the Complete Step-by-Step Camera Setup, Pairing, Full-Res microSD & Troubleshooting Guide (`GUIDE.md`)](./GUIDE.md)** *(also built directly into the app via the top-right **`❓ Guide`** button for 100% offline field reference!)*

---

## ✨ Why a Dedicated Suite for Mini Evo & Mini Evo 2?

While standalone *Instax Link* printers accept open, unauthenticated Bluetooth connections, Fujifilm's hybrid rangefinder cameras—the **Instax Mini Evo (`BO-19`)** and **Instax Mini Evo 2 (`FI039`)**—introduce camera-specific capabilities and transport requirements:

1. **Direct Phone → Camera Native Transports (No Cloud, No Computer in Between):**
   * **Native Mobile BLE 5.2 (`@capacitor-community/bluetooth-le`):** Speaks directly to `CoreBluetooth` on iOS and `BluetoothGatt` on Android, including OS-level BLE bonding (`createBond`) and `BLE_CONNECT (0x01, 0x03)` **Pairing Registration** token/PIN persistence.
   * **Native Mini Evo 2 Direct Wi-Fi Plugin (`EvoWifiBridge`):** Programmatically joins `INSTAX-XXXXXXXX` 2.4 GHz peer-to-peer camera hotspots (`WifiNetworkSpecifier` on Android 10+, `NEHotspotConfiguration` on iOS) and streams framed packets over a raw TCP socket without dropping cellular data.
   * **Zero-Install Web Bluetooth Fallback:** Works directly inside Android Chrome/Edge/Brave, Desktop Chrome/Edge, and iOS Bluefy.
2. **🎛️ 10 × 10 Evo Expression Dials (All 100 Combinations Offline):**
   * **10 Lens Effects:** *Normal, Vignette, Soft Focus, Tilt Blur, Fisheye, Color Shift, Light Leak, Mirror, Double Exposure, Half-Frame* (+ Mini Evo 2 *Expanded View* framing).
   * **10 Film Effects:** *Normal, Vivid, Pale, Canvas Weave, Monochrome, Sepia, Yellow, Red, Blue, Retro 70s* (+ `instax-Rich` `0x00` vs `instax-Natural` `0x08` 3D-LUT hardware print mode).
3. **📸 Hybrid Remote Shutter & Live View (`SID 0x8A`):**
   * Trigger the physical camera shutter remotely (`LIVE_VIEW_TAKE_PICTURE 0x8A, 0x10`) with 2s / 5s / 10s self-timers, flash mode control, and 1-tap **Post-View Print** (`0x8A, 0x30`).
4. **💾 Full-Resolution `1600 × 600` Hardware Print (microSD DCF Exporter):**
   * Printing over Bluetooth caps exposure density at `800 × 600 dots`, whereas printing from the camera's **microSD slot** unlocks the full **`1600 × 600 dots`** optical print head!
   * Exports strict **Baseline DCT (`SOF0`) sRGB JPEGs** (`1920 × 2560` for Mini Evo 1; `1920 × 2560` or `3072 × 4096` 12.8 MP for Mini Evo 2) injected with authentic `FUJIFILM INSTAX mini Evo` EXIF metadata—either as individual `DSCF0001.JPG` files or a ready-to-unzip **`DCIM/100_FUJI/DSCF0001.JPG`** `.zip` bundle!
5. **🔬 Built-In Live BLE/Wi-Fi Protocol Probe:**
   * Enumerates all GATT services & characteristics on physical cameras, logs raw hex `Ab`/`aB` packets, sends custom framed commands with automatic checksums, and exports 1-tap JSON diagnostics—plus **🧪 0-Film Dry Run** mode (`0x10, 0x03`) so testing never wastes a single sheet of film.

---

## 🚀 Quick Start by Platform (Phone → Camera Directly)

### 🤖 1. Android Phone → Camera (Direct, Zero Computer)
* **Option A — Native Android App (`.apk`, Recommended):**
  1. Download `Mini-Evo-Offline-Android.apk` from [Releases](https://github.com/analogbits/Instax-Offline-Printer/releases) (or GitHub Actions artifacts) and install it on your phone.
  2. On your Mini Evo / Mini Evo 2, open `MENU → BLUETOOTH SETTINGS → PAIRING REGISTRATION` (delete any old phone registration if switching phones, and close the official Fujifilm app so it doesn't hold the 1-to-1 lock).
  3. Open **Mini Evo Offline**, go to **🔬 Connect/Probe**, enter the camera's pairing PIN if prompted, and tap **Connect**.
* **Option B — Zero-Install Browser:**
  * Open `https://analogbits.github.io/Instax-Offline-Printer/Mini-Evo-Offline/www/index.html` in **Android Chrome, Edge, or Brave**, select **🌐 Web Bluetooth**, and tap **Connect**.

### 🍎 2. iPhone / iPad Notice (Direct iPhone Browser → Camera Bluetooth Will NOT Work)
> [!WARNING]
> **Direct iPhone/iPad browser-to-camera Bluetooth printing will NOT work** because Apple disables Web Bluetooth (`navigator.bluetooth`) across all iOS browsers (Safari, Chrome, Edge, Brave, Firefox). Opening the Web Studio on an iPhone displays a prominent warning banner and blocks direct BLE connection attempts so it never fails silently.

* **Option A — Edit on iPhone + Print via Official App (No Computer):** Design collages, 10×10 dial effects & QR codes in the Web Studio, tap **⬇ Save 600×800 JPG** to Photos, and print via Fujifilm's *instax mini Evo* iOS app.
* **Option B — 2× Sharper USB-C microSD Export (`1600 × 600` Dots):** Export **`DCIM/100_FUJI.zip`** in **💾 Full-Res SD** to a microSD card and pull the camera's physical print lever.
* **Option C — At-Home Computer Wi-Fi Bridge:** Run `Start-Mini-Evo-iPhone-Bridge` (`python3 Mini-Evo-Offline/cli/instax_evo.py --serve`) on a Mac/Windows/Linux machine on your Wi-Fi so your computer handles the Bluetooth link for iPhone Safari.
* **Option D — Native Xcode Developer Build (`CoreBluetooth`):** On macOS with Xcode & CocoaPods, run `cd Mini-Evo-Offline && ./scripts/setup-ios.sh && npx cap open ios`.

### 💻 3. Native Desktop Applications (macOS, Windows & Linux)

Just like the main Instax Offline Printer suite, **Mini Evo & Mini Evo 2** includes dedicated zero-install standalone desktop apps, Python Tkinter GUIs, and native CLI binaries across all three desktop operating systems:

#### 🍏 macOS (`macOS/` — `Mini-Evo-Printer-macOS.zip`)
| Component | How to Run | Description |
| :--- | :--- | :--- |
| **`Mini Evo Printer.app`** | Double-click in Finder | **Native Swift macOS Desktop App.** Embeds the complete Mini Evo Studio with a direct native macOS `CoreBluetooth` + `Network.NWConnection` TCP hardware bridge (bypasses Apple's Safari/WebKit Web Bluetooth block!), custom rangefinder `.icns` icon, native camera discovery picker, and native Finder Open/Save dialogs. *1-line install (skips Gatekeeper popup):* `curl -fsSL https://raw.githubusercontent.com/analogbits/Instax-Offline-Printer/main/macOS/install-macos.sh \| bash -s -- evo` |
| **`mini-evo`** | `./mini-evo status` / `./mini-evo print photo.jpg` | **Standalone Native Swift CLI.** Zero Python or external runtime needed. Supports `scan`, `status`, `print` (`--dry-run`, `--natural`, `--pin`), `shutter` (`--post-print`), and `sd-export` (`--profile evo2_compat`). |
| **`Start-iPhone-WiFi-Bridge.command`** | Double-click in Finder | Hosts Mini Evo Studio on your home Wi-Fi (`http://192.168.1.x:8766`) so regular iPhone Safari can print via your Mac's Bluetooth. |
| **`install-cli.sh`** | `./install-cli.sh` | Installs `mini-evo` system-wide to `/usr/local/bin/mini-evo`. |

#### 🪟 Windows 10 / 11 (`Windows/`)
| Component | How to Run | Description |
| :--- | :--- | :--- |
| **`Mini-Evo-Printer.vbs`** *(Recommended)* | Double-click in Explorer | **Zero-Install Standalone Desktop App.** Opens immediately in a borderless native window with zero CMD popups using Windows 10/11's built-in Microsoft Edge engine and WinRT Bluetooth LE stack. No Python required! |
| **`Windows-Run.bat`** | Double-click in Explorer | Launches the native Python Tkinter desktop GUI (`MiniEvoPrinterGUI.pyw`) with automatic `bleak` & `pillow` check (falls back seamlessly to `Mini-Evo-Printer.bat` if Python is not installed). |
| **`Start-iPhone-WiFi-Bridge.bat`** | Double-click in Explorer | Hosts Mini Evo Studio on your LAN (`:8766`) for iPhone / iPad Safari printing via your PC's Bluetooth. |

#### 🐧 Linux (`Linux/` — BlueZ Fast-MTU)
| Component | How to Run | Description |
| :--- | :--- | :--- |
| **`Mini-Evo-Printer-Linux.sh`** *(Recommended)* | `./Mini-Evo-Printer-Linux.sh` | **Zero-Install Standalone Desktop App.** Launches in a borderless desktop window via Chromium, Chrome, Brave, or Edge with `--enable-features=WebBluetooth` automatically enabled. |
| **`linux-run.sh`** | `./linux-run.sh` | Launches `MiniEvoPrinterGUI.py` with automatic BlueZ 247-byte fast MTU negotiation (~5× faster BLE transfers on Linux). |
| **`install-linux.sh`** | `./install-linux.sh` | Installs BlueZ/Tkinter dependencies and adds **Mini Evo Offline Printer** (`mini-evo-printer.desktop`) to your Linux application menu. |
| **`Start-iPhone-WiFi-Bridge.sh`** | `./Start-iPhone-WiFi-Bridge.sh` | Hosts Mini Evo Studio on your LAN (`:8766`) for Firefox and iPhone / iPad Safari. |

---

### ⚡ 4. Command-Line Engine & Virtual Hardware Simulator (`cli/`)

Requires Python 3.9+ and Pillow (`pip install pillow bleak`):

```bash
# Query camera model, firmware, battery %, and remaining film (test offline with --simulator!)
python3 cli/instax_evo.py --simulator status

# 0-Film Dry Run print (streams 100% of JPEG chunks and cancels cleanly before exposure)
python3 cli/instax_evo.py --simulator print photo.jpg --dry-run --film vivid --caption "Tokyo '26"

# Real BLE Direct Print to physical camera (with optional PAIRING REGISTRATION PIN)
python3 cli/instax_evo.py --pin 1234 print photo.jpg --natural

# Trigger Remote Shutter + Instant Post-View Print
python3 cli/instax_evo.py shutter --flash 1 --post-print

# Export Full-Resolution (1600x600 hardware print) microSD DCIM/100_FUJI ZIP archive
python3 cli/instax_evo.py sd-export photo.jpg --profile evo2_13mp --number 1 --zip --out ./tmp
```

---

## 🧪 Running the Automated Test Suite

```bash
npm install
npm test
```

Verifies:
* `0x41 0x62` (`Ab`) / `0x61 0x42` (`aB`) binary packet framing, MTU fragmentation/reassembly, and modulo-256 checksums
* `BLE_CONNECT (0x01, 0x03)` Pairing Registration handshake and `SECURITY_CODE_ERROR (132)` rejection on invalid PINs
* Chunked `600 × 800` JPEG Direct Print & `0-Film Dry Run` over both in-memory ASIC simulation and real TCP sockets
* Remote Shutter (`0x8A, 0x10`) and Post-View Print (`0x8A, 0x30`) film counter state transitions
* Strict Baseline DCT (`SOF0`) sRGB JPEG encoding, `FUJIFILM` EXIF `APP1` header injection, `DCIM/100_FUJI/DSCFxxxx.JPG` ZIP generation, offline QR matrix rendering, and 100% HTML DOM ID parity

---

## 📖 Architecture & Protocol Specifications

* 👉 **[Full Mini Evo & Mini Evo 2 Protocol Reference (`PROTOCOL.md`)](./PROTOCOL.md)**
* 👉 **[Main Instax Offline Printer Suite (`../README.md`)](../README.md)**
* 👉 **[Contributing Guide (`../CONTRIBUTING.md`)](../CONTRIBUTING.md)**
* 👉 **[Security Policy (`../SECURITY.md`)](../SECURITY.md)**

---

## 📄 License & Acknowledgments

Special thanks to [**`u/seaem`**](https://www.reddit.com/user/seaem/) on Reddit for suggesting **Instax Mini Evo & Mini Evo 2** support!

Released under the [MIT License](../LICENSE). *Instax*, *Mini Evo*, and *Fujifilm* are trademarks of FUJIFILM Corporation; this project is an independent, community-built offline interoperability tool.
