import AppKit
import CoreBluetooth
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

public enum MiniEvoProtocol {
    public static let serviceUUID = CBUUID(string: "70954782-2d83-473d-9e5f-81e1d02d5273")
    public static let writeUUID   = CBUUID(string: "70954783-2d83-473d-9e5f-81e1d02d5273")
    public static let notifyUUID  = CBUUID(string: "70954784-2d83-473d-9e5f-81e1d02d5273")

    public static func computeChecksum(_ bytes: [UInt8]) -> UInt8 {
        var sum = 0
        for b in bytes { sum = (sum + Int(b)) & 0xFF }
        return UInt8((255 - sum) & 0xFF)
    }

    public static func encodePacket(fn: UInt8, op: UInt8, payload: [UInt8] = []) -> Data {
        let totalLen = 7 + payload.count
        var buf = [UInt8]()
        buf.reserveCapacity(totalLen)
        buf.append(0x41) // 'A'
        buf.append(0x62) // 'b'
        buf.append(UInt8((totalLen >> 8) & 0xFF))
        buf.append(UInt8(totalLen & 0xFF))
        buf.append(fn)
        buf.append(op)
        buf.append(contentsOf: payload)
        buf.append(computeChecksum(buf))
        return Data(buf)
    }

    public struct DecodedReply: Sendable {
        public let fn: UInt8
        public let op: UInt8
        public let resultCode: UInt8
        public let payload: Data
        public var ok: Bool { resultCode == 0 }

        public var resultDescription: String {
            switch resultCode {
            case 0: return "OK"
            case 1: return "PRINTER_BUSY"
            case 2: return "CAMERA_BUSY (Exit camera LCD settings menu back to shooting screen)"
            case 128: return "SID_NOT_SUPPORTED"
            case 129: return "PARAMETER_ERROR"
            case 130: return "SEQUENCE_ERROR"
            case 131: return "OTHER_USED_ERROR"
            case 132: return "SECURITY_CODE_ERROR (Enter PAIRING REGISTRATION on camera and verify PIN)"
            case 144: return "LOW_POWER_ERROR (Charge battery >20%)"
            case 176: return "CAMERA_COVER_OPEN"
            case 177, 178: return "CAMERA_NO_FILM"
            case 179: return "CAMERA_IMAGE_ERROR"
            default: return "CODE_\(resultCode)"
            }
        }
    }

    public static func decodeReply(_ data: Data) throws -> DecodedReply {
        let b = [UInt8](data)
        guard b.count >= 8, b[0] == 0x61, b[1] == 0x42 else {
            throw NSError(domain: "MiniEvoProtocol", code: 1, userInfo: [NSLocalizedDescriptionKey: "Invalid reply header"])
        }
        let declared = (Int(b[2]) << 8) | Int(b[3])
        guard b.count >= declared, declared >= 8 else {
            throw NSError(domain: "MiniEvoProtocol", code: 2, userInfo: [NSLocalizedDescriptionKey: "Incomplete reply packet"])
        }
        let frame = Array(b[0..<declared])
        let expected = computeChecksum(Array(frame[0..<(declared - 1)]))
        guard expected == frame[declared - 1] else {
            throw NSError(domain: "MiniEvoProtocol", code: 3, userInfo: [NSLocalizedDescriptionKey: "Reply checksum mismatch"])
        }
        let payload = declared > 8 ? Data(frame[7..<(declared - 1)]) : Data()
        return DecodedReply(fn: frame[4], op: frame[5], resultCode: frame[6], payload: payload)
    }

    public static func buildBleConnectPayload(pin: String = "", tokenHex: String = "45564F31") -> [UInt8] {
        var token = hexToBytes(tokenHex)
        while token.count < 4 { token.append(0) }
        var out = Array(token.prefix(4))
        let pinVal = UInt32(pin.trimmingCharacters(in: .whitespacesAndNewlines)) ?? 0
        out.append(UInt8((pinVal >> 24) & 0xFF))
        out.append(UInt8((pinVal >> 16) & 0xFF))
        out.append(UInt8((pinVal >> 8) & 0xFF))
        out.append(UInt8(pinVal & 0xFF))
        return out
    }

    public static func hexToBytes(_ hex: String) -> [UInt8] {
        let clean = hex.filter { $0.isHexDigit }
        var out = [UInt8]()
        var i = clean.startIndex
        while i < clean.endIndex {
            let next = clean.index(i, offsetBy: 2, limitedBy: clean.endIndex) ?? clean.endIndex
            if let v = UInt8(clean[i..<next], radix: 16) { out.append(v) }
            i = next
        }
        return out
    }

    public static func bytesToHex(_ data: Data) -> String {
        data.map { String(format: "%02x", $0) }.joined()
    }
}

public final class VirtualMiniEvoSimulator: @unchecked Sendable {
    public var model: String
    public var expectedPin: String
    public var authenticated: Bool
    public var filmRemaining: Int = 10
    public var batteryPercent: Int = 94
    private var expectedUploadSize: Int = 0
    private var chunksReceived: Int = 0
    private var shutterCount: UInt8 = 0

    public init(model: String = "FI039", expectedPin: String = "") {
        self.model = (model == "BO-19") ? "BO-19" : "FI039"
        self.expectedPin = expectedPin.trimmingCharacters(in: .whitespacesAndNewlines)
        self.authenticated = self.expectedPin.isEmpty
    }

    public var deviceName: String {
        model == "BO-19" ? "INSTAX-19408211(BLE)" : "INSTAX-26904418(BLE)"
    }

    private func makeReply(fn: UInt8, op: UInt8, code: UInt8, payload: [UInt8] = []) -> Data {
        let len = 8 + payload.count
        var buf: [UInt8] = [0x61, 0x42, UInt8((len >> 8) & 0xFF), UInt8(len & 0xFF), fn, op, code]
        buf.append(contentsOf: payload)
        buf.append(MiniEvoProtocol.computeChecksum(buf))
        return Data(buf)
    }

    public func handlePacket(_ raw: Data) -> Data {
        let b = [UInt8](raw)
        guard b.count >= 7, b[0] == 0x41, b[1] == 0x62 else {
            return makeReply(fn: 0, op: 0, code: 129)
        }
        let len = (Int(b[2]) << 8) | Int(b[3])
        guard b.count >= len, len >= 7 else { return makeReply(fn: 0, op: 0, code: 129) }
        let fn = b[4], op = b[5]
        let payload = len > 7 ? Array(b[6..<(len - 1)]) : []

        if fn == 0x01 && op == 0x03 {
            if !expectedPin.isEmpty {
                let ascii = String(bytes: payload, encoding: .ascii)?.trimmingCharacters(in: CharacterSet(charactersIn: "\0")) ?? ""
                var ok = (ascii == expectedPin)
                if !ok, payload.count >= 8, let pinInt = UInt32(expectedPin) {
                    let got = (UInt32(payload[4]) << 24) | (UInt32(payload[5]) << 16) | (UInt32(payload[6]) << 8) | UInt32(payload[7])
                    ok = (got == pinInt)
                }
                if !ok { return makeReply(fn: fn, op: op, code: 132) }
            }
            authenticated = true
            return makeReply(fn: fn, op: op, code: 0, payload: [0x01])
        }
        if !authenticated { return makeReply(fn: fn, op: op, code: 132) }

        if fn == 0x00 && op == 0x00 {
            return makeReply(fn: fn, op: op, code: 0, payload: [0x1B, 1, 2, 1, 1, 1, 1, 1])
        }
        if fn == 0x00 && op == 0x01 {
            let kind = payload.first ?? 0
            let str: String
            switch kind {
            case 0: str = "FUJIFILM"
            case 1: str = model
            case 2: str = (model == "BO-19") ? "19408211" : "26904418"
            case 4: str = (model == "BO-19") ? "0104" : "0200"
            default: str = "0001"
            }
            let ascii = Array(str.utf8)
            return makeReply(fn: fn, op: op, code: 0, payload: [kind, UInt8(ascii.count)] + ascii)
        }
        if fn == 0x00 && op == 0x02 {
            let kind = payload.first ?? 0
            if kind == 0 {
                return makeReply(fn: fn, op: op, code: 0, payload: [0x02, 0x58, 0x03, 0x20, 0x02, 0x7B, 0x00, 0x02, 0x58, 0x00, 0, 0, 0, 0])
            } else if kind == 1 {
                return makeReply(fn: fn, op: op, code: 0, payload: [0x03, UInt8(batteryPercent), 0x00, 0x10])
            } else {
                let fb = UInt8((3 << 4) | (filmRemaining & 0x0F))
                return makeReply(fn: fn, op: op, code: 0, payload: [fb, 0x00, filmRemaining == 0 ? 2 : 0, 14, 0, 0, 0, 0])
            }
        }
        if fn == 0x10 && op == 0x00 {
            guard payload.count >= 8 else { return makeReply(fn: fn, op: op, code: 129) }
            let sz = (Int(payload[4]) << 24) | (Int(payload[5]) << 16) | (Int(payload[6]) << 8) | Int(payload[7])
            guard sz > 0 && sz <= 153600 else { return makeReply(fn: fn, op: op, code: 129) }
            expectedUploadSize = sz
            chunksReceived = 0
            return makeReply(fn: fn, op: op, code: 0, payload: [0x00, 0x00, 0x03, 0x84]) // 900B
        }
        if fn == 0x10 && op == 0x01 {
            guard payload.count >= 904 else { return makeReply(fn: fn, op: op, code: 130) }
            chunksReceived += 1
            return makeReply(fn: fn, op: op, code: 0, payload: Array(payload[0..<4]))
        }
        if fn == 0x10 && op == 0x02 {
            return makeReply(fn: fn, op: op, code: expectedUploadSize > 0 ? 0 : 130)
        }
        if fn == 0x10 && op == 0x03 {
            expectedUploadSize = 0
            chunksReceived = 0
            return makeReply(fn: fn, op: op, code: 0)
        }
        if fn == 0x10 && op == 0x80 {
            guard filmRemaining > 0 else { return makeReply(fn: fn, op: op, code: 178) }
            filmRemaining -= 1
            expectedUploadSize = 0
            return makeReply(fn: fn, op: op, code: 0, payload: [14])
        }
        if fn == 0x8A && op == 0x10 {
            shutterCount &+= 1
            return makeReply(fn: fn, op: op, code: 0, payload: [shutterCount])
        }
        if fn == 0x8A && op == 0x30 {
            guard filmRemaining > 0 else { return makeReply(fn: fn, op: op, code: 178) }
            filmRemaining -= 1
            return makeReply(fn: fn, op: op, code: 0, payload: [14])
        }
        return makeReply(fn: fn, op: op, code: 0)
    }
}

public enum MiniEvoImageEngine {
    public static func renderScaledBaselineJPEG(
        inputURL: URL,
        targetWidth: Int,
        targetHeight: Int,
        maxBytes: Int? = nil,
        fujifilmModelTag: String? = nil
    ) throws -> Data {
        guard let nsImg = NSImage(contentsOf: inputURL),
              let cgSrc = nsImg.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
            throw NSError(domain: "MiniEvoImage", code: 1, userInfo: [NSLocalizedDescriptionKey: "Could not load image at \(inputURL.path)"])
        }

        let cs = CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()
        guard let ctx = CGContext(
            data: nil,
            width: targetWidth,
            height: targetHeight,
            bitsPerComponent: 8,
            bytesPerRow: 0,
            space: cs,
            bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue
        ) else {
            throw NSError(domain: "MiniEvoImage", code: 2, userInfo: [NSLocalizedDescriptionKey: "Failed to allocate sRGB bitmap context"])
        }

        ctx.interpolationQuality = .high
        ctx.setFillColor(CGColor(red: 0.07, green: 0.07, blue: 0.09, alpha: 1.0))
        ctx.fill(CGRect(x: 0, y: 0, width: targetWidth, height: targetHeight))

        // Aspect-fill crop (center)
        let sw = CGFloat(cgSrc.width)
        let sh = CGFloat(cgSrc.height)
        let tw = CGFloat(targetWidth)
        let th = CGFloat(targetHeight)
        let scale = max(tw / sw, th / sh)
        let dw = sw * scale
        let dh = sh * scale
        let dx = (tw - dw) / 2.0
        let dy = (th - dh) / 2.0
        ctx.draw(cgSrc, in: CGRect(x: dx, y: dy, width: dw, height: dh))

        guard let outCG = ctx.makeImage() else {
            throw NSError(domain: "MiniEvoImage", code: 3, userInfo: [NSLocalizedDescriptionKey: "Failed to rasterize output image"])
        }

        func encodeAtQuality(_ q: Double) -> Data? {
            let mData = NSMutableData()
            guard let dest = CGImageDestinationCreateWithData(mData, UTType.jpeg.identifier as CFString, 1, nil) else {
                return nil
            }
            var props: [CFString: Any] = [
                kCGImageDestinationLossyCompressionQuality: q,
                kCGImagePropertyJFIFIsProgressive: false
            ]
            if let model = fujifilmModelTag {
                props[kCGImagePropertyTIFFDictionary] = [
                    kCGImagePropertyTIFFMake: "FUJIFILM",
                    kCGImagePropertyTIFFModel: model,
                    kCGImagePropertyTIFFOrientation: 1,
                    kCGImagePropertyTIFFSoftware: "MiniEvoOffline 2.2"
                ]
                props[kCGImagePropertyExifDictionary] = [
                    kCGImagePropertyExifColorSpace: 1,
                    kCGImagePropertyExifPixelXDimension: targetWidth,
                    kCGImagePropertyExifPixelYDimension: targetHeight
                ]
            }
            CGImageDestinationAddImage(dest, outCG, props as CFDictionary)
            guard CGImageDestinationFinalize(dest) else { return nil }
            return mData as Data
        }

        guard var best = encodeAtQuality(0.92) else {
            throw NSError(domain: "MiniEvoImage", code: 4, userInfo: [NSLocalizedDescriptionKey: "JPEG encoder failed"])
        }
        if let cap = maxBytes, best.count > cap {
            var lo = 0.25, hi = 0.90
            for _ in 0..<6 {
                let mid = (lo + hi) / 2.0
                if let cand = encodeAtQuality(mid), cand.count <= cap {
                    best = cand
                    lo = mid
                } else {
                    hi = mid
                }
            }
        }
        return best
    }
}

public final class MiniEvoBleSyncClient: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate, @unchecked Sendable {
    private var central: CBCentralManager!
    private var cbQueue = DispatchQueue(label: "com.analogbits.minievo.ble")
    private var discovered: [(peripheral: CBPeripheral, name: String, rssi: Int)] = []
    private var activePeripheral: CBPeripheral?
    private var writeChar: CBCharacteristic?
    private var notifyChar: CBCharacteristic?
    private var rxBuffer = Data()

    private let stateSem = DispatchSemaphore(value: 0)
    private let connectSem = DispatchSemaphore(value: 0)
    private let rxSem = DispatchSemaphore(value: 0)
    private var connectError: Error?

    public override init() {
        super.init()
        central = CBCentralManager(delegate: self, queue: cbQueue)
    }

    public func waitUntilPoweredOn(timeout: TimeInterval = 5.0) throws {
        if central.state == .poweredOn { return }
        _ = stateSem.wait(timeout: .now() + timeout)
        guard central.state == .poweredOn else {
            throw NSError(domain: "MiniEvoBLE", code: 10, userInfo: [NSLocalizedDescriptionKey: "Bluetooth is not powered on or permission was denied."])
        }
    }

    public func scan(timeout: TimeInterval = 4.0, prefix: String = "INSTAX") throws -> [(name: String, id: String, rssi: Int)] {
        try waitUntilPoweredOn()
        discovered.removeAll()
        central.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
        Thread.sleep(forTimeInterval: timeout)
        central.stopScan()
        let up = prefix.uppercased()
        return discovered
            .filter { up.isEmpty || $0.name.uppercased().contains(up) }
            .sorted { $0.rssi > $1.rssi }
            .map { ($0.name, $0.peripheral.identifier.uuidString, $0.rssi) }
    }

    public func connect(targetPrefix: String = "INSTAX", timeout: TimeInterval = 6.0) throws -> String {
        try waitUntilPoweredOn()
        discovered.removeAll()
        central.scanForPeripherals(withServices: nil, options: nil)
        Thread.sleep(forTimeInterval: 3.5)
        central.stopScan()

        let up = targetPrefix.uppercased()
        guard let best = discovered
            .filter({ $0.name.uppercased().contains(up) || $0.name.uppercased().hasPrefix("INSTAX") })
            .sorted(by: { $0.rssi > $1.rssi })
            .first else {
            throw NSError(domain: "MiniEvoBLE", code: 11, userInfo: [NSLocalizedDescriptionKey: "No Mini Evo / Evo 2 camera found matching '\(targetPrefix)'. Ensure PAIRING REGISTRATION is active on the camera."])
        }

        activePeripheral = best.peripheral
        best.peripheral.delegate = self
        connectError = nil
        central.connect(best.peripheral, options: nil)
        if connectSem.wait(timeout: .now() + timeout) == .timedOut {
            throw NSError(domain: "MiniEvoBLE", code: 12, userInfo: [NSLocalizedDescriptionKey: "Timed out connecting GATT to \(best.name)"])
        }
        if let err = connectError { throw err }
        Thread.sleep(forTimeInterval: 0.25)
        return best.name
    }

    public func sendPacket(_ pkt: Data, timeout: TimeInterval = 5.0) throws -> Data {
        guard let p = activePeripheral, let wc = writeChar else {
            throw NSError(domain: "MiniEvoBLE", code: 13, userInfo: [NSLocalizedDescriptionKey: "BLE characteristic not connected"])
        }
        cbQueue.sync { rxBuffer.removeAll() }
        while rxSem.wait(timeout: .now()) == .success {}

        let bytes = [UInt8](pkt)
        let sliceSize = 182
        let writeType: CBCharacteristicWriteType = wc.properties.contains(.writeWithoutResponse) ? .withoutResponse : .withResponse
        var offset = 0
        while offset < bytes.count {
            let end = min(bytes.count, offset + sliceSize)
            p.writeValue(Data(bytes[offset..<end]), for: wc, type: writeType)
            offset = end
            if bytes.count > sliceSize { Thread.sleep(forTimeInterval: 0.015) }
        }

        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            var completeFrame: Data?
            cbQueue.sync {
                if rxBuffer.count >= 4 && rxBuffer[0] == 0x61 && rxBuffer[1] == 0x42 {
                    let need = (Int(rxBuffer[2]) << 8) | Int(rxBuffer[3])
                    if rxBuffer.count >= need {
                        completeFrame = rxBuffer.subdata(in: 0..<need)
                        rxBuffer.removeSubrange(0..<need)
                    }
                }
            }
            if let f = completeFrame { return f }
            _ = rxSem.wait(timeout: .now() + 0.2)
        }
        throw NSError(domain: "MiniEvoBLE", code: 14, userInfo: [NSLocalizedDescriptionKey: "Timed out waiting for camera BLE notification"])
    }

    public func disconnect() {
        if let p = activePeripheral {
            central.cancelPeripheralConnection(p)
            activePeripheral = nil
        }
    }

    public func centralManagerDidUpdateState(_ central: CBCentralManager) {
        if central.state == .poweredOn { stateSem.signal() }
    }

    public func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
        let advName = (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? peripheral.name ?? ""
        guard !advName.isEmpty else { return }
        if !discovered.contains(where: { $0.peripheral.identifier == peripheral.identifier }) {
            discovered.append((peripheral, advName, RSSI.intValue))
        }
    }

    public func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        peripheral.discoverServices([MiniEvoProtocol.serviceUUID])
    }

    public func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        connectError = error ?? NSError(domain: "MiniEvoBLE", code: 15, userInfo: [NSLocalizedDescriptionKey: "GATT connect failed"])
        connectSem.signal()
    }

    public func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        if let error = error {
            connectError = error
            connectSem.signal()
            return
        }
        guard let svc = peripheral.services?.first(where: { $0.uuid == MiniEvoProtocol.serviceUUID }) else {
            connectError = NSError(domain: "MiniEvoBLE", code: 16, userInfo: [NSLocalizedDescriptionKey: "Primary Instax GATT service 70954782 not found"])
            connectSem.signal()
            return
        }
        peripheral.discoverCharacteristics([MiniEvoProtocol.writeUUID, MiniEvoProtocol.notifyUUID], for: svc)
    }

    public func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        if let error = error {
            connectError = error
            connectSem.signal()
            return
        }
        for c in service.characteristics ?? [] {
            if c.uuid == MiniEvoProtocol.writeUUID { writeChar = c }
            if c.uuid == MiniEvoProtocol.notifyUUID {
                notifyChar = c
                peripheral.setNotifyValue(true, for: c)
            }
        }
        if writeChar != nil && notifyChar != nil {
            connectSem.signal()
        } else {
            connectError = NSError(domain: "MiniEvoBLE", code: 17, userInfo: [NSLocalizedDescriptionKey: "Missing write/notify characteristics"])
            connectSem.signal()
        }
    }

    public func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        if let val = characteristic.value, !val.isEmpty {
            rxBuffer.append(val)
            rxSem.signal()
        }
    }
}
