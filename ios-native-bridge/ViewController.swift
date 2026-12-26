import UIKit
import WebKit

/**
 * ============================================================================
 * SAHAR.UZ iOS Main View Controller
 * Embeds WKWebView with SaharPrinterBridge
 * ============================================================================
 */
public class ViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    
    private var webView: WKWebView!
    private var printerBridge: SaharPrinterBridge!
    
    public override func viewDidLoad() {
        super.viewDidLoad()
        self.view.backgroundColor = .systemBackground
        
        let config = WKWebViewConfiguration()
        let contentController = WKUserContentController()
        
        // 1. Initialize WebView
        config.userContentController = contentController
        config.allowsInlineMediaPlayback = true
        
        self.webView = WKWebView(frame: self.view.bounds, configuration: config)
        self.webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        self.webView.navigationDelegate = self
        self.webView.uiDelegate = self
        self.view.addSubview(self.webView)
        
        // 2. Attach SaharPrinterBridge
        self.printerBridge = SaharPrinterBridge(webView: self.webView)
        contentController.add(self.printerBridge, name: "saharPrinter")
        
        // 3. Load SAHAR.UZ
        if let url = URL(string: "https://sahar.uz") {
            let request = URLRequest(url: url)
            self.webView.load(request)
        }
    }
}
