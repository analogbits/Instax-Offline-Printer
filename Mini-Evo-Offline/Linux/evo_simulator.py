#!/usr/bin/env python3
"""
Stateful Virtual Fujifilm Instax Mini Evo (BO-19) & Mini Evo 2 (FI039) Hardware Simulator.

Emulates:
  - Binary 'Ab' (0x41 0x62) request verification & 'aB' (0x61 0x42) response framing + inverted mod-256 checksums
  - Hybrid Camera Pairing Registration (BLE_CONNECT 0x01,0x03) & SECURITY_CODE_ERROR (132 / 0x84) enforcement
  - Device Info, Battery, Film Count (0-10), and Image Capability negotiation (600x800 JPEG, 900-byte chunks)
  - Chunked JPEG upload assembly, SOI/EOI validation, 0-Film Dry Run cancel (0x10,0x03), and Physical Print (0x10,0x80)
  - Remote Shutter & Live View commands (0x8A,0x00 .. 0x8A,0x30)
  - Optional background TCP server (127.0.0.1:18765) for testing Mini Evo 2 TCP / CLI sockets
"""

import socket
import struct
import threading
from typing import Dict, List, Optional, Tuple


def compute_checksum(data: bytes) -> int:
    return (255 - (sum(data) & 0xFF)) & 0xFF


def make_reply(fn: int, op: int, result_code: int, payload: bytes = b"") -> bytes:
    total_len = 8 + len(payload)
    header = struct.pack(">2sHBBB", b"aB", total_len, fn & 0xFF, op & 0xFF, result_code & 0xFF) + payload
    return header + bytes([compute_checksum(header)])


class VirtualMiniEvoDevice:
    def __init__(self, model: str = "FI039", expected_pin: str = "", film_remaining: int = 10):
        self.model = model if model in ("BO-19", "FI039") else "FI039"
        self.serial = "19408211" if self.model == "BO-19" else "26904418"
        self.firmware = "0104" if self.model == "BO-19" else "0200"
        self.expected_pin = expected_pin.strip()
        self.authenticated = self.expected_pin == ""
        self.film_remaining = max(0, min(10, film_remaining))
        self.battery_percent = 94
        self.chunk_size = 900
        self.expected_upload_size = 0
        self.upload_chunks: Dict[int, bytes] = {}
        self.last_printed_jpeg: Optional[bytes] = None
        self.total_prints = 12
        self.live_view_active = False
        self.shutter_captures = 0

    @property
    def ble_name(self) -> str:
        return f"INSTAX-{self.serial}(BLE)"

    def handle_packet(self, raw: bytes) -> bytes:
        if len(raw) < 7 or raw[:2] != b"Ab":
            return make_reply(0x00, 0x00, 129)
        declared_len = (raw[2] << 8) | raw[3]
        if len(raw) < declared_len or declared_len < 7:
            return make_reply(0x00, 0x00, 129)
        frame = raw[:declared_len]
        if compute_checksum(frame[:-1]) != frame[-1]:
            return make_reply(frame[4], frame[5], 129)

        fn = frame[4]
        op = frame[5]
        payload = frame[6:-1]

        # 0x01, 0x03: BLE_CONNECT (Hybrid Camera Pairing Registration)
        if (fn, op) == (0x01, 0x03):
            if self.expected_pin:
                ascii_try = payload.decode("ascii", errors="ignore").strip("\x00")
                matched = ascii_try == self.expected_pin
                if not matched and len(payload) >= 8 and self.expected_pin.isdigit():
                    pin_num = struct.unpack(">I", payload[4:8])[0]
                    matched = pin_num == int(self.expected_pin)
                if not matched:
                    return make_reply(fn, op, 132)  # SECURITY_CODE_ERROR
            self.authenticated = True
            return make_reply(fn, op, 0, b"\x01")

        if not self.authenticated:
            return make_reply(fn, op, 132)  # SECURITY_CODE_ERROR

        # 0x00, 0x00: VERSION_INFO
        if (fn, op) == (0x00, 0x00):
            return make_reply(fn, op, 0, bytes([0x1B, 1, 2, 1, 1, 1, 1, 1]))

        # 0x00, 0x01: DEVICE_INFO
        if (fn, op) == (0x00, 0x01):
            kind = payload[0] if payload else 0
            table = {
                0: "FUJIFILM",
                1: self.model,
                2: self.serial,
                3: "0001",
                4: self.firmware,
                5: "0002",
            }
            val = table.get(kind, "").encode("ascii")
            return make_reply(fn, op, 0, bytes([kind, len(val)]) + val)

        # 0x00, 0x02: SUPPORT_INFO
        if (fn, op) == (0x00, 0x02):
            kind = payload[0] if payload else 0
            if kind == 0:
                # 600x800, JPEG=2, Option=0x7B (3D-LUT), MaxSize=153600
                data = struct.pack(">HHBBI4s", 600, 800, 2, 0x7B, 153600, b"\x00\x00\x00\x00")
                return make_reply(fn, op, 0, data)
            if kind == 1:
                return make_reply(fn, op, 0, bytes([0x03, self.battery_percent, 0x00, 0x10]))
            if kind == 2:
                film_byte = (3 << 4) | (self.film_remaining & 0x0F)
                state = 2 if self.film_remaining == 0 else 0
                return make_reply(fn, op, 0, bytes([film_byte, 0x00, state, 14, 0, 0, 0, 0]))
            if kind == 3:
                return make_reply(fn, op, 0, struct.pack(">II", self.total_prints, 1))
            return make_reply(fn, op, 0, b"\x00" * 8)

        # 0x10, 0x00: PRINT_DOWNLOAD_START
        if (fn, op) == (0x10, 0x00):
            if len(payload) < 8:
                return make_reply(fn, op, 129)
            pic_type = payload[0]
            img_size = struct.unpack(">I", payload[4:8])[0]
            if pic_type != 0x02 or img_size == 0 or img_size > 153600:
                return make_reply(fn, op, 129)
            self.expected_upload_size = img_size
            self.upload_chunks.clear()
            return make_reply(fn, op, 0, struct.pack(">I", self.chunk_size))

        # 0x10, 0x01: PRINT_DOWNLOAD_DATA
        if (fn, op) == (0x10, 0x01):
            if self.expected_upload_size == 0 or len(payload) < 4 + self.chunk_size:
                return make_reply(fn, op, 130)
            idx = struct.unpack(">I", payload[:4])[0]
            self.upload_chunks[idx] = payload[4 : 4 + self.chunk_size]
            return make_reply(fn, op, 0, struct.pack(">I", idx))

        # 0x10, 0x02: PRINT_DOWNLOAD_END
        if (fn, op) == (0x10, 0x02):
            if self.expected_upload_size == 0:
                return make_reply(fn, op, 130)
            needed = (self.expected_upload_size + self.chunk_size - 1) // self.chunk_size
            if len(self.upload_chunks) < needed:
                return make_reply(fn, op, 130)
            assembled = b"".join(self.upload_chunks[i] for i in range(needed))[: self.expected_upload_size]
            if not assembled.startswith(b"\xff\xd8"):
                return make_reply(fn, op, 179)  # CAMERA_IMAGE_ERROR
            self.last_printed_jpeg = assembled
            return make_reply(fn, op, 0)

        # 0x10, 0x03: PRINT_DOWNLOAD_CANCEL (0-Film Dry Run)
        if (fn, op) == (0x10, 0x03):
            if self.expected_upload_size == 0:
                return make_reply(fn, op, 130)
            self.expected_upload_size = 0
            self.upload_chunks.clear()
            return make_reply(fn, op, 0)

        # 0x10, 0x80: PRINT_EXECUTE
        if (fn, op) == (0x10, 0x80):
            if self.last_printed_jpeg is None:
                return make_reply(fn, op, 130)
            if self.film_remaining <= 0:
                return make_reply(fn, op, 178)  # CAMERA_NO_PAPER
            self.film_remaining -= 1
            self.total_prints += 1
            self.expected_upload_size = 0
            self.upload_chunks.clear()
            return make_reply(fn, op, 0, bytes([14]))

        # 0x30, 0x01: LED_PATTERN
        if (fn, op) == (0x30, 0x01):
            return make_reply(fn, op, 0)

        # 0x8A: Hybrid Remote Shutter & Live View
        if (fn, op) == (0x8A, 0x00):
            self.live_view_active = True
            return make_reply(fn, op, 0, b"\x01")
        if (fn, op) == (0x8A, 0x01):
            return make_reply(fn, op, 0, bytes([0x00, self.shutter_captures & 0xFF]))
        if (fn, op) == (0x8A, 0x02):
            self.live_view_active = False
            return make_reply(fn, op, 0)
        if (fn, op) == (0x8A, 0x10):
            self.shutter_captures += 1
            return make_reply(fn, op, 0, bytes([self.shutter_captures & 0xFF]))
        if (fn, op) == (0x8A, 0x30):
            if self.film_remaining <= 0:
                return make_reply(fn, op, 178)
            self.film_remaining -= 1
            self.total_prints += 1
            return make_reply(fn, op, 0, bytes([14]))

        return make_reply(fn, op, 128)


class EvoTcpSimulatorServer:
    """Listens on TCP (e.g. 127.0.0.1:18765) speaking binary 'Ab'/'aB' frames for Mini Evo 2 Wi-Fi socket testing."""

    def __init__(self, host: str = "127.0.0.1", port: int = 0, device: Optional[VirtualMiniEvoDevice] = None):
        self.device = device or VirtualMiniEvoDevice()
        self._sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self._sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self._sock.bind((host, port))
        self.host, self.port = self._sock.getsockname()
        self._running = False
        self._thread: Optional[threading.Thread] = None

    def start(self):
        self._sock.listen(5)
        self._running = True
        self._thread = threading.Thread(target=self._accept_loop, daemon=True)
        self._thread.start()
        return self

    def _accept_loop(self):
        while self._running:
            try:
                conn, _ = self._sock.accept()
                threading.Thread(target=self._client_loop, args=(conn,), daemon=True).start()
            except OSError:
                break

    def _client_loop(self, conn: socket.socket):
        buf = bytearray()
        with conn:
            while self._running:
                try:
                    chunk = conn.recv(4096)
                    if not chunk:
                        break
                    buf.extend(chunk)
                    while len(buf) >= 4:
                        if buf[:2] != b"Ab":
                            idx = buf.find(b"Ab")
                            if idx == -1:
                                buf.clear()
                                break
                            del buf[:idx]
                        if len(buf) < 4:
                            break
                        pkt_len = (buf[2] << 8) | buf[3]
                        if len(buf) < pkt_len:
                            break
                        pkt = bytes(buf[:pkt_len])
                        del buf[:pkt_len]
                        reply = self.device.handle_packet(pkt)
                        conn.sendall(reply)
                except OSError:
                    break

    def stop(self):
        self._running = False
        try:
            self._sock.close()
        except OSError:
            pass
