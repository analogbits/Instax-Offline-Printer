#!/usr/bin/env python3
"""
Instax Mini Evo (BO-19) & Mini Evo 2 (FI039) — Native Desktop Studio GUI (Windows / Linux / macOS)
100% Offline • Zero Cloud • Zero Telemetry

Features:
  - Direct Bluetooth LE (GATT 70954782-...) via Bleak (WinRT / BlueZ / CoreBluetooth)
  - Mini Evo 2 Direct Wi-Fi TCP Socket & Built-in Virtual Mini Evo 1/2 Hardware Simulators
  - 10 Lens Dial Effects × 10 Film Dial Emulsions (100 Mini Evo Expression Combinations)
  - Multi-Photo Collage Studio (1–9 photos), Decorative Frames, Captions, LED Date Stamp & Offline Scannable QR
  - 0-Film Dry Run, Remote Camera Shutter (0x8A), and Full-Res 1600×600 DPI microSD DCF Exporter (SOF0 + FUJIFILM EXIF)
  - Built-in Step-by-Step Mini Evo & Mini Evo 2 Camera Pairing & Printing Guide
"""

from __future__ import annotations

import asyncio
import datetime
import io
import json
import math
import os
import random
import sys
import threading
import zipfile
from pathlib import Path
from typing import Any, List, Optional, Tuple

try:
    import tkinter as tk
    from tkinter import filedialog, messagebox, ttk
    HAS_TK = True
except ImportError:  # Headless CI environments without _tkinter
    tk = None  # type: ignore
    filedialog = messagebox = ttk = None  # type: ignore
    HAS_TK = False

SCRIPT_DIR = Path(__file__).resolve().parent
for candidate in (SCRIPT_DIR, SCRIPT_DIR.parent / "cli"):
    if (candidate / "instax_evo.py").exists():
        sys.path.insert(0, str(candidate))
        break

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageOps  # noqa: E402
try:
    from PIL import ImageTk  # noqa: E402
except ImportError:
    ImageTk = None  # type: ignore
import instax_evo  # noqa: E402

# Linux & cross-platform Tk file dialog pattern (space-separated lowercase + uppercase, PR #4 / v2.1.1)
IMAGE_FILETYPES = [
    (
        "Image Files",
        "*.jpg *.JPG *.jpeg *.JPEG *.png *.PNG *.webp *.WEBP *.bmp *.BMP *.tif *.TIF *.tiff *.TIFF",
    ),
    ("JPEG Images", "*.jpg *.JPG *.jpeg *.JPEG"),
    ("PNG Images", "*.png *.PNG"),
    ("All Files", "*"),
]

LENS_EFFECTS = [
    ("01 Normal", "normal"),
    ("02 Vignette", "vignette"),
    ("03 Soft Focus", "soft_focus"),
    ("04 Tilt-Shift Blur", "blur"),
    ("05 Fisheye", "fisheye"),
    ("06 Color Shift", "color_shift"),
    ("07 Light Leak", "light_leak"),
    ("08 Mirror", "mirror"),
    ("09 Double Exposure", "double_exp"),
    ("10 Half-Frame", "half_frame"),
]

FILM_EFFECTS = [
    ("01 Normal", "normal"),
    ("02 Vivid", "vivid"),
    ("03 Pale", "pale"),
    ("04 Canvas", "canvas"),
    ("05 Monochrome", "monochrome"),
    ("06 Sepia", "sepia"),
    ("07 Yellow", "yellow"),
    ("08 Red", "red"),
    ("09 Blue", "blue"),
    ("10 Retro", "retro"),
]

COLLAGE_LAYOUTS = [
    "Single Photo",
    "2-Split Vertical (Left/Right)",
    "2-Split Horizontal (Top/Bottom)",
    "3 Vertical Strips",
    "2×2 Grid (4 Photos)",
    "3×3 Grid (9 Photos)",
]

FRAME_STYLES = [
    "None (Full Bleed)",
    "Classic White Instax Card",
    "Obsidian Black Matte",
    "35mm Vintage Sprockets",
    "Copper Metallic Foil",
    "Sunset Ombre Border",
]

DATE_STYLES = [
    "Off",
    "Amber Gold ('YY MM DD)",
    "Ruby Red ('YY MM DD)",
    "Emerald Green ('YY MM DD)",
    "Crisp White ('YY MM DD)",
]


# ---------------------------------------------------------------------------
# Zero-Dependency Pure-Python Scannable QR Code Matrix Generator (ISO 18004)
# Supports Versions 1..4 (Level L, Byte Mode, up to 78 UTF-8 bytes)
# ---------------------------------------------------------------------------
class OfflineQRMatrix:
    # (version, size, total_codewords, data_codewords, ec_codewords_per_block, num_blocks, align_centers)
    SPECS = {
        1: (21, 26, 19, 7, 1, []),
        2: (25, 44, 34, 10, 1, [6, 18]),
        3: (29, 70, 55, 15, 1, [6, 22]),
        4: (33, 100, 80, 20, 1, [6, 26]),
    }
    # Format info bits for ECC Level L (01), Masks 0..7 (BCH(15,5) ^ 0x5412)
    FORMAT_BITS_L = [0x77C4, 0x72F3, 0x7DAA, 0x789D, 0x662F, 0x6318, 0x6C41, 0x6976]

    @staticmethod
    def _gf_tables():
        exp = [0] * 512
        log = [0] * 256
        x = 1
        for i in range(255):
            exp[i] = x
            log[x] = i
            x <<= 1
            if x & 0x100:
                x ^= 0x11D
        for i in range(255, 512):
            exp[i] = exp[i - 255]
        return exp, log

    @classmethod
    def _rs_encode(cls, data: List[int], ec_len: int) -> List[int]:
        exp, log = cls._gf_tables()

        def mul(a: int, b: int) -> int:
            return 0 if (a == 0 or b == 0) else exp[log[a] + log[b]]

        gen = [1]
        for i in range(ec_len):
            nxt = [0] * (len(gen) + 1)
            for j, g in enumerate(gen):
                nxt[j] ^= g
                nxt[j + 1] ^= mul(g, exp[i])
            gen = nxt

        reg = [0] * ec_len
        for b in data:
            factor = b ^ reg[0]
            reg = reg[1:] + [0]
            if factor != 0:
                for j in range(ec_len):
                    reg[j] ^= mul(gen[j + 1], factor)
        return reg

    @classmethod
    def encode(cls, text: str) -> List[List[bool]]:
        raw = text.encode("utf-8")[:78]
        ver = 1
        for v in (1, 2, 3, 4):
            if len(raw) + 2 <= cls.SPECS[v][2]:
                ver = v
                break
        size, _tot, data_cw, ec_cw, _blk, align = cls.SPECS[ver]

        bits: List[int] = [0, 1, 0, 0]  # Byte mode (0100)
        for i in range(7, -1, -1):
            bits.append((len(raw) >> i) & 1)
        for b in raw:
            for i in range(7, -1, -1):
                bits.append((b >> i) & 1)
        max_bits = data_cw * 8
        for _ in range(min(4, max_bits - len(bits))):
            bits.append(0)
        while len(bits) % 8 != 0:
            bits.append(0)
        codewords = []
        for i in range(0, len(bits), 8):
            val = 0
            for bit in bits[i : i + 8]:
                val = (val << 1) | bit
            codewords.append(val)
        pad_seq = [0xEC, 0x11]
        p_idx = 0
        while len(codewords) < data_cw:
            codewords.append(pad_seq[p_idx % 2])
            p_idx += 1

        full = codewords + cls._rs_encode(codewords, ec_cw)
        stream: List[int] = []
        for cw in full:
            for i in range(7, -1, -1):
                stream.append((cw >> i) & 1)

        mat: List[List[Optional[bool]]] = [[None] * size for _ in range(size)]
        reserved = [[False] * size for _ in range(size)]

        def set_mod(r: int, c: int, dark: bool, res: bool = True):
            if 0 <= r < size and 0 <= c < size:
                mat[r][c] = dark
                if res:
                    reserved[r][c] = True

        def put_finder(top: int, left: int):
            for dr in range(-1, 8):
                for dc in range(-1, 8):
                    r, c = top + dr, left + dc
                    if 0 <= r < size and 0 <= c < size:
                        in_outer = 0 <= dr <= 6 and 0 <= dc <= 6 and (dr in (0, 6) or dc in (0, 6))
                        in_inner = 2 <= dr <= 4 and 2 <= dc <= 4
                        set_mod(r, c, in_outer or in_inner, True)

        put_finder(0, 0)
        put_finder(0, size - 7)
        put_finder(size - 7, 0)

        for i in range(8, size - 8):
            set_mod(6, i, i % 2 == 0, True)
            set_mod(i, 6, i % 2 == 0, True)

        if align:
            for ar in align:
                for ac in align:
                    if reserved[ar][ac]:
                        continue
                    for dr in range(-2, 3):
                        for dc in range(-2, 3):
                            dark = max(abs(dr), abs(dc)) in (0, 2)
                            set_mod(ar + dr, ac + dc, dark, True)

        # Reserve format information areas & dark module
        for i in range(9):
            if i != 6:
                reserved[8][i] = True
                reserved[i][8] = True
        for i in range(8):
            reserved[8][size - 1 - i] = True
            reserved[size - 1 - i][8] = True
        set_mod(size - 8, 8, True, True)

        # Zig-zag bit placement
        bit_idx = 0
        upward = True
        col = size - 1
        while col > 0:
            if col == 6:
                col -= 1
            rows = range(size - 1, -1, -1) if upward else range(size)
            for r in rows:
                for dc in (0, -1):
                    c = col + dc
                    if not reserved[r][c]:
                        dark = bool(stream[bit_idx]) if bit_idx < len(stream) else False
                        bit_idx += 1
                        # Mask 0: (r + c) % 2 == 0
                        if (r + c) % 2 == 0:
                            dark = not dark
                        mat[r][c] = dark
            upward = not upward
            col -= 2

        # Write Format Info for Level L, Mask 0 (0x77C4)
        fmt = cls.FORMAT_BITS_L[0]
        fmt_bits = [bool((fmt >> i) & 1) for i in range(15)]
        # Around top-left
        tl_coords = [
            (8, 0), (8, 1), (8, 2), (8, 3), (8, 4), (8, 5), (8, 7), (8, 8),
            (7, 8), (5, 8), (4, 8), (3, 8), (2, 8), (1, 8), (0, 8),
        ]
        for i, (r, c) in enumerate(tl_coords):
            mat[r][c] = fmt_bits[14 - i]
        for i in range(7):
            mat[size - 1 - i][8] = fmt_bits[14 - i]
        for i in range(8):
            mat[8][size - 8 + i] = fmt_bits[7 - i]

        return [[bool(cell) for cell in row] for row in mat]


# ---------------------------------------------------------------------------
# Pure-Pillow Mini Evo 10×10 Optical & Film Emulsion Rendering Pipeline
# ---------------------------------------------------------------------------
def generate_demo_rangefinder_scene(width: int = 900, height: int = 1200) -> Image.Image:
    img = Image.new("RGB", (width, height), (24, 28, 38))
    draw = ImageDraw.Draw(img)
    for y in range(height):
        t = y / max(1, height - 1)
        if t < 0.55:
            k = t / 0.55
            r = int(28 + 195 * (k ** 1.4))
            g = int(38 + 108 * k)
            b = int(68 + 45 * (1.0 - k))
        else:
            k = (t - 0.55) / 0.45
            r = int(42 * (1.0 - 0.5 * k))
            g = int(48 * (1.0 - 0.5 * k))
            b = int(58 * (1.0 - 0.4 * k))
        draw.line([(0, y), (width, y)], fill=(r, g, b))

    # Warm sun disc
    sun_r = int(width * 0.16)
    cx, cy = int(width * 0.64), int(height * 0.36)
    draw.ellipse([(cx - sun_r, cy - sun_r), (cx + sun_r, cy + sun_r)], fill=(252, 206, 128))

    # Mountain silhouettes
    draw.polygon(
        [(0, int(height * 0.62)), (int(width * 0.34), int(height * 0.41)), (int(width * 0.72), int(height * 0.62))],
        fill=(36, 34, 46),
    )
    draw.polygon(
        [(int(width * 0.25), int(height * 0.65)), (int(width * 0.68), int(height * 0.44)), (width, int(height * 0.65))],
        fill=(24, 25, 34),
    )

    # Color calibration swatches at bottom
    swatches = [(222, 84, 72), (232, 164, 72), (96, 178, 118), (78, 142, 214), (174, 112, 198), (240, 236, 228)]
    pad = int(width * 0.08)
    sw_w = (width - 2 * pad) // len(swatches)
    y0, y1 = int(height * 0.76), int(height * 0.84)
    for i, col in enumerate(swatches):
        x0 = pad + i * sw_w + 4
        draw.rounded_rectangle([(x0, y0), (x0 + sw_w - 8, y1)], radius=8, fill=col)

    draw.text((width // 2, int(height * 0.12)), "INSTAX MINI EVO • 100 STYLES", fill=(246, 236, 222), anchor="mm")
    draw.text((width // 2, int(height * 0.90)), "600×800 BLE  •  1600×600 microSD DCF", fill=(217, 138, 84), anchor="mm")
    return img


def apply_evo_pipeline(
    photos: List[Image.Image],
    out_w: int = 600,
    out_h: int = 800,
    collage_layout: str = "Single Photo",
    matte_gap: int = 10,
    rotate_deg: int = 0,
    fit_letterbox: bool = False,
    zoom: float = 1.0,
    pan_x: float = 0.0,
    pan_y: float = 0.0,
    lens_key: str = "normal",
    film_key: str = "normal",
    natural_lut: bool = False,
    brightness: float = 1.0,
    contrast: float = 1.0,
    saturation: float = 1.0,
    grain: float = 0.0,
    frame_style: str = "None (Full Bleed)",
    caption: str = "",
    date_style: str = "Off",
    qr_text: str = "",
    qr_pos: str = "Bottom-Right",
) -> Image.Image:
    if not photos:
        photos = [generate_demo_rangefinder_scene()]

    def frame_single(src: Image.Image, box_w: int, box_h: int, allow_pan: bool = False) -> Image.Image:
        im = src.convert("RGB")
        if rotate_deg % 360 != 0:
            im = im.rotate(-rotate_deg, expand=True)
        sw, sh = im.size
        if fit_letterbox:
            scale = min(box_w / sw, box_h / sh) * zoom
        else:
            scale = max(box_w / sw, box_h / sh) * zoom
        nw, nh = max(1, int(sw * scale)), max(1, int(sh * scale))
        im_r = im.resize((nw, nh), Image.Resampling.LANCZOS)
        canvas = Image.new("RGB", (box_w, box_h), (248, 246, 242) if fit_letterbox else (18, 19, 24))
        ox = (box_w - nw) // 2 + (int(pan_x * box_w * 0.35) if allow_pan else 0)
        oy = (box_h - nh) // 2 + (int(pan_y * box_h * 0.35) if allow_pan else 0)
        canvas.paste(im_r, (ox, oy))
        return canvas

    # 1. Collage / Framing
    g = max(0, int(matte_gap * (out_w / 600.0)))
    if collage_layout.startswith("Single") or len(photos) == 1 and collage_layout.startswith("Single"):
        img = frame_single(photos[0], out_w, out_h, allow_pan=True)
    else:
        img = Image.new("RGB", (out_w, out_h), (250, 248, 244))
        cells: List[Tuple[int, int, int, int]] = []
        if "2-Split Vertical" in collage_layout:
            cw = (out_w - 3 * g) // 2
            ch = out_h - 2 * g
            cells = [(g, g, cw, ch), (2 * g + cw, g, cw, ch)]
        elif "2-Split Horizontal" in collage_layout:
            cw = out_w - 2 * g
            ch = (out_h - 3 * g) // 2
            cells = [(g, g, cw, ch), (g, 2 * g + ch, cw, ch)]
        elif "3 Vertical" in collage_layout:
            cw = (out_w - 4 * g) // 3
            ch = out_h - 2 * g
            cells = [(g + i * (cw + g), g, cw, ch) for i in range(3)]
        elif "2×2" in collage_layout:
            cw = (out_w - 3 * g) // 2
            ch = (out_h - 3 * g) // 2
            for r in range(2):
                for c in range(2):
                    cells.append((g + c * (cw + g), g + r * (ch + g), cw, ch))
        else:  # 3x3
            cw = (out_w - 4 * g) // 3
            ch = (out_h - 4 * g) // 3
            for r in range(3):
                for c in range(3):
                    cells.append((g + c * (cw + g), g + r * (ch + g), cw, ch))
        for idx, (cx, cy, cw, ch) in enumerate(cells):
            if cw > 4 and ch > 4:
                tile = frame_single(photos[idx % len(photos)], cw, ch, allow_pan=False)
                img.paste(tile, (cx, cy))

    # 2. Lens Dial (10 Optical FX)
    if lens_key == "soft_focus":
        blur = img.filter(ImageFilter.GaussianBlur(radius=max(2.0, out_w * 0.008)))
        img = Image.blend(img, blur, 0.42)
    elif lens_key == "blur":
        blur = img.filter(ImageFilter.GaussianBlur(radius=max(3.5, out_w * 0.014)))
        mask = Image.new("L", (out_w, out_h), 0)
        md = ImageDraw.Draw(mask)
        for y in range(out_h):
            dist = abs(y - out_h * 0.5) / (out_h * 0.5)
            md.line([(0, y), (out_w, y)], fill=min(255, int(max(0.0, dist - 0.22) * 320)))
        img = Image.composite(blur, img, mask)
    elif lens_key == "fisheye":
        # Center bulge crop + radial vignette
        crop_m = int(min(out_w, out_h) * 0.07)
        bulge = img.crop((crop_m, crop_m, out_w - crop_m, out_h - crop_m)).resize((out_w, out_h), Image.Resampling.BICUBIC)
        img = Image.blend(img, bulge, 0.65)
        lens_key = "vignette"  # include optical corner falloff
    elif lens_key == "color_shift":
        r, g_ch, b = img.split()
        shift = max(3, out_w // 95)
        r_s = ImageChops.offset(r, shift, 0)
        b_s = ImageChops.offset(b, -shift, 0)
        img = Image.merge("RGB", (r_s, g_ch, b_s))
    elif lens_key == "light_leak":
        leak = Image.new("RGB", (out_w, out_h), (0, 0, 0))
        ld = ImageDraw.Draw(leak)
        for x in range(int(out_w * 0.42)):
            k = 1.0 - (x / max(1.0, out_w * 0.42))
            ld.line([(x, 0), (x, out_h)], fill=(int(235 * (k ** 1.5)), int(95 * (k ** 2.0)), int(22 * (k ** 2.5))))
        img = ImageChops.screen(img, leak)
    elif lens_key == "mirror":
        left_half = img.crop((0, 0, out_w // 2, out_h))
        mirrored = ImageOps.mirror(left_half)
        img.paste(mirrored, (out_w // 2, 0))
    elif lens_key == "double_exp":
        second = photos[1 % len(photos)].convert("RGB").resize((out_w, out_h), Image.Resampling.LANCZOS)
        if len(photos) == 1:
            second = ImageOps.mirror(second)
        img = ImageChops.screen(ImageEnhance.Brightness(img).enhance(0.72), ImageEnhance.Brightness(second).enhance(0.55))
    elif lens_key == "half_frame":
        top_src = photos[0].convert("RGB")
        bot_src = photos[1 % len(photos)].convert("RGB")
        sep = max(6, out_h // 90)
        hh = (out_h - sep) // 2
        img = Image.new("RGB", (out_w, out_h), (14, 14, 16))
        img.paste(ImageOps.fit(top_src, (out_w, hh), Image.Resampling.LANCZOS), (0, 0))
        img.paste(ImageOps.fit(bot_src, (out_w, hh), Image.Resampling.LANCZOS), (0, hh + sep))

    if lens_key == "vignette":
        vig = Image.new("L", (120, 160), 255)
        px = vig.load()
        for y in range(160):
            for x in range(120):
                dx = (x - 60) / 60.0
                dy = (y - 80) / 80.0
                d = math.hypot(dx, dy)
                v = int(255 * max(0.22, min(1.0, 1.22 - 0.62 * (d ** 1.8))))
                px[x, y] = v
        vig_full = vig.resize((out_w, out_h), Image.Resampling.BILINEAR)
        black = Image.new("RGB", (out_w, out_h), (8, 8, 10))
        img = Image.composite(img, black, vig_full)

    # 3. Film Dial (10 Emulsions)
    if film_key == "vivid":
        img = ImageEnhance.Color(img).enhance(1.38)
        img = ImageEnhance.Contrast(img).enhance(1.14)
    elif film_key == "pale":
        img = ImageEnhance.Color(img).enhance(0.72)
        img = ImageEnhance.Brightness(img).enhance(1.10)
        img = ImageEnhance.Contrast(img).enhance(0.90)
    elif film_key == "canvas":
        img = ImageEnhance.Color(img).enhance(0.88)
        warm = Image.new("RGB", (out_w, out_h), (250, 240, 220))
        img = ImageChops.multiply(img, warm)
    elif film_key == "monochrome":
        img = ImageOps.grayscale(img).convert("RGB")
        img = ImageEnhance.Contrast(img).enhance(1.20)
    elif film_key == "sepia":
        gray = ImageOps.grayscale(img)
        img = ImageOps.colorize(gray, "#22160c", "#f6e2c4").convert("RGB")
    elif film_key in ("yellow", "red", "blue", "retro"):
        tints = {
            "yellow": (255, 242, 185),
            "red": (255, 200, 192),
            "blue": (195, 224, 255),
            "retro": (244, 224, 194),
        }
        img = ImageChops.multiply(img, Image.new("RGB", (out_w, out_h), tints[film_key]))
        if film_key == "retro":
            img = ImageEnhance.Contrast(img).enhance(1.08)
            img = ImageEnhance.Color(img).enhance(0.85)

    # Hardware profile & manual fine sliders
    if natural_lut:
        img = ImageEnhance.Contrast(img).enhance(0.96)
        img = ImageEnhance.Brightness(img).enhance(1.02)
    else:
        img = ImageEnhance.Color(img).enhance(1.06)

    if abs(brightness - 1.0) > 0.01:
        img = ImageEnhance.Brightness(img).enhance(brightness)
    if abs(contrast - 1.0) > 0.01:
        img = ImageEnhance.Contrast(img).enhance(contrast)
    if abs(saturation - 1.0) > 0.01:
        img = ImageEnhance.Color(img).enhance(saturation)

    if grain > 0.01:
        rng = random.Random(1972)
        gw, gh = max(80, out_w // 3), max(100, out_h // 3)
        strength = int(grain * 44)
        noise_bytes = bytes(max(0, min(255, 128 + rng.randint(-strength, strength))) for _ in range(gw * gh))
        noise = Image.frombytes("L", (gw, gh), noise_bytes).resize((out_w, out_h), Image.Resampling.BILINEAR)
        noise_rgb = Image.merge("RGB", (noise, noise, noise))
        img = Image.blend(img, ImageChops.overlay(img, noise_rgb), min(0.55, grain * 0.5))

    # 4. Decorative Frames
    draw = ImageDraw.Draw(img)
    bw = max(14, int(out_w * 0.045))
    chin = max(44, int(out_h * 0.105))
    if frame_style == "Classic White Instax Card":
        draw.rectangle([(0, 0), (out_w, bw)], fill=(248, 246, 242))
        draw.rectangle([(0, out_h - chin), (out_w, out_h)], fill=(248, 246, 242))
        draw.rectangle([(0, 0), (bw, out_h)], fill=(248, 246, 242))
        draw.rectangle([(out_w - bw, 0), (out_w, out_h)], fill=(248, 246, 242))
    elif frame_style == "Obsidian Black Matte":
        draw.rectangle([(0, 0), (out_w, bw)], fill=(18, 19, 23))
        draw.rectangle([(0, out_h - chin), (out_w, out_h)], fill=(18, 19, 23))
        draw.rectangle([(0, 0), (bw, out_h)], fill=(18, 19, 23))
        draw.rectangle([(out_w - bw, 0), (out_w, out_h)], fill=(18, 19, 23))
    elif frame_style == "35mm Vintage Sprockets":
        strip = max(24, int(out_w * 0.07))
        draw.rectangle([(0, 0), (strip, out_h)], fill=(14, 14, 16))
        draw.rectangle([(out_w - strip, 0), (out_w, out_h)], fill=(14, 14, 16))
        step = max(24, out_h // 14)
        hw, hh = max(8, strip // 3), max(10, step // 2)
        for y in range(step // 2, out_h - hh, step):
            draw.rounded_rectangle([(strip // 3, y), (strip // 3 + hw, y + hh)], radius=3, fill=(242, 240, 236))
            draw.rounded_rectangle([(out_w - strip + strip // 3, y), (out_w - strip + strip // 3 + hw, y + hh)], radius=3, fill=(242, 240, 236))
    elif frame_style == "Copper Metallic Foil":
        for i in range(bw):
            c = (188 + (i % 5) * 8, 118 + (i % 5) * 6, 72 + (i % 5) * 4)
            draw.rectangle([(i, i), (out_w - 1 - i, out_h - 1 - i)], outline=c)
    elif frame_style == "Sunset Ombre Border":
        for i in range(bw):
            draw.rectangle([(i, i), (out_w - 1 - i, out_h - 1 - i)], outline=(232, 116 + i * 3, 108 + i * 4))

    # 5. Caption
    if caption.strip():
        is_white_card = frame_style == "Classic White Instax Card"
        cy = out_h - chin // 2 if frame_style in ("Classic White Instax Card", "Obsidian Black Matte") else out_h - max(28, out_h // 20)
        if frame_style not in ("Classic White Instax Card", "Obsidian Black Matte"):
            bar_h = max(36, out_h // 18)
            draw.rectangle([(0, out_h - bar_h), (out_w, out_h)], fill=(16, 18, 23))
            cy = out_h - bar_h // 2
        fg = (28, 28, 32) if is_white_card else (246, 240, 230)
        draw.text((out_w // 2, cy), caption.strip(), fill=fg, anchor="mm")

    # 6. Vintage LED Date Stamp
    if date_style != "Off":
        colors = {
            "Amber": (255, 146, 24),
            "Ruby": (255, 48, 48),
            "Emerald": (18, 232, 122),
            "Crisp": (245, 245, 248),
        }
        col = (255, 146, 24)
        for k, v in colors.items():
            if date_style.startswith(k):
                col = v
                break
        stamp = datetime.datetime.now().strftime("'%y %m %d")
        dx = out_w - max(28, int(out_w * 0.08))
        dy = out_h - (chin + 18 if frame_style in ("Classic White Instax Card", "Obsidian Black Matte") else max(28, int(out_h * 0.06)))
        draw.text((dx + 1, dy + 1), stamp, fill=(20, 10, 4), anchor="rm")
        draw.text((dx, dy), stamp, fill=col, anchor="rm")

    # 7. Scannable Offline QR Badge
    if qr_text.strip():
        mat = OfflineQRMatrix.encode(qr_text.strip())
        n = len(mat)
        target_qr = max(84, int(min(out_w, out_h) * 0.19))
        cell = max(2, target_qr // (n + 4))
        box_sz = cell * (n + 4)
        qr_im = Image.new("RGB", (box_sz, box_sz), (255, 255, 255))
        qd = ImageDraw.Draw(qr_im)
        for r, row in enumerate(mat):
            for c, dark in enumerate(row):
                if dark:
                    x0 = (c + 2) * cell
                    y0 = (r + 2) * cell
                    qd.rectangle([(x0, y0), (x0 + cell - 1, y0 + cell - 1)], fill=(12, 12, 16))
        qd.rectangle([(0, 0), (box_sz - 1, box_sz - 1)], outline=(217, 138, 84), width=max(1, cell // 2))
        margin = max(18, int(out_w * 0.05))
        bottom_pad = chin + 10 if frame_style in ("Classic White Instax Card", "Obsidian Black Matte") else margin
        pos_map = {
            "Bottom-Right": (out_w - box_sz - margin, out_h - box_sz - bottom_pad),
            "Bottom-Left": (margin, out_h - box_sz - bottom_pad),
            "Top-Right": (out_w - box_sz - margin, margin),
            "Top-Left": (margin, margin),
        }
        img.paste(qr_im, pos_map.get(qr_pos, pos_map["Bottom-Right"]))

    return img


def encode_baseline_jpeg(img: Image.Image, max_bytes: Optional[int] = 60000, dcf_profile: Optional[str] = None) -> bytes:
    def pack_q(q: int) -> bytes:
        bio = io.BytesIO()
        img.save(bio, format="JPEG", quality=q, optimize=False, progressive=False, subsampling=0 if q >= 90 else 2)
        raw = bio.getvalue()
        if dcf_profile:
            make, model, w, h = instax_evo.DCF_PROFILES[dcf_profile]
            app1 = instax_evo.build_fujifilm_exif_app1(make, model, w, h)
            raw = raw[:2] + app1 + raw[2:]
        return raw

    if max_bytes is None or dcf_profile:
        return pack_q(94)

    best = pack_q(92)
    if len(best) <= max_bytes:
        return best
    lo, hi = 25, 90
    for _ in range(7):
        mid = (lo + hi) // 2
        cand = pack_q(mid)
        if len(cand) <= max_bytes:
            best = cand
            lo = mid + 1
        else:
            hi = mid - 1
    return best


# ---------------------------------------------------------------------------
# Dedicated Background Asyncio Loop for Non-Blocking BLE / TCP Operations
# ---------------------------------------------------------------------------
class AsyncHardwareWorker:
    def __init__(self):
        self.loop = asyncio.new_event_loop()
        self.client = instax_evo.EvoClient()
        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()

    def _run(self):
        asyncio.set_event_loop(self.loop)
        self.loop.run_forever()

    def submit(self, coro, on_done, on_error):
        def _callback(fut):
            try:
                res = fut.result()
                on_done(res)
            except Exception as exc:
                on_error(exc)

        fut = asyncio.run_coroutine_threadsafe(coro, self.loop)
        fut.add_done_callback(_callback)


# ---------------------------------------------------------------------------
# Main Tkinter Desktop Studio Application
# ---------------------------------------------------------------------------
class MiniEvoDesktopApp:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.root.title("Mini Evo Offline Studio — Instax Mini Evo & Mini Evo 2 (100% Offline)")
        self.root.geometry("1180x745")
        self.root.minsize(960, 650)

        # OS-adaptive theme (macOS Aqua crisp high-contrast light vs Windows/Linux obsidian & copper dark studio)
        self.is_aqua = sys.platform == "darwin"
        if self.is_aqua:
            self.bg_root = "#f2f1ef"
            self.bg_card = "#ffffff"
            self.bg_canvas = "#e3e1dc"
            self.fg_text = "#18181b"
            self.fg_muted = "#5c5c66"
            self.accent = "#b8652e"
            self.border = "#d4d1ca"
        else:
            self.bg_root = "#0f1014"
            self.bg_card = "#181a21"
            self.bg_canvas = "#12141a"
            self.fg_text = "#f4f1ec"
            self.fg_muted = "#9da2b0"
            self.accent = "#d98a54"
            self.border = "#282c37"

        self.root.configure(bg=self.bg_root)
        self._configure_ttk_styles()

        self.worker = AsyncHardwareWorker()
        self.worker.client.log = self.append_log
        self.is_connected = False
        self.photos: List[Image.Image] = [generate_demo_rangefinder_scene()]
        self.photo_label_text = "Calibration Test Card"
        self.rotate_deg = 0
        self.fit_letterbox = False
        self.pan_x = 0.0
        self.pan_y = 0.0
        self._drag_start: Optional[Tuple[int, int, float, float]] = None
        self._preview_photo_ref: Optional[ImageTk.PhotoImage] = None
        self._last_rendered: Optional[Image.Image] = None

        # Tk state variables
        self.var_transport = tk.StringVar(value="Bluetooth LE (Mini Evo / Evo 2)")
        self.var_target = tk.StringVar(value="INSTAX")
        self.var_pin = tk.StringVar(value="")
        self.var_status = tk.StringVar(value="Offline — Connect camera or choose Virtual Mini Evo 2 Simulator")
        self.var_battery = tk.StringVar(value="🔋 --%")
        self.var_film_txt = tk.StringVar(value="-- / 10 Film")

        self.var_collage = tk.StringVar(value=COLLAGE_LAYOUTS[0])
        self.var_gap = tk.IntVar(value=10)
        self.var_zoom = tk.DoubleVar(value=1.0)
        self.var_dry_run = tk.BooleanVar(value=False)
        self.var_post_print = tk.BooleanVar(value=False)

        self.var_lens = tk.StringVar(value=LENS_EFFECTS[0][0])
        self.var_film = tk.StringVar(value=FILM_EFFECTS[0][0])
        self.var_hw_mode = tk.StringVar(value="instax-Rich (0x00 Vibrant)")
        self.var_bright = tk.DoubleVar(value=1.0)
        self.var_contrast = tk.DoubleVar(value=1.0)
        self.var_sat = tk.DoubleVar(value=1.0)
        self.var_grain = tk.DoubleVar(value=0.0)

        self.var_frame = tk.StringVar(value=FRAME_STYLES[0])
        self.var_caption = tk.StringVar(value="")
        self.var_date = tk.StringVar(value=DATE_STYLES[0])
        self.var_qr = tk.StringVar(value="")
        self.var_qr_pos = tk.StringVar(value="Bottom-Right")

        self.var_dcf_profile = tk.StringVar(value="evo2_compat")
        self.var_dcf_num = tk.IntVar(value=1)
        self.var_dcf_zip = tk.BooleanVar(value=False)

        self._build_layout()
        self.refresh_preview()

    def _configure_ttk_styles(self):
        style = ttk.Style(self.root)
        if not self.is_aqua:
            try:
                style.theme_use("clam")
            except tk.TclError:
                pass
            style.configure(".", background=self.bg_card, foreground=self.fg_text)
            style.configure("TFrame", background=self.bg_card)
            style.configure("Root.TFrame", background=self.bg_root)
            style.configure("TLabel", background=self.bg_card, foreground=self.fg_text)
            style.configure("Muted.TLabel", background=self.bg_card, foreground=self.fg_muted)
            style.configure("TCheckbutton", background=self.bg_card, foreground=self.fg_text)
            style.configure("TNotebook", background=self.bg_card, borderwidth=0)
            style.configure("TNotebook.Tab", background="#222530", foreground=self.fg_text, padding=(10, 5))
            style.map("TNotebook.Tab", background=[("selected", self.accent)], foreground=[("selected", "#111216")])
            style.configure("Accent.TButton", background=self.accent, foreground="#121318", font=("TkDefaultFont", 10, "bold"))
            style.map("Accent.TButton", background=[("active", "#e59b68")])
            style.configure("TButton", background="#262a36", foreground=self.fg_text)
            style.map("TButton", background=[("active", "#323848")])
            style.configure("TCombobox", fieldbackground="#222530", background="#262a36", foreground=self.fg_text)
        else:
            style.configure("Muted.TLabel", foreground=self.fg_muted)
            style.configure("Accent.TButton", font=("TkDefaultFont", 11, "bold"))

    def _build_layout(self):
        # 1. Top Connection Toolbar
        topbar = tk.Frame(self.root, bg=self.bg_card, bd=1, relief="flat", highlightbackground=self.border, highlightthickness=1)
        topbar.pack(side="top", fill="x", padx=8, pady=(8, 4))

        tk.Label(
            topbar,
            text="📷 MINI EVO STUDIO",
            bg=self.bg_card,
            fg=self.accent,
            font=("TkDefaultFont", 11, "bold"),
        ).pack(side="left", padx=(10, 8), pady=7)

        cb_trans = ttk.Combobox(
            topbar,
            textvariable=self.var_transport,
            state="readonly",
            width=28,
            values=[
                "Bluetooth LE (Mini Evo / Evo 2)",
                "Mini Evo 2 Direct TCP (Host:Port)",
                "Virtual Mini Evo 2 Simulator",
                "Virtual Mini Evo (Gen 1) Simulator",
            ],
        )
        cb_trans.pack(side="left", padx=4, pady=7)
        cb_trans.bind("<<ComboboxSelected>>", self._on_transport_change)

        tk.Label(topbar, text="Target:", bg=self.bg_card, fg=self.fg_muted).pack(side="left", padx=(6, 2))
        self.cb_target = ttk.Combobox(topbar, textvariable=self.var_target, width=18)
        remembered_cams = self._load_evo_fleet()
        self.cb_target["values"] = [c["name"] for c in remembered_cams] if remembered_cams else ["INSTAX"]
        if remembered_cams:
            self.var_target.set(remembered_cams[0]["name"])
            if remembered_cams[0].get("pin"):
                self.var_pin.set(remembered_cams[0]["pin"])
        self.cb_target.bind("<<ComboboxSelected>>", self._on_evo_target_selected)
        self.cb_target.pack(side="left", padx=2)

        tk.Label(topbar, text="PIN:", bg=self.bg_card, fg=self.fg_muted).pack(side="left", padx=(6, 2))
        tk.Entry(topbar, textvariable=self.var_pin, width=7).pack(side="left", padx=2)

        self.btn_connect = ttk.Button(topbar, text="🔗 Connect", style="Accent.TButton", command=self.on_connect)
        self.btn_connect.pack(side="left", padx=(8, 3), pady=6)

        self.btn_disconnect = ttk.Button(topbar, text="✕ Disconnect", command=self.on_disconnect, state="disabled")
        self.btn_disconnect.pack(side="left", padx=3, pady=6)

        ttk.Button(topbar, text="📖 Evo Guide", command=self.open_guide_window).pack(side="left", padx=(6, 4), pady=6)

        # Right side of topbar: Honest 10-LED Film Counter & Battery
        telemetry = tk.Frame(topbar, bg=self.bg_card)
        telemetry.pack(side="right", padx=10)

        self.led_canvas = tk.Canvas(telemetry, width=116, height=16, bg=self.bg_card, highlightthickness=0)
        self.led_canvas.pack(side="left", padx=(0, 6))
        self._draw_film_leds(None)

        tk.Label(telemetry, textvariable=self.var_film_txt, bg=self.bg_card, fg=self.fg_text, font=("TkDefaultFont", 9, "bold")).pack(
            side="left", padx=(0, 8)
        )
        tk.Label(telemetry, textvariable=self.var_battery, bg=self.bg_card, fg=self.fg_muted, font=("TkDefaultFont", 9)).pack(side="left")

        # Status strip
        status_bar = tk.Frame(self.root, bg=self.bg_root)
        status_bar.pack(side="bottom", fill="x", padx=10, pady=(2, 6))
        tk.Label(status_bar, textvariable=self.var_status, bg=self.bg_root, fg=self.fg_muted, anchor="w").pack(side="left", fill="x", expand=True)
        self.progress = ttk.Progressbar(status_bar, orient="horizontal", mode="determinate", length=200)
        self.progress.pack(side="right", padx=4)

        # Main 3-column workspace — pack LEFT and RIGHT inspectors FIRST so center preview never squishes!
        workspace = tk.Frame(self.root, bg=self.bg_root)
        workspace.pack(side="top", fill="both", expand=True, padx=8, pady=4)

        left_col = tk.Frame(workspace, bg=self.bg_card, width=285, highlightbackground=self.border, highlightthickness=1)
        left_col.pack(side="left", fill="y", padx=(0, 6))
        left_col.pack_propagate(False)

        right_col = tk.Frame(workspace, bg=self.bg_card, width=340, highlightbackground=self.border, highlightthickness=1)
        right_col.pack(side="right", fill="y", padx=(6, 0))
        right_col.pack_propagate(False)

        center_col = tk.Frame(workspace, bg=self.bg_canvas, highlightbackground=self.border, highlightthickness=1)
        center_col.pack(side="left", fill="both", expand=True)

        self._build_left_column(left_col)
        self._build_center_column(center_col)
        self._build_right_column(right_col)

    def _build_left_column(self, parent: tk.Frame):
        pad = {"padx": 10, "pady": 4}
        tk.Label(parent, text="1. Photos & Collage Framing", bg=self.bg_card, fg=self.accent, font=("TkDefaultFont", 10, "bold")).pack(
            anchor="w", padx=10, pady=(10, 4)
        )

        row_pick = tk.Frame(parent, bg=self.bg_card)
        row_pick.pack(fill="x", **pad)
        ttk.Button(row_pick, text="📷 Pick Photo(s)", command=self.on_pick_photos).pack(side="left", fill="x", expand=True, padx=(0, 3))
        ttk.Button(row_pick, text="✨ Test Card", command=self.on_load_test_card).pack(side="left")

        self.lbl_photo_info = tk.Label(parent, text="1 photo • Calibration Test Card", bg=self.bg_card, fg=self.fg_muted, anchor="w")
        self.lbl_photo_info.pack(fill="x", padx=10, pady=(0, 4))

        tk.Label(parent, text="Collage Layout (1–9 Photos):", bg=self.bg_card, fg=self.fg_text, anchor="w").pack(fill="x", padx=10)
        cb_col = ttk.Combobox(parent, textvariable=self.var_collage, state="readonly", values=COLLAGE_LAYOUTS)
        cb_col.pack(fill="x", **pad)
        cb_col.bind("<<ComboboxSelected>>", lambda _e: self.refresh_preview())

        tk.Label(parent, text="Matte Gap & Zoom Scale:", bg=self.bg_card, fg=self.fg_text, anchor="w").pack(fill="x", padx=10)
        row_sl = tk.Frame(parent, bg=self.bg_card)
        row_sl.pack(fill="x", padx=10, pady=2)
        ttk.Scale(row_sl, from_=0, to=28, variable=self.var_gap, command=lambda _v: self.refresh_preview()).pack(
            side="left", fill="x", expand=True, padx=(0, 6)
        )
        ttk.Scale(row_sl, from_=0.5, to=2.5, variable=self.var_zoom, command=lambda _v: self.refresh_preview()).pack(
            side="left", fill="x", expand=True
        )

        row_fr = tk.Frame(parent, bg=self.bg_card)
        row_fr.pack(fill="x", **pad)
        ttk.Button(row_fr, text="↻ Rotate 90°", command=self.on_rotate).pack(side="left", fill="x", expand=True, padx=(0, 3))
        self.btn_fit = ttk.Button(row_fr, text="Mode: Fill", command=self.on_toggle_fit)
        self.btn_fit.pack(side="left", fill="x", expand=True)

        ttk.Separator(parent, orient="horizontal").pack(fill="x", padx=10, pady=8)

        tk.Label(parent, text="2. Print, Shutter & Full-Res SD", bg=self.bg_card, fg=self.accent, font=("TkDefaultFont", 10, "bold")).pack(
            anchor="w", padx=10, pady=(0, 4)
        )

        ttk.Checkbutton(parent, text="🧪 0-Film Dry Run (Test BLE Transfer)", variable=self.var_dry_run).pack(anchor="w", padx=10, pady=2)

        self.btn_print = ttk.Button(
            parent,
            text="🖨️ Pull Lever to Print (600×800)",
            style="Accent.TButton",
            command=self.on_print,
        )
        self.btn_print.pack(fill="x", padx=10, pady=(6, 4), ipady=4)

        row_sh = tk.Frame(parent, bg=self.bg_card)
        row_sh.pack(fill="x", **pad)
        ttk.Button(row_sh, text="📸 Remote Shutter", command=self.on_remote_shutter).pack(side="left", fill="x", expand=True, padx=(0, 4))
        ttk.Checkbutton(row_sh, text="Auto-Print", variable=self.var_post_print).pack(side="left")

        ttk.Button(parent, text="💾 Export Full-Res microSD DCF", command=self.on_export_dcf).pack(fill="x", **pad)
        ttk.Button(parent, text="⬇ Save 600×800 Print JPEG", command=self.on_save_jpeg).pack(fill="x", **pad)

    def _build_center_column(self, parent: tk.Frame):
        hdr = tk.Frame(parent, bg=self.bg_canvas)
        hdr.pack(side="top", fill="x", padx=12, pady=(8, 2))
        self.lbl_dial_badge = tk.Label(
            hdr,
            text="LENS 01 Normal  ×  FILM 01 Normal",
            bg=self.bg_canvas,
            fg=self.accent,
            font=("TkDefaultFont", 10, "bold"),
        )
        self.lbl_dial_badge.pack(side="left")
        tk.Label(hdr, text="Drag photo to pan • 3:4 Instax Mini (600×800)", bg=self.bg_canvas, fg=self.fg_muted).pack(side="right")

        self.preview_canvas = tk.Canvas(parent, bg=self.bg_canvas, highlightthickness=0, cursor="fleur")
        self.preview_canvas.pack(fill="both", expand=True, padx=10, pady=6)
        self.preview_canvas.bind("<Configure>", lambda _e: self.refresh_preview())
        self.preview_canvas.bind("<ButtonPress-1>", self._on_drag_start)
        self.preview_canvas.bind("<B1-Motion>", self._on_drag_move)

    def _build_right_column(self, parent: tk.Frame):
        nb = ttk.Notebook(parent)
        nb.pack(fill="both", expand=True, padx=6, pady=6)

        tab_dials = ttk.Frame(nb)
        tab_fx = ttk.Frame(nb)
        tab_sd = ttk.Frame(nb)
        nb.add(tab_dials, text="🎛️ 10×10 Dials")
        nb.add(tab_fx, text="✨ Frames & QR")
        nb.add(tab_sd, text="💾 SD & Logs")

        # --- Tab 1: 10x10 Evo Expression Dials ---
        p1 = {"padx": 10, "pady": 4}
        row_rand = tk.Frame(tab_dials, bg=self.bg_card)
        row_rand.pack(fill="x", padx=10, pady=(10, 4))
        ttk.Button(row_rand, text="🎲 Surprise Me (1/100)", command=self.on_randomize_dials).pack(side="left", fill="x", expand=True, padx=(0, 4))
        ttk.Button(row_rand, text="↺ Reset Neutral", command=self.on_reset_dials).pack(side="left")

        ttk.Label(tab_dials, text="🔭 Lens Dial (10 Optical Effects):").pack(anchor="w", padx=10, pady=(6, 2))
        cb_lens = ttk.Combobox(tab_dials, textvariable=self.var_lens, state="readonly", values=[x[0] for x in LENS_EFFECTS])
        cb_lens.pack(fill="x", **p1)
        cb_lens.bind("<<ComboboxSelected>>", lambda _e: self.refresh_preview())

        ttk.Label(tab_dials, text="🎞️ Film Dial (10 Film Emulsions):").pack(anchor="w", padx=10, pady=(6, 2))
        cb_film = ttk.Combobox(tab_dials, textvariable=self.var_film, state="readonly", values=[x[0] for x in FILM_EFFECTS])
        cb_film.pack(fill="x", **p1)
        cb_film.bind("<<ComboboxSelected>>", lambda _e: self.refresh_preview())

        ttk.Label(tab_dials, text="Hardware Print Color Profile:").pack(anchor="w", padx=10, pady=(6, 2))
        cb_hw = ttk.Combobox(
            tab_dials,
            textvariable=self.var_hw_mode,
            state="readonly",
            values=["instax-Rich (0x00 Vibrant)", "instax-Natural (0x08 3D-LUT)"],
        )
        cb_hw.pack(fill="x", **p1)
        cb_hw.bind("<<ComboboxSelected>>", lambda _e: self.refresh_preview())

        for label, var, lo, hi in [
            ("Brightness:", self.var_bright, 0.55, 1.45),
            ("Contrast:", self.var_contrast, 0.55, 1.45),
            ("Saturation:", self.var_sat, 0.0, 1.8),
            ("Silver Halide Grain:", self.var_grain, 0.0, 1.0),
        ]:
            ttk.Label(tab_dials, text=label).pack(anchor="w", padx=10, pady=(6, 0))
            ttk.Scale(tab_dials, from_=lo, to=hi, variable=var, command=lambda _v: self.refresh_preview()).pack(fill="x", padx=10, pady=2)

        # --- Tab 2: Frames, Caption, LED Date & Offline Scannable QR ---
        ttk.Label(tab_fx, text="🖼️ Decorative Film Frame:").pack(anchor="w", padx=10, pady=(10, 2))
        cb_fr = ttk.Combobox(tab_fx, textvariable=self.var_frame, state="readonly", values=FRAME_STYLES)
        cb_fr.pack(fill="x", **p1)
        cb_fr.bind("<<ComboboxSelected>>", lambda _e: self.refresh_preview())

        ttk.Label(tab_fx, text="🏷️ Bottom Caption / Banner Text:").pack(anchor="w", padx=10, pady=(8, 2))
        ent_cap = ttk.Entry(tab_fx, textvariable=self.var_caption)
        ent_cap.pack(fill="x", **p1)
        ent_cap.bind("<KeyRelease>", lambda _e: self.refresh_preview())

        ttk.Label(tab_fx, text="📅 Vintage LED Date Stamp ('YY MM DD):").pack(anchor="w", padx=10, pady=(8, 2))
        cb_dt = ttk.Combobox(tab_fx, textvariable=self.var_date, state="readonly", values=DATE_STYLES)
        cb_dt.pack(fill="x", **p1)
        cb_dt.bind("<<ComboboxSelected>>", lambda _e: self.refresh_preview())

        ttk.Label(tab_fx, text="📱 Offline Scannable QR Code (URL / Text):").pack(anchor="w", padx=10, pady=(8, 2))
        ent_qr = ttk.Entry(tab_fx, textvariable=self.var_qr)
        ent_qr.pack(fill="x", **p1)
        ent_qr.bind("<KeyRelease>", lambda _e: self.refresh_preview())

        ttk.Label(tab_fx, text="QR Badge Corner Position:").pack(anchor="w", padx=10, pady=(6, 2))
        cb_qp = ttk.Combobox(
            tab_fx,
            textvariable=self.var_qr_pos,
            state="readonly",
            values=["Bottom-Right", "Bottom-Left", "Top-Right", "Top-Left"],
        )
        cb_qp.pack(fill="x", **p1)
        cb_qp.bind("<<ComboboxSelected>>", lambda _e: self.refresh_preview())

        # --- Tab 3: Full-Res microSD DCF Settings & Protocol Console ---
        ttk.Label(tab_sd, text="💾 Full-Res 1600×600 DPI microSD DCF Profile:").pack(anchor="w", padx=10, pady=(10, 2))
        ttk.Combobox(
            tab_sd,
            textvariable=self.var_dcf_profile,
            state="readonly",
            values=["evo1", "evo2_compat", "evo2_13mp"],
        ).pack(fill="x", **p1)

        row_dn = tk.Frame(tab_sd, bg=self.bg_card)
        row_dn.pack(fill="x", **p1)
        ttk.Label(row_dn, text="DSCF Frame #:").pack(side="left")
        ttk.Spinbox(row_dn, from_=1, to=9999, textvariable=self.var_dcf_num, width=7).pack(side="left", padx=6)
        ttk.Checkbutton(row_dn, text="DCIM ZIP", variable=self.var_dcf_zip).pack(side="left")

        ttk.Label(tab_sd, text="🔬 Live Hardware & Protocol Console:").pack(anchor="w", padx=10, pady=(10, 2))
        self.txt_log = tk.Text(
            tab_sd,
            height=15,
            bg="#0b0c10" if not self.is_aqua else "#f7f6f4",
            fg="#a7f3d0" if not self.is_aqua else "#1f2937",
            font=("Courier", 9),
            wrap="word",
        )
        self.txt_log.pack(fill="both", expand=True, padx=10, pady=(2, 10))
        self.append_log("Mini Evo Offline Desktop Studio ready (100% offline).")

    # -----------------------------------------------------------------------
    # UI Helpers & Preview Rendering
    # -----------------------------------------------------------------------
    def append_log(self, msg: str):
        ts = datetime.datetime.now().strftime("%H:%M:%S")

        def _write():
            if hasattr(self, "txt_log"):
                self.txt_log.insert("end", f"[{ts}] {msg}\n")
                self.txt_log.see("end")

        self.root.after(0, _write)

    def _draw_film_leds(self, count: Optional[int]):
        self.led_canvas.delete("all")
        for i in range(10):
            x0 = 3 + i * 11
            lit = count is not None and i < count
            fill = "#22c55e" if lit else ("#d4d4d8" if self.is_aqua else "#2c303d")
            self.led_canvas.create_oval(x0, 3, x0 + 8, 11, fill=fill, outline="")

    def _current_lens_key(self) -> str:
        val = self.var_lens.get()
        for label, key in LENS_EFFECTS:
            if label == val:
                return key
        return "normal"

    def _current_film_key(self) -> str:
        val = self.var_film.get()
        for label, key in FILM_EFFECTS:
            if label == val:
                return key
        return "normal"

    def render_output_image(self, width: int = 600, height: int = 800) -> Image.Image:
        return apply_evo_pipeline(
            photos=self.photos,
            out_w=width,
            out_h=height,
            collage_layout=self.var_collage.get(),
            matte_gap=self.var_gap.get(),
            rotate_deg=self.rotate_deg,
            fit_letterbox=self.fit_letterbox,
            zoom=self.var_zoom.get(),
            pan_x=self.pan_x,
            pan_y=self.pan_y,
            lens_key=self._current_lens_key(),
            film_key=self._current_film_key(),
            natural_lut="0x08" in self.var_hw_mode.get(),
            brightness=self.var_bright.get(),
            contrast=self.var_contrast.get(),
            saturation=self.var_sat.get(),
            grain=self.var_grain.get(),
            frame_style=self.var_frame.get(),
            caption=self.var_caption.get(),
            date_style=self.var_date.get(),
            qr_text=self.var_qr.get(),
            qr_pos=self.var_qr_pos.get(),
        )

    def refresh_preview(self):
        self.lbl_dial_badge.configure(text=f"LENS {self.var_lens.get()}  ×  FILM {self.var_film.get()}")
        rendered = self.render_output_image(600, 800)
        self._last_rendered = rendered

        cw = max(180, self.preview_canvas.winfo_width() - 24)
        ch = max(240, self.preview_canvas.winfo_height() - 24)
        scale = min(cw / 600.0, ch / 800.0)
        dw, dh = max(90, int(600 * scale)), max(120, int(800 * scale))
        disp = rendered.resize((dw, dh), Image.Resampling.BILINEAR)

        self._preview_photo_ref = ImageTk.PhotoImage(disp)
        self.preview_canvas.delete("all")
        cx, cy = self.preview_canvas.winfo_width() // 2, self.preview_canvas.winfo_height() // 2
        self.preview_canvas.create_rectangle(
            cx - dw // 2 - 3,
            cy - dh // 2 - 3,
            cx + dw // 2 + 3,
            cy + dh // 2 + 3,
            outline=self.accent,
            width=1,
        )
        self.preview_canvas.create_image(cx, cy, image=self._preview_photo_ref, anchor="center")

    def _on_drag_start(self, event):
        self._drag_start = (event.x, event.y, self.pan_x, self.pan_y)

    def _on_drag_move(self, event):
        if not self._drag_start:
            return
        sx, sy, px0, py0 = self._drag_start
        cw = max(200, self.preview_canvas.winfo_width())
        ch = max(260, self.preview_canvas.winfo_height())
        self.pan_x = max(-1.5, min(1.5, px0 + (event.x - sx) / (cw * 0.35)))
        self.pan_y = max(-1.5, min(1.5, py0 + (event.y - sy) / (ch * 0.35)))
        self.refresh_preview()

    # -----------------------------------------------------------------------
    # User Actions
    # -----------------------------------------------------------------------
    def _evo_fleet_path(self) -> Path:
        return Path.home() / ".instax_evo_fleet.json"

    def _load_evo_fleet(self) -> List[dict]:
        try:
            p = self._evo_fleet_path()
            if p.is_file():
                data = json.loads(p.read_text(encoding="utf-8"))
                if isinstance(data, list):
                    return [x for x in data if isinstance(x, dict) and x.get("name")]
        except Exception:
            pass
        return []

    def _save_evo_fleet_entry(self, name: str, pin: str = "", model: str = ""):
        if not name:
            return
        fleet = self._load_evo_fleet()
        found = next((x for x in fleet if x.get("name") == name), None)
        if found is None:
            fleet.insert(0, {"name": name, "pin": pin, "model": model})
        else:
            if pin:
                found["pin"] = pin
            if model:
                found["model"] = model
        try:
            self._evo_fleet_path().write_text(json.dumps(fleet, indent=2), encoding="utf-8")
        except Exception:
            pass
        if hasattr(self, "cb_target"):
            self.cb_target["values"] = [c["name"] for c in fleet]

    def _on_evo_target_selected(self, _event=None):
        chosen = self.var_target.get().strip()
        for item in self._load_evo_fleet():
            if item.get("name") == chosen and item.get("pin"):
                self.var_pin.set(item["pin"])
                break

    def _on_transport_change(self, _event=None):
        mode = self.var_transport.get()
        if "TCP" in mode and self.var_target.get() == "INSTAX":
            self.var_target.set("192.168.0.1:8080")
        elif "Bluetooth" in mode and ":" in self.var_target.get():
            self.var_target.set("INSTAX")

    def on_pick_photos(self):
        paths = filedialog.askopenfilenames(
            parent=self.root,
            title="Select Photo(s) for Instax Mini Evo / Mini Evo 2",
            filetypes=IMAGE_FILETYPES,
        )
        if not paths:
            return
        loaded: List[Image.Image] = []
        for p in paths[:9]:
            try:
                im = ImageOps.exif_transpose(Image.open(p)).convert("RGB")
                loaded.append(im)
            except Exception as exc:
                messagebox.showerror("Image Load Error", f"Could not open {p}:\n{exc}")
        if loaded:
            self.photos = loaded
            self.pan_x = 0.0
            self.pan_y = 0.0
            first_name = Path(paths[0]).name
            self.lbl_photo_info.configure(
                text=f"{len(loaded)} photo(s) • {first_name}" if len(loaded) > 1 else f"1 photo • {first_name}"
            )
            if len(loaded) == 2 and self.var_collage.get().startswith("Single"):
                self.var_collage.set(COLLAGE_LAYOUTS[1])
            elif len(loaded) in (3, 4) and self.var_collage.get().startswith("Single"):
                self.var_collage.set(COLLAGE_LAYOUTS[4] if len(loaded) == 4 else COLLAGE_LAYOUTS[3])
            self.refresh_preview()

    def on_load_test_card(self):
        self.photos = [generate_demo_rangefinder_scene()]
        self.pan_x = 0.0
        self.pan_y = 0.0
        self.var_collage.set(COLLAGE_LAYOUTS[0])
        self.lbl_photo_info.configure(text="1 photo • Calibration Test Card")
        self.refresh_preview()

    def on_rotate(self):
        self.rotate_deg = (self.rotate_deg + 90) % 360
        self.refresh_preview()

    def on_toggle_fit(self):
        self.fit_letterbox = not self.fit_letterbox
        self.btn_fit.configure(text="Mode: Fit (Card)" if self.fit_letterbox else "Mode: Fill")
        self.refresh_preview()

    def on_randomize_dials(self):
        self.var_lens.set(random.choice(LENS_EFFECTS)[0])
        self.var_film.set(random.choice(FILM_EFFECTS)[0])
        self.refresh_preview()

    def on_reset_dials(self):
        self.var_lens.set(LENS_EFFECTS[0][0])
        self.var_film.set(FILM_EFFECTS[0][0])
        self.var_bright.set(1.0)
        self.var_contrast.set(1.0)
        self.var_sat.set(1.0)
        self.var_grain.set(0.0)
        self.var_frame.set(FRAME_STYLES[0])
        self.var_caption.set("")
        self.var_date.set(DATE_STYLES[0])
        self.var_qr.set("")
        self.pan_x = 0.0
        self.pan_y = 0.0
        self.var_zoom.set(1.0)
        self.refresh_preview()

    def on_connect(self):
        mode = self.var_transport.get()
        use_sim = "Simulator" in mode
        sim_model = "BO-19" if "Gen 1" in mode else "FI039"
        tcp_ep = self.var_target.get().strip() if "TCP" in mode else ""
        target = self.var_target.get().strip() or "INSTAX"
        pin = self.var_pin.get().strip()

        self.btn_connect.configure(state="disabled")
        self.var_status.set(f"Connecting via {mode}...")

        async def _do_connect():
            await self.worker.client.disconnect()
            await self.worker.client.connect(
                target=target,
                use_simulator=use_sim,
                sim_model=sim_model,
                tcp_endpoint=tcp_ep,
                pin=pin,
            )
            return await self.worker.client.get_status()

        def _ok(st: dict):
            def _ui():
                self.is_connected = True
                self.btn_connect.configure(state="normal")
                self.btn_disconnect.configure(state="normal")
                film = int(st.get("film_remaining", 0))
                bat = int(st.get("battery_percent", 0))
                self._draw_film_leds(film)
                self.var_film_txt.set(f"{film} / 10 Film")
                self.var_battery.set(f"🔋 {bat}%")
                self.var_status.set(f"Connected: {st['name']} ({st['model']} FW {st['firmware']})")
                if not use_sim:
                    self._save_evo_fleet_entry(st["name"], pin=pin, model=st.get("model", ""))
                self.append_log(f"Telemetry: {st}")

            self.root.after(0, _ui)

        def _err(exc: Exception):
            def _ui():
                self.is_connected = False
                self.btn_connect.configure(state="normal")
                self.var_status.set(f"Connection failed: {exc}")
                self.append_log(f"[ERROR] {exc}")
                messagebox.showwarning(
                    "Camera Connection Failed",
                    f"{exc}\n\nTip: Turn OFF phone Bluetooth, open MENU → BLUETOOTH SETTINGS → PAIRING REGISTRATION on your Mini Evo, or choose Virtual Mini Evo 2 Simulator to test.",
                )

            self.root.after(0, _ui)

        self.worker.submit(_do_connect(), _ok, _err)

    def on_disconnect(self):
        async def _do_disc():
            await self.worker.client.disconnect()

        def _done(_):
            def _ui():
                self.is_connected = False
                self.btn_disconnect.configure(state="disabled")
                self._draw_film_leds(None)
                self.var_film_txt.set("-- / 10 Film")
                self.var_battery.set("🔋 --%")
                self.var_status.set("Disconnected from camera.")
                self.append_log("Disconnected cleanly.")

            self.root.after(0, _ui)

        self.worker.submit(_do_disc(), _done, _done)

    def on_print(self):
        if not self.is_connected:
            messagebox.showinfo(
                "Not Connected",
                "Connect to your Mini Evo / Mini Evo 2 first (or select 'Virtual Mini Evo 2 Simulator' and click Connect).",
            )
            return

        rendered = self.render_output_image(600, 800)
        jpeg_bytes = encode_baseline_jpeg(rendered, max_bytes=60000)
        dry_run = self.var_dry_run.get()
        natural = "0x08" in self.var_hw_mode.get()

        self.btn_print.configure(state="disabled")
        self.progress["value"] = 25
        self.var_status.set(f"Streaming {len(jpeg_bytes):,} bytes ({'0-Film Dry Run' if dry_run else 'Physical Print'})...")

        async def _do_print():
            res = await self.worker.client.print_jpeg_bytes(jpeg_bytes, dry_run=dry_run, natural_lut=natural)
            st = await self.worker.client.get_status()
            return res, st

        def _ok(pair):
            res, st = pair

            def _ui():
                self.btn_print.configure(state="normal")
                self.progress["value"] = 100
                film = int(st.get("film_remaining", 0))
                self._draw_film_leds(film)
                self.var_film_txt.set(f"{film} / 10 Film")
                if dry_run:
                    msg = f"0-Film Dry Run verified ({res['chunks']} chunks × {res['chunk_size']} B, 0 film used)!"
                else:
                    msg = f"Print triggered! Developing film (~{res.get('estimated_seconds', 14)}s)."
                self.var_status.set(msg)
                self.append_log(msg)
                self.root.after(1800, lambda: self.progress.configure(value=0))

            self.root.after(0, _ui)

        def _err(exc: Exception):
            def _ui():
                self.btn_print.configure(state="normal")
                self.progress["value"] = 0
                self.var_status.set(f"Print error: {exc}")
                self.append_log(f"[PRINT ERROR] {exc}")
                messagebox.showerror("Print Failed", str(exc))

            self.root.after(0, _ui)

        self.worker.submit(_do_print(), _ok, _err)

    def on_remote_shutter(self):
        if not self.is_connected:
            messagebox.showinfo("Not Connected", "Connect to your Mini Evo camera (or Virtual Simulator) first.")
            return
        post_p = self.var_post_print.get()

        async def _do_shutter():
            res = await self.worker.client.trigger_shutter(flash_mode=0, post_print=post_p)
            st = await self.worker.client.get_status()
            return res, st

        def _ok(pair):
            res, st = pair

            def _ui():
                film = int(st.get("film_remaining", 0))
                self._draw_film_leds(film)
                self.var_film_txt.set(f"{film} / 10 Film")
                msg = f"Remote Shutter fired (seq #{res.get('capture_seq', 1)})" + (" + Post-View Print!" if post_p else "!")
                self.var_status.set(msg)
                self.append_log(msg)

            self.root.after(0, _ui)

        def _err(exc: Exception):
            self.root.after(0, lambda: messagebox.showerror("Shutter Error", str(exc)))

        self.worker.submit(_do_shutter(), _ok, _err)

    def on_export_dcf(self):
        profile = self.var_dcf_profile.get()
        _make, model, w, h = instax_evo.DCF_PROFILES[profile]
        num = max(1, min(9999, int(self.var_dcf_num.get())))
        dcf_name = f"DSCF{num:04d}.JPG"
        as_zip = self.var_dcf_zip.get()

        if as_zip:
            dest = filedialog.asksaveasfilename(
                parent=self.root,
                title="Export Mini Evo microSD DCIM Archive (.zip)",
                initialfile=f"MiniEvo-SDCard-DSCF{num:04d}.zip",
                defaultextension=".zip",
                filetypes=[("ZIP Archive", "*.zip")],
            )
        else:
            dest = filedialog.asksaveasfilename(
                parent=self.root,
                title=f"Export Full-Res DCF Image ({w}×{h} Baseline JPEG)",
                initialfile=dcf_name,
                defaultextension=".JPG",
                filetypes=[("DCF JPEG", "*.JPG *.jpg")],
            )
        if not dest:
            return

        hi_img = self.render_output_image(w, h)
        jpg_bytes = encode_baseline_jpeg(hi_img, max_bytes=None, dcf_profile=profile)

        if as_zip:
            with zipfile.ZipFile(dest, "w", compression=zipfile.ZIP_STORED) as zf:
                zf.writestr(f"DCIM/100_FUJI/{dcf_name}", jpg_bytes)
        else:
            Path(dest).write_bytes(jpg_bytes)

        self.var_dcf_num.set((num % 9999) + 1)
        msg = f"Exported {model} Full-Res DCF ({w}×{h} SOF0 + EXIF): {Path(dest).name}"
        self.var_status.set(msg)
        self.append_log(msg)
        messagebox.showinfo(
            "Full-Res microSD DCF Exported",
            f"Saved: {dest}\n\nTo print at native 1600×600 optical DPI (2× Bluetooth sharpness):\n"
            f"1. Copy {dcf_name} into DCIM/100_FUJI/ on a FAT32 microSD card.\n"
            f"2. Insert the card into your Mini Evo / Mini Evo 2.\n"
            f"3. Press Playback [▶] and pull the physical Print Lever!",
        )

    def on_save_jpeg(self):
        dest = filedialog.asksaveasfilename(
            parent=self.root,
            title="Save 600×800 Print JPEG",
            initialfile="MiniEvo-Print-600x800.jpg",
            defaultextension=".jpg",
            filetypes=[("JPEG Image", "*.jpg *.JPG")],
        )
        if not dest:
            return
        rendered = self.render_output_image(600, 800)
        jpg_bytes = encode_baseline_jpeg(rendered, max_bytes=60000)
        Path(dest).write_bytes(jpg_bytes)
        self.var_status.set(f"Saved 600×800 JPEG ({len(jpg_bytes):,} bytes): {Path(dest).name}")

    def open_guide_window(self):
        win = tk.Toplevel(self.root)
        win.title("📖 Mini Evo & Mini Evo 2 Offline Camera Guide")
        win.geometry("680x540")
        win.configure(bg=self.bg_card)

        txt = tk.Text(
            win,
            bg=self.bg_card,
            fg=self.fg_text,
            font=("TkDefaultFont", 10),
            wrap="word",
            padx=16,
            pady=14,
            relief="flat",
        )
        txt.pack(fill="both", expand=True)
        guide_body = """📖 FUJIFILM INSTAX MINI EVO & MINI EVO 2 — 100% OFFLINE CAMERA GUIDE

1️⃣ STEP 1 — PREPARE YOUR CAMERA BEFORE CONNECTING
• Turn OFF Bluetooth on your smartphone (or force-close the official Fujifilm Mini Evo app). Mini Evo cameras only advertise to ONE Bluetooth host at a time!
• Charge your camera above 20% battery and ensure the back film door is latched.
• On your Mini Evo / Mini Evo 2 LCD menu, press [MENU / OK] → [BLUETOOTH SETTINGS]:
  - Confirm BLUETOOTH is set to [ON].
  - First-time pairing with this computer: select [PAIRING REGISTRATION].
  - If the camera LCD shows a 4-digit PIN code, enter it in the 'PIN:' box in the top toolbar before clicking Connect.

2️⃣ DIRECT WIRELESS BLUETOOTH PRINTING (600 × 800 px)
• Select 'Bluetooth LE (Mini Evo / Evo 2)' in the top toolbar and click [🔗 Connect].
• Once connected, the 10 green Film LEDs and Battery % light up with live camera hardware telemetry.
• Pick 1–9 photos, spin the 10 Lens × 10 Film Dials (100 styles), add a frame, caption, LED date stamp, or scannable QR code.
• Optional: Check [🧪 0-Film Dry Run] to test the entire chunked BLE transfer end-to-end without ejecting film!
• Click [🖨️ Pull Lever to Print (600×800)] to print directly over Bluetooth (~14 seconds).

3️⃣ SECRET 2× SHARPNESS MODE — FULL-RES 1600×600 DPI microSD DCF EXPORT
• Over Bluetooth, Fujifilm's firmware locks all smartphone/desktop wireless transfers to 800×600 DPI.
• However, printing directly from the camera's microSD slot unlocks the exposure head's full 1600×600 optical resolution!
• Click [💾 Export Full-Res microSD DCF] to generate a strict Baseline DCT (SOF0) sRGB JPEG with authentic FUJIFILM EXIF tags (DSCF0001.JPG).
• Place DSCF0001.JPG inside DCIM/100_FUJI/ on a FAT32 microSD card (≤32 GB), insert into the camera, press Playback [▶], and pull the physical Print Lever!

4️⃣ REMOTE CAMERA SHUTTER (SID 0x8A)
• Mount your Mini Evo on a tripod, connect over Bluetooth, and click [📸 Remote Shutter] (check 'Auto-Print' to immediately develop the captured frame).

5️⃣ TROUBLESHOOTING
• SECURITY_CODE_ERROR (132): Put the camera into [MENU → BLUETOOTH SETTINGS → PAIRING REGISTRATION] and reconnect.
• Camera not found: Power-cycle the camera OFF → ON after disabling Bluetooth on your phone.
"""
        txt.insert("1.0", guide_body)
        txt.configure(state="disabled")
        ttk.Button(win, text="Close Guide", command=win.destroy).pack(pady=8)


def main():
    root = tk.Tk()
    MiniEvoDesktopApp(root)
    root.mainloop()


if __name__ == "__main__":
    main()
