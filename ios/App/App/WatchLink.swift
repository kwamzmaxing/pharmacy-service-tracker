// The iPhone side of the Apple Watch app: sends it today's plan, and takes the habits ticked on the watch.
import Foundation
import WatchConnectivity

final class WatchLink: NSObject, WCSessionDelegate {
    static let shared = WatchLink()
    /// Told when a tick arrives from the watch, so the app can apply it while it's open
    var onTap: (() -> Void)?

    func start() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    func send(_ data: Data?) {
        guard WCSession.isSupported() else { return }
        let s = WCSession.default
        guard s.activationState == .activated, s.isPaired, s.isWatchAppInstalled else { return }
        try? s.updateApplicationContext(data.map { ["snapshot": $0] } ?? ["snapshot": Data()])
    }

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        if state == .activated { send(KasaShared.snapshotData()) }
    }
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { WCSession.default.activate() }

    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) { take(userInfo) }
    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) { take(message) }

    private func take(_ info: [String: Any]) {
        guard info["type"] as? String == "habit", let id = info["id"] as? String, let date = info["date"] as? String,
              id.count <= 64, date.count == 10 else { return }
        KasaShared.tap(habit: id, date: date)
        DispatchQueue.main.async { self.onTap?() }
    }
}
