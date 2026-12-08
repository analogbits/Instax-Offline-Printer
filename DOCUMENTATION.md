# 📘 Instax Offline Printer Suite — Comprehensive Software Documentation & Runbook
**Universal 100% Offline Printing for macOS, Windows, Linux, Web, Android, and iOS**  
*Document Version: 2.2.0 • Repository Release: v2.2.0*

> 🔬 **Developer Notice**: For line-by-line annotated source code breakdowns, reverse-engineered protocol math, and function-level explanations, see the companion document:  
> 👉 **[Code Walkthrough & Developer Reference Manual (`CODE_WALKTHROUGH.md`)](CODE_WALKTHROUGH.md)**

---

## 📑 Table of Contents
1. [Document Overview & Scope](#1-document-overview--scope)
2. [System Objectives & Core Capabilities](#2-system-objectives--core-capabilities)
   - 2.1 [Core Objectives & Privacy Philosophy](#21-core-objectives--privacy-philosophy)
   - 2.2 [Supported Features & Functional Matrix](#22-supported-features--functional-matrix)
   - 2.3 [Performance & Reliability Targets](#23-performance--reliability-targets)
3. [Architecture & Design Documentation](#3-architecture--design-documentation)
   - 3.1 [High-Level System Topology](#31-high-level-system-topology)
   - 3.2 [Modern BLE Link Subsystem Architecture](#32-modern-ble-link-subsystem-architecture)
   - 3.3 [Legacy Wi-Fi Direct SHARE Subsystem Architecture](#33-legacy-wi-fi-direct-share-subsystem-architecture)
   - 3.4 [Dual-Radio Local Wi-Fi Bluetooth Bridge (iOS Safari Engine)](#34-dual-radio-local-wi-fi-bluetooth-bridge-ios-safari-engine)
   - 3.5 [State Machine & Sequence Diagrams](#35-state-machine--sequence-diagrams)
   - 3.6 [Architecture Decision Records (ADRs)](#36-architecture-decision-records-adrs)
4. [Technical Documentation](#4-technical-documentation)
   - 4.1 [Hardware Communication Protocols & Packet Encoders](#41-hardware-communication-protocols--packet-encoders)
     - 4.1.1 [Bluetooth Low Energy (GATT) Protocol Engine](#411-bluetooth-low-energy-gatt-protocol-engine)
     - 4.1.2 [Wi-Fi Direct TCP Socket Protocol Engine (SP-1, SP-2, SP-3)](#412-wi-fi-direct-tcp-socket-protocol-engine-sp-1-sp-2-sp-3)
   - 4.2 [Image Processing, Color Science & Planar RGB Matrices](#42-image-processing-color-science--planar-rgb-matrices)
   - 4.3 [Offline Camera-Scannable QR Code Engine](#43-offline-camera-scannable-qr-code-engine)
   - 4.4 [CLI & REST API Reference](#44-cli--rest-api-reference)
   - 4.5 [Automated Test Suite & Interactive Robot Verification](#45-automated-test-suite--interactive-robot-verification)
5. [User Documentation & Runbook](#5-user-documentation--runbook)
   - 5.1 [Prerequisites & Critical Hardware Requirements](#51-prerequisites--critical-hardware-requirements)
   - 5.2 [Platform Runbooks & Quickstart Tutorials](#52-platform-runbooks--quickstart-tutorials)
     - 5.2.1 [macOS Native App & Terminal Binaries](#521-macos-native-app--terminal-binaries)
     - 5.2.2 [Windows Zero-Install Desktop App & Python GUI](#522-windows-zero-install-desktop-app--python-gui)
     - 5.2.3 [Linux Desktop App, CLI & System Menu Integration](#523-linux-desktop-app-cli--system-menu-integration)
     - 5.2.4 [Web Studio & iPhone / iPad Safari Printing](#524-web-studio--iphone--ipad-safari-printing)
     - 5.2.5 [Adobe Lightroom Classic & Darktable Plugins](#525-adobe-lightroom-classic--darktable-plugins)
   - 5.3 [Operational Runbook & Troubleshooting Matrix](#53-operational-runbook--troubleshooting-matrix)
6. [Product Positioning & Market Analysis](#6-product-positioning--market-analysis)
   - 6.1 [Comparison: Official Mobile App vs Instax Offline Suite](#61-comparison-official-mobile-app-vs-instax-offline-suite)
   - 6.2 [Privacy, Security & Environmental Archival Benefits](#62-privacy-security--environmental-archival-benefits)
7. [Docs as Code & Release Engineering](#7-docs-as-code--release-engineering)
   - 7.1 [Continuous Integration & CodeQL Workflow](#71-continuous-integration--codeql-workflow)
   - 7.2 [Packaging & Distribution Pipeline](#72-packaging--distribution-pipeline)
   - 7.3 [Maintenance & Extension Guide](#73-maintenance--extension-guide)

---

## 1. Document Overview & Scope

### 1.1 Purpose
This software engineering document serves as the canonical technical reference manual, architectural specification, user guide, and operational runbook for the **Instax Offline Printer Applications Suite**, providing complete coverage across system architecture, communication protocols, technical algorithms, end-user operations, and release workflows.

### 1.2 System Scope
The suite provides an independent, reverse-engineered, 100% offline desktop and web-based driver ecosystem for both modern Bluetooth Low Energy (BLE) and legacy Wi-Fi Direct instant photo printers manufactured by Fujifilm.

#### Supported Hardware Matrix
| Generation | Connection Medium | Models Supported | Print Media Format | Target Canvas Resolution |
| :--- | :--- | :--- | :--- | :--- |
| **Modern Link Series** | Bluetooth Low Energy (BLE GATT) | Instax SQUARE Link<br>Instax Link WIDE & WIDE 2<br>Instax Mini Link 1, 2, 3 & Link+ | SQUARE (62×62 mm)<br>WIDE (99×62 mm)<br>Mini (46×62 mm) | 800 × 800 px (1:1)<br>1260 × 840 px (3:2)<br>600 × 800 px (3:4) |
| **Hybrid Evo Camera Series** | BLE 5.2 GATT (`0x01,0x03` Pairing)<br>P2P 2.4 GHz Wi-Fi Socket<br>microSD DCF (`DCIM/100_FUJI/`) | Instax Mini Evo (`BO-19`)<br>Instax Mini Evo 2 (`FI039`) | Mini (46×62 mm) | 600 × 800 px (BLE Direct Print)<br>1920 × 2560 px / 3072 × 4096 px (Full-Res `1600×600` DCF) |
| **Legacy SHARE Series** | Wi-Fi Direct (TCP 8080 Socket) | Instax SHARE SP-1<br>Instax SHARE SP-2<br>Instax SHARE SP-3 SQUARE | Mini (SP-1 / SP-2)<br>SQUARE (SP-3) | 600 × 800 px (SP-1 / SP-2)<br>800 × 800 px (SP-3) |

---

## 2. System Objectives & Core Capabilities

### 2.1 Core Objectives & Privacy Philosophy
1. **Zero External Dependency (100% Offline)**: Guarantee continuous operation with zero telemetry, zero cloud backends, zero user accounts, and zero internet connection requirements.
2. **Permanent Archival Longevity**: Protect consumer hardware investment against future obsolescence, operating system updates, or discontinuation of vendor mobile apps.
3. **Film Preservation (Zero-Waste Philosophy)**: Eliminate accidental film consumption caused by misframing, color clipping, or communication errors through **0-Film Dry Run verification** and accurate print simulators.
4. **Universal Cross-Platform Parity**: Provide identical printing capabilities across macOS, Windows 10/11, Linux distributions, web browsers, and iOS devices.

### 2.2 Supported Features & Functional Matrix
- **BLE Device Discovery & Pairing**: Scans and discovers Instax BLE Link printers advertising service UUID `70954782-2d83-473d-9e5f-81e1d02d5273` without requiring OS-level system Bluetooth PIN pairing, plus dedicated `BLE_CONNECT (0x01, 0x03)` Pairing Registration, persistent 4-byte client tokens, camera LCD PIN verification, and `SECURITY_CODE_ERROR (132)` handling for **Instax Mini Evo (`BO-19`)** and **Instax Mini Evo 2 (`FI039`)** in [`Mini-Evo-Offline/PROTOCOL.md`](Mini-Evo-Offline/PROTOCOL.md).
- **Hybrid Camera Remote Shutter & Full-Res microSD DCF Exporter**: Supports `LIVE_VIEW_* / REMOTE_SHUTTER (SID 0x8A)` commands, native Capacitor Android/iOS mobile BLE + peer-to-peer Wi-Fi (`EvoWifiBridge`), and strict Baseline DCT (`SOF0`) sRGB `DCIM/100_FUJI/DSCFxxxx.JPG` EXIF generation unlocking **1600 × 600 dots** native optical print resolution on Mini Evo & Mini Evo 2.
- **Wi-Fi Direct TCP Handshake**: Establishes TCP client socket connections to `192.168.0.251:8080` (or user-defined gateway) and authenticates using 4-digit PIN (default `1111`).
- **Telemetry Polling**: Queries and displays real-time printer metrics: battery level, AC charging status, and remaining film count (0–10).
- **0-Film Dry-Run Mode**: Non-destructive verification toggle that validates all packet payload construction, image transformations, and socket transmission while halting before physical ejection.
- **Planar RGB Scanline Encoding**: For legacy SHARE printers, transforms arbitrary image formats into 90° clockwise scanline-oriented planar RGB bitstreams formatted into 24 segments (SP-1/SP-2) or 32 segments (SP-3).
- **BLE JPEG Chunking**: For BLE Link printers, encodes images into baseline JPEG structures and chunks payloads into model-specific BLE packets (600 B Mini, 900 B SQUARE, 1800 B WIDE) with sequential 32-bit sequence IDs and inverted modulo-256 checksums.
- **Local Wi-Fi Bluetooth Bridge**: Local dual-radio HTTP daemon (`instax_wifi_bridge.py` / `legacy_web_bridge.py`) that serves the canonical offline web studio over LAN and bridges REST print calls to physical hardware.
- **Artistic Simulation & Visual Manipulation Filters**: Complete suite of visual manipulation effects across three broad categories:
  - *Optical & Chemical Darkroom Processes*: Solarisation (Sabattier tone reversal with Mackie line edge highlights), False-Colour Infrared (Aerochrome EIR foliage chlorophyll swap to vivid crimson/magenta), Cross-Processing (X-Pro slide-film in C-41 chemistry with lime-green shadows and magenta highlights), Duotone Cyanotype (Prussian Blue `#0B2545` to warm paper white `#FAF8F5`), and Cinema Split-Toning (Golden Amber highlights `#FFB74D` with deep Teal shadows `#00485C`).
  - *Digital Hardware & Scan Artifacts*: 1-Bit Ordered Dithering (4×4 Bayer matrix replicating vintage 1-bit Macintosh and Game Boy tactile textures), Chromatic Aberration (horizontal RGB prism dispersion with red/blue silhouette fringing), CRT Scanlines & Triad Phosphor Mask (alternating cathode-ray raster lines with subpixel phosphor dot matrix glow), and Pixel Sorting (horizontal luminance-band glitch sorting with feathered digital melt decay).
  - *Algorithmic & Structural Matrix Filters*: Posterisation (4-tone silkscreen gradient quantization), Sobel Edge Detection (3×3 spatial gradient convolution yielding a glowing neon cyan blueprint on midnight navy), Binarised Thresholding (1-bit high-contrast stencil/zine linework), and Embossing (directional 3×3 bas-relief convolution mimicking stamped sheet metal and carved stone).
  - *Standard Film Presets*: Original Natural, Fujifilm Intelligence Contrast, Rich B&W Monochrome, Vintage Sepia, Cool Fade, and Vivid Velvia saturation.
- **Adaptive Window Sizing for Small & Laptop Displays**: Native desktop applications (`Instax Printer.app` and `Legacy Instax Printer.app`) dynamically constrain layout to a flexible minimum of 1040×680 (ideal 1240×840) with responsive scrolling sidebars, ensuring flawless usability on 13-inch MacBook laptops and scaled portable displays without clipping controls or overflow.
- **Multi-Photo Collage Engine**: Composes multi-photo layouts (Single, 2-Up Vertical, 2-Up Horizontal, 3-Photo Grid, 4-Photo 2×2 Grid, and 6-Photo Contact Sheet) with adjustable gutter spacing.
- **Embedded Offline QR Generator**: Generates fully compliant Reed-Solomon QR codes (Error Correction Level M) embedded directly into canvas rendering across 5 positions and 3 card badge styles without network CDNs.
- **Virtual Hardware Simulator**: Integrated virtual Wi-Fi Direct socket server emulation (`VirtualInstaxShareServer`) on port 18080 for testing and software verification without physical printers.
- **One-Click Launchers**: Native 1-click launchers for macOS (`.app` and `.command`), Windows (`.vbs` and `.bat`), and Linux (`.sh` and `.desktop`).
- **Analog Creative FX & Film Emulation Engine**: Renders analog instant film creative effects: color warmth/temperature (-1.0 Cool Blue to +1.0 Golden Amber), radial lens vignette, analog light leaks (Red Film Burn, Golden Sunburst Flare, Sunset Coral & Rose, Prismatic Rainbow Spectrum) with 8-direction placement, silver halide tactile film grain, physical wear (dust motes, curved fibers, hairline scratches, chemical roller pressure mark), vintage glowing LED digital date stamps (Amber Gold, Ruby Red, Emerald Green, Crisp White), and a 1-click "Surprise Me!" retro randomizer.
- **Instant Film Emulation Presets & Cross-Tab Synchronization**: 13-preset emulation catalog including `Default / Base (No Effects)` (pure 1:1 image pass-through with Standard / Neutral profile), Polaroid (SX-70, 600, I-Type, Spectra), Vintage Eras (1970s Golden Vintage, 1980s Retro Flash Pop, 1990s Point & Shoot, 1960s Monochrome Silver Halide), and Instax Profiles (Standard / Neutral, instax-Rich, instax-Natural 3D-LUT, Instax Monochrome, Instax Warm Sepia). Selecting any preset automatically synchronizes print mode, filter presets, exposure controls, and analog FX across Color/Filters and Analog FX tabs with bi-directional manual customization tracking.
- **Hand-Drawn Doodle Stickers, Emojis & Procedural Frames**: Complete creative overlays studio including hand-drawn vector doodle stickers (crowns, hats, glasses, arrows, stars, hearts, coffee), standard emoji stamps, user watermark/logo uploads, and 10 procedural decorative frames (Classic White, Obsidian Black, 35mm Sprockets, Gold Foil, Rose Gold, Rainbow, Sunset, Pastel Candy, Postage Stamp) rendered with zero external network or image dependencies.
- **Custom Banner Maker & Stylized Typography**: Renders custom text/emoji banners in 6 distinct styles (Ribbon, Pennant / Flag, Modern Pill, Vintage Label, Masking Tape, Speech Bubble) across 8 curated palettes with dynamic typography scaling and positioning.
- **Interactive Canvas Free Move & Target Focus Dragging**: Real-time on-canvas dragging (mouse and touch) for photo panning, sticker placement, and banner movement with smart hit-testing, Drag Target Focus mode selector (`Auto`, `Photo Pan`, `Sticker Move`, `Banner Move`), and bi-directional slider coordinate synchronization.
- **Headless JSC Engine Test Automation**: Test automation verifies Web Studio JavaScript syntax and runtime execution using headless JavaScriptCore (`jsc`) engine and W3C-compliant `HTMLParser` tokenization to guarantee zero syntax regressions and strict CodeQL compliance.

### 2.3 Performance & Reliability Targets
- **Zero Network Calls**: Application binaries and HTML web studios make zero HTTP/HTTPS requests to external hosts; all libraries are bundled inline or locally.
- **Low Latency**: Image processing, resizing, and planar encoding complete in under 500ms on modern multicore hardware.
- **Memory Footprint**: GUI applications consume under 120 MB RAM during normal operation.
- **Cross-Platform Portability**: Core Python engines execute identically across Python 3.8+ on macOS (Apple Silicon & Intel), Windows 10/11, and Linux (x86_64, aarch64, Raspberry Pi OS).
- **Socket & State Machine Resilience**: Network drops or Bluetooth packet timeouts trigger automatic socket teardown, clear internal state machines, and notify users via graphical status bars and debug logs.

---

## 3. Architecture & Design Documentation

### 3.1 High-Level System Topology

```mermaid
flowchart TD
    subgraph Clients["User Interaction Layer"]
        A1["macOS Swift Desktop App<br>(Instax Printer.app)"]
        A2["Windows Standalone App<br>(Instax-Printer.vbs)"]
        A3["Linux Standalone App<br>(Instax-Printer-Linux.sh)"]
        A4["Universal Web Studio<br>(InstaxPrinterWeb.html)"]
        A5["Adobe Lightroom Classic<br>& Darktable Plugins"]
        A6["iPhone / iPad Safari<br>(Camera Roll Browser)"]
    end

    subgraph Middleware["Execution & Protocol Abstraction"]
        M1["Local Wi-Fi Bluetooth Bridge<br>(instax_wifi_bridge.py :8765)"]
        M2["Local Legacy Wi-Fi Bridge<br>(legacy_web_bridge.py :8089)"]
        M3["Core Python Engine<br>(instax_printer.py / Bleak)"]
        M4["Legacy Engine & Simulator<br>(legacy_instax_printer.py)"]
    end

    subgraph Hardware["Physical Instant Printers"]
        H1["Modern BLE Link Family<br>• SQUARE Link (800x800)<br>• Link WIDE (1260x840)<br>• Mini Link 1/2/3 (600x800)"]
        H2["Legacy Wi-Fi Direct Family<br>• Instax SHARE SP-1 (600x800)<br>• Instax SHARE SP-2 (600x800)<br>• Instax SHARE SP-3 (800x800)"]
    end

    A1 -->|CoreBluetooth| H1
    A2 -->|WinRT Web Bluetooth| H1
    A3 -->|BlueZ Chromium BLE| H1
    A4 -->|W3C Web Bluetooth| H1
    A5 -->|CLI Invocation| M3
    A6 -->|Local Wi-Fi HTTP| M1
    
    M1 -->|Bleak BLE Engine| H1
    M2 -->|TCP Socket Engine| H2
    M3 -->|BLE GATT Packets| H1
    M4 -->|TCP Socket 8080| H2

    A1 -->|TCP Client 8080| H2
    A4 -->|REST API Proxy| M2
```

---

### 3.2 Modern BLE Link Subsystem Architecture
The Modern BLE subsystem interfaces with Fujifilm Link series printers via Bluetooth Low Energy (GATT).
- **Service UUID**: `70954782-2d83-473d-9e5f-81e1d02d5273`
- **Write Characteristic UUID**: `70954783-2d83-473d-9e5f-81e1d02d5273`
- **Notify / Read Characteristic UUID**: `70954784-2d83-473d-9e5f-81e1d02d5273`

Communication utilizes structured binary framing with leading synchronizers, two-byte command IDs, payload lengths, payload arrays, and 8-bit checksum footers.

---

### 3.3 Legacy Wi-Fi Direct SHARE Subsystem Architecture
Fujifilm Instax SHARE printers (SP-1, SP-2, and SP-3) broadcast a standalone IEEE 802.11 Wi-Fi Direct access point:
- **SSID Format**: `INSTAX-XXXXXXXX` (where X is an alphanumeric hardware serial)
- **Factory Wi-Fi Password**: `11111111`
- **Fixed Printer IP**: `192.168.0.251`
- **Fixed Printer TCP Port**: `8080`
- **Default Application PIN**: `1111`

The legacy architecture sends binary command packets starting with mode byte `0x24` (`0x2A` for responses), followed by a 1-byte command type (`0x51` prep, `0x52` image segment, `0x53` trigger print, `0x50` reset), 16-bit total length, 32-bit session timestamp, 16-bit numeric PIN (`1111` = `0x0457`), payload, 16-bit XOR checksum, and `\r\n` (`0x0D 0x0A`) trailer.

---

### 3.4 Dual-Radio Local Wi-Fi Bluetooth Bridge (iOS Safari Engine)
Apple disables the W3C Web Bluetooth API inside WebKit on iOS (preventing regular iPhone Safari from directly driving BLE GATT characteristics). To provide a **zero-install iPhone printing experience without downloading mobile apps**, the suite implements a dual-radio local proxy:

```mermaid
sequenceDiagram
    autonumber
    actor User as iPhone User (Safari)
    participant Phone as iPhone Safari Browser
    participant Mac as Host PC (Dual Radios)
    participant BLE as Bluetooth Radio
    participant Printer as Instax Link Printer

    Note over Mac: User double-clicks Start-iPhone-WiFi-Bridge
    Mac->>Mac: Launch instax_wifi_bridge.py on port 8765
    Mac->>User: Displays terminal LAN URL & QR Code (http://192.168.1.x:8765)
    User->>Phone: Scans QR code with iPhone Camera
    Phone->>Mac: HTTP GET / (Fetches InstaxPrinterWeb.html over Wi-Fi)
    Mac-->>Phone: Serves Web Studio HTML/JS/CSS (Green Bridge Badge active)
    User->>Phone: Selects Photo from Camera Roll, frames image & taps Print
    Phone->>Mac: HTTP POST /api/print (Sends framed JPEG payload over Wi-Fi)
    Note over Mac: Radio 1 (Wi-Fi) hands payload to Radio 2 (Bluetooth)
    Mac->>BLE: Bleak client encodes model-sized GATT packets
    BLE->>Printer: Transmits image chunks over BLE GATT characteristic
    Printer-->>BLE: Acknowledges packets & updates print head progress
    BLE-->>Mac: Progress updates (0% -> 100%)
    Mac-->>Phone: HTTP 200 OK (Print Complete)
    Note over Printer: Motor spins up and dispenses physical photo!
```

---

### 3.5 State Machine & Sequence Diagrams

#### Printer Connection & Print Lifecycle State Machine
```mermaid
stateDiagram-v2
    [*] --> Disconnected
    Disconnected --> Scanning: User clicks Connect / Scan
    Scanning --> Disconnected: Timeout / No device found
    Scanning --> Handshake: Device detected
    Handshake --> Ready: Auth / Status Verified (Battery, Film > 0)
    Ready --> Framing: Photo Loaded & Adjusted
    Framing --> DryRun: User selects Dry Run
    DryRun --> Ready: Payload Verified (0 Film Consumed)
    Framing --> Printing: User selects Physical Print
    Printing --> Ejecting: Transmit 100% Chunks
    Ejecting --> Ready: Print Complete (Film Counter - 1)
    Ready --> Disconnected: Sleep / Power Off / Disconnect
```

---

### 3.6 Architecture Decision Records (ADRs)

#### ADR-01: Multi-Tiered Architecture (Native Swift + Python Bleak + Web Bluetooth)
- **Context**: Users operate a wide spectrum of machines: high-end macOS workstations, legacy Windows 10/11 laptops without Python, lightweight Linux distributions, and mobile iOS devices.
- **Decision**: Avoid monolithic heavy runtimes (e.g. Electron / 200MB Chromium wrappers). Provide:
  1. Native Swift binaries (`.app` + CLI) for macOS with direct Photos library integration.
  2. Zero-install HTML Web Bluetooth Studio for Chrome/Edge/Brave.
  3. Clean Python 3 + Bleak/Tkinter suite for cross-platform desktop integration.
- **Consequences**: Minimal binary sizes (repository under 15 MB total backup), instant startup, zero background CPU drain.

#### ADR-02: Single Source of Truth for Web Studios (Option 1 Architecture)
- **Context**: Duplicating `InstaxPrinterWeb.html` and `LegacyInstaxPrinterWeb.html` across `macOS/`, `Windows/`, and `Linux/` caused version divergence, stale bugfixes, and code maintenance overhead.
- **Decision**: Centralize canonical web studios inside dedicated directories:
  - `Web-Bluetooth-Offline/InstaxPrinterWeb.html`
  - `Legacy-Instax-Printer/Web-WiFi-Offline/LegacyInstaxPrinterWeb.html`
  Keep lightweight 1-click launchers (`.bat`, `.command`, `.sh`) in OS folders pointing back to these canonical files.
- **Consequences**: Bug fixes (like the v1.6.2 QR tab fix) instantly benefit all operating systems simultaneously.

#### ADR-03: Zero-CDN Embedded Offline Engine Strategy
- **Context**: Web apps frequently depend on CDN-hosted scripts (e.g., FontAwesome, Bootstrap, Google Fonts, external QR libraries). If a user is offline in a park, studio, or event, external scripts fail to load.
- **Decision**: All styling, vector icons, film simulation LUTs, and the QR generation engine (`qrcode-generator`) are embedded 100% inline within the single-file HTML document.
- **Consequences**: Guarantees unconditional offline availability even in airplane mode.

---

## 4. Technical Documentation

### 4.1 Hardware Communication Protocols & Packet Encoders

#### 4.1.1 Bluetooth Low Energy (GATT) Protocol Engine
The Link series printers receive data in structured frames over BLE GATT Write Characteristic `70954783-2d83-473d-9e5f-81e1d02d5273`.

##### Packet Framing Byte Structure
| Byte Offset | Field Name | Description | Example Value |
| :--- | :--- | :--- | :--- |
| `0x00` | Sync High | Fixed frame synchronizer byte 1 (`'A'` outbound / `'a'` inbound) | `0x41` (`0x61` response) |
| `0x01` | Sync Low | Fixed frame synchronizer byte 2 (`'b'` outbound / `'B'` inbound) | `0x62` (`0x42` response) |
| `0x02 - 0x03` | Total Length | 16-bit big-endian total packet length (`7 + N`) | `0x038B` (`7 + 900`) |
| `0x04 - 0x05` | Service ID (SID) | 2-byte command identifier (`sid[0], sid[1]`) | `0x10 0x00` (Print Start), `0x10 0x01` (Print Data) |
| `0x06` to `0x06+N-1` | Payload Data | Raw command parameters or sequenced JPEG chunk bytes | `...` |
| `0x06+N` | Checksum Footer | Inverted modulo-256 verification checksum | `0xXX` |

##### Checksum Calculation
The packet checksum is calculated over all header and payload bytes (`body = Packet[0..5+N]`) using Fujifilm's inverted modulo-256 sum:
$$\text{Checksum} = \left(255 - \left(\sum_{i=0}^{5+N} \text{Packet}[i] \bmod 256\right)\right) \bmod 256$$

---

#### 4.1.2 Wi-Fi Direct TCP Socket Protocol Engine (SP-1, SP-2, SP-3)
Legacy printers communicate over raw TCP stream sockets on port 8080.

##### Packet Header & Trailer Structure
```c
struct InstaxWifiPacketHeader {
    uint8_t  mode;          // 0x24 = client command, 0x2A = printer response
    uint8_t  cmd_type;      // 0x51 (Prep), 0x52 (Send Segment), 0x53 (Trigger Print), 0x50 (Reset)
    uint16_t total_len;     // 16-bit big-endian total length (16 + payload_len)
    uint32_t session_time;  // 32-bit big-endian Unix epoch session timestamp
    uint16_t pin_code;      // 16-bit big-endian numeric PIN (default 1111 = 0x0457)
    uint16_t reserved;      // 0x0000
    // Followed by payload bytes, then 16-bit XOR checksum ((sum(body) ^ 0xFFFF) & 0xFFFF) + "\r\n" (0x0D 0x0A)
};
```

##### Command Code Definitions
- `0x51` (`CMD_PREP_IMAGE`): **Prepare Print Session** — Handshake and initialize print head parameters.
- `0x52` (`CMD_SEND_IMAGE`): **Transmit Planar Scanline Segment** — Sends a 60,000-byte block of planar RGB image data with segment index.
- `0x53` (`CMD_TRIGGER_PRINT`): **Trigger Physical Print** — Begins film exposure and motor ejection.
- `0x50` (`CMD_RESET`): **Reset / Cancel Session** — Aborts active print sequence (used in 0-Film Dry Run mode).

---

### 4.2 Image Processing, Color Science & Planar RGB Matrices

#### Resolution & Aspect Ratio Matrix
| Printer Model | Film Type | Pixel Dimensions | Aspect Ratio | Bytes per Planar Frame | Segments |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Instax Mini Link (1/2/3)** | Mini | 600 × 800 px | 3:4 Portrait | 1,440,000 bytes (decompressed) | N/A (JPEG Chunked) |
| **Instax Link WIDE (1/2)** | WIDE | 1260 × 840 px | 3:2 Landscape | 3,175,200 bytes (decompressed) | N/A (JPEG Chunked) |
| **Instax SQUARE Link** | SQUARE | 800 × 800 px | 1:1 Square | 1,920,000 bytes (decompressed) | N/A (JPEG Chunked) |
| **Instax SHARE SP-1 / SP-2** | Mini | 600 × 800 px | 3:4 Portrait | 1,440,000 bytes | 24 segments (60,000 B each) |
| **Instax SHARE SP-3** | SQUARE | 800 × 800 px | 1:1 Square | 1,920,000 bytes | 32 segments (60,000 B each) |

#### Planar RGB 90° Scanline Transformation
Unlike standard row-major interleaved RGB (`R1 G1 B1 R2 G2 B2...`), Instax SHARE print heads utilize **column-major planar RGB scanlines rotated 90° clockwise**:
1. The portrait image is rotated 90° clockwise so its width $W_{\text{print}}$ equals the number of scanline columns (800) and its height $H_{\text{print}}$ equals the dots per column (600 for SP-1/SP-2, 800 for SP-3).
2. For each scanline column $w \in [0, W_{\text{print}}-1]$, all $H_{\text{print}}$ Red dots are serialized first, followed by all $H_{\text{print}}$ Green dots, followed by all $H_{\text{print}}$ Blue dots.

Mathematical byte offsets for column $w$ and dot $h$:
$$\text{Offset}_R(w, h) = w \cdot (3 H_{\text{print}}) + h$$
$$\text{Offset}_G(w, h) = w \cdot (3 H_{\text{print}}) + H_{\text{print}} + h$$
$$\text{Offset}_B(w, h) = w \cdot (3 H_{\text{print}}) + 2 H_{\text{print}} + h$$

#### Film Simulation Presets
- **Fujifilm Intelligence**: Dynamic contrast S-curve with midtone contrast elevation ($\gamma = 1.15$).
- **Vivid Velvia**: Saturation scaling factor ($S = 1.35$), red and emerald green chrominance enhancement.
- **Rich B&W Monochrome**: ITU-R BT.601 luminance weighting:
  $$Y = 0.299R + 0.587G + 0.114B$$
- **Vintage Sepia**: Luminance matrix transformed into nostalgic warm dual-tone:
  $$R' = \min(255, 0.393R + 0.769G + 0.189B)$$
  $$G' = \min(255, 0.349R + 0.686G + 0.168B)$$
  $$B' = \min(255, 0.272R + 0.534G + 0.131B)$$

---

### 4.3 Offline Camera-Scannable QR Code Engine
The web studios embed a zero-dependency, pure-JavaScript implementation of the **Reed-Solomon QR Code Generator**:
- **Error Correction Level**: **Medium (M)** — Tolerates up to 15% data occlusion or film grain distortion.
- **Positions Supported**:
  - `bottomRight`: $X = W - S - M,\quad Y = H - S - M$
  - `bottomLeft`: $X = M,\quad Y = H - S - M$
  - `topRight`: $X = W - S - M,\quad Y = M$
  - `topLeft`: $X = M,\quad Y = M$
  - `bottomCenter`: $X = \frac{W - S}{2},\quad Y = H - S - M$
- **Size Options**: Small (15% canvas minimum), Medium (20% standard), Large (26% prominent).
- **Badge Styles**:
  - **Translucent Glass**: Frosted translucent card (`rgba(255, 255, 255, 0.92)`) with rounded corners ($r=12\text{px}$) and dark QR cells (`#000000`).
  - **Solid White Card**: Solid white background (`#ffffff`) for maximum scanner contrast.
  - **Dark Vignette**: Dark translucent badge (`rgba(0, 0, 0, 0.65)`) with white QR cells (`#ffffff`).

---

### 4.4 CLI & REST API Reference

#### Modern BLE CLI (`instax_printer.py`)
```bash
# General Syntax
python3 instax_printer.py [COMMAND] [OPTIONS] [IMAGE_PATH]

# Commands:
print        # Print photo to physical printer
status       # Query printer battery level and film count
serve        # Launch Local Wi-Fi Bluetooth Bridge server
preview      # Render local JPEG preview without printer hardware

# Image Framing & Geometry Flags:
--model      # 'square' (default), 'wide', or 'mini'
--fit        # 'crop' (fill), 'fit' (letterbox border), or 'stretch'
--rotate     # Rotation angle: 0, 90, 180, or 270 degrees
--dry-run    # 0-Film Dry Run verification mode (tests data flow without printing)
--port       # Port for bridge server (default: 8765)
--host       # Host binding for bridge server (default: 0.0.0.0)

# Analog Creative FX Flags (Zero External Dependencies):
--warmth           # Temperature shift from -1.0 (Cool Blue) to +1.0 (Golden Amber)
--vignette         # Lens optical edge shadow falloff (0.0 to 1.0)
--light-leak       # Leak type: 'none', 'burn', 'sunburst', 'sunset', 'rainbow'
--leak-placement   # 'auto', 'left', 'right', 'topRight', 'topLeft', 'bottomLeft', 'bottomRight', 'diagonal'
--leak-intensity   # Leak blending opacity (0.0 to 1.0, default: 0.70)
--grain            # Silver halide procedural crystal grain (0.0 to 1.0)
--wear             # Deterministic dust, fibers, and emulsion roller wear (0.0 to 1.0)
--date             # Retro 90s LED date stamp string (e.g. "'98 10 24")
--date-color       # LED color: 'amber', 'red', 'green', or 'white'
--date-placement   # Corner position: 'bottomRight', 'bottomLeft', 'topRight', 'topLeft'
```

#### Legacy Wi-Fi Direct CLI (`legacy_instax_printer.py`)
```bash
# General Syntax
python3 legacy_instax_printer.py [COMMAND] [OPTIONS] [IMAGE_PATH]

# Commands:
print        # Transmit image to SP-1, SP-2, or SP-3 over Wi-Fi Direct
status       # Query battery, film left, and total prints
scan         # Scan nearby airwaves for INSTAX-XXXXXXXX SSIDs
simulate     # Launch Virtual Instax SHARE Socket Server

# Flags:
--ip         # Printer IP (default: 192.168.0.251)
--port       # Printer TCP Port (default: 8080)
--pin        # Printer 4-digit PIN (default: 1111)
--model      # 'SP-1', 'SP-2' (default), or 'SP-3'
--dry-run    # 0-Film verification mode
```

#### Local Bridge REST API Endpoints
When running `instax_wifi_bridge.py` (`:8765`) or `legacy_web_bridge.py` (`:8089`):
- `GET /` — Serves canonical offline studio HTML.
- `GET /api/status` — Returns JSON hardware telemetry:
  ```json
  {
    "ok": true,
    "connected": true,
    "battery": 80,
    "charging": false,
    "film_count": 7,
    "model": "SQUARE Link"
  }
  ```
- `POST /api/print` — Accepts JSON payload with base64-encoded image:
  ```json
  {
    "image_base64": "data:image/jpeg;base64,...",
    "model": "wide",
    "dry_run": false
  }
  ```
- `GET /api/scan` — Returns list of detected Wi-Fi points and Instax networks:
  ```json
  {
    "ok": true,
    "networks_count": 12,
    "instax_networks": ["INSTAX-72019482"],
    "connected_ssid": "INSTAX-72019482"
  }
  ```

---

### 4.5 Automated Test Suite & Interactive Robot Verification

The repository contains two continuous verification suites:

#### 1. Unit & Protocol Integrity Test Suite (`test_suite.py`)
Runs automated non-GUI checks across 10 critical verification vectors:
- **Test 1**: Python Syntax Compilation across all 27 source files (`py_compile`).
- **Test 2**: Shell & `.command` script syntax validation using `bash -n`.
- **Test 3**: Canonical Web Architecture & MD5 integrity across platform bridge scripts.
- **Test 4**: Web Studios JavaScript Syntax & Execution Verification via headless macOS JavaScriptCore (`jsc`) engine using safe W3C-compliant `HTMLParser` tokenization (satisfies CodeQL `py/bad-tag-filter`).
- **Test 5**: Planar RGB Image Encoding math (SP-2 1,440,000 bytes vs SP-3 1,920,000 bytes).
- **Test 6–8**: Virtual Wi-Fi Direct Simulator socket handshake and 0-film dry-run transmission for SP-1, SP-2, and SP-3.
- **Test 9**: BLE Link Printer Preview Engine JPEG rendering.
- **Test 10**: Visual Manipulation Filters (12 optical, digital & algorithmic effects across BLE, Legacy & macOS CLI).

```bash
# Execute Test Suite (10/10 Tests Verified)
python3 test_suite.py
```

#### 2. Headless Interactive Robot GUI Test Suite (`test_gui.py`)
Launches Tkinter GUIs programmatically, simulates user clicks, slider gestures, model selections, and socket dry-runs in memory:
- **Test 1**: Legacy Instax Wi-Fi GUI robot test (validates window geometry, simulator toggle, model switches, filter presets, rotation, collage templates, and TCP transfer).
- **Test 2**: Modern BLE Instax GUI robot test (validates canvas pan/zoom, printer format switches, contrast/brightness adjustments, and print queue).

```bash
# Execute GUI Robot Suite
python3 test_gui.py
```

---

## 5. User Documentation & Runbook

### 5.1 Prerequisites & Critical Hardware Requirements

> [!IMPORTANT]
> **Step 1: Update Printer Firmware Prior to Desktop Use!**
> * **Why**: Printers running factory firmware `0100` (especially Instax Link WIDE) have an internal buffer overflow bug in their Bluetooth chip, causing transfers from laptops to freeze at 3% or fail midway.
> * **Fix**: Open the official Fujifilm mobile app on your smartphone once, connect to the printer, go to **Settings $\to$ Firmware Update**, and update to **`0101`** (or newer). Once updated, the printer will work reliably with this desktop suite forever.

> [!IMPORTANT]
> **Step 2: Turn OFF Bluetooth on Your Phone / Tablet!**
> * **Why**: Instax printers only allow **ONE** active Bluetooth connection at a time. If your phone remains connected, the printer **stops advertising its beacons** and appears completely invisible to your computer.
> * **Fix**: Toggle Bluetooth OFF in your phone's quick settings, power cycle your printer, and click Connect on your computer.

---

### 5.2 Platform Runbooks & Quickstart Tutorials

#### 5.2.1 macOS Native App & Terminal Binaries
1. **Modern BLE Desktop App (`Instax Printer.app`)**: Open `macOS/` and double-click `Instax Printer.app`. Connects over Bluetooth Low Energy to SQUARE Link, Link WIDE, and Mini Link 1/2/3.
2. **Legacy Wi-Fi Desktop App (`Legacy Instax Printer.app`)**: Open `Legacy-Instax-Printer/macOS/` and double-click `Legacy Instax Printer.app`.
   - Connect your Mac's Wi-Fi to **`INSTAX-XXXXXXXX`** (password: `11111111`).
   - Select your model (**SP-2**, **SP-1**, or **SP-3**), click **`📡 Connect`**, and print directly over native TCP socket `192.168.0.251:8080`.
3. **Apple Photos & System Extensions**: Right-click any photo in Apple Photos $\to$ **Share $\to$ Instax Share** or **Legacy Instax Share**.
4. **Shortcuts**:
   - `⌘D` — Toggle Protocol Debug Console.
   - `⌘?` — Open Built-In Help & Guide.
   - `⌘O` — Open Image File.
5. **Command-Line CLI**:
   ```bash
   # BLE Link series
   ./macOS/instax-square print ~/Desktop/photo.jpg --model wide
   
   # Legacy SHARE Wi-Fi series
   ./Legacy-Instax-Printer/macOS/legacy-instax print ~/Desktop/photo.jpg --model SP-2
   ```
6. **Remote Disconnect Controls**:
   - In both native macOS apps and Web Studios, the connection toolbar provides an instant **Disconnect** button to cleanly release active Bluetooth Low Energy GATT sessions or Wi-Fi Direct TCP sockets.

#### 5.2.2 Windows Zero-Install Desktop App & Python GUI
1. **Modern BLE Zero-Install App**: Double-click `Windows/Instax-Printer.vbs` for Link series.
2. **Legacy Wi-Fi Zero-Install App**: Double-click `Legacy-Instax-Printer/Windows/Legacy-Instax-Printer.vbs`.
   - Connect Windows Wi-Fi to **`INSTAX-XXXXXXXX`** (password: `11111111`).
   - Launches in a dedicated desktop window and connects directly to TCP `192.168.0.251:8080` with zero command-line popups.
3. **Python Desktop GUI**: Double-click `Legacy-Instax-Printer.bat` or run `pythonw LegacyInstaxPrinterGUI.pyw`.
4. **iPhone Bridge**: Double-click `Start-iPhone-WiFi-Bridge.bat` (or `Start-Legacy-iPhone-WiFi-Bridge.bat`).

#### 5.2.3 Linux Desktop App, CLI & System Menu Integration
1. **Zero-Install Standalone Apps**:
   - BLE Link series: Double-click `Linux/Instax-Printer-Linux.sh`.
   - Legacy SHARE series: Double-click `Legacy-Instax-Printer/Linux/Legacy-Instax-Printer-Linux.sh`.
2. **Python Tkinter GUI**: Run `python3 Legacy-Instax-Printer/Linux/LegacyInstaxPrinterGUI.py`.
   - Connect Wi-Fi via `nmcli dev wifi connect "INSTAX-XXXXXXXX" password "11111111"`.
   - Click Connect in the app and print over native TCP socket.
3. **Application Menu**:
   ```bash
   cp Linux/instax-printer.desktop ~/.local/share/applications/
   ```
4. **BlueZ Permissions & MTU Note**: Ensure your Linux user belongs to the `bluetooth` group for BLE:
   ```bash
   sudo usermod -a -G bluetooth $USER
   ```
   `instax_printer.py` automatically acquires the negotiated BlueZ BLE MTU on connect (falling back safely if unsupported) so image transfers run at full speed instead of 20-byte writes.

#### 5.2.4 Web Studio & iPhone / iPad Safari Printing
1. **Online Studio**: [https://analogbits.github.io/Instax-Offline-Printer/](https://analogbits.github.io/Instax-Offline-Printer/)
2. **Offline Local Studio**: Double-click `Web-Bluetooth-Offline/InstaxPrinterWeb.html` in Chrome, Edge, Brave, or Opera.
3. **iPhone / iPad Safari Printing (Zero Apps)**:
   - On your Mac/Windows/Linux PC, run `Start-iPhone-WiFi-Bridge`.
   - Scan the terminal QR code with your iPhone camera to open `http://192.168.1.x:8765` in Safari.
   - Select photos from your iPhone Camera Roll and print directly!

#### 5.2.5 Adobe Lightroom Classic & Darktable Plugins
1. **Adobe Lightroom Classic**:
   - In Lightroom, go to **File $\to$ Plug-in Manager $\to$ Add**.
   - Select `Lightroom-Classic-Plugin/Instax-Printer.lrplugin`.
   - Right-click any photo $\to$ **Export $\to$ Print with Instax Offline Printer**.
2. **Linux Darktable**:
   - Enable the Lua extension script located in `Lightroom-Classic-Plugin/Linux-Darktable-Plugin/instax_darktable.lua`.

---

### 5.3 Operational Runbook & Troubleshooting Matrix

| Symptom / Error | Root Cause | Resolution Step |
| :--- | :--- | :--- |
| **Printer not found / scan times out** | Smartphone or tablet is still connected via Bluetooth. | Turn OFF Bluetooth on your phone/tablet. Power cycle the Instax printer (hold power button 3s off, 3s on). Re-scan on computer. |
| **Link WIDE transfer hangs at 3%** | Factory printer firmware is outdated (`0100`). | Connect printer to official mobile app once and perform **Firmware Update** to `0101` or newer. |
| **Web Bluetooth error in Safari** | Apple disables Web Bluetooth in WebKit on macOS & iOS Safari. | **On Mac**: Use Google Chrome, Microsoft Edge, Brave, or Opera.<br>**On iPhone**: Run `Start-iPhone-WiFi-Bridge` on your computer, or open the page in the free [Bluefy Web BLE](https://apps.apple.com/app/bluefy-web-ble-browser/id1492822055) browser. |
| **SP-1/SP-2/SP-3 Wi-Fi drops immediately** | OS disconnects because the printer Wi-Fi provides no internet access. | In Windows/macOS Wi-Fi settings, check **"Connect automatically"** and decline suggestions to switch to another network. |
| **PIN Authentication Failed (Wi-Fi)** | Incorrect printer PIN. | Default PIN is `1111`. If altered by a previous owner, reset printer to factory defaults (hold power button down while inserting battery or consult manual). |
| **Photo appears clipped or black borders** | Fit mode set to Fill (Crop) vs Fit (Letterbox). | In Framing tab, switch **Fit Mode** from *Fill Canvas* to *Fit Entire Image*. Pick a custom matte background color using the color picker. |
| **QR code tab was blank (Legacy Web)** | Resolved in v1.6.2 (DOM ID mismatch). | Upgrade to `v1.6.2`. Tab now switches smoothly and embeds full offline scannable QR generation. |

---

## 6. Product Positioning & Market Analysis

### 6.1 Comparison: Official Mobile App vs Instax Offline Suite

| Dimension | Official Fujifilm Mobile Apps | Instax Offline Printer Suite |
| :--- | :--- | :--- |
| **Internet Dependency** | Requires active connection for firmware checks, telemetry, and initial account verification. | **100% Offline.** Zero network fetches. Functions indefinitely in airplane mode. |
| **Desktop Support** | **None.** Mobile-only (iOS / Android). | **Full Native Support** for macOS, Windows 10/11, Linux, and Web Browsers. |
| **Privacy & Telemetry** | Collects usage analytics, device identifiers, and location data (required for BLE on mobile). | **Zero Telemetry.** No accounts, no cookies, no tracking. |
| **Professional Workflows** | Requires exporting to phone Camera Roll before printing. | **Direct Lightroom Classic & Darktable plugins**, desktop drag-and-drop, and CLI scripting. |
| **Film Wastage Prevention** | No dry run feature. Failed prints consume expensive physical film. | **0-Film Dry Run Mode** verifies full packet transfer and handshake without dispensing film. |
| **Legacy Hardware Support** | Legacy SHARE apps (SP-1, SP-2, SP-3) are abandoned or incompatible with modern mobile OS updates. | **Full legacy support** with built-in Wi-Fi Direct scanners, simulators, and planar RGB encoders. |

### 6.2 Privacy, Security & Environmental Archival Benefits
- **Zero Electronic Waste**: Extends the operational lifespan of discontinued Instax SHARE and Link hardware by decades.
- **Film Conservation**: Instant film costs $0.75 to $1.50 per exposure. Previews, film simulations, and dry-run modes prevent accidental misprints.
- **Data Sovereignty**: Photos are processed entirely in local memory (RAM) and never uploaded to cloud staging servers.

---

## 7. Docs as Code & Release Engineering

### 7.1 Continuous Integration & CodeQL Workflow
The project follows strict **Docs as Code** and automated verification principles:
- **CI Workflow (`ci/ci.yml`)**:
  - Validates Python syntax across all scripts (`py_compile`).
  - Executes shell verification (`bash -n`).
  - Runs full 10-point protocol & filter integrity suite (`test_suite.py`).
  - Executes automated headless robot tests (`test_gui.py`).
- **CodeQL Security Analysis**:
  - Configured with language matrix `['python']` targeting the cross-platform scripting core.

### 7.2 Packaging & Distribution Pipeline
Official releases are built and published with semantic versioning (`vMAJOR.MINOR.PATCH`):
1. **`Instax-Printer-Offline-Backup.zip`**: Complete offline archive of the entire repository and canonical web studios.
2. **`Legacy-Instax-Printer-macOS.zip`**: Standalone macOS package containing `Legacy Instax Printer.app`, `legacy-instax` CLI binary, `Start-iPhone-WiFi-Bridge.command`, and bundled web engine.
3. **`Instax-Printer-macOS.zip`**: Standalone modern BLE macOS app with native Photos library integration.
4. **`Instax-Lightroom-Classic-Plugin.zip`**: Packaged `.lrplugin` bundle for Adobe Lightroom Classic.

### 7.3 Maintenance & Extension Guide
- **Adding New Models**: To add support for future Instax models:
  1. Define model dimensions in `instax_printer.py` and `InstaxPrinterWeb.html` (`MODELS` map).
  2. Implement payload dimensions in `encode_planar_rgb()` or JPEG chunker.
  3. Update `test_suite.py` test cases to verify byte alignment and aspect ratio.
- **Modifying Web Studios**: All edits must be applied to canonical files in `Web-Bluetooth-Offline/` and `Legacy-Instax-Printer/Web-WiFi-Offline/`. Run `python3 test_suite.py` to confirm architecture compliance.

---

*Authored by the Instax Offline Printer Open Source Team • Licensed under the MIT License • Published at https://github.com/analogbits/Instax-Offline-Printer*
