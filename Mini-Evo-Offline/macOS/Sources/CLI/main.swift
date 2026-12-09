import Foundation

func printUsage() {
    print("""
    mini-evo — Standalone Native macOS CLI for Fujifilm Instax Mini Evo & Mini Evo 2 (v2.2.0)

    Usage:
      mini-evo [--simulator] [--pin <code >] [--target <INSTAX>] scan
      mini-evo [--simulator] [--pin <code>] [--target <INSTAX>] status
      mini-evo [--simulator] [--pin <code>] print <image> [--dry-run] [--natural]
      mini-evo [--simulator] [--pin <code>] shutter [--post-print]
      mini-evo sd-export <image> [--profile evo1|evo2_compat|evo2_13mp] [--number 1] [--out .]
    """)
}

var args = Array(CommandLine.arguments.dropFirst())
if args.isEmpty || args.contains("--help") || args.contains("-h") {
    printUsage()
    exit(args.isEmpty ? 1 : 0)
}

var useSim = false
var pin = ""
var target = "INSTAX"
var dryRun = false
var naturalMode = false
var postPrint = false
var profile = "evo1"
var dcfNumber = 1
var outDir = "."

var positional: [String] = []
var idx = 0
while idx < args.count {
    let a = args[idx]
    switch a {
    case "--simulator": useSim = true
    case "--dry-run": dryRun = true
    case "--natural": naturalMode = true
    case "--post-print": postPrint = true
    case "--pin":
        idx += 1; if idx < args.count { pin = args[idx] }
    case "--target":
        idx += 1; if idx < args.count { target = args[idx] }
    case "--profile":
        idx += 1; if idx < args.count { profile = args[idx] }
    case "--number":
        idx += 1; if idx < args.count { dcfNumber = Int(args[idx]) ?? 1 }
    case "--out":
        idx += 1; if idx < args.count { outDir = args[idx] }
    default:
        positional.append(a)
    }
    idx += 1
}

guard let cmd = positional.first else {
    printUsage()
    exit(1)
}

do {
    if cmd == "sd-export" {
        guard positional.count >= 2 else {
            fputs("Error: sd-export requires an input image path.\n", stderr)
            exit(1)
        }
        let inURL = URL(fileURLWithPath: positional[1])
        let (w, h, modelTag): (Int, Int, String) = {
            switch profile {
            case "evo2_13mp": return (3072, 4096, "INSTAX mini Evo 2")
            case "evo2_compat": return (1920, 2560, "INSTAX mini Evo 2")
            default: return (1920, 2560, "INSTAX mini Evo")
            }
        }()
        let jpg = try MiniEvoImageEngine.renderScaledBaselineJPEG(
            inputURL: inURL,
            targetWidth: w,
            targetHeight: h,
            maxBytes: nil,
            fujifilmModelTag: modelTag
        )
        let clamped = max(1, min(9999, dcfNumber))
        let name = String(format: "DSCF%04d.JPG", clamped)
        let outRoot = URL(fileURLWithPath: outDir)
        let outBase = outRoot.lastPathComponent == "100_FUJI"
            ? outRoot
            : outRoot.appendingPathComponent("DCIM", isDirectory: true).appendingPathComponent("100_FUJI", isDirectory: true)
        try FileManager.default.createDirectory(at: outBase, withIntermediateDirectories: true)
        let dest = outBase.appendingPathComponent(name)
        try jpg.write(to: dest)
        print("[DCF] Exported Full-Res (\(w)x\(h) Baseline sRGB + FUJIFILM EXIF): \(dest.path)")
        exit(0)
    }

    if cmd == "scan" {
        if useSim {
            print("[SIM] Found INSTAX-26904418(BLE) (RSSI -42 dBm)")
            exit(0)
        }
        let ble = MiniEvoBleSyncClient()
        let list = try ble.scan(timeout: 4.0, prefix: target)
        if list.isEmpty {
            print("No Mini Evo cameras discovered matching '\(target)'.")
        } else {
            for item in list {
                print("• \(item.name) [\(item.id)] RSSI \(item.rssi) dBm")
            }
        }
        exit(0)
    }

    let sim = useSim ? VirtualMiniEvoSimulator(model: "FI039") : nil
    let ble = useSim ? nil : MiniEvoBleSyncClient()
    let connectedName = try useSim ? sim!.deviceName : ble!.connect(targetPrefix: target)
    defer { ble?.disconnect() }

    func send(_ fn: UInt8, _ op: UInt8, _ payload: [UInt8] = []) throws -> MiniEvoProtocol.DecodedReply {
        let pkt = MiniEvoProtocol.encodePacket(fn: fn, op: op, payload: payload)
        let raw = try useSim ? sim!.handlePacket(pkt) : ble!.sendPacket(pkt)
        return try MiniEvoProtocol.decodeReply(raw)
    }

    let auth = try send(0x01, 0x03, MiniEvoProtocol.buildBleConnectPayload(pin: pin))
    if auth.resultCode == 132 {
        throw NSError(domain: "MiniEvoAuth", code: 132, userInfo: [NSLocalizedDescriptionKey: auth.resultDescription])
    }

    if cmd == "status" {
        let mod = try send(0x00, 0x01, [0x01])
        let fw  = try send(0x00, 0x01, [0x04])
        let bat = try send(0x00, 0x02, [0x01])
        let st  = try send(0x00, 0x02, [0x02])

        func decodeStr(_ d: Data) -> String {
            let b = [UInt8](d)
            guard b.count > 2 else { return "" }
            return String(bytes: b.dropFirst(2), encoding: .ascii)?.trimmingCharacters(in: CharacterSet(charactersIn: "\0 ")) ?? ""
        }
        let batPct = bat.payload.count > 1 ? Int(bat.payload[1]) : 0
        let film = st.payload.isEmpty ? 0 : Int(st.payload[0] & 0x0F)
        print("""
        {
          "device": "\(connectedName)",
          "model": "\(decodeStr(mod.payload))",
          "firmware": "\(decodeStr(fw.payload))",
          "battery_percent": \(batPct),
          "film_remaining": \(film)
        }
        """)
    } else if cmd == "print" {
        guard positional.count >= 2 else {
            fputs("Error: print requires an image path.\n", stderr)
            exit(1)
        }
        let inURL = URL(fileURLWithPath: positional[1])
        let jpg = try MiniEvoImageEngine.renderScaledBaselineJPEG(
            inputURL: inURL,
            targetWidth: 600,
            targetHeight: 800,
            maxBytes: 60000
        )
        let sz = jpg.count
        let opt: UInt8 = naturalMode ? 0x08 : 0x00
        let startPayload: [UInt8] = [
            0x02, opt, 0x00, 0x00,
            UInt8((sz >> 24) & 0xFF), UInt8((sz >> 16) & 0xFF), UInt8((sz >> 8) & 0xFF), UInt8(sz & 0xFF)
        ]
        let startRes = try send(0x10, 0x00, startPayload)
        guard startRes.ok else {
            throw NSError(domain: "MiniEvoPrint", code: Int(startRes.resultCode), userInfo: [NSLocalizedDescriptionKey: startRes.resultDescription])
        }
        let sp = [UInt8](startRes.payload)
        let chunkSize = sp.count >= 4 ? ((Int(sp[0]) << 24) | (Int(sp[1]) << 16) | (Int(sp[2]) << 8) | Int(sp[3])) : 900
        let jpgBytes = [UInt8](jpg)
        let totalChunks = (jpgBytes.count + chunkSize - 1) / chunkSize

        for i in 0..<totalChunks {
            let s = i * chunkSize
            let e = min(jpgBytes.count, s + chunkSize)
            var frame = [UInt8](repeating: 0, count: 4 + chunkSize)
            frame[0] = UInt8((i >> 24) & 0xFF)
            frame[1] = UInt8((i >> 16) & 0xFF)
            frame[2] = UInt8((i >> 8) & 0xFF)
            frame[3] = UInt8(i & 0xFF)
            for k in 0..<(e - s) { frame[4 + k] = jpgBytes[s + k] }
            let ack = try send(0x10, 0x01, frame)
            if !ack.ok {
                _ = try? send(0x10, 0x03)
                throw NSError(domain: "MiniEvoPrint", code: Int(ack.resultCode), userInfo: [NSLocalizedDescriptionKey: "Chunk \(i) rejected: \(ack.resultDescription)"])
            }
            if !useSim { Thread.sleep(forTimeInterval: 0.035) }
        }

        if dryRun {
            _ = try send(0x10, 0x03)
            print("{\"outcome\": \"dry_run_ok\", \"bytes\": \(sz), \"chunks\": \(totalChunks)}")
        } else {
            let endRes = try send(0x10, 0x02)
            guard endRes.ok else {
                throw NSError(domain: "MiniEvoPrint", code: Int(endRes.resultCode), userInfo: [NSLocalizedDescriptionKey: endRes.resultDescription])
            }
            _ = try? send(0x00, 0x02, [0x02])
            if !useSim { Thread.sleep(forTimeInterval: 0.45) }
            let pr = try send(0x10, 0x80)
            guard pr.ok else {
                throw NSError(domain: "MiniEvoPrint", code: Int(pr.resultCode), userInfo: [NSLocalizedDescriptionKey: pr.resultDescription])
            }
            print("{\"outcome\": \"printed\", \"bytes\": \(sz), \"chunks\": \(totalChunks)}")
        }
    } else if cmd == "shutter" {
        let sh = try send(0x8A, 0x10, [0x00])
        guard sh.ok else {
            throw NSError(domain: "MiniEvoShutter", code: Int(sh.resultCode), userInfo: [NSLocalizedDescriptionKey: sh.resultDescription])
        }
        if postPrint {
            let pp = try send(0x8A, 0x30)
            guard pp.ok else {
                throw NSError(domain: "MiniEvoShutter", code: Int(pp.resultCode), userInfo: [NSLocalizedDescriptionKey: pp.resultDescription])
            }
        }
        print("{\"shutter_ok\": true, \"post_printed\": \(postPrint)}")
    } else {
        printUsage()
        exit(1)
    }
} catch {
    fputs("Error: \(error.localizedDescription)\n", stderr)
    exit(1)
}
