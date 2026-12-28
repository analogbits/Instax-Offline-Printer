# 📸 Instax Offline Printer Suite

[![Latest Release](https://img.shields.io/badge/Latest_Release-Downloads_(.zip_%7C_.html)-22c55e?style=for-the-badge&logo=github&logoColor=white)](https://github.com/analogbits/Instax-Offline-Printer/releases/latest)
[![BLE Web App](https://img.shields.io/badge/BLE_Web_App-Link_Printers-3b82f6?style=for-the-badge&logo=googlechrome&logoColor=white)](https://analogbits.github.io/Instax-Offline-Printer/)
[![Mini Evo Studio](https://img.shields.io/badge/Hybrid_Studio-Mini_Evo_%26_Evo_2-d89166?style=for-the-badge&logo=android&logoColor=white)](https://analogbits.github.io/Instax-Offline-Printer/Mini-Evo-Offline/www/index.html)
[![Legacy Wi-Fi Web App](https://img.shields.io/badge/Legacy_Web_App-SHARE_SP--1%2F2%2F3-10b981?style=for-the-badge&logo=wifi&logoColor=white)](https://analogbits.github.io/Instax-Offline-Printer/Legacy-Instax-Printer/Web-WiFi-Offline/LegacyInstaxPrinterWeb.html)
[![Documentation](https://img.shields.io/badge/Docs-Full_Runbook-8b5cf6?style=for-the-badge&logo=readthedocs&logoColor=white)](DOCUMENTATION.md)

## 👋 Welcome

This is a free, open-source suite of apps for printing directly to **Fujifilm Instax printers and Mini Evo cameras** from your computer, phone, or browser — **100% offline**. There are no accounts, no cloud uploads, and no reliance on Fujifilm keeping its mobile apps alive forever.

Whether you want to print a single photo, build a multi-photo collage, run multiple printers side by side at a photobooth, or export straight from Lightroom Classic, Darktable, or Apple Photos, everything you need is right here.

### What to Do Next
1. **Pick your printer** in the table below (Link, Mini Evo, or older SHARE SP-1/2/3).
2. **Choose how you want to run it** (browser web app, downloadable offline `.html`, or desktop/mobile app).
3. **Follow the 3 quick checks before your first print**, then try a **0-Film Dry Run** if you want to test the connection without using film.

---

## 1️⃣ Step 1: Pick Your Printer

| Printer Family | Run in Browser *(Zero Install)* | Save Offline `.html` *(No Internet)* | Desktop / Mobile App |
| :--- | :--- | :--- | :--- |
| **Bluetooth Link Printers**<br>SQUARE Link • Link WIDE / WIDE 2<br>Mini Link 1 / 2 / 3 / Link+ | [🚀 **Open Web App**](https://analogbits.github.io/Instax-Offline-Printer/)<br><sub>Chrome, Edge, Brave, Opera</sub> | [⬇️ **`InstaxPrinterWeb.html`**](https://github.com/analogbits/Instax-Offline-Printer/releases/latest/download/InstaxPrinterWeb.html) | [macOS `.zip`](https://github.com/analogbits/Instax-Offline-Printer/releases/latest/download/Instax-Printer-macOS.zip) • [Windows](Windows/) • [Linux](Linux/) |
| **Hybrid Cameras**<br>Instax Mini Evo (`BO-19`)<br>Instax Mini Evo 2 (`FI039`) | [🚀 **Open Evo Studio**](https://analogbits.github.io/Instax-Offline-Printer/Mini-Evo-Offline/www/index.html)<br><sub>Chrome, Edge, Brave, Opera</sub> | [⬇️ **`MiniEvoPrinterWeb.html`**](https://github.com/analogbits/Instax-Offline-Printer/releases/latest/download/MiniEvoPrinterWeb.html) | [macOS `.zip`](https://github.com/analogbits/Instax-Offline-Printer/releases/latest/download/Mini-Evo-Printer-macOS.zip) • [Android APK](https://github.com/analogbits/Instax-Offline-Printer/releases/latest/download/Mini-Evo-Offline-Android.apk) • [Win/Linux](Mini-Evo-Offline/) • [Guide](Mini-Evo-Offline/GUIDE.md) |
| **Legacy Wi-Fi Printers**<br>Instax SHARE SP-1, SP-2 & SP-3<br><sub>(`192.168.0.251:8080`, default PIN `1111`)</sub> | [🚀 **Open Legacy Web App**](https://analogbits.github.io/Instax-Offline-Printer/Legacy-Instax-Printer/Web-WiFi-Offline/LegacyInstaxPrinterWeb.html)<br><sub>Any browser + local bridge</sub> | [⬇️ **`LegacyInstaxPrinterWeb.html`**](https://github.com/analogbits/Instax-Offline-Printer/releases/latest/download/LegacyInstaxPrinterWeb.html) | [macOS `.zip`](https://github.com/analogbits/Instax-Offline-Printer/releases/latest/download/Legacy-Instax-Printer-macOS.zip) • [Windows](Legacy-Instax-Printer/Windows/) • [Linux](Legacy-Instax-Printer/Linux/) |

> 💡 **Tip:** Inside every live web app above, you can also click the bright blue **`⬇️ Download Offline App (.html)`** button to save a single self-contained file you can double-click anytime offline. Or download everything in one archive: [📦 **Universal Offline Suite (`.zip`)**](https://github.com/analogbits/Instax-Offline-Printer/releases/latest/download/Instax-Printer-Offline-Backup.zip).

---

## 2️⃣ Step 2: Pick Your Device / OS

| Platform | Easiest Way to Start |
| :--- | :--- |
| **macOS** | Open the **Web App** in Chrome/Edge/Brave, **or** run the native Swift app (`Instax Printer.app`, `Mini Evo Printer.app`, or `Legacy Instax Printer.app`). See the Gatekeeper tip below if macOS blocks the first launch. |
| **Windows 10 / 11** | Double-click **`Instax-Printer.vbs`** (Link), **`Mini-Evo-Printer.vbs`** (Evo), or **`Legacy-Instax-Printer.bat`** (SP-1/2/3). Uses built-in Edge Web Bluetooth — no Python required. Optional Python GUIs (`*GUI.pyw`) are in the same folders. |
| **Linux** | Run **`./Instax-Printer-Linux.sh`**, **`./Mini-Evo-Printer-Linux.sh`**, or **`./Legacy-Instax-Printer-Linux.sh`**. Optional Tkinter GUIs & BlueZ CLI (`instax_printer.py`) are in the same folders. |
| **iPhone / iPad** | Apple blocks Web Bluetooth in Safari/iOS browsers. For **Link** printers: run `Start-iPhone-WiFi-Bridge` on your Mac/PC/Linux and scan the QR code in Safari, **or** use the free [Bluefy](https://apps.apple.com/app/bluefy-web-ble-browser/id1492822055) app on the go. For **SP-1/2/3**: connect to `INSTAX-XXXXXXXX` Wi-Fi and use Fujifilm's official app or the local bridge. |
| **Android** | Open the **Web App** in Chrome/Edge/Brave, or install the native [**Mini Evo Android APK**](https://github.com/analogbits/Instax-Offline-Printer/releases/latest/download/Mini-Evo-Offline-Android.apk). |
| **Photo Apps** | [Adobe Lightroom Classic & Darktable Plugin](Lightroom-Classic-Plugin/) • [Apple Photos Share & Companion Add-on](Apple-Photos-Addon/) |

<details>
<summary><b>🍏 macOS First-Launch Tip ("Apple could not verify…" / Gatekeeper)</b></summary>

Because these free open-source apps are not signed with a paid Apple Developer ID (\$99/yr), macOS blocks the first launch of a downloaded `.zip`. Pick any of these 3 easy fixes:

1. **1-Line Terminal Install (no popup, installs to `/Applications`):**
   * **BLE Link (`Instax Printer.app`):**
     ```bash
     curl -fsSL https://raw.githubusercontent.com/analogbits/Instax-Offline-Printer/main/macOS/install-macos.sh | bash
     ```
   * **Legacy SP-1/2/3 (`Legacy Instax Printer.app`):**
     ```bash
     curl -fsSL https://raw.githubusercontent.com/analogbits/Instax-Offline-Printer/main/macOS/install-macos.sh | bash -s -- legacy
     ```
   * **Mini Evo / Evo 2 (`Mini Evo Printer.app`):**
     ```bash
     curl -fsSL https://raw.githubusercontent.com/analogbits/Instax-Offline-Printer/main/macOS/install-macos.sh | bash -s -- evo
     ```
   * **All three at once:** replace `evo` with `all`.
2. **No Terminal:** Click **Done** → open **System Settings → Privacy & Security** → scroll to the blocked app → click **Open Anyway**. *(Or run `xattr -cr "/path/to/AppName.app"`.)*
3. **Zero Warnings Ever:** Use the **Web App** in Chrome/Edge/Brave or download the standalone **`.html`** file above.

</details>

---

## 3️⃣ Step 3: Before Your First Print

1. **Update printer firmware first** (especially **Instax Link WIDE**): factory firmware `0100` has a known BLE buffer bug that causes prints to hang midway. Open Fujifilm's official app once → **Settings → Firmware Update** → install `0101` or newer.
2. **Turn OFF Bluetooth on your phone / tablet:** Instax printers only allow **one** active Bluetooth connection at a time. If your phone is connected, the printer hides itself from your computer. Power-cycle the printer once phone Bluetooth is off.
3. **Buying a secondhand SHARE SP-1/2/3?** If the Wi-Fi PIN (`1111`) was changed, hold **REPRINT** while powering on to reset the printer back to `1111`.

---

## ✨ Why Use This Suite?

* **🔒 100% Offline & Private:** Zero cloud, accounts, or telemetry. Talks straight to your printer over BLE GATT or Wi-Fi Direct (`192.168.0.251:8080`).
* **📸 Multi-Printer Fleet & Photobooth Mode (`v2.3.0`):** Connect multiple printers at once in a single window (`SQUARE Link`, `Mini Link+`, `Link WIDE`, `Mini Evo`), save custom booth nicknames with auto-reconnect, and auto-failover to another ready printer when one is busy or hits `0/10` film.
* **🧪 0-Film Dry Run:** Test the full Bluetooth / Wi-Fi image transfer without exposing or ejecting any film — works even with an empty cartridge.
* **🎨 Full Creative Studio Built In:** Multi-photo collages (up to 9 photos), scannable QR badges, 18 frames, doodle stickers, custom banners, analog film emulation presets, and 12 visual manipulation filters.

---

## 📚 Detailed Guides & Reference (Click to Expand)

<details>
<summary><b>🎨 Creative Studio (Collages, QR Badges, Analog FX, Stickers, Frames & 12 Filters)</b></summary>

### Multi-Photo Collage Studio (Up to 9 Photos)
* **11 Layouts:**
  * **2 Photos:** Vertical Split (50/50), Horizontal Split
  * **3 Photos:** 3 Vertical WIDE Stripes, Hero + 2 Stacked, Top Banner + 2 Columns
  * **4 Photos:** 2×2 Grid, 4 Vertical Photo-Booth Strips
  * **6 Photos:** 3×2 Panoramic Grid
  * **8 Photos:** 4×2 Grid
  * **9 Photos:** 3×3 Grid
* **Matte Border Spacing:** Adjustable gap from `0 px` (flush) to `32 px` (classic white matte).

### Rich QR Code Badges
* Encode URLs, text messages, Wi-Fi credentials, locations, or phone numbers.
* **5 Positions:** Bottom-Right, Bottom-Left, Top-Right, Top-Left, or Bottom-Center.
* **3 Styles:** Translucent Glass, Solid White, or Dark Vignette.
* Available in all web apps, desktop GUIs, Lightroom/Darktable plugins, and CLI (`--qr <text>`).

### Stickers, Custom Banners & 18 Decorative Frames *(100% Procedural Vector Art)*
* **Interactive Free Canvas Dragging:** Click/touch and drag photos, stickers, watermarks, or banners directly on the canvas with **Drag Target Focus** (`Auto`, `Photo`, `Sticker`, `Banner`), live X/Y sliders (`-1.0` to `+1.0`), scale (`0.10×` to `2.50×`), opacity (`10%–100%`), and rotation (`-180°` to `+180°`).
* **Custom Banner Maker:** 6 styles (**Ribbon**, **Calligraphy Underline**, **Frosted Pill**, **Vintage Luggage Tag**, **Postal Stamp**, **Triangle Bunting**) with custom text, icons, and color pickers.
* **Doodle & Emoji Stickers:** Romance/Love (*love* calligraphy, *forever* ribbon, winged heart, wax-seal envelope, infinity heart), Seasonal/Celebration (birthday cake, holiday wreath, Christmas tree, Halloween ghost, beach flip-flops), plus Party, Travel, Nature, and Retro packs — or upload any custom **PNG/JPG/WebP logo or watermark**.
* **18 Decorative Frames:** Classic White, Obsidian Black, Rainbow Spectrum, Sunset Ombre, 35mm Film Sprockets, Metallic Gold, Rose Gold, Pastel Candy, Scalloped Postage Stamp, Baroque Filigree Lace, Wedding Botanical, Stained Glass Mosaic, Golden Bokeh, Night Sky Fireworks, Hanging Hearts Garland, Pine & Berry Garland, Autumn Leaves, and Borderless.

### Analog Creative FX & Film Emulation Presets
* **Presets:** Default / Base (No Effects), Polaroid SX-70, Polaroid 600, Polaroid I-Type, Polaroid Spectra, 1970s Golden Vintage, 1980s Retro Flash Pop, 1990s Disposable, 1960s Silver Halide B&W, Instax Standard / Neutral (`0x00`), Instax Rich (`0x00`, +18% sat / +8% contrast), Instax Natural (`0x08`, 3D-LUT soft rolloff), Instax Monochrome, and Instax Warm Sepia.
* **Controls:** Warmth (`-1.0` to `+1.0`), Lens Vignette (`0–100%`), 4 Light Leak behaviors (Red Film Burn, Golden Sunburst, Sunset Glow, Prismatic Rainbow across 8 placements), Silver Halide Film Grain, deterministic Dust/Scratches/Wear, Vintage 90s LED Date Stamp, **🎲 Surprise Me!**, and bi-directional cross-tab sync.

### 12 Advanced Visual Manipulation Filters (`v2.1.0`)
* **Optical / Chemical Darkroom:** Solarisation (Sabattier), False-Colour Infrared (Aerochrome), Cross-Processing (X-Pro), Duotone (Cyanotype), Split-Toning (Amber/Teal).
* **Digital / Scan Artifacts:** Floyd-Steinberg & Bayer Dithering, Chromatic Aberration (Prism Split), CRT Scanline Glitch, Pixelation / Retro 8-Bit.
* **Matrix Convolutions:** Sobel Edge Detection / Neon Glow, Emboss / Bas-Relief.

</details>

<details>
<summary><b>🖨️ Supported Printer Models & Technical Specs</b></summary>

| Model | Connection Protocol | Resolution | Payload Format & Notes | Aspect |
| :--- | :--- | :--- | :--- | :--- |
| **Instax SQUARE Link** | BLE (GATT) | `800 × 800 px` | JPEG (`≤ 60 KB`, `900 B` chunks) | 1:1 Square |
| **Instax Link WIDE / WIDE 2** | BLE (GATT) | `1260 × 840 px` | JPEG (`≤ 110 KB`, `1800 B` chunks) — *fw v0101+ required* | 3:2 Landscape |
| **Instax Mini Link 1 / 2** | BLE (GATT) | `600 × 800 px` | JPEG (`≤ 60 KB`, `600 B` chunks) | 3:4 Portrait |
| **Instax Mini Link 3 / Link+** | BLE (GATT) | `600 × 800 px` | JPEG (`≤ 54 KB`, `600 B` chunks) | 3:4 Portrait |
| **Instax Mini Evo (`BO-19`)** | BLE GATT (`0x01,0x03`) / microSD DCF | `600 × 800` (BLE)<br>`1920 × 2560` (DCF) | Baseline JPEG (`900 B` chunks) / `DCIM/100_FUJI/DSCFxxxx.JPG` | 3:4 Portrait |
| **Instax Mini Evo 2 (`FI039`)** | BLE 5.2 + P2P Wi-Fi / microSD DCF | `600 × 800` (BLE)<br>`3072 × 4096` (DCF) | Baseline JPEG (`900 B` chunks) / `DCIM/100_FUJI/DSCFxxxx.JPG` | 3:4 Portrait |
| **Instax SHARE SP-1 / SP-2** | Wi-Fi Direct (`192.168.0.251:8080`) | `600 × 800 px` | Planar RGB (`1,440 KB`, `24 × 60 KB` segments) | 3:4 Portrait |
| **Instax SHARE SP-3 SQUARE** | Wi-Fi Direct (`192.168.0.251:8080`) | `800 × 800 px` | Planar RGB (`1,920 KB`, `32 × 60 KB` segments) | 1:1 Square |

</details>

<details>
<summary><b>🧪 Safe Testing (0-Film Dry Run, Hardware Ping & Test Image Generator)</b></summary>

* **Dry Run Mode:** Streams 100% of real image packets so the printer ASIC validates everything in RAM, then sends `PRINT_IMAGE_DOWNLOAD_CANCEL` (`0x10, 0x03` on BLE) or `CMD_RESET` (`0x50` on Wi-Fi Direct). Zero film exposed or ejected — works even at `0/10` film.
* **Hardware Ping & LED Test:** Reads firmware, battery, and film count, and pulses the front LED (`instax-square ping` or `⌘D` in the macOS app).
* **Test Image Generator** *(contributed by [@orangekittysoftware](https://github.com/orangekittysoftware))*:
  ```bash
  bin/test-image-maker.sh --app mac --format square
  ```
  Requires Bash 3+, Git, and ImageMagick (`magick`). Supports `--app win|mac|linux|lrcplugin|dtplugin` and `--format square|wide|mini`. Output is written to `tmp/test-images/test-image-FORMAT-APP-CODEVERSION.jpg`.

</details>

<details>
<summary><b>🔌 Plugins & Integrations (Lightroom Classic, Darktable & Apple Photos)</b></summary>

* **Adobe Lightroom Classic (`Lightroom-Classic-Plugin/Instax-Printer.lrplugin`):** Works on macOS & Windows. Use **File → Plug-in Extras → Print to Instax…** or **Export To: Instax Offline Printer**. Supports BLE Link, SHARE SP-1/2/3, Collages, QR codes, Captions, and 0-Film Dry Run.
* **Linux Darktable (`Lightroom-Classic-Plugin/Linux-Darktable-Plugin/instax_darktable.lua`):** Adds *Instax Offline Printer (BLE & Wi-Fi Direct)* directly to Darktable's Export module.
* **Apple Photos (`Apple-Photos-Addon/`):**
  * **Share Menu:** Select photos in Apple Photos → **Share → Instax Printer** (or **Legacy Instax Share**).
  * **Edit With:** Right-click a photo → **Edit With → Instax Printer**.
  * **1-Click Helper:** `Print from Apple Photos.app` or in-app `+ Apple Photos / iCloud` (`⌘ + Shift + I`).

</details>

<details>
<summary><b>💡 Troubleshooting & FAQ</b></summary>

**Q: Do I need Chrome for Bluetooth? What about Wi-Fi printers?**
* **BLE Link & Mini Evo:** Yes — Safari and Firefox do not support Web Bluetooth. Use **Chrome, Edge, Brave, or Opera** (or **Bluefy** on iPhone, or the local Wi-Fi Bridge for regular Safari).
* **Legacy SP-1/2/3:** Use **any browser** alongside `legacy_web_bridge.py`, or run the native desktop apps (`Legacy Instax Printer.app`, `Legacy-Instax-Printer.bat`, or `Legacy-Instax-Printer-Linux.sh`).

**Q: How do I run the SP-2 app on Windows 10? It won't connect to my secondhand SP-2.**
* Open `Legacy-Instax-Printer/Windows/Legacy-Instax-Printer.bat` (it auto-detects Python or falls back to Edge/Chrome opening `LegacyInstaxPrinterWeb.html`).
* Join your PC's Wi-Fi to **`INSTAX-XXXXXXXX`** first (default PIN **`1111`**). If a previous owner changed the PIN, hold **REPRINT** while powering on the SP-2 to reset it back to `1111`.

**Q: Why does my Instax Link WIDE stall or drop midway through a print?**
* Original factory firmware **`0100`** has a BLE buffer overflow bug. Update to **`0101`** or newer via Fujifilm's official *instax Link WIDE* app once, then come back to this offline suite.

**Q: Why do the web apps sometimes use a local bridge (`instax_wifi_bridge.py` / `legacy_web_bridge.py`)?**
* Browsers sandbox JavaScript and block raw TCP sockets (`192.168.0.251:8080`) and iOS Safari Bluetooth. The local bridge acts as a safe, offline translator on your own computer.

**Q: Printer LED blinks or refuses to show up:**
* Turn OFF Bluetooth on your phone/tablet (Instax BLE printers only allow **one** active connection at a time), then turn the printer off and back on.

**Q: Dry Run succeeds, but physical print won't eject:**
* Ejecting film requires peak current — charge the battery above **20%** and make sure the rear film door is clicked firmly shut.

</details>

<details>
<summary><b>📂 Repository Folder Map (What's Where)</b></summary>

| Folder / File | Who It's For |
| :--- | :--- |
| **`Web-Bluetooth-Offline/`** | Standalone HTML web app for BLE Link printers (SQUARE, WIDE, Mini Link) |
| **`Mini-Evo-Offline/`** | Mini Evo & Mini Evo 2 web app, standalone HTML, Android APK, iOS project, macOS/Win/Linux apps & [`GUIDE.md`](Mini-Evo-Offline/GUIDE.md) |
| **`Legacy-Instax-Printer/`** | SHARE SP-1, SP-2 & SP-3 Wi-Fi Direct apps (macOS, Windows, Linux, Web) |
| **`macOS/` • `Windows/` • `Linux/`** | Native desktop apps, zero-install launchers, CLI tools & iPhone Wi-Fi Bridge scripts |
| **`Lightroom-Classic-Plugin/`** | Adobe Lightroom Classic & Linux Darktable export plugins |
| **`Apple-Photos-Addon/`** | macOS Photos Share menu extension & 1-click helper |
| **`Instax-Printer-Offline-Backup.zip`** | All-in-one downloadable offline archive |
| **`DOCUMENTATION.md` • `CODE_WALKTHROUGH.md`** | Deep technical protocol specs, diagrams & annotated source guide |
| *`.github/`, `.devcontainer/`, `ci/`, `bin/`, `test_*.py`* | Developer tooling, CI workflows & automated test suites |

</details>

---

## 📖 Documentation

* **[Full Software Documentation & Operational Runbook (`DOCUMENTATION.md`)](DOCUMENTATION.md)** — protocol specs, BLE GATT & `ISTX` framing, planar RGB math, and troubleshooting trees.
* **[Developer Code Walkthrough (`CODE_WALKTHROUGH.md`)](CODE_WALKTHROUGH.md)** — annotated source guide.
* **[Mini Evo & Mini Evo 2 Step-by-Step Guide (`Mini-Evo-Offline/GUIDE.md`)](Mini-Evo-Offline/GUIDE.md)** — pairing, microSD DCF printing, and camera workflow.

---

## 🙏 Contributors & Acknowledgments

Special thanks to everyone who contributed ideas, testing, and code:

* **[Clinton Wolfe (`@clintoncwolfe`)](https://github.com/clintoncwolfe)** (`u/wolf-in-tuxedo`) — [PR #1](https://github.com/analogbits/Instax-Offline-Printer/pull/1): Adobe Lightroom Classic plugin request, Mini Link 3 testing, `LrExportSession` fixes, generic `INSTAX-` prefix matching, and `InstaxCLIHelper.app` macOS TCC helper.
* **[@orangekittysoftware](https://github.com/orangekittysoftware)** — [PR #2](https://github.com/analogbits/Instax-Offline-Printer/pull/2): Cross-platform `bin/test-image-maker.sh` test card generator.
* **[@7eks](https://github.com/7eks)** — [PR #4](https://github.com/analogbits/Instax-Offline-Printer/pull/4): Cross-platform Tk file dialog filters, BlueZ BLE MTU negotiation (~5× faster Linux uploads), and CLI non-print subcommand fix.
* **`u/pola-dude`** — Suggested and tested **Legacy Instax Printer** (`SP-1`, `SP-2` & `SP-3` Wi-Fi Direct).
* **[`u/seaem`](https://www.reddit.com/user/seaem/)** — Suggested **Instax Mini Evo & Mini Evo 2** hybrid camera support (`v2.2.0`).
* **[`u/Rare_Membership4081`](https://www.reddit.com/user/Rare_Membership4081/)** — Suggested **Multi-Printer Fleet Management, Remembered Printers, 1-Click Switching & Auto-Reconnect** (`v2.3.0`) for photobooth workflows.
