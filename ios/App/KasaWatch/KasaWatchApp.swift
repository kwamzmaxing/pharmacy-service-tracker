// The KASA.Rx Apple Watch app: today's habits (tick them off), the next planned time and tasks due,
// from the iPhone app. Ticks go to the iPhone, which applies them the next time KASA.Rx is open there.
import SwiftUI
import WatchConnectivity

private let brand = Color(red: 0.36, green: 0.43, blue: 0.94)

final class WatchStore: NSObject, ObservableObject, WCSessionDelegate {
    @Published var snap: KasaShared.Snapshot? = KasaShared.snapshot()

    override init() {
        super.init()
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    private func take(_ context: [String: Any]) {
        let data = context["snapshot"] as? Data
        let ok = data.flatMap { try? JSONDecoder().decode(KasaShared.Snapshot.self, from: $0) }
        if ok != nil { KasaShared.defaults?.set(data, forKey: KasaShared.snapshotKey) } else { KasaShared.defaults?.removeObject(forKey: KasaShared.snapshotKey) }
        DispatchQueue.main.async { self.snap = ok }
    }

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        if state == .activated, !session.receivedApplicationContext.isEmpty { take(session.receivedApplicationContext) }
    }
    func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) { take(context) }

    func tap(_ h: KasaShared.Habit, day: String) {
        guard var s = snap else { return }
        KasaShared.flip(&s, habit: h.id, date: day)
        snap = s
        if let data = try? JSONEncoder().encode(s) { KasaShared.defaults?.set(data, forKey: KasaShared.snapshotKey) }
        // Queued: reaches the iPhone even if it's out of range now
        WCSession.default.transferUserInfo(["type": "habit", "id": h.id, "date": day])
    }
}

struct TodayView: View {
    @EnvironmentObject var store: WatchStore
    var body: some View {
        TimelineView(.everyMinute) { ctx in
            let key = KasaShared.day(ctx.date)
            let day = store.snap?.day(key)
            let p = KasaShared.progress(day)
            List {
                if store.snap == nil {
                    Text("Open KASA.Rx on your iPhone and sign in to see today’s plan here.").font(.footnote).foregroundStyle(.secondary)
                } else {
                    Section {
                        if (day?.habits ?? []).isEmpty { Text("No habits today").foregroundStyle(.secondary) }
                        ForEach(day?.habits ?? []) { h in
                            if h.tappable {
                                Button { store.tap(h, day: key) } label: { row(h) }
                                    .accessibilityLabel(h.done ? "\(h.title), done. Tap to undo" : "Tick off \(h.title)")
                            } else { row(h) }
                        }
                    } header: { Text(p.total > 0 ? "Habits · \(p.done) of \(p.total)" : "Habits") }
                    if let b = store.snap?.next(after: ctx.date) {
                        Section(b.date == key ? "Next" : "Tomorrow") {
                            VStack(alignment: .leading) {
                                Text(b.title).font(.headline).lineLimit(2)
                                Text("\(b.start)–\(b.end)").font(.footnote).monospacedDigit().foregroundStyle(.secondary)
                            }
                        }
                    }
                    if let d = day, d.tasksDue > 0 {
                        Section("Tasks · \(d.tasksDue) due") {
                            ForEach(d.tasks, id: \.self) { t in
                                HStack { Text(t.title).lineLimit(2); Spacer(); if let time = t.time { Text(time).font(.footnote).foregroundStyle(.secondary) } }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Today")
        }
    }

    private func row(_ h: KasaShared.Habit) -> some View {
        HStack {
            Image(systemName: h.tappable ? (h.done ? "checkmark.circle.fill" : "circle") : h.kind == "avoid" ? "nosign" : "number")
                .foregroundStyle(h.done && h.tappable ? brand : .secondary)
            Text(h.title).lineLimit(2)
            Spacer()
            if let t = h.times, t > 1 { Text("\(h.count ?? 0)/\(t)").font(.footnote).monospacedDigit().foregroundStyle(.secondary) }
            if h.kind == "number" { Text(KasaShared.valueText(h)).font(.footnote).monospacedDigit().foregroundStyle(.secondary) }
        }
    }
}

@main
struct KasaWatchApp: App {
    @StateObject private var store = WatchStore()
    var body: some Scene {
        WindowGroup { NavigationStack { TodayView() }.environmentObject(store) }
    }
}
