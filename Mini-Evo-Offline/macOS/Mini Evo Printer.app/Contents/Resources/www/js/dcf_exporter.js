/**
 * Full-Resolution (1600 x 600 Hardware Print) microSD DCF Exporter
 * For Fujifilm Instax Mini Evo (1920 x 2560) & Instax Mini Evo 2 (1920 x 2560 / 3168 x 4224)
 *
 * Features:
 *  - Verifies Baseline DCT JPEG (SOF0 0xFFC0) — rejects/flags progressive SOF2 so camera firmware never fails
 *  - Injects Fujifilm DCF-compliant APP1 EXIF header (Make: "FUJIFILM", Model: "INSTAX mini Evo" / "INSTAX mini Evo 2", ColorSpace: sRGB)
 *  - Formats strict 8.3 DCF filenames: DSCF0001.JPG .. DSCF9999.JPG
 *  - Builds a zero-dependency client-side ZIP archive containing DCIM/100_FUJI/DSCFxxxx.JPG ready to extract onto a microSD card
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.EvoDcfExporter = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DCF_PROFILES = {
    evo1: {
      id: "evo1",
      label: "Instax Mini Evo (1920 × 2560 • Native 5MP DCF)",
      width: 1920,
      height: 2560,
      make: "FUJIFILM",
      model: "INSTAX mini Evo",
      folder: "DCIM/100_FUJI"
    },
    evo2_compat: {
      id: "evo2_compat",
      label: "Instax Mini Evo 2 — Universal DCF (1920 × 2560)",
      width: 1920,
      height: 2560,
      make: "FUJIFILM",
      model: "INSTAX mini Evo 2",
      folder: "DCIM/100_FUJI"
    },
    evo2_13mp: {
      id: "evo2_13mp",
      label: "Instax Mini Evo 2 — Full 12.8MP Sensor (3072 × 4096)",
      width: 3072,
      height: 4096,
      make: "FUJIFILM",
      model: "INSTAX mini Evo 2",
      folder: "DCIM/100_FUJI"
    }
  };

  function formatDcfFilename(index = 1) {
    const clamped = Math.max(1, Math.min(9999, Math.floor(Number(index) || 1)));
    return `DSCF${String(clamped).padStart(4, "0")}.JPG`;
  }

  function asciiBytes(str, nullTerminate = true) {
    const s = String(str || "");
    const out = new Uint8Array(s.length + (nullTerminate ? 1 : 0));
    for (let i = 0; i < s.length; i++) {
      out[i] = s.charCodeAt(i) & 0x7f;
    }
    return out;
  }

  /**
   * Inspect JPEG markers to verify SOI (0xFFD8) and Baseline DCT (SOF0 = 0xFFC0, not Progressive SOF2 = 0xFFC2)
   */
  function inspectJpegMarkers(jpegBytes) {
    const b = jpegBytes instanceof Uint8Array ? jpegBytes : new Uint8Array(jpegBytes);
    if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) {
      return { validJpeg: false, isBaseline: false, error: "Missing JPEG SOI (0xFFD8)" };
    }
    let offset = 2;
    let isBaseline = false;
    let isProgressive = false;
    let width = 0;
    let height = 0;
    let hasExif = false;

    while (offset + 3 < b.length) {
      if (b[offset] !== 0xff) {
        offset++;
        continue;
      }
      while (offset < b.length && b[offset] === 0xff) offset++;
      if (offset >= b.length) break;
      const marker = b[offset++];
      if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS (entropy stream begins)
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) continue;
      if (offset + 1 >= b.length) break;
      const segLen = (b[offset] << 8) | b[offset + 1];
      if (segLen < 2 || offset + segLen > b.length) break;

      if (marker === 0xe1 && segLen >= 8) {
        // Check 'Exif\0\0'
        if (
          b[offset + 2] === 0x45 &&
          b[offset + 3] === 0x78 &&
          b[offset + 4] === 0x69 &&
          b[offset + 5] === 0x66
        ) {
          hasExif = true;
        }
      } else if (marker === 0xc0) {
        isBaseline = true;
        height = (b[offset + 3] << 8) | b[offset + 4];
        width = (b[offset + 5] << 8) | b[offset + 6];
      } else if (marker === 0xc2) {
        isProgressive = true;
        height = (b[offset + 3] << 8) | b[offset + 4];
        width = (b[offset + 5] << 8) | b[offset + 6];
      }
      offset += segLen;
    }

    return {
      validJpeg: true,
      isBaseline,
      isProgressive,
      hasExif,
      width,
      height
    };
  }

  /**
   * Builds a minimal Big-Endian TIFF/EXIF APP1 segment identifying FUJIFILM INSTAX mini Evo / Evo 2 + sRGB (ColorSpace=1)
   */
  function buildFujifilmExifApp1(options = {}) {
    const makeBytes = asciiBytes(options.make || "FUJIFILM", true);
    const modelBytes = asciiBytes(options.model || "INSTAX mini Evo", true);
    const softwareBytes = asciiBytes("MiniEvoOffline 1.0", true);
    const now = options.date instanceof Date ? options.date : new Date();
    const pad2 = (n) => String(n).padStart(2, "0");
    const dtStr = `${now.getFullYear()}:${pad2(now.getMonth() + 1)}:${pad2(now.getDate())} ${pad2(
      now.getHours()
    )}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
    const dtBytes = asciiBytes(dtStr, true); // 20 bytes
    const width = options.width || 1920;
    const height = options.height || 2560;

    // IFD0 has 5 entries: Make (0x010F), Model (0x0110), Orientation (0x0112), Software (0x0131), DateTime (0x0132), ExifIFDPointer (0x8769) => 6 entries
    const ifd0Count = 6;
    const ifd0Offset = 8; // Immediately after 8-byte TIFF header
    const ifd0Size = 2 + ifd0Count * 12 + 4;
    let dataCursor = ifd0Offset + ifd0Size;

    const makeOffset = dataCursor;
    dataCursor += makeBytes.length + (makeBytes.length % 2);
    const modelOffset = dataCursor;
    dataCursor += modelBytes.length + (modelBytes.length % 2);
    const softOffset = dataCursor;
    dataCursor += softwareBytes.length + (softwareBytes.length % 2);
    const dtOffset = dataCursor;
    dataCursor += dtBytes.length + (dtBytes.length % 2);

    // SubIFD (ExifIFD): ColorSpace (0xA001 = 1 sRGB), PixelXDimension (0xA002), PixelYDimension (0xA003), DateTimeOriginal (0x9003) => 4 entries
    const exifIfdOffset = dataCursor;
    const exifCount = 4;
    const exifIfdSize = 2 + exifCount * 12 + 4;
    const tiffTotalLen = exifIfdOffset + exifIfdSize;

    const tiff = new Uint8Array(tiffTotalLen);
    const view = new DataView(tiff.buffer);

    // TIFF Header: 'MM' (Big Endian), 0x002A, offset to IFD0 = 8
    tiff[0] = 0x4d;
    tiff[1] = 0x4d;
    view.setUint16(2, 0x002a, false);
    view.setUint32(4, ifd0Offset, false);

    let p = ifd0Offset;
    view.setUint16(p, ifd0Count, false);
    p += 2;

    function writeEntry(tag, type, count, valueOrOffset, inlineShort = false) {
      view.setUint16(p, tag, false);
      view.setUint16(p + 2, type, false);
      view.setUint32(p + 4, count, false);
      if (inlineShort) {
        view.setUint16(p + 8, valueOrOffset, false);
        view.setUint16(p + 10, 0, false);
      } else {
        view.setUint32(p + 8, valueOrOffset, false);
      }
      p += 12;
    }

    writeEntry(0x010f, 2, makeBytes.length, makeOffset); // Make
    writeEntry(0x0110, 2, modelBytes.length, modelOffset); // Model
    writeEntry(0x0112, 3, 1, 1, true); // Orientation = 1 (Top-Left)
    writeEntry(0x0131, 2, softwareBytes.length, softOffset); // Software
    writeEntry(0x0132, 2, dtBytes.length, dtOffset); // DateTime
    writeEntry(0x8769, 4, 1, exifIfdOffset); // ExifIFDPointer
    view.setUint32(p, 0, false); // Next IFD = 0

    tiff.set(makeBytes, makeOffset);
    tiff.set(modelBytes, modelOffset);
    tiff.set(softwareBytes, softOffset);
    tiff.set(dtBytes, dtOffset);

    p = exifIfdOffset;
    view.setUint16(p, exifCount, false);
    p += 2;
    writeEntry(0x9003, 2, dtBytes.length, dtOffset); // DateTimeOriginal (reuses dtOffset)
    writeEntry(0xa001, 3, 1, 1, true); // ColorSpace = 1 (sRGB)
    writeEntry(0xa002, 4, 1, width); // PixelXDimension
    writeEntry(0xa003, 4, 1, height); // PixelYDimension
    view.setUint32(p, 0, false);

    // Wrap in JPEG APP1 marker: 0xFF 0xE1 | length (2B) | 'Exif\0\0' (6B) | tiff
    const segPayloadLen = 2 + 6 + tiff.length;
    const app1 = new Uint8Array(2 + segPayloadLen);
    app1[0] = 0xff;
    app1[1] = 0xe1;
    app1[2] = (segPayloadLen >> 8) & 0xff;
    app1[3] = segPayloadLen & 0xff;
    app1.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 4); // 'Exif\0\0'
    app1.set(tiff, 10);
    return app1;
  }

  /**
   * Injects Fujifilm DCF EXIF APP1 header right after SOI (or after JFIF APP0), stripping old APP1 Exif if present
   */
  function injectDcfExifIntoJpeg(rawJpegBytes, profileKey = "evo1") {
    const src = rawJpegBytes instanceof Uint8Array ? rawJpegBytes : new Uint8Array(rawJpegBytes);
    const info = inspectJpegMarkers(src);
    if (!info.validJpeg) {
      throw new Error(info.error || "Invalid JPEG buffer");
    }
    if (info.isProgressive) {
      throw new Error("Progressive JPEG (SOF2) detected; Mini Evo DCF requires Baseline DCT (SOF0)");
    }
    const profile = DCF_PROFILES[profileKey] || DCF_PROFILES.evo1;
    const app1 = buildFujifilmExifApp1({
      make: profile.make,
      model: profile.model,
      width: info.width || profile.width,
      height: info.height || profile.height
    });

    // Keep SOI (2B), skip any existing APP1 Exif segments so we don't duplicate EXIF
    const chunks = [src.subarray(0, 2), app1];
    let offset = 2;
    while (offset + 3 < src.length && src[offset] === 0xff) {
      const marker = src[offset + 1];
      if (marker === 0xda) break; // SOS
      const segLen = (src[offset + 2] << 8) | src[offset + 3];
      if (segLen < 2 || offset + 2 + segLen > src.length) break;
      const isOldExif =
        marker === 0xe1 &&
        segLen >= 8 &&
        src[offset + 4] === 0x45 &&
        src[offset + 5] === 0x78 &&
        src[offset + 6] === 0x69 &&
        src[offset + 7] === 0x66;
      if (!isOldExif) {
        chunks.push(src.subarray(offset, offset + 2 + segLen));
      }
      offset += 2 + segLen;
    }
    chunks.push(src.subarray(offset));

    let total = 0;
    for (const c of chunks) total += c.length;
    const out = new Uint8Array(total);
    let cursor = 0;
    for (const c of chunks) {
      out.set(c, cursor);
      cursor += c.length;
    }
    return out;
  }

  /**
   * Pure-JS CRC32 & Uncompressed ZIP Builder (Store method 0, ideal for already-compressed JPEGs)
   * Produces a standard ZIP containing e.g. DCIM/100_FUJI/DSCF0001.JPG
   */
  const CRC_TABLE = (function () {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function buildDcfZipArchive(files) {
    // files: Array<{ path: "DCIM/100_FUJI/DSCF0001.JPG", data: Uint8Array }>
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    const now = new Date();
    const dosTime =
      ((now.getHours() & 0x1f) << 11) |
      ((now.getMinutes() & 0x3f) << 5) |
      ((now.getSeconds() >> 1) & 0x1f);
    const dosDate =
      (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
      (((now.getMonth() + 1) & 0x0f) << 4) |
      (now.getDate() & 0x1f);

    for (const entry of files) {
      const nameBytes = asciiBytes(entry.path, false);
      const data = entry.data instanceof Uint8Array ? entry.data : new Uint8Array(entry.data);
      const crc = crc32(data);

      // Local file header (30B + nameLen)
      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true); // Version needed 2.0
      lv.setUint16(6, 0, true);
      lv.setUint16(8, 0, true); // Store (no double-compression on JPEG)
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);

      // Central directory header (46B + nameLen)
      const central = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      central.set(nameBytes, 46);

      localParts.push(local, data);
      centralParts.push(central);
      offset += local.length + data.length;
    }

    let centralSize = 0;
    for (const c of centralParts) centralSize += c.length;

    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const out = new Uint8Array(offset + centralSize + eocd.length);
    let pos = 0;
    for (const part of localParts) {
      out.set(part, pos);
      pos += part.length;
    }
    for (const part of centralParts) {
      out.set(part, pos);
      pos += part.length;
    }
    out.set(eocd, pos);
    return out;
  }

  return {
    DCF_PROFILES,
    formatDcfFilename,
    inspectJpegMarkers,
    buildFujifilmExifApp1,
    injectDcfExifIntoJpeg,
    crc32,
    buildDcfZipArchive
  };
});
