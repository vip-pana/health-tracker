import Capacitor
import WebKit

// The app's own plugins (not from npm) are registered here; Main.storyboard uses this class.
class MainViewController: CAPBridgeViewController {
    private var serverErrorGuard: ServerErrorGuard?

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(TimerSoundPlugin())
        bridge?.registerPluginInstance(VoicePlugin())
        // Runs before the first page loads (CAPBridgeViewController.loadView), so it covers it too.
        if let webView {
            serverErrorGuard = ServerErrorGuard(inner: webView.navigationDelegate)
            webView.navigationDelegate = serverErrorGuard
        }
    }
}

/// Capacitor shows offline.html (`server.errorPath`) only when a page gets no answer at all. When victus
/// is down, Cloudflare still answers, with its own error page (530 and the other 52x, 502 when the app
/// container is down), and the app would show that. This wraps Capacitor's navigation delegate and turns
/// such a page into "no answer": cancelling it makes WebKit report a failed navigation, and Capacitor's
/// own handler then loads offline.html (loading it from here too would cancel that load, and Capacitor
/// would answer the cancel with another load). Everything else goes to Capacitor's handler unchanged.
private final class ServerErrorGuard: NSObject, WKNavigationDelegate {
    private weak var inner: WKNavigationDelegate?

    init(inner: WKNavigationDelegate?) {
        self.inner = inner
    }

    override func responds(to aSelector: Selector!) -> Bool {
        super.responds(to: aSelector) || (inner?.responds(to: aSelector) ?? false)
    }

    override func forwardingTarget(for aSelector: Selector!) -> Any? {
        inner
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationResponse: WKNavigationResponse,
        decisionHandler: @escaping @MainActor (WKNavigationResponsePolicy) -> Void
    ) {
        // 502-504 and Cloudflare's 520-530: the server is not there. A 500 is the server's own error.
        let status = (navigationResponse.response as? HTTPURLResponse)?.statusCode ?? 200
        decisionHandler(navigationResponse.isForMainFrame && status >= 502 ? .cancel : .allow)
    }
}
