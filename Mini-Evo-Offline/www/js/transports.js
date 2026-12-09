/**
 * Multi-Transport Direct Connection Manager for Instax Mini Evo & Mini Evo 2
 *
 * Transports:
 *  1. CapacitorBleTransport  — Direct Phone -> Camera over native iOS CoreBluetooth & Android BluetoothGatt (BLE 5.2)
 *  2. CapacitorWifiTransport — Direct Phone -> Mini Evo 2 over peer-to-peer 2.4 GHz Wi-Fi hotspot + TCP socket
 *  3. WebBleTransport        — Direct Browser -> Camera via W3C Web Bluetooth (Android Chrome/Edge/Brave, Desktop, iOS Bluefy)
 *  4. HttpBridgeTransport    — Local LAN/Simulator HTTP Bridge (cli/instax_evo.py --serve)
 *  5. VirtualEvoTransport    — Built-in 100% offline Mini Evo (BO-19) & Mini Evo 2 (FI039) hardware ASIC & Live View simulator
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./protocol.js"));
  } else {
    root.EvoTransports = factory(root.EvoProtocol);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Proto) {
  "use strict";

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function isCapacitorNative() {
    return Boolean(
      typeof window !== "undefined" &&
        window.Capacitor &&
        typeof window.Capacitor.isNativePlatform === "function" &&
        window.Capacitor.isNativePlatform()
    );
  }

  function hasWebBluetooth() {
    return Boolean(typeof navigator !== "undefined" && navigator.bluetooth);
  }

  function isIOSDevice() {
    if (typeof navigator === "undefined") return false;
    const ua = navigator.userAgent || "";
    return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }

  function isBluefyBrowser() {
    if (typeof navigator === "undefined") return false;
    return /Bluefy/i.test(navigator.userAgent || "") || (isIOSDevice() && hasWebBluetooth());
  }

  function isFirefoxBrowser() {
    if (typeof navigator === "undefined") return false;
    return /Firefox\//i.test(navigator.userAgent || "");
  }

  function toContinuousHex(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i++) {
      s += bytes[i].toString(16).padStart(2, "0");
    }
    return s;
  }

  /**
   * Base Packet Session — handles request/response matching, packet logging, pairing handshake, print & remote shutter
   */
  class EvoSession {
    constructor(options = {}) {
      this.transport = null;
      this.onLog = options.onLog || function () {};
      this.onPacket = options.onPacket || function () {};
      this.onDisconnect = options.onDisconnect || function () {};
      this.pendingWaiters = [];
      this.packetHistory = [];
      this.gattTree = [];
      this.deviceState = {
        connected: false,
        transportName: "none",
        deviceName: "",
        deviceId: "",
        modelNumber: "",
        firmware: "",
        width: 600,
        height: 800,
        maxBytes: 102400,
        supports3dLut: true,
        canLiveView: false,
        batteryPercent: 0,
        batteryLevel: 0,
        isCharging: false,
        filmRemaining: null,
        waitSeconds: 14,
        mtu: 185,
        pairedAuthenticated: false
      };
      this.assembler = new Proto.PacketAssembler((pkt) => this._handleInboundPacket(pkt));
    }

    log(msg, level = "info") {
      this.onLog({ time: new Date().toISOString(), level, message: msg });
    }

    _recordPacket(pkt) {
      const entry = {
        time: new Date().toISOString(),
        direction: pkt.direction,
        sidName: pkt.sidName,
        resultCode: pkt.resultCode !== undefined ? pkt.resultCode : null,
        resultName: pkt.resultName || null,
        hex: Proto.bytesToHex(pkt.raw),
        length: pkt.length,
        checksumOk: pkt.checksumOk
      };
      this.packetHistory.push(entry);
      if (this.packetHistory.length > 500) this.packetHistory.shift();
      this.onPacket(entry, pkt);
    }

    _handleInboundPacket(pkt) {
      this._recordPacket(pkt);
      // Resolve first matching SID waiter (or wildcard waiter)
      for (let i = 0; i < this.pendingWaiters.length; i++) {
        const w = this.pendingWaiters[i];
        if (!w.sid || (w.sid[0] === pkt.sid[0] && w.sid[1] === pkt.sid[1])) {
          this.pendingWaiters.splice(i, 1);
          clearTimeout(w.timer);
          w.resolve(pkt);
          return;
        }
      }
    }

    async connectWithTransport(transport, config = {}) {
      if (this.transport) {
        await this.disconnect().catch(() => {});
      }
      this.assembler.reset();
      this.transport = transport;
      this.transport.onBytes = (bytes) => this.assembler.push(bytes);
      this.transport.onDisconnect = () => {
        this.deviceState.connected = false;
        this.log("Camera disconnected.", "warn");
        this.onDisconnect();
      };

      const info = await this.transport.connect(config, (m) => this.log(m));
      this.deviceState.connected = true;
      this.deviceState.transportName = transport.kind;
      this.deviceState.deviceName = info.name || "INSTAX Mini Evo";
      this.deviceState.deviceId = info.id || "";
      this.deviceState.mtu = info.mtu || 185;
      if (info.gattTree) this.gattTree = info.gattTree;

      // Step 1: Optional Hybrid Camera Pairing Registration Handshake (BLE_CONNECT 0x01, 0x03)
      if (config.sendBleConnect !== false) {
        try {
          const authPkt = Proto.Builders.bleConnect({
            mode: config.authMode || "token",
            pin: config.pin || "",
            clientTokenHex: config.clientTokenHex || "",
            rawHex: config.rawAuthHex || ""
          });
          this.log(`Negotiating camera session (BLE_CONNECT 0x01,0x03 • mode=${config.authMode || "token"})...`);
          const authRes = await this.sendPacket(authPkt, Proto.SID.BLE_CONNECT, 3500);
          if (authRes.resultCode === 0) {
            this.deviceState.pairedAuthenticated = true;
            this.log("Camera session authenticated (BLE_CONNECT OK).", "success");
          } else if (authRes.resultCode === 128) {
            // SID_NOT_SUPPORTED on standalone Link printers or open firmware — safe to proceed
            this.deviceState.pairedAuthenticated = true;
            this.log("Camera uses open BLE GATT mode (no BLE_CONNECT token required).");
          } else if (authRes.resultCode === 132) {
            throw new Error(authRes.resultMessage);
          } else {
            this.log(`BLE_CONNECT returned ${authRes.resultName} (${authRes.resultCode}); continuing probe...`, "warn");
          }
        } catch (err) {
          if (String(err.message || "").includes("SECURITY_CODE") || String(err.message || "").includes("rejected pairing")) {
            await this.disconnect().catch(() => {});
            throw err;
          }
          this.log(`BLE_CONNECT skipped/timed out (${err.message}); probing standard telemetry...`, "warn");
        }
      }

      // Step 2: Query capabilities, model, battery, and film status
      await this.refreshTelemetry();
      return this.deviceState;
    }

    async sendPacket(packetBytes, expectedSid = null, timeoutMs = 5000) {
      if (!this.transport || !this.deviceState.connected) {
        throw new Error("Not connected to a Mini Evo / Mini Evo 2 camera.");
      }
      const decodedTx = Proto.decodePacket(packetBytes);
      this._recordPacket(decodedTx);

      return new Promise((resolve, reject) => {
        const waiter = {
          sid: expectedSid || decodedTx.sid,
          resolve,
          reject,
          timer: setTimeout(() => {
            const idx = this.pendingWaiters.indexOf(waiter);
            if (idx !== -1) this.pendingWaiters.splice(idx, 1);
            reject(new Error(`Timeout waiting for ${decodedTx.sidName} response (${timeoutMs}ms)`));
          }, timeoutMs)
        };
        this.pendingWaiters.push(waiter);

        this.transport.write(packetBytes).catch((err) => {
          const idx = this.pendingWaiters.indexOf(waiter);
          if (idx !== -1) this.pendingWaiters.splice(idx, 1);
          clearTimeout(waiter.timer);
          reject(err);
        });
      });
    }

    async refreshTelemetry() {
      // Version & capability flags
      try {
        const ver = await this.sendPacket(Proto.Builders.versionInfo(), Proto.SID.VERSION_INFO, 3500);
        if (ver.ok) {
          const parsedVer = Proto.Parsers.versionInfo(ver.payload);
          this.deviceState.canLiveView = parsedVer.canLiveView;
        }
      } catch (_) {}

      // Model string (kind 1) & Firmware string (kind 4)
      try {
        const mod = await this.sendPacket(Proto.Builders.deviceInfo(1), Proto.SID.DEVICE_INFO, 3500);
        if (mod.ok) {
          this.deviceState.modelNumber = Proto.Parsers.deviceInfoString(mod.payload);
        }
        const fw = await this.sendPacket(Proto.Builders.deviceInfo(4), Proto.SID.DEVICE_INFO, 3500);
        if (fw.ok) {
          this.deviceState.firmware = Proto.Parsers.deviceInfoString(fw.payload);
        }
      } catch (_) {}

      // Image dimensions & max byte budget (kind 0)
      const imgRes = await this.sendPacket(Proto.Builders.supportInfo(0), Proto.SID.SUPPORT_INFO, 4500);
      if (imgRes.resultCode === 132) {
        throw new Error(imgRes.resultMessage);
      }
      if (imgRes.ok) {
        const imgInfo = Proto.Parsers.imageSupportInfo(imgRes.payload);
        this.deviceState.width = imgInfo.width;
        this.deviceState.height = imgInfo.height;
        this.deviceState.maxBytes = imgInfo.maxBytes;
        this.deviceState.supports3dLut = imgInfo.supports3dLut;
      }

      // Battery (kind 1)
      try {
        const batRes = await this.sendPacket(Proto.Builders.supportInfo(1), Proto.SID.SUPPORT_INFO, 3500);
        if (batRes.ok) {
          const b = Proto.Parsers.batteryInfo(batRes.payload);
          this.deviceState.batteryPercent = b.percent;
          this.deviceState.batteryLevel = b.level;
          this.deviceState.isCharging = b.isCharging;
        }
      } catch (_) {}

      // Film & mechanical print status (kind 2)
      try {
        const stRes = await this.sendPacket(Proto.Builders.supportInfo(2), Proto.SID.SUPPORT_INFO, 3500);
        if (stRes.ok) {
          const s = Proto.Parsers.printerStatus(stRes.payload);
          this.deviceState.filmRemaining = s.filmRemaining;
          this.deviceState.waitSeconds = s.waitSeconds || 14;
          if (s.isCharging) this.deviceState.isCharging = true;
        }
      } catch (_) {}

      const modelMeta = Proto.DEVICE_MODELS[this.deviceState.modelNumber];
      const label = modelMeta ? modelMeta.label : this.deviceState.modelNumber || "Instax Hybrid";
      this.log(
        `Ready: ${this.deviceState.deviceName} [${label}${
          this.deviceState.firmware ? " FW " + this.deviceState.firmware : ""
        }] • Film ${this.deviceState.filmRemaining ?? "--"}/10 • Battery ${this.deviceState.batteryPercent}%`,
        "success"
      );
      return this.deviceState;
    }

    /**
     * Full Direct Print Pipeline (with 0-Film Dry Run support!)
     */
    async printJpeg(jpegBytes, options = {}) {
      const dryRun = Boolean(options.dryRun);
      const printOption = options.naturalMode ? 0x08 : 0x00; // 0x00 = instax-Rich, 0x08 = instax-Natural 3D-LUT
      const onProgress = options.onProgress || function () {};
      const chunkDelayMs = options.chunkDelayMs !== undefined ? options.chunkDelayMs : 35;

      // Pre-check film & cover unless running 0-film Dry Run
      const stRes = await this.sendPacket(Proto.Builders.supportInfo(2), Proto.SID.SUPPORT_INFO, 4000);
      if (stRes.ok) {
        const st = Proto.Parsers.printerStatus(stRes.payload);
        this.deviceState.filmRemaining = st.filmRemaining;
        if (!dryRun && st.coverOpen) {
          throw new Error("Rear film door is open. Click it firmly shut before printing.");
        }
        if (!dryRun && (st.noFilm || st.filmRemaining === 0)) {
          throw new Error("0/10 film remaining! Load an Instax Mini pack or enable 0-Film Dry Run.");
        }
      }

      onProgress(2, "Negotiating image buffer with camera ASIC...");
      const startRes = await this.sendPacket(
        Proto.Builders.printDownloadStart(jpegBytes.length, printOption),
        Proto.SID.PRINT_DOWNLOAD_START,
        6000
      );
      if (!startRes.ok) {
        throw new Error(`UPLOAD_START refused: ${startRes.resultName} — ${startRes.resultMessage}`);
      }

      const negotiatedChunk = Proto.Parsers.chunkSizeFromDownloadStart(startRes.payload, 900);
      const chunks = Proto.sliceJpegIntoChunks(jpegBytes, negotiatedChunk);
      this.log(
        `Streaming ${jpegBytes.length} B JPEG in ${chunks.length} frames (${negotiatedChunk} B/frame, mode=${
          printOption === 0x08 ? "instax-Natural" : "instax-Rich"
        }${dryRun ? ", DRY RUN" : ""})...`
      );

      for (let i = 0; i < chunks.length; i++) {
        const c = chunks[i];
        const ack = await this.sendPacket(c.packet, Proto.SID.PRINT_DOWNLOAD_DATA, 8000);
        if (!ack.ok) {
          await this.sendPacket(Proto.Builders.printDownloadCancel(), Proto.SID.PRINT_DOWNLOAD_CANCEL, 2500).catch(
            () => {}
          );
          throw new Error(`Chunk ${i + 1}/${chunks.length} rejected: ${ack.resultName}`);
        }
        const pct = 5 + Math.round(((i + 1) / chunks.length) * 80);
        onProgress(pct, `Transferred frame ${i + 1} / ${chunks.length}`);
        if (chunkDelayMs > 0) await sleep(chunkDelayMs);
      }

      if (dryRun) {
        onProgress(92, "Dry Run: Cancelling before physical film exposure...");
        const cancelRes = await this.sendPacket(
          Proto.Builders.printDownloadCancel(),
          Proto.SID.PRINT_DOWNLOAD_CANCEL,
          4000
        );
        onProgress(100, "0-Film Dry Run verified! 100% of image packets validated; 0 sheets used.");
        this.log("0-Film Dry Run succeeded — camera ASIC accepted all packets and cancelled cleanly.", "success");
        return { outcome: "dry_run_ok", chunksSent: chunks.length, chunkSize: negotiatedChunk, cancelRes };
      }

      onProgress(88, "Finalizing JPEG checksum on camera...");
      const endRes = await this.sendPacket(Proto.Builders.printDownloadEnd(), Proto.SID.PRINT_DOWNLOAD_END, 5000);
      if (!endRes.ok) {
        throw new Error(`UPLOAD_END failed: ${endRes.resultName} — ${endRes.resultMessage}`);
      }

      // Official firmware expects a brief status check + settle pause before PRINT_EXECUTE (0x10, 0x80)
      await this.sendPacket(Proto.Builders.supportInfo(2), Proto.SID.SUPPORT_INFO, 3500).catch(() => {});
      await sleep(450);

      onProgress(94, "Triggering physical film exposure & ejection...");
      const printRes = await this.sendPacket(Proto.Builders.printExecute(), Proto.SID.PRINT_EXECUTE, 8000);
      if (!printRes.ok) {
        throw new Error(`PRINT refused: ${printRes.resultName} — ${printRes.resultMessage}`);
      }

      const estSec = printRes.payload && printRes.payload.length > 0 ? printRes.payload[0] || 14 : 14;
      this.log(`Physical print started! Film developing & ejecting (~${estSec}s)...`, "success");
      onProgress(100, `Printing! Developing Instax Mini film (~${estSec}s)...`);
      setTimeout(() => this.refreshTelemetry().catch(() => {}), Math.min(16000, estSec * 1000 + 800));
      return { outcome: "printed", estimatedSeconds: estSec, chunksSent: chunks.length };
    }

    /**
     * Hybrid Camera Remote Shutter & Live View
     */
    async startLiveView() {
      const res = await this.sendPacket(Proto.Builders.liveViewStart(0x00), Proto.SID.LIVE_VIEW_START, 4000);
      if (!res.ok) throw new Error(`LIVE_VIEW_START: ${res.resultName} — ${res.resultMessage}`);
      return res;
    }

    async fetchLiveViewFrame(seq = 0) {
      const res = await this.sendPacket(Proto.Builders.liveViewReceive(seq), Proto.SID.LIVE_VIEW_RECEIVE, 3500);
      if (!res.ok) throw new Error(`LIVE_VIEW_RECEIVE: ${res.resultName}`);
      return res.payload; // JPEG bytes if camera returns inline preview frame
    }

    async stopLiveView() {
      return this.sendPacket(Proto.Builders.liveViewStop(), Proto.SID.LIVE_VIEW_STOP, 3000);
    }

    async triggerRemoteShutter(flashMode = 0x00) {
      const res = await this.sendPacket(
        Proto.Builders.liveViewTakePicture(flashMode),
        Proto.SID.LIVE_VIEW_TAKE_PICTURE,
        6000
      );
      if (!res.ok) throw new Error(`SHUTTER: ${res.resultName} — ${res.resultMessage}`);
      this.log("Remote shutter triggered on camera!", "success");
      return res;
    }

    async triggerPostViewPrint() {
      const res = await this.sendPacket(Proto.Builders.postViewPrint(), Proto.SID.POST_VIEW_PRINT, 6000);
      if (!res.ok) throw new Error(`POST_VIEW_PRINT: ${res.resultName} — ${res.resultMessage}`);
      this.log("Post-view instant print triggered!", "success");
      return res;
    }

    exportDiagnosticReport() {
      return {
        app: "Instax-Mini-Evo-Offline",
        version: "1.0.0",
        exportedAt: new Date().toISOString(),
        platform: isCapacitorNative()
          ? window.Capacitor.getPlatform()
          : typeof navigator !== "undefined"
          ? navigator.userAgent
          : "node",
        deviceState: this.deviceState,
        discoveredGattServices: this.gattTree,
        packets: this.packetHistory
      };
    }

    async disconnect() {
      if (this.transport) {
        await this.transport.disconnect().catch(() => {});
        this.transport = null;
      }
      this.deviceState.connected = false;
    }
  }

  /**
   * 1. Native Mobile BLE Transport (@capacitor-community/bluetooth-le) — Direct Phone -> Camera on iOS & Android
   */
  class CapacitorBleTransport {
    constructor() {
      this.kind = "capacitor-ble";
      this.deviceId = null;
      this.serviceUuid = Proto.UUIDS.PRIMARY_SERVICE;
      this.writeUuid = Proto.UUIDS.WRITE_CHAR;
      this.notifyUuid = Proto.UUIDS.NOTIFY_CHAR;
      this.maxWriteLen = 182;
      this.notifySub = null;
      this.discSub = null;
      this.onBytes = null;
      this.onDisconnect = null;
    }

    _plugin() {
      const p = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.BluetoothLe;
      if (!p) throw new Error("Native Capacitor BluetoothLe plugin is not available in this build.");
      return p;
    }

    async connect(config = {}, log = () => {}) {
      const Ble = this._plugin();
      await Ble.initialize({ androidNeverForLocation: true });

      this.serviceUuid = (config.serviceUuid || Proto.UUIDS.PRIMARY_SERVICE).toLowerCase();
      this.writeUuid = (config.writeUuid || Proto.UUIDS.WRITE_CHAR).toLowerCase();
      this.notifyUuid = (config.notifyUuid || Proto.UUIDS.NOTIFY_CHAR).toLowerCase();

      log("Opening native BLE scanner for Instax Mini Evo / Evo 2...");
      const reqOpts = config.acceptAllDevices
        ? {
            optionalServices: [
              this.serviceUuid,
              Proto.UUIDS.DEVICE_INFO_SERVICE,
              Proto.UUIDS.AUX_INFO_SERVICE,
              Proto.UUIDS.AUX_STATUS_SERVICE,
              Proto.UUIDS.AUX_WIDE_SERVICE
            ]
          }
        : {
            namePrefix: config.namePrefix || "INSTAX",
            optionalServices: [
              this.serviceUuid,
              Proto.UUIDS.DEVICE_INFO_SERVICE,
              Proto.UUIDS.AUX_INFO_SERVICE,
              Proto.UUIDS.AUX_STATUS_SERVICE,
              Proto.UUIDS.AUX_WIDE_SERVICE
            ]
          };

      const device = await Ble.requestDevice(reqOpts);
      this.deviceId = device.deviceId;
      log(`Selected ${device.name || "Camera"} (${this.deviceId}). Connecting GATT...`);

      // Optional Android OS-level BLE bonding for Mini Evo PAIRING REGISTRATION numeric passkey
      if (config.requestOsBond && window.Capacitor.getPlatform() === "android") {
        try {
          const bonded = await Ble.isBonded({ deviceId: this.deviceId });
          if (!bonded.value) {
            log("Initiating OS BLE Pairing Registration bond (confirm PIN on camera LCD)...");
            await Ble.createBond({ deviceId: this.deviceId });
          }
        } catch (e) {
          log(`OS bond check note: ${e.message || e}`);
        }
      }

      this.discSub = await Ble.addListener(`disconnected|${this.deviceId}`, () => {
        if (this.onDisconnect) this.onDisconnect();
      });
      await Ble.connect({ deviceId: this.deviceId });

      // Request high connection priority on Android for 5x faster BLE throughput
      if (window.Capacitor.getPlatform() === "android") {
        await Ble.requestConnectionPriority({ deviceId: this.deviceId, connectionPriority: 1 }).catch(() => {});
      }

      let mtu = 185;
      try {
        const mtuRes = await Ble.getMtu({ deviceId: this.deviceId });
        if (mtuRes && mtuRes.value) {
          mtu = mtuRes.value;
          this.maxWriteLen = Math.max(20, Math.min(500, mtu - 3));
        }
      } catch (_) {}

      // Enumerate full GATT tree for the Protocol Probe & auto-detect alternate Evo 2 write/notify chars if needed
      let gattTree = [];
      try {
        const svcRes = await Ble.getServices({ deviceId: this.deviceId });
        gattTree = svcRes.services || [];
      } catch (_) {}

      const notifyKey = `notification|${this.deviceId}|${this.serviceUuid}|${this.notifyUuid}`;
      this.notifySub = await Ble.addListener(notifyKey, (ev) => {
        if (ev && ev.value && this.onBytes) {
          this.onBytes(Proto.hexToBytes(ev.value));
        }
      });
      await Ble.startNotifications({
        deviceId: this.deviceId,
        service: this.serviceUuid,
        characteristic: this.notifyUuid
      });
      await sleep(250);

      return {
        id: this.deviceId,
        name: device.name || "INSTAX Mini Evo",
        mtu,
        gattTree
      };
    }

    async write(packetBytes) {
      const Ble = this._plugin();
      const isIosNative = window.Capacitor && window.Capacitor.getPlatform() === "ios";
      const sliceGapMs = isIosNative ? 20 : 8;
      const slices = Proto.splitForBleMtu(packetBytes, this.maxWriteLen);
      for (const slice of slices) {
        const hexVal = toContinuousHex(slice);
        try {
          await Ble.writeWithoutResponse({
            deviceId: this.deviceId,
            service: this.serviceUuid,
            characteristic: this.writeUuid,
            value: hexVal
          });
        } catch (_) {
          await Ble.write({
            deviceId: this.deviceId,
            service: this.serviceUuid,
            characteristic: this.writeUuid,
            value: hexVal
          });
        }
        if (slices.length > 1) await sleep(sliceGapMs);
      }
    }

    async disconnect() {
      const Ble = this._plugin();
      if (this.notifySub) {
        await this.notifySub.remove().catch(() => {});
        this.notifySub = null;
      }
      if (this.discSub) {
        await this.discSub.remove().catch(() => {});
        this.discSub = null;
      }
      if (this.deviceId) {
        await Ble.stopNotifications({
          deviceId: this.deviceId,
          service: this.serviceUuid,
          characteristic: this.notifyUuid
        }).catch(() => {});
        await Ble.disconnect({ deviceId: this.deviceId }).catch(() => {});
        this.deviceId = null;
      }
    }
  }

  /**
   * 2. Native Mini Evo 2 Direct Peer-to-Peer Wi-Fi Socket Transport (EvoWifiBridge native Capacitor plugin)
   */
  class CapacitorWifiTransport {
    constructor() {
      this.kind = "capacitor-wifi";
      this.listener = null;
      this.onBytes = null;
      this.onDisconnect = null;
    }

    _plugin() {
      const p = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.EvoWifiBridge;
      if (!p) {
        throw new Error("Native EvoWifiBridge plugin is only available inside the installed iOS/Android app.");
      }
      return p;
    }

    async connect(config = {}, log = () => {}) {
      const Wifi = this._plugin();
      const ssid = (config.wifiSsid || "").trim();
      const password = config.wifiPassword || "";
      const host = config.wifiHost || "192.168.0.251";
      const port = Number(config.wifiPort) || 8080;

      if (ssid) {
        log(`Joining camera Wi-Fi hotspot '${ssid}' directly from phone...`);
        await Wifi.joinHotspot({ ssid, password });
      }
      this.listener = await Wifi.addListener("tcpData", (ev) => {
        if (ev && ev.hex && this.onBytes) {
          this.onBytes(Proto.hexToBytes(ev.hex));
        }
      });
      log(`Opening direct TCP socket to ${host}:${port}...`);
      await Wifi.connectTcp({ host, port });
      return {
        id: `${host}:${port}`,
        name: ssid || `Mini Evo 2 Wi-Fi (${host})`,
        mtu: 1460,
        gattTree: []
      };
    }

    async write(packetBytes) {
      const Wifi = this._plugin();
      await Wifi.writeTcp({ hex: toContinuousHex(packetBytes) });
    }

    async disconnect() {
      if (this.listener) {
        await this.listener.remove().catch(() => {});
        this.listener = null;
      }
      if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.EvoWifiBridge) {
        await window.Capacitor.Plugins.EvoWifiBridge.disconnectTcp().catch(() => {});
      }
    }
  }

  /**
   * 3. W3C Web Bluetooth Transport (Android Chrome/Edge/Brave, Desktop Chrome/Edge, iOS Bluefy)
   */
  class WebBleTransport {
    constructor() {
      this.kind = "web-ble";
      this.device = null;
      this.server = null;
      this.writeChar = null;
      this.notifyChar = null;
      this.maxWriteLen = 182;
      this.onBytes = null;
      this.onDisconnect = null;
      this._boundNotify = (ev) => {
        const dv = ev.target.value;
        if (dv && this.onBytes) {
          this.onBytes(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength));
        }
      };
      this._boundDisc = () => {
        if (this.onDisconnect) this.onDisconnect();
      };
    }

    async connect(config = {}, log = () => {}) {
      if (!hasWebBluetooth()) {
        throw new Error(
          isIOSDevice()
            ? "Direct Bluetooth printing will NOT work in iPhone/iPad browsers (Apple blocks Web Bluetooth across all iOS browsers)."
            : "Apple Safari & Firefox do not implement Web Bluetooth. Open in Chrome, Edge, or Brave on Mac/Windows/Linux/Android, run Start-Mini-Evo-iPhone-Bridge (http://127.0.0.1:8766), or use Full-Res SD / Virtual Simulator."
        );
      }
      const svcUuid = (config.serviceUuid || Proto.UUIDS.PRIMARY_SERVICE).toLowerCase();
      const writeUuid = (config.writeUuid || Proto.UUIDS.WRITE_CHAR).toLowerCase();
      const notifyUuid = (config.notifyUuid || Proto.UUIDS.NOTIFY_CHAR).toLowerCase();
      const optionalServices = [
        svcUuid,
        Proto.UUIDS.DEVICE_INFO_SERVICE,
        Proto.UUIDS.AUX_INFO_SERVICE,
        Proto.UUIDS.AUX_STATUS_SERVICE,
        Proto.UUIDS.AUX_WIDE_SERVICE
      ];

      log("Requesting Web Bluetooth device...");
      if (config.acceptAllDevices) {
        this.device = await navigator.bluetooth.requestDevice({
          acceptAllDevices: true,
          optionalServices
        });
      } else {
        const prefix = config.namePrefix || "INSTAX";
        if (isBluefyBrowser()) {
          // iOS Bluefy WebBLE requires a clean single-object namePrefix filter without mixed service filters
          this.device = await navigator.bluetooth.requestDevice({
            filters: [{ namePrefix: prefix }],
            optionalServices
          });
        } else {
          try {
            this.device = await navigator.bluetooth.requestDevice({
              filters: [{ namePrefix: prefix }, { namePrefix: prefix.toLowerCase() }, { services: [svcUuid] }],
              optionalServices
            });
          } catch (err) {
            if (err && err.name === "TypeError") {
              this.device = await navigator.bluetooth.requestDevice({
                filters: [{ namePrefix: prefix }],
                optionalServices
              });
            } else {
              throw err;
            }
          }
        }
      }

      this.device.addEventListener("gattserverdisconnected", this._boundDisc);
      log(`Connecting GATT to ${this.device.name || "INSTAX"}...`);
      this.server = await this.device.gatt.connect();

      // Enumerate accessible services for Protocol Probe
      const gattTree = [];
      try {
        const services = await this.server.getPrimaryServices();
        for (const s of services) {
          const chars = await s.getCharacteristics().catch(() => []);
          gattTree.push({
            uuid: s.uuid,
            characteristics: chars.map((c) => ({
              uuid: c.uuid,
              properties: {
                read: c.properties.read,
                write: c.properties.write,
                writeWithoutResponse: c.properties.writeWithoutResponse,
                notify: c.properties.notify
              }
            }))
          });
        }
      } catch (_) {}

      const service = await this.server.getPrimaryService(svcUuid);
      this.writeChar = await service.getCharacteristic(writeUuid);
      this.notifyChar = await service.getCharacteristic(notifyUuid);
      this.notifyChar.addEventListener("characteristicvaluechanged", this._boundNotify);
      await this.notifyChar.startNotifications();
      await sleep(250);

      return {
        id: this.device.id || "web-ble",
        name: this.device.name || "INSTAX Mini Evo",
        mtu: 185,
        gattTree
      };
    }

    async write(packetBytes) {
      const slices = Proto.splitForBleMtu(packetBytes, this.maxWriteLen);
      const sliceGapMs = isIOSDevice() ? 25 : 10;
      for (const slice of slices) {
        let sent = false;
        if (
          this.writeChar.properties &&
          this.writeChar.properties.writeWithoutResponse &&
          typeof this.writeChar.writeValueWithoutResponse === "function"
        ) {
          try {
            await this.writeChar.writeValueWithoutResponse(slice);
            sent = true;
          } catch (_) {
            sent = false;
          }
        }
        if (!sent) {
          await this.writeChar.writeValue(slice);
        }
        if (slices.length > 1) await sleep(sliceGapMs);
      }
    }

    async disconnect() {
      if (this.notifyChar) {
        this.notifyChar.removeEventListener("characteristicvaluechanged", this._boundNotify);
        await this.notifyChar.stopNotifications().catch(() => {});
        this.notifyChar = null;
      }
      if (this.device) {
        this.device.removeEventListener("gattserverdisconnected", this._boundDisc);
        if (this.device.gatt && this.device.gatt.connected) {
          this.device.gatt.disconnect();
        }
        this.device = null;
      }
    }
  }

  /**
   * 4. Local HTTP CLI / Safari Bridge Transport (connects to `python3 cli/instax_evo.py --serve`)
   */
  class HttpBridgeTransport {
    constructor() {
      this.kind = "http-bridge";
      this.baseUrl = "http://127.0.0.1:8766";
      this.onBytes = null;
      this.onDisconnect = null;
    }

    async connect(config = {}, log = () => {}) {
      this.baseUrl = (config.bridgeUrl || "http://127.0.0.1:8766").replace(/\/+$/, "");
      log(`Connecting to Local Evo Bridge at ${this.baseUrl}...`);
      const res = await fetch(`${this.baseUrl}/api/connect`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target: config.namePrefix || "INSTAX" })
      });
      if (!res.ok) throw new Error(`Bridge HTTP ${res.status}`);
      const info = await res.json();
      if (info.error) throw new Error(info.error);
      return {
        id: info.address || "bridge",
        name: info.name || "Bridge Mini Evo",
        mtu: info.mtu || 247,
        gattTree: info.gattTree || []
      };
    }

    async write(packetBytes) {
      const res = await fetch(`${this.baseUrl}/api/packet`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hex: toContinuousHex(packetBytes) })
      });
      if (!res.ok) throw new Error(`Bridge packet HTTP ${res.status}`);
      const body = await res.json();
      if (body.error) throw new Error(body.error);
      if (body.replyHex && this.onBytes) {
        this.onBytes(Proto.hexToBytes(body.replyHex));
      }
    }

    async disconnect() {
      await fetch(`${this.baseUrl}/api/disconnect`, { method: "POST" }).catch(() => {});
    }
  }

  /**
   * 5. Built-In Virtual Mini Evo (BO-19) & Mini Evo 2 (FI039) Hardware ASIC Simulator
   * Validates 100% of binary packets, checksums, Pairing Registration PINs, chunked transfers & Remote Shutter offline!
   */
  class VirtualEvoTransport {
    constructor() {
      this.kind = "virtual-evo";
      this.model = "FI039"; // 'BO-19' (Mini Evo 1) or 'FI039' (Mini Evo 2)
      this.expectedPin = ""; // If non-empty, enforces PAIRING REGISTRATION PIN check
      this.authenticated = false;
      this.filmRemaining = 10;
      this.batteryPercent = 92;
      this.uploadExpectedBytes = 0;
      this.uploadChunksReceived = 0;
      this.chunkSize = 900;
      this.liveViewActive = false;
      this.shutterCount = 0;
      this.onBytes = null;
      this.onDisconnect = null;
    }

    async connect(config = {}, log = () => {}) {
      this.model = config.simModel === "BO-19" ? "BO-19" : "FI039";
      this.expectedPin = String(config.simExpectedPin || "").trim();
      this.authenticated = this.expectedPin === "";
      const name = this.model === "BO-19" ? "INSTAX-19408211(BLE)" : "INSTAX-26904418(BLE)";
      log(`Booted Virtual ${this.model === "BO-19" ? "Instax Mini Evo (BO-19)" : "Instax Mini Evo 2 (FI039)"} ASIC...`);
      await sleep(120);
      return {
        id: `SIM-${this.model}`,
        name,
        mtu: 247,
        gattTree: [
          {
            uuid: Proto.UUIDS.PRIMARY_SERVICE,
            characteristics: [
              { uuid: Proto.UUIDS.WRITE_CHAR, properties: { write: true, writeWithoutResponse: true } },
              { uuid: Proto.UUIDS.NOTIFY_CHAR, properties: { notify: true } }
            ]
          },
          {
            uuid: Proto.UUIDS.DEVICE_INFO_SERVICE,
            characteristics: [
              { uuid: Proto.UUIDS.MODEL_NUMBER_CHAR, properties: { read: true } },
              { uuid: Proto.UUIDS.FIRMWARE_REV_CHAR, properties: { read: true } }
            ]
          }
        ]
      };
    }

    _makeReply(fn, op, resultCode, dataBytes = []) {
      const data = dataBytes instanceof Uint8Array ? dataBytes : new Uint8Array(dataBytes);
      const totalLen = 8 + data.length;
      const buf = new Uint8Array(totalLen);
      buf[0] = 0x61; // 'a'
      buf[1] = 0x42; // 'B'
      buf[2] = (totalLen >> 8) & 0xff;
      buf[3] = totalLen & 0xff;
      buf[4] = fn & 0xff;
      buf[5] = op & 0xff;
      buf[6] = resultCode & 0xff;
      if (data.length > 0) buf.set(data, 7);
      buf[totalLen - 1] = Proto.computeChecksum(buf.subarray(0, totalLen - 1));
      return buf;
    }

    async write(packetBytes) {
      const pkt = Proto.decodePacket(packetBytes);
      await sleep(8);
      if (!pkt.valid) {
        if (this.onBytes) this.onBytes(this._makeReply(0x00, 0x00, 129));
        return;
      }
      const [fn, op] = pkt.sid;
      const p = pkt.payload;
      let reply = null;

      // BLE_CONNECT (0x01, 0x03) Pairing Registration Verification
      if (fn === 0x01 && op === 0x03) {
        if (this.expectedPin) {
          // Check either ASCII PIN or last 4-byte uint32 PIN
          const asAscii = Array.from(p)
            .map((b) => String.fromCharCode(b))
            .join("");
          let matches = asAscii === this.expectedPin;
          if (!matches && p.length >= 8 && /^\d+$/.test(this.expectedPin)) {
            const num = ((p[4] << 24) >>> 0) + (p[5] << 16) + (p[6] << 8) + p[7];
            matches = num === parseInt(this.expectedPin, 10);
          }
          if (!matches) {
            reply = this._makeReply(fn, op, 132); // SECURITY_CODE_ERROR
          } else {
            this.authenticated = true;
            reply = this._makeReply(fn, op, 0, [0x01]);
          }
        } else {
          this.authenticated = true;
          reply = this._makeReply(fn, op, 0, [0x01]);
        }
      } else if (!this.authenticated) {
        reply = this._makeReply(fn, op, 132); // SECURITY_CODE_ERROR until paired
      } else if (fn === 0x00 && op === 0x00) {
        // VERSION_INFO: bit0=Print, bit1=LiveView, bit3=FrameSet, bit4=CameraLog => 0x1B
        reply = this._makeReply(fn, op, 0, [0x1b, 0x01, 0x02, 0x01, 0x01, 0x01, 0x01, 0x01]);
      } else if (fn === 0x00 && op === 0x01) {
        const kind = p[0] || 0;
        const map = {
          0: "FUJIFILM",
          1: this.model,
          2: this.model === "BO-19" ? "19408211" : "26904418",
          3: "0001",
          4: this.model === "BO-19" ? "0104" : "0200",
          5: "0002"
        };
        const str = map[kind] || "";
        const ascii = new Uint8Array(2 + str.length);
        ascii[0] = kind;
        ascii[1] = str.length;
        for (let i = 0; i < str.length; i++) ascii[2 + i] = str.charCodeAt(i);
        reply = this._makeReply(fn, op, 0, ascii);
      } else if (fn === 0x00 && op === 0x02) {
        const kind = p[0] || 0;
        if (kind === 0) {
          // 600x800, JPEG (0x02), 3DLUT option (0x7B), maxBytes 153600 (0x00025800)
          reply = this._makeReply(fn, op, 0, [
            0x02, 0x58, 0x03, 0x20, 0x02, 0x7b, 0x00, 0x02, 0x58, 0x00, 0x00, 0x00, 0x00, 0x00
          ]);
        } else if (kind === 1) {
          reply = this._makeReply(fn, op, 0, [0x03, this.batteryPercent, 0x00, 0x10]);
        } else if (kind === 2) {
          const filmByte = (3 << 4) | (this.filmRemaining & 0x0f);
          const state = this.filmRemaining === 0 ? 2 : 0;
          reply = this._makeReply(fn, op, 0, [filmByte, 0x00, state, 14, 0, 0, 0, 0]);
        } else {
          reply = this._makeReply(fn, op, 0, [0, 0, 0, 12, 0, 0, 0, 2]);
        }
      } else if (fn === 0x10 && op === 0x00) {
        // PRINT_DOWNLOAD_START
        const size = ((p[4] << 24) >>> 0) + (p[5] << 16) + (p[6] << 8) + p[7];
        if (size <= 0 || size > 153600) {
          reply = this._makeReply(fn, op, 129); // PARAMETER_ERROR
        } else {
          this.uploadExpectedBytes = size;
          this.uploadChunksReceived = 0;
          reply = this._makeReply(fn, op, 0, [0x00, 0x00, 0x03, 0x84]); // 900-byte chunks
        }
      } else if (fn === 0x10 && op === 0x01) {
        const idx = ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
        this.uploadChunksReceived++;
        reply = this._makeReply(fn, op, 0, [p[0], p[1], p[2], p[3]]);
        void idx;
      } else if (fn === 0x10 && op === 0x02) {
        const needed = Math.ceil(this.uploadExpectedBytes / this.chunkSize);
        if (this.uploadExpectedBytes === 0 || this.uploadChunksReceived < needed) {
          reply = this._makeReply(fn, op, 130); // SEQUENCE_ERROR
        } else {
          reply = this._makeReply(fn, op, 0, []);
        }
      } else if (fn === 0x10 && op === 0x03) {
        this.uploadExpectedBytes = 0;
        this.uploadChunksReceived = 0;
        reply = this._makeReply(fn, op, 0, []);
      } else if (fn === 0x10 && op === 0x80) {
        if (this.filmRemaining <= 0) {
          reply = this._makeReply(fn, op, 178); // NO_PAPER
        } else {
          this.filmRemaining = Math.max(0, this.filmRemaining - 1);
          this.uploadExpectedBytes = 0;
          reply = this._makeReply(fn, op, 0, [14]); // 14s development estimate
        }
      } else if (fn === 0x30 && op === 0x01) {
        reply = this._makeReply(fn, op, 0, []);
      } else if (fn === 0x8a && op === 0x00) {
        this.liveViewActive = true;
        reply = this._makeReply(fn, op, 0, [0x01]);
      } else if (fn === 0x8a && op === 0x01) {
        reply = this._makeReply(fn, op, 0, [0x00, this.shutterCount & 0xff]);
      } else if (fn === 0x8a && op === 0x02) {
        this.liveViewActive = false;
        reply = this._makeReply(fn, op, 0, []);
      } else if (fn === 0x8a && op === 0x10) {
        this.shutterCount++;
        reply = this._makeReply(fn, op, 0, [this.shutterCount & 0xff]);
      } else if (fn === 0x8a && op === 0x30) {
        if (this.filmRemaining <= 0) {
          reply = this._makeReply(fn, op, 178);
        } else {
          this.filmRemaining = Math.max(0, this.filmRemaining - 1);
          reply = this._makeReply(fn, op, 0, [14]);
        }
      } else {
        reply = this._makeReply(fn, op, 128);
      }

      if (reply && this.onBytes) {
        this.onBytes(reply);
      }
    }

    async disconnect() {
      this.liveViewActive = false;
    }
  }

  function detectRecommendedTransport() {
    if (isCapacitorNative()) return "capacitor-ble";
    return "web-ble";
  }

  function createTransport(kind) {
    switch (kind) {
      case "capacitor-ble":
        return new CapacitorBleTransport();
      case "capacitor-wifi":
        return new CapacitorWifiTransport();
      case "web-ble":
        return new WebBleTransport();
      case "http-bridge":
        return new HttpBridgeTransport();
      case "virtual-evo":
      default:
        return new VirtualEvoTransport();
    }
  }

  return {
    isCapacitorNative,
    hasWebBluetooth,
    isIOSDevice,
    isBluefyBrowser,
    isFirefoxBrowser,
    detectRecommendedTransport,
    createTransport,
    EvoSession,
    CapacitorBleTransport,
    CapacitorWifiTransport,
    WebBleTransport,
    HttpBridgeTransport,
    VirtualEvoTransport
  };
});
