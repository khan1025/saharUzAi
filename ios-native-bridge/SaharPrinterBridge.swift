import Foundation
import CoreBluetooth
import WebKit

/**
 * ============================================================================
 * SAHAR.UZ — Native iOS Bluetooth Printer Bridge for Xprinter XP-365B
 * ============================================================================
 * Enables direct, high-speed Bluetooth thermal printing from SAHAR.UZ
 * Telegram Mini App / WKWebView on iPhone to Xprinter XP-365B.
 *
 * Transports:
 * - CoreBluetooth (BLE GATT / Custom SPP emulation over BLE)
 * - Supported Models: XP-365B, XP-370B, XP-420B, XP-N160II, POS-80
 *
 * Bridge Protocol:
 * WebKit ScriptMessageHandler: `window.webkit.messageHandlers.saharPrinter.postMessage(...)`
 * Emits event to JS: `window.dispatchEvent(new CustomEvent('sahar-native-printer-response', { detail: ... }))`
 * Also binds `window.SaharNativeBridge` for synchronous/asynchronous direct calls.
 */

@objc public class SaharPrinterBridge: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate, WKScriptMessageHandler {
    
    // MARK: - Known Xprinter Bluetooth Service & Characteristic UUIDs
    public static let serviceUUIDs: [CBUUID] = [
        CBUUID(string: "000018f0-0000-1000-8000-00805f9b34fb"), // Standard Thermal Printer Service
        CBUUID(string: "0000ffe0-0000-1000-8000-00805f9b34fb"), // Xprinter / HM-10 UART BLE Service
        CBUUID(string: "49535343-fe7d-4ae5-8fa9-9fafd205e455"), // ISSC Transparent UART
        CBUUID(string: "E7810A71-73AE-499D-8C15-FAA9AEF0C3F2"), // Dual-mode POS BLE Service
        CBUUID(string: "0000ff00-0000-1000-8000-00805f9b34fb")  // Custom Vendor Service
    ]
    
    public static let writeCharacteristicUUIDs: [CBUUID] = [
        CBUUID(string: "00002af1-0000-1000-8000-00805f9b34fb"),
        CBUUID(string: "0000ffe1-0000-1000-8000-00805f9b34fb"),
        CBUUID(string: "49535343-8841-43f4-a8d4-ecbe34729bb3"),
        CBUUID(string: "BEF8D6C9-9C21-4C9E-B632-BD58C1009F9F")
    ]
    
    // MARK: - State Properties
    private var centralManager: CBCentralManager!
    private var discoveredPeripherals: [UUID: (peripheral: CBPeripheral, advertisementData: [String: Any], rssi: NSNumber)] = [:]
    private var connectedPeripheral: CBPeripheral?
    private var writeCharacteristic: CBCharacteristic?
    private weak var webView: WKWebView?
    
    private var isScanning: Bool = false
    private var activeConnectRequestId: String?
    private var activePrintRequestId: String?
    
    // MARK: - Initialization
    public init(webView: WKWebView) {
        self.webView = webView
        super.init()
        let opts = [CBCentralManagerOptionShowPowerAlertKey: true]
        self.centralManager = CBCentralManager(delegate: self, queue: DispatchQueue.main, options: opts)
        self.injectJavascriptRuntimeBridge()
    }
    
    // MARK: - Inject JS Helper into WebView
    private func injectJavascriptRuntimeBridge() {
        let js = """
        (function() {
            window.SaharNativeBridge = {
                isNativeIos: true,
                platform: 'ios',
                version: '2.5.0',
                scanPrinters: function() {
                    return new Promise(function(resolve) {
                        var reqId = 'scan-' + Date.now();
                        var handler = function(e) {
                            if (e.detail && e.detail.requestId === reqId) {
                                window.removeEventListener('sahar-native-printer-response', handler);
                                resolve(e.detail);
                            }
                        };
                        window.addEventListener('sahar-native-printer-response', handler);
                        window.webkit.messageHandlers.saharPrinter.postMessage({
                            command: 'scanPrinters',
                            requestId: reqId
                        });
                    });
                },
                connectPrinter: function(printerId) {
                    return new Promise(function(resolve) {
                        var reqId = 'conn-' + Date.now();
                        var handler = function(e) {
                            if (e.detail && e.detail.requestId === reqId) {
                                window.removeEventListener('sahar-native-printer-response', handler);
                                resolve(e.detail);
                            }
                        };
                        window.addEventListener('sahar-native-printer-response', handler);
                        window.webkit.messageHandlers.saharPrinter.postMessage({
                            command: 'connect',
                            requestId: reqId,
                            printerId: printerId
                        });
                    });
                },
                disconnectPrinter: function() {
                    window.webkit.messageHandlers.saharPrinter.postMessage({
                        command: 'disconnect'
                    });
                },
                printRaw: function(base64Data, paperWidth) {
                    return new Promise(function(resolve) {
                        var reqId = 'print-' + Date.now();
                        var handler = function(e) {
                            if (e.detail && e.detail.requestId === reqId) {
                                window.removeEventListener('sahar-native-printer-response', handler);
                                resolve(e.detail);
                            }
                        };
                        window.addEventListener('sahar-native-printer-response', handler);
                        window.webkit.messageHandlers.saharPrinter.postMessage({
                            command: 'printRaw',
                            requestId: reqId,
                            rawBytesBase64: base64Data,
                            paperWidth: paperWidth || '80mm'
                        });
                    });
                },
                getCapabilities: function() {
                    return new Promise(function(resolve) {
                        var reqId = 'cap-' + Date.now();
                        var handler = function(e) {
                            if (e.detail && e.detail.requestId === reqId) {
                                window.removeEventListener('sahar-native-printer-response', handler);
                                resolve(e.detail);
                            }
                        };
                        window.addEventListener('sahar-native-printer-response', handler);
                        window.webkit.messageHandlers.saharPrinter.postMessage({
                            command: 'getCapabilities',
                            requestId: reqId
                        });
                    });
                }
            };
            console.log('[SAHAR.UZ Native Bridge] Initialized on iOS WKWebView');
        })();
        """
        webView?.evaluateJavaScript(js, completionHandler: nil)
    }
    
    // MARK: - WKScriptMessageHandler
    public func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "saharPrinter", let body = message.body as? [String: Any] else { return }
        
        let command = body["command"] as? String ?? ""
        let requestId = body["requestId"] as? String ?? "req-\(Int(Date().timeIntervalSince1970))"
        
        switch command {
        case "checkBluetoothState":
            handleCheckBluetoothState(requestId: requestId)
            
        case "scanPrinters":
            handleScanPrinters(requestId: requestId)
            
        case "connect":
            let printerId = body["printerId"] as? String ?? body["deviceName"] as? String ?? ""
            handleConnectPrinter(printerId: printerId, requestId: requestId)
            
        case "disconnect":
            handleDisconnect(requestId: requestId)
            
        case "getStatus":
            handleGetStatus(requestId: requestId)
            
        case "printRaw":
            let base64 = body["rawBytesBase64"] as? String ?? ""
            handlePrintRaw(base64: base64, requestId: requestId)
            
        case "getCapabilities":
            handleGetCapabilities(requestId: requestId)
            
        default:
            sendJsResponse(requestId: requestId, data: [
                "success": false,
                "error": "Noma'lum buyruq: \(command)"
            ])
        }
    }
    
    // MARK: - Bluetooth State & Permissions
    private func handleCheckBluetoothState(requestId: String) {
        var status = "unknown"
        var canScan = false
        var errorMsg: String? = nil
        
        if #available(iOS 13.1, *) {
            switch CBCentralManager.authorization {
            case .allowedAlways:
                canScan = (centralManager.state == .poweredOn)
                status = canScan ? "ready" : "powered_off"
            case .denied, .restricted:
                status = "permission_denied"
                errorMsg = "Bluetooth ruxsati berilmagan. iPhone Settings orqali Bluetooth ruxsatini yoqing."
            case .notDetermined:
                status = "not_determined"
            @unknown default:
                status = "unknown"
            }
        } else {
            canScan = (centralManager.state == .poweredOn)
            status = canScan ? "ready" : "unsupported"
        }
        
        if centralManager.state == .poweredOff && errorMsg == nil {
            errorMsg = "Bluetooth yoqilmagan. iPhone Control Center yoki Settings orqali Bluetooth-ni yoqing."
        }
        
        sendJsResponse(requestId: requestId, data: [
            "success": canScan,
            "state": status,
            "poweredOn": centralManager.state == .poweredOn,
            "error": errorMsg as Any
        ])
    }
    
    // MARK: - Scan Printers
    private func handleScanPrinters(requestId: String) {
        // 1. Permission check
        if #available(iOS 13.1, *) {
            if CBCentralManager.authorization == .denied || CBCentralManager.authorization == .restricted {
                sendJsResponse(requestId: requestId, data: [
                    "success": false,
                    "errorCode": "BLUETOOTH_PERMISSION_DENIED",
                    "error": "Bluetooth ruxsati berilmagan. iPhone Settings orqali Bluetooth ruxsatini yoqing."
                ])
                return
            }
        }
        
        // 2. Power check
        if centralManager.state != .poweredOn {
            sendJsResponse(requestId: requestId, data: [
                "success": false,
                "errorCode": "BLUETOOTH_UNAVAILABLE",
                "error": "Bluetooth yoqilmagan. iPhone Control Center yoki Sozlamalar orqali Bluetooth-ni yoqing."
            ])
            return
        }
        
        discoveredPeripherals.removeAll()
        isScanning = true
        
        // Scan for thermal printer services or any advertising peripheral
        centralManager.scanForPeripherals(withServices: nil, options: [
            CBCentralManagerScanOptionAllowDuplicatesKey: false
        ])
        
        // Stop scan after 3.5 seconds and return results
        DispatchQueue.main.asyncAfter(deadline: .now() + 3.5) { [weak self] in
            guard let self = self else { return }
            self.centralManager.stopScan()
            self.isScanning = false
            
            var printerList: [[String: Any]] = []
            
            for (uuid, item) in self.discoveredPeripherals {
                let name = item.peripheral.name ?? (item.advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? "Unknown Device"
                
                // Identify Xprinter and POS thermal printers
                let isXprinter = name.localizedCaseInsensitiveContains("XP-") ||
                                 name.localizedCaseInsensitiveContains("Xprinter") ||
                                 name.localizedCaseInsensitiveContains("XP-365B") ||
                                 name.localizedCaseInsensitiveContains("POS-") ||
                                 name.localizedCaseInsensitiveContains("Printer")
                
                let isXP365B = name.localizedCaseInsensitiveContains("XP-365") ||
                               name.localizedCaseInsensitiveContains("365B")
                
                printerList.append([
                    "id": uuid.uuidString,
                    "name": name,
                    "model": isXP365B ? "Xprinter XP-365B" : (isXprinter ? "Xprinter Thermal" : name),
                    "connectionType": "bluetooth",
                    "rssi": item.rssi.intValue,
                    "isXprinter": isXprinter,
                    "isXP365B": isXP365B,
                    "isNearby": item.rssi.intValue > -75,
                    "paperWidth": isXP365B ? "80mm" : "58mm"
                ])
            }
            
            // Prioritize Xprinter & XP-365B at top
            printerList.sort { a, b in
                let aXp = (a["isXprinter"] as? Bool) ?? false
                let bXp = (b["isXprinter"] as? Bool) ?? false
                if aXp != bXp { return aXp }
                let aRssi = (a["rssi"] as? Int) ?? -99
                let bRssi = (b["rssi"] as? Int) ?? -99
                return aRssi > bRssi
            }
            
            self.sendJsResponse(requestId: requestId, data: [
                "success": true,
                "printers": printerList,
                "count": printerList.count
            ])
        }
    }
    
    // MARK: - Connect Printer
    private func handleConnectPrinter(printerId: String, requestId: String) {
        guard centralManager.state == .poweredOn else {
            sendJsResponse(requestId: requestId, data: [
                "success": false,
                "errorCode": "BLUETOOTH_UNAVAILABLE",
                "error": "Bluetooth yoqilmagan"
            ])
            return
        }
        
        var targetPeripheral: CBPeripheral?
        
        // Find by UUID
        if let uuid = UUID(uuidString: printerId), let found = discoveredPeripherals[uuid]?.peripheral {
            targetPeripheral = found
        } else {
            // Find by name match (e.g. XP-365B)
            for (_, item) in discoveredPeripherals {
                if let name = item.peripheral.name, name.localizedCaseInsensitiveContains(printerId) {
                    targetPeripheral = item.peripheral
                    break
                }
            }
        }
        
        guard let peripheral = targetPeripheral else {
            sendJsResponse(requestId: requestId, data: [
                "success": false,
                "errorCode": "PRINTER_NOT_CONNECTED",
                "error": "XP-365B Bluetooth printerni topib bo'lmadi. Qayta qidirib ko'ring."
            ])
            return
        }
        
        self.activeConnectRequestId = requestId
        self.connectedPeripheral = peripheral
        peripheral.delegate = self
        centralManager.connect(peripheral, options: nil)
        
        // Connect timeout 6s
        DispatchQueue.main.asyncAfter(deadline: .now() + 6.0) { [weak self] in
            guard let self = self, self.activeConnectRequestId == requestId else { return }
            self.activeConnectRequestId = nil
            self.sendJsResponse(requestId: requestId, data: [
                "success": false,
                "errorCode": "PRINTER_BUSY",
                "error": "Printer ulanish vaqti tugadi (Timeout). Boshqa telefon tomonidan band bo'lishi mumkin."
            ])
        }
    }
    
    // MARK: - Disconnect
    private func handleDisconnect(requestId: String) {
        if let peripheral = connectedPeripheral {
            centralManager.cancelPeripheralConnection(peripheral)
        }
        connectedPeripheral = nil
        writeCharacteristic = nil
        sendJsResponse(requestId: requestId, data: ["success": true, "status": "disconnected"])
    }
    
    // MARK: - Status
    private func handleGetStatus(requestId: String) {
        let isOnline = (connectedPeripheral?.state == .connected) && (writeCharacteristic != nil)
        sendJsResponse(requestId: requestId, data: [
            "success": isOnline,
            "online": isOnline,
            "printerName": connectedPeripheral?.name ?? "XP-365B",
            "model": "Xprinter XP-365B",
            "status": isOnline ? "online" : "offline"
        ])
    }
    
    // MARK: - Capabilities
    private func handleGetCapabilities(requestId: String) {
        sendJsResponse(requestId: requestId, data: [
            "success": true,
            "model": "Xprinter XP-365B",
            "capabilities": [
                "escpos": true,
                "tspl": true,
                "labelMode": true,
                "receiptMode": true,
                "paperWidths": ["58mm", "80mm", "70x40mm", "58x40mm"],
                "maxDotsWidth": 576,
                "cutter": false, // XP-365B is tear-bar
                "connection": "bluetooth_native"
            ]
        ])
    }
    
    // MARK: - Print Raw Bytes
    private func handlePrintRaw(base64: String, requestId: String) {
        guard let peripheral = connectedPeripheral, peripheral.state == .connected,
              let characteristic = writeCharacteristic else {
            sendJsResponse(requestId: requestId, data: [
                "success": false,
                "errorCode": "PRINTER_NOT_CONNECTED",
                "error": "Printer ulanmagan. Iltimos, avval XP-365B printerni ulang."
            ])
            return
        }
        
        guard let data = Data(base64Encoded: base64), !data.isEmpty else {
            sendJsResponse(requestId: requestId, data: [
                "success": false,
                "errorCode": "NO_DATA_SENT",
                "error": "Chop etiladigan ma'lumot bo'sh"
            ])
            return
        }
        
        // Chunk transmission: BLE MTU is typically 128 - 180 bytes
        let chunkSize = 128
        var offset = 0
        let writeType: CBCharacteristicWriteType = characteristic.properties.contains(.writeWithoutResponse) ? .withoutResponse : .withResponse
        
        func sendNextChunk() {
            guard offset < data.count else {
                sendJsResponse(requestId: requestId, data: [
                    "success": true,
                    "bytesWritten": data.count
                ])
                return
            }
            
            let thisChunkSize = min(chunkSize, data.count - offset)
            let chunk = data.subdata(in: offset..<(offset + thisChunkSize))
            peripheral.writeValue(chunk, for: characteristic, type: writeType)
            offset += thisChunkSize
            
            // Pace packets to prevent thermal printer buffer overrun
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.015) {
                sendNextChunk()
            }
        }
        
        sendNextChunk()
    }
    
    // MARK: - Send Response to JS
    private func sendJsResponse(requestId: String, data: [String: Any]) {
        var merged = data
        merged["requestId"] = requestId
        
        guard let jsonData = try? JSONSerialization.data(withJSONObject: merged, options: []),
              let jsonStr = String(data: jsonData, encoding: .utf8) else { return }
        
        let js = "window.dispatchEvent(new CustomEvent('sahar-native-printer-response', { detail: \(jsonStr) }));"
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(js, completionHandler: nil)
        }
    }
    
    // MARK: - CBCentralManagerDelegate
    public func centralManagerDidUpdateState(_ central: CBCentralManager) {
        // Notify webview on state change
        let js = "window.dispatchEvent(new CustomEvent('sahar-native-bt-state', { detail: { state: '\(central.state.rawValue)' } }));"
        webView?.evaluateJavaScript(js, completionHandler: nil)
    }
    
    public func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
        let name = peripheral.name ?? (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? ""
        if !name.isEmpty {
            discoveredPeripherals[peripheral.identifier] = (peripheral, advertisementData, RSSI)
        }
    }
    
    public func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        peripheral.discoverServices(SaharPrinterBridge.serviceUUIDs)
    }
    
    public func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        if let reqId = activeConnectRequestId {
            activeConnectRequestId = nil
            sendJsResponse(requestId: reqId, data: [
                "success": false,
                "errorCode": "PRINTER_BUSY",
                "error": "XP-365B ga ulanib bo'lmadi: \(error?.localizedDescription ?? "Band yoki uzoqda")"
            ])
        }
    }
    
    public func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        connectedPeripheral = nil
        writeCharacteristic = nil
        let js = "window.dispatchEvent(new CustomEvent('sahar-native-printer-disconnected', { detail: { printerId: '\(peripheral.identifier.uuidString)' } }));"
        webView?.evaluateJavaScript(js, completionHandler: nil)
    }
    
    // MARK: - CBPeripheralDelegate
    public func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        guard let services = peripheral.services, !services.isEmpty else {
            if let reqId = activeConnectRequestId {
                activeConnectRequestId = nil
                sendJsResponse(requestId: reqId, data: [
                    "success": false,
                    "errorCode": "PRINTER_NOT_CONNECTED",
                    "error": "Printerda ESC/POS yoki TSPL chop etish xizmatlari topilmadi"
                ])
            }
            return
        }
        
        for service in services {
            peripheral.discoverCharacteristics(nil, for: service)
        }
    }
    
    public func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        guard let characteristics = service.characteristics else { return }
        
        for char in characteristics {
            if char.properties.contains(.write) || char.properties.contains(.writeWithoutResponse) {
                self.writeCharacteristic = char
                break
            }
        }
        
        if writeCharacteristic != nil, let reqId = activeConnectRequestId {
            activeConnectRequestId = nil
            sendJsResponse(requestId: reqId, data: [
                "success": true,
                "status": "connected",
                "printerId": peripheral.identifier.uuidString,
                "printerName": peripheral.name ?? "XP-365B",
                "model": "Xprinter XP-365B",
                "capabilities": [
                    "escpos": true,
                    "tspl": true,
                    "labelMode": true,
                    "paperWidth": "80mm"
                ]
            ])
        }
    }
}
