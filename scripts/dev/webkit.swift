// WebKit, le moteur de Safari, sans fenêtre visible : les essais de l'interface le pilotent comme Chrome (voir webkit.mjs).
// Une demande par ligne JSON sur l'entrée standard, une réponse par ligne sur la sortie ; les erreurs de la page arrivent
// comme des évènements. Se construit tout seul, au besoin, avec swiftc (macOS seulement).
import Cocoa
import WebKit

func answer(_ o: [String: Any]) {
    if let d = try? JSONSerialization.data(withJSONObject: o, options: [.fragmentsAllowed]), let s = String(data: d, encoding: .utf8) {
        print(s); fflush(stdout)
    } else { print("{\"id\":\(o["id"] ?? 0),\"error\":\"réponse illisible\"}"); fflush(stdout) }
}

final class Boss: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    var web: WKWebView!
    var win: NSWindow!
    var loaded: ((String?) -> Void)?
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) { let f = loaded; loaded = nil; f?(nil) }
    func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: Error) { let f = loaded; loaded = nil; f?(e.localizedDescription) }
    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { let f = loaded; loaded = nil; f?(e.localizedDescription) }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { answer(["event": "mort", "text": "la page s’est arrêtée"]) }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { answer(["event": "console", "text": "\(m.body)"]) }
    // Une fenêtre que la page ouvre (lien « target=_blank ») : on la note, sans l'ouvrir.
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? {
        answer(["event": "fenetre", "text": a.request.url?.absoluteString ?? ""]); return nil
    }
    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler h: @escaping () -> Void) { h() }
    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler h: @escaping (Bool) -> Void) { h(true) }

    func mouse(_ t: NSEvent.EventType, _ x: Double, _ y: Double) {
        let pt = NSPoint(x: x, y: Double(web.frame.height) - y)
        guard let e = NSEvent.mouseEvent(with: t, location: pt, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: win.windowNumber,
                                         context: nil, eventNumber: 0, clickCount: 1, pressure: t == .leftMouseUp || t == .mouseMoved ? 0 : 1) else { return }
        switch t {
        case .leftMouseDown: web.mouseDown(with: e)
        case .leftMouseUp: web.mouseUp(with: e)
        case .leftMouseDragged: web.mouseDragged(with: e)
        default: web.mouseMoved(with: e)
        }
    }

    func handle(_ o: [String: Any]) {
        let id = o["id"] as? Int ?? 0
        switch o["op"] as? String ?? "" {
        case "open":
            var done = false
            loaded = { e in if !done { done = true; answer(["id": id, "value": e ?? "ok"]) } }
            guard let url = URL(string: o["url"] as? String ?? "") else { answer(["id": id, "error": "adresse illisible"]); return }
            web.load(URLRequest(url: url))
            DispatchQueue.main.asyncAfter(deadline: .now() + 20) { if !done { done = true; answer(["id": id, "value": "délai dépassé"]) } }
        case "run":
            // Le texte est le corps d'une fonction asynchrone, comme dans le pilote de Chrome.
            web.callAsyncJavaScript(o["js"] as? String ?? "", arguments: [:], in: nil, in: .page) { r in
                switch r {
                case .success(let v): answer(["id": id, "value": (v is NSNull) ? NSNull() : v])
                case .failure(let e):
                    let n = e as NSError
                    answer(["id": id, "error": "\(n.userInfo["WKJavaScriptExceptionMessage"] ?? n.localizedDescription)", "line": "\(n.userInfo["WKJavaScriptExceptionLineNumber"] ?? "")"])
                }
            }
        case "size":
            let w = o["w"] as? Int ?? 1360, h = o["h"] as? Int ?? 860
            win.setContentSize(NSSize(width: w, height: h))
            web.frame = NSRect(x: 0, y: 0, width: w, height: h)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { answer(["id": id, "value": "ok"]) }
        case "shot":
            web.takeSnapshot(with: WKSnapshotConfiguration()) { img, e in
                if let img, let t = img.tiffRepresentation, let b = NSBitmapImageRep(data: t), let j = b.representation(using: .jpeg, properties: [.compressionFactor: 0.86]) {
                    do { try j.write(to: URL(fileURLWithPath: o["file"] as? String ?? "")); answer(["id": id, "value": "ok"]) } catch { answer(["id": id, "error": error.localizedDescription]) }
                } else { answer(["id": id, "error": e?.localizedDescription ?? "capture impossible"]) }
            }
        case "mouse":
            // down, move (bouton enfoncé ou non), up : de quoi cliquer et glisser.
            let x = o["x"] as? Double ?? 0, y = o["y"] as? Double ?? 0, kind = o["type"] as? String ?? "move"
            mouse(kind == "down" ? .leftMouseDown : kind == "up" ? .leftMouseUp : (o["pressed"] as? Bool ?? false) ? .leftMouseDragged : .mouseMoved, x, y)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { answer(["id": id, "value": "ok"]) }
        case "click":
            let x = o["x"] as? Double ?? 0, y = o["y"] as? Double ?? 0
            mouse(.mouseMoved, x, y); mouse(.leftMouseDown, x, y)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.08) {
                self.mouse(.leftMouseUp, x, y)
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { answer(["id": id, "value": "ok"]) }
            }
        case "key":
            let ch = o["ch"] as? String ?? "", code = UInt16(o["code"] as? Int ?? 0)
            for t in [NSEvent.EventType.keyDown, .keyUp] {
                if let k = NSEvent.keyEvent(with: t, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: win.windowNumber,
                                            context: nil, characters: ch, charactersIgnoringModifiers: ch, isARepeat: false, keyCode: code) {
                    if t == .keyDown { web.keyDown(with: k) } else { web.keyUp(with: k) }
                }
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { answer(["id": id, "value": "ok"]) }
        case "agent":
            web.customUserAgent = o["ua"] as? String; answer(["id": id, "value": "ok"])
        case "quit":
            answer(["id": id, "value": "ok"]); exit(0)
        default: answer(["id": id, "error": "demande inconnue"])
        }
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
let boss = Boss()
let conf = WKWebViewConfiguration()
conf.websiteDataStore = WKWebsiteDataStore.nonPersistent() // un profil neuf à chaque lancement, comme Chrome
// Les erreurs de la page (console.error, exceptions, promesses rejetées sans suite) sont rapportées au pilote.
let script = """
(() => { const say = (k, a) => { try { webkit.messageHandlers.console.postMessage(k + ' — ' + a.map((x) => (x && x.stack) ? x.message + ' ' + x.stack : (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(' ').slice(0, 900)); } catch {} };
const e = console.error; console.error = (...a) => { say('console.error', a); e.apply(console, a); };
addEventListener('error', (ev) => say('exception', [ev.message, (ev.filename || '') + ':' + ev.lineno, ev.error]));
addEventListener('unhandledrejection', (ev) => say('rejet', [ev.reason])); })();
"""
conf.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
conf.userContentController.add(boss, name: "console")
let web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1360, height: 860), configuration: conf)
web.navigationDelegate = boss
web.uiDelegate = boss
boss.web = web
// Une fenêtre hors de l'écran ; WebKit croirait la page cachée et la mettrait en pause : on lui dit de ne pas s'en soucier.
let win = NSWindow(contentRect: NSRect(x: -6000, y: -6000, width: 1360, height: 860), styleMask: [.borderless], backing: .buffered, defer: false)
win.contentView = web
win.isReleasedWhenClosed = false
boss.win = win
let occlusion = NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")
if web.responds(to: occlusion) {
    typealias F = @convention(c) (AnyObject, Selector, Bool) -> Void
    unsafeBitCast(web.method(for: occlusion), to: F.self)(web, occlusion, false)
}
win.orderBack(nil)
win.makeFirstResponder(web)

DispatchQueue.global().async {
    while let line = readLine(strippingNewline: true) {
        guard let d = line.data(using: .utf8), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { continue }
        DispatchQueue.main.async { boss.handle(o) }
    }
    exit(0)
}
answer(["event": "pret"])
app.run()
