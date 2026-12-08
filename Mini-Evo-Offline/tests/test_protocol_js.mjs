import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const Proto = require(path.join(rootDir, "www/js/protocol.js"));
const Dcf = require(path.join(rootDir, "www/js/dcf_exporter.js"));
const qrcode = require(path.join(rootDir, "www/js/qr.js"));
const Transports = require(path.join(rootDir, "www/js/transports.js"));

async function runTests() {
  console.log("=== [JS] Testing Mini Evo / Mini Evo 2 Protocol Engine ===");

  // 1. Packet Framing & Checksum Invariant (sum of all packet bytes & 0xFF === 0xFF)
  const verPkt = Proto.Builders.versionInfo();
  assert.equal(verPkt[0], 0x41);
  assert.equal(verPkt[1], 0x62);
  let sum = 0;
  for (const b of verPkt) sum = (sum + b) & 0xff;
  assert.equal(sum, 0xff, "Outbound packet byte sum mod 256 must equal 0xFF");

  const decodedTx = Proto.decodePacket(verPkt);
  assert.equal(decodedTx.valid, true);
  assert.equal(decodedTx.sidName, "VERSION_INFO");

  // 2. Fragmented BLE MTU Reassembly (20-byte chunks)
  const received = [];
  const assembler = new Proto.PacketAssembler((p) => received.push(p));
  const dlStart = Proto.Builders.printDownloadStart(54321, 0x08);
  const mtuSlices = Proto.splitForBleMtu(dlStart, 6);
  assert.ok(mtuSlices.length >= 2);
  for (const s of mtuSlices) assembler.push(s);
  assert.equal(received.length, 1);
  assert.equal(received[0].sidName, "PRINT_DOWNLOAD_START");

  // 3. Pairing Registration Security Enforcement (SECURITY_CODE_ERROR = 132)
  const lockedSession = new Transports.EvoSession();
  await assert.rejects(
    async () => {
      await lockedSession.connectWithTransport(new Transports.VirtualEvoTransport(), {
        simModel: "FI039",
        simExpectedPin: "4826",
        pin: "9999",
        authMode: "token"
      });
    },
    /rejected pairing/i,
    "Wrong Pairing Registration PIN must reject session with SECURITY_CODE_ERROR (132)"
  );

  // 4. Authenticated Virtual Mini Evo 2 Session: Telemetry, 0-Film Dry Run, Print & Remote Shutter
  const session = new Transports.EvoSession();
  const st = await session.connectWithTransport(new Transports.VirtualEvoTransport(), {
    simModel: "FI039",
    simExpectedPin: "4826",
    pin: "4826",
    authMode: "token"
  });
  assert.equal(st.connected, true);
  assert.equal(st.modelNumber, "FI039");
  assert.equal(st.width, 600);
  assert.equal(st.height, 800);
  assert.equal(st.filmRemaining, 10);
  assert.equal(st.canLiveView, true);

  // Construct synthetic 2450-byte baseline JPEG buffer (SOI + SOF0 + EOI)
  const fakeJpeg = new Uint8Array(2450);
  fakeJpeg.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x03, 0x20, 0x02, 0x58, 0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01]);
  fakeJpeg[fakeJpeg.length - 2] = 0xff;
  fakeJpeg[fakeJpeg.length - 1] = 0xd9;

  // Dry Run must keep film count at 10
  const dryRes = await session.printJpeg(fakeJpeg, { dryRun: true, chunkDelayMs: 0 });
  assert.equal(dryRes.outcome, "dry_run_ok");
  assert.equal(dryRes.chunksSent, 3);
  await session.refreshTelemetry();
  assert.equal(session.deviceState.filmRemaining, 10);

  // Physical Print must decrement film count 10 -> 9
  const printRes = await session.printJpeg(fakeJpeg, { dryRun: false, naturalMode: true, chunkDelayMs: 0 });
  assert.equal(printRes.outcome, "printed");
  await session.refreshTelemetry();
  assert.equal(session.deviceState.filmRemaining, 9);

  // Remote Shutter & Post-View Print must decrement film count 9 -> 8
  await session.startLiveView();
  const lvFrame = await session.fetchLiveViewFrame(0);
  assert.ok(lvFrame.length >= 1);
  const shutRes = await session.triggerRemoteShutter(1);
  assert.equal(shutRes.ok, true);
  await session.triggerPostViewPrint();
  await session.stopLiveView();
  await session.refreshTelemetry();
  assert.equal(session.deviceState.filmRemaining, 8);
  await session.disconnect();

  // 5. Full-Res microSD DCF Exporter (Baseline SOF0 check + FUJIFILM EXIF injection + ZIP structure)
  assert.equal(Dcf.formatDcfFilename(7), "DSCF0007.JPG");
  const dcfJpeg = Dcf.injectDcfExifIntoJpeg(fakeJpeg, "evo2_13mp");
  const markers = Dcf.inspectJpegMarkers(dcfJpeg);
  assert.equal(markers.validJpeg, true);
  assert.equal(markers.isBaseline, true);
  assert.equal(markers.isProgressive, false);
  assert.equal(markers.hasExif, true);

  const zipBytes = Dcf.buildDcfZipArchive([{ path: "DCIM/100_FUJI/DSCF0007.JPG", data: dcfJpeg }]);
  assert.equal(zipBytes[0], 0x50); // 'P'
  assert.equal(zipBytes[1], 0x4b); // 'K'

  // 6. Offline QR Generator smoke test
  const qr = qrcode(0, "M");
  qr.addData("https://github.com/analogbits/Instax-Mini-Evo-Offline");
  qr.make();
  assert.ok(qr.getModuleCount() >= 21);

  // 7. DOM Element ID Integrity Check between www/index.html and www/js/studio.js
  const html = fs.readFileSync(path.join(rootDir, "www/index.html"), "utf8");
  const studioJs = fs.readFileSync(path.join(rootDir, "www/js/studio.js"), "utf8");
  const idMatches = [...studioJs.matchAll(/\$\("([a-zA-Z0-9_-]+)"\)/g)].map((m) => m[1]);
  for (const id of new Set(idMatches)) {
    assert.ok(
      html.includes(`id="${id}"`),
      `DOM ID '${id}' referenced in studio.js is missing from www/index.html`
    );
  }

  console.log(`✅ All JS protocol, pairing auth, print, shutter, DCF ZIP, QR, and ${new Set(idMatches).size} DOM ID assertions passed!`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
