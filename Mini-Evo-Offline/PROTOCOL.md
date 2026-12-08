# Instax Mini Evo (`BO-19`) & Mini Evo 2 (`FI039`) Offline Protocol Reference

> **Disclaimer:** Independent open-source interoperability documentation. Not affiliated with or endorsed by FUJIFILM Corporation.

---

## 1. Transport Architecture Overview

Unlike standalone *Instax Link* printers (which accept open, unauthenticated BLE GATT connections immediately), Fujifilm's hybrid rangefinder cameras (**Instax Mini Evo** and **Instax Mini Evo 2**) combine three communication surfaces:

| Transport Surface | Models | Primary Role | Resolution / Format |
| :--- | :--- | :--- | :--- |
| **Bluetooth Low Energy (BLE 5.2 GATT)** | Mini Evo (`BO-19`)<br>Mini Evo 2 (`FI039`) | Pairing Registration (`0x01, 0x03`), Telemetry, Remote Shutter (`0x8A`), and Direct Print (`0x10`) | `600 × 800 px` Baseline sRGB JPEG (`800 × 600 dots` exposure) |
| **Peer-to-Peer 2.4 GHz Wi-Fi (802.11 b/g/n)** | Mini Evo 2 (`FI039`) | High-throughput media & *Immersive Movie* transfers alongside BLE 5.2 control | Framed binary TCP socket (`192.168.0.251:8080` configurable) |
| **microSD DCF (`DCIM/100_FUJI/`)** | Mini Evo (`BO-19`)<br>Mini Evo 2 (`FI039`) | Zero-radio hardware Playback & Physical Lever Print at **2× optical print density** | `1920 × 2560 px` (Evo 1) / `3072 × 4096 px` (Evo 2) Baseline DCT (`SOF0`) sRGB JPEG (`1600 × 600 dots` exposure!) |

---

## 2. BLE GATT Services & Characteristics

| Service / Characteristic | UUID | Properties | Notes |
| :--- | :--- | :--- | :--- |
| **Primary Instax UART Service** | `70954782-2d83-473d-9e5f-81e1d02d5273` | Primary | Core Fujifilm `Ab`/`aB` command & image stream profile |
| **Write Characteristic (Host → Camera)** | `70954783-2d83-473d-9e5f-81e1d02d5273` | Write / Write Without Response | Sliced into `≤ 182 B` GATT writes (or `MTU - 3`) |
| **Notify Characteristic (Camera → Host)** | `70954784-2d83-473d-9e5f-81e1d02d5273` | Notify | Asynchronous `0x61 0x42` (`aB`) responses & ACKs |
| **Device Information Service (DIS)** | `0000180a-0000-1000-8000-00805f9b34fb` | Read | Model Number (`0x2A24`, e.g. `BO-19`), Firmware (`0x2A26`) |
| **Auxiliary Discovery Services** | `0000d0ff-3c17-d293-8e48-14fe2e4da212`<br>`00006287-3c17-d293-8e48-14fe2e4da212`<br>`0000e0ff-3c17-d293-8e48-14fe2e4da212` | Read / Write / Notify | Auxiliary BLE discovery & status services used on newer Fujifilm BLE chips |

> **Field Probe Support:** Because newer firmware revisions on the Mini Evo 2 (released Nov 2026) may expose additional characteristics, the **Connect/Probe** tab in `Mini Evo Offline Studio` enumerates all discovered GATT services in real time and lets you override Service/Write/Notify UUIDs without recompiling.

---

## 3. Binary Packet Framing (`Ab` / `aB`)

All multi-byte integers are **Big-Endian**.

```text
Host -> Camera:   0x41 0x62 ('Ab') | Length (2B BE) | Fn (1B) | Op (1B) | Payload (N bytes) | Checksum (1B)
Camera -> Host:   0x61 0x42 ('aB') | Length (2B BE) | Fn (1B) | Op (1B) | Result (1B) | Data (M bytes) | Checksum (1B)
```

* **`Length`**: Total byte length of the entire packet including magic header and trailing checksum (`7 + N` for outbound requests; `8 + M` for inbound responses).
* **`Checksum`**: Inverted modulo-256 sum of all preceding bytes:
  $$\text{checksum} = (255 - (\sum_{i=0}^{L-2} \text{byte}[i] \bmod 256)) \bmod 256$$
  Every valid packet's bytes sum to `0xFF` (`255`) modulo `256`.

---

## 4. Command Table (`Fn`, `Op`)

| `Fn, Op` | Symbolic Name | Direction / Payload | Description |
| :--- | :--- | :--- | :--- |
| `0x00, 0x00` | `VERSION_INFO` | `none` → `flags (1B), versions (7B)` | Capability bitmask (`bit 0` = Print, `bit 1` = Live View, `bit 3` = Frame Set, `bit 4` = Camera Log) |
| `0x00, 0x01` | `DEVICE_INFO` | `kind (1B)` → `kind, len, ASCII` | `0`=Manufacturer, `1`=Model (`BO-19` / `FI039`), `2`=Serial, `3`=HW, `4`=FW |
| `0x00, 0x02` | `SUPPORT_INFO` | `kind (1B)` → structured telemetry | `0`=Image dims & max byte cap, `1`=Battery %, `2`=Film count (`bits 0..3`) & print state, `3`=Print history, `4`=Camera info |
| `0x01, 0x03` | `BLE_CONNECT` | `token/pin` → `status` | Hybrid camera Pairing Registration & session authentication handshake |
| `0x10, 0x00` | `PRINT_DOWNLOAD_START` | `0x02, opt, 0x00, 0x00, size (4B BE)` | Negotiates JPEG transfer (`opt`: `0x00`=instax-Rich, `0x08`=instax-Natural 3D-LUT). Replies with chunk size (`900` B) |
| `0x10, 0x01` | `PRINT_DOWNLOAD_DATA` | `index (4B BE) + zero-padded chunk` | Streams sequential image chunks; final chunk **must** be `0x00`-padded to negotiated chunk size |
| `0x10, 0x02` | `PRINT_DOWNLOAD_END` | `none` | Finalizes JPEG buffer validation in camera RAM |
| `0x10, 0x03` | `PRINT_DOWNLOAD_CANCEL` | `none` | Cancels active upload (**0-Film Dry Run** halts here with zero film used!) |
| `0x10, 0x80` | `PRINT_EXECUTE` | `none` → `est_seconds (1B)` | Exposes and ejects physical Instax Mini sheet (~14 s) |
| `0x30, 0x01` | `LED_PATTERN` | `pattern, count, B, G, R, speed` | Controls indicator LEDs (where supported) |
| `0x8A, 0x00` | `LIVE_VIEW_START` | `mode (1B)` | Starts hybrid camera remote viewfinder session |
| `0x8A, 0x01` | `LIVE_VIEW_RECEIVE` | `seq (4B BE)` → preview frame | Polls remote viewfinder status / preview frame |
| `0x8A, 0x02` | `LIVE_VIEW_STOP` | `none` | Ends remote viewfinder session |
| `0x8A, 0x10` | `LIVE_VIEW_TAKE_PICTURE` | `flash_mode (1B)` | Fires physical camera shutter remotely (`0`=Auto, `1`=Force, `2`=Off) |
| `0x8A, 0x30` | `POST_VIEW_PRINT` | `none` | Triggers instant print of the newly captured frame |

---

## 5. Result & Error Codes (`Result` Byte)

| Code | Hex | Name | Meaning & Recovery |
| :--- | :--- | :--- | :--- |
| `0` | `0x00` | `OK` | Command accepted |
| `1` / `2` | `0x01` / `0x02` | `PRINTER_BUSY` / `CAMERA_BUSY` | Exit system settings menus on camera LCD and wait for idle |
| `128` | `0x80` | `SID_NOT_SUPPORTED` | Command not implemented on current model/mode |
| `129` | `0x81` | `PARAMETER_ERROR` | Payload size exceeds reported `maxBytes` or malformed arguments |
| `130` | `0x82` | `SEQUENCE_ERROR` | Missing chunks or out-of-order upload state; power-cycle camera |
| `131` | `0x83` | `OTHER_USED_ERROR` | Camera is locked to another active phone session |
| `132` | `0x84` | `SECURITY_CODE_ERROR` | **Pairing Registration mismatch.** Enter `BLUETOOTH SETTINGS → PAIRING REGISTRATION` on camera and verify PIN/token |
| `144` | `0x90` | `LOW_POWER_ERROR` | Charge battery above 20% to drive ejection motor |
| `176` | `0xB0` | `CAMERA_COVER_OPEN` | Click rear film door firmly shut |
| `177` / `178` | `0xB1` / `0xB2` | `CAMERA_NO_FILM` / `NO_PAPER` | Load Instax Mini cartridge (or use **0-Film Dry Run**) |
| `179` | `0xB3` | `CAMERA_IMAGE_ERROR` | Progressive JPEG rejected; must be **Baseline DCT (`SOF0`) sRGB JPEG** |

---

## 6. Full-Resolution `1600 × 600` microSD DCF Specification

When printing over Bluetooth, the Mini Evo exposes film at **800 × 600 dots** (~254/318 dpi equivalent). When printing from its **microSD card slot** via the physical print lever, the camera exposes at full **1600 × 600 dots** native print-head resolution.

For the camera firmware to recognize an external image in Playback:
1. **Folder Path:** `DCIM/100_FUJI/` at the root of a FAT32/exFAT microSD card.
2. **Filename:** Strict 8.3 uppercase DCF convention `DSCF0001.JPG` – `DSCF9999.JPG`.
3. **JPEG Encoding:** **Baseline DCT (`SOF0` / `0xFFC0`)** in **sRGB** color space. Progressive JPEGs (`SOF2` / `0xFFC2`) are skipped or display a read error on the camera LCD.
4. **Dimensions:** Portrait `3:4` (`1920 × 2560 px` on Mini Evo 1; `1920 × 2560 px` universal or `3072 × 4096 px` 12.8 MP on Mini Evo 2).
5. **EXIF `APP1` Segment:** Big-Endian TIFF IFD0 with `Make = "FUJIFILM"`, `Model = "INSTAX mini Evo"` (or `"INSTAX mini Evo 2"`), `Orientation = 1`, and ExifIFD `ColorSpace = 1` (sRGB).
