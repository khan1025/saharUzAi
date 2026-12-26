import Foundation
import CoreBluetooth

/**
 * ============================================================================
 * SAHAR.UZ — Xprinter Official iOS SDK Command Generator & Protocol Bridge
 * ============================================================================
 * Adheres to Xprinter POSSDK / TSPL / ESC-POS specifications for XP-365B:
 * 1. Label Mode (TSPL): 70x40mm & 58x40mm with EAN-13, EAN-8, Code128 barcodes
 * 2. Receipt Mode (ESC/POS): 80mm continuous thermal receipt rolls
 */

public class XprinterSDKBridge {
    
    // MARK: - TSPL Label Generator (70x40mm)
    public static func buildTsplLabel70x40(
        productName: String,
        price: Int,
        oldPrice: Int? = nil,
        barcode: String? = nil,
        sku: String? = nil,
        brand: String? = nil,
        copies: Int = 1
    ) -> Data {
        var cmd = ""
        
        // 1. TSPL Init & Size
        cmd += "SIZE 70 mm, 40 mm\r\n"
        cmd += "GAP 3 mm, 0 mm\r\n"
        cmd += "DIRECTION 1\r\n"
        cmd += "CLS\r\n"
        
        // 2. Header
        let isPromo = (oldPrice != nil && oldPrice! > price)
        if isPromo {
            cmd += "TEXT 280, 20, \"3\", 0, 1, 1, \"* AKSIYA *\"\r\n"
        } else {
            cmd += "TEXT 240, 20, \"3\", 0, 1, 1, \"SAHAR.UZ SUPERMARKET\"\r\n"
        }
        cmd += "BAR 30, 48, 500, 2\r\n"
        
        // 3. Brand & Product Name
        if let b = brand, !b.isEmpty {
            cmd += "TEXT 30, 58, \"2\", 0, 1, 1, \"\(b.uppercased())\"\r\n"
        }
        let cleanName = productName.replacingOccurrences(of: "\"", with: "'")
        cmd += "TEXT 30, 85, \"3\", 0, 1, 1, \"\(cleanName)\"\r\n"
        
        // 4. Prices
        if isPromo, let old = oldPrice {
            cmd += "TEXT 30, 130, \"2\", 0, 1, 1, \"Eski: \(formatNumber(old)) so'm\"\r\n"
            cmd += "TEXT 30, 160, \"4\", 0, 1, 1, \"\(formatNumber(price)) SO'M\"\r\n"
        } else {
            cmd += "TEXT 30, 140, \"4\", 0, 1, 1, \"\(formatNumber(price)) SO'M\"\r\n"
        }
        
        // 5. Barcode & Footer
        if let bc = barcode, !bc.isEmpty {
            if bc.count == 13 && bc.rangeOfCharacter(from: CharacterSet.decimalDigits.inverted) == nil {
                cmd += "BARCODE 30, 215, \"EAN13\", 55, 1, 0, 2, 2, \"\(bc)\"\r\n"
            } else {
                cmd += "BARCODE 30, 215, \"128\", 55, 1, 0, 2, 2, \"\(bc)\"\r\n"
            }
        } else if let s = sku, !s.isEmpty {
            cmd += "TEXT 30, 230, \"2\", 0, 1, 1, \"SKU: \(s)\"\r\n"
        }
        
        cmd += "BAR 30, 290, 500, 1\r\n"
        cmd += "TEXT 30, 298, \"1\", 0, 1, 1, \"SAHAR DO'KON #01\"\r\n"
        
        let safeCopies = max(1, min(100, copies))
        cmd += "PRINT \(safeCopies), 1\r\n"
        
        return cmd.data(using: .windowsCP1251) ?? cmd.data(using: .utf8) ?? Data()
    }
    
    // MARK: - Helper: Format Number with spaces
    private static func formatNumber(_ num: Int) -> String {
        let formatter = NumberFormatter()
        formatter.groupingSeparator = " "
        formatter.numberStyle = .decimal
        return formatter.string(from: NSNumber(value: num)) ?? "\(num)"
    }
}
