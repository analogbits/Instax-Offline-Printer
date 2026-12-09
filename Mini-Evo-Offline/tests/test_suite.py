#!/usr/bin/env python3
"""
End-to-End Automated Test Suite for Instax-Mini-Evo-Offline
Tests:
  1. Binary 'Ab'/'aB' packet framing & inverted mod-256 checksums
  2. Mini Evo (BO-19) & Mini Evo 2 (FI039) Pairing Registration & SECURITY_CODE_ERROR (132) enforcement
  3. Chunked 600x800 JPEG Direct Print & 0-Film Dry Run over both Virtual Simulator and real TCP loopback sockets
  4. Hybrid Camera Remote Shutter & Post-View Print (SID 0x8A)
  5. Full-Resolution 1600x600 microSD DCF Exporter (1920x2560 & 3072x4096 Baseline SOF0 sRGB + FUJIFILM EXIF + DCIM/100_FUJI ZIP)
"""

import asyncio
import io
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

from PIL import Image

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR / "cli"))

from evo_simulator import EvoTcpSimulatorServer, VirtualMiniEvoDevice, compute_checksum  # noqa: E402
from instax_evo import (  # noqa: E402
    EvoClient,
    decode_packet,
    encode_packet,
    export_dcf_sdcard,
    prepare_image_jpeg,
)


class TestMiniEvoOfflineSuite(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.sample_img = Path(self.tmp.name) / "sample.png"
        img = Image.new("RGB", (1200, 1600), color=(216, 145, 102))
        img.save(self.sample_img)

    def tearDown(self):
        self.tmp.cleanup()

    def test_01_packet_checksum_and_framing(self):
        pkt = encode_packet((0x00, 0x02), b"\x00")
        self.assertEqual(pkt[:2], b"Ab")
        self.assertEqual(sum(pkt) & 0xFF, 0xFF)

        dev = VirtualMiniEvoDevice(model="BO-19")
        raw_reply = dev.handle_packet(pkt)
        self.assertEqual(sum(raw_reply) & 0xFF, 0xFF)
        decoded = decode_packet(raw_reply)
        self.assertTrue(decoded["ok"])
        self.assertEqual(decoded["sid"], (0x00, 0x02))

    def test_02_pairing_registration_security_enforcement(self):
        async def run():
            # Wrong PIN must raise PermissionError (SECURITY_CODE_ERROR = 132)
            bad_client = EvoClient(log_fn=lambda _: None)
            with self.assertRaises(PermissionError):
                await bad_client.connect(
                    use_simulator=True,
                    sim_model="FI039",
                    sim_expected_pin="7391",
                    pin="0000",
                )

            # Matching PIN succeeds and queries status
            good_client = EvoClient(log_fn=lambda _: None)
            await good_client.connect(
                use_simulator=True,
                sim_model="FI039",
                sim_expected_pin="7391",
                pin="7391",
            )
            st = await good_client.get_status()
            self.assertEqual(st["model"], "FI039")
            self.assertEqual(st["width"], 600)
            self.assertEqual(st["height"], 800)
            self.assertEqual(st["film_remaining"], 10)
            await good_client.disconnect()

        asyncio.run(run())

    def test_03_tcp_socket_dry_run_print_and_shutter(self):
        dev = VirtualMiniEvoDevice(model="FI039", expected_pin="2468", film_remaining=10)
        server = EvoTcpSimulatorServer(device=dev).start()

        async def run():
            client = EvoClient(log_fn=lambda _: None)
            await client.connect(tcp_endpoint=f"{server.host}:{server.port}", pin="2468")
            try:
                jpeg_bytes = prepare_image_jpeg(
                    str(self.sample_img),
                    width=600,
                    height=800,
                    max_bytes=55000,
                    film_effect="vivid",
                    caption="Evo 2 TCP Test",
                )
                self.assertLessEqual(len(jpeg_bytes), 55000)

                # 0-Film Dry Run keeps film at 10
                dry = await client.print_jpeg_bytes(jpeg_bytes, dry_run=True)
                self.assertEqual(dry["outcome"], "dry_run_ok")
                st1 = await client.get_status()
                self.assertEqual(st1["film_remaining"], 10)

                # Physical print decrements film to 9 and stores exact JPEG bytes on camera ASIC
                pr = await client.print_jpeg_bytes(jpeg_bytes, dry_run=False, natural_lut=True)
                self.assertEqual(pr["outcome"], "printed")
                self.assertEqual(dev.last_printed_jpeg, jpeg_bytes)
                st2 = await client.get_status()
                self.assertEqual(st2["film_remaining"], 9)

                # Remote Shutter + Post-View Print decrements film to 8
                sh = await client.trigger_shutter(flash_mode=1, post_print=True)
                self.assertTrue(sh["shutter_ok"])
                self.assertTrue(sh["post_printed"])
                st3 = await client.get_status()
                self.assertEqual(st3["film_remaining"], 8)
            finally:
                await client.disconnect()

        try:
            asyncio.run(run())
        finally:
            server.stop()

    def test_04_microsd_dcf_baseline_jpeg_and_zip(self):
        # Single DSCF0042.JPG export
        jpg_path = export_dcf_sdcard(
            str(self.sample_img),
            out_dir=self.tmp.name,
            profile_key="evo1",
            frame_number=42,
            as_zip=False,
            film_effect="sepia",
        )
        self.assertEqual(jpg_path.name, "DSCF0042.JPG")
        raw = jpg_path.read_bytes()
        # Verify Baseline SOF0 (0xFF 0xC0) is present and Progressive SOF2 (0xFF 0xC2) is absent before SOS
        sos_pos = raw.find(b"\xff\xda")
        self.assertGreater(sos_pos, 0)
        header_slice = raw[:sos_pos]
        self.assertIn(b"\xff\xc0", header_slice, "DCF JPEG must use Baseline DCT (SOF0)")
        self.assertNotIn(b"\xff\xc2", header_slice, "DCF JPEG must NOT use Progressive DCT (SOF2)")
        self.assertIn(b"FUJIFILM", header_slice)
        self.assertIn(b"INSTAX mini Evo", header_slice)

        with Image.open(io.BytesIO(raw)) as im:
            self.assertEqual(im.size, (1920, 2560))

        # Ready-to-extract DCIM/100_FUJI/DSCF0001.JPG ZIP archive for Mini Evo 2 13MP
        zip_path = export_dcf_sdcard(
            str(self.sample_img),
            out_dir=self.tmp.name,
            profile_key="evo2_13mp",
            frame_number=1,
            as_zip=True,
        )
        with zipfile.ZipFile(zip_path, "r") as zf:
            names = zf.namelist()
            self.assertEqual(names, ["DCIM/100_FUJI/DSCF0001.JPG"])
            inner = zf.read("DCIM/100_FUJI/DSCF0001.JPG")
            with Image.open(io.BytesIO(inner)) as im2:
                self.assertEqual(im2.size, (3072, 4096))

    def test_05_desktop_apps_parity_and_offline_qr(self):
        linux_gui = ROOT_DIR / "Linux" / "MiniEvoPrinterGUI.py"
        win_gui = ROOT_DIR / "Windows" / "MiniEvoPrinterGUI.pyw"
        self.assertTrue(linux_gui.exists(), "Linux MiniEvoPrinterGUI.py missing")
        self.assertTrue(win_gui.exists(), "Windows MiniEvoPrinterGUI.pyw missing")
        self.assertEqual(
            linux_gui.read_bytes(),
            win_gui.read_bytes(),
            "Linux and Windows MiniEvoPrinterGUI engines must remain byte-identical",
        )
        self.assertTrue((ROOT_DIR / "Windows" / "Mini-Evo-Printer.vbs").exists())
        self.assertTrue((ROOT_DIR / "Linux" / "Mini-Evo-Printer-Linux.sh").exists())
        self.assertTrue((ROOT_DIR / "macOS" / "Sources" / "App" / "MiniEvoMacApp.swift").exists())

        sys.path.insert(0, str(ROOT_DIR / "Linux"))
        import MiniEvoPrinterGUI as gui

        mat = gui.OfflineQRMatrix.encode("https://analogbits.github.io/Instax-Offline-Printer/")
        self.assertGreaterEqual(len(mat), 25)
        self.assertEqual(len(mat), len(mat[0]))
        # Verify 7x7 corner finder rings
        self.assertTrue(all(mat[0][0:7]))
        self.assertTrue(all(mat[6][0:7]))

        scene = gui.generate_demo_rangefinder_scene()
        out = gui.apply_evo_pipeline(
            [scene],
            lens_key="vignette",
            film_key="vivid",
            frame_style="Classic White Instax Card",
            caption="MINI EVO DESKTOP",
            qr_text="EVO2",
        )
        self.assertEqual(out.size, (600, 800))
        jpg = gui.encode_baseline_jpeg(out, max_bytes=60000)
        self.assertLessEqual(len(jpg), 60000)


if __name__ == "__main__":
    print("=== [Python] Running Mini Evo / Mini Evo 2 End-to-End Test Suite ===")
    unittest.main(verbosity=2)
