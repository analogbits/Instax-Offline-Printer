import AppKit
import CoreBluetooth
import Foundation
import Network
import UniformTypeIdentifiers
import WebKit

private let capacitorBridgeJS = """
(function() {
  const callbacks = new Map();
  const listeners = new Map();
  let seq = 1;

  window._macBridgeResolve = function(id, ok, payload) {
    const entry = callbacks.get(id);
    if (!entry) return;
    callbacks.delete(id);
    if (ok) entry.resolve(payload);
    else entry.reject(new Error(typeof payload === 'string' ? payload : (payload && payload.message) || 'Native macOS bridge error'));
  };

  window._macBridgeEmit = function(eventKey, data) {
    const list = listeners.get(eventKey) || [];
    for (const fn of list) {
      try { fn(data); } catch (_) {}
    }
  };

  function callNative(plugin, method, args) {
    return new Promise((resolve, reject) => {
      const id = 'cb_' + (seq++);
      callbacks.set(id, { resolve, reject });
      window.webkit.messageHandlers.evoNative.postMessage({ id, plugin, method, args: args || {} });
    });
  }

  function makePlugin(pluginName, methods) {
    const obj = {
      addListener: async function(eventKey, fn) {
        if (!listeners.has(eventKey)) listeners.set(eventKey, []);
        listeners.get(eventKey).push(fn);
        return {
          remove: async function() {
            const arr = listeners.get(eventKey) || [];
            const idx = arr.indexOf(fn);
            if (idx !== -1) arr.splice(idx, 1);
          }
        };
      }
    };
    for (const m of methods) {
      obj[m] = (args) => callNative(pluginName, m, args);
    }
    return obj;
  }

  window.Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => 'macos',
    Plugins: {
      BluetoothLe: makePlugin('BluetoothLe', [
        'initialize', 'requestDevice', 'isBonded', 'createBond', 'connect',
        'requestConnectionPriority', 'getMtu', 'getServices',
        'startNotifications', 'stopNotifications', 'write', 'writeWithoutResponse', 'disconnect'
      ]),
      EvoWifiBridge: makePlugin('EvoWifiBridge', [
        'joinHotspot', 'connectTcp', 'writeTcp', 'disconnectTcp'
      ]),
      Filesystem: makePlugin('Filesystem', ['writeFile']),
      Share: makePlugin('Share', ['share'])
    }
  };
})();
"""

@MainActor
final class MacBridgeCoordinator: NSObject, WKScriptMessageHandler, WKUIDelegate, CBCentralManagerDelegate, CBPeripheralDelegate {
    weak var webView: WKWebView?
    weak var hostWindow: NSWindow?

    private var central: CBCentralManager!
    private var discovered: [(peripheral: CBPeripheral, name: String, rssi: Int)] = []
    private var peripheralsById: [String: CBPeripheral] = [:]
    private var characteristicsByKey: [String: CBCharacteristic] = [:]
    private var pendingConnectCallId: String?
    private var pendingServicesCallId: String?
    private var expectedServicesLeft: Int = 0
    private var stagedFiles: [String: Data] = [:]
    private var tcpConnection: NWConnection?
    private let tcpQueue = DispatchQueue(label: "com.analogbits.minievo.mactcp")

    override init() {
        super.init()
        central = CBCentralManager(delegate: self, queue: .main)
    }

    private func resolveJS(_ id: String, _ payload: Any = [:]) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else {
            webView?.evaluateJavaScript("window._macBridgeResolve('\(id)', true, {});", completionHandler: nil)
            return
        }
        webView?.evaluateJavaScript("window._macBridgeResolve('\(id)', true, \(json));", completionHandler: nil)
    }

    private func rejectJS(_ id: String, _ message: String) {
        let escaped = message
            .replacingOccurrences(of: "\\", with: "\\\\")
            .replacingOccurrences(of: "'", with: "\\'")
            .replacingOccurrences(of: "\n", with: " ")
        webView?.evaluateJavaScript("window._macBridgeResolve('\(id)', false, '\(escaped)');", completionHandler: nil)
    }

    private func emitJS(_ key: String, _ payload: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else { return }
        let safeKey = key.replacingOccurrences(of: "'", with: "\\'")
        webView?.evaluateJavaScript("window._macBridgeEmit('\(safeKey)', \(json));", completionHandler: nil)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any],
              let id = body["id"] as? String,
              let plugin = body["plugin"] as? String,
              let method = body["method"] as? String else { return }
        let args = (body["args"] as? [String: Any]) ?? [:]

        switch (plugin, method) {
        case ("BluetoothLe", "initialize"):
            resolveJS(id, [:])
        case ("BluetoothLe", "requestDevice"):
            handleBleRequestDevice(id: id, args: args)
        case ("BluetoothLe", "isBonded"):
            resolveJS(id, ["value": true])
        case ("BluetoothLe", "createBond"), ("BluetoothLe", "requestConnectionPriority"), ("BluetoothLe", "stopNotifications"):
            resolveJS(id, [:])
        case ("BluetoothLe", "connect"):
            handleBleConnect(id: id, args: args)
        case ("BluetoothLe", "getMtu"):
            let devId = (args["deviceId"] as? String) ?? ""
            let mtu = peripheralsById[devId]?.maximumWriteValueLength(for: .withoutResponse) ?? 182
            resolveJS(id, ["value": mtu + 3])
        case ("BluetoothLe", "getServices"):
            handleBleGetServices(id: id, args: args)
        case ("BluetoothLe", "startNotifications"):
            handleBleStartNotify(id: id, args: args)
        case ("BluetoothLe", "write"), ("BluetoothLe", "writeWithoutResponse"):
            handleBleWrite(id: id, args: args, withoutResponse: method == "writeWithoutResponse")
        case ("BluetoothLe", "disconnect"):
            if let devId = args["deviceId"] as? String, let p = peripheralsById[devId] {
                central.cancelPeripheralConnection(p)
            }
            resolveJS(id, [:])

        case ("EvoWifiBridge", "joinHotspot"):
            // On macOS users select Wi-Fi network in macOS Control Center or already joined
            resolveJS(id, ["bound": true])
        case ("EvoWifiBridge", "connectTcp"):
            handleTcpConnect(id: id, args: args)
        case ("EvoWifiBridge", "writeTcp"):
            handleTcpWrite(id: id, args: args)
        case ("EvoWifiBridge", "disconnectTcp"):
            tcpConnection?.cancel()
            tcpConnection = nil
            resolveJS(id, [:])

        case ("Filesystem", "writeFile"):
            let filename = (args["path"] as? String) ?? "MiniEvo-Export.bin"
            let b64 = (args["data"] as? String) ?? ""
            if let d = Data(base64Encoded: b64) {
                stagedFiles[filename] = d
                resolveJS(id, ["uri": filename])
            } else {
                rejectJS(id, "Invalid base64 file data")
            }

        case ("Share", "share"):
            let uri = (args["url"] as? String) ?? (args["title"] as? String) ?? "MiniEvo-Export.jpg"
            guard let data = stagedFiles[uri] else {
                rejectJS(id, "Staged file not found")
                return
            }
            let panel = NSSavePanel()
            panel.nameFieldStringValue = (uri as NSString).lastPathComponent
            panel.canCreateDirectories = true
            let finish: (NSApplication.ModalResponse) -> Void = { resp in
                if resp == .OK, let outURL = panel.url {
                    do {
                        try data.write(to: outURL)
                        self.stagedFiles.removeValue(forKey: uri)
                        self.resolveJS(id, [:])
                    } catch {
                        self.rejectJS(id, error.localizedDescription)
                    }
                } else {
                    self.resolveJS(id, [:])
                }
            }
            if let win = hostWindow {
                panel.beginSheetModal(for: win, completionHandler: finish)
            } else {
                finish(panel.runModal())
            }

        default:
            resolveJS(id, [:])
        }
    }

    private func handleBleRequestDevice(id: String, args: [String: Any]) {
        guard central.state == .poweredOn else {
            rejectJS(id, "macOS Bluetooth is turned OFF or permission was denied in System Settings -> Privacy & Security -> Bluetooth.")
            return
        }
        let prefix = ((args["namePrefix"] as? String) ?? "").uppercased()
        discovered.removeAll()
        central.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])

        DispatchQueue.main.asyncAfter(deadline: .now() + 2.8) { [weak self] in
            guard let self = self else { return }
            self.central.stopScan()
            let matches = self.discovered
                .filter { prefix.isEmpty || $0.name.uppercased().contains(prefix) || $0.name.uppercased().hasPrefix("INSTAX") }
                .sorted { $0.rssi > $1.rssi }

            if matches.isEmpty {
                self.rejectJS(id, "No Mini Evo / Mini Evo 2 camera found. Put your camera in BLUETOOTH SETTINGS -> PAIRING REGISTRATION (and turn off Bluetooth on your phone).")
                return
            }

            let alert = NSAlert()
            alert.messageText = "Select Instax Mini Evo / Mini Evo 2"
            alert.informativeText = "Choose your nearby camera (sorted by Bluetooth signal strength):"
            alert.addButton(withTitle: "Connect")
            alert.addButton(withTitle: "Cancel")

            let popup = NSPopUpButton(frame: NSRect(x: 0, y: 0, width: 320, height: 28), pullsDown: false)
            for item in matches {
                popup.addItem(withTitle: "\(item.name)  (\(item.rssi) dBm)")
            }
            alert.accessoryView = popup

            let resp = alert.runModal()
            if resp == .alertFirstButtonReturn {
                let idx = max(0, popup.indexOfSelectedItem)
                let chosen = matches[idx]
                let devId = chosen.peripheral.identifier.uuidString
                self.peripheralsById[devId] = chosen.peripheral
                self.resolveJS(id, ["deviceId": devId, "name": chosen.name])
            } else {
                self.rejectJS(id, "Camera selection cancelled.")
            }
        }
    }

    private func handleBleConnect(id: String, args: [String: Any]) {
        guard let devId = args["deviceId"] as? String, let p = peripheralsById[devId] else {
            rejectJS(id, "Unknown peripheral deviceId")
            return
        }
        pendingConnectCallId = id
        p.delegate = self
        central.connect(p, options: nil)
    }

    private func handleBleGetServices(id: String, args: [String: Any]) {
        guard let devId = args["deviceId"] as? String, let p = peripheralsById[devId] else {
            resolveJS(id, ["services": []])
            return
        }
        var out: [[String: Any]] = []
        for s in p.services ?? [] {
            let chars: [[String: Any]] = (s.characteristics ?? []).map { c in
                [
                    "uuid": Self.normalizeUUID(c.uuid),
                    "properties": [
                        "read": c.properties.contains(.read),
                        "write": c.properties.contains(.write),
                        "writeWithoutResponse": c.properties.contains(.writeWithoutResponse),
                        "notify": c.properties.contains(.notify)
                    ]
                ]
            }
            out.append(["uuid": Self.normalizeUUID(s.uuid), "characteristics": chars])
        }
        resolveJS(id, ["services": out])
    }

    private func handleBleStartNotify(id: String, args: [String: Any]) {
        guard let devId = args["deviceId"] as? String,
              let svc = (args["service"] as? String)?.lowercased(),
              let chr = (args["characteristic"] as? String)?.lowercased(),
              let p = peripheralsById[devId],
              let c = characteristicsByKey["\(devId)|\(svc)|\(chr)"] else {
            rejectJS(id, "Notify characteristic not found on camera")
            return
        }
        p.setNotifyValue(true, for: c)
        resolveJS(id, [:])
    }

    private func handleBleWrite(id: String, args: [String: Any], withoutResponse: Bool) {
        guard let devId = args["deviceId"] as? String,
              let svc = (args["service"] as? String)?.lowercased(),
              let chr = (args["characteristic"] as? String)?.lowercased(),
              let hex = args["value"] as? String,
              let p = peripheralsById[devId],
              let c = characteristicsByKey["\(devId)|\(svc)|\(chr)"] else {
            rejectJS(id, "Write characteristic not connected")
            return
        }
        let data = Data(MiniEvoProtocol.hexToBytes(hex))
        let canNoResp = c.properties.contains(.writeWithoutResponse)
        p.writeValue(data, for: c, type: (withoutResponse && canNoResp) ? .withoutResponse : .withResponse)
        resolveJS(id, [:])
    }

    private func handleTcpConnect(id: String, args: [String: Any]) {
        let host = (args["host"] as? String) ?? "192.168.0.251"
        let portNum = UInt16((args["port"] as? Int) ?? 8080)
        guard let port = NWEndpoint.Port(rawValue: portNum) else {
            rejectJS(id, "Invalid TCP port")
            return
        }
        tcpConnection?.cancel()
        let conn = NWConnection(host: NWEndpoint.Host(host), port: port, using: .tcp)
        tcpConnection = conn
        nonisolated(unsafe) var settled = false
        conn.stateUpdateHandler = { [weak self] st in
            switch st {
            case .ready:
                if !settled {
                    settled = true
                    Task { @MainActor in
                        self?.startTcpReceiveLoop(conn)
                        self?.resolveJS(id, ["connected": true])
                    }
                }
            case .failed(let err):
                if !settled {
                    settled = true
                    Task { @MainActor in
                        self?.rejectJS(id, err.localizedDescription)
                    }
                }
            default: break
            }
        }
        conn.start(queue: tcpQueue)
    }

    private func startTcpReceiveLoop(_ conn: NWConnection) {
        conn.receive(minimumIncompleteLength: 1, maximumLength: 4096) { [weak self] data, _, isComplete, err in
            if let d = data, !d.isEmpty {
                let hex = MiniEvoProtocol.bytesToHex(d)
                Task { @MainActor in
                    self?.emitJS("tcpData", ["hex": hex])
                }
            }
            if err == nil && !isComplete {
                Task { @MainActor in
                    self?.startTcpReceiveLoop(conn)
                }
            }
        }
    }

    private func handleTcpWrite(id: String, args: [String: Any]) {
        guard let conn = tcpConnection, let hex = args["hex"] as? String else {
            rejectJS(id, "TCP socket not connected")
            return
        }
        let payload = Data(MiniEvoProtocol.hexToBytes(hex))
        conn.send(content: payload, completion: .contentProcessed { [weak self] err in
            Task { @MainActor in
                if let e = err { self?.rejectJS(id, e.localizedDescription) }
                else { self?.resolveJS(id, [:]) }
            }
        })
    }

    nonisolated private static func normalizeUUID(_ uuid: CBUUID) -> String {
        let raw = uuid.uuidString.lowercased()
        if raw.count == 4 { return "0000\(raw)-0000-1000-8000-00805f9b34fb" }
        return raw
    }

    // MARK: CoreBluetooth Delegates
    nonisolated func centralManagerDidUpdateState(_ central: CBCentralManager) {}

    nonisolated func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
        let advName = (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? peripheral.name ?? ""
        guard !advName.isEmpty else { return }
        nonisolated(unsafe) let p = peripheral
        let rssiVal = RSSI.intValue
        Task { @MainActor in
            if !self.discovered.contains(where: { $0.peripheral.identifier == p.identifier }) {
                self.discovered.append((p, advName, rssiVal))
            }
        }
    }

    nonisolated func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        nonisolated(unsafe) let p = peripheral
        Task { @MainActor in
            p.discoverServices(nil)
        }
    }

    nonisolated func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        let msg = error?.localizedDescription ?? "GATT connection failed"
        Task { @MainActor in
            if let callId = self.pendingConnectCallId {
                self.pendingConnectCallId = nil
                self.rejectJS(callId, msg)
            }
        }
    }

    nonisolated func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        let devId = peripheral.identifier.uuidString
        Task { @MainActor in
            self.emitJS("disconnected|\(devId)", [:])
        }
    }

    nonisolated func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        nonisolated(unsafe) let p = peripheral
        Task { @MainActor in
            let services = p.services ?? []
            if services.isEmpty {
                if let callId = self.pendingConnectCallId {
                    self.pendingConnectCallId = nil
                    self.resolveJS(callId, [:])
                }
                return
            }
            self.expectedServicesLeft = services.count
            for s in services {
                p.discoverCharacteristics(nil, for: s)
            }
        }
    }

    nonisolated func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        nonisolated(unsafe) let p = peripheral
        nonisolated(unsafe) let s = service
        Task { @MainActor in
            let devId = p.identifier.uuidString
            let svcUUID = Self.normalizeUUID(s.uuid)
            for c in s.characteristics ?? [] {
                let chrUUID = Self.normalizeUUID(c.uuid)
                self.characteristicsByKey["\(devId)|\(svcUUID)|\(chrUUID)"] = c
            }
            self.expectedServicesLeft -= 1
            if self.expectedServicesLeft <= 0, let callId = self.pendingConnectCallId {
                self.pendingConnectCallId = nil
                self.resolveJS(callId, [:])
            }
        }
    }

    nonisolated func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        guard let val = characteristic.value, !val.isEmpty else { return }
        let devId = peripheral.identifier.uuidString
        let svcUUID = characteristic.service.map { Self.normalizeUUID($0.uuid) } ?? MiniEvoProtocol.serviceUUID.uuidString.lowercased()
        let chrUUID = Self.normalizeUUID(characteristic.uuid)
        let hex = MiniEvoProtocol.bytesToHex(val)
        Task { @MainActor in
            self.emitJS("notification|\(devId)|\(svcUUID)|\(chrUUID)", ["value": hex])
        }
    }

    // MARK: Native Finder File Picker for <input type="file">
    func webView(
        _ webView: WKWebView,
        runOpenPanelWith parameters: WKOpenPanelParameters,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping ([URL]?) -> Void
    ) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.allowedContentTypes = [.image, .jpeg, .png, .heic, .tiff, .webP]
        if let win = hostWindow {
            panel.beginSheetModal(for: win) { resp in
                completionHandler(resp == .OK ? panel.urls : nil)
            }
        } else {
            completionHandler(panel.runModal() == .OK ? panel.urls : nil)
        }
    }
}

@MainActor
final class MiniEvoAppDelegate: NSObject, NSApplicationDelegate {
    var window: NSWindow!
    var webView: WKWebView!
    let coordinator = MacBridgeCoordinator()

    func applicationDidFinishLaunching(_ notification: Notification) {
        setupMainMenu()

        let contentConfig = WKWebViewConfiguration()
        let userController = WKUserContentController()
        userController.addUserScript(WKUserScript(source: capacitorBridgeJS, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        userController.add(coordinator, name: "evoNative")
        contentConfig.userContentController = userController
        contentConfig.preferences.setValue(true, forKey: "allowFileAccessFromFileURLs")

        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1120, height: 800),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.minSize = NSSize(width: 860, height: 660)
        window.title = "Mini Evo Printer — Instax Mini Evo & Mini Evo 2 Offline Studio (v2.2.0)"
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = NSColor(calibratedRed: 0.06, green: 0.07, blue: 0.08, alpha: 1.0)
        window.center()

        webView = WKWebView(frame: window.contentView!.bounds, configuration: contentConfig)
        webView.autoresizingMask = [.width, .height]
        webView.uiDelegate = coordinator
        webView.setValue(false, forKey: "drawsBackground")
        window.contentView?.addSubview(webView)

        coordinator.webView = webView
        coordinator.hostWindow = window

        if let resURL = Bundle.main.resourceURL?.appendingPathComponent("www/index.html"),
           FileManager.default.fileExists(atPath: resURL.path) {
            webView.loadFileURL(resURL, allowingReadAccessTo: resURL.deletingLastPathComponent())
        } else {
            let fallback = URL(fileURLWithPath: FileManager.default.currentDirectoryPath).appendingPathComponent("../www/index.html")
            webView.loadFileURL(fallback, allowingReadAccessTo: fallback.deletingLastPathComponent())
        }

        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }

    private func setupMainMenu() {
        let mainMenu = NSMenu()

        let appItem = NSMenuItem()
        mainMenu.addItem(appItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "About Mini Evo Printer", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Quit Mini Evo Printer", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu

        let fileItem = NSMenuItem()
        mainMenu.addItem(fileItem)
        let fileMenu = NSMenu(title: "Studio")
        fileMenu.addItem(withTitle: "Pick Photo(s)...", action: #selector(triggerPickPhotos), keyEquivalent: "o")
        fileMenu.addItem(withTitle: "Pull Lever to Print", action: #selector(triggerPrint), keyEquivalent: "p")
        fileMenu.addItem(withTitle: "Full-Res microSD Exporter", action: #selector(triggerSdTab), keyEquivalent: "e")
        fileMenu.addItem(NSMenuItem.separator())
        fileMenu.addItem(withTitle: "Connect & BLE Protocol Probe", action: #selector(triggerProbeTab), keyEquivalent: "d")
        fileMenu.addItem(withTitle: "Test Virtual Mini Evo 2 Simulator", action: #selector(triggerSimulator), keyEquivalent: "t")
        fileItem.submenu = fileMenu

        let helpItem = NSMenuItem()
        mainMenu.addItem(helpItem)
        let helpMenu = NSMenu(title: "Help")
        helpMenu.addItem(withTitle: "Mini Evo & Mini Evo 2 Offline Guide", action: #selector(triggerGuideTab), keyEquivalent: "?")
        helpItem.submenu = helpMenu

        NSApp.mainMenu = mainMenu
    }

    @objc private func triggerPickPhotos() {
        webView?.evaluateJavaScript("document.getElementById('inpPhotoFiles').click();", completionHandler: nil)
    }
    @objc private func triggerPrint() {
        webView?.evaluateJavaScript("document.getElementById('btnPrintLever').click();", completionHandler: nil)
    }
    @objc private func triggerSdTab() {
        webView?.evaluateJavaScript("window.switchEvoTab && window.switchEvoTab('sdcard');", completionHandler: nil)
    }
    @objc private func triggerProbeTab() {
        webView?.evaluateJavaScript("window.switchEvoTab && window.switchEvoTab('probe');", completionHandler: nil)
    }
    @objc private func triggerSimulator() {
        webView?.evaluateJavaScript("window.tryVirtualEvoSimulator && window.tryVirtualEvoSimulator();", completionHandler: nil)
    }
    @objc private func triggerGuideTab() {
        webView?.evaluateJavaScript("window.switchEvoTab && window.switchEvoTab('guide');", completionHandler: nil)
    }
}

@main
struct MiniEvoMacMain {
    static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.regular)
        let delegate = MiniEvoAppDelegate()
        app.delegate = delegate
        app.run()
    }
}
