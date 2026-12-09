/**
 * Fujifilm Instax Mini Evo (BO-19) & Mini Evo 2 Binary Protocol Engine
 * 100% Offline, Zero-Dependency UMD/ES-Compatible Module (Browser + Node.js)
 *
 * Packet Framing:
 *   Host -> Camera: 0x41 0x62 ('Ab') | length (2B BE) | fn (1B) | op (1B) | payload... | checksum (1B)
 *   Camera -> Host: 0x61 0x42 ('aB') | length (2B BE) | fn (1B) | op (1B) | result (1B) | data... | checksum (1B)
 *   Checksum: (255 - (sum(all preceding bytes) & 0xFF)) & 0xFF  => total packet byte sum & 0xFF === 0xFF
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.EvoProtocol = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const UUIDS = {
    PRIMARY_SERVICE: "70954782-2d83-473d-9e5f-81e1d02d5273",
    WRITE_CHAR: "70954783-2d83-473d-9e5f-81e1d02d5273",
    NOTIFY_CHAR: "70954784-2d83-473d-9e5f-81e1d02d5273",
    DEVICE_INFO_SERVICE: "0000180a-0000-1000-8000-00805f9b34fb",
    MODEL_NUMBER_CHAR: "00002a24-0000-1000-8000-00805f9b34fb",
    FIRMWARE_REV_CHAR: "00002a26-0000-1000-8000-00805f9b34fb",
    AUX_INFO_SERVICE: "0000d0ff-3c17-d293-8e48-14fe2e4da212",
    AUX_STATUS_SERVICE: "00006287-3c17-d293-8e48-14fe2e4da212",
    AUX_WIDE_SERVICE: "0000e0ff-3c17-d293-8e48-14fe2e4da212"
  };

  const SID = {
    // 0x00: Capability & Device Discovery
    VERSION_INFO: [0x00, 0x00],
    DEVICE_INFO: [0x00, 0x01],
    SUPPORT_INFO: [0x00, 0x02],

    // 0x01: Lifecycle & Hybrid Camera Pairing Registration
    SHUT_DOWN: [0x01, 0x00],
    RESET: [0x01, 0x01],
    AUTO_SLEEP: [0x01, 0x02],
    BLE_CONNECT: [0x01, 0x03],

    // 0x10: Direct Print Pipeline (600 x 800 Mini JPEG)
    PRINT_DOWNLOAD_START: [0x10, 0x00],
    PRINT_DOWNLOAD_DATA: [0x10, 0x01],
    PRINT_DOWNLOAD_END: [0x10, 0x02],
    PRINT_DOWNLOAD_CANCEL: [0x10, 0x03],
    PRINT_EXECUTE: [0x10, 0x80],
    EJECT_FILM_COVER: [0x10, 0x81],

    // 0x30: Hardware LED & Sensor Telemetry
    XYZ_AXIS_INFO: [0x30, 0x00],
    LED_PATTERN: [0x30, 0x01],
    ADDITIONAL_INFO: [0x30, 0x10],

    // 0x80 - 0x8A: Hybrid Camera Specific (Mini Evo & Mini Evo 2)
    CAMERA_SETTINGS_SET: [0x80, 0x00],
    CAMERA_SETTINGS_GET: [0x80, 0x01],
    FRAME_DOWNLOAD_START: [0x83, 0x00],
    FRAME_DOWNLOAD_DATA: [0x83, 0x01],
    FRAME_DOWNLOAD_END: [0x83, 0x02],
    CAMERA_LOG_SUBTOTAL_START: [0x84, 0x00],
    LIVE_VIEW_START: [0x8a, 0x00],
    LIVE_VIEW_RECEIVE: [0x8a, 0x01],
    LIVE_VIEW_STOP: [0x8a, 0x02],
    LIVE_VIEW_TAKE_PICTURE: [0x8a, 0x10],
    POST_VIEW_UPLOAD_START: [0x8a, 0x20],
    POST_VIEW_UPLOAD_DATA: [0x8a, 0x21],
    POST_VIEW_UPLOAD_END: [0x8a, 0x22],
    POST_VIEW_PRINT: [0x8a, 0x30]
  };

  const RESULT_CODES = {
    0: { name: "OK", message: "Command accepted" },
    1: { name: "PRINTER_BUSY", message: "Printer engine is currently busy" },
    2: { name: "CAMERA_BUSY", message: "Camera is busy (exit menus or playback on camera LCD)" },
    127: { name: "PENDING_RESPONSE", message: "Operation in progress" },
    128: { name: "SID_NOT_SUPPORTED", message: "Command not supported by this firmware/mode" },
    129: { name: "PARAMETER_ERROR", message: "Invalid parameter or payload size out of bounds" },
    130: { name: "SEQUENCE_ERROR", message: "Out-of-sequence command (power-cycle camera if stuck)" },
    131: { name: "OTHER_USED_ERROR", message: "Camera is actively locked by another paired device" },
    132: {
      name: "SECURITY_CODE_ERROR",
      message: "Camera rejected pairing security code/token. Put camera in PAIRING REGISTRATION mode and verify PIN/token."
    },
    133: { name: "TIME_OUT_ERROR", message: "Transfer timed out on camera ASIC; power-cycle camera" },
    144: { name: "LOW_POWER_ERROR", message: "Battery too low to drive film ejection motor (charge >20%)" },
    145: { name: "BATTERY_NO_MOUNT", message: "Battery fault" },
    146: { name: "BATTERY_OVERHEAT", message: "Camera battery overheated; allow to cool" },
    176: { name: "CAMERA_COVER_OPEN", message: "Rear film door is open; click firmly shut" },
    177: { name: "CAMERA_NO_FILM", message: "No film pack installed (0 sheets)" },
    178: { name: "CAMERA_NO_PAPER", message: "Film cartridge is empty (0/10 remaining)" },
    179: { name: "CAMERA_IMAGE_ERROR", message: "Camera rejected JPEG structure (requires baseline 600x800 sRGB JPEG)" },
    180: { name: "CAMERA_JAMMED", message: "Film jam detected" },
    181: { name: "CAMERA_PRINT_FAULT", message: "Hardware print head fault" },
    192: { name: "MEMORY_FULL_ERROR", message: "Camera internal memory full" },
    193: { name: "POST_VIEW_PRINT_ERROR", message: "Cannot trigger post-view print in current camera state" },
    194: { name: "NOW_PRINTING", message: "Camera is currently exposing/ejecting film" },
    240: { name: "SW_ABNORMALITY", message: "Firmware abnormality; power-cycle camera" },
    241: { name: "HW_ABNORMALITY", message: "Hardware abnormality" },
    242: { name: "MECHA_ABNORMALITY", message: "Mechanical film transport abnormality" }
  };

  const DEVICE_MODELS = {
    "BO-19": { label: "Instax Mini Evo (1st Gen)", generation: 1, width: 600, height: 800, maxBytes: 102400, chunkSize: 900 },
    "FI019": { label: "Instax Mini Evo", generation: 1, width: 600, height: 800, maxBytes: 102400, chunkSize: 900 },
    "FI039": { label: "Instax Mini Evo 2", generation: 2, width: 600, height: 800, maxBytes: 153600, chunkSize: 900 },
    "EVO2": { label: "Instax Mini Evo 2", generation: 2, width: 600, height: 800, maxBytes: 153600, chunkSize: 900 },
    "FI033": { label: "Instax Mini Link 3", generation: 1, width: 600, height: 800, maxBytes: 55000, chunkSize: 600 },
    "BO-22": { label: "Instax Link WIDE", generation: 1, width: 1260, height: 840, maxBytes: 110000, chunkSize: 1800 },
    "FI017": { label: "Instax SQUARE Link", generation: 1, width: 800, height: 800, maxBytes: 60000, chunkSize: 900 }
  };

  function computeChecksum(bytes) {
    let sum = 0;
    for (let i = 0; i < bytes.length; i++) {
      sum = (sum + bytes[i]) & 0xff;
    }
    return (255 - sum) & 0xff;
  }

  function toUint8Array(input) {
    if (!input) return new Uint8Array(0);
    if (input instanceof Uint8Array) return input;
    if (Array.isArray(input)) return new Uint8Array(input);
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (typeof Buffer !== "undefined" && Buffer.isBuffer(input)) return new Uint8Array(input);
    throw new TypeError("Unsupported byte payload type");
  }

  function bytesToHex(bytes, sep = " ") {
    const arr = toUint8Array(bytes);
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      out.push(arr[i].toString(16).padStart(2, "0").toUpperCase());
    }
    return out.join(sep);
  }

  function hexToBytes(hexStr) {
    const clean = String(hexStr || "").replace(/[^0-9a-fA-F]/g, "");
    if (clean.length % 2 !== 0) {
      throw new Error("Hex string must have an even number of hex digits");
    }
    const out = new Uint8Array(clean.length / 2);
    for (let i = 0; i < out.length; i++) {
      out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
  }

  function encodePacket(sid, payload) {
    const data = toUint8Array(payload);
    const totalLen = 7 + data.length;
    const buf = new Uint8Array(totalLen);
    buf[0] = 0x41; // 'A'
    buf[1] = 0x62; // 'b'
    buf[2] = (totalLen >> 8) & 0xff;
    buf[3] = totalLen & 0xff;
    buf[4] = sid[0] & 0xff;
    buf[5] = sid[1] & 0xff;
    if (data.length > 0) {
      buf.set(data, 6);
    }
    buf[totalLen - 1] = computeChecksum(buf.subarray(0, totalLen - 1));
    return buf;
  }

  function decodePacket(rawBytes) {
    const buf = toUint8Array(rawBytes);
    if (buf.length < 7) {
      return { valid: false, error: `Packet too short (${buf.length} bytes)` };
    }
    const isDeviceReply = buf[0] === 0x61 && buf[1] === 0x42; // 'aB'
    const isHostCmd = buf[0] === 0x41 && buf[1] === 0x62; // 'Ab'
    if (isDeviceReply && buf.length < 8) {
      return { valid: false, error: `Reply packet too short (${buf.length} bytes)` };
    }
    if (!isDeviceReply && !isHostCmd) {
      return {
        valid: false,
        error: `Invalid magic header 0x${buf[0].toString(16)}${buf[1].toString(16)}`
      };
    }
    const declaredLen = (buf[2] << 8) | buf[3];
    if (buf.length < declaredLen) {
      return {
        valid: false,
        incomplete: true,
        declaredLen,
        actualLen: buf.length,
        error: `Incomplete frame (${buf.length}/${declaredLen} bytes)`
      };
    }
    const frame = buf.subarray(0, declaredLen);
    const expectedChecksum = computeChecksum(frame.subarray(0, declaredLen - 1));
    const actualChecksum = frame[declaredLen - 1];
    const checksumOk = expectedChecksum === actualChecksum;
    const fn = frame[4];
    const op = frame[5];

    if (isDeviceReply) {
      const resultCode = frame[6];
      const payload = frame.subarray(7, declaredLen - 1);
      const resultMeta = RESULT_CODES[resultCode] || {
        name: `CODE_${resultCode}`,
        message: resultCode === 0 ? "OK" : `Camera returned status ${resultCode} (0x${resultCode.toString(16)})`
      };
      return {
        valid: checksumOk,
        direction: "RX",
        length: declaredLen,
        sid: [fn, op],
        sidName: lookupSidName(fn, op),
        resultCode,
        resultName: resultMeta.name,
        resultMessage: resultMeta.message,
        ok: checksumOk && resultCode === 0,
        payload,
        checksumOk,
        expectedChecksum,
        actualChecksum,
        raw: frame
      };
    } else {
      const payload = frame.subarray(6, declaredLen - 1);
      return {
        valid: checksumOk,
        direction: "TX",
        length: declaredLen,
        sid: [fn, op],
        sidName: lookupSidName(fn, op),
        payload,
        checksumOk,
        expectedChecksum,
        actualChecksum,
        raw: frame
      };
    }
  }

  function lookupSidName(fn, op) {
    for (const [name, pair] of Object.entries(SID)) {
      if (pair[0] === fn && pair[1] === op) return name;
    }
    return `SID_0x${fn.toString(16).padStart(2, "0")}_0x${op.toString(16).padStart(2, "0")}`;
  }

  /**
   * Stream Reassembler for chunked BLE GATT notifications (182-byte / 20-byte MTU splits)
   */
  class PacketAssembler {
    constructor(onPacket) {
      this.buffer = new Uint8Array(0);
      this.onPacket = onPacket;
    }

    push(chunk) {
      const incoming = toUint8Array(chunk);
      if (incoming.length === 0) return;
      const merged = new Uint8Array(this.buffer.length + incoming.length);
      merged.set(this.buffer, 0);
      merged.set(incoming, this.buffer.length);
      this.buffer = merged;

      while (this.buffer.length >= 4) {
        // Sync to 'aB' (0x61 0x42) or 'Ab' (0x41 0x62)
        let syncIdx = -1;
        for (let i = 0; i <= this.buffer.length - 2; i++) {
          if (
            (this.buffer[i] === 0x61 && this.buffer[i + 1] === 0x42) ||
            (this.buffer[i] === 0x41 && this.buffer[i + 1] === 0x62)
          ) {
            syncIdx = i;
            break;
          }
        }
        if (syncIdx === -1) {
          this.buffer = this.buffer.subarray(this.buffer.length - 1);
          break;
        }
        if (syncIdx > 0) {
          this.buffer = this.buffer.subarray(syncIdx);
        }
        if (this.buffer.length < 4) break;
        const frameLen = (this.buffer[2] << 8) | this.buffer[3];
        if (frameLen < 7 || frameLen > 8192) {
          // Corrupt length header; advance past false magic bytes
          this.buffer = this.buffer.subarray(2);
          continue;
        }
        if (this.buffer.length < frameLen) {
          break; // Wait for remaining BLE notification fragments
        }
        const packetBytes = this.buffer.slice(0, frameLen);
        this.buffer = this.buffer.subarray(frameLen);
        const decoded = decodePacket(packetBytes);
        if (this.onPacket) this.onPacket(decoded);
      }
    }

    reset() {
      this.buffer = new Uint8Array(0);
    }
  }

  /**
   * Build BLE_CONNECT (0x01, 0x03) Pairing / Session Authentication Payload
   * Supports:
   *  - mode 'auto' / 'token': 4-8 byte persistent client token + optional 4-digit numeric PIN
   *  - mode 'pin': ASCII/BCD numeric PIN from camera LCD during PAIRING REGISTRATION
   *  - mode 'raw': Custom hex bytes for protocol probing on new firmware
   */
  function buildBleConnectPacket(options = {}) {
    const mode = options.mode || "token";
    if (mode === "raw" && options.rawHex) {
      return encodePacket(SID.BLE_CONNECT, hexToBytes(options.rawHex));
    }
    if (mode === "empty") {
      return encodePacket(SID.BLE_CONNECT, new Uint8Array([0x00, 0x00, 0x00, 0x00]));
    }
    if (mode === "pin" && options.pin) {
      const cleanPin = String(options.pin).trim();
      const pinBytes = new Uint8Array(cleanPin.length);
      for (let i = 0; i < cleanPin.length; i++) {
        pinBytes[i] = cleanPin.charCodeAt(i) & 0xff;
      }
      return encodePacket(SID.BLE_CONNECT, pinBytes);
    }
    // Default persistent registration token (4-byte client ID + 4-byte numeric passkey/0)
    const tokenBytes = options.clientTokenHex
      ? hexToBytes(options.clientTokenHex)
      : new Uint8Array([0x45, 0x56, 0x4f, 0x31]); // 'EVO1'
    let pinNum = 0;
    if (options.pin && /^\d+$/.test(String(options.pin).trim())) {
      pinNum = parseInt(String(options.pin).trim(), 10) >>> 0;
    }
    const payload = new Uint8Array(8);
    payload.set(tokenBytes.subarray(0, 4), 0);
    payload[4] = (pinNum >>> 24) & 0xff;
    payload[5] = (pinNum >>> 16) & 0xff;
    payload[6] = (pinNum >>> 8) & 0xff;
    payload[7] = pinNum & 0xff;
    return encodePacket(SID.BLE_CONNECT, payload);
  }

  /**
   * High-level Packet Builders
   */
  const Builders = {
    versionInfo: () => encodePacket(SID.VERSION_INFO, []),
    deviceInfo: (kind = 1) => encodePacket(SID.DEVICE_INFO, [kind & 0xff]),
    supportInfo: (kind = 0) => encodePacket(SID.SUPPORT_INFO, [kind & 0xff]),
    bleConnect: (opts) => buildBleConnectPacket(opts),
    printDownloadStart: (jpegByteLength, printOption = 0x00) => {
      // PictureType 0x02 = JPEG; printOption 0x00 = instax-Rich, 0x08 = instax-Natural (3D-LUT)
      const p = new Uint8Array(8);
      p[0] = 0x02;
      p[1] = printOption & 0xff;
      p[2] = 0x00;
      p[3] = 0x00;
      p[4] = (jpegByteLength >>> 24) & 0xff;
      p[5] = (jpegByteLength >>> 16) & 0xff;
      p[6] = (jpegByteLength >>> 8) & 0xff;
      p[7] = jpegByteLength & 0xff;
      return encodePacket(SID.PRINT_DOWNLOAD_START, p);
    },
    printDownloadData: (chunkIndex, chunkBytes, chunkSize) => {
      const data = toUint8Array(chunkBytes);
      const targetLen = chunkSize || data.length;
      const p = new Uint8Array(4 + targetLen);
      p[0] = (chunkIndex >>> 24) & 0xff;
      p[1] = (chunkIndex >>> 16) & 0xff;
      p[2] = (chunkIndex >>> 8) & 0xff;
      p[3] = chunkIndex & 0xff;
      p.set(data.subarray(0, targetLen), 4);
      // Remaining trailing bytes in final chunk stay 0x00-padded as required by Instax ASIC
      return encodePacket(SID.PRINT_DOWNLOAD_DATA, p);
    },
    printDownloadEnd: () => encodePacket(SID.PRINT_DOWNLOAD_END, []),
    printDownloadCancel: () => encodePacket(SID.PRINT_DOWNLOAD_CANCEL, []),
    printExecute: () => encodePacket(SID.PRINT_EXECUTE, []),
    ejectFilmCover: () => encodePacket(SID.EJECT_FILM_COVER, []),
    ledPattern: (r = 0, g = 255, b = 180, pattern = 1) =>
      encodePacket(SID.LED_PATTERN, [pattern & 0xff, 0x01, b & 0xff, g & 0xff, r & 0xff, 0x05]),
    ledOff: () => encodePacket(SID.LED_PATTERN, [0x00, 0x00, 0x00, 0x00, 0x00, 0x00]),
    liveViewStart: (mode = 0x00) => encodePacket(SID.LIVE_VIEW_START, [mode & 0xff]),
    liveViewReceive: (seq = 0) =>
      encodePacket(SID.LIVE_VIEW_RECEIVE, [
        (seq >>> 24) & 0xff,
        (seq >>> 16) & 0xff,
        (seq >>> 8) & 0xff,
        seq & 0xff
      ]),
    liveViewStop: () => encodePacket(SID.LIVE_VIEW_STOP, []),
    liveViewTakePicture: (flashMode = 0x00) =>
      encodePacket(SID.LIVE_VIEW_TAKE_PICTURE, [flashMode & 0xff]),
    postViewPrint: () => encodePacket(SID.POST_VIEW_PRINT, [])
  };

  /**
   * Parsers for SUPPORT_INFO & VERSION_INFO responses
   */
  const Parsers = {
    versionInfo(payload) {
      const p = toUint8Array(payload);
      const flags = p[0] || 0;
      return {
        canPrint: Boolean(flags & 0x01),
        canLiveView: Boolean(flags & 0x02),
        canUrlUpload: Boolean(flags & 0x04),
        canFrameSet: Boolean(flags & 0x08),
        canCameraLog: Boolean(flags & 0x10),
        rawFlags: flags
      };
    },
    deviceInfoString(payload) {
      const p = toUint8Array(payload);
      if (p.length <= 1) return "";
      // Layout can be [kind, len, ...ascii] or [kind, ...ascii]
      let start = 1;
      let end = p.length;
      if (p.length >= 3 && p[1] === p.length - 2) {
        start = 2;
      }
      let s = "";
      for (let i = start; i < end; i++) {
        if (p[i] === 0) break;
        if (p[i] >= 0x20 && p[i] <= 0x7e) s += String.fromCharCode(p[i]);
      }
      return s.trim();
    },
    imageSupportInfo(payload) {
      const p = toUint8Array(payload);
      // Offset 0 may carry infoKind byte (0x00) depending on firmware
      const off = p.length >= 12 && p[0] === 0x00 && ((p[1] << 8) | p[2]) >= 400 ? 1 : 0;
      if (p.length < off + 6) {
        return { width: 600, height: 800, picType: 2, supports3dLut: true, maxBytes: 102400 };
      }
      const width = (p[off] << 8) | p[off + 1];
      const height = (p[off + 2] << 8) | p[off + 3];
      const picType = p[off + 4];
      const picOption = p[off + 5];
      let maxBytes = 102400;
      if (p.length >= off + 10) {
        const reported =
          ((p[off + 6] << 24) >>> 0) + (p[off + 7] << 16) + (p[off + 8] << 8) + p[off + 9];
        if (reported >= 16384 && reported <= 2097152) maxBytes = reported;
      }
      return {
        width: width || 600,
        height: height || 800,
        picType,
        picOption,
        supports3dLut: Boolean(picOption & 0x08),
        maxBytes
      };
    },
    batteryInfo(payload) {
      const p = toUint8Array(payload);
      const off = p.length >= 5 && p[0] === 0x01 ? 1 : 0;
      const level = (p[off] || 0) & 0x07;
      const isCharging = Boolean((p[off] || 0) & 0x08);
      const percent = Math.min(100, Math.max(0, p[off + 1] !== undefined ? p[off + 1] : level * 25));
      return { level, percent, isCharging };
    },
    printerStatus(payload) {
      const p = toUint8Array(payload);
      const off = p.length >= 5 && p[0] === 0x02 ? 1 : 0;
      const filmByte = p[off] !== undefined ? p[off] : 0;
      const filmRemaining = filmByte & 0x0f;
      const batteryBars = (filmByte >> 4) & 0x07;
      const isCharging = Boolean(filmByte & 0x80);
      const printState = p[off + 2] !== undefined ? p[off + 2] : 0;
      const waitSeconds = p[off + 3] !== undefined ? p[off + 3] : 14;
      return {
        filmRemaining: filmRemaining <= 10 ? filmRemaining : 0,
        batteryBars,
        isCharging,
        printState,
        isIdle: printState === 0,
        coverOpen: printState === 1,
        noFilm: printState === 2,
        isBusy: printState === 127,
        waitSeconds
      };
    },
    chunkSizeFromDownloadStart(payload, fallback = 900) {
      const p = toUint8Array(payload);
      if (p.length >= 4) {
        const size = ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
        if (size >= 128 && size <= 4096) return size;
      }
      return fallback;
    }
  };

  function sliceJpegIntoChunks(jpegBytes, chunkSize = 900) {
    const src = toUint8Array(jpegBytes);
    const totalChunks = Math.ceil(src.length / chunkSize);
    const chunks = [];
    for (let i = 0; i < totalChunks; i++) {
      const slice = src.subarray(i * chunkSize, Math.min(src.length, (i + 1) * chunkSize));
      chunks.push({
        index: i,
        rawSlice: slice,
        packet: Builders.printDownloadData(i, slice, chunkSize)
      });
    }
    return chunks;
  }

  /**
   * Splits an outbound protocol packet into BLE MTU-safe write slices (default 182 bytes, matching official app)
   */
  function splitForBleMtu(packetBytes, maxWriteLen = 182) {
    const src = toUint8Array(packetBytes);
    if (src.length <= maxWriteLen) return [src];
    const parts = [];
    for (let offset = 0; offset < src.length; offset += maxWriteLen) {
      parts.push(src.subarray(offset, Math.min(src.length, offset + maxWriteLen)));
    }
    return parts;
  }

  return {
    UUIDS,
    SID,
    RESULT_CODES,
    DEVICE_MODELS,
    computeChecksum,
    bytesToHex,
    hexToBytes,
    encodePacket,
    decodePacket,
    lookupSidName,
    PacketAssembler,
    buildBleConnectPacket,
    Builders,
    Parsers,
    sliceJpegIntoChunks,
    splitForBleMtu
  };
});
