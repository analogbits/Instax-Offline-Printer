/**
 * Instax Mini Evo & Mini Evo 2 — 100% Offline Mobile & Web Creative Studio Controller
 * Coordinates:
 *  - 10 Lens Dial Effects × 10 Film Dial Effects (100 Combinations!) + Mini Evo 2 Expanded View
 *  - Multi-Photo Collage Studio (up to 9 photos), Frames, Stickers, Banners, Date Stamp & Offline QR Codes
 *  - Direct Print over Native Capacitor BLE, Native Evo 2 Wi-Fi, Web Bluetooth, Local Bridge, or Virtual Evo Simulator
 *  - Hybrid Remote Shutter & Live View Monitor
 *  - Full-Resolution 1600×600 Hardware Print microSD DCF Exporter (DSCFxxxx.JPG & DCIM/100_FUJI ZIP)
 *  - Live BLE/Wi-Fi GATT Protocol Probe & Raw Hex Packet Console
 */
(function () {
  "use strict";

  const Proto = window.EvoProtocol;
  const Transports = window.EvoTransports;
  const Dcf = window.EvoDcfExporter;

  const LENS_EFFECTS = [
    { id: "normal", label: "01 Normal", badge: "NRM" },
    { id: "vignette", label: "02 Vignette", badge: "VIG" },
    { id: "soft", label: "03 Soft Focus", badge: "SFT" },
    { id: "blur", label: "04 Tilt Blur", badge: "BLR" },
    { id: "fisheye", label: "05 Fisheye", badge: "FSH" },
    { id: "colorshift", label: "06 Color Shift", badge: "RGB" },
    { id: "lightleak", label: "07 Light Leak", badge: "LEK" },
    { id: "mirror", label: "08 Mirror", badge: "MIR" },
    { id: "doubleexp", label: "09 Double Exp", badge: "DBL" },
    { id: "halfframe", label: "10 Half-Frame", badge: "HLF" }
  ];

  const FILM_EFFECTS = [
    { id: "normal", label: "01 Normal", badge: "STD" },
    { id: "vivid", label: "02 Vivid", badge: "VIV" },
    { id: "pale", label: "03 Pale", badge: "PAL" },
    { id: "canvas", label: "04 Canvas", badge: "CNV" },
    { id: "mono", label: "05 Monochrome", badge: "B&W" },
    { id: "sepia", label: "06 Sepia", badge: "SEP" },
    { id: "yellow", label: "07 Yellow", badge: "YLW" },
    { id: "red", label: "08 Red", badge: "RED" },
    { id: "blue", label: "09 Blue", badge: "BLU" },
    { id: "retro", label: "10 Retro", badge: "RTR" }
  ];

  const COLLAGE_LAYOUTS = [
    { id: "single", label: "Single Photo", slots: 1 },
    { id: "split2H", label: "2-Split Top/Bottom", slots: 2 },
    { id: "split2V", label: "2-Split Left/Right", slots: 2 },
    { id: "strip3", label: "3-Strip Photobooth", slots: 3 },
    { id: "hero3", label: "Hero + 2 Bottom", slots: 3 },
    { id: "grid4", label: "2×2 Quad Grid", slots: 4 },
    { id: "grid6", label: "2×3 Six-Pack", slots: 6 },
    { id: "grid9", label: "3×3 Nine-Grid", slots: 9 }
  ];

  const FRAME_STYLES = [
    { id: "none", label: "Full Bleed (No Border)" },
    { id: "classic_white", label: "Classic Instax Mini Card" },
    { id: "obsidian_matte", label: "Obsidian Black Matte" },
    { id: "film_sprockets", label: "35mm Cinema Sprockets" },
    { id: "copper_foil", label: "Evo Rose-Copper Bevel" },
    { id: "sunset_ombre", label: "Sunset Gradient Matte" },
    { id: "postage_stamp", label: "Perforated Postage Stamp" }
  ];

  const STICKERS = [
    { id: "none", label: "None" },
    { id: "sparkle", label: "✨ Sparkles", text: "✨" },
    { id: "heart", label: "❤️ Red Heart", text: "❤️" },
    { id: "camera", label: "📸 Rangefinder", text: "📸" },
    { id: "film", label: "🎞️ Film Strip", text: "🎞️" },
    { id: "crown", label: "👑 Doodle Crown", vector: "crown" },
    { id: "sunburst", label: "☀️ Gold Sunburst", vector: "sunburst" },
    { id: "cherry", label: "🌸 Cherry Blossom", text: "🌸" },
    { id: "party", label: "🎉 Celebration", text: "🎉" },
    { id: "coffee", label: "☕️ Cafe Moment", text: "☕️" }
  ];

  const state = {
    photos: [],
    panX: 0,
    panY: 0,
    zoom: 1.0,
    rotation: 0,
    fitMode: "cover",
    collage: "single",
    collageGap: 10,
    lensEffect: "normal",
    filmEffect: "normal",
    expandedView: false,
    brightness: 0,
    contrast: 0,
    saturation: 0,
    grain: 12,
    frameStyle: "none",
    dateStamp: false,
    dateColor: "#ff8c1a",
    captionText: "",
    bannerStyle: "ribbon",
    bannerX: 0.5,
    bannerY: 0.88,
    stickerId: "none",
    stickerX: 0.82,
    stickerY: 0.16,
    stickerScale: 1.0,
    qrText: "",
    qrPos: "br",
    naturalLut: false,
    dryRun: false,
    maxKb: 60,
    dragFocus: "auto",
    dcfIndex: Number(localStorage.getItem("evo_dcf_index") || 1),
    clientTokenHex: localStorage.getItem("evo_client_token") || generateClientToken()
  };

  function generateClientToken() {
    const arr = new Uint8Array(4);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(arr);
    } else {
      for (let i = 0; i < 4; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    const hex = Array.from(arr)
      .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
      .join("");
    try {
      localStorage.setItem("evo_client_token", hex);
    } catch (_) {}
    return hex;
  }

  let previewCanvas = null;
  let previewCtx = null;
  let liveViewTimer = null;
  let liveViewSeq = 0;

  const session = new Transports.EvoSession({
    onLog: (entry) => appendLog(entry.message, entry.level),
    onPacket: (pktEntry) => appendPacketRow(pktEntry),
    onDisconnect: () => updateConnectionBadges()
  });

  function $(id) {
    return document.getElementById(id);
  }

  function createSampleArtwork() {
    const c = document.createElement("canvas");
    c.width = 900;
    c.height = 1200;
    const g = c.getContext("2d");

    // Warm twilight gradient sky
    const sky = g.createLinearGradient(0, 0, 0, 1200);
    sky.addColorStop(0, "#182338");
    sky.addColorStop(0.42, "#463957");
    sky.addColorStop(0.72, "#c96d4b");
    sky.addColorStop(1, "#f2b880");
    g.fillStyle = sky;
    g.fillRect(0, 0, 900, 1200);

    // Golden sun disc
    const sun = g.createRadialGradient(450, 560, 20, 450, 560, 260);
    sun.addColorStop(0, "#fff7df");
    sun.addColorStop(0.35, "#ffd08a");
    sun.addColorStop(1, "rgba(255, 160, 95, 0)");
    g.fillStyle = sun;
    g.beginPath();
    g.arc(450, 560, 260, 0, Math.PI * 2);
    g.fill();

    // Layered mountain ridges
    const ridges = [
      { y: 690, amp: 85, seed: 1.2, color: "#362b42" },
      { y: 800, amp: 70, seed: 2.6, color: "#231d2e" },
      { y: 920, amp: 52, seed: 4.1, color: "#14131c" }
    ];
    for (const r of ridges) {
      g.fillStyle = r.color;
      g.beginPath();
      g.moveTo(0, 1200);
      for (let x = 0; x <= 900; x += 18) {
        const y =
          r.y -
          Math.sin(x * 0.008 + r.seed) * r.amp -
          Math.cos(x * 0.021 - r.seed) * (r.amp * 0.36);
        g.lineTo(x, y);
      }
      g.lineTo(900, 1200);
      g.closePath();
      g.fill();
    }

    // Subtle rangefinder reticle badge
    g.strokeStyle = "rgba(255,245,230,0.34)";
    g.lineWidth = 3;
    g.strokeRect(86, 86, 728, 1028);
    g.fillStyle = "rgba(255,245,230,0.86)";
    g.font = "600 28px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    g.textAlign = "center";
    g.fillText("MINI EVO • OFFLINE STUDIO", 450, 1068);
    return c;
  }

  /**
   * Core Parametric Render Pipeline — renders at ANY target resolution (600x800 BLE or 1920x2560 / 3072x4096 Full-Res DCF!)
   */
  function renderSceneToCanvas(targetCanvas, width = 600, height = 800) {
    targetCanvas.width = width;
    targetCanvas.height = height;
    const ctx = targetCanvas.getContext("2d", { willReadFrequently: true });
    const scaleFactor = width / 600;

    // 1. Base background
    ctx.fillStyle = state.fitMode === "contain" ? "#f6f4ef" : "#111216";
    ctx.fillRect(0, 0, width, height);

    // Compute inner photo viewport (accounts for Frame Style or Mini Evo 2 Expanded View)
    let padLeft = 0,
      padTop = 0,
      padRight = 0,
      padBottom = 0;

    if (state.frameStyle === "classic_white") {
      padLeft = padRight = Math.round(36 * scaleFactor);
      padTop = Math.round(38 * scaleFactor);
      padBottom = Math.round(112 * scaleFactor);
    } else if (state.frameStyle === "obsidian_matte" || state.frameStyle === "copper_foil" || state.frameStyle === "sunset_ombre") {
      padLeft = padRight = Math.round(32 * scaleFactor);
      padTop = Math.round(32 * scaleFactor);
      padBottom = Math.round(84 * scaleFactor);
    } else if (state.frameStyle === "film_sprockets") {
      padLeft = padRight = Math.round(52 * scaleFactor);
      padTop = padBottom = Math.round(24 * scaleFactor);
    } else if (state.frameStyle === "postage_stamp") {
      padLeft = padRight = padTop = padBottom = Math.round(38 * scaleFactor);
    }

    if (state.expandedView) {
      // Mini Evo 2 Expanded View wide cinema dark framing bars
      padTop = Math.max(padTop, Math.round(54 * scaleFactor));
      padBottom = Math.max(padBottom, Math.round(54 * scaleFactor));
    }

    const viewX = padLeft;
    const viewY = padTop;
    const viewW = Math.max(64, width - padLeft - padRight);
    const viewH = Math.max(64, height - padTop - padBottom);

    // 2. Render Photo(s) / Collage into an offscreen viewport buffer so Lens & Film effects clip cleanly
    const photoBuf = document.createElement("canvas");
    photoBuf.width = viewW;
    photoBuf.height = viewH;
    const pctx = photoBuf.getContext("2d", { willReadFrequently: true });
    pctx.fillStyle = state.fitMode === "contain" ? "#f4f2ed" : "#15161a";
    pctx.fillRect(0, 0, viewW, viewH);

    const sources = state.photos.length > 0 ? state.photos : [sampleArt];
    drawCollageSlots(pctx, sources, viewW, viewH, scaleFactor);

    // 3. Apply Lens Dial Effect (Spatial / Optical)
    applyLensEffect(pctx, photoBuf, viewW, viewH, scaleFactor);

    // 4. Apply Film Dial Effect + Color/Grain Grading
    applyFilmEffect(pctx, viewW, viewH, scaleFactor);

    // 5. Draw Decorative Frame Background & Composite Photo Viewport
    drawFrameBackdrop(ctx, width, height, scaleFactor);
    ctx.drawImage(photoBuf, viewX, viewY);
    drawFrameForeground(ctx, width, height, viewX, viewY, viewW, viewH, scaleFactor);

    // 6. Vintage LED Date Stamp ('YY MM DD)
    if (state.dateStamp) {
      drawDateStamp(ctx, viewX, viewY, viewW, viewH, scaleFactor);
    }

    // 7. Sticker Overlay
    if (state.stickerId && state.stickerId !== "none") {
      drawSticker(ctx, width, height, scaleFactor);
    }

    // 8. Custom Banner / Caption
    if (state.captionText && state.captionText.trim()) {
      drawBanner(ctx, width, height, scaleFactor);
    }

    // 9. Scannable Offline QR Stamp
    if (state.qrText && state.qrText.trim() && typeof window.qrcode === "function") {
      drawQrStamp(ctx, width, height, scaleFactor);
    }
  }

  function getCollageRects(layoutId, w, h, gap) {
    const g = gap;
    switch (layoutId) {
      case "split2H": {
        const sh = (h - g) / 2;
        return [
          { x: 0, y: 0, w, h: sh },
          { x: 0, y: sh + g, w, h: sh }
        ];
      }
      case "split2V": {
        const sw = (w - g) / 2;
        return [
          { x: 0, y: 0, w: sw, h },
          { x: sw + g, y: 0, w: sw, h }
        ];
      }
      case "strip3": {
        const sh = (h - g * 2) / 3;
        return [
          { x: 0, y: 0, w, h: sh },
          { x: 0, y: sh + g, w, h: sh },
          { x: 0, y: (sh + g) * 2, w, h: sh }
        ];
      }
      case "hero3": {
        const topH = Math.round((h - g) * 0.58);
        const botH = h - g - topH;
        const sw = (w - g) / 2;
        return [
          { x: 0, y: 0, w, h: topH },
          { x: 0, y: topH + g, w: sw, h: botH },
          { x: sw + g, y: topH + g, w: sw, h: botH }
        ];
      }
      case "grid4": {
        const sw = (w - g) / 2;
        const sh = (h - g) / 2;
        return [
          { x: 0, y: 0, w: sw, h: sh },
          { x: sw + g, y: 0, w: sw, h: sh },
          { x: 0, y: sh + g, w: sw, h: sh },
          { x: sw + g, y: sh + g, w: sw, h: sh }
        ];
      }
      case "grid6": {
        const sw = (w - g) / 2;
        const sh = (h - g * 2) / 3;
        const rects = [];
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 2; c++) {
            rects.push({ x: c * (sw + g), y: r * (sh + g), w: sw, h: sh });
          }
        }
        return rects;
      }
      case "grid9": {
        const sw = (w - g * 2) / 3;
        const sh = (h - g * 2) / 3;
        const rects = [];
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 3; c++) {
            rects.push({ x: c * (sw + g), y: r * (sh + g), w: sw, h: sh });
          }
        }
        return rects;
      }
      case "single":
      default:
        return [{ x: 0, y: 0, w, h }];
    }
  }

  function drawImageInSlot(ctx, img, slot, isPrimary) {
    const iw = img.naturalWidth || img.width || 600;
    const ih = img.naturalHeight || img.height || 800;
    ctx.save();
    ctx.beginPath();
    ctx.rect(slot.x, slot.y, slot.w, slot.h);
    ctx.clip();

    const cx = slot.x + slot.w / 2;
    const cy = slot.y + slot.h / 2;
    ctx.translate(cx, cy);

    if (isPrimary) {
      ctx.translate(state.panX * slot.w * 0.5, state.panY * slot.h * 0.5);
      ctx.rotate((state.rotation * Math.PI) / 180);
    }

    const rot90 = isPrimary && Math.abs(state.rotation % 180) === 90;
    const effW = rot90 ? ih : iw;
    const effH = rot90 ? iw : ih;
    const baseScale =
      state.fitMode === "contain"
        ? Math.min(slot.w / effW, slot.h / effH)
        : Math.max(slot.w / effW, slot.h / effH);
    const finalScale = baseScale * (isPrimary ? state.zoom : 1.0);

    ctx.scale(finalScale, finalScale);
    ctx.drawImage(img, -iw / 2, -ih / 2, iw, ih);
    ctx.restore();
  }

  function drawCollageSlots(ctx, sources, w, h, scaleFactor) {
    const gap = state.collage === "single" ? 0 : Math.round(state.collageGap * scaleFactor);
    if (gap > 0) {
      ctx.fillStyle = "#faf8f4";
      ctx.fillRect(0, 0, w, h);
    }
    const rects = getCollageRects(state.collage, w, h, gap);
    for (let i = 0; i < rects.length; i++) {
      const img = sources[i % sources.length];
      drawImageInSlot(ctx, img, rects[i], i === 0);
    }
  }

  let _nativeFilterSupported = null;
  function supportsNativeCanvasFilter() {
    if (_nativeFilterSupported !== null) return _nativeFilterSupported;
    try {
      const tc = document.createElement("canvas");
      tc.width = 4;
      tc.height = 4;
      const tctx = tc.getContext("2d");
      if (typeof tctx.filter !== "string") {
        _nativeFilterSupported = false;
        return false;
      }
      tctx.fillStyle = "#ff0000";
      tctx.fillRect(0, 0, 2, 4);
      tctx.fillStyle = "#0000ff";
      tctx.fillRect(2, 0, 2, 4);
      const out = document.createElement("canvas");
      out.width = 4;
      out.height = 4;
      const octx = out.getContext("2d");
      octx.filter = "blur(2px)";
      octx.drawImage(tc, 0, 0);
      const px = octx.getImageData(1, 2, 1, 1).data;
      // If blur actually ran, red and blue channels blend (blue > 10)
      _nativeFilterSupported = px[2] > 10;
    } catch (_) {
      _nativeFilterSupported = false;
    }
    return _nativeFilterSupported;
  }

  /**
   * Cross-browser blur helper with 60 FPS multi-pass bilinear pyramid fallback for iOS WebKit / Bluefy / Safari
   */
  function createBlurredCanvas(srcCanvas, radiusPx) {
    const w = srcCanvas.width;
    const h = srcCanvas.height;
    const out = document.createElement("canvas");
    out.width = w;
    out.height = h;
    const octx = out.getContext("2d");

    if (supportsNativeCanvasFilter()) {
      octx.filter = `blur(${radiusPx}px)`;
      octx.drawImage(srcCanvas, 0, 0);
      octx.filter = "none";
      return out;
    }

    // iOS Safari & Bluefy WebKit fallback (where ctx.filter is a silent no-op):
    // Progressive 2-stage bilinear downscale + upscale produces smooth optical Gaussian-style blur on GPU
    const div1 = Math.max(2, Math.min(8, Math.round(radiusPx * 0.55)));
    const w1 = Math.max(16, Math.round(w / div1));
    const h1 = Math.max(16, Math.round(h / div1));
    const w2 = Math.max(12, Math.round(w1 / 2));
    const h2 = Math.max(12, Math.round(h1 / 2));

    const c1 = document.createElement("canvas");
    c1.width = w1;
    c1.height = h1;
    const g1 = c1.getContext("2d");
    g1.imageSmoothingEnabled = true;

    const c2 = document.createElement("canvas");
    c2.width = w2;
    c2.height = h2;
    const g2 = c2.getContext("2d");
    g2.imageSmoothingEnabled = true;

    g1.drawImage(srcCanvas, 0, 0, w1, h1);
    g2.drawImage(c1, 0, 0, w2, h2);
    g1.clearRect(0, 0, w1, h1);
    g1.drawImage(c2, 0, 0, w1, h1);

    octx.imageSmoothingEnabled = true;
    octx.drawImage(c1, 0, 0, w, h);
    return out;
  }

  function applyLensEffect(ctx, canvas, w, h, scaleFactor) {
    const fx = state.lensEffect;
    if (fx === "normal") return;

    if (fx === "mirror") {
      const snap = document.createElement("canvas");
      snap.width = w;
      snap.height = h;
      snap.getContext("2d").drawImage(canvas, 0, 0);
      ctx.save();
      ctx.beginPath();
      ctx.rect(w / 2, 0, w / 2, h);
      ctx.clip();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(snap, 0, 0);
      ctx.restore();
    } else if (fx === "doubleexp") {
      const snap = document.createElement("canvas");
      snap.width = w;
      snap.height = h;
      snap.getContext("2d").drawImage(canvas, 0, 0);
      ctx.save();
      ctx.globalAlpha = 0.42;
      ctx.globalCompositeOperation = "screen";
      const second = state.photos.length > 1 ? state.photos[1] : snap;
      if (second === snap) {
        ctx.translate(w * 0.06, -h * 0.04);
        ctx.scale(1.06, 1.06);
        ctx.drawImage(snap, 0, 0);
      } else {
        drawImageInSlot(ctx, second, { x: 0, y: 0, w, h }, false);
      }
      ctx.restore();
    } else if (fx === "halfframe") {
      const snap = document.createElement("canvas");
      snap.width = w;
      snap.height = h;
      snap.getContext("2d").drawImage(canvas, 0, 0);
      ctx.fillStyle = "#0e0f12";
      ctx.fillRect(0, 0, w, h);
      const bar = Math.round(14 * scaleFactor);
      const halfH = (h - bar * 3) / 2;
      ctx.drawImage(snap, 0, h * 0.16, w, h * 0.68, bar, bar, w - bar * 2, halfH);
      const bottomSrc = state.photos.length > 1 ? state.photos[1] : snap;
      if (bottomSrc === snap) {
        ctx.drawImage(snap, 0, h * 0.22, w, h * 0.68, bar, bar * 2 + halfH, w - bar * 2, halfH);
        ctx.save();
        ctx.globalCompositeOperation = "screen";
        ctx.fillStyle = "rgba(255, 175, 95, 0.14)";
        ctx.fillRect(bar, bar * 2 + halfH, w - bar * 2, halfH);
        ctx.restore();
      } else {
        drawImageInSlot(ctx, bottomSrc, { x: bar, y: bar * 2 + halfH, w: w - bar * 2, h: halfH }, false);
      }
    } else if (fx === "soft") {
      const snap = document.createElement("canvas");
      snap.width = w;
      snap.height = h;
      snap.getContext("2d").drawImage(canvas, 0, 0);
      const softBlur = createBlurredCanvas(snap, Math.max(4, Math.round(9 * scaleFactor)));
      ctx.save();
      ctx.globalAlpha = 0.52;
      ctx.globalCompositeOperation = "screen";
      ctx.drawImage(softBlur, 0, 0);
      ctx.restore();
    } else if (fx === "blur") {
      const snap = document.createElement("canvas");
      snap.width = w;
      snap.height = h;
      snap.getContext("2d").drawImage(canvas, 0, 0);

      const blurred = createBlurredCanvas(snap, Math.max(5, Math.round(11 * scaleFactor)));
      ctx.drawImage(blurred, 0, 0);
      // Restore sharp center circle via radial mask
      const sharp = document.createElement("canvas");
      sharp.width = w;
      sharp.height = h;
      const sctx = sharp.getContext("2d");
      sctx.drawImage(snap, 0, 0);
      sctx.globalCompositeOperation = "destination-in";
      const mask = sctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.18, w / 2, h / 2, Math.min(w, h) * 0.48);
      mask.addColorStop(0, "rgba(0,0,0,1)");
      mask.addColorStop(1, "rgba(0,0,0,0)");
      sctx.fillStyle = mask;
      sctx.fillRect(0, 0, w, h);
      ctx.drawImage(sharp, 0, 0);
    } else if (fx === "colorshift") {
      const imgData = ctx.getImageData(0, 0, w, h);
      const src = new Uint8ClampedArray(imgData.data);
      const dst = imgData.data;
      const shift = Math.max(4, Math.round(9 * scaleFactor));
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 4;
          const rx = Math.min(w - 1, x + shift);
          const bx = Math.max(0, x - shift);
          dst[idx] = src[(y * w + rx) * 4];
          dst[idx + 2] = src[(y * w + bx) * 4 + 2];
        }
      }
      ctx.putImageData(imgData, 0, 0);
    } else if (fx === "fisheye") {
      // Downsampled barrel distortion lookup for instant mobile frame rates even at 1920x2560
      const workW = Math.min(w, 720);
      const workH = Math.round((h / w) * workW);
      const tmp = document.createElement("canvas");
      tmp.width = workW;
      tmp.height = workH;
      const tctx = tmp.getContext("2d");
      tctx.drawImage(canvas, 0, 0, workW, workH);
      const srcData = tctx.getImageData(0, 0, workW, workH);
      const dstData = tctx.createImageData(workW, workH);
      const s = srcData.data;
      const d = dstData.data;
      const cx = workW / 2;
      const cy = workH / 2;
      const maxR = Math.min(cx, cy);

      for (let y = 0; y < workH; y++) {
        const ny = (y - cy) / maxR;
        for (let x = 0; x < workW; x++) {
          const nx = (x - cx) / maxR;
          const r = Math.sqrt(nx * nx + ny * ny);
          const di = (y * workW + x) * 4;
          if (r < 1.18) {
            const nr = Math.pow(r, 1.42) * 0.92;
            const factor = r > 0.0001 ? nr / r : 1;
            const sx = Math.min(workW - 1, Math.max(0, Math.round(cx + nx * factor * maxR)));
            const sy = Math.min(workH - 1, Math.max(0, Math.round(cy + ny * factor * maxR)));
            const si = (sy * workW + sx) * 4;
            d[di] = s[si];
            d[di + 1] = s[si + 1];
            d[di + 2] = s[si + 2];
            d[di + 3] = 255;
          } else {
            d[di] = 10;
            d[di + 1] = 10;
            d[di + 2] = 12;
            d[di + 3] = 255;
          }
        }
      }
      tctx.putImageData(dstData, 0, 0);
      ctx.drawImage(tmp, 0, 0, w, h);
    } else if (fx === "lightleak") {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      const leak1 = ctx.createLinearGradient(0, 0, w * 0.52, h * 0.35);
      leak1.addColorStop(0, "rgba(255, 72, 24, 0.82)");
      leak1.addColorStop(0.45, "rgba(255, 168, 52, 0.44)");
      leak1.addColorStop(1, "rgba(255, 190, 90, 0)");
      ctx.fillStyle = leak1;
      ctx.fillRect(0, 0, w, h);

      const leak2 = ctx.createRadialGradient(w * 0.92, h * 0.78, 10, w * 0.92, h * 0.78, w * 0.55);
      leak2.addColorStop(0, "rgba(255, 196, 88, 0.58)");
      leak2.addColorStop(1, "rgba(255, 90, 40, 0)");
      ctx.fillStyle = leak2;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    if (fx === "vignette" || fx === "fisheye") {
      const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.26, w / 2, h / 2, Math.max(w, h) * 0.66);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(0.68, "rgba(0,0,0,0.22)");
      vig.addColorStop(1, "rgba(0,0,0,0.78)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }
  }

  function applyFilmEffect(ctx, w, h, scaleFactor) {
    const film = state.filmEffect;
    const br = state.brightness;
    const ct = state.contrast;
    const sat = state.saturation;
    const grain = state.grain;

    if (film === "normal" && br === 0 && ct === 0 && sat === 0 && grain === 0 && !state.naturalLut) {
      return;
    }

    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;

    const brOffset = br * 2.1 + (film === "pale" ? 26 : 0) + (state.naturalLut ? 4 : 0);
    const baseContrast =
      ct +
      (film === "vivid" ? 16 : 0) +
      (film === "pale" ? -14 : 0) +
      (film === "mono" ? 18 : 0) +
      (film === "retro" ? 10 : 0) +
      (state.naturalLut ? -5 : 0);
    const cFactor = (259 * (baseContrast + 255)) / (255 * (259 - baseContrast));
    const satMul =
      1 +
      sat / 100 +
      (film === "vivid" ? 0.34 : 0) +
      (film === "pale" ? -0.26 : 0) +
      (film === "retro" ? -0.14 : 0);

    // Deterministic fast PRNG for film grain so slider changes don't flicker wildly
    let seed = 0x51f15e;
    const grainAmp = (grain + (film === "mono" ? 10 : 0) + (film === "retro" ? 12 : 0)) * 0.72;

    for (let i = 0; i < d.length; i += 4) {
      let r = d[i];
      let g = d[i + 1];
      let b = d[i + 2];

      // Brightness & Contrast
      r = cFactor * (r + brOffset - 128) + 128;
      g = cFactor * (g + brOffset - 128) + 128;
      b = cFactor * (b + brOffset - 128) + 128;

      // Saturation
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (film === "mono") {
        r = g = b = lum;
      } else if (film === "sepia") {
        r = lum * 1.12 + 24;
        g = lum * 0.96 + 8;
        b = lum * 0.76 - 10;
      } else {
        r = lum + (r - lum) * satMul;
        g = lum + (g - lum) * satMul;
        b = lum + (b - lum) * satMul;
      }

      // Film Dial Emulsion Color Matrices
      if (film === "yellow") {
        r += 22;
        g += 15;
        b -= 24;
      } else if (film === "red") {
        r += 28;
        g -= 8;
        b -= 12;
      } else if (film === "blue") {
        r -= 16;
        g += 4;
        b += 28;
      } else if (film === "retro") {
        // Warm amber highlights, cool olive/teal shadows, lifted matte blacks
        const shadowWeight = Math.max(0, 1 - lum / 170);
        r = r * 1.04 + 14 * (1 - shadowWeight);
        g = g * 1.01 + 8 * shadowWeight;
        b = b * 0.88 + 18 * shadowWeight;
        r = Math.max(18, r);
        g = Math.max(20, g);
        b = Math.max(24, b);
      } else if (film === "canvas") {
        r += 8;
        g += 5;
        b -= 6;
      }

      if (grainAmp > 0) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const n = (((seed >>> 16) & 0xff) / 255 - 0.5) * grainAmp;
        r += n;
        g += n;
        b += n;
      }

      d[i] = r < 0 ? 0 : r > 255 ? 255 : r;
      d[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      d[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
    }

    ctx.putImageData(imgData, 0, 0);

    // Canvas weave texture overlay for Film Dial 04 ("Canvas")
    if (film === "canvas") {
      ctx.save();
      const step = Math.max(3, Math.round(4 * scaleFactor));
      ctx.strokeStyle = "rgba(255, 248, 232, 0.08)";
      ctx.lineWidth = Math.max(1, Math.round(scaleFactor));
      for (let y = 0; y < h; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(35, 25, 15, 0.07)";
      for (let x = 0; x < w; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawFrameBackdrop(ctx, w, h, sf) {
    const fs = state.frameStyle;
    if (fs === "classic_white" || fs === "postage_stamp") {
      ctx.fillStyle = "#faf8f3";
      ctx.fillRect(0, 0, w, h);
    } else if (fs === "obsidian_matte" || fs === "film_sprockets") {
      ctx.fillStyle = "#121317";
      ctx.fillRect(0, 0, w, h);
    } else if (fs === "copper_foil") {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, "#dfa079");
      grad.addColorStop(0.5, "#b36c44");
      grad.addColorStop(1, "#7b4528");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else if (fs === "sunset_ombre") {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, "#f5856c");
      grad.addColorStop(0.5, "#d66883");
      grad.addColorStop(1, "#3b3561");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
    if (state.expandedView && fs === "none") {
      ctx.fillStyle = "#0b0c0e";
      ctx.fillRect(0, 0, w, h);
    }
    void sf;
  }

  function drawFrameForeground(ctx, w, h, vx, vy, vw, vh, sf) {
    const fs = state.frameStyle;
    if (fs === "classic_white" || fs === "obsidian_matte" || fs === "copper_foil" || fs === "sunset_ombre") {
      ctx.strokeStyle = fs === "classic_white" ? "rgba(0,0,0,0.10)" : "rgba(255,255,255,0.18)";
      ctx.lineWidth = Math.max(1, 2 * sf);
      ctx.strokeRect(vx, vy, vw, vh);
    } else if (fs === "film_sprockets") {
      ctx.fillStyle = "#f4efe6";
      const holeW = Math.round(20 * sf);
      const holeH = Math.round(28 * sf);
      const step = Math.round(52 * sf);
      for (let y = Math.round(26 * sf); y < h - holeH; y += step) {
        roundRect(ctx, Math.round(16 * sf), y, holeW, holeH, 4 * sf, true);
        roundRect(ctx, w - Math.round(16 * sf) - holeW, y, holeW, holeH, 4 * sf, true);
      }
      ctx.fillStyle = "#e09248";
      ctx.font = `700 ${Math.round(11 * sf)}px monospace`;
      ctx.save();
      ctx.translate(Math.round(12 * sf), h - Math.round(30 * sf));
      ctx.rotate(-Math.PI / 2);
      ctx.fillText("EVO 400 • SAFETY FILM • 100_FUJI", 0, 0);
      ctx.restore();
    } else if (fs === "postage_stamp") {
      ctx.fillStyle = "#18191e";
      const r = Math.round(9 * sf);
      const step = Math.round(30 * sf);
      for (let x = step / 2; x < w; x += step) {
        ctx.beginPath();
        ctx.arc(x, 0, r, 0, Math.PI * 2);
        ctx.arc(x, h, r, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let y = step / 2; y < h; y += step) {
        ctx.beginPath();
        ctx.arc(0, y, r, 0, Math.PI * 2);
        ctx.arc(w, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (state.expandedView) {
      ctx.strokeStyle = "rgba(216, 145, 102, 0.55)";
      ctx.lineWidth = Math.max(1, 1.5 * sf);
      ctx.strokeRect(vx + 6 * sf, vy + 6 * sf, vw - 12 * sf, vh - 12 * sf);
    }
  }

  function drawDateStamp(ctx, vx, vy, vw, vh, sf) {
    const d = new Date();
    const yy = String(d.getFullYear()).slice(-2);
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const stamp = `'${yy} ${mm} ${dd}`;
    ctx.save();
    ctx.font = `700 ${Math.round(24 * sf)}px 'Courier New', Courier, monospace`;
    ctx.textAlign = "right";
    ctx.fillStyle = state.dateColor || "#ff8c1a";
    ctx.shadowColor = state.dateColor || "#ff8c1a";
    ctx.shadowBlur = 8 * sf;
    ctx.fillText(stamp, vx + vw - 22 * sf, vy + vh - 22 * sf);
    ctx.restore();
  }

  function drawSticker(ctx, w, h, sf) {
    const item = STICKERS.find((s) => s.id === state.stickerId);
    if (!item || item.id === "none") return;
    const x = state.stickerX * w;
    const y = state.stickerY * h;
    const size = 68 * sf * state.stickerScale;

    ctx.save();
    ctx.translate(x, y);
    if (item.vector === "crown") {
      ctx.fillStyle = "#ffd55a";
      ctx.strokeStyle = "#1c1813";
      ctx.lineWidth = 3 * sf;
      const s = size * 0.5;
      ctx.beginPath();
      ctx.moveTo(-s, s * 0.6);
      ctx.lineTo(-s * 0.85, -s * 0.5);
      ctx.lineTo(-s * 0.3, s * 0.1);
      ctx.lineTo(0, -s * 0.75);
      ctx.lineTo(s * 0.3, s * 0.1);
      ctx.lineTo(s * 0.85, -s * 0.5);
      ctx.lineTo(s, s * 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (item.vector === "sunburst") {
      ctx.strokeStyle = "#ffcf5c";
      ctx.lineWidth = 3.5 * sf;
      const r1 = size * 0.22;
      const r2 = size * 0.52;
      for (let a = 0; a < 12; a++) {
        const ang = (a * Math.PI) / 6;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
        ctx.lineTo(Math.cos(ang) * r2, Math.sin(ang) * r2);
        ctx.stroke();
      }
      ctx.fillStyle = "#ffcf5c";
      ctx.beginPath();
      ctx.arc(0, 0, r1 * 0.75, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.text) {
      ctx.font = `${Math.round(size)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(0,0,0,0.32)";
      ctx.shadowBlur = 8 * sf;
      ctx.fillText(item.text, 0, 0);
    }
    ctx.restore();
  }

  function drawBanner(ctx, w, h, sf) {
    const text = state.captionText.trim();
    if (!text) return;
    const x = state.bannerX * w;
    const y = state.bannerY * h;

    ctx.save();
    const fontSize = Math.round(24 * sf);
    ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`;
    const textW = Math.min(w * 0.86, ctx.measureText(text).width);
    const padX = 24 * sf;
    const boxW = textW + padX * 2;
    const boxH = 44 * sf;

    ctx.translate(x, y);
    if (state.bannerStyle === "plain_chin") {
      ctx.fillStyle = state.frameStyle === "classic_white" ? "#22242a" : "#f7f4ee";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 0, 0, w * 0.86);
    } else if (state.bannerStyle === "tape") {
      ctx.rotate(-0.025);
      ctx.fillStyle = "rgba(246, 236, 206, 0.90)";
      ctx.shadowColor = "rgba(0,0,0,0.22)";
      ctx.shadowBlur = 6 * sf;
      ctx.fillRect(-boxW / 2, -boxH / 2, boxW, boxH);
      ctx.fillStyle = "#26231e";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 0, 1 * sf, w * 0.82);
    } else {
      // Pill / Ribbon badge
      ctx.fillStyle = "rgba(20, 22, 27, 0.82)";
      ctx.strokeStyle = "rgba(216, 145, 102, 0.72)";
      ctx.lineWidth = 2 * sf;
      roundRect(ctx, -boxW / 2, -boxH / 2, boxW, boxH, boxH / 2, true, true);
      ctx.fillStyle = "#faf6f0";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 0, 1 * sf, w * 0.82);
    }
    ctx.restore();
  }

  function drawQrStamp(ctx, w, h, sf) {
    try {
      const qr = window.qrcode(0, "M");
      qr.addData(state.qrText.trim());
      qr.make();
      const count = qr.getModuleCount();
      const targetPx = Math.round(108 * sf);
      const cell = Math.max(2, Math.floor((targetPx - 14 * sf) / count));
      const qrSize = count * cell;
      const pad = Math.round(8 * sf);
      const badgeSize = qrSize + pad * 2;
      const margin = Math.round(22 * sf);

      let bx = w - margin - badgeSize;
      let by = h - margin - badgeSize;
      if (state.qrPos === "bl") bx = margin;
      else if (state.qrPos === "tr") by = margin;
      else if (state.qrPos === "tl") {
        bx = margin;
        by = margin;
      }

      ctx.save();
      ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
      ctx.shadowColor = "rgba(0,0,0,0.35)";
      ctx.shadowBlur = 8 * sf;
      roundRect(ctx, bx, by, badgeSize, badgeSize, 10 * sf, true, false);
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#000000";
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) {
            ctx.fillRect(bx + pad + c * cell, by + pad + r * cell, cell, cell);
          }
        }
      }
      ctx.restore();
    } catch (_) {}
  }

  function roundRect(ctx, x, y, w, h, r, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    if (fill) ctx.fill();
    if (stroke) ctx.stroke();
  }

  function renderPreview() {
    if (!previewCanvas) return;
    renderSceneToCanvas(previewCanvas, 600, 800);
    const lMeta = LENS_EFFECTS.find((x) => x.id === state.lensEffect) || LENS_EFFECTS[0];
    const fMeta = FILM_EFFECTS.find((x) => x.id === state.filmEffect) || FILM_EFFECTS[0];
    const badgeEl = $("activeDialCombo");
    if (badgeEl) {
      badgeEl.textContent = `LENS ${lMeta.badge} × FILM ${fMeta.badge}${state.expandedView ? " • WIDE VIEW" : ""}`;
    }
  }

  /**
   * Binary-search baseline JPEG encoder capped cleanly under the camera's RAM byte budget (e.g., <= 60 KB or 100 KB)
   */
  async function encodeCanvasToCappedJpeg(canvas, maxBytes) {
    const toBytesAtQuality = (q) =>
      new Promise((resolve, reject) => {
        canvas.toBlob(
          async (blob) => {
            if (!blob) return reject(new Error("Canvas JPEG encoding failed"));
            const ab = await blob.arrayBuffer();
            resolve(new Uint8Array(ab));
          },
          "image/jpeg",
          q
        );
      });

    let best = await toBytesAtQuality(0.92);
    if (best.length <= maxBytes) return { bytes: best, quality: 0.92 };

    let lo = 0.25;
    let hi = 0.9;
    for (let iter = 0; iter < 6; iter++) {
      const mid = (lo + hi) / 2;
      const candidate = await toBytesAtQuality(mid);
      if (candidate.length <= maxBytes) {
        best = candidate;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return { bytes: best, quality: Number(lo.toFixed(2)) };
  }

  /**
   * File Download / Native Mobile Share Helper
   */
  async function saveOrShareBytes(bytes, filename, mimeType) {
    // Native Capacitor iOS/Android Share Sheet via Filesystem + Share plugins
    if (
      Transports.isCapacitorNative() &&
      window.Capacitor.Plugins &&
      window.Capacitor.Plugins.Filesystem &&
      window.Capacitor.Plugins.Share
    ) {
      try {
        let binary = "";
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
        }
        const b64 = btoa(binary);
        const written = await window.Capacitor.Plugins.Filesystem.writeFile({
          path: filename,
          data: b64,
          directory: "CACHE"
        });
        await window.Capacitor.Plugins.Share.share({
          title: filename,
          url: written.uri,
          dialogTitle: `Save or Export ${filename}`
        });
        return;
      } catch (e) {
        appendLog(`Native share fallback to browser download: ${e.message || e}`, "warn");
      }
    }

    const blob = new Blob([bytes], { type: mimeType });
    // Mobile Web Share API (if supported for files)
    if (navigator.canShare && typeof File === "function") {
      try {
        const file = new File([blob], filename, { type: mimeType });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: filename });
          return;
        }
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function updateConnectionBadges() {
    const ds = session.deviceState;
    const pill = $("connStatusPill");
    const detail = $("connDetailBar");
    const connectBtn = $("btnQuickConnect");
    const ledStrip = $("filmLedStrip");

    if (ds.connected) {
      const modelMeta = Proto.DEVICE_MODELS[ds.modelNumber];
      const shortModel = modelMeta ? modelMeta.label : ds.modelNumber || ds.deviceName;
      pill.textContent = `● ${shortModel}`;
      pill.className = "status-pill connected";
      detail.textContent = `${ds.deviceName} • Battery ${ds.batteryPercent}% • Film ${
        ds.filmRemaining ?? "--"
      }/10 • MTU ${ds.mtu}`;
      connectBtn.textContent = "Disconnect";
    } else {
      const isIos = Transports.isIOSDevice && Transports.isIOSDevice();
      const isFirefox = Transports.isFirefoxBrowser && Transports.isFirefoxBrowser();
      const webBleSelected = !$("selTransport") || $("selTransport").value === "web-ble";
      const bleMissing = !Transports.isCapacitorNative() && !Transports.hasWebBluetooth() && webBleSelected;

      if (bleMissing && isIos) {
        pill.textContent = "🚫 iPhone BLE Blocked";
        pill.className = "status-pill";
        pill.style.borderColor = "var(--danger)";
        pill.style.color = "#ffb4b4";
        detail.textContent = "⚠️ Direct iPhone Browser → Camera Bluetooth will NOT work (blocked by Apple iOS)";
      } else if (bleMissing && isFirefox) {
        pill.textContent = "🚫 Firefox BLE Blocked";
        pill.className = "status-pill";
        pill.style.borderColor = "#f2c068";
        pill.style.color = "#ffe1a8";
        detail.textContent = "Mozilla Firefox lacks Web Bluetooth — use Chrome/Edge/Brave, Local Bridge (127.0.0.1:8766), or Demo Simulator";
      } else if (bleMissing) {
        pill.textContent = "🚫 Safari BLE Blocked";
        pill.className = "status-pill";
        pill.style.borderColor = "#f2c068";
        pill.style.color = "#ffe1a8";
        detail.textContent = "Apple Safari lacks Web Bluetooth — use Chrome/Edge/Brave, Local Bridge (127.0.0.1:8766), or Demo Simulator";
      } else {
        pill.textContent = "○ Offline";
        pill.className = "status-pill";
        pill.style.borderColor = "";
        pill.style.color = "";
        detail.textContent = "No camera connected — tap Connect or select Virtual Mini Evo 2 to test";
      }
      connectBtn.textContent = "Connect";
    }

    if (ledStrip) {
      ledStrip.innerHTML = "";
      const rem = ds.connected && ds.filmRemaining !== null ? ds.filmRemaining : 0;
      for (let i = 0; i < 10; i++) {
        const dot = document.createElement("span");
        dot.className = "film-led" + (ds.connected && i < rem ? " lit" : "");
        ledStrip.appendChild(dot);
      }
    }

    // Update GATT Service table in Probe tab
    const gattBox = $("gattTreeView");
    if (gattBox) {
      if (!session.gattTree || session.gattTree.length === 0) {
        gattBox.textContent = ds.connected
          ? "Connected (transport did not report secondary GATT services)."
          : "Connect to a Mini Evo / Mini Evo 2 to enumerate GATT Services & Characteristics.";
      } else {
        gattBox.textContent = JSON.stringify(session.gattTree, null, 2);
      }
    }
  }

  function appendLog(msg, level = "info") {
    const box = $("consoleLog");
    if (!box) return;
    const line = document.createElement("div");
    line.className = `log-line ${level}`;
    const ts = new Date().toLocaleTimeString();
    line.textContent = `[${ts}] ${msg}`;
    box.appendChild(line);
    box.scrollTop = box.scrollHeight;
  }

  function appendPacketRow(pktEntry) {
    const box = $("packetHexLog");
    if (!box) return;
    const row = document.createElement("div");
    row.className = `pkt-row ${pktEntry.direction === "TX" ? "tx" : "rx"}`;
    const statusTag =
      pktEntry.resultName !== null ? ` [${pktEntry.resultName}:${pktEntry.resultCode}]` : "";
    row.textContent = `${pktEntry.direction} ${pktEntry.sidName}${statusTag} (${pktEntry.length}B): ${pktEntry.hex}`;
    box.appendChild(row);
    while (box.childNodes.length > 160) box.removeChild(box.firstChild);
    box.scrollTop = box.scrollHeight;
  }

  function showToast(msg, isError = false) {
    const t = $("toastBanner");
    if (!t) return;
    t.textContent = msg;
    t.className = "toast show" + (isError ? " error" : "");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      t.className = "toast";
    }, 3800);
  }

  function getConnectionConfigFromUi() {
    return {
      transportKind: $("selTransport").value,
      namePrefix: ($("inpNamePrefix").value || "INSTAX").trim(),
      acceptAllDevices: $("chkAcceptAllBle").checked,
      requestOsBond: $("chkRequestBond").checked,
      sendBleConnect: $("chkSendBleConnect").checked,
      authMode: $("selAuthMode").value,
      pin: ($("inpPairingPin").value || "").trim(),
      clientTokenHex: ($("inpClientToken").value || state.clientTokenHex).trim(),
      rawAuthHex: ($("inpRawAuthHex").value || "").trim(),
      serviceUuid: ($("inpServiceUuid").value || Proto.UUIDS.PRIMARY_SERVICE).trim(),
      writeUuid: ($("inpWriteUuid").value || Proto.UUIDS.WRITE_CHAR).trim(),
      notifyUuid: ($("inpNotifyUuid").value || Proto.UUIDS.NOTIFY_CHAR).trim(),
      wifiSsid: ($("inpWifiSsid").value || "").trim(),
      wifiPassword: $("inpWifiPass").value || "",
      wifiHost: ($("inpWifiHost").value || "192.168.0.251").trim(),
      wifiPort: Number($("inpWifiPort").value || 8080),
      bridgeUrl: ($("inpBridgeUrl").value || "http://127.0.0.1:8766").trim(),
      simModel: $("selSimModel").value,
      simExpectedPin: ($("inpSimExpectedPin").value || "").trim()
    };
  }

  function isWebBleBlockedInCurrentBrowser(cfg) {
    return (
      !Transports.isCapacitorNative() &&
      !Transports.hasWebBluetooth() &&
      (!cfg || cfg.transportKind === "web-ble")
    );
  }

  function openBrowserBlockedModal() {
    const m = $("iphoneBlockedModal");
    if (!m) return;
    const isIos = Transports.isIOSDevice && Transports.isIOSDevice();
    const isFirefox = Transports.isFirefoxBrowser && Transports.isFirefoxBrowser();
    const browserLabel = isFirefox ? "Mozilla Firefox" : "Apple Safari";
    const titleEl = $("iphoneBlockedTitle");
    const bodyEl = $("browserBlockedBody");
    const stepsEl = $("browserBlockedSteps");

    if (isIos) {
      if (titleEl) titleEl.textContent = "🚫 Direct Bluetooth Unavailable on iPhone / iPad";
      if (bodyEl) {
        bodyEl.innerHTML =
          "<strong>Direct browser-to-camera Bluetooth printing will NOT work on an iPhone or iPad.</strong> Apple blocks the Web Bluetooth API across all iOS browsers (Safari, Chrome, Edge, Brave, and Firefox), and the Mini Evo's USB-C port is wired for charging only.";
      }
      if (stepsEl) {
        stepsEl.innerHTML = `
          <strong>How to print using an iPhone instead:</strong><br />
          • <strong>Option 1 (No Computer Needed):</strong> Frame your collage, 10×10 dials &amp; QR code here, tap <strong>⬇ Save 600×800 JPG</strong> to save to your Camera Roll, and print via <em>Direct Print</em> in Fujifilm's iOS app.<br />
          • <strong>Option 2 (2× Sharper <code>1600×600</code> microSD):</strong> Tap <strong>💾 Full-Res SD</strong> below to export a camera-ready <code>DCIM/100_FUJI.zip</code> to a USB-C microSD card reader.<br />
          • <strong>Option 3 (At Home via Mac/PC):</strong> Run <code>Start-Mini-Evo-iPhone-Bridge</code> on your computer so your computer relays the Bluetooth connection.
        `;
      }
    } else {
      if (titleEl) titleEl.textContent = `🚫 ${browserLabel} Does Not Support Direct Web Bluetooth`;
      if (bodyEl) {
        bodyEl.innerHTML = `<strong>${browserLabel} does not implement the W3C Web Bluetooth API (<code>navigator.bluetooth</code>)</strong>, so a web page cannot talk directly to your computer's Bluetooth hardware from inside ${
          isFirefox ? "Firefox" : "Safari"
        }.`;
      }
      if (stepsEl) {
        stepsEl.innerHTML = `
          <strong>3 Easy Ways to Connect or Print on Desktop:</strong><br />
          • <strong>Option 1 (Zero Install Direct Bluetooth):</strong> Open this exact URL in <strong>Google Chrome, Microsoft Edge, Brave, or Arc</strong> — direct Bluetooth works immediately.<br />
          • <strong>Option 2 (Stay in ${isFirefox ? "Firefox" : "Safari"} via Local Bridge):</strong> Double-click <code>Mini-Evo-Offline/Start-Mini-Evo-iPhone-Bridge.command</code> and open <a href="http://127.0.0.1:8766" style="color:var(--copper-bright);">http://127.0.0.1:8766</a> right here in ${
          isFirefox ? "Firefox" : "Safari"
        }.<br />
          • <strong>Option 3 (Zero Radio Full-Res microSD):</strong> Export a 2× sharper (<code>1600×600</code> dots) <code>DCIM/100_FUJI.zip</code> straight from ${
          isFirefox ? "Firefox" : "Safari"
        }, or click <strong>🧪 Demo Virtual Simulator</strong> below to test all studio controls right now!
        `;
      }
    }
    m.classList.add("open");
  }

  const EVO_FLEET_KEY = "evo_fleet_roster_v1";

  function loadEvoFleet() {
    try {
      const raw = localStorage.getItem(EVO_FLEET_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function saveEvoFleet(list) {
    try {
      localStorage.setItem(EVO_FLEET_KEY, JSON.stringify(list));
    } catch (_) {}
  }

  function rememberEvoCamera(entry) {
    if (!entry || !entry.name) return;
    const list = loadEvoFleet();
    const idx = list.findIndex((x) => (entry.id && x.id === entry.id) || x.name === entry.name);
    const merged = {
      id: entry.id || (idx >= 0 ? list[idx].id : entry.name),
      name: entry.name,
      nickname: (idx >= 0 && list[idx].nickname) || "",
      model: entry.model || (idx >= 0 ? list[idx].model : "FI039"),
      transportKind: entry.transportKind || (idx >= 0 ? list[idx].transportKind : "web-ble"),
      pin: entry.pin !== undefined ? entry.pin : (idx >= 0 ? list[idx].pin : ""),
      lastSeen: Date.now()
    };
    if (idx >= 0) list[idx] = merged;
    else list.unshift(merged);
    saveEvoFleet(list);
    renderEvoFleet();
  }

  function renderEvoFleet() {
    const el = $("evoFleetList");
    if (!el) return;
    const list = loadEvoFleet();
    if (list.length === 0) {
      el.innerHTML = `<span style="color:var(--text-muted); font-size:11.5px;">No remembered cameras yet. Connect once to save it for 1-tap switching.</span>`;
      return;
    }
    el.innerHTML = "";
    list.forEach((cam) => {
      const isLive =
        session.deviceState.connected &&
        (session.deviceState.deviceName === cam.name || (cam.id && session.deviceState.deviceId === cam.id));
      const row = document.createElement("div");
      row.style.cssText =
        "display:flex; align-items:center; justify-content:space-between; gap:8px; padding:6px 8px; border-radius:8px; border:1px solid " +
        (isLive ? "rgba(88,230,154,0.65)" : "var(--border)") +
        "; background:" +
        (isLive ? "rgba(88,230,154,0.08)" : "rgba(255,255,255,0.02)") +
        ";";

      const info = document.createElement("div");
      info.style.cssText = "min-width:0; flex:1;";
      const label = cam.nickname ? `${cam.nickname} (${cam.name})` : cam.name;
      info.innerHTML = `<div style="font-weight:700; color:var(--text-main); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${
        isLive ? "🟢 " : "⚪ "
      }${label}</div><div style="font-size:10.5px; color:var(--text-muted);">${cam.model || "Mini Evo"} • ${
        isLive ? `Film ${session.deviceState.filmRemaining ?? "--"}/10` : "Remembered"
      }</div>`;

      const btns = document.createElement("div");
      btns.style.cssText = "display:flex; gap:4px; flex-shrink:0;";

      const btnUse = document.createElement("button");
      btnUse.type = "button";
      btnUse.style.cssText = "padding:4px 8px; font-size:11px;";
      btnUse.textContent = isLive ? "Active ✓" : "Connect";
      btnUse.onclick = async () => {
        if (isLive) return;
        $("inpNamePrefix").value = cam.name;
        if (cam.pin) $("inpPairingPin").value = cam.pin;
        if (cam.transportKind && $("selTransport")) {
          $("selTransport").value = cam.transportKind;
          $("selTransport").onchange();
        }
        if (session.deviceState.connected) {
          await session.disconnect().catch(() => {});
        }
        await handleConnectToggle();
      };

      const btnRen = document.createElement("button");
      btnRen.type = "button";
      btnRen.style.cssText = "padding:4px 7px; font-size:11px;";
      btnRen.textContent = "✏️";
      btnRen.title = "Rename camera";
      btnRen.onclick = () => {
        const next = prompt(`Nickname for ${cam.name}:`, cam.nickname || "");
        if (next === null) return;
        const cur = loadEvoFleet();
        const item = cur.find((x) => x.name === cam.name);
        if (item) {
          item.nickname = next.trim();
          saveEvoFleet(cur);
          renderEvoFleet();
        }
      };

      const btnDel = document.createElement("button");
      btnDel.type = "button";
      btnDel.style.cssText = "padding:4px 7px; font-size:11px;";
      btnDel.textContent = "✕";
      btnDel.title = "Forget camera";
      btnDel.onclick = () => {
        saveEvoFleet(loadEvoFleet().filter((x) => x.name !== cam.name));
        renderEvoFleet();
      };

      btns.appendChild(btnUse);
      btns.appendChild(btnRen);
      btns.appendChild(btnDel);
      row.appendChild(info);
      row.appendChild(btns);
      el.appendChild(row);
    });
  }

  async function tryAutoReconnectEvoFromBrowser() {
    if (!navigator.bluetooth || typeof navigator.bluetooth.getDevices !== "function") return;
    const autoEl = $("chkEvoAutoReconnect");
    if (autoEl && !autoEl.checked) return;
    if (session.deviceState.connected) return;
    try {
      const devs = await navigator.bluetooth.getDevices();
      if (!Array.isArray(devs) || devs.length === 0) return;
      devs.forEach((d) => {
        if (d.name) rememberEvoCamera({ id: d.id, name: d.name, transportKind: "web-ble" });
      });
    } catch (_) {}
  }

  async function handleConnectToggle() {
    if (session.deviceState.connected) {
      await session.disconnect();
      updateConnectionBadges();
      showToast("Disconnected from camera");
      return;
    }
    const cfg = getConnectionConfigFromUi();
    if (isWebBleBlockedInCurrentBrowser(cfg)) {
      openBrowserBlockedModal();
      const isIos = Transports.isIOSDevice && Transports.isIOSDevice();
      appendLog(
        isIos
          ? "Blocked on iOS: Direct iPhone browser -> Mini Evo Bluetooth is disabled by Apple iOS WebKit."
          : "Blocked in Safari/Firefox: Web Bluetooth is not supported in this browser. Open Chrome/Edge, use Local Bridge (http://127.0.0.1:8766), or launch Virtual Simulator.",
        "warn"
      );
      return;
    }
    const btn = $("btnQuickConnect");
    btn.disabled = true;
    btn.textContent = "Connecting...";
    try {
      const transport = Transports.createTransport(cfg.transportKind);
      await session.connectWithTransport(transport, cfg);
      rememberEvoCamera({
        id: session.deviceState.deviceId,
        name: session.deviceState.deviceName,
        model: session.deviceState.modelName || "FI039",
        transportKind: cfg.transportKind,
        pin: cfg.pin || ""
      });
      updateConnectionBadges();
      showToast(`Connected to ${session.deviceState.deviceName}!`);
    } catch (err) {
      updateConnectionBadges();
      appendLog(`Connection error: ${err.message || err}`, "error");
      showToast(err.message || "Connection failed", true);
    } finally {
      btn.disabled = false;
      updateConnectionBadges();
    }
  }

  async function handlePullPrintLever() {
    if (!session.deviceState.connected) {
      const cfg = getConnectionConfigFromUi();
      if (isWebBleBlockedInCurrentBrowser(cfg)) {
        openBrowserBlockedModal();
        return;
      }
      showToast("Connect to your Mini Evo (or Virtual Simulator) first!", true);
      switchTab("probe");
      return;
    }
    const btn = $("btnPrintLever");
    const progWrap = $("printProgressWrap");
    const progBar = $("printProgressBar");
    const progLabel = $("printProgressText");

    btn.disabled = true;
    btn.classList.add("pulling");
    progWrap.style.display = "block";
    progBar.style.width = "2%";
    progLabel.textContent = "Encoding 600 × 800 baseline sRGB JPEG...";

    try {
      const outCanvas = document.createElement("canvas");
      renderSceneToCanvas(outCanvas, session.deviceState.width || 600, session.deviceState.height || 800);
      const userCapBytes = Math.min(
        session.deviceState.maxBytes || 102400,
        Math.max(30000, state.maxKb * 1024)
      );
      const encoded = await encodeCanvasToCappedJpeg(outCanvas, userCapBytes);
      appendLog(
        `Prepared ${outCanvas.width}×${outCanvas.height} JPEG: ${(encoded.bytes.length / 1024).toFixed(1)} KB (Q=${
          encoded.quality
        })`
      );

      const res = await session.printJpeg(encoded.bytes, {
        dryRun: state.dryRun,
        naturalMode: state.naturalLut,
        chunkDelayMs:
          session.deviceState.transportName === "virtual-evo"
            ? 4
            : Transports.isIOSDevice && Transports.isIOSDevice()
            ? 55
            : 35,
        onProgress: (pct, msg) => {
          progBar.style.width = `${pct}%`;
          progLabel.textContent = msg;
        }
      });

      updateConnectionBadges();
      if (res.outcome === "dry_run_ok") {
        showToast("0-Film Dry Run passed! 100% packets verified.");
      } else {
        previewCanvas.classList.add("ejecting");
        setTimeout(() => previewCanvas.classList.remove("ejecting"), 1800);
        showToast("Print sent! Developing Instax Mini film...");
      }
    } catch (err) {
      appendLog(`Print error: ${err.message || err}`, "error");
      progLabel.textContent = `Error: ${err.message || err}`;
      showToast(err.message || "Print failed", true);
    } finally {
      setTimeout(() => {
        btn.classList.remove("pulling");
        btn.disabled = false;
      }, 500);
    }
  }

  /**
   * Full-Resolution (1600 x 600 Hardware Print) microSD DCF Export
   */
  async function handleExportDcf(asZipArchive = false) {
    const profileKey = $("selDcfProfile").value;
    const profile = Dcf.DCF_PROFILES[profileKey] || Dcf.DCF_PROFILES.evo1;
    const fileIndex = Number($("inpDcfNumber").value || state.dcfIndex || 1);
    const dcfName = Dcf.formatDcfFilename(fileIndex);

    const statusEl = $("dcfExportStatus");
    statusEl.textContent = `Rendering ${profile.width} × ${profile.height} sRGB master...`;

    try {
      const hiCanvas = document.createElement("canvas");
      renderSceneToCanvas(hiCanvas, profile.width, profile.height);
      const rawJpeg = await new Promise((resolve, reject) => {
        hiCanvas.toBlob(
          async (blob) => {
            if (!blob) return reject(new Error("High-res JPEG encode failed"));
            resolve(new Uint8Array(await blob.arrayBuffer()));
          },
          "image/jpeg",
          0.95
        );
      });

      const dcfJpeg = Dcf.injectDcfExifIntoJpeg(rawJpeg, profileKey);
      const check = Dcf.inspectJpegMarkers(dcfJpeg);

      // Advance counter for convenience
      const nextIdx = (fileIndex % 9999) + 1;
      state.dcfIndex = nextIdx;
      $("inpDcfNumber").value = String(nextIdx);
      try {
        localStorage.setItem("evo_dcf_index", String(nextIdx));
      } catch (_) {}

      if (asZipArchive) {
        const zipBytes = Dcf.buildDcfZipArchive([
          {
            path: `${profile.folder}/${dcfName}`,
            data: dcfJpeg
          }
        ]);
        const zipName = `MiniEvo-SDCard-${dcfName.replace(".JPG", "")}.zip`;
        await saveOrShareBytes(zipBytes, zipName, "application/zip");
        statusEl.textContent = `Exported ${zipName} containing ${profile.folder}/${dcfName} (${(
          dcfJpeg.length / 1024
        ).toFixed(0)} KB • Baseline=${check.isBaseline} • EXIF=${check.hasExif}). Extract straight to microSD root!`;
        showToast(`Saved ${zipName} (extract to microSD root)`);
      } else {
        await saveOrShareBytes(dcfJpeg, dcfName, "image/jpeg");
        statusEl.textContent = `Exported ${dcfName} (${check.width}×${check.height}, ${(
          dcfJpeg.length / 1024
        ).toFixed(0)} KB, Baseline SOF0 + FUJIFILM EXIF). Copy into ${profile.folder}/ on microSD.`;
        showToast(`Exported ${dcfName} for ${profile.folder}/`);
      }
    } catch (err) {
      statusEl.textContent = `DCF export error: ${err.message || err}`;
      showToast(err.message || "DCF export failed", true);
    }
  }

  /**
   * Remote Shutter & Live View Handlers
   */
  function renderSyntheticViewfinder(label) {
    const lv = $("liveViewCanvas");
    if (!lv) return;
    const g = lv.getContext("2d");
    renderSceneToCanvas(lv, 360, 480);
    g.strokeStyle = "rgba(255,255,255,0.55)";
    g.lineWidth = 1.5;
    g.strokeRect(130, 190, 100, 100);
    g.beginPath();
    g.moveTo(180, 180);
    g.lineTo(180, 200);
    g.moveTo(180, 280);
    g.lineTo(180, 300);
    g.stroke();
    g.fillStyle = "rgba(0,0,0,0.55)";
    g.fillRect(10, 10, 188, 28);
    g.fillStyle = "#58e69a";
    g.font = "600 12px monospace";
    g.fillText(label || "● REC LIVE VIEW", 20, 28);
  }

  async function handleToggleLiveView() {
    if (!session.deviceState.connected) {
      showToast("Connect to camera (or Virtual Simulator) first!", true);
      return;
    }
    const btn = $("btnLiveViewToggle");
    if (liveViewTimer) {
      clearInterval(liveViewTimer);
      liveViewTimer = null;
      await session.stopLiveView().catch(() => {});
      btn.textContent = "▶ Start Live View";
      showToast("Live View stopped");
      return;
    }
    try {
      await session.startLiveView();
      btn.textContent = "⏹ Stop Live View";
      liveViewSeq = 0;
      renderSyntheticViewfinder("● LIVE VIEW STREAM");
      liveViewTimer = setInterval(async () => {
        try {
          const payload = await session.fetchLiveViewFrame(liveViewSeq++);
          // If camera sends a full JPEG frame (starts with 0xFF 0xD8), decode & render onto viewfinder canvas
          if (payload && payload.length > 64 && payload[0] === 0xff && payload[1] === 0xd8) {
            const blob = new Blob([payload], { type: "image/jpeg" });
            const bmp = await createImageBitmap(blob);
            const lv = $("liveViewCanvas");
            lv.getContext("2d").drawImage(bmp, 0, 0, lv.width, lv.height);
          } else {
            renderSyntheticViewfinder(`● LIVE VIEW #${liveViewSeq}`);
          }
        } catch (_) {}
      }, 900);
    } catch (err) {
      showToast(err.message || "Live View unsupported in current mode", true);
    }
  }

  async function handleRemoteShutter() {
    if (!session.deviceState.connected) {
      showToast("Connect to camera (or Virtual Simulator) first!", true);
      return;
    }
    const timerSec = Number($("selShutterTimer").value || 0);
    const flashMode = Number($("selFlashMode").value || 0);
    const btn = $("btnRemoteShutter");
    btn.disabled = true;

    try {
      for (let rem = timerSec; rem > 0; rem--) {
        btn.textContent = `⏱ ${rem}s...`;
        await new Promise((r) => setTimeout(r, 1000));
      }
      btn.textContent = "📸 Capturing...";
      await session.triggerRemoteShutter(flashMode);
      renderSyntheticViewfinder("📸 CAPTURED!");
      showToast("Shutter triggered!");
    } catch (err) {
      showToast(err.message || "Shutter trigger failed", true);
    } finally {
      btn.disabled = false;
      btn.textContent = "📸 Fire Remote Shutter";
    }
  }

  function switchTab(tabId) {
    document.querySelectorAll(".tab-panel").forEach((p) => {
      p.classList.toggle("active", p.id === `tab-${tabId}`);
    });
    document.querySelectorAll(".nav-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tabId);
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  window.switchEvoTab = switchTab;

  window.tryVirtualEvoSimulator = async function () {
    const selT = $("selTransport");
    if (selT) {
      selT.value = "virtual-evo";
      selT.dispatchEvent(new Event("change"));
    }
    if (session.deviceState.connected) {
      await session.disconnect().catch(() => {});
    }
    await handleConnectToggle();
    switchTab("studio");
  };

  let sampleArt = null;

  function initInteractiveCanvasDrag() {
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let activeTarget = "photo";

    function pointerPos(ev) {
      const rect = previewCanvas.getBoundingClientRect();
      const touch = ev.touches && ev.touches[0] ? ev.touches[0] : ev;
      return {
        nx: (touch.clientX - rect.left) / rect.width,
        ny: (touch.clientY - rect.top) / rect.height
      };
    }

    function onDown(ev) {
      const pos = pointerPos(ev);
      dragging = true;
      lastX = pos.nx;
      lastY = pos.ny;

      if (state.dragFocus !== "auto") {
        activeTarget = state.dragFocus;
      } else if (
        state.stickerId !== "none" &&
        Math.hypot(pos.nx - state.stickerX, pos.ny - state.stickerY) < 0.12
      ) {
        activeTarget = "sticker";
      } else if (
        state.captionText.trim() &&
        Math.abs(pos.ny - state.bannerY) < 0.08 &&
        Math.abs(pos.nx - state.bannerX) < 0.35
      ) {
        activeTarget = "banner";
      } else {
        activeTarget = "photo";
      }
    }

    function onMove(ev) {
      if (!dragging) return;
      if (ev.cancelable) ev.preventDefault();
      const pos = pointerPos(ev);
      const dx = pos.nx - lastX;
      const dy = pos.ny - lastY;
      lastX = pos.nx;
      lastY = pos.ny;

      if (activeTarget === "sticker") {
        state.stickerX = Math.max(0.05, Math.min(0.95, state.stickerX + dx));
        state.stickerY = Math.max(0.05, Math.min(0.95, state.stickerY + dy));
      } else if (activeTarget === "banner") {
        state.bannerX = Math.max(0.1, Math.min(0.9, state.bannerX + dx));
        state.bannerY = Math.max(0.06, Math.min(0.94, state.bannerY + dy));
      } else {
        state.panX = Math.max(-1.5, Math.min(1.5, state.panX + dx * 1.8));
        state.panY = Math.max(-1.5, Math.min(1.5, state.panY + dy * 1.8));
      }
      renderPreview();
    }

    function onUp() {
      dragging = false;
    }

    previewCanvas.addEventListener("mousedown", onDown);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    previewCanvas.addEventListener("touchstart", onDown, { passive: true });
    previewCanvas.addEventListener("touchmove", onMove, { passive: false });
    previewCanvas.addEventListener("touchend", onUp);
  }

  function populateSelectors() {
    const fillSelect = (id, list, current) => {
      const el = $(id);
      if (!el) return;
      el.innerHTML = "";
      for (const item of list) {
        const opt = document.createElement("option");
        opt.value = item.id;
        opt.textContent = item.label;
        if (item.id === current) opt.selected = true;
        el.appendChild(opt);
      }
    };

    fillSelect("selLensEffect", LENS_EFFECTS, state.lensEffect);
    fillSelect("selFilmEffect", FILM_EFFECTS, state.filmEffect);
    fillSelect("selCollage", COLLAGE_LAYOUTS, state.collage);
    fillSelect("selFrameStyle", FRAME_STYLES, state.frameStyle);
    fillSelect("selSticker", STICKERS, state.stickerId);

    // Build tactile horizontal Lens & Film quick chips
    const lensStrip = $("lensQuickChips");
    const filmStrip = $("filmQuickChips");
    const refreshChips = () => {
      lensStrip.innerHTML = "";
      for (const l of LENS_EFFECTS) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "dial-chip" + (state.lensEffect === l.id ? " active" : "");
        b.textContent = l.label;
        b.onclick = () => {
          state.lensEffect = l.id;
          $("selLensEffect").value = l.id;
          refreshChips();
          renderPreview();
        };
        lensStrip.appendChild(b);
      }
      filmStrip.innerHTML = "";
      for (const f of FILM_EFFECTS) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "dial-chip" + (state.filmEffect === f.id ? " active" : "");
        b.textContent = f.label;
        b.onclick = () => {
          state.filmEffect = f.id;
          $("selFilmEffect").value = f.id;
          refreshChips();
          renderPreview();
        };
        filmStrip.appendChild(b);
      }
    };
    window._refreshEvoChips = refreshChips;
    refreshChips();
  }

  function bindEvents() {
    // Bottom Navigation Tabs
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    // Photo Picker
    $("inpPhotoFiles").addEventListener("change", async (ev) => {
      const files = Array.from(ev.target.files || []);
      if (files.length === 0) return;
      const loaded = [];
      for (const f of files.slice(0, 9)) {
        const url = URL.createObjectURL(f);
        const img = await new Promise((res, rej) => {
          const i = new Image();
          i.onload = () => res(i);
          i.onerror = rej;
          i.src = url;
        }).catch(() => null);
        if (img) loaded.push(img);
      }
      if (loaded.length > 0) {
        state.photos = loaded;
        state.panX = 0;
        state.panY = 0;
        if (loaded.length === 2 && state.collage === "single") state.collage = "split2H";
        else if (loaded.length === 3 && state.collage === "single") state.collage = "strip3";
        else if (loaded.length >= 4 && state.collage === "single") state.collage = "grid4";
        $("selCollage").value = state.collage;
        $("photoCountBadge").textContent = `${loaded.length} photo${loaded.length > 1 ? "s" : ""} loaded`;
        renderPreview();
        showToast(`Loaded ${loaded.length} photo${loaded.length > 1 ? "s" : ""}`);
      }
    });

    // Dial & Studio Controls
    $("selLensEffect").onchange = (e) => {
      state.lensEffect = e.target.value;
      window._refreshEvoChips();
      renderPreview();
    };
    $("selFilmEffect").onchange = (e) => {
      state.filmEffect = e.target.value;
      window._refreshEvoChips();
      renderPreview();
    };
    $("btnRandom100").onclick = () => {
      const rl = LENS_EFFECTS[Math.floor(Math.random() * LENS_EFFECTS.length)];
      const rf = FILM_EFFECTS[Math.floor(Math.random() * FILM_EFFECTS.length)];
      state.lensEffect = rl.id;
      state.filmEffect = rf.id;
      $("selLensEffect").value = rl.id;
      $("selFilmEffect").value = rf.id;
      window._refreshEvoChips();
      renderPreview();
      showToast(`Dialed ${rl.label} × ${rf.label}`);
    };
    $("btnResetAll").onclick = () => {
      state.lensEffect = "normal";
      state.filmEffect = "normal";
      state.expandedView = false;
      state.brightness = 0;
      state.contrast = 0;
      state.saturation = 0;
      state.grain = 12;
      state.panX = 0;
      state.panY = 0;
      state.zoom = 1.0;
      state.rotation = 0;
      state.frameStyle = "none";
      state.stickerId = "none";
      state.captionText = "";
      state.qrText = "";
      state.dateStamp = false;
      $("selLensEffect").value = "normal";
      $("selFilmEffect").value = "normal";
      $("chkExpandedView").checked = false;
      $("rngZoom").value = "1";
      $("rngBrightness").value = "0";
      $("rngContrast").value = "0";
      $("rngSaturation").value = "0";
      $("rngGrain").value = "12";
      $("selFrameStyle").value = "none";
      $("selSticker").value = "none";
      $("inpCaption").value = "";
      $("inpQrText").value = "";
      $("chkDateStamp").checked = false;
      window._refreshEvoChips();
      renderPreview();
      showToast("Reset dials & framing");
    };

    $("chkExpandedView").onchange = (e) => {
      state.expandedView = e.target.checked;
      renderPreview();
    };
    $("selCollage").onchange = (e) => {
      state.collage = e.target.value;
      renderPreview();
    };
    $("rngCollageGap").oninput = (e) => {
      state.collageGap = Number(e.target.value);
      renderPreview();
    };
    $("rngZoom").oninput = (e) => {
      state.zoom = Number(e.target.value);
      renderPreview();
    };
    $("btnRotate90").onclick = () => {
      state.rotation = (state.rotation + 90) % 360;
      renderPreview();
    };
    $("btnFitToggle").onclick = () => {
      state.fitMode = state.fitMode === "cover" ? "contain" : "cover";
      $("btnFitToggle").textContent = state.fitMode === "cover" ? "Mode: Fill (Cover)" : "Mode: Fit (Letterbox)";
      renderPreview();
    };

    $("rngBrightness").oninput = (e) => {
      state.brightness = Number(e.target.value);
      renderPreview();
    };
    $("rngContrast").oninput = (e) => {
      state.contrast = Number(e.target.value);
      renderPreview();
    };
    $("rngSaturation").oninput = (e) => {
      state.saturation = Number(e.target.value);
      renderPreview();
    };
    $("rngGrain").oninput = (e) => {
      state.grain = Number(e.target.value);
      renderPreview();
    };

    $("selFrameStyle").onchange = (e) => {
      state.frameStyle = e.target.value;
      renderPreview();
    };
    $("chkDateStamp").onchange = (e) => {
      state.dateStamp = e.target.checked;
      renderPreview();
    };
    $("selSticker").onchange = (e) => {
      state.stickerId = e.target.value;
      renderPreview();
    };
    $("rngStickerScale").oninput = (e) => {
      state.stickerScale = Number(e.target.value);
      renderPreview();
    };
    $("inpCaption").oninput = (e) => {
      state.captionText = e.target.value;
      renderPreview();
    };
    $("selBannerStyle").onchange = (e) => {
      state.bannerStyle = e.target.value;
      renderPreview();
    };
    $("inpQrText").oninput = (e) => {
      state.qrText = e.target.value;
      renderPreview();
    };
    $("selQrPos").onchange = (e) => {
      state.qrPos = e.target.value;
      renderPreview();
    };

    $("selPrintLut").onchange = (e) => {
      state.naturalLut = e.target.value === "natural";
      renderPreview();
    };
    $("chkDryRun").onchange = (e) => {
      state.dryRun = e.target.checked;
      $("btnPrintLever").textContent = state.dryRun
        ? "🧪 Pull Lever (0-Film Dry Run)"
        : "🖨️ Pull Lever to Print (600×800)";
    };
    $("btnDownload600").onclick = async () => {
      const c = document.createElement("canvas");
      renderSceneToCanvas(c, 600, 800);
      const enc = await encodeCanvasToCappedJpeg(c, 120 * 1024);
      await saveOrShareBytes(enc.bytes, `MiniEvo-600x800-${Date.now()}.jpg`, "image/jpeg");
      showToast("Saved 600 × 800 Instax Mini JPEG");
    };
    const btnOffHtml = $("btnDownloadOfflineHtml");
    if (btnOffHtml) {
      btnOffHtml.onclick = async () => {
        let htmlText = "";
        try {
          if (location.protocol === "http:" || location.protocol === "https:") {
            const resp = await fetch("../MiniEvoPrinterWeb.html", { cache: "no-store" });
            if (resp.ok) htmlText = await resp.text();
          }
        } catch (_) {}
        if (!htmlText || htmlText.length < 1000) {
          htmlText = "<!DOCTYPE html>\n" + document.documentElement.outerHTML;
        }
        const bytes = new TextEncoder().encode(htmlText);
        await saveOrShareBytes(bytes, "MiniEvoPrinterWeb.html", "text/html");
        showToast("Downloaded standalone MiniEvoPrinterWeb.html");
      };
    }

    // Connection & Print Lever
    $("btnQuickConnect").onclick = handleConnectToggle;
    $("btnProbeConnect").onclick = handleConnectToggle;
    $("btnPrintLever").onclick = handlePullPrintLever;

    // Transport selector visibility toggles
    $("selTransport").onchange = () => {
      const k = $("selTransport").value;
      $("wifiConfigBox").style.display = k === "capacitor-wifi" ? "block" : "none";
      $("bridgeConfigBox").style.display = k === "http-bridge" ? "block" : "none";
      $("simConfigBox").style.display = k === "virtual-evo" ? "block" : "none";
    };

    // Remote Shutter & Live View
    $("btnLiveViewToggle").onclick = handleToggleLiveView;
    $("btnRemoteShutter").onclick = handleRemoteShutter;
    $("btnPostViewPrint").onclick = async () => {
      if (!session.deviceState.connected) {
        showToast("Connect to camera first!", true);
        return;
      }
      try {
        await session.triggerPostViewPrint();
        updateConnectionBadges();
        showToast("Triggered Post-View Print on camera!");
      } catch (err) {
        showToast(err.message || "Post-view print failed", true);
      }
    };

    // Full-Res microSD DCF Exporter
    $("btnExportDcfJpg").onclick = () => handleExportDcf(false);
    $("btnExportDcfZip").onclick = () => handleExportDcf(true);

    // Protocol Probe Tools
    $("btnPingStatus").onclick = async () => {
      try {
        await session.refreshTelemetry();
        updateConnectionBadges();
        showToast("Telemetry refreshed");
      } catch (err) {
        showToast(err.message || "Telemetry failed", true);
      }
    };
    $("btnPulseLed").onclick = async () => {
      try {
        await session.sendPacket(Proto.Builders.ledPattern(216, 145, 102, 1), Proto.SID.LED_PATTERN, 3000);
        showToast("Sent copper LED pulse command");
      } catch (err) {
        showToast(err.message || "LED command unsupported", true);
      }
    };
    $("btnSendCustomCmd").onclick = async () => {
      try {
        const fnHex = $("inpCustomFn").value.trim() || "00";
        const opHex = $("inpCustomOp").value.trim() || "00";
        const payloadHex = $("inpCustomPayload").value.trim();
        const sid = [parseInt(fnHex, 16) & 0xff, parseInt(opHex, 16) & 0xff];
        const pkt = Proto.encodePacket(sid, payloadHex ? Proto.hexToBytes(payloadHex) : []);
        const res = await session.sendPacket(pkt, sid, 4000);
        showToast(`Reply: ${res.resultName} (${res.resultCode})`);
      } catch (err) {
        showToast(err.message || "Custom command failed", true);
      }
    };
    $("btnExportProbeJson").onclick = async () => {
      const report = session.exportDiagnosticReport();
      const bytes = new TextEncoder().encode(JSON.stringify(report, null, 2));
      await saveOrShareBytes(bytes, `mini-evo-probe-${Date.now()}.json`, "application/json");
      showToast("Exported BLE Diagnostic JSON");
    };
  }

  async function initIosAndBridgeNotice() {
    const banner = $("iosCapabilityBanner");
    if (!banner) return;

    // 1. Auto-detect Local Wi-Fi Bridge (Start-Mini-Evo-iPhone-Bridge / instax_evo.py --serve)
    if (location.protocol === "http:" || location.protocol === "https:") {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 1100);
        const resp = await fetch("/api/bridge-ping", { signal: ctrl.signal });
        clearTimeout(timer);
        if (resp.ok) {
          const info = await resp.json();
          if (info && info.ok && info.bridge === "mini-evo-wifi-bridge") {
            const selT = $("selTransport");
            const inpUrl = $("inpBridgeUrl");
            if (inpUrl) inpUrl.value = location.origin;
            if (selT) {
              selT.value = "http-bridge";
              selT.dispatchEvent(new Event("change"));
            }
            $("connDetailBar").textContent = `🟢 Local Wi-Fi Bridge Ready (${info.lan_url || location.origin}) — tap Connect!`;
            appendLog(`Auto-detected Local iPhone Safari Wi-Fi Bridge at ${location.origin}`, "success");
            return;
          }
        }
      } catch (_) {}
    }

    if (Transports.isCapacitorNative()) return;

    // 2. If running inside a third-party WebBLE browser on iPhone/iPad (e.g. Bluefy)
    if (Transports.isBluefyBrowser && Transports.isBluefyBrowser()) {
      banner.style.display = "block";
      banner.style.background = "rgba(240, 104, 104, 0.14)";
      banner.style.borderColor = "rgba(240, 104, 104, 0.65)";
      banner.innerHTML = `
        <div>
          <strong style="color:#ff9e9e;">⚠️ iPhone / iOS Warning: Direct iPhone → Mini Evo Bluetooth Is Not Supported</strong><br />
          Even inside WebBLE browsers on iOS, Apple's iOS Bluetooth stack and the Mini Evo's locked 1-to-1 camera pairing handshake prevent reliable direct iPhone-to-camera printing.<br />
          <strong>Working ways to print from iPhone:</strong>
          tap <strong>⬇ Save 600×800 JPG</strong> below (then print via Fujifilm's iOS app), export <strong>💾 Full-Res SD</strong> (<code>DCIM/100_FUJI.zip</code>) to a USB-C microSD reader, or run <code>Start-Mini-Evo-iPhone-Bridge</code> on a Mac/PC.
        </div>
      `;
      return;
    }

    // 3. If running in iPhone/iPad Safari, Chrome, Edge, Brave, Firefox OR desktop Safari/Firefox without Web Bluetooth
    if (!Transports.hasWebBluetooth()) {
      const isIOS = Transports.isIOSDevice && Transports.isIOSDevice();
      banner.style.display = "block";
      if (isIOS) {
        banner.style.background = "rgba(240, 104, 104, 0.16)";
        banner.style.borderColor = "rgba(240, 104, 104, 0.78)";
        banner.innerHTML = `
          <div>
            <div style="font-size:13.5px; font-weight:800; color:#ffb0b0; margin-bottom:5px;">
              🚫 IMPORTANT iPHONE / iPAD NOTICE: Direct Bluetooth Printing Will NOT Work on iPhone
            </div>
            <div style="color:#f5dede; font-size:12.5px; line-height:1.5;">
              Apple completely blocks Web Bluetooth across <strong>all iPhone &amp; iPad browsers</strong> (Safari, Chrome, Edge, Brave, Firefox), and the Mini Evo's USB-C port is charging-only. <strong>Direct browser-to-camera printing only works on Android or Mac / Windows / Linux (Chrome, Edge, Brave).</strong>
            </div>
            <div style="margin-top:8px; padding-top:8px; border-top:1px solid rgba(240,104,104,0.32); font-size:12px; color:var(--text-main);">
              <strong>How you CAN still use this studio on iPhone:</strong><br />
              1️⃣ <strong>Edit Here + Print in Official App:</strong> Style with the 10×10 dials, collages &amp; QR codes here → tap <strong>⬇ Save 600×800 JPG</strong> to Photos → print via Fujifilm's <em>instax mini Evo</em> iOS app.<br />
              2️⃣ <strong>2× Sharper microSD Card Print (<code>1600×600</code>):</strong> Export <code>DCIM/100_FUJI.zip</code> in <strong>💾 Full-Res SD</strong> to a USB-C microSD reader &amp; pull the camera lever.<br />
              3️⃣ <strong>At-Home Mac/PC Bridge:</strong> Run <code>Start-Mini-Evo-iPhone-Bridge</code> on a computer so your computer relays the Bluetooth connection.
            </div>
          </div>
        `;
        updateConnectionBadges();
      } else {
        const isFirefox = Transports.isFirefoxBrowser && Transports.isFirefoxBrowser();
        const bName = isFirefox ? "Mozilla Firefox" : "Apple Safari";
        banner.innerHTML = `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
            <div style="flex:1; min-width:240px;">
              <strong style="color:#ffd59a;">🚫 ${bName} does not support direct Web Bluetooth.</strong>
              Open this page in <strong>Google Chrome, Microsoft Edge, or Brave</strong> for direct Bluetooth, run <code>Start-Mini-Evo-iPhone-Bridge.command</code> (<a href="http://127.0.0.1:8766" style="color:var(--copper-bright);">http://127.0.0.1:8766</a>) to print from ${
          isFirefox ? "Firefox" : "Safari"
        } via your Mac's Bluetooth, or use <strong>💾 Full-Res SD</strong>.
            </div>
            <div style="display:flex; gap:6px; align-items:center;">
              <button class="btn-copper" type="button" onclick="window.tryVirtualEvoSimulator && window.tryVirtualEvoSimulator()" style="padding:6px 10px; font-size:11.5px;">
                🧪 Demo Virtual Evo 2
              </button>
              <button type="button" onclick="this.closest('#iosCapabilityBanner').style.display='none'" style="padding:4px 8px; font-size:11px;">✕</button>
            </div>
          </div>
        `;
        updateConnectionBadges();
      }
    }
  }

  function bootstrap() {
    previewCanvas = $("studioCanvas");
    previewCtx = previewCanvas.getContext("2d");
    void previewCtx;
    sampleArt = createSampleArtwork();

    // Pre-select recommended transport for current device
    const rec = Transports.detectRecommendedTransport();
    const selT = $("selTransport");
    if (selT) {
      selT.value = rec;
      selT.dispatchEvent(new Event("change"));
    }
    $("inpClientToken").value = state.clientTokenHex;
    $("inpDcfNumber").value = String(state.dcfIndex);

    populateSelectors();
    bindEvents();
    initInteractiveCanvasDrag();
    updateConnectionBadges();
    renderPreview();
    renderEvoFleet();
    tryAutoReconnectEvoFromBrowser();
    renderSyntheticViewfinder("STANDBY • CONNECT CAMERA");

    const envHint = Transports.isCapacitorNative()
      ? `Native Mobile App (${window.Capacitor.getPlatform()}) — Direct CoreBluetooth / Android BLE & Evo 2 Wi-Fi active.`
      : Transports.hasWebBluetooth()
      ? "Web Bluetooth active — Direct browser-to-camera BLE supported (or use Virtual Simulator)."
      : "WebKit/Safari detected (Web Bluetooth disabled by browser) — Use native mobile app, Bluefy, Local Wi-Fi Bridge, Full-Res SD Exporter, or Virtual Simulator.";
    appendLog(envHint);

    initIosAndBridgeNotice();

    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      let refreshing = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (!refreshing) {
          refreshing = true;
          window.location.reload();
        }
      });
      navigator.serviceWorker
        .register("./sw.js", { updateViaCache: "none" })
        .then((reg) => reg.update().catch(() => {}))
        .catch(() => {});
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
  } else {
    bootstrap();
  }
})();
