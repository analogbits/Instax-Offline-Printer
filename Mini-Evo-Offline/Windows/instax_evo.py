#!/usr/bin/env python3
"""
Instax Mini Evo (BO-19) & Mini Evo 2 (FI039) — 100% Offline Command-Line Engine & Local Bridge

Capabilities:
  - Direct Bluetooth LE (GATT 70954782-2d83-473d-9e5f-81e1d02d5273) via Bleak
  - Mini Evo 2 Direct Wi-Fi TCP Socket transport (--tcp HOST:PORT)
  - Built-in Virtual Mini Evo / Mini Evo 2 Hardware Simulator (--simulator)
  - Pairing Registration handshake (BLE_CONNECT 0x01,0x03 with persistent client token & PIN)
  - Direct Print (600x800 baseline sRGB JPEG) with 10x10 Evo dial filters, captions, and 0-Film Dry Run (--dry-run)
  - Remote Shutter & Post-View Print (shutter command, SID 0x8A)
  - Full-Res 1600x600 Hardware Print microSD DCF Exporter (sd-export -> DSCFxxxx.JPG or DCIM/100_FUJI ZIP)
  - Local Wi-Fi Web/Safari Bridge (--serve on port 8766) hosting www/ over home LAN
"""

import argparse
import asyncio
import datetime
import io
import json
import os
import socket
import struct
import sys
import time
import zipfile
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Callable, Dict, List, Optional, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
ROOT_DIR = SCRIPT_DIR.parent
WWW_DIR = ROOT_DIR / "www"
sys.path.insert(0, str(SCRIPT_DIR))

from evo_simulator import VirtualMiniEvoDevice, compute_checksum  # noqa: E402

SERVICE_UUID = "70954782-2d83-473d-9e5f-81e1d02d5273"
WRITE_CHAR_UUID = "70954783-2d83-473d-9e5f-81e1d02d5273"
NOTIFY_CHAR_UUID = "70954784-2d83-473d-9e5f-81e1d02d5273"

SID_VERSION_INFO = (0x00, 0x00)
SID_DEVICE_INFO = (0x00, 0x01)
SID_SUPPORT_INFO = (0x00, 0x02)
SID_BLE_CONNECT = (0x01, 0x03)
SID_PRINT_START = (0x10, 0x00)
SID_PRINT_DATA = (0x10, 0x01)
SID_PRINT_END = (0x10, 0x02)
SID_PRINT_CANCEL = (0x10, 0x03)
SID_PRINT_EXEC = (0x10, 0x80)
SID_LED_PATTERN = (0x30, 0x01)
SID_LIVE_VIEW_START = (0x8A, 0x00)
SID_LIVE_VIEW_STOP = (0x8A, 0x02)
SID_REMOTE_SHUTTER = (0x8A, 0x10)
SID_POST_VIEW_PRINT = (0x8A, 0x30)

RESULT_NAMES = {
    0: "OK",
    1: "PRINTER_BUSY",
    2: "CAMERA_BUSY",
    127: "PENDING",
    128: "SID_NOT_SUPPORTED",
    129: "PARAMETER_ERROR",
    130: "SEQUENCE_ERROR",
    131: "OTHER_USED_ERROR",
    132: "SECURITY_CODE_ERROR (Camera rejected pairing PIN/token; enter PAIRING REGISTRATION on camera)",
    133: "TIME_OUT_ERROR",
    144: "LOW_POWER_ERROR",
    176: "CAMERA_COVER_OPEN",
    177: "CAMERA_NO_FILM",
    178: "CAMERA_NO_PAPER",
    179: "CAMERA_IMAGE_ERROR",
    194: "NOW_PRINTING",
}

DCF_PROFILES = {
    "evo1": ("FUJIFILM", "INSTAX mini Evo", 1920, 2560),
    "evo2_compat": ("FUJIFILM", "INSTAX mini Evo 2", 1920, 2560),
    "evo2_13mp": ("FUJIFILM", "INSTAX mini Evo 2", 3072, 4096),
}


def encode_packet(sid: Tuple[int, int], payload: bytes = b"") -> bytes:
    total_len = 7 + len(payload)
    body = struct.pack(">2sHBB", b"Ab", total_len, sid[0] & 0xFF, sid[1] & 0xFF) + payload
    return body + bytes([compute_checksum(body)])


def decode_packet(raw: bytes) -> dict:
    if len(raw) < 8 or raw[:2] != b"aB":
        raise ValueError(f"Invalid response header: {raw[:4].hex()}")
    declared = (raw[2] << 8) | raw[3]
    if len(raw) < declared:
        raise ValueError(f"Incomplete response ({len(raw)}/{declared} bytes)")
    frame = raw[:declared]
    expected = compute_checksum(frame[:-1])
    if expected != frame[-1]:
        raise ValueError(f"Checksum mismatch (got 0x{frame[-1]:02X}, expected 0x{expected:02X})")
    fn, op, res_code = frame[4], frame[5], frame[6]
    return {
        "sid": (fn, op),
        "result_code": res_code,
        "result_name": RESULT_NAMES.get(res_code, f"CODE_{res_code}"),
        "ok": res_code == 0,
        "payload": frame[7:-1],
        "raw": frame,
    }


def build_ble_connect_payload(pin: str = "", token_hex: str = "45564F31") -> bytes:
    token = bytes.fromhex(token_hex)[:4].ljust(4, b"\x00")
    pin_num = int(pin) if pin.strip().isdigit() else 0
    return token + struct.pack(">I", pin_num)


def build_fujifilm_exif_app1(make: str, model: str, width: int, height: int) -> bytes:
    make_b = make.encode("ascii") + b"\x00"
    model_b = model.encode("ascii") + b"\x00"
    soft_b = b"MiniEvoOffline 1.0\x00"
    dt_b = datetime.datetime.now().strftime("%Y:%m:%d %H:%M:%S").encode("ascii") + b"\x00"

    ifd0_count = 6
    ifd0_off = 8
    cursor = ifd0_off + 2 + ifd0_count * 12 + 4

    def alloc(b: bytes) -> int:
        nonlocal cursor
        pos = cursor
        cursor += len(b) + (len(b) % 2)
        return pos

    make_off = alloc(make_b)
    model_off = alloc(model_b)
    soft_off = alloc(soft_b)
    dt_off = alloc(dt_b)
    exif_off = cursor
    exif_count = 4
    total_len = exif_off + 2 + exif_count * 12 + 4

    buf = bytearray(total_len)
    struct.pack_into(">2sHI", buf, 0, b"MM", 0x002A, ifd0_off)

    p = ifd0_off
    struct.pack_into(">H", buf, p, ifd0_count)
    p += 2

    def put_entry(tag: int, typ: int, cnt: int, val: int, short_inline: bool = False):
        nonlocal p
        if short_inline:
            struct.pack_into(">HHII", buf, p, tag, typ, cnt, (val << 16))
        else:
            struct.pack_into(">HHII", buf, p, tag, typ, cnt, val)
        p += 12

    put_entry(0x010F, 2, len(make_b), make_off)
    put_entry(0x0110, 2, len(model_b), model_off)
    put_entry(0x0112, 3, 1, 1, short_inline=True)
    put_entry(0x0131, 2, len(soft_b), soft_off)
    put_entry(0x0132, 2, len(dt_b), dt_off)
    put_entry(0x8769, 4, 1, exif_off)
    struct.pack_into(">I", buf, p, 0)

    buf[make_off : make_off + len(make_b)] = make_b
    buf[model_off : model_off + len(model_b)] = model_b
    buf[soft_off : soft_off + len(soft_b)] = soft_b
    buf[dt_off : dt_off + len(dt_b)] = dt_b

    p = exif_off
    struct.pack_into(">H", buf, p, exif_count)
    p += 2
    put_entry(0x9003, 2, len(dt_b), dt_off)
    put_entry(0xA001, 3, 1, 1, short_inline=True)  # sRGB
    put_entry(0xA002, 4, 1, width)
    put_entry(0xA003, 4, 1, height)
    struct.pack_into(">I", buf, p, 0)

    seg_body = b"Exif\x00\x00" + bytes(buf)
    return b"\xff\xe1" + struct.pack(">H", len(seg_body) + 2) + seg_body


def prepare_image_jpeg(
    image_path: str,
    width: int = 600,
    height: int = 800,
    max_bytes: int = 60000,
    film_effect: str = "normal",
    caption: str = "",
    inject_dcf_profile: Optional[str] = None,
) -> bytes:
    from PIL import Image, ImageDraw, ImageEnhance, ImageOps

    img = Image.open(image_path)
    img = ImageOps.exif_transpose(img).convert("RGB")
    img = ImageOps.fit(img, (width, height), method=Image.Resampling.LANCZOS)

    if film_effect == "vivid":
        img = ImageEnhance.Color(img).enhance(1.35)
        img = ImageEnhance.Contrast(img).enhance(1.12)
    elif film_effect == "pale":
        img = ImageEnhance.Color(img).enhance(0.75)
        img = ImageEnhance.Brightness(img).enhance(1.12)
    elif film_effect == "mono":
        img = ImageOps.grayscale(img).convert("RGB")
        img = ImageEnhance.Contrast(img).enhance(1.18)
    elif film_effect == "sepia":
        gray = ImageOps.grayscale(img)
        img = ImageOps.colorize(gray, "#24180e", "#f7e4c6").convert("RGB")

    if caption:
        draw = ImageDraw.Draw(img)
        bar_h = max(36, height // 18)
        draw.rectangle([(0, height - bar_h), (width, height)], fill=(18, 20, 25))
        draw.text((width // 2, height - bar_h // 2), caption, fill=(245, 240, 232), anchor="mm")

    def encode_at_q(q: int) -> bytes:
        bio = io.BytesIO()
        # progressive=False enforces strict Baseline DCT (SOF0 0xFFC0) required by Fujifilm ASIC & microSD DCF!
        img.save(bio, format="JPEG", quality=q, optimize=False, progressive=False, subsampling=0 if q >= 90 else 2)
        raw = bio.getvalue()
        if inject_dcf_profile:
            make, model, w, h = DCF_PROFILES[inject_dcf_profile]
            app1 = build_fujifilm_exif_app1(make, model, w, h)
            raw = raw[:2] + app1 + raw[2:]
        return raw

    if inject_dcf_profile:
        return encode_at_q(94)

    best = encode_at_q(92)
    if len(best) <= max_bytes:
        return best
    lo, hi = 25, 90
    for _ in range(7):
        mid = (lo + hi) // 2
        cand = encode_at_q(mid)
        if len(cand) <= max_bytes:
            best = cand
            lo = mid + 1
        else:
            hi = mid - 1
    return best


def export_dcf_sdcard(
    image_path: str,
    out_dir: str = ".",
    profile_key: str = "evo1",
    frame_number: int = 1,
    as_zip: bool = False,
    film_effect: str = "normal",
    caption: str = "",
) -> Path:
    if profile_key not in DCF_PROFILES:
        raise ValueError(f"Unknown DCF profile '{profile_key}'. Choose from: {', '.join(DCF_PROFILES)}")
    _, _, w, h = DCF_PROFILES[profile_key]
    dcf_name = f"DSCF{max(1, min(9999, frame_number)):04d}.JPG"
    jpeg_bytes = prepare_image_jpeg(
        image_path,
        width=w,
        height=h,
        film_effect=film_effect,
        caption=caption,
        inject_dcf_profile=profile_key,
    )
    out_base = Path(out_dir)
    out_base.mkdir(parents=True, exist_ok=True)

    if as_zip:
        zip_path = out_base / f"MiniEvo-SDCard-{dcf_name[:-4]}.zip"
        with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_STORED) as zf:
            zf.writestr(f"DCIM/100_FUJI/{dcf_name}", jpeg_bytes)
        return zip_path

    jpg_path = out_base / dcf_name
    jpg_path.write_bytes(jpeg_bytes)
    return jpg_path


class EvoClient:
    """Unified Sync/Async Transport Client supporting Bleak BLE, Direct TCP Socket, and Virtual Evo Simulator."""

    def __init__(self, log_fn: Optional[Callable[[str], None]] = None):
        self.log = log_fn or print
        self.sim: Optional[VirtualMiniEvoDevice] = None
        self.tcp_sock: Optional[socket.socket] = None
        self.ble_client = None
        self._rx_buf = bytearray()
        self._rx_event: Optional[asyncio.Event] = None
        self.connected_name = ""

    async def connect(
        self,
        target: str = "INSTAX",
        use_simulator: bool = False,
        sim_model: str = "FI039",
        sim_expected_pin: str = "",
        tcp_endpoint: str = "",
        pin: str = "",
        token_hex: str = "45564F31",
        send_ble_connect: bool = True,
    ):
        if use_simulator:
            self.sim = VirtualMiniEvoDevice(model=sim_model, expected_pin=sim_expected_pin)
            self.connected_name = self.sim.ble_name
            self.log(f"[SIM] Connected to Virtual {sim_model} ({self.connected_name})")
        elif tcp_endpoint:
            host, port_s = tcp_endpoint.rsplit(":", 1)
            sock = socket.create_connection((host, int(port_s)), timeout=6.0)
            sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            self.tcp_sock = sock
            self.connected_name = f"TCP-{tcp_endpoint}"
            self.log(f"[TCP] Connected to {tcp_endpoint}")
        else:
            from bleak import BleakClient, BleakScanner

            self.log(f"[BLE] Scanning for Instax Mini Evo / Evo 2 matching '{target}'...")
            devices = await BleakScanner.discover(timeout=5.0)
            matched = None
            for d in devices:
                name = d.name or ""
                if target.upper() in name.upper() or name.upper().startswith("INSTAX"):
                    matched = d
                    break
            if not matched:
                raise ConnectionError(
                    f"No Mini Evo camera found matching '{target}'. Ensure PAIRING REGISTRATION or Bluetooth is ON and phone Bluetooth is OFF."
                )
            self.connected_name = matched.name or matched.address
            self.ble_client = BleakClient(matched)
            await self.ble_client.connect()
            backend = getattr(self.ble_client, "_backend", None)
            if hasattr(backend, "_acquire_mtu"):
                try:
                    await backend._acquire_mtu()
                except Exception:
                    pass
            self._rx_event = asyncio.Event()
            await self.ble_client.start_notify(NOTIFY_CHAR_UUID, self._on_ble_notify)
            await asyncio.sleep(0.25)

        if send_ble_connect:
            auth_payload = build_ble_connect_payload(pin=pin, token_hex=token_hex)
            res = await self.send_command(SID_BLE_CONNECT, auth_payload)
            if res["result_code"] == 132:
                await self.disconnect()
                raise PermissionError(res["result_name"])
            if res["ok"]:
                self.log("[AUTH] Camera session authenticated (BLE_CONNECT OK).")

    def _on_ble_notify(self, _sender, data: bytearray):
        self._rx_buf.extend(data)
        if self._rx_event:
            self._rx_event.set()

    async def send_raw_packet(self, pkt: bytes, timeout: float = 5.0) -> bytes:
        if self.sim is not None:
            return self.sim.handle_packet(pkt)

        if self.tcp_sock is not None:
            self.tcp_sock.settimeout(timeout)
            self.tcp_sock.sendall(pkt)
            buf = bytearray()
            while True:
                chunk = self.tcp_sock.recv(4096)
                if not chunk:
                    raise ConnectionError("TCP socket closed by camera")
                buf.extend(chunk)
                if len(buf) >= 4 and buf[:2] == b"aB":
                    need = (buf[2] << 8) | buf[3]
                    if len(buf) >= need:
                        return bytes(buf[:need])

        if self.ble_client is not None:
            self._rx_buf.clear()
            if self._rx_event:
                self._rx_event.clear()
            mtu_slice = 182
            for off in range(0, len(pkt), mtu_slice):
                await self.ble_client.write_gatt_char(WRITE_CHAR_UUID, pkt[off : off + mtu_slice], response=False)
                if len(pkt) > mtu_slice:
                    await asyncio.sleep(0.01)

            deadline = time.monotonic() + timeout
            while time.monotonic() < deadline:
                if len(self._rx_buf) >= 4 and self._rx_buf[:2] == b"aB":
                    need = (self._rx_buf[2] << 8) | self._rx_buf[3]
                    if len(self._rx_buf) >= need:
                        out = bytes(self._rx_buf[:need])
                        del self._rx_buf[:need]
                        return out
                if self._rx_event:
                    try:
                        await asyncio.wait_for(self._rx_event.wait(), timeout=0.25)
                        self._rx_event.clear()
                    except asyncio.TimeoutError:
                        pass
            raise TimeoutError("Timed out waiting for BLE GATT notification")

        raise RuntimeError("Client is not connected")

    async def send_command(self, sid: Tuple[int, int], payload: bytes = b"", timeout: float = 5.0) -> dict:
        pkt = encode_packet(sid, payload)
        reply_raw = await self.send_raw_packet(pkt, timeout=timeout)
        return decode_packet(reply_raw)

    async def get_status(self) -> dict:
        ver = await self.send_command(SID_VERSION_INFO)
        mod = await self.send_command(SID_DEVICE_INFO, b"\x01")
        fw = await self.send_command(SID_DEVICE_INFO, b"\x04")
        img = await self.send_command(SID_SUPPORT_INFO, b"\x00")
        bat = await self.send_command(SID_SUPPORT_INFO, b"\x01")
        st = await self.send_command(SID_SUPPORT_INFO, b"\x02")

        def parse_str(p: bytes) -> str:
            if len(p) >= 3 and p[1] == len(p) - 2:
                return p[2:].decode("ascii", errors="ignore").strip("\x00")
            return p[1:].decode("ascii", errors="ignore").strip("\x00")

        width, height, _, pic_opt, max_bytes = struct.unpack(">HHBBI", img["payload"][:10])
        film_byte = st["payload"][0]
        return {
            "name": self.connected_name,
            "model": parse_str(mod["payload"]),
            "firmware": parse_str(fw["payload"]),
            "width": width,
            "height": height,
            "max_bytes": max_bytes,
            "supports_3d_lut": bool(pic_opt & 0x08),
            "can_live_view": bool(ver["payload"][0] & 0x02) if ver["payload"] else False,
            "battery_percent": bat["payload"][1] if len(bat["payload"]) > 1 else 0,
            "film_remaining": film_byte & 0x0F,
        }

    async def print_jpeg_bytes(self, jpeg_bytes: bytes, dry_run: bool = False, natural_lut: bool = False) -> dict:
        print_opt = 0x08 if natural_lut else 0x00
        start_payload = struct.pack(">BBBBI", 0x02, print_opt, 0, 0, len(jpeg_bytes))
        start_res = await self.send_command(SID_PRINT_START, start_payload)
        if not start_res["ok"]:
            raise RuntimeError(f"UPLOAD_START failed: {start_res['result_name']}")

        chunk_size = struct.unpack(">I", start_res["payload"][:4])[0] if len(start_res["payload"]) >= 4 else 900
        total_chunks = (len(jpeg_bytes) + chunk_size - 1) // chunk_size

        for idx in range(total_chunks):
            piece = jpeg_bytes[idx * chunk_size : (idx + 1) * chunk_size].ljust(chunk_size, b"\x00")
            ack = await self.send_command(SID_PRINT_DATA, struct.pack(">I", idx) + piece)
            if not ack["ok"]:
                await self.send_command(SID_PRINT_CANCEL)
                raise RuntimeError(f"Chunk {idx} rejected: {ack['result_name']}")

        if dry_run:
            cancel_res = await self.send_command(SID_PRINT_CANCEL)
            return {"outcome": "dry_run_ok", "chunks": total_chunks, "chunk_size": chunk_size, "ok": cancel_res["ok"]}

        end_res = await self.send_command(SID_PRINT_END)
        if not end_res["ok"]:
            raise RuntimeError(f"UPLOAD_END failed: {end_res['result_name']}")

        await self.send_command(SID_SUPPORT_INFO, b"\x02")
        if self.sim is None:
            await asyncio.sleep(0.4)

        exec_res = await self.send_command(SID_PRINT_EXEC)
        if not exec_res["ok"]:
            raise RuntimeError(f"PRINT_EXECUTE failed: {exec_res['result_name']}")
        est = exec_res["payload"][0] if exec_res["payload"] else 14
        return {"outcome": "printed", "chunks": total_chunks, "estimated_seconds": est}

    async def trigger_shutter(self, flash_mode: int = 0, post_print: bool = False) -> dict:
        res = await self.send_command(SID_REMOTE_SHUTTER, bytes([flash_mode & 0xFF]))
        if not res["ok"]:
            raise RuntimeError(f"REMOTE_SHUTTER failed: {res['result_name']}")
        out = {"shutter_ok": True, "capture_seq": res["payload"][0] if res["payload"] else 1}
        if post_print:
            pr = await self.send_command(SID_POST_VIEW_PRINT)
            if not pr["ok"]:
                raise RuntimeError(f"POST_VIEW_PRINT failed: {pr['result_name']}")
            out["post_printed"] = True
        return out

    async def disconnect(self):
        if self.tcp_sock:
            try:
                self.tcp_sock.close()
            except OSError:
                pass
            self.tcp_sock = None
        if self.ble_client:
            try:
                await self.ble_client.stop_notify(NOTIFY_CHAR_UUID)
            except Exception:
                pass
            try:
                await self.ble_client.disconnect()
            except Exception:
                pass
            self.ble_client = None
        self.sim = None


def run_bridge_server(port: int = 8766, use_simulator: bool = False):
    loop = asyncio.new_event_loop()
    client = EvoClient()

    class BridgeHandler(SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(WWW_DIR), **kwargs)

        def end_headers(self):
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            super().end_headers()

        def do_OPTIONS(self):
            self.send_response(204)
            self.end_headers()

        def _json(self, code: int, data: dict):
            raw = json.dumps(data).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self):
            if self.path.startswith("/api/bridge-ping"):
                self._json(
                    200,
                    {
                        "ok": True,
                        "bridge": "mini-evo-wifi-bridge",
                        "hostname": socket.gethostname(),
                        "platform": sys.platform,
                        "lan_url": f"http://{lan_ip}:{port}",
                    },
                )
                return
            super().do_GET()

        def do_POST(self):
            length = int(self.headers.get("Content-Length", "0"))
            body = json.loads(self.rfile.read(length).decode("utf-8") or "{}") if length else {}
            try:
                if self.path == "/api/connect":
                    loop.run_until_complete(
                        client.connect(
                            target=body.get("target", "INSTAX"),
                            use_simulator=use_simulator,
                            send_ble_connect=False,
                        )
                    )
                    self._json(200, {"name": client.connected_name, "address": "local-bridge", "mtu": 247})
                elif self.path == "/api/packet":
                    pkt = bytes.fromhex(body["hex"])
                    reply = loop.run_until_complete(client.send_raw_packet(pkt))
                    self._json(200, {"replyHex": reply.hex()})
                elif self.path == "/api/disconnect":
                    loop.run_until_complete(client.disconnect())
                    self._json(200, {"disconnected": True})
                else:
                    self._json(404, {"error": "Unknown endpoint"})
            except Exception as exc:
                self._json(500, {"error": str(exc)})

    lan_ip = "127.0.0.1"
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        lan_ip = s.getsockname()[0]
        s.close()
    except Exception:
        pass

    httpd = ThreadingHTTPServer(("0.0.0.0", port), BridgeHandler)
    lan_url = f"http://{lan_ip}:{port}"
    print(f"📸 Mini Evo Offline Studio & Local iPhone Safari Wi-Fi Bridge running at:")
    print(f"   Local:   http://127.0.0.1:{port}")
    print(f"   iPhone:  {lan_url}  (Auto-detected in regular iPhone / iPad Safari!)")
    try:
        import qrcode  # type: ignore

        qr = qrcode.QRCode(border=1)
        qr.add_data(lan_url)
        qr.make(fit=True)
        print("\n📱 Scan with your iPhone Camera to open in regular Safari:")
        qr.print_ascii(invert=True)
    except Exception:
        pass
    httpd.serve_forever()


def build_arg_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="Instax Mini Evo & Mini Evo 2 Offline CLI & Bridge")
    p.add_argument("--simulator", action="store_true", help="Run against built-in Virtual Mini Evo 2 ASIC")
    p.add_argument("--sim-model", default="FI039", choices=["BO-19", "FI039"], help="Simulated camera model")
    p.add_argument("--tcp", default="", help="Connect over direct TCP socket (e.g. 192.168.0.251:8080)")
    p.add_argument("--target", default="INSTAX", help="BLE device name prefix or address")
    p.add_argument("--pin", default="", help="Camera PAIRING REGISTRATION PIN")
    p.add_argument("--serve", action="store_true", help="Start Local Wi-Fi HTTP Bridge hosting www/")
    p.add_argument("--port", type=int, default=8766, help="HTTP Bridge port (default: 8766)")

    sub = p.add_subparsers(dest="cmd")

    sub.add_parser("status", help="Query Mini Evo model, firmware, battery, and film count")

    pr = sub.add_parser("print", help="Direct-print an image to Mini Evo / Mini Evo 2")
    pr.add_argument("image", help="Input image path")
    pr.add_argument("--dry-run", action="store_true", help="Stream 100%% of packets & cancel with 0 film used")
    pr.add_argument("--natural", action="store_true", help="Use instax-Natural (3D-LUT 0x08) instead of instax-Rich")
    pr.add_argument("--film", default="normal", choices=["normal", "vivid", "pale", "mono", "sepia"])
    pr.add_argument("--caption", default="", help="Optional bottom caption text")

    sh = sub.add_parser("shutter", help="Trigger Remote Shutter (0x8A,0x10) on Mini Evo / Mini Evo 2")
    sh.add_argument("--flash", type=int, default=0, choices=[0, 1, 2])
    sh.add_argument("--post-print", action="store_true", help="Immediately print captured shot")

    sd = sub.add_parser("sd-export", help="Export Full-Res (1600x600 hardware print) microSD DCF DSCFxxxx.JPG or ZIP")
    sd.add_argument("image", help="Input image path")
    sd.add_argument("--profile", default="evo1", choices=list(DCF_PROFILES.keys()))
    sd.add_argument("--number", type=int, default=1, help="DCF frame number (1..9999)")
    sd.add_argument("--out", default=".", help="Output directory")
    sd.add_argument("--zip", action="store_true", help="Bundle inside DCIM/100_FUJI/DSCFxxxx.JPG ZIP archive")
    sd.add_argument("--film", default="normal", choices=["normal", "vivid", "pale", "mono", "sepia"])
    sd.add_argument("--caption", default="")

    return p


async def async_main(args) -> int:
    if args.cmd == "sd-export":
        out = export_dcf_sdcard(
            args.image,
            out_dir=args.out,
            profile_key=args.profile,
            frame_number=args.number,
            as_zip=args.zip,
            film_effect=args.film,
            caption=args.caption,
        )
        print(f"[DCF] Exported Full-Res microSD artifact: {out}")
        return 0

    if not args.cmd:
        print("Specify a command (status, print, shutter, sd-export) or --serve. Use --help for details.")
        return 1

    client = EvoClient()
    await client.connect(
        target=args.target,
        use_simulator=args.simulator,
        sim_model=args.sim_model,
        tcp_endpoint=args.tcp,
        pin=args.pin,
    )
    try:
        if args.cmd == "status":
            st = await client.get_status()
            print(json.dumps(st, indent=2))
        elif args.cmd == "print":
            st = await client.get_status()
            jpg = prepare_image_jpeg(
                args.image,
                width=st["width"],
                height=st["height"],
                max_bytes=min(st["max_bytes"], 65000),
                film_effect=args.film,
                caption=args.caption,
            )
            res = await client.print_jpeg_bytes(jpg, dry_run=args.dry_run, natural_lut=args.natural)
            print(json.dumps(res, indent=2))
        elif args.cmd == "shutter":
            res = await client.trigger_shutter(flash_mode=args.flash, post_print=args.post_print)
            print(json.dumps(res, indent=2))
    finally:
        await client.disconnect()
    return 0


def main() -> int:
    parser = build_arg_parser()
    args = parser.parse_args()
    if args.serve:
        run_bridge_server(port=args.port, use_simulator=args.simulator)
        return 0
    return asyncio.run(async_main(args))


if __name__ == "__main__":
    sys.exit(main())
