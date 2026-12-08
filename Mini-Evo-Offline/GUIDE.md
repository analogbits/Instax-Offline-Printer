# 📖 Step-by-Step User Guide: Instax Mini Evo & Mini Evo 2

Complete offline setup, pairing, printing, remote shutter, and full-resolution microSD workflow guide for **Fujifilm Instax Mini Evo (1st Gen)** and **Instax Mini Evo 2**.

---

## 1️⃣ Before Connecting: Prepare the Camera (Takes 20 Seconds)

Unlike screenless *Instax Link* printers (which broadcast open Bluetooth beacons continuously), **Mini Evo** and **Mini Evo 2** hybrid cameras enforce a strict **1-to-1 Pairing Registration** lock.

1. **Close Other Connections:**
   * Force-close the official Fujifilm *instax mini Evo* app on your phone (or turn OFF Bluetooth on any *other* phone/tablet previously paired with the camera).
2. **Clear Old Pairing (Only if switching phones/devices):**
   * **Mini Evo (1st Gen):** Press **`MENU/OK`** → **`BLUETOOTH SETTINGS`** → **`DELETE PAIRING REG.`** → **`OK`**.
   * **Mini Evo 2 (Touchscreen):** Tap **Settings (⚙️)** → **`BLUETOOTH SETTINGS`** → **`DELETE PAIRING REG.`**.
3. **Enter Pairing Registration Mode:**
   * Select **`BLUETOOTH SETTINGS`** → **`PAIRING REGISTRATION`** on the camera screen. The camera will now actively advertise `INSTAX-XXXXXXXX` and wait for your phone.

> [!IMPORTANT]
> **Do NOT pair inside your iPhone's main `Settings → Bluetooth` screen first!**
> On iOS, pairing a BLE camera through the system Settings app instead of inside the printing app/Bluefy can hide the camera's GATT services. Always initiate the connection from inside **Mini Evo Offline** (or tap *"Forget This Device"* in iOS Bluetooth Settings first if it appears greyed out).

---

## 2️⃣ Direct Phone → Camera Wireless Setup (No Computer Needed)

### 🤖 Android Phone → Camera
* **Method A — Native Android App (`Mini-Evo-Offline-Android.apk`, Recommended):**
  1. Download and install **`Mini-Evo-Offline-Android.apk`** from [GitHub Releases](https://github.com/analogbits/Instax-Offline-Printer/releases/latest).
  2. Put your camera in **`PAIRING REGISTRATION`** mode.
  3. Open **Mini Evo Offline**, tap the **🔬 Connect/Probe** tab, ensure **📱 Native Phone BLE 5.2** is selected, and tap **Connect**.
  4. Select `INSTAX-XXXXXXXX` from the scanner list. If a numeric pairing code appears on the camera LCD, confirm **Pair** on your phone and press **`MENU/OK`** (or tap **OK**) on the camera.
* **Method B — Zero-Install Browser (Chrome / Edge / Brave):**
  1. Open **[Mini Evo Offline Studio](https://analogbits.github.io/Instax-Offline-Printer/Mini-Evo-Offline/www/index.html)** in Android Chrome, Edge, or Brave.
  2. In **🔬 Connect/Probe**, choose **🌐 Web Bluetooth** and tap **Connect**.

### 🍎 iPhone / iPad Limitation Notice (Direct Browser Bluetooth Will NOT Work)

> [!WARNING]
> **Direct browser-to-camera Bluetooth printing will NOT work on an iPhone or iPad.**
> Apple completely disables the Web Bluetooth API (`navigator.bluetooth`) across **all iOS browsers** (Safari, Chrome, Edge, Brave, and Firefox), and Fujifilm's Mini Evo 1-to-1 camera pairing handshake prevents unauthenticated iOS browser connections (plus the camera's USB-C port is charging-only). Direct wireless printing from this web app/APK requires **Android** or **macOS / Windows / Linux** (Chrome, Edge, Brave).

**How iPhone users CAN still use this studio:**
1. **No Computer Needed (Studio + Official App):** Create your 10×10 dial looks, collages, frames & QR codes in the web studio on your iPhone → tap **⬇ Save 600×800 JPG** to your Camera Roll → send it via *Direct Print* in Fujifilm's *instax mini Evo* iOS app.
2. **2× Sharper microSD Print (`1600 × 600` Dots):** Export **`DCIM/100_FUJI.zip`** in **💾 Full-Res SD** onto a USB-C microSD card reader, insert the microSD into the camera, and pull the physical print lever.
3. **At-Home Computer Wi-Fi Bridge:** Run `Start-Mini-Evo-iPhone-Bridge` (`python3 Mini-Evo-Offline/cli/instax_evo.py --serve`) on a Mac, Windows, or Linux computer on your Wi-Fi so the computer relays the Bluetooth connection while you edit in iPhone Safari.
4. **Native Developer Build (`CoreBluetooth`):** Developers on macOS with Xcode & an Apple Developer account can compile the native iOS project via `./scripts/setup-ios.sh`.

### ⚠️ Crucial Step Right After Pairing!
Once paired and connected, **press `BACK` / exit the Settings menu on your camera** so the camera returns to its **main live shooting screen**!
* **Why:** While the camera's LCD is sitting inside system settings menus, the firmware rejects print and shutter commands with **`CAMERA_BUSY (0x02)`**.

---

## 3️⃣ Printing Photos & Using the 10 × 10 Expression Dials

1. Go to the **🎨 Print Studio** tab and tap **📷 Pick Photo(s)** (select 1 photo, or up to 9 photos for an automatic multi-photo collage).
2. **Dial Your Look (100 Combinations):**
   * Scroll the **🔭 Lens Dial** (*Normal, Vignette, Soft Focus, Tilt Blur, Fisheye, Color Shift, Light Leak, Mirror, Double Exp, Half-Frame*) and **🎞️ Film Dial** (*Normal, Vivid, Pale, Canvas, Monochrome, Sepia, Yellow, Red, Blue, Retro*), or tap **🎲 1/100** to randomize.
   * Drag directly on the preview canvas to pan your photo, move a sticker, or reposition your caption banner.
   * Choose **`instax-Rich`** (punchy colors) or **`instax-Natural`** (classic soft Fujifilm 3D-LUT curve), and optionally add a **Scannable QR Code** or **`'YY MM DD` LED Date Stamp**.
3. **Safe Zero-Film Test First (Optional):**
   * Check **🧪 0-Film Dry Run** and tap **🧪 Pull Lever (0-Film Dry Run)**. This streams 100% of your JPEG chunks to the camera's RAM and cancels right before exposure (`0x10, 0x03`)—verifying wireless reliability with **zero film used**!
4. **Physical Print:**
   * Uncheck **0-Film Dry Run** and tap **🖨️ Pull Lever to Print (600×800)**. Your Instax Mini sheet will expose and eject in ~14 seconds.

---

## 4️⃣ Pro Mode: 2× Sharper Physical Prints via microSD (`1600 × 600` Dots)

Wireless Bluetooth printing on the Mini Evo exposes film at **`800 × 600` dots**. However, when you print an image directly from a **microSD card** inside the camera using the physical print lever, the Mini Evo exposes at its full **`1600 × 600` dots** optical head resolution!

Normally, the Mini Evo ignores arbitrary JPEGs copied onto an SD card. The **💾 Full-Res SD** tab formats your edited studio canvas so the camera recognizes it as one of its own native photos:

1. Style your photo, collage, frame, or QR stamp in **🎨 Print Studio**.
2. Switch to the **💾 Full-Res SD** tab and choose your camera profile:
   * **Instax Mini Evo (1st Gen):** `1920 × 2560` (Native 5 MP DCF)
   * **Instax Mini Evo 2:** `1920 × 2560` (Universal DCF) or `3072 × 4096` (Full 12.8 MP Sensor)
3. Tap **📦 Export Ready-to-Unzip `DCIM/100_FUJI.zip`** (or **⬇ Export `DSCFxxxx.JPG`**).
4. Copy/extract onto a FAT32/exFAT microSD card so the file sits at:
   ```text
   DCIM/
   └── 100_FUJI/
       └── DSCF0001.JPG
   ```
   *(Make sure the `DSCFxxxx.JPG` number doesn't overwrite an existing photo number you want to keep.)*
5. Insert the microSD card into your Mini Evo / Mini Evo 2, press **Playback (▶)**, view your imported design on the camera LCD, and **pull the physical print lever**!

---

## 5️⃣ Using Remote Shutter & Live View (`📸 Shutter` Tab)

1. Ensure your camera is connected over Bluetooth and sitting on its **main shooting screen** (not in Playback or Menus).
2. Open the **📸 Shutter** tab:
   * Tap **▶ Start Live View** to initialize remote viewfinder polling (`0x8A, 0x00`).
   * Choose **Self-Timer** (`Instant`, `2s`, `5s`, or `10s`) and **Flash Mode** (`Auto`, `Forced`, or `Suppressed`).
   * Tap **📸 Fire Remote Shutter** (`0x8A, 0x10`) to capture a shot remotely, and optionally tap **🖨️ Post-View Print** (`0x8A, 0x30`) to print it right away.

---

## 6️⃣ Troubleshooting & FAQ

| Symptom / Error | Cause | Fix |
| :--- | :--- | :--- |
| **Camera doesn't appear in Bluetooth scan** | Still connected to another phone or official Fujifilm app, or not in registration mode. | Close the official app / disable Bluetooth on other phones, then open `BLUETOOTH SETTINGS → PAIRING REGISTRATION` on the camera. (If you renamed `"OWN NAME"` on the camera, check **Probe Mode: Show all nearby BLE devices** in **🔬 Connect/Probe**.) |
| **`SECURITY_CODE_ERROR (132 / 0x84)`** | Pairing token mismatch from a previous phone registration. | On the camera, run `BLUETOOTH SETTINGS → DELETE PAIRING REG.`, then start `PAIRING REGISTRATION` again and enter any displayed PIN in **🔬 Connect/Probe**. |
| **`CAMERA_BUSY (2 / 0x02)`** | Camera LCD is currently open inside a Settings menu or busy writing to SD. | Press `BACK` / half-press the shutter button on the camera to return to the normal shooting view, then retry. |
| **Dry Run succeeds, but physical print fails (`LOW_POWER 144`)** | Film ejection motor requires high current. | Charge camera above **20–30%** via USB-C and verify the rear film door is clicked firmly shut. |
| **Can I print via a direct USB-C cable from my phone to the camera?** | Hardware limitation on Mini Evo & Mini Evo 2. | **No**—Fujifilm wired the USB-C port on both Mini Evo and Mini Evo 2 **for charging power only** (no USB data lines). Use Bluetooth, Evo 2 Wi-Fi, or a USB-C microSD reader. |
| **Mini Evo 2 firmware uses a new BLE UUID** | Firmware update variation. | In **🔬 Connect/Probe**, connect with **Probe Mode**, inspect **Discovered BLE GATT Services**, and tap **⬇ JSON** to share a zero-photo diagnostic log on GitHub Issues! |
