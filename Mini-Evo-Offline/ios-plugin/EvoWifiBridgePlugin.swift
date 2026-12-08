import Foundation
import Capacitor
import Network
import NetworkExtension

/**
 * Native iOS Peer-to-Peer 2.4 GHz Wi-Fi Hotspot & Raw Binary TCP Socket Bridge
 * Enables Direct iPhone -> Instax Mini Evo 2 wireless socket communication alongside CoreBluetooth.
 */
@objc(EvoWifiBridgePlugin)
public class EvoWifiBridgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "EvoWifiBridgePlugin"
    public let jsName = "EvoWifiBridge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "joinHotspot", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "connectTcp", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeTcp", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "disconnectTcp", returnType: CAPPluginReturnPromise)
    ]

    private var connection: NWConnection?
    private let ioQueue = DispatchQueue(label: "io.github.analogbits.minievo.tcp")
    private var activeSsid: String?

    @objc func joinHotspot(_ call: CAPPluginCall) {
        guard let ssid = call.getString("ssid")?.trimmingCharacters(in: .whitespacesAndNewlines),
              !ssid.isEmpty else {
            call.reject("Camera Wi-Fi SSID is required")
            return
        }
        let password = call.getString("password") ?? ""
        let config: NEHotspotConfiguration
        if password.isEmpty {
            config = NEHotspotConfiguration(ssid: ssid)
        } else {
            config = NEHotspotConfiguration(ssid: ssid, passphrase: password, isWEP: false)
        }
        config.joinOnce = true

        NEHotspotConfigurationManager.shared.apply(config) { [weak self] error in
            if let err = error as NSError? {
                // NEHotspotConfigurationErrorAlreadyAssociated = 13
                if err.domain == NEHotspotConfigurationErrorDomain && err.code == 13 {
                    self?.activeSsid = ssid
                    call.resolve(["ssid": ssid, "bound": true])
                    return
                }
                call.reject("Could not join camera Wi-Fi '\(ssid)': \(err.localizedDescription)")
                return
            }
            self?.activeSsid = ssid
            call.resolve(["ssid": ssid, "bound": true])
        }
    }

    @objc func connectTcp(_ call: CAPPluginCall) {
        let hostStr = call.getString("host") ?? "192.168.0.251"
        let portNum = UInt16(call.getInt("port") ?? 8080)
        guard let nwPort = NWEndpoint.Port(rawValue: portNum) else {
            call.reject("Invalid TCP port \(portNum)")
            return
        }

        connection?.cancel()
        let tcpOpts = NWProtocolTCP.Options()
        tcpOpts.noDelay = true
        let params = NWParameters(tls: nil, tcp: tcpOpts)
        let conn = NWConnection(host: NWEndpoint.Host(hostStr), port: nwPort, using: params)
        self.connection = conn

        var resolved = false
        conn.stateUpdateHandler = { [weak self] state in
            switch state {
            case .ready:
                if !resolved {
                    resolved = true
                    self?.receiveLoop(conn)
                    call.resolve(["connected": true, "host": hostStr, "port": Int(portNum)])
                }
            case .failed(let err):
                if !resolved {
                    resolved = true
                    call.reject("TCP connection failed: \(err.localizedDescription)")
                }
            default:
                break
            }
        }
        conn.start(queue: ioQueue)
    }

    private func receiveLoop(_ conn: NWConnection) {
        conn.receive(minimumIncompleteLength: 1, maximumLength: 4096) { [weak self] data, _, isComplete, error in
            if let d = data, !d.isEmpty {
                let hex = d.map { String(format: "%02x", $0) }.joined()
                self?.notifyListeners("tcpData", data: ["hex": hex])
            }
            if error == nil && !isComplete {
                self?.receiveLoop(conn)
            }
        }
    }

    @objc func writeTcp(_ call: CAPPluginCall) {
        guard let hex = call.getString("hex"), !hex.isEmpty else {
            call.reject("Missing hex payload")
            return
        }
        guard let conn = connection else {
            call.reject("TCP socket is not connected")
            return
        }
        let payload = Self.hexToData(hex)
        conn.send(content: payload, completion: .contentProcessed { err in
            if let e = err {
                call.reject("TCP write failed: \(e.localizedDescription)")
            } else {
                call.resolve()
            }
        })
    }

    @objc func disconnectTcp(_ call: CAPPluginCall) {
        connection?.cancel()
        connection = nil
        if let ssid = activeSsid {
            NEHotspotConfigurationManager.shared.removeConfiguration(forSSID: ssid)
            activeSsid = nil
        }
        call.resolve()
    }

    private static func hexToData(_ hex: String) -> Data {
        let clean = hex.filter { $0.isHexDigit }
        var data = Data(capacity: clean.count / 2)
        var idx = clean.startIndex
        while idx < clean.endIndex {
            let next = clean.index(idx, offsetBy: 2, limitedBy: clean.endIndex) ?? clean.endIndex
            if let b = UInt8(clean[idx..<next], radix: 16) {
                data.append(b)
            }
            idx = next
        }
        return data
    }
}
